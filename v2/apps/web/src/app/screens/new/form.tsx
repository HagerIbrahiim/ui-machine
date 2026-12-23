'use client';

import { useActionState, useState } from 'react';
import { createScreen, type NewScreenState } from '@/lib/actions';
import { ErrorNote, button, input } from '@/lib/ui';
import { LIMITS, readFrame } from '@/lib/new-screen';
import { frameLink, plainName } from '@/lib/frame-names';
import { BranchPicker } from './branch-picker';

/** A design sent from the Figma plugin. */
export interface SentDesign {
  id: string;
  fileKey: string;
  fileName: string;
  frames: Array<{ nodeId: string; name: string }>;
}

interface Row {
  key: number;
  node: string;
  state: string;
}

const MAX_FRAMES = 12;
const label = 'mb-1 block text-sm font-medium';
const hint = 'mt-1 text-xs text-slate-500';

/** One row per sent frame; `key` is the frame's number. A single frame is simply the default state. */
function sentRows(design: SentDesign): Row[] {
  const one = design.frames.length === 1;
  return design.frames.map((f, key) => ({
    key,
    node: frameLink(design.fileKey, f.nodeId),
    state: one ? 'Default' : plainName(f.name, LIMITS.state),
  }));
}

/**
 * Every field is controlled: React resets an uncontrolled form after its action runs, and a refused form must
 * keep what the user typed. The server checks everything again; the checks here only save a round trip.
 */
export function NewScreenForm({
  projectId,
  branches,
  design,
}: {
  projectId: number;
  branches: string[];
  design: SentDesign | null;
}) {
  const [state, action, pending] = useActionState<NewScreenState, FormData>(createScreen, {});
  const [base, setBase] = useState('');
  const [rows, setRows] = useState<Row[]>(() =>
    design ? sentRows(design) : [{ key: 0, node: '', state: '' }],
  );
  const [defaultKey, setDefaultKey] = useState(0);
  const [screenName, setScreenName] = useState(() =>
    design ? plainName(design.frames[0]!.name, LIMITS.screen) : '',
  );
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

  return (
    <form action={action} className="space-y-5">
      <ErrorNote error={state.error} />
      <input type="hidden" name="projectId" value={projectId} />
      {design && <input type="hidden" name="design" value={design.id} />}
      <input type="hidden" name="default" value={defaultIndex} />

      <div>
        <label htmlFor="base" className={label}>
          Base branch
        </label>
        <BranchPicker branches={branches} value={base} onChange={setBase} />
        <p className={hint}>
          The screen&rsquo;s code goes on a new branch made from this one, and the pull request goes back into
          it.
        </p>
      </div>

      <fieldset>
        <legend className={label}>Figma frames (one per state)</legend>
        <p className="mb-2 text-xs text-slate-500">
          {design ? (
            <>From {design.fileName}. Name each frame&rsquo;s state, e.g. Gold, Empty or Error.</>
          ) : (
            <>
              In Figma: right-click the frame → <span className="font-medium">Copy link to selection</span>,
              then paste it here and name the state. Several frames make one screen with several states.
            </>
          )}
        </p>
        <div className="space-y-2">
          {rows.map((r, i) => {
            const frame = r.node.trim() ? readFrame(r.node) : null;
            return (
              <div key={r.key}>
                <div className="flex items-center gap-2">
                  {design ? (
                    <>
                      <input type="hidden" name="frameNode" value={r.node} />
                      <img
                        src={`/designs/${design.id}/picture/${r.key}`}
                        alt=""
                        className="h-24 w-24 rounded border border-slate-200 bg-slate-50 object-contain"
                      />
                      <span className="min-w-0 flex-1 truncate text-sm">{design.frames[r.key]!.name}</span>
                    </>
                  ) : (
                    <input
                      name="frameNode"
                      aria-label={`Frame ${i + 1} link`}
                      value={r.node}
                      onChange={(e) => update(r.key, { node: e.target.value })}
                      placeholder="https://www.figma.com/design/…?node-id=…"
                      className={`${input} min-w-0 flex-1`}
                      required
                    />
                  )}
                  <span className="text-slate-400">=</span>
                  <input
                    name="frameState"
                    aria-label={`Frame ${i + 1} state name`}
                    value={r.state}
                    onChange={(e) => update(r.key, { state: e.target.value })}
                    placeholder="State, e.g. Gold"
                    className={`${input} w-40`}
                    required
                  />
                  <label className="flex items-center gap-1 text-xs text-slate-600">
                    <input
                      type="radio"
                      name="defaultChoice"
                      checked={r.key === defaultKey}
                      onChange={() => setDefaultKey(r.key)}
                    />
                    default
                  </label>
                  <button
                    type="button"
                    onClick={() => remove(r.key)}
                    disabled={rows.length === 1}
                    className="px-1 text-slate-400 hover:text-red-700 disabled:invisible"
                    aria-label={`Remove frame ${i + 1}`}
                  >
                    ✕
                  </button>
                </div>
                {!design && r.node.trim() && (
                  <p className={`mt-1 text-xs ${frame ? 'text-green-700' : 'text-red-700'}`}>
                    {!frame
                      ? 'Not a Figma frame link. Right-click the frame → Copy link to selection.'
                      : frame.link
                        ? `✓ Frame ${frame.nodeId}`
                        : `✓ Frame ${frame.nodeId} (paste the link instead, if no other row has one)`}
                  </p>
                )}
              </div>
            );
          })}
        </div>
        {!design && rows.length < MAX_FRAMES && (
          <button
            type="button"
            onClick={add}
            className="mt-2 text-sm font-medium text-blue-700 hover:underline"
          >
            + Add a state
          </button>
        )}
        <p className={hint}>The default state is the one shown first.</p>
      </fieldset>

      <div className="flex gap-4">
        <div className="flex-1">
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
            required
          />
        </div>
        <div className="w-48">
          <label htmlFor="module" className={label}>
            Module
          </label>
          <input
            id="module"
            name="module"
            value={module}
            onChange={(e) => setModule(e.target.value)}
            placeholder="common"
            className={`${input} w-full font-mono`}
          />
        </div>
      </div>

      <div>
        <label htmlFor="notes" className={label}>
          Notes <span className="font-normal text-slate-500">(optional)</span>
        </label>
        <textarea
          id="notes"
          name="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="Anything the design does not show, e.g. which data fills the card."
          className={`${input} w-full`}
        />
      </div>

      <button className={`${button} disabled:opacity-50`} disabled={pending}>
        {pending ? 'Checking…' : 'Build'}
      </button>
    </form>
  );
}
