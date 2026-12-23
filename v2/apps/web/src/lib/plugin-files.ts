import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { zipSync } from 'fflate';

/** Made by `npm run build -w @uim/figma-plugin`. */
const DIR = () => process.env.UIM_PLUGIN_DIR ?? join(process.cwd(), '../../packages/figma-plugin/dist');
const FOLDER = 'ui-machine-figma';

/** The plugin as a zip. It knows only this website's address, and Figma lets it reach no other. */
export async function pluginZip(publicUrl: URL): Promise<Blob> {
  const site = publicUrl.origin;
  const file = (name: string) => readFile(join(/* turbopackIgnore: true */ DIR(), name));
  const [code, ui, license] = await Promise.all([
    file('code.js'),
    file('ui.html'),
    file('LICENSE-design-twin.txt'),
  ]);
  const manifest = {
    name: 'UI Machine',
    id: 'ui-machine',
    api: '1.0.0',
    main: 'code.js',
    ui: 'ui.html',
    editorType: ['figma'],
    documentAccess: 'dynamic-page',
    permissions: ['teamlibrary'],
    // To know which file a frame is from.
    enablePrivatePluginApi: true,
    networkAccess: { allowedDomains: [site], reasoning: 'Sends the frames you pick to your UI Machine.' },
  };
  const zip = zipSync({
    [FOLDER]: {
      'manifest.json': Buffer.from(JSON.stringify(manifest, null, 2)),
      'code.js': code,
      'ui.html': Buffer.from(ui.toString('utf8').replace("'__SITE__'", () => JSON.stringify(site))),
      'LICENSE-design-twin.txt': license,
    },
  });
  return new Blob([new Uint8Array(zip)]);
}
