import { isUuid } from '@uim/store';

/** The plugin request to go back to after the login. */
export const CONNECT_COOKIE = 'uim_connect_figma';

/** A login that started at the Figma plugin's page goes back to it. */
export const pageAfterLogin = (connect: string | undefined) =>
  isUuid(connect) ? `/connect-figma?id=${connect}` : '/';
