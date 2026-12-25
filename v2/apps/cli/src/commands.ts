import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  CHANNEL,
  FINISHED,
  currentPause,
  enqueue,
  ensureProject,
  findProject,
  getJob,
  listJobs,
  readLogs,
  requestCancel,
  type JobRow,
  type SecretStore,
  type Sql,
} from '@uim/store';
import { newJobId, parseRunArgs } from './args.ts';
import { parseEnvFile } from './local.ts';

/** The command line runs on local bare repos; GitHub and Bitbucket are for the website. */
const PROVIDER = 'local';

export const QUEUE_USAGE = `ui-machine enqueue <same options as run>     put a job in the queue; prints its id
ui-machine status [<job>]                     the queue, or one job
ui-machine logs <job> [--follow]              a job's log (masked)
ui-machine cancel <job>
ui-machine secrets set <repo> <NAME> [--not-secret]   the value is read from the keyboard, never typed in the command
ui-machine secrets import <repo> <NAME=value file> [--not-secret-names A,B]   all values from a file
ui-machine secrets list <repo>                names and kinds; values are never shown
ui-machine secrets delete <repo> <NAME>
ui-machine secrets history <repo>
ui-machine keygen                             a new encryption key for UIM_SECRETS_KEY`;

export interface Io {
  out: (line: string) => void;
  /** Reads a value without showing it. */
  readSecret: (prompt: string) => Promise<string>;
  user: string;
}

export async function enqueueCommand(sql: Sql, argv: string[], io: Io): Promise<string> {
  const request = parseRunArgs(argv, newJobId());
  request.requester = io.user;
  const project = await ensureProject(sql, PROVIDER, request.repo);
  await enqueue(sql, { projectId: project.id, provider: PROVIDER, request });
  const job = await getJob(sql, request.id);
  io.out(`queued ${request.id} (place ${job?.position ?? '?'} in the queue)`);
  return request.id;
}

export async function statusCommand(sql: Sql, id: string | undefined, io: Io): Promise<void> {
  const pause = await currentPause(sql);
  if (pause) io.out(`PAUSED until ${pause.until.toISOString()}: ${pause.reason}`);
  if (id) {
    const j = await getJob(sql, id);
    if (!j) throw new Error(`no job ${id}`);
    io.out(describe(j, j.position));
    if (j.result && 'prUrl' in j.result && j.result.prUrl) io.out(`pull request: ${j.result.prUrl}`);
    return;
  }
  const jobs = await listJobs(sql);
  if (jobs.length === 0) io.out('no jobs yet');
  for (const j of jobs) io.out(describe(j, null));
}

function describe(j: JobRow, position: number | null): string {
  const where = j.status === 'queued' && position ? ` · place ${position}` : '';
  const step = j.status === 'running' && j.step ? ` · ${j.step}` : '';
  const reason = j.reason && j.status !== 'done' ? ` · ${j.reason}` : '';
  const usage = j.costEstimateUsd != null ? ` · ~$${j.costEstimateUsd.toFixed(2)} at API prices` : '';
  return `${j.id}  ${j.status.padEnd(16)} ${j.request.screenName} by ${j.requester}${where}${step}${reason}${usage}`;
}

/** Prints the log; with `follow`, keeps printing new lines until the job finishes. */
export async function logsCommand(sql: Sql, id: string, follow: boolean, io: Io): Promise<void> {
  if (!(await getJob(sql, id))) throw new Error(`no job ${id}`);
  let seq = 0;
  const print = async () => {
    for (const l of await readLogs(sql, id, seq)) {
      seq = l.seq;
      const t = l.at.toISOString().slice(11, 19);
      io.out(l.kind === 'step' ? `${t} ▶ ${l.line}` : `${t}   ${l.line}`);
    }
  };
  await print();
  if (!follow) return;
  let wake: () => void = () => undefined;
  const listener = await sql.listen(CHANNEL.logs, (jobId) => jobId === id && wake());
  try {
    for (;;) {
      const job = await getJob(sql, id);
      await print();
      if (!job || FINISHED.includes(job.status)) break;
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 5000);
        wake = () => {
          clearTimeout(t);
          resolve();
        };
      });
    }
    const job = await getJob(sql, id);
    io.out(`— ${job?.status}${job?.reason ? `: ${job.reason}` : ''}`);
  } finally {
    await listener.unlisten();
  }
}

export async function cancelCommand(sql: Sql, id: string, io: Io): Promise<void> {
  const status = await requestCancel(sql, id, io.user);
  if (status === 'cancelled') io.out(`${id} cancelled`);
  else if (status === 'cancel_requested') io.out(`${id} is stopping; nothing will be pushed`);
  else io.out(`${id} is not queued or running; nothing to cancel`);
}

export async function secretsCommand(sql: Sql, store: SecretStore, argv: string[], io: Io): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { 'not-secret': { type: 'boolean' }, 'not-secret-names': { type: 'string' } },
  });
  const [action, repo, name] = positionals;
  if (!action || !repo) throw new Error(QUEUE_USAGE);
  if (action === 'set') {
    if (!name) throw new Error('give the value a NAME');
    const project = await ensureProject(sql, PROVIDER, repo);
    const value = await io.readSecret(`value for ${name} (not shown): `);
    const kind = values['not-secret'] ? 'plain' : 'secret';
    await store.set(project.id, name, value, kind, io.user);
    io.out(
      `${name} saved (${kind === 'plain' ? 'not secret: used and shown in logs' : 'secret: hidden in every log'})`,
    );
    return;
  }
  if (action === 'import') {
    if (!name) throw new Error('give the file with NAME=value lines');
    const project = await ensureProject(sql, PROVIDER, repo);
    const fromFile = parseEnvFile(await readFile(name, 'utf8'));
    const plain = new Set(
      (values['not-secret-names'] ?? '')
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean),
    );
    const unknown = [...plain].filter((n) => !(n in fromFile));
    if (unknown.length) throw new Error(`not in the file: ${unknown.join(', ')}`);
    for (const [n, v] of Object.entries(fromFile))
      await store.set(project.id, n, v, plain.has(n) ? 'plain' : 'secret', io.user);
    io.out(
      `${Object.keys(fromFile).length} values saved: ${Object.keys(fromFile)
        .map((n) => `${n} (${plain.has(n) ? 'not secret' : 'secret'})`)
        .join(', ')}`,
    );
    return;
  }
  const project = await findProject(sql, PROVIDER, repo);
  if (!project) throw new Error(`no project for ${repo} yet`);
  if (action === 'list') {
    const list = await store.list(project.id);
    if (list.length === 0) io.out('no values yet');
    for (const s of list)
      io.out(
        `${s.name.padEnd(28)} ${s.kind === 'plain' ? 'not secret' : 'secret    '}  ${s.updatedBy}  ${s.updatedAt.toISOString().slice(0, 16)}`,
      );
  } else if (action === 'delete') {
    if (!name) throw new Error('which NAME?');
    io.out((await store.delete(project.id, name, io.user)) ? `${name} deleted` : `no ${name}`);
  } else if (action === 'history') {
    for (const h of await store.history(project.id))
      io.out(`${h.at.toISOString().slice(0, 16)}  ${h.action.padEnd(6)} ${h.name}  by ${h.by}`);
  } else {
    throw new Error(QUEUE_USAGE);
  }
}
