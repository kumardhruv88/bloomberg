'use client';

import { parseCommand, type PanelId } from '@kuber/core';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearch } from '../data/hooks';
import { suggest, type Suggestion } from '../data/search';
import { commandInputs, targetPanel, useTerminal } from '../store';

export function CommandInput({ id, placeholder }: { id: PanelId; placeholder: string }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [navigated, setNavigated] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const run = useTerminal((s) => s.run);
  const back = useTerminal((s) => s.back);
  const focus = useTerminal((s) => s.focus);

  const query = useDebounced(text, 120);
  const search = useSearch(open ? query : '');
  const securities = useMemo(() => search.data ?? [], [search.data]);
  const items = useMemo(() => (open ? suggest(text, securities) : []), [open, text, securities]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    commandInputs.set(id, el);
    return () => {
      commandInputs.delete(id);
    };
  }, [id]);

  useEffect(() => {
    setActive(0);
    setNavigated(false);
  }, [text]);

  /** Ctrl/⌘+Enter runs in another panel (the linked one first) and leaves this panel as it is. */
  const elsewhere = useRef(false);

  function submit(command: string) {
    run(elsewhere.current ? targetPanel(id) : id, command);
    elsewhere.current = false;
    setText('');
    setOpen(false);
    inputRef.current?.blur();
  }

  function choose(item: Suggestion) {
    submit(item.command);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setOpen(true);
        setNavigated(true);
        setActive((a) => Math.min(a + 1, Math.max(items.length - 1, 0)));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setNavigated(true);
        setActive((a) => Math.max(a - 1, 0));
        break;
      case 'Tab':
        if (items[active]) {
          e.preventDefault();
          setText(items[active].command + ' ');
        }
        break;
      case 'Enter': {
        e.preventDefault();
        elsewhere.current = e.ctrlKey || e.metaKey;
        const item = items[active];
        if (navigated && item) {
          choose(item);
          break;
        }
        const parsed = parseCommand(text);
        const typedTicker = parsed.kind === 'run' ? parsed.security?.ticker : undefined;
        // Only second-guess the user when search results are current for what they typed.
        const resultsCurrent = query === text && !search.isFetching;
        const known =
          !typedTicker || !resultsCurrent || securities.some((s) => s.ticker === typedTicker);
        // Free text like "apple" or "reliance" → take the best suggestion.
        if ((parsed.kind === 'error' || !known) && items[0]) choose(items[0]);
        else submit(text);
        break;
      }
      case 'Escape':
        e.preventDefault();
        if (text) {
          setText('');
          setOpen(false);
        } else {
          back(id);
          inputRef.current?.blur();
        }
        break;
      case 'Backspace':
        if (text === '') {
          e.preventDefault();
          back(id);
        }
        break;
    }
  }

  return (
    <div className="relative min-w-0 flex-1">
      <input
        ref={inputRef}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          focus(id);
          setOpen(true);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        role="combobox"
        aria-expanded={open && items.length > 0}
        aria-controls={listId}
        aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
        aria-label={`Panel ${id} command`}
        className="h-[1.375rem] w-full rounded-sm bg-transparent px-1.5 font-mono text-[0.75rem] font-semibold uppercase text-chrome-text caret-amber-500 placeholder:font-normal placeholder:normal-case placeholder:text-chrome-muted focus:bg-white/10 focus:outline-none"
      />
      {open && items.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 top-[1.625rem] z-50 w-[26.25rem] max-w-[90vw] overflow-hidden border border-line-strong bg-surface py-1 text-text shadow-[var(--shadow-pop)]"
        >
          {items.map((item, i) => (
            <li
              key={item.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(item);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-3 px-3 py-1 ${
                i === active ? 'bg-amber-50' : ''
              }`}
            >
              <span
                className={`w-12 shrink-0 text-[0.625rem] font-semibold uppercase tracking-wide ${
                  item.type === 'function' ? 'text-blue-600' : 'text-amber-text'
                }`}
              >
                {item.type === 'function' ? 'Func' : item.info.assetClass}
              </span>
              <span className="w-36 shrink-0 truncate font-mono text-[0.75rem] font-semibold">
                {item.label}
              </span>
              <span className="truncate text-[0.75rem] text-text-2">{item.detail}</span>
            </li>
          ))}
          <li className="mt-1 border-t border-line px-3 pt-1 font-mono text-[0.625rem] text-text-3">
            ↑↓ select · Enter run · Ctrl+Enter other panel · Tab complete · Esc back
          </li>
        </ul>
      )}
    </div>
  );
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}
