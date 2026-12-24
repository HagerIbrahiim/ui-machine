import type { ReactNode } from 'react';

const Line = ({ children, className = 'h-5 w-5' }: { children: ReactNode; className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {children}
  </svg>
);

type P = { className?: string };

export const Check = (p: P) => (
  <Line {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Line>
);
export const Arrow = (p: P) => (
  <Line {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Line>
);
export const Plus = (p: P) => (
  <Line {...p}>
    <path d="M12 5v14M5 12h14" />
  </Line>
);
export const Close = (p: P) => (
  <Line {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Line>
);
export const Branch = (p: P) => (
  <Line {...p}>
    <circle cx="6" cy="5" r="2.2" />
    <circle cx="6" cy="19" r="2.2" />
    <circle cx="18" cy="8" r="2.2" />
    <path d="M6 7.2v9.6M18 10.2c0 4-6 3.4-10.4 7" />
  </Line>
);
/** The machine's sign. */
export const Star = ({ className = 'h-5 w-5' }: P) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
    <path d="M12 1.5l2.9 7.6 7.6 2.9-7.6 2.9L12 22.5l-2.9-7.6L1.5 12l7.6-2.9z" />
  </svg>
);
export const FigmaMark = ({ className = 'h-5 w-5' }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path d="M12 1.5H8.5a3.5 3.5 0 000 7H12z" fill="#ff7262" />
    <path d="M12 1.5h3.5a3.5 3.5 0 010 7H12z" fill="#ff9b8c" />
    <path d="M12 8.5H8.5a3.5 3.5 0 000 7H12z" fill="#b98cff" />
    <circle cx="15.5" cy="12" r="3.5" fill="#5cc8ff" />
    <path d="M12 15.5H8.5A3.5 3.5 0 1012 19z" fill="#45e0a0" />
  </svg>
);
export const ClaudeMark = ({ className = 'h-5 w-5' }: P) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    stroke="#ff9a72"
    strokeWidth="2.3"
    strokeLinecap="round"
    aria-hidden
  >
    <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4" />
  </svg>
);
export const GitHubMark = ({ className = 'h-5 w-5' }: P) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
    <path d="M12 1.6a10.4 10.4 0 00-3.3 20.3c.5.1.7-.2.7-.5v-1.8c-2.9.6-3.5-1.4-3.5-1.4-.5-1.2-1.2-1.5-1.2-1.5-.9-.6.1-.6.1-.6 1 .1 1.6 1.1 1.6 1.1.9 1.6 2.4 1.1 3 .9.1-.7.4-1.1.7-1.4-2.3-.3-4.7-1.2-4.7-5.1 0-1.1.4-2.1 1-2.8 0-.3-.4-1.3.2-2.8 0 0 .8-.3 2.8 1.1a9.700 9.700 0 015.200 0c2-1.400 2.800-1.100 2.800-1.100.6 1.500.2 2.500.1 2.800.700.700 1.100 1.600 1.100 2.800 0 4-2.400 4.900-4.700 5.100.4.3.7 1 .7 1.900v2.900c0 .3.2.6.7.5A10.400 10.400 0 0012 1.600z" />
  </svg>
);
export const BitbucketMark = ({ className = 'h-5 w-5' }: P) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
    <path d="M2.200 3.500a.7.7 0 00-.7.800l2.800 16.200c.1.500.500.800 1 .800h13.600c.300 0 .600-.200.700-.600l2.900-16.400a.7.7 0 00-.7-.800zm12 11.800H9.900L8.700 8.900h6.600z" />
  </svg>
);
export const ProviderMark = ({ provider, className }: { provider: string; className?: string }) =>
  provider === 'github' ? <GitHubMark className={className} /> : <BitbucketMark className={className} />;
