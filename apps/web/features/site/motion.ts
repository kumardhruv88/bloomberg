'use client';

/**
 * Motion for the public site (docs/20-site-design-language.md §5). Four hooks, all mounted once
 * by SiteChrome unless noted; pages only add attributes.
 *
 *   useReveal()   reveals `[data-reveal]` elements (sets `data-in`) as they come 12% into view.
 *                 Stagger with style={{ '--i': n }}; wrap an h2's text in <span className="wipe">
 *                 for the heading wipe; mark h1 words with <span className="w" style={{'--w': n}}>.
 *   useSiteFx(ref) in the header: returns `lifted` (scrolled past 12px), writes `--progress`
 *                 (0..1) on `ref`, and toggles `data-paused` on off-screen `section`/`[data-loop]`
 *                 elements so their ambient loops stop.
 *   useTiltAll()  any `[data-tilt]` element tilts toward a fine pointer (max 6°, or the
 *                 attribute's number) and gets `--gx`/`--gy` for the hover light.
 *   useTilt()     the same for one element via a ref, when it lives outside the site root.
 *
 * Guarantees:
 * - Nothing is hidden without JS: hiding styles only apply under `html[data-motion]`, which an
 *   inline script (MOTION_BOOT in ./motion-boot) adds before first paint, and only without reduced motion. A CSS
 *   failsafe reveals everything after 2.5s if this hook never takes over (`data-motion-ready`).
 * - State lives in data attributes React doesn't render (`data-in`, `data-paused`), so a
 *   re-render that changes an element's className can't hide it again. Nodes are only marked once
 *   React has hydrated them (streamed boundaries hydrate after the chrome's effects run), so
 *   hydration never sees an attribute it didn't render.
 * - Reduced motion: the attribute is never set (and is removed if the preference changes), tilt
 *   never binds, and CSS stops the loops.
 * - The IntersectionObserver is backed by a rAF sweep on scroll that reveals anything already
 *   above the fold line, so a fling or an anchor jump never leaves a section invisible.
 * - Pointer values are eased in JS (no CSS transition on per-frame values) and the loop stops
 *   once settled.
 */

import { useEffect, useRef, useState, type RefObject } from 'react';

const REDUCED = '(prefers-reduced-motion: reduce)';
const FINE = '(hover: hover) and (pointer: fine)';

export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia(REDUCED).matches;
const hasFinePointer = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia(FINE).matches;

// ── hydration-safe DOM marks ──────────────────────────────────────────────────

const BOOT = typeof performance !== 'undefined' ? performance.now() : 0;
/** After this long, mark nodes regardless (a React without fiber keys must not block reveals). */
const HYDRATION_GRACE_MS = 4000;

/** Has React hydrated this node? React attaches an own `__reactFiber$…` key when it does. */
function hydrated(el: Element): boolean {
  if (performance.now() - BOOT > HYDRATION_GRACE_MS) return true;
  for (const k of Object.keys(el)) if (k.startsWith('__reactFiber$')) return true;
  return false;
}

/**
 * Runs `mark(el)` now if React has hydrated `el`, otherwise on a later frame once it has.
 * Returns a cancel function for the pending retries.
 */
function whenHydrated(): {
  run: (el: Element, mark: (el: Element) => void) => void;
  cancel: () => void;
} {
  const waiting = new Map<Element, (el: Element) => void>();
  let raf = 0;
  const flush = () => {
    raf = 0;
    for (const [el, mark] of waiting)
      if (hydrated(el)) {
        waiting.delete(el);
        mark(el);
      }
    if (waiting.size) raf = requestAnimationFrame(flush);
  };
  return {
    run(el, mark) {
      if (hydrated(el)) return mark(el);
      waiting.set(el, mark);
      if (!raf) raf = requestAnimationFrame(flush);
    },
    cancel() {
      cancelAnimationFrame(raf);
      waiting.clear();
    },
  };
}

