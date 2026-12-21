export interface FloorResult {
  passed: boolean;
  floor: string[];
  /** Codenames ranked in the bottom `floor.length` places, lowest first. */
  bottom: string[];
  message: string;
}

/** `legacy` and the broken fixture must hold the bottom places of the ranking. */
export function floorCheck(
  overall: { codename: string; rank: number }[],
  floor: string[],
): FloorResult {
  if (floor.length === 0) {
    return { passed: false, floor, bottom: [], message: 'no anchor or broken entry is defined' };
  }
  const ranked = [...overall].sort((x, y) => x.rank - y.rank).map((r) => r.codename);
  const missing = floor.filter((f) => !ranked.includes(f));
  if (missing.length > 0) {
    return {
      passed: false,
      floor,
      bottom: [],
      message: `floor entries not rated: ${missing.join(', ')}`,
    };
  }
  const bottom = ranked.slice(ranked.length - floor.length).reverse();
  const passed = floor.every((f) => bottom.includes(f)) && ranked.length > floor.length;
  const message = passed
    ? 'floor entries hold the bottom places'
    : `floor entries (${floor.join(', ')}) are not all at the bottom; the bottom ${floor.length} are ${bottom.join(', ')}`;
  return { passed, floor, bottom, message };
}
