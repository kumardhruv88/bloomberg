/**
 * Inline script for the (site) layout: sets `data-motion` on <html> before first paint (unless the
 * reader prefers reduced motion), so above-the-fold reveals animate in rather than flashing
 * visible → hidden → visible at hydration. Lives outside the 'use client' motion module so the
 * server layout can import the string itself. A data attribute (not a class) so React's hydration
 * of <html> doesn't see a mismatch. useReveal() in ./motion takes over after hydration.
 */
export const MOTION_BOOT =
  "try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.setAttribute('data-motion','')}catch(e){}";
