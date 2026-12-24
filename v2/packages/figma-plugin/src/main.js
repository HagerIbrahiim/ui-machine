/* global figma, uimTick */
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
      case 'uim-tick':
        uimTick();
        break;
      case 'uim-load':
        // Figma loads the pages of a file only while it is in view. Once all are here, a frame can be read any time.
        figma.loadAllPagesAsync().then(
          () => figma.ui.postMessage({ type: 'uim-loaded' }),
          (e) => figma.ui.postMessage({ type: 'uim-loaded', error: String((e && e.message) || e) }),
        );
        break;
      case 'uim-open':
        figma.openExternal(m.url);
        break;
    }
  });
})();
