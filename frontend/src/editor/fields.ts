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
    { k: "roofType", label: "Roof", kind: "choice", options: [["gable", "Gable"], ["hip", "Hip"], ["flat", "Flat"]] },
    { k: "ridge", label: "Ridge", kind: "choice", options: [["width", "Along the front"], ["depth", "Front to back"]], when: p => p.roofType === "gable" },
    { k: "roofPitch", label: "Pitch", kind: "range", step: 1, unit: "°", when: p => p.roofType !== "flat" },
    { k: "roofTilt", label: "Tilt (0: flat, more: a lean-to)", kind: "range", step: 1, unit: "°", when: p => p.roofType === "flat" },
    { k: "tiltHigh", label: "Highest side", kind: "choice", options: [["front", "Front"], ["back", "Back"], ["left", "Left"], ["right", "Right"]], when: p => p.roofType === "flat" && Number(p.roofTilt) > 0 },
    { k: "overhang", label: "Overhang", kind: "range", step: 0.05, unit: " m" },
  ] },
  { title: "Chimney", controls: [
    { k: "chimney", label: "A chimney", kind: "check" },
    { k: "chimneyPos", label: "Place along the ridge (-1 to 1)", kind: "range", step: 0.05, unit: "", when: p => !!p.chimney },
    { k: "chimneyW", label: "Width", kind: "range", step: 0.05, unit: " m", when: p => !!p.chimney },
    { k: "chimneyH", label: "Height above the roof", kind: "range", step: 0.05, unit: " m", when: p => !!p.chimney },
  ] },
  { title: "Windows", controls: [
    { k: "winFront", label: "Front, per floor", kind: "range", step: 1, unit: "" },
    { k: "winBack", label: "Back, per floor", kind: "range", step: 1, unit: "" },
    { k: "winLeft", label: "Left side, per floor", kind: "range", step: 1, unit: "" },
    { k: "winRight", label: "Right side, per floor", kind: "range", step: 1, unit: "" },
    { k: "winW", label: "Width", kind: "range", step: 0.05, unit: " m" },
    { k: "winH", label: "Height", kind: "range", step: 0.05, unit: " m" },
    { k: "sill", label: "Sill height above the floor", kind: "range", step: 0.05, unit: " m" },
    { k: "winStyle", label: "Panes", kind: "choice", options: [["single", "One"], ["two", "Two"], ["six", "Six"]] },
  ] },
  { title: "Door", controls: [
    { k: "door", label: "A door", kind: "check" },
    { k: "doorWall", label: "Wall", kind: "choice", options: [["front", "Front"], ["back", "Back"], ["left", "Left"], ["right", "Right"]], when: p => !!p.door },
    { k: "doorPos", label: "Place along the wall (-1 left, 1 right)", kind: "range", step: 0.05, unit: "", when: p => !!p.door },
    { k: "doorW", label: "Width", kind: "range", step: 0.05, unit: " m", when: p => !!p.door },
    { k: "doorH", label: "Height", kind: "range", step: 0.05, unit: " m", when: p => !!p.door },
  ] },
  { title: "Body", controls: [
    { k: "body", label: "Body", kind: "choice", options: [["solid", "Solid (ornament)"], ["hollow", "Hollow (to light)"]] },
    { k: "shell", label: "Wall thickness in the print", kind: "range", step: 0.1, unit: " mm", when: p => p.body === "hollow" },
  ] },
];

/** [min, max] of a number setting; a setting where 0 means "as the ground floor" slides down to 0. */
export function rangeOf(k: string): [number, number] {
  const f = (FIELDS as unknown as Record<string, { min: number; max: number; zero?: boolean }>)[k];
  return [f.zero ? 0 : f.min, f.max];
}
