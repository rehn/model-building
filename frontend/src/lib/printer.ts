// The user's printer settings: what they are when none are saved, and cleaning what the server returns.
import type { UserSettings } from "./api";

export const BEDS: { name: string; bed: [number, number] }[] = [
  { name: "Prusa MK3/MK4, Ender 3 (220 × 220 mm)", bed: [220, 220] },
  { name: "Bambu Lab X1, P1, A1 (256 × 256 mm)", bed: [256, 256] },
  { name: "Bambu Lab A1 mini, Prusa Mini (180 × 180 mm)", bed: [180, 180] },
];

export const SCALES: { name: string; scale: number }[] = [
  { name: "H0 (1:87)", scale: 87 },
  { name: "TT (1:120)", scale: 120 },
  { name: "N (1:160)", scale: 160 },
  { name: "0 (1:45)", scale: 45 },
  { name: "1:100", scale: 100 },
];

export interface Printer { bed: [number, number]; scale: number; fit: number; supports: boolean }

const DEFAULT: Printer = { bed: [220, 220], scale: 87, fit: 0.2, supports: true };

export function printerOf(s: UserSettings | null | undefined): Printer {
  const ok = (n: unknown, lo: number, hi: number) => typeof n === "number" && Number.isFinite(n) && n >= lo && n <= hi;
  const bed = Array.isArray(s?.bed) && s.bed.length === 2 && s.bed.every(n => ok(n, 50, 1000)) ? s.bed : DEFAULT.bed;
  return { bed: [bed[0], bed[1]], scale: ok(s?.scale, 1, 1000) ? s!.scale! : DEFAULT.scale, fit: ok(s?.fit, 0, 1) ? s!.fit! : DEFAULT.fit,
    supports: typeof s?.supports === "boolean" ? s.supports : DEFAULT.supports };
}
