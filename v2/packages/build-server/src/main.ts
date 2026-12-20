import { BUILD_SERVER_PORT, type BuildRunner } from '@uim/core';
import { buildServer } from './index.ts';

const runners: Record<string, () => Promise<BuildRunner>> = {
  'android-compose': async () => (await import('@uim/adapter-compose/build')).composeBuildRunner(),
};

const adapter = process.env.ADAPTER ?? '';
const token = process.env.BUILD_TOKEN ?? '';
const make = runners[adapter];
if (!make || token.length < 32) {
  console.error(`build box: unknown ADAPTER "${adapter}" or missing BUILD_TOKEN`);
  process.exit(1);
}
const secretNames = (process.env.SECRET_NAMES ?? '').split(',').filter(Boolean);
const secrets = secretNames.map((n) => process.env[n] ?? '').filter(Boolean);

buildServer({ runner: await make(), token, secrets }).listen(BUILD_SERVER_PORT, () => {
  console.log(`build box ready (${adapter}) on port ${BUILD_SERVER_PORT}`);
});
