// The Figma box's door: exports frames with Design Twin when the worker asks. No folder polling.
// Plain Node, no packages: it runs inside the Figma image.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = Number(process.env.EXPORT_PORT ?? 7080);
const FILE_KEY =
  /figma\.com\/(?:design|file)\/([A-Za-z0-9]+)/.exec(process.env.FIGMA_FILE_URL ?? '')?.[1] ?? null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What start.sh is doing now. */
async function state() {
  try {
    return (await readFile('/tmp/state', 'utf8')).trim();
  } catch {
    return '';
  }
}
const ready = async () => (await state()) === 'READY';

/** The same in one word, for the worker. */
function phase(now) {
  if (now === 'READY') return 'ready';
  if (now === 'SIGNED IN') return 'signed-in';
  if (now === 'saving the login') return 'saving';
  if (now.startsWith('LOGIN')) return 'login';
  if (now.startsWith('FAILED')) return 'failed';
  return 'starting';
}

function run(cmd, args, cwd) {
  return new Promise((resolve) => {
    const c = spawn(cmd, args, { cwd });
    let out = '';
    c.stdout.on('data', (d) => (out += d));
    c.stderr.on('data', (d) => (out += d));
    c.on('error', (e) => resolve({ code: 127, out: String(e) }));
    c.on('close', (code) => resolve({ code: code ?? 1, out }));
  });
}

/** One Figma window: exports run one after the other. */
let queue = Promise.resolve();
const serial = (fn) => {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
};

async function exportFrames(figmaUrl, nodeIds) {
  for (let i = 0; i < 120 && !(await ready()); i++) await sleep(5000);
  if (!(await ready())) throw new Error('Figma is not ready (not logged in, or still starting).');
  const dir = await mkdtemp(join(tmpdir(), 'export-'));
  for (const id of nodeIds) {
    const u = new URL(figmaUrl);
    u.searchParams.set('node-id', id.replace(':', '-'));
    let last = '';
    let ok = false;
    for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
      const r = await run('timeout', ['600', 'dtwin', 'pull', '--node', u.toString()], dir);
      ok = r.code === 0;
      last = r.out;
      if (!ok) await sleep(20000);
    }
    if (!ok) {
      await rm(dir, { recursive: true, force: true });
      throw new Error(`frame ${id}: ${last.split('\n').slice(-3).join(' ')}`);
    }
  }
  return dir;
}

createServer(async (req, res) => {
  const fail = (code, msg) => {
    res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(msg);
  };
  if (req.method === 'GET' && req.url === '/status') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ phase: phase(await state()), fileKey: FILE_KEY }));
  }
  if (req.method !== 'POST' || req.url !== '/export') return fail(404, 'not found');
  let body = '';
  for await (const c of req) body += c;
  let input;
  try {
    input = JSON.parse(body);
  } catch {
    return fail(400, 'body must be JSON');
  }
  const { figmaUrl, nodeIds } = input ?? {};
  if (
    typeof figmaUrl !== 'string' ||
    !/^https:\/\/(www\.)?figma\.com\/(design|file)\/[A-Za-z0-9]+/.test(figmaUrl)
  )
    return fail(400, 'not a Figma design link');
  if (
    !Array.isArray(nodeIds) ||
    nodeIds.length === 0 ||
    !nodeIds.every((n) => typeof n === 'string' && /^\d+:\d+$/.test(n))
  )
    return fail(400, 'bad frame ids');
  let dir;
  try {
    dir = await serial(() => exportFrames(figmaUrl, nodeIds));
  } catch (e) {
    return fail(502, e.message);
  }
  res.writeHead(200, { 'content-type': 'application/x-tar' });
  const tar = spawn('tar', ['-C', dir, '-cf', '-', 'design']);
  tar.stdout.pipe(res);
  tar.on('close', () => rm(dir, { recursive: true, force: true }));
}).listen(PORT, () => console.log(`export server on ${PORT}`));
