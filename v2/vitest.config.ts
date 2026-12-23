import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    globalSetup: ['packages/store/test/global-setup.ts'],
    // Design Twin is published as TypeScript.
    server: { deps: { inline: [/@design-twin/] } },
    hookTimeout: 60_000,
  },
});
