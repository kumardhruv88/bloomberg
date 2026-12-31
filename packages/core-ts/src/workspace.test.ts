import { describe, expect, it } from 'vitest';
import { parseCommand } from './parser';
import {
  createWorkspace,
  cycleLink,
  defaultFunctionFor,
  executeCommand,
  focusPanel,
  goBack,
  setLayout,
  setLink,
  upgradeWorkspace,
  visiblePanels,
} from './workspace';

const run = (ws: ReturnType<typeof createWorkspace>, id: 1 | 2 | 3 | 4, text: string) =>
  executeCommand(ws, id, parseCommand(text));

describe('workspace engine', () => {
  it('creates a 6-panel workspace with panels 1 and 2 linked', () => {
    const ws = createWorkspace();
    expect(ws.layout).toBe('6');
    expect(ws.panels[1].link).toBe('amber');
    expect(ws.panels[2].link).toBe('amber');
    expect(ws.panels[3].link).toBeNull();
  });

  it('runs a full command and records history', () => {
    const ws = run(createWorkspace(), 1, 'MSFT US FA');
    expect(ws.panels[1]).toMatchObject({ fn: 'FA', security: { ticker: 'MSFT', market: 'US' } });
    expect(ws.panels[1].history).toHaveLength(1);
    expect(ws.panels[1].history[0]).toMatchObject({ fn: 'DES' });
  });

  it('uses the default function when only a security is typed', () => {
    expect(run(createWorkspace(), 3, 'TCS IN').panels[3].fn).toBe('DES');
    expect(run(createWorkspace(), 3, 'BTCUSD CRYPTO').panels[3].fn).toBe('GP');
    expect(defaultFunctionFor({ ticker: 'SPX', assetClass: 'INDEX' })).toBe('GP');
  });

  it('applies a function to the loaded security', () => {
    const ws = run(run(createWorkspace(), 3, 'TCS IN'), 3, 'GP period=1Y');
    expect(ws.panels[3]).toMatchObject({
      fn: 'GP',
      security: { ticker: 'TCS' },
      args: { period: '1Y' },
    });
  });

  it('errors when a security-bound function has no security', () => {
    const ws = run(createWorkspace(), 3, 'FA');
    expect(ws.panels[3].error).toMatch(/needs a security/);
    expect(ws.panels[3].fn).toBe('TOP');
  });

  it('propagates security changes to linked panels only', () => {
    const ws = run(createWorkspace(), 1, 'NVDA US');
    expect(ws.panels[2].security?.ticker).toBe('NVDA');
    expect(ws.panels[2].fn).toBe('GP');
    expect(ws.panels[3].security).toBeUndefined();
  });

  it('does not move linked global functions', () => {
    let ws = setLink(createWorkspace(), 3, 'amber'); // panel 3 shows TOP (global)
    ws = run(ws, 1, 'NVDA US');
    expect(ws.panels[3].fn).toBe('TOP');
    expect(ws.panels[3].security).toBeUndefined();
  });

  it('goes back through history and clears errors', () => {
    let ws = run(createWorkspace(), 1, 'MSFT US FA');
    ws = run(ws, 1, 'ZZ XX');
    expect(ws.panels[1].error).toBeDefined();
    ws = goBack(ws, 1);
    expect(ws.panels[1]).toMatchObject({ fn: 'DES', security: { ticker: 'AAPL' } });
    expect(ws.panels[1].error).toBeUndefined();
    expect(goBack(ws, 1)).toBe(ws); // empty history → unchanged
  });

  it('stores menu selection as an arg', () => {
    const ws = run(createWorkspace(), 1, '3');
    expect(ws.panels[1].args.menu).toBe('3');
  });

  it('does not restore transient menu selections on back', () => {
    let ws = run(createWorkspace(), 1, '2'); // DES menu item 2
    ws = run(ws, 1, 'HP'); // the view acts on the menu choice
    ws = goBack(ws, 1);
    expect(ws.panels[1].fn).toBe('DES');
    expect(ws.panels[1].args.menu).toBeUndefined();
  });

  it('opens help with topic', () => {
    const ws = run(createWorkspace(), 1, 'FA?');
    expect(ws.panels[1]).toMatchObject({ fn: 'HELP', args: { topic: 'FA' } });
  });

  it('cycles link colours including none', () => {
    let ws = createWorkspace();
    ws = cycleLink(ws, 1);
    expect(ws.panels[1].link).toBe('blue');
    ws = cycleLink(cycleLink(cycleLink(ws, 1), 1), 1);
    expect(ws.panels[1].link).toBeNull();
    expect(cycleLink(ws, 1).panels[1].link).toBe('amber');
  });

  it('keeps focus on a visible panel when layout shrinks', () => {
    let ws = focusPanel(createWorkspace(), 4);
    expect(ws.focused).toBe(4);
    ws = setLayout(ws, '2');
    expect(ws.focused).toBe(1);
    expect(focusPanel(ws, 3).focused).toBe(1);
  });

  it('shows as many panels as the layout says', () => {
    expect(visiblePanels('1')).toEqual([1]);
    expect(visiblePanels('6')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(visiblePanels('8')).toHaveLength(8);
  });

  it('upgrades a workspace saved when there were four panels', () => {
    const { panels } = createWorkspace();
    const old = {
      layout: '4',
      focused: 3,
      panels: { 1: { ...panels[1], fn: 'FA' }, 2: panels[2], 3: panels[3], 4: panels[4] },
    };
    const ws = upgradeWorkspace(old)!;
    expect(ws).toMatchObject({ layout: '4', focused: 3 });
    expect(ws.panels[1].fn).toBe('FA');
    expect(ws.panels[8].fn).toBe('GLCO');
    // A linked security change visits every panel, so none may be missing.
    expect(run(ws, 1, 'NVDA US').panels[2].security?.ticker).toBe('NVDA');
  });

  it('rejects stored data it cannot use', () => {
    expect(upgradeWorkspace(undefined)).toBeNull();
    expect(upgradeWorkspace({ layout: '9' })).toBeNull();
    expect(upgradeWorkspace({ layout: '9', focused: 7, panels: {} })).toMatchObject({
      layout: '6',
      focused: 1,
    });
  });
});
