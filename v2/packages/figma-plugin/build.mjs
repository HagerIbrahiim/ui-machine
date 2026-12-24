// Makes dist/: Design Twin's own export code (MIT) with our small part after it, and our window.
// The website adds manifest.json and its own address when someone downloads the plugin.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = import.meta.dirname;
const twin = dirname(dirname(fileURLToPath(import.meta.resolve('@design-twin/dtwin/figma-plugin/code.js'))));
const dist = join(here, 'dist');
await mkdir(dist, { recursive: true });
const [theirs, exports, ours, page, pack] = await Promise.all([
  readFile(join(twin, 'figma-plugin', 'code.js'), 'utf8'),
  readFile(join(here, 'src', 'export.js'), 'utf8'),
  readFile(join(here, 'src', 'main.js'), 'utf8'),
  readFile(join(here, 'src', 'ui.html'), 'utf8'),
  readFile(join(here, 'src', 'pack.js'), 'utf8'),
]);
// Every export goes through ours, which also works while other windows cover Figma.
const code = theirs
  .replace(/\b(node|n)\.exportAsync\(/g, 'uimExport($1, ')
  // Both are very slow on big pictures, and Figma stands still meanwhile.
  .replace('function toBase64(bytes) {', '$& return figma.base64Encode(bytes);')
  .replace('function contentHash(a) {', '$& a = uimShort(a);')
  // Links that designers attach to a frame: nothing here uses them, and Figma never answers while it is covered.
  .replace('async function devResources(node) {', '$& return undefined;');
const expected = [
  /uimExport\(/,
  /figma\.base64Encode/,
  /uimShort\(/,
  /devResources\(node\) \{ return undefined;/,
];
if (/\.exportAsync\(/.test(code) || !expected.every((e) => e.test(code)))
  throw new Error("Design Twin's exports have changed");
await writeFile(join(dist, 'code.js'), `${exports}\n${code}\n${ours}`);
// The window is one file, so pack.js goes inside it.
const place = '/* pack.js goes here */';
if (!page.includes(place)) throw new Error('ui.html has no place for pack.js');
await writeFile(
  join(dist, 'ui.html'),
  page.replace(place, () => pack.replaceAll('export function', 'function')),
);
await copyFile(join(twin, 'LICENSE'), join(dist, 'LICENSE-design-twin.txt'));
