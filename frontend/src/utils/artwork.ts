/**
 * Generated cover art: a tape box in a muted studio colour with a strip of masking
 * tape across it. Everything is derived from a stable hash of the project, so the
 * same project always gets the same box.
 */
export interface CoverTheme {
  box: string;
  spine: string;
  /** Tape tilt in degrees */
  tilt: number;
  /** Tape vertical position, percent from the top */
  top: number;
  /** Tape horizontal offset, percent from the left */
  left: number;
}

// Low-saturation box colours: graphite, clay, moss, slate, oxblood, ochre, ink, sand.
const BOX_COLORS: Array<{ box: string; spine: string }> = [
  { box: "#34322f", spine: "#2b2927" },
  { box: "#4a3b33", spine: "#3e312a" },
  { box: "#39403a", spine: "#2f3530" },
  { box: "#353b45", spine: "#2c313a" },
  { box: "#45302f", spine: "#3a2827" },
  { box: "#4a4230", spine: "#3e3728" },
  { box: "#2c3140", spine: "#242835" },
  { box: "#57524a", spine: "#4a463f" },
];

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

export function getProjectCoverTheme(seed: string): CoverTheme {
  const hash = hashSeed(seed);
  const color = BOX_COLORS[hash % BOX_COLORS.length];
  return {
    ...color,
    tilt: ((hash >>> 4) % 7) - 3,
    top: 20 + ((hash >>> 8) % 18),
    left: 8 + ((hash >>> 12) % 8),
  };
}
