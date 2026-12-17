export interface CoverTheme {
  background: string;
  accent: string;
  ink: string;
  ring: string;
}

const COVER_PALETTES: CoverTheme[] = [
  {
    background: "linear-gradient(135deg, #1f2430 0%, #111318 100%)",
    accent: "#a5b4fc",
    ink: "#eef2ff",
    ring: "rgba(165, 180, 252, 0.22)",
  },
  {
    background: "linear-gradient(135deg, #2b211c 0%, #13100e 100%)",
    accent: "#fdba74",
    ink: "#fff7ed",
    ring: "rgba(253, 186, 116, 0.22)",
  },
  {
    background: "linear-gradient(135deg, #172621 0%, #0d1411 100%)",
    accent: "#6ee7b7",
    ink: "#ecfdf5",
    ring: "rgba(110, 231, 183, 0.2)",
  },
  {
    background: "linear-gradient(135deg, #281b24 0%, #120d11 100%)",
    accent: "#f9a8d4",
    ink: "#fdf2f8",
    ring: "rgba(249, 168, 212, 0.22)",
  },
  {
    background: "linear-gradient(135deg, #1b2530 0%, #0e1217 100%)",
    accent: "#7dd3fc",
    ink: "#f0f9ff",
    ring: "rgba(125, 211, 252, 0.22)",
  },
  {
    background: "linear-gradient(135deg, #262522 0%, #121210 100%)",
    accent: "#e4e4e7",
    ink: "#fafafa",
    ring: "rgba(228, 228, 231, 0.2)",
  },
];

function hashSeed(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getProjectCoverTheme(seed: string): CoverTheme {
  return COVER_PALETTES[hashSeed(seed) % COVER_PALETTES.length];
}

export function getProjectMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "DV";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}
