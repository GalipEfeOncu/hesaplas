import { BRAND_NAME } from "../../lib/brand";

export type ThemePreset = {
  id: string;
  label: string;
  mode: "light" | "dark";
  description: string;
  tokens: Record<string, string>;
};

type Palette = {
  id: string;
  label: string;
  description: string;
  // Page → working surface → grouped surface; accents are curated as a pair.
  colors: [string, string, string, string, string, string, string, string];
};

function blendHex(foreground: string, background: string, weight: number) {
  const channels = [1, 3, 5].map((offset) => {
    const from = parseInt(foreground.slice(offset, offset + 2), 16);
    const to = parseInt(background.slice(offset, offset + 2), 16);
    return Math.round(from * weight + to * (1 - weight)).toString(16).padStart(2, "0");
  });
  return `#${channels.join("")}`;
}

function preset(mode: ThemePreset["mode"], palette: Palette): ThemePreset {
  const [bg, surface, soft, text, muted, accent, accentText, hover] = palette.colors;
  const dark = mode === "dark";
  return {
    id: palette.id,
    label: palette.label,
    mode,
    description: palette.description,
    tokens: {
      "--bg": bg,
      "--surface": surface,
      "--surface-raised": dark ? soft : surface,
      "--surface-soft": soft,
      "--text": text,
      "--text-muted": muted,
      "--accent": accent,
      "--accent-text": accentText,
      "--accent-hover": hover,
      "--on-accent": "#171b19",
      "--positive": dark ? "#83cba4" : "#205f40",
      "--negative": dark ? "#f49c98" : "#a82b27",
      "--on-negative": dark ? "#27110f" : "#ffffff",
      "--warning": dark ? "#e7bf70" : "#755000",
      "--warning-surface": dark ? "#302a21" : "#f7efd9",
      "--border-subtle": dark ? `color-mix(in srgb, ${text} 12%, ${surface})` : `color-mix(in srgb, ${text} 13%, ${surface})`,
      "--border-strong": `color-mix(in srgb, ${text} 34%, ${surface})`,
      "--control-border": blendHex(muted, soft, dark ? .58 : .75),
      "--focus": accentText,
      "--danger-surface": dark ? "#35201f" : "#fdecec",
      "--success-surface": dark ? "#183124" : "#e8f4ec",
      "--ledger-surface": soft,
      "--ledger-text": text,
      "--ledger-muted": muted,
      "--scrim": dark ? "rgb(0 0 0 / 55%)" : "rgb(29 23 21 / 28%)",
      "--shadow-selection": dark ? "0 1px 3px rgb(0 0 0 / 28%)" : "0 1px 3px rgb(20 24 21 / 10%)",
      "--shadow-sheet": dark ? "0 20px 64px rgb(0 0 0 / 50%)" : "0 20px 64px rgb(20 24 21 / 18%)",
    },
  };
}

// Calm by rule: the page and its fills are close to neutral, so the accent is the only real colour on them.
// The accent is a mid tone that stands out from the page without glowing. Each light palette has a dark one in the same place.
const light: Palette[] = [
  { id: "ev-hesap-light", label: `${BRAND_NAME} · Açık`, description: "Kırık beyaz zemin, sıcak gri dolgular ve mercan.", colors: ["#fbf8f6", "#fefdfc", "#f3eeeb", "#251a18", "#635855", "#f07551", "#b43a18", "#f4845f"] },
  { id: "linen", label: "Keten", description: "Doğal keten ve açık ahşap.", colors: ["#f8f5ee", "#fdfbf7", "#efeae0", "#312a24", "#655a4f", "#cba16c", "#784f28", "#d4ad7b"] },
  { id: "sage", label: "Adaçayı", description: "Açık gri yeşil ve yumuşak adaçayı.", colors: ["#f3f6f2", "#fafcf9", "#e7ece4", "#252c26", "#545e54", "#87ae82", "#3b5e3c", "#94b88f"] },
  { id: "nord-day", label: "Kuzey Günü", description: "Serin açık gri ve dingin mavi.", colors: ["#f2f5f8", "#f9fbfd", "#e5eaf0", "#252a33", "#545d69", "#7ba9cb", "#325a7e", "#89b4d3"] },
  { id: "rose-dawn", label: "Gül Kurusu", description: "Sıcak açık gri ve soluk gül.", colors: ["#f9f4f4", "#fdfafb", "#f2e8e9", "#33282c", "#68595e", "#d3919c", "#884355", "#dc9ea8"] },
];

