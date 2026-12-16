'use client';

import { useEffect, useRef } from 'react';
import type { VoiceStatus } from './live-session';

/**
 * The voice dial: a ring of fine radial strokes, like the milled edge of a coin. The user's voice
 * pushes strokes outward (tide), KUBER's voice pulls them inward (leaf). While KUBER fetches data
 * a short arc orbits the ring. Drawn on canvas each frame from the analysers' frequency bins.
 */

const STROKES = 120;
// Speech sits in the lower part of the spectrum; ignore the near-empty top bins.
const USEFUL_BINS = 0.55;

type Spectrum = () => { input: Uint8Array | null; output: Uint8Array | null };

function cssColor(el: Element, name: string, fallback: string): string {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v || fallback;
}

/** Map stroke i to a bin, mirrored left/right so the ring is symmetric about the vertical. */
function binFor(i: number, bins: Uint8Array): number {
  const half = STROKES / 2;
  const k = i < half ? i : STROKES - 1 - i;
  const idx = Math.floor((k / half) * bins.length * USEFUL_BINS);
  return (bins[idx] ?? 0) / 255;
}

export function VoiceDial({
  spectrum,
  status,
  label,
}: {
  spectrum: Spectrum;
  status: VoiceStatus;
  label: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const statusRef = useRef(status);
  statusRef.current = status;

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tide = cssColor(el, '--color-site-tide', '#2f6f9f');
    const leaf = cssColor(el, '--color-site-leaf', '#3f8f5f');
    const faint = cssColor(el, '--color-site-hairline-strong', 'rgba(20,30,25,0.18)');
    const outer = new Float32Array(STROKES);
    const inner = new Float32Array(STROKES);
    let frame = 0;
    let size = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      size = el.clientWidth;
      el.width = size * dpr;
      el.height = size * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const draw = (t: number) => {
      const { input, output } = spectrum();
      const st = statusRef.current;
      const live = st === 'listening' || st === 'thinking' || st === 'speaking';
      const c = size / 2;
      const r = size * 0.33;
      const reach = size * 0.15;
      ctx.clearRect(0, 0, size, size);

      for (let i = 0; i < STROKES; i++) {
        // Ease each stroke toward its target so the ring flows rather than flickers.
        const idle = still || !live ? 0 : 0.05 + 0.03 * Math.sin(t / 900 + i * 0.35);
        const tIn = input && live ? binFor(i, input) : 0;
        const tOut = output && live ? binFor(i, output) : 0;
        outer[i] = outer[i]! + (Math.max(tIn, idle) - outer[i]!) * 0.35;
        inner[i] = inner[i]! + (Math.max(tOut, idle * 0.6) - inner[i]!) * 0.35;

        const a = (i / STROKES) * Math.PI * 2 - Math.PI / 2;
        const cos = Math.cos(a);
        const sin = Math.sin(a);

        // Resting tick: the dial's milled edge, always visible.
        ctx.strokeStyle = faint;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(c + cos * (r - 3), c + sin * (r - 3));
        ctx.lineTo(c + cos * (r + 3), c + sin * (r + 3));
        ctx.stroke();

        const o = outer[i]!;
        if (o > 0.02) {
          ctx.strokeStyle = tide;
          ctx.globalAlpha = 0.35 + o * 0.65;
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(c + cos * (r + 6), c + sin * (r + 6));
          ctx.lineTo(c + cos * (r + 6 + o * reach), c + sin * (r + 6 + o * reach));
          ctx.stroke();
        }
        const n = inner[i]!;
        if (n > 0.02) {
          ctx.strokeStyle = leaf;
          ctx.globalAlpha = 0.35 + n * 0.65;
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(c + cos * (r - 6), c + sin * (r - 6));
          ctx.lineTo(c + cos * (r - 6 - n * reach * 0.8), c + sin * (r - 6 - n * reach * 0.8));
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // Fetching data: a short arc orbits just outside the ring.
      if (st === 'thinking' || st === 'connecting') {
        const start = still ? -Math.PI / 2 : (t / 600) % (Math.PI * 2);
        ctx.strokeStyle = st === 'connecting' ? faint : tide;
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(c, c, r + reach + 10, start, start + Math.PI / 5);
        ctx.stroke();
      }

      if (!document.hidden) frame = requestAnimationFrame(draw);
    };

    const onVisible = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(draw);
    };
    document.addEventListener('visibilitychange', onVisible);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [spectrum]);

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[380px]">
      <div
        aria-hidden
        className="absolute inset-[24%] rounded-full bg-[radial-gradient(circle_at_35%_30%,#ffffff_0%,var(--color-site-sky)_70%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_20px_50px_-20px_rgba(30,80,120,0.35)]"
      />
      <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />
      <p
        role="status"
        aria-live="polite"
        className="absolute inset-[28%] grid place-items-center text-center font-display text-[clamp(18px,4.2vw,24px)] leading-tight text-site-ink"
      >
        {label}
      </p>
    </div>
  );
}