// ── reveal ────────────────────────────────────────────────────────────────────

/** Reveal when the element's top is above this share of the viewport height. */
const FOLD = 0.88;

export function useReveal(): void {
  useEffect(() => {
    const html = document.documentElement;
    const mq = window.matchMedia(REDUCED);
    let teardown: (() => void) | null = null;

    const start = () => {
      html.setAttribute('data-motion', '');
      html.setAttribute('data-motion-ready', '');
      const gate = whenHydrated();
      const show = (el: Element) => {
        io.unobserve(el);
        gate.run(el, (e) => e.setAttribute('data-in', ''));
      };
      const io = new IntersectionObserver(
        (entries) => {
          for (const e of entries)
            if (e.isIntersecting || e.boundingClientRect.top < 0) show(e.target);
        },
        { rootMargin: '0px 0px -12% 0px', threshold: 0.15 },
      );
      const pending = () => document.querySelectorAll('[data-reveal]:not([data-in])');
      // Observe new nodes, batched to one pass per frame.
      let watchRaf = 0;
      const watch = () => {
        cancelAnimationFrame(watchRaf);
        watchRaf = requestAnimationFrame(() => pending().forEach((el) => io.observe(el)));
      };
      // Backstop: anything whose top is above the fold line is shown, whatever the observer saw
      // (very tall elements never reach a 15% threshold; flings skip intersections).
      let sweepRaf = 0;
      const sweep = () => {
        cancelAnimationFrame(sweepRaf);
        sweepRaf = requestAnimationFrame(() => {
          const line = window.innerHeight * FOLD;
          pending().forEach((el) => {
            if (el.getBoundingClientRect().top < line) show(el);
          });
        });
      };
      pending().forEach((el) => io.observe(el));
      sweep();
      const mo = new MutationObserver(() => {
        watch();
        sweep();
      });
      mo.observe(document.body, { childList: true, subtree: true });
      window.addEventListener('scroll', sweep, { passive: true });
      window.addEventListener('resize', sweep, { passive: true });
      teardown = () => {
        gate.cancel();
        cancelAnimationFrame(watchRaf);
        cancelAnimationFrame(sweepRaf);
        window.removeEventListener('scroll', sweep);
        window.removeEventListener('resize', sweep);
        io.disconnect();
        mo.disconnect();
      };
    };

    const stop = () => {
      teardown?.();
      teardown = null;
      html.removeAttribute('data-motion');
      html.removeAttribute('data-motion-ready');
    };

    if (mq.matches) stop();
    else start();
    const onPref = () => (mq.matches ? stop() : (stop(), start()));
    mq.addEventListener('change', onPref);
    return () => {
      mq.removeEventListener('change', onPref);
      stop();
    };
  }, []);
}

// ── nav lift, read progress, pause off-screen loops ──────────────────────────

export const LIFT_THRESHOLD = 12;

export function useSiteFx(progressTarget?: RefObject<HTMLElement | null>): { lifted: boolean } {
  const [lifted, setLifted] = useState(false);

  useEffect(() => {
    let raf = 0;
    let last: boolean | null = null;
    const frame = () => {
      raf = 0;
      const y = window.scrollY;
      const next = y > LIFT_THRESHOLD;
      if (next !== last) {
        last = next;
        setLifted(next);
      }
      const el = progressTarget?.current;
      if (el) {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        el.style.setProperty(
          '--progress',
          (max > 0 ? Math.min(1, Math.max(0, y / max)) : 0).toFixed(4),
        );
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    frame();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [progressTarget]);

  useEffect(() => {
    const root = document.querySelector('.site');
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const gate = whenHydrated();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const off = !e.isIntersecting;
          gate.run(e.target, (el) => el.toggleAttribute('data-paused', off));
        }
      },
      { rootMargin: '120px' },
    );
    const seen = new WeakSet<Element>();
    let raf = 0;
    const watch = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() =>
        root.querySelectorAll('section, [data-loop]').forEach((el) => {
          if (seen.has(el)) return;
          seen.add(el);
          io.observe(el);
        }),
      );
    };
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(root, { childList: true, subtree: true });
    return () => {
      gate.cancel();
      cancelAnimationFrame(raf);
      io.disconnect();
      mo.disconnect();
    };
  }, []);

  return { lifted };
}

