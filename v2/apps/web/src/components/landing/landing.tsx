import Link from 'next/link';
import type { ReactNode } from 'react';
import { Arrow, ProviderMark, Star } from '../icons';
import { Pip } from '../pip';
import { ErrorNote, tokenUrl } from '@/lib/ui';
import { MorphStage } from './morph-stage';
import { Story } from './story';

export interface SignIn {
  id: string;
  label: string;
  /** A token of your own works too, beside the button. */
  token: boolean;
}

/** The front door. `signIn` is null for people who are already in: they get a way back to their screens. */
export function Landing({ signIn, error }: { signIn: SignIn[] | null; error?: string }) {
  return (
    <div className="bleed overflow-x-clip">
      <MorphStage>
        {signIn && (
          <p className="absolute top-7 left-6 flex items-center gap-2 text-sm font-semibold">
            <Star className="h-5 w-5 text-spark" /> UI Machine
          </p>
        )}
        <h1 className="display text-[clamp(2.7rem,6vw,5.2rem)]">Your design becomes code</h1>
        <p className="mx-auto mt-4 max-w-[27rem] leading-relaxed md:mt-6 md:text-lg text-mist md:mx-0">
          Paste a Figma link. The machine writes the screen in your app&rsquo;s own style, checks it against
          the design, and opens the pull request.
        </p>
        <Enter signIn={signIn} error={error} />
      </MorphStage>

      <Story />

      <section className="mx-auto grid max-w-[1240px] gap-5 px-6 pt-28 pb-16 md:grid-cols-6">
        <Fact className="md:col-span-4" title="It writes like your team">
          It reads your theme, your components and your rules first, and uses them. No second button style, no
          colour typed by hand.
          <div className="mt-8 flex flex-wrap gap-2 font-mono text-xs">
            {['theme.colors', 'PrimaryButton', 'TopBar', 'strings.redeem', 'spacing.md'].map((t) => (
              <span
                key={t}
                className="rounded-lg border border-line-strong bg-ink-950/50 px-3 py-1.5 text-built transition-transform duration-500 ease-spring hover:-translate-y-1 hover:rotate-2"
              >
                {t}
              </span>
            ))}
          </div>
        </Fact>
        <Fact className="md:col-span-2" title="Your branch is safe">
          The code goes on a new branch and comes to you as a pull request. You read it, you merge it.
        </Fact>
        <Fact className="md:col-span-2" title="Your own accounts">
          Screens are built with your own Claude, and designs are read by your own Figma.
        </Fact>
        <Fact className="md:col-span-4" title="Secrets stay secret">
          Build values are encrypted and never shown again, not even to you. Only the build gets them; Claude
          never does.
        </Fact>
      </section>

      <section className="reveal mx-auto flex max-w-[1240px] flex-col items-center px-6 pt-20 pb-28 text-center">
        <Pip mood="happy" className="w-32" />
        <h2 className="display mt-8 max-w-3xl text-[clamp(2.2rem,4.6vw,4rem)]">
          Your next screen is one link away
        </h2>
        <Enter signIn={signIn} centred />
      </section>
    </div>
  );
}

function Fact({ title, children, className }: { title: string; children: ReactNode; className: string }) {
  return (
    <article data-glow className={`panel reveal p-8 ${className}`}>
      <h3 className="mb-3 text-xl font-bold tracking-tight">{title}</h3>
      <div className="max-w-lg leading-relaxed text-mist">{children}</div>
    </article>
  );
}

function Enter({ signIn, error, centred }: { signIn: SignIn[] | null; error?: string; centred?: boolean }) {
  if (!signIn)
    return (
      <div className="mt-10">
        <Link href="/" className="btn btn-spark px-6! py-3.5! text-base!">
          Go to my screens <Arrow />
        </Link>
      </div>
    );
  return (
    <div className={`mt-6 md:mt-9 ${centred ? '' : 'max-w-xl'}`}>
      <ErrorNote error={error} />
      <div className={`flex flex-wrap gap-3 justify-center ${centred ? '' : 'md:justify-start'}`}>
        {signIn.map((p, i) => (
          <a
            key={p.id}
            href={`/auth/${p.id}/start`}
            className={`btn px-6! py-3.5! text-base! ${i === 0 ? 'btn-spark' : 'btn-quiet'}`}
          >
            <ProviderMark provider={p.id} />
            Continue with {p.label}
          </a>
        ))}
        {signIn.length === 0 && (
          <p className="note note-bad">No login is set up yet: add the GitHub or Bitbucket app settings.</p>
        )}
      </div>
      <p className="mt-5 text-sm text-haze">
        No new password. You can connect the other account later.
        {signIn
          .filter((p) => p.token)
          .map((p) => (
            <span key={p.id}>
              {' '}
              <a href={tokenUrl(p.id)} className="link">
                Use a {p.label} token
              </a>
            </span>
          ))}
      </p>
    </div>
  );
}
