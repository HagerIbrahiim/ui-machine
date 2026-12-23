/* global figma */
// UI Machine's part of the plugin's main side. Design Twin's code above it does the export; this keeps the
// connection's key and opens the website. It listens next to Design Twin's own listener, which ignores "uim-…".
(() => {
  const KEY = 'uiMachineKey';
  figma.ui.on('message', async (m) => {
    switch (m && m.type) {
      case 'uim-start':
        figma.ui.postMessage({ type: 'uim-key', key: (await figma.clientStorage.getAsync(KEY)) || null });
        break;
      case 'uim-save-key':
        await figma.clientStorage.setAsync(KEY, m.key || null);
        break;
      case 'uim-open':
        figma.openExternal(m.url);
        break;
    }
  });
})();
