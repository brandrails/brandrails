import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { generate } from "../src/generate.js";
import { readBodyThemes, readCssVars, readDarkOverrides, readScopedThemes } from "../src/read/css-vars.js";

describe("colour themes on <body>", () => {
  it("reads body and body.color-<name>-default on top of :root", () => {
    const css = `
      :root { --color-ink: #111; --radius-default: 8px; }
      body { --space-4: 16px; }
      body.color-ocean-default { --color-brand: #0369a1; --color-ink: #0c1b2a; }
      body.color-ocean-dark { --color-brand: #7dd3fc; }
    `;
    expect(readCssVars(css)).toEqual({
      "--color-ink": "#0c1b2a",
      "--radius-default": "8px",
      "--space-4": "16px",
      "--color-brand": "#0369a1",
    });
    expect(readDarkOverrides(css)).toEqual({ "--color-brand": "#7dd3fc" });
    expect(readBodyThemes(css)).toEqual({ read: "ocean", others: [] });
  });

  it("reads a single body.color-<name> theme, even when it comes before :root", () => {
    const css = `
      body.color-ocean { --color-brand: #0369a1; --color-surface: #f0f9ff; }
      :root { --color-brand: #000; --space-2: 8px; }
    `;
    expect(readCssVars(css)).toEqual({ "--color-brand": "#0369a1", "--color-surface": "#f0f9ff", "--space-2": "8px" });
  });

  it("merges body.color-<name> and its -default variant, and reads selector lists", () => {
    const css = `
      :root, body { --space-2: 8px; }
      body.color-ocean, body.color-ocean-default { --color-brand: #0369a1; }
      body.color-ocean-default { --color-accent: #f59e0b; }
    `;
    expect(readCssVars(css)).toEqual({ "--space-2": "8px", "--color-brand": "#0369a1", "--color-accent": "#f59e0b" });
  });

  it("with several themes, reads the -default one and leaves the rest out", () => {
    const css = `
      body.color-forest { --color-brand: #166534; --color-surface: #f0fdf4; --color-ink: #052e16; }
      body.color-ocean-default { --color-brand: #0369a1; }
      body.color-sunset { --color-brand: #c2410c; }
    `;
    expect(readCssVars(css)).toEqual({ "--color-brand": "#0369a1" });
    expect(readBodyThemes(css)).toEqual({ read: "ocean", others: ["body.color-forest", "body.color-sunset"] });
    expect(readScopedThemes(css)).toEqual([]);
  });

  it("with several themes and no -default, reads the first", () => {
    const css = `body.color-forest { --color-brand: #166534; } body.color-ocean { --color-brand: #0369a1; }`;
    expect(readCssVars(css)).toEqual({ "--color-brand": "#166534" });
  });

  it("ignores body themes inside @media and other classes on body", () => {
    const css = `
      :root { --color-brand: #000; }
      @media (min-width: 768px) { body.color-ocean { --color-brand: #0369a1; } }
      body.page-home { --color-brand: #f00; }
    `;
    expect(readCssVars(css)).toEqual({ "--color-brand": "#000" });
  });

  it("notes the themes it did not read", () => {
    const root = mkdtempSync(join(tmpdir(), "brandrails-"));
    writeFileSync(
      join(root, "theme.css"),
      `body.color-ocean-default { --color-brand: #0369a1; } body.color-forest { --color-brand: #166534; }`,
    );
    const { notes } = generate({ root, tokens: "tokens.json", from: ["theme.css"] });
    expect(notes).toEqual(["Other colour themes on body in theme.css were not read: body.color-forest. tokens.json holds body.color-ocean."]);
  });
});
