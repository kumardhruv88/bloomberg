'use client';

import { useEffect } from 'react';
import { isDue, useAgents, type AgentContext } from '../data/agents';
import { useDataMode } from '../data/mode';
import { usePortfolio } from '../data/portfolio';
import { useWatchlists } from '../data/watchlists';

const TICK_MS = 60_000;
const FIRST_TICK_MS = 8_000;

/** What agents read: the first watchlist and the portfolio's holdings. */
export function agentContext(): AgentContext {
  return {
    watchlist: useWatchlists.getState().lists[0]?.symbols ?? [],
    holdings: usePortfolio.getState().holdings.map((h) => h.symbol),
  };
}

/**
 * Runs scheduled agents while the terminal is open, one per minute at most so Ask KUBER's rate
 * limit is never hit by agents alone. Renders nothing; notes appear in NOTE.
 */
export function AgentRunner() {
  const live = useDataMode((s) => s.mode === 'live' && s.reachable !== false);

  useEffect(() => {
    if (!live) return;
    const tick = () => {
      const { agents, running, run } = useAgents.getState();
      if (running.length > 0) return;
      const due = agents.find((a) => isDue(a, new Date()));
      if (due) void run(due.id, agentContext());
    };
    const first = window.setTimeout(tick, FIRST_TICK_MS);
    const timer = window.setInterval(tick, TICK_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [live]);

  return null;
}
