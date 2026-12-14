type PaletteDefaults = {
  backgroundColor: string;
};

type IttenHarmony = "analogous" | "complementary" | "triadic" | "split-complementary";

const ITTEN_WHEEL = [
  "#f4e635", // yellow
  "#f2a13a", // yellow-orange
  "#ed7131", // orange
  "#e84f3c", // red-orange
  "#d9272e", // red
  "#bd3970", // red-violet
  "#78479b", // violet
  "#4354a2", // blue-violet
  "#2475b8", // blue
  "#299c9a", // blue-green
  "#3a984b", // green
  "#8db541", // yellow-green
] as const;

const HARMONY_OFFSETS: Record<IttenHarmony, number[]> = {
  analogous: [-2, -1, 1, 2],
  complementary: [6],
  triadic: [4, 8],
  "split-complementary": [5, 7],
};

function randomItem<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function hexToRgb(hex: string) {
  const normalized = hex.replace("#", "");
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }: { r: number; g: number; b: number }) {
  return `#${[r, g, b].map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

function mixColors(first: string, second: string, amount: number) {
  const a = hexToRgb(first);
  const b = hexToRgb(second);
  return rgbToHex({
    r: a.r + (b.r - a.r) * amount,
    g: a.g + (b.g - a.g) * amount,
    b: a.b + (b.b - a.b) * amount,
  });
}

function getLuminance(hex: string) {
  const channels = Object.values(hexToRgb(hex)).map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function getContrast(first: string, second: string) {
  const luminances = [getLuminance(first), getLuminance(second)].sort((a, b) => b - a);
  return (luminances[0] + 0.05) / (luminances[1] + 0.05);
}

function getContrastingTextColor(backgroundColor: string) {
  const light = "#f8fafc";
  const dark = "#111318";
  return getContrast(backgroundColor, light) >= getContrast(backgroundColor, dark) ? light : dark;
}

function ensureAccentContrast(accentColor: string, backgroundColor: string, isDark: boolean) {
  if (getContrast(accentColor, backgroundColor) >= 3) return accentColor;

  const target = isDark ? "#ffffff" : "#000000";
  for (let step = 1; step <= 20; step += 1) {
    const adjusted = mixColors(accentColor, target, step / 20);
    if (getContrast(adjusted, backgroundColor) >= 3) return adjusted;
  }
  return target;
}

export function generateIttenPalette(presetDefaults: PaletteDefaults) {
  const anchorIndex = Math.floor(Math.random() * ITTEN_WHEEL.length);
  const anchorColor = ITTEN_WHEEL[anchorIndex];
  const harmony = randomItem<IttenHarmony>(["analogous", "complementary", "triadic", "split-complementary"]);
  const accentOffset = randomItem(HARMONY_OFFSETS[harmony]);
  const accentColor = ITTEN_WHEEL[(anchorIndex + accentOffset + ITTEN_WHEEL.length) % ITTEN_WHEEL.length];
  const isDark = getLuminance(presetDefaults.backgroundColor) < 0.4;
  const backgroundColor = mixColors(anchorColor, isDark ? "#080b12" : "#ffffff", isDark ? 0.9 : 0.92);

  return {
    backgroundColor,
    textColor: getContrastingTextColor(backgroundColor),
    accentColor: ensureAccentContrast(accentColor, backgroundColor, isDark),
  };
}
