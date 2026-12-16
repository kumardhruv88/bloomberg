'use client';

import type { PanelState } from '@kuber/core';
import { useEffect, useState } from 'react';
import {
  KIND_TEXT,
  MAX_AGENTS,
  noteTitle,
  SCHEDULE_TEXT,
  useAgents,
  type Agent,
  type Schedule,
} from '../data/agents';
import { useDataMode } from '../data/mode';
import { agentContext } from '../shell/agent-runner';
import { AnswerResult } from './ask';
import { SectionLabel, useOpenElsewhere, ViewFooter, ViewMessage, ViewShell } from './ui';

const inputCls =
  'h-6 rounded-sm border border-line bg-surface-2 px-1.5 focus:border-amber-500 focus:outline-none';

function when(iso: string | null): string {
  if (!iso) return 'Never run';
  const d = new Date(iso);
  return `Last run ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

function AgentRow({ agent, live }: { agent: Agent; live: boolean }) {
  const { update, remove, run } = useAgents();
  const running = useAgents((s) => s.running.includes(agent.id));
  const notes = useAgents((s) => s.notes.filter((n) => n.agentId === agent.id).length);

  return (
    <li className="border-b border-line px-3 py-2 text-[0.75rem]">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 font-semibold">
          <input
            type="checkbox"
            checked={agent.enabled}
            onChange={(e) => update(agent.id, { enabled: e.target.checked })}
            aria-label={`${agent.name} on`}
          />
          {agent.name}
        </label>
        <select
          value={agent.schedule}
          onChange={(e) => update(agent.id, { schedule: e.target.value as Schedule })}
          aria-label={`When ${agent.name} runs`}
          className={inputCls}
        >
          {(Object.keys(SCHEDULE_TEXT) as Schedule[]).map((s) => (
            <option key={s} value={s}>
              {SCHEDULE_TEXT[s]}
            </option>
          ))}
        </select>
        {agent.schedule === 'daily' && (
          <input
            type="time"
            value={agent.time}
            onChange={(e) => e.target.value && update(agent.id, { time: e.target.value })}
            aria-label={`${agent.name} time`}
            className={`${inputCls} font-mono`}
          />
        )}
        <span className="text-[0.6875rem] text-text-3">
          {when(agent.lastRunAt)} · {notes} note{notes === 1 ? '' : 's'}
        </span>
        <span className="ml-auto flex items-center gap-3">
          <button
            onClick={() => void run(agent.id, agentContext())}
            disabled={!live || running}
            className="h-6 rounded-sm bg-blue-600 px-2.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {running ? 'Running…' : 'Run now'}
          </button>
          {agent.kind === 'custom' && (
            <button
              onClick={() => remove(agent.id)}
              aria-label={`Delete ${agent.name}`}
              className="text-text-3 hover:text-down"
            >
              ×
            </button>
          )}
        </span>
      </div>
      {agent.kind === 'custom' ? (
        <textarea
          value={agent.prompt}
          onChange={(e) => update(agent.id, { prompt: e.target.value.slice(0, 1000) })}
          aria-label={`${agent.name} question`}
          rows={2}
          className="mt-1.5 w-full rounded-sm border border-line bg-surface-2 p-1.5 focus:border-amber-500 focus:outline-none"
        />
      ) : (
        <p className="mt-1 text-[0.6875rem] text-text-2">{KIND_TEXT[agent.kind]}</p>
      )}
    </li>
  );
}

/**
 * AGNT: standing questions Ask KUBER answers on a schedule while the terminal is open. Answers
 * go to NOTE with their sources.
 */
export function AgntView({ panel }: { panel: PanelState }) {
  const agents = useAgents((s) => s.agents);
  const addCustom = useAgents((s) => s.addCustom);
  const live = useDataMode((s) => s.mode === 'live' && s.reachable !== false);
  const open = useOpenElsewhere(panel.id);
  const [name, setName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const create = () => {
    if (prompt.trim().length < 10) return setProblem('Write a question of at least a few words.');
    if (!addCustom(name, prompt)) return setProblem(`You can keep up to ${MAX_AGENTS} agents.`);
    setName('');
    setPrompt('');
    setProblem(null);
  };

  return (
    <ViewShell
      footer={
        <ViewFooter
          source="Ask KUBER (Groq, Gemini) on KUBER data"
          note="Runs while the terminal is open, one agent a minute at most · kept in this browser"
        />
      }
    >
      {!live && (
        <p className="border-b border-line px-3 py-2 text-[0.75rem] text-warn">
          Agents answer through the KUBER API, which is not reachable. Scheduled runs resume when it
          is back.
        </p>
      )}
      <div className="flex items-center gap-3 border-b border-line px-3 py-1.5 text-[0.6875rem]">
        <span className="text-text-2">
          Each run asks Ask KUBER one question and saves the answer as a note.
        </span>
        <button onClick={() => open('NOTE')} className="ml-auto text-blue-600 hover:underline">
          Open NOTE
        </button>
      </div>
      <ul>
        {agents.map((a) => (
          <AgentRow key={a.id} agent={a} live={live} />
        ))}
      </ul>

      <SectionLabel>New agent</SectionLabel>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
        className="space-y-1.5 px-3 pb-3 text-[0.75rem]"
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Agent name"
          placeholder="Name, e.g. IT sector watch"
          maxLength={40}
          className={`${inputCls} w-64`}
        />
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          aria-label="Agent question"
          rows={2}
          maxLength={1000}
          placeholder="The question it asks each time, e.g. How did TCS, INFY and WIPRO move this week, and why?"
          className="w-full rounded-sm border border-line bg-surface-2 p-1.5 focus:border-amber-500 focus:outline-none"
        />
        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="h-6 rounded-sm bg-blue-600 px-2.5 font-semibold text-white hover:bg-blue-700"
          >
            Add agent
          </button>
          {problem && <span className="text-down">{problem}</span>}
        </div>
      </form>
    </ViewShell>
  );
}

/** NOTE: the inbox of agent answers, newest first. "NOTE id=…" opens one. */
export function NoteView({ panel }: { panel: PanelState }) {
  const notes = useAgents((s) => s.notes);
  const { markRead, markAllRead, deleteNote, clearNotes } = useAgents();
  const open = useOpenElsewhere(panel.id);
  const [selected, setSelected] = useState<string | null>(
    () => panel.args.id ?? useAgents.getState().notes[0]?.id ?? null,
  );
  const note = notes.find((n) => n.id === selected) ?? null;

  useEffect(() => {
    if (note && !note.read) markRead(note.id);
  }, [note, markRead]);

  if (notes.length === 0)
    return (
      <ViewMessage>
        No notes yet. Agents write here when they run.{' '}
        <button onClick={() => open('AGNT')} className="text-blue-600 hover:underline">
          Open AGNT
        </button>{' '}
        to run one now or set a schedule.
      </ViewMessage>
    );

  const unread = notes.filter((n) => !n.read).length;

  return (
    <ViewShell
      footer={
        <ViewFooter
          source="Your agents (this browser)"
          note={`${notes.length} notes · ${unread} unread · figures are checked against KUBER data`}
        />
      }
    >
      <div className="grid min-h-full @2xl:grid-cols-[16rem_1fr]">
        <div className="border-b border-line @2xl:border-r @2xl:border-b-0">
          <div className="flex items-center gap-3 border-b border-line px-3 py-1.5 text-[0.6875rem]">
            <button onClick={markAllRead} className="text-blue-600 hover:underline">
              Mark all read
            </button>
            <button onClick={clearNotes} className="text-text-3 hover:text-down">
              Clear all
            </button>
            <button onClick={() => open('AGNT')} className="ml-auto text-blue-600 hover:underline">
              AGNT
            </button>
          </div>
          <ul className="max-h-60 overflow-y-auto @2xl:max-h-none">
            {notes.map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => setSelected(n.id)}
                  aria-current={n.id === note?.id}
                  className={`block w-full border-b border-line px-3 py-1.5 text-left text-[0.75rem] hover:bg-surface-2 ${
                    n.id === note?.id ? 'bg-surface-2' : ''
                  }`}
                >
                  <span className={n.read ? 'text-text-2' : 'font-semibold text-text'}>
                    {!n.read && (
                      <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-blue-600 align-middle" />
                    )}
                    {noteTitle(n)}
                  </span>
                  {n.status === 'error' && (
                    <span className="block truncate text-[0.6875rem] text-down">{n.error}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <article className="px-4 py-3 text-[0.8125rem]">
          {note ? (
            <>
              <header className="mb-2 flex items-start gap-3">
                <div>
                  <h2 className="font-semibold text-text">{noteTitle(note)}</h2>
                  {note.question && (
                    <p className="mt-0.5 text-[0.6875rem] text-text-3">Asked: {note.question}</p>
                  )}
                </div>
                <span className="ml-auto flex shrink-0 gap-3 text-[0.6875rem]">
                  <button
                    onClick={() => markRead(note.id, false)}
                    className="text-text-3 hover:text-text"
                  >
                    Mark unread
                  </button>
                  <button
                    onClick={() => {
                      deleteNote(note.id);
                      setSelected(notes.find((n) => n.id !== note.id)?.id ?? null);
                    }}
                    className="text-text-3 hover:text-down"
                  >
                    Delete
                  </button>
                </span>
              </header>
              {note.status === 'error' ? (
                <p role="alert" className="text-down">
                  {note.error}
                </p>
              ) : (
                note.result && <AnswerResult result={note.result} onOpen={open} />
              )}
            </>
          ) : (
            <p className="text-text-2">Choose a note.</p>
          )}
        </article>
      </div>
    </ViewShell>
  );
}
