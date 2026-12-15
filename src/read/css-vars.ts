import { findBlocks, parseDeclarations, topLevelBlocks, type CustomProperties } from "./blocks.js";

// `body.color-ocean`, `body.color-ocean-default`: a colour theme set as a class on <body>.
// `body.color-ocean-dark` is that theme's dark variant, not a theme of its own.
const BODY_THEME = /^body\.color-([\w-]+?)(-default)?$/;
const DARK = /(?::root|html|body(?:\.color-[\w-]+)?)?(?:\.dark|\[data-theme=["']?dark["']?\])|body\.color-[\w-]+-dark/;

/** The selectors of a prelude such as `:root, body`, with whitespace collapsed. */
const selectorList = (prelude: string) => prelude.split(",").map((s) => s.trim().replace(/\s+/g, " "));

function bodyTheme(selector: string): { name: string; isDefault: boolean } | undefined {
  const m = selector.match(BODY_THEME);
  if (!m || m[1].endsWith("-dark")) return undefined;
  return { name: m[1], isDefault: Boolean(m[2]) };
}

export interface BodyThemes {
  /** The theme read as the base: the first `-default` one, else the first in the file. */
  read?: string;
  /** The other themes, as selectors, which tokens.json does not hold. */
  others: string[];
}

/** Colour themes set as classes on `<body>` (`body.color-ocean`, `body.color-ocean-default`). */
export function readBodyThemes(css: string): BodyThemes {
  const names: string[] = [];
  const defaults: string[] = [];
  for (const { prelude, body } of topLevelBlocks(css)) {
    if (prelude.startsWith("@") || !Object.keys(parseDeclarations(body)).length) continue;
    for (const selector of selectorList(prelude)) {
      const theme = bodyTheme(selector);
      if (!theme) continue;
      if (!names.includes(theme.name)) names.push(theme.name);
      if (theme.isDefault && !defaults.includes(theme.name)) defaults.push(theme.name);
    }
  }
  const read = defaults[0] ?? names[0];
  return { read, others: names.filter((n) => n !== read).map((n) => `body.color-${n}`) };
}

/**
 * Custom properties of the base theme: `:root` and `html` (where Angular Material themes usually live),
 * then `body`, then one colour theme on `<body>` (`body.color-ocean-default` or `body.color-ocean`).
 * Later levels win, as they do in the browser for everything inside <body>.
 * Theme overrides (`.dark`, `[data-theme]`), other body themes and `@media` blocks are ignored.
 */
export function readCssVars(css: string): CustomProperties {
  const { read } = readBodyThemes(css);
  const level = (selector: string): number => {
    if (selector === ":root" || selector === "html") return 0;
    if (selector === "body") return 1;
    return bodyTheme(selector)?.name === read && read !== undefined ? 2 : -1;
  };
  const blocks: { level: number; props: CustomProperties }[] = [];
  for (const { prelude, body } of topLevelBlocks(css)) {
    if (prelude.startsWith("@")) continue;
    const levels = selectorList(prelude).map(level);
    if (levels.some((l) => l < 0)) continue;
    blocks.push({ level: Math.max(...levels), props: parseDeclarations(body) });
  }
  blocks.sort((a, b) => a.level - b.level); // stable: source order within a level
  return Object.assign({}, ...blocks.map((b) => b.props));
}

/** Custom properties a dark theme overrides (`.dark`, `[data-theme="dark"]`, `body.color-ocean-dark`), which tokens.json does not hold yet. */
export function readDarkOverrides(css: string): CustomProperties {
  return Object.assign({}, ...findBlocks(css, DARK).map(parseDeclarations));
}

/**
 * Selectors outside the base theme that define their own set of custom properties, such as a page with its
 * own palette (`.landing-page { --bg: #fafaf9; … }`). Tailwind's `--tw-*` internals and body colour themes don't count.
 */
export function readScopedThemes(css: string, min = 3): string[] {
  const out = new Set<string>();
  for (const { prelude, body } of topLevelBlocks(css)) {
    if (prelude.startsWith("@") || /\.dark|data-theme/.test(prelude)) continue;
    if (selectorList(prelude).every((s) => /^(?::root|html|body)$/.test(s) || /^body\.color-[\w-]+$/.test(s))) continue;
    const own = Object.keys(parseDeclarations(body)).filter((p) => !p.startsWith("--tw-"));
    if (own.length >= min) out.add(prelude);
  }
  return [...out];
}
