// Makes the box's copy of Design Twin's plugin, in the folder given: with our faster export code, and with the
// bridge's token, which the plugin otherwise asks a person to paste. Both sides live in this box.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { faster } from './faster.mjs';

const { HOME } = process.env;
const js = join(process.argv[2], 'code.js');
const token = readFileSync(join(HOME, '.config/design-twin/bridge-token'), 'utf8').trim();
const ask = 'typeof token === "string" ? token : ""';
const code = readFileSync(js, 'utf8');
if (!token || code.split(ask).length !== 2)
  throw new Error('this Design Twin version stores its token differently');
const ours = readFileSync(join(import.meta.dirname, 'export.js'), 'utf8');
writeFileSync(js, `${ours}\n${faster(code.replace(ask, () => JSON.stringify(token)))}`);
