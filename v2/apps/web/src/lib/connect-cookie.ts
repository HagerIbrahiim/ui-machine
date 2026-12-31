/** The plugin request to go back to after the login. */
export const CONNECT_COOKIE = 'uim_connect_figma';
/** The key of the Figma sign-in made in the setup script, taken by the login. */
export const SETUP_COOKIE = 'uim_figma_setup';

/** An hour: a first login to Bitbucket can take a while, and without this the person signs in to Figma again. */
export const SETUP_SECONDS = 3600;

/** Both are only for the login that follows, so they end soon and go to its pages only. */
export const connectCookie = (publicUrl: URL, maxAge = 600) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: publicUrl.protocol === 'https:',
  path: '/auth',
  maxAge,
});
