export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
export const smooth = (k: number) => k * k * (3 - 2 * k);
