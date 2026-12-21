'use client';

import { useActionState, useState } from 'react';
import { createScreen, type NewScreenState } from '@/lib/actions';
import { ErrorNote, button, input } from '@/lib/ui';

interface Row {
  key: number;
  node: string;
  state: string;
}

const MAX_FRAMES = 12;
const label = 'mb-1 block text-sm font-medium';
const hint = 'mt-1 text-xs text-slate-500';

/**
 * Every field is controlled: React resets an uncontrolled form after its action runs, and a refused form must
 * keep what the user typed. The server checks everything again; the checks here only save a round trip.
 */
export function NewScreenForm({
  projectId,
  branches,
}: {
  projectId: number;
  branches: string[];
}) {
  const [state, action, pending] = useActionState<NewScreenState, FormData>(createScreen, {});
  const [base, setBase] = useState('');
  const [figmaUrl, setFigmaUrl] = useState('');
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

  return (
    <form action={action} className="space-y-5">
      <ErrorNote error={state.error} />
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="default" value={defaultIndex} />

      <div>
        <label htmlFor="base" className={label}>
          Base branch
        </label>
        <input
          id="base"
          name="base"
          list="branches"
          value={base}
          onChange={(e) => setBase(e.target.value)}
          placeholder="Type to search, e.g. release-18"
          className={`${input} w-full font-mono`}
          autoComplete="off"
          required
        />
        <datalist id="branches">
          {branches.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
        <p className={hint}>The screen&rsquo;s code goes on a new branch made from this one, and the pull request goes back into it.</p>
      </div>

      <div>
        <label htmlFor="figmaUrl" className={label}>
          Figma link
        </label>
        <input
          id="figmaUrl"
          name="figmaUrl"
          type="url"
          value={figmaUrl}
          onChange={(e) => setFigmaUrl(e.target.value)}
          placeholder="https://www.figma.com/design/…"
          className={`${input} w-full`}
          required
        />
        <p className={hint}>The link of the design file. Pictures of the frames come in a later version.</p>
      </div>

      <fieldset>
        <legend className={label}>Frames (one per state)</legend>
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={r.key} className="flex items-center gap-2">
              <input
                name="frameNode"
                aria-label={`Frame ${i + 1} id`}
                value={r.node}
                onChange={(e) => update(r.key, { node: e.target.value })}
                placeholder="57339:18059 or frame link"
                className={`${input} w-56 font-mono`}
                required
              />
              <span className="text-slate-400">=</span>
              <input
                name="frameState"
                aria-label={`Frame ${i + 1} state name`}
                value={r.state}
                onChange={(e) => update(r.key, { state: e.target.value })}
                placeholder="State name, e.g. Gold"
                className={`${input} flex-1`}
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
          ))}
        </div>
        {rows.length < MAX_FRAMES && (
          <button type="button" onClick={add} className="mt-2 text-sm font-medium text-blue-700 hover:underline">
            + Add a state
          </button>
        )}
        <p className={hint}>
          In Figma: select the frame, then right-click → Copy link to selection, and paste it here. Several
          frames make one screen with several states; the default one is shown first.
        </p>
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