// ── tilt ──────────────────────────────────────────────────────────────────────

const MAX_TILT = 6;
const EASE = 0.14;

/** Eases one element's tilt toward a pointer target on rAF, stopping once settled. */
class Tilter {
  private x = 0;
  private y = 0;
  private tx = 0;
  private ty = 0;
  private raf = 0;
  constructor(
    readonly el: HTMLElement,
    private readonly max: number,
  ) {
    const parent = el.parentElement;
    if (parent && !parent.style.perspective) parent.style.perspective = '1100px';
  }
  aim(e: PointerEvent) {
    const r = this.el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.ty = ((e.clientY - r.top) / r.height) * 2 - 1;
    this.el.style.setProperty('--gx', `${Math.round(e.clientX - r.left)}px`);
    this.el.style.setProperty('--gy', `${Math.round(e.clientY - r.top)}px`);
    this.kick();
  }
  release() {
    this.tx = 0;
    this.ty = 0;
    this.kick();
  }
  private kick() {
    if (!this.raf) this.raf = requestAnimationFrame(this.step);
  }
  private step = () => {
    this.raf = 0;
    this.x += (this.tx - this.x) * EASE;
    this.y += (this.ty - this.y) * EASE;
    const settled = Math.abs(this.tx - this.x) < 0.001 && Math.abs(this.ty - this.y) < 0.001;
    if (settled) {
      this.x = this.tx;
      this.y = this.ty;
    }
    const mag = Math.min(1, Math.hypot(this.x, this.y));
    this.el.style.rotate =
      mag < 0.0005
        ? ''
        : `${(-this.y).toFixed(4)} ${this.x.toFixed(4)} 0 ${(mag * this.max).toFixed(3)}deg`;
    if (!settled) this.raf = requestAnimationFrame(this.step);
  };
  dispose() {
    cancelAnimationFrame(this.raf);
    this.el.style.rotate = '';
  }
}

const maxFor = (el: HTMLElement) => {
  const n = Number(el.dataset.tilt);
  return n > 0 ? Math.min(n, 12) : MAX_TILT;
};

/** Every `[data-tilt]` element in the document tilts toward a fine pointer. */
export function useTiltAll(): void {
  useEffect(() => {
    if (prefersReducedMotion() || !hasFinePointer()) return;
    const tilters = new WeakMap<HTMLElement, Tilter>();
    const all = new Set<Tilter>();
    let current: Tilter | null = null;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const el = (e.target as Element | null)?.closest<HTMLElement>('[data-tilt]') ?? null;
      if (current && current.el !== el) {
        current.release();
        current = null;
      }
      if (!el) return;
      let t = tilters.get(el);
      if (!t) {
        t = new Tilter(el, maxFor(el));
        tilters.set(el, t);
        all.add(t);
      }
      current = t;
      t.aim(e);
    };
    const onLeave = () => {
      current?.release();
      current = null;
    };
    document.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      all.forEach((t) => t.dispose());
    };
  }, []);
}

/** Tilt one element: `const ref = useTilt<HTMLDivElement>(); <div ref={ref} />` */
export function useTilt<T extends HTMLElement>(max = MAX_TILT): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || !hasFinePointer()) return;
    const t = new Tilter(el, max);
    const move = (e: PointerEvent) => t.aim(e);
    const leave = () => t.release();
    el.addEventListener('pointermove', move, { passive: true });
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      t.dispose();
    };
  }, [max]);
  return ref;
}
