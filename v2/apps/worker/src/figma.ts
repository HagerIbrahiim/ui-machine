import { StopError, type DesignSource, type Logger } from '@uim/core';
import { DesignTwinSource, SentDesignSource } from '@uim/design-twin';
import { FigmaSignedOut, type FigmaBoxes } from '@uim/docker-boxes';
import {
  CHANNEL,
  designData,
  failOpenFigmaLogins,
  figmaAccount,
  figmaSpacesInUse,
  finishFigmaLogin,
  markFigmaRefused,
  updateFigmaLogin,
  type FigmaMessage,
  type JobRow,
  type Sql,
} from '@uim/store';
import { SignIns } from './sign-ins.ts';

/** Lets `size` pieces of work run at once; the others wait in line. */
export class Turns {
  private free: number;
  private readonly line: Array<() => void> = [];

  constructor(size: number) {
    this.free = size;
  }

  async take<T>(signal: AbortSignal, onWait: () => void, work: () => Promise<T>): Promise<T> {
    signal.throwIfAborted();
    if (this.free > 0) this.free--;
    else {
      onWait();
      await new Promise<void>((resolve, reject) => {
        const go = () => {
          signal.removeEventListener('abort', leave);
          resolve();
        };
        const leave = () => {
          this.line.splice(this.line.indexOf(go), 1);
          reject(signal.reason);
        };
        this.line.push(go);
        signal.addEventListener('abort', leave, { once: true });
      });
    }
    try {
      return await work();
    } finally {
      const next = this.line.shift();
      if (next) next();
      else this.free++;
    }
  }
}

/**
 * Where a job's design comes from. A design sent from the plugin is all it needs. Otherwise a website job reads the
 * frame's link with its requester's own login, never another one.
 * null: a command line job, which has no person and uses the machine's own Figma box.
 */
export async function figmaFor(
  sql: Sql,
  job: Pick<JobRow, 'userId' | 'designId'>,
  boxes: Pick<FigmaBoxes, 'open'>,
  turns: Turns,
  ctx: { signal: AbortSignal; log: Pick<Logger, 'info'> },
  source: (baseUrl: string) => DesignSource = (url) => new DesignTwinSource(url),
): Promise<DesignSource | null> {
  const { designId } = job;
  if (designId) return new SentDesignSource(() => designData(sql, designId));
  if (job.userId === null) return null;
  const account = await figmaAccount(sql, job.userId);
  if (!account) throw new StopError('connect Figma on the Accounts page, then run again.');
  if (account.refused) throw new FigmaSignedOut();
  const { space } = account;
  return {
    exportFrames: (req) =>
      turns.take(
        ctx.signal,
        () => ctx.log.info('waiting: Figma is open for another screen'),
        async () => {
          ctx.log.info('opening Figma with your account (1-2 minutes)');
          try {
            return await boxes.open(space, req.figmaUrl, ctx.signal, (url) => source(url).exportFrames(req));
          } catch (e) {
            if (e instanceof FigmaSignedOut) await markFigmaRefused(sql, space);
            throw e;
          }
        },
      ),
  };
}

export interface FigmaLoginsOptions {
  sql: Sql;
  boxes: Pick<FigmaBoxes, 'login' | 'sweep' | 'removeLeftovers'>;
  /** Sign-ins at once: each has a Figma app of its own, which needs memory. */
  max?: number;
  sweepMs?: number;
  print?: (line: string) => void;
}

/** Sign-ins to Figma. The person signs in on the box's own screen, so nothing is passed on here. */
export class FigmaLogins extends SignIns<FigmaMessage> {
  constructor(private readonly o: FigmaLoginsOptions) {
    const { sql, boxes, sweepMs, print } = o;
    super({
      name: 'figma',
      sql,
      channel: CHANNEL.figma,
      boxes,
      failOpen: (error) => failOpenFigmaLogins(sql, error),
      inUse: () => figmaSpacesInUse(sql),
      sweepMs,
      print,
    });
  }

  protected async signIn(space: string, controller: AbortController): Promise<void> {
    const { sql, boxes, max = 2 } = this.o;
    if (this.openCount > max) {
      const error = 'Other people are signing in to Figma now. Try again in a few minutes.';
      await updateFigmaLogin(sql, space, { state: 'failed', error });
      return;
    }
    const goOn = async (still: Promise<boolean>) => {
      if (!(await still)) controller.abort('cancelled');
    };
    try {
      await boxes.login(
        space,
        {
          screen: (screen) => goOn(updateFigmaLogin(sql, space, { state: 'waiting', screen })),
          saving: () => goOn(updateFigmaLogin(sql, space, { state: 'saving' })),
        },
        controller.signal,
      );
      if (await finishFigmaLogin(sql, space)) this.print('someone connected their Figma');
    } catch (e) {
      const known = (e as Error).name === 'FigmaLoginFailed';
      if (!known) this.print(`sign-in failed: ${(e as Error).message}`);
      const error = known
        ? (e as Error).message
        : 'The sign-in could not start. Try again, or ask the admin.';
      await updateFigmaLogin(sql, space, { state: 'failed', error });
    }
  }
}
