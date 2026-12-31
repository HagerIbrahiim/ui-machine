// Makes dist/: Design Twin's own export code (MIT) with our small part after it, and our window.
// The website adds manifest.json and its own address when someone downloads the plugin.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { faster } from './src/faster.mjs';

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
const code = faster(theirs).replace(/\b(node|n)\.exportAsync\(/g, 'uimExport($1, ');
if (/\.exportAsync\(/.test(code) || !/uimExport\(/.test(code))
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
