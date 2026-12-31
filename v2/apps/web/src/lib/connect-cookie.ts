/** The plugin request to go back to after the login. */
export const CONNECT_COOKIE = 'uim_connect_figma';
/** The key of the Figma sign-in made in the setup script, taken by the login. */
export const SETUP_COOKIE = 'uim_figma_setup';

/** Both are only for the login that follows, so they end soon and go to its pages only. */
export const connectCookie = (publicUrl: URL) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: publicUrl.protocol === 'https:',
  path: '/auth',
  maxAge: 600,
});
