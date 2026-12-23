import type { Sql } from '@uim/store';

/** One service people sign in to on the Accounts page: where its messages come, and how its logins are kept. */
export interface SignInsKind {
  /** For the worker's own log. */
  name: string;
  sql: Sql;
  channel: string;
  boxes: { sweep(inUse: () => Promise<Set<string>>): Promise<void>; removeLeftovers(): Promise<void> };
  failOpen(error: string): Promise<void>;
  inUse(): Promise<Set<string>>;
  sweepMs?: number;
  print?: (line: string) => void;
}

const RESTARTED = 'The machine restarted. Press Connect to try again.';

/** Runs the sign-ins people start on the Accounts page, and deletes logins nobody uses any more. */
export abstract class SignIns<Message extends { kind: string }> {
  private readonly open = new Map<string, AbortController>();
  private readonly active = new Set<Promise<void>>();
  private sweeping: Promise<void> = Promise.resolve();
  private stopListening: () => Promise<void> = async () => undefined;
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly kind: SignInsKind) {}

  /** One whole sign-in. It handles its own failures: the person must see why. */
  protected abstract signIn(space: string, controller: AbortController): Promise<void>;
  /** Any message that is not a new sign-in. */
  protected other(_message: Message): void {}

  protected print(line: string): void {
    (this.kind.print ?? console.log)(`${this.kind.name}: ${line}`);
  }

  protected get openCount(): number {
    return this.open.size;
  }

  async start(): Promise<void> {
    const { sql, channel, boxes, sweepMs } = this.kind;
    await boxes.removeLeftovers().catch((e: Error) => this.print(`cleanup failed: ${e.message}`));
    await this.kind.failOpen(RESTARTED);
    const l = await sql.listen(channel, (m) => this.handle(m));
    this.stopListening = () => l.unlisten().catch(() => undefined);
    this.sweep();
    this.timer = setInterval(() => this.sweep(), sweepMs ?? 10 * 60_000);
  }

  async stop(): Promise<void> {
    clearInterval(this.timer);
    await this.stopListening();
    for (const controller of this.open.values()) controller.abort(RESTARTED);
    await Promise.all(this.active);
    await this.sweeping;
  }

  private handle(text: string): void {
    try {
      const m = JSON.parse(text) as Message;
      if (m.kind === 'login') {
        const p = this.run((m as unknown as { space: string }).space).finally(() => this.active.delete(p));
        this.active.add(p);
      } else this.other(m);
    } catch (e) {
      this.print(`message ignored: ${(e as Error).message}`);
    }
    // A new sign-in replaces the person's earlier one, and a cancelled one must stop.
    this.sweep();
  }

  private async run(space: string): Promise<void> {
    if (this.open.has(space)) return;
    const controller = new AbortController();
    this.open.set(space, controller);
    try {
      await this.signIn(space, controller);
    } catch (e) {
      this.print(`sign-in failed: ${(e as Error).message}`);
    } finally {
      this.open.delete(space);
      this.sweep();
    }
  }

  /** One at a time: stops sign-ins nobody waits for, then deletes unused volumes. */
  private sweep(): void {
    this.sweeping = this.sweeping
      .then(async () => {
        const inUse = await this.kind.inUse();
        for (const [space, controller] of this.open) if (!inUse.has(space)) controller.abort('cancelled');
        await this.kind.boxes.sweep(() => this.kind.inUse());
      })
      .catch((e: Error) => this.print(`cleanup failed: ${e.message}`));
  }
}
