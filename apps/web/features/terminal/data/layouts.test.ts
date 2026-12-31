import { createWorkspace, executeCommand, getFunction, parseCommand } from '@kuber/core';
import { describe, expect, it } from 'vitest';
import { AVAILABLE_FUNCTIONS } from '../functions/available';
import { findLayout, PRESETS, restore, snapshot } from './layouts';

describe('saved layouts', () => {
  it('round-trips views, links and layout, without history or menu picks', () => {
    let ws = createWorkspace();
    ws = executeCommand(ws, 3, parseCommand('TCS IN FA period=quarterly'));
    ws = executeCommand(ws, 1, parseCommand('4'));
    ws = { ...ws, layout: '2' };
    const saved = snapshot(ws, 'Mine', 'my-1', new Date('2026-12-16T00:00:00Z'));
    expect(saved.panels[1]!.args).toEqual({});
    expect(saved.panels[3]).toMatchObject({ fn: 'FA', args: { period: 'quarterly' } });

    const back = restore(saved);
    expect(back.layout).toBe('2');
    expect(back.panels[3]).toMatchObject({ fn: 'FA', security: { ticker: 'TCS', market: 'IN' } });
    expect(back.panels[3].history).toEqual([]);
    expect(back.panels[1].link).toBe('amber');
  });

  it('restores global panels without a leftover security', () => {
    const morning = findLayout(PRESETS, 'Morning scan')!;
    const ws = restore(morning);
    expect(ws.panels[1].fn).toBe('WEI');
    expect(ws.panels[1].security).toBeUndefined();
    expect(ws.panels[3].args).toEqual({ topic: 'markets' });
  });

  it('links every research panel', () => {
    const ws = restore(findLayout(PRESETS, 'research')!);
    expect(Object.values(ws.panels).every((p) => p.link === 'amber')).toBe(true);
  });

  it('opens a layout saved when there were four panels', () => {
    const saved = snapshot(createWorkspace(), 'Old', 'my-2');
    for (const id of [5, 6, 7, 8] as const) delete saved.panels[id];
    const ws = restore({ ...saved, layout: '4' });
    expect(ws.layout).toBe('4');
    expect(ws.panels[8].fn).toBe('GLCO');
  });

  it('only uses functions that run, and gives a security to those that need one', () => {
    for (const desk of PRESETS)
      for (const v of Object.values(desk.panels)) {
        expect(AVAILABLE_FUNCTIONS.has(v.fn), `${desk.id} ${v.fn}`).toBe(true);
        expect(!getFunction(v.fn)!.requiresSecurity || !!v.security, `${desk.id} ${v.fn}`).toBe(
          true,
        );
      }
  });
});
