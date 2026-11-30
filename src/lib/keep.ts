// 把這段路交給自己保管: every few sessions, right after one is saved, the app asks once whether
// you'd like to keep a backup (and a picture of the road). Only an invitation; nothing is saved
// unless you say yes.

/** Ask again after this many more sessions. */
export const KEEP_EVERY = 3;

/**
 * Whether to ask now. `count` is how many sessions there are with the one just saved;
 * `askedAt` is the count when it last asked (none yet: counted from 0).
 */
export const keepDue = (count: number, askedAt?: number) => count - (askedAt ?? 0) >= KEEP_EVERY;

/** The picture's soft look: a little less colour and contrast, a touch brighter (0–255 RGB in, out). */
export function soften(r: number, g: number, b: number): [number, number, number] {
  const SAT = 0.72, CON = 0.95, BRI = 1.02;
  const grey = 0.299 * r + 0.587 * g + 0.114 * b;
  const f = (v: number) => {
    const s = grey + (v - grey) * SAT;
    const c = (s - 128) * CON + 128;
    return Math.max(0, Math.min(255, Math.round(c * BRI)));
  };
  return [f(r), f(g), f(b)];
}
