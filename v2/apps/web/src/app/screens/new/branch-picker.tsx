'use client';

import { useId, useState } from 'react';
import { input } from '@/lib/ui';

const SHOWN = 50;

/**
 * A searchable branch list. The browser's own `<datalist>` hides every branch that does not match what is
 * already typed and shows no arrow, so people thought it was broken. Any name can still be typed: the server
 * checks it exists (Bitbucket lists only the 100 newest here).
 */
export function BranchPicker({
  branches,
  value,
  onChange,
}: {
  branches: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const q = value.trim().toLowerCase();
  const matches = branches.filter((b) => !q || b.toLowerCase().includes(q));
  const shown = matches.slice(0, SHOWN);

  const pick = (b: string) => {
    onChange(b);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return setOpen(true);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (shown.length ? (a + step + shown.length) % shown.length : 0));
    } else if (e.key === 'Enter' && open && shown[active]) {
      e.preventDefault(); // pick the branch, do not send the form
      pick(shown[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <input
        id="base"
        name="base"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder="Click to choose, or type to search (e.g. release-18)"
        className={`${input} w-full pr-8 font-mono`}
        autoComplete="off"
        spellCheck={false}
        required
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Show branches"
        onMouseDown={(e) => {
          e.preventDefault(); // keep the focus in the box
          setOpen((o) => !o);
        }}
        className="absolute inset-y-0 right-0 px-2 text-haze hover:text-fog"
      >
        ▾
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-10 mt-2 max-h-72 w-full animate-[pop_.25s_var(--ease-out-soft)] overflow-auto rounded-2xl border border-line-strong bg-ink-850 p-1.5 text-sm shadow-[0_30px_60px_-24px_rgb(94_20_40/0.45)]"
        >
          {shown.map((b, i) => (
            <li
              key={b}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // mousedown, not click: a click would come after the box loses focus and the list closes
              onMouseDown={(e) => {
                e.preventDefault();
                pick(b);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer rounded-lg px-3 py-2 font-mono text-xs ${
                i === active ? 'bg-ink-700 text-fog' : 'text-mist'
              } ${b === value ? 'font-semibold text-spark!' : ''}`}
            >
              {b}
            </li>
          ))}
          {matches.length > SHOWN && (
            <li className="px-3 py-1.5 text-xs text-haze">
              {matches.length - SHOWN} more: type more of the name.
            </li>
          )}
          {shown.length === 0 && (
            <li className="px-3 py-1.5 text-xs text-haze">
              {branches.length === 0
                ? 'Could not list branches. Type the name.'
                : 'Not in the newest branches. Type the full name: it is checked when you press Build.'}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
