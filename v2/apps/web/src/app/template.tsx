import type { ReactNode } from 'react';

/** Made anew on every visit to a page, so its blocks come in again. */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page">{children}</div>;
}
