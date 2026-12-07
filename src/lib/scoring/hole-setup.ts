import type { HoleSetup } from "@/lib/scoring/types";

/**
 * Template hole setup managers can adopt and edit.
 * Clearly a starting template — not claimed as the clubhouse's official card.
 * Stroke indexes: front/back balanced (odd SI on front for 1..9 pattern simplified).
 */
export function defaultHoleSetup(holes: 9 | 18): HoleSetup[] {
  if (holes === 9) {
    const pars = [4, 4, 3, 5, 4, 4, 3, 4, 5];
    const sis = [5, 3, 9, 1, 7, 2, 8, 4, 6];
    return pars.map((par, i) => ({
      hole_number: i + 1,
      par,
      stroke_index: sis[i],
    }));
  }

  const pars = [4, 5, 4, 3, 4, 4, 5, 3, 4, 4, 4, 3, 5, 4, 4, 3, 5, 4];
  // Standard-ish SI: odds front, evens back alternating difficulty
  const sis = [7, 3, 13, 17, 1, 11, 5, 15, 9, 8, 4, 16, 2, 12, 6, 18, 10, 14];
  return pars.map((par, i) => ({
    hole_number: i + 1,
    par,
    stroke_index: sis[i],
  }));
}

export function totalPar(setup: HoleSetup[]): number {
  return setup.reduce((sum, h) => sum + h.par, 0);
}

export function validateHoleSetup(
  setup: HoleSetup[],
  expectedHoles: 9 | 18
): string | null {
  if (setup.length !== expectedHoles) {
    return `Expected ${expectedHoles} holes, found ${setup.length}.`;
  }
  const numbers = new Set<number>();
  const indexes = new Set<number>();
  for (const h of setup) {
    if (h.hole_number < 1 || h.hole_number > expectedHoles) {
      return `Invalid hole number ${h.hole_number}.`;
    }
    if (numbers.has(h.hole_number)) {
      return `Duplicate hole number ${h.hole_number}.`;
    }
    numbers.add(h.hole_number);
    if (h.par < 3 || h.par > 6) {
      return `Hole ${h.hole_number} par must be 3–6.`;
    }
    if (h.stroke_index < 1 || h.stroke_index > expectedHoles) {
      return `Hole ${h.hole_number} stroke index must be 1–${expectedHoles}.`;
    }
    if (indexes.has(h.stroke_index)) {
      return `Duplicate stroke index ${h.stroke_index}.`;
    }
    indexes.add(h.stroke_index);
  }
  return null;
}
