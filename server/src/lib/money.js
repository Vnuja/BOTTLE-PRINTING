// Money is stored as plain numbers in LKR, always rounded explicitly.
// Totals are rounded to 2 decimals; unit costs keep 6 decimals so that
// (final batch cost / quantity) loses no meaningful precision.
export const EPS = 0.005;
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const round6 = (n) => Math.round((Number(n) + Number.EPSILON) * 1e6) / 1e6;