const dark: Palette[] = [
  { id: "ev-hesap-dark", label: `${BRAND_NAME} · Koyu`, description: "Sıcak siyah zemin, koyu dolgular ve mercan.", colors: ["#181412", "#1f1a19", "#292422", "#ece4e1", "#b6a7a4", "#ef7c5a", "#ff9670", "#f28d6e"] },
  { id: "carbon", label: "Karbon", description: "Duru kömür ve dengeli bal sarısı.", colors: ["#171818", "#202121", "#2b2d2d", "#e6e7e2", "#b4b8b2", "#d2b77d", "#e2cc99", "#dcc38b"] },
  { id: "pine", label: "Çam Ormanı", description: "Yeşile çalan kömür ve sakin yosun.", colors: ["#141916", "#1a201d", "#242c27", "#e3e8e3", "#a2aca4", "#8ab692", "#a4cdab", "#97c19e"] },
  { id: "nord-night", label: "Kuzey Gecesi", description: "Maviye çalan kömür ve buz mavisi.", colors: ["#171b21", "#1e2228", "#282e35", "#e3e7eb", "#a5adb6", "#83b2ce", "#a2cbe4", "#91bdd7"] },
  { id: "plum", label: "Mürdüm", description: "Eriğe çalan kömür ve soluk pembe.", colors: ["#1d171b", "#241e22", "#30292e", "#eae4e8", "#b3a7ae", "#cd99b3", "#e3b7cb", "#d7a5bd"] },
];

/** Palettes that are no longer offered. Whoever picked one gets the nearest palette that is, in the same mode. */
export const RETIRED_THEMES: Record<string, string> = {
  "gruvbox-day": "linen", peach: "linen", "sea-glass": "sage", blueprint: "nord-day", "graphite-paper": "nord-day",
  lavender: "rose-dawn", "cherry-paper": "rose-dawn",
  mocha: "ev-hesap-dark", ember: "ev-hesap-dark", "gruvbox-night": "carbon",
  "deep-sea": "nord-night", ink: "nord-night", "blue-hour": "nord-night", "rose-night": "plum",
};

/** Every preset supplies every semantic token, so switching cannot leak the previous palette. */
export const THEMES: ThemePreset[] = [
  ...light.map((palette) => preset("light", palette)),
  ...dark.map((palette) => preset("dark", palette)),
];

// The approved values of the two default themes, where they differ from the derived ones.
Object.assign(getTheme("ev-hesap-light").tokens, {
  "--on-accent": "#2e110a", "--control-border": "#8d8481",
  "--positive": "#24734b", "--negative": "#b42318", "--warning": "#805500",
  "--focus": "#b43a18", "--border-subtle": "#e4e0de", "--border-strong": "#bfb7b4",
});
Object.assign(getTheme("ev-hesap-dark").tokens, {
  "--positive": "#74c197", "--negative": "#f58b81", "--warning": "#d9a441",
  "--on-accent": "#2e110a", "--focus": "#ff9670",
  "--border-subtle": "#322c2b", "--border-strong": "#544a48",
});

export function getTheme(id: string, systemDark = false): ThemePreset {
  const resolved = id === "system" ? (systemDark ? "ev-hesap-dark" : "ev-hesap-light") : id;
  return THEMES.find((theme) => theme.id === resolved) ?? THEMES[0];
}

export const FONT_OPTIONS: { id: string; label: string; family: string; url?: string }[] = [
  // The id is stored in people's preferences, so it stays although the font is another one now.
  { id: "mada", label: "Varsayılan", family: "var(--font-app), sans-serif" },
  { id: "system", label: "Sistem", family: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
  { id: "serif", label: "Kitap", family: 'Georgia, "Times New Roman", serif' },
  { id: "mono", label: "Eş aralıklı", family: '"Cascadia Code", "SFMono-Regular", Consolas, monospace' },
];

export const FONT_SIZES: { id: "small" | "default" | "large"; label: string; value: string }[] = [
  { id: "small", label: "Küçük", value: "0.9375rem" },
  { id: "default", label: "Standart", value: "1rem" },
  { id: "large", label: "Büyük", value: "1.125rem" },
];

export const DENSITIES: { id: "comfortable" | "standard" | "compact"; label: string }[] = [
  { id: "comfortable", label: "Rahat" },
  { id: "standard", label: "Standart" },
  { id: "compact", label: "Kompakt" },
];
