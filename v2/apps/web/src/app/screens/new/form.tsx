'use client';

import { useActionState, useState, type ReactNode } from 'react';
import { createScreen, type NewScreenState } from '@/lib/actions';
import { ErrorNote, button, input, quietButton } from '@/lib/ui';
import { Check, Close, Plus } from '@/components/icons';
import { readFrame } from '@/lib/new-screen';
import { BranchPicker } from './branch-picker';
import { Preview } from './preview';

interface Row {
  key: number;
  node: string;
  state: string;
}

const MAX_FRAMES = 12;
const label = 'mb-2 block text-sm font-semibold';
const hint = 'mt-2 text-sm text-haze';

/**
 * Every field is controlled: React resets an uncontrolled form after its action runs, and a refused form must
 * keep what the user typed. The server checks everything again; the checks here only save a round trip.
 */
export function NewScreenForm({ projectId, branches }: { projectId: number; branches: string[] }) {
  const [state, action, pending] = useActionState<NewScreenState, FormData>(createScreen, {});
  const [base, setBase] = useState('');
  const [rows, setRows] = useState<Row[]>([{ key: 0, node: '', state: '' }]);
  const [defaultKey, setDefaultKey] = useState(0);
  const [screenName, setScreenName] = useState('');
  const [module, setModule] = useState('');
  const [notes, setNotes] = useState('');

  const update = (key: number, change: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const add = () =>
    setRows((rs) => [...rs, { key: Math.max(...rs.map((r) => r.key)) + 1, node: '', state: '' }]);
  const remove = (key: number) => {
    const left = rows.filter((r) => r.key !== key);
    setRows(left);
    if (key === defaultKey && left[0]) setDefaultKey(left[0].key);
  };
  const defaultIndex = Math.max(
    0,
    rows.findIndex((r) => r.key === defaultKey),
  );

  const read = rows.map((r) => (r.node.trim() ? readFrame(r.node) : null));
  const linksOk = read.every(Boolean) && read.some((f) => f?.link);
  const statesOk = rows.every((r) => r.state.trim());
  const checks = [
    { label: rows.length > 1 ? `${rows.length} Figma frames` : 'Figma frame', ok: linksOk },
    { label: rows.length > 1 ? 'A name for each state' : 'State name', ok: statesOk },
    { label: 'Screen name', ok: !!screenName.trim() },
    { label: 'Base branch', ok: !!base.trim() },
  ];
  const ready = checks.every((c) => c.ok);

  return (
    <form action={action} className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="default" value={defaultIndex} />

      <div className="min-w-0 space-y-6">
        <ErrorNote error={state.error} />

        <Part n={1} title="Show it the design" done={linksOk && statesOk}>
          <p className="mb-5 text-mist">
            In Figma, right-click the frame, choose <b className="text-fog">Copy link to selection</b>, and
            paste it here. One frame for each state of the screen.
          </p>
          <div className="space-y-3">
            {rows.map((r, i) => {
              const frame = read[i];
              return (
                <div
                  key={r.key}
                  className="animate-[rise_.45s_var(--ease-out-soft)] rounded-2xl border border-line bg-ink-950/35 p-3"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      name="frameNode"
                      aria-label={`Frame ${i + 1} link`}
                      value={r.node}
                      onChange={(e) => update(r.key, { node: e.target.value })}
                      placeholder="https://www.figma.com/design/…?node-id=…"
                      className={`${input} min-w-0 flex-1 basis-64`}
                      autoComplete="off"
                      required
                    />
                    <input
                      name="frameState"
                      aria-label={`Frame ${i + 1} state name`}
                      value={r.state}
                      onChange={(e) => update(r.key, { state: e.target.value })}
                      placeholder="State, e.g. Gold"
                      className={`${input} w-40 flex-1 sm:flex-none`}
                      autoComplete="off"
                      required
                    />
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => remove(r.key)}
                        className="rounded-lg p-1.5 text-haze transition-colors hover:bg-figma/15 hover:text-figma"
                        aria-label={`Remove frame ${i + 1}`}
                      >
                        <Close className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  {(r.node.trim() || rows.length > 1) && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-xs">
                      <p className={frame ? 'text-built' : 'text-figma'}>
                        {!r.node.trim()
                          ? ''
                          : !frame
                            ? 'Not a Figma frame link. Right-click the frame → Copy link to selection.'
                            : frame.link
                              ? `✓ Frame ${frame.nodeId}`
                              : `✓ Frame ${frame.nodeId} (paste the link instead, if no other row has one)`}
                      </p>
                      {rows.length > 1 && (
                        <label className="flex cursor-pointer items-center gap-2 text-mist">
                          <input
                            type="radio"
                            name="defaultChoice"
                            checked={r.key === defaultKey}
                            onChange={() => setDefaultKey(r.key)}
                            className="accent-spark"
                          />
                          Shown first
                        </label>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {rows.length < MAX_FRAMES && (
            <button type="button" onClick={add} className={`${quietButton} mt-4`}>
              <Plus className="h-4 w-4" /> Add a state
            </button>
          )}
        </Part>

        <Part n={2} title="Say where it goes" done={!!screenName.trim() && !!base.trim()}>
          <div className="grid gap-5 sm:grid-cols-[1fr_12rem]">
            <div>
              <label htmlFor="screenName" className={label}>
                Screen name
              </label>
              <input
                id="screenName"
                name="screenName"
                value={screenName}
                onChange={(e) => setScreenName(e.target.value)}
                placeholder="Loyalty Main Card"
                className={`${input} w-full`}
                autoComplete="off"
                required
              />
            </div>
            <div>
              <label htmlFor="module" className={label}>
                Module <span className="font-normal text-haze">(optional)</span>
              </label>
              <input
                id="module"
                name="module"
                value={module}
                onChange={(e) => setModule(e.target.value)}
                placeholder="common"
                className={`${input} w-full font-mono`}
                autoComplete="off"
              />
            </div>
          </div>
          <div className="mt-5">
            <label htmlFor="base" className={label}>
              Base branch
            </label>
            <BranchPicker branches={branches} value={base} onChange={setBase} />
            <p className={hint}>
              The code goes on a new branch made from this one, and the pull request goes back into it.
            </p>
          </div>
        </Part>

        <Part n={3} title="Anything else?" done={!!notes.trim()} optional>
          <label htmlFor="notes" className="sr-only">
            Notes (optional)
          </label>
          <textarea
            id="notes"
            name="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Anything the design does not show, e.g. which data fills the card."
            className={`${input} block w-full`}
          />
        </Part>
      </div>

      <aside className="panel lg:sticky lg:top-24">
        <Preview
          screen={screenName.trim()}
          base={base.trim()}
          states={rows.map((r, i) => ({
            name: r.state.trim(),
            ok: !!read[i],
            isDefault: r.key === defaultKey,
          }))}
          checks={checks}
          mood={pending ? 'work' : ready ? 'happy' : 'awake'}
        />
        <div className="px-6 pb-6">
          <button
            className={`w-full py-3.5! text-base! ${ready || pending ? button : quietButton}`}
            disabled={pending}
          >
            {pending ? 'Checking…' : 'Build'}
          </button>
        </div>
      </aside>
    </form>
  );
}

/** One part of the form, with its number, which turns into a tick when the part is filled in. */
function Part({
  n,
  title,
  done,
  optional,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <section data-glow className="panel p-6 sm:p-8">
      <h2 className="mb-4 flex items-center gap-3.5 text-xl font-bold tracking-tight">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm transition-all duration-500 ease-spring ${
            done ? 'rotate-[360deg] bg-built text-white' : 'border border-line-strong text-mist'
          }`}
        >
          {done ? <Check className="h-4 w-4" /> : n}
        </span>
        {title}
        {optional && <span className="text-sm font-normal text-haze">(optional)</span>}
      </h2>
      {children}
    </section>
  );
}
