// The editor's controls for each setting (the ranges are the core's, src/core/settings.mjs).
import { FIELDS } from "@/core/settings.mjs";

type Settings = Record<string, unknown>;
export type Control =
  | { k: string; label: string; kind: "range"; step: number; unit: string; zero?: string; when?: (p: Settings) => boolean }
  | { k: string; label: string; kind: "check"; when?: (p: Settings) => boolean }
  | { k: string; label: string; kind: "choice"; options: [string, string][]; when?: (p: Settings) => boolean };

export const SECTIONS: { title: string; controls: Control[] }[] = [
  { title: "Size", controls: [
    { k: "width", label: "Front wall length", kind: "range", step: 0.1, unit: " m" },
    { k: "depth", label: "Side wall length", kind: "range", step: 0.1, unit: " m" },
    { k: "foundation", label: "Plinth height", kind: "range", step: 0.05, unit: " m", zero: "no plinth" },
  ] },
  { title: "Floors", controls: [
    { k: "floors", label: "Full floors", kind: "range", step: 1, unit: "" },
    { k: "floorHeight", label: "Ground floor height", kind: "range", step: 0.05, unit: " m" },
    { k: "floor2Height", label: "Second floor height", kind: "range", step: 0.05, unit: " m", zero: "as the ground floor", when: p => Number(p.floors) >= 2 },
    { k: "floor3Height", label: "Third floor height", kind: "range", step: 0.05, unit: " m", zero: "as the ground floor", when: p => Number(p.floors) >= 3 },
    { k: "halfStorey", label: "Half storey in the roof (1½)", kind: "check" },
    { k: "kneeWall", label: "Knee wall height", kind: "range", step: 0.05, unit: " m", when: p => !!p.halfStorey },
  ] },
  { title: "Roof", controls: [
    { k: "roofType", label: "Roof", kind: "choice", options: [["gable", "Gable"], ["hip", "Hip"]] },
    { k: "ridge", label: "Ridge", kind: "choice", options: [["width", "Along the front"], ["depth", "Front to back"]], when: p => p.roofType !== "hip" },
    { k: "roofPitch", label: "Pitch", kind: "range", step: 1, unit: "°" },
    { k: "overhang", label: "Overhang", kind: "range", step: 0.05, unit: " m" },
  ] },
];

/** [min, max] of a number setting; a setting where 0 means "as the ground floor" slides down to 0. */
export function rangeOf(k: string): [number, number] {
  const f = (FIELDS as unknown as Record<string, { min: number; max: number; zero?: boolean }>)[k];
  return [f.zero ? 0 : f.min, f.max];
}
