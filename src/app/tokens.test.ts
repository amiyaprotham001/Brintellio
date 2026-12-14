// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postcss, { type Rule } from "postcss";
import { describe, expect, it } from "vitest";

type Color = [number, number, number];

const stylesheet = postcss.parse(readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8"));
const themeRules = stylesheet.nodes.filter((node): node is Rule =>
  node.type === "rule" && (node.selector === ":root" || node.selector === ".dark"),
);
const themes = Object.fromEntries(themeRules.map((rule) => {
  const tokens: Record<string, string> = {};
  rule.walkDecls((declaration) => { tokens[declaration.prop] = declaration.value; });
  return [rule.selector, tokens];
}));

function color(tokens: Record<string, string>, name: string): Color {
  const value = tokens[`--${name}`];
  if (!value) throw new Error(`Missing color token: --${name}`);
  const alias = /^var\(--([\w-]+)\)$/.exec(value);
  if (alias) return color(tokens, alias[1]);
  const match = /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/.exec(value);
  if (!match) throw new Error(`Invalid HSL color: --${name}: ${value}`);
  const [, hue, saturation, lightness] = match.map(Number);
  const s = saturation / 100;
  const l = lightness / 100;
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const h = hue / 60;
  const x = chroma * (1 - Math.abs((h % 2) - 1));
  const [r, g, b] = h < 1 ? [chroma, x, 0] : h < 2 ? [x, chroma, 0] : h < 3 ? [0, chroma, x] : h < 4 ? [0, x, chroma] : h < 5 ? [x, 0, chroma] : [chroma, 0, x];
  const offset = l - chroma / 2;
  return [r + offset, g + offset, b + offset];
}

function contrast(first: Color, second: Color): number {
  const luminance = (rgb: Color) => rgb.reduce((sum, channel, index) => {
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return sum + linear * [0.2126, 0.7152, 0.0722][index];
  }, 0);
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

describe.each([":root", ".dark"])("%s color tokens", (theme) => {
  const tokens = themes[theme];
  const pairs = [
    ["foreground", "background"], ["card-foreground", "card"],
    ["popover-foreground", "popover"], ["brand-foreground", "brand"],
    ["primary-foreground", "primary"], ["secondary-foreground", "secondary"],
    ["muted-foreground", "muted"], ["muted-foreground", "background"],
    ["muted-foreground", "card"], ["muted-foreground", "popover"],
    ["muted-foreground", "secondary"], ["accent-foreground", "accent"],
    ["destructive-foreground", "destructive"], ["success-foreground", "success"],
    ["warning-foreground", "warning"], ["info-foreground", "info"],
    ["brand-soft-foreground", "brand-soft"], ["destructive-soft-foreground", "destructive-soft"],
    ["success-soft-foreground", "success-soft"], ["warning-soft-foreground", "warning-soft"],
    ["info-soft-foreground", "info-soft"],
    ["disabled-foreground", "disabled"], ["disabled-foreground", "background"],
    ["disabled-foreground", "card"],
  ];

  it.each(pairs)("%s on %s meets 4.5:1", (foreground, background) => {
    expect(contrast(color(tokens, foreground), color(tokens, background))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["brand", "destructive", "success", "warning", "info"])("%s remains readable on surfaces and tinted badges", (name) => {
    const foreground = color(tokens, name);
    for (const surface of ["background", "card"]) {
      const background = color(tokens, surface);
      const tinted = foreground.map((channel, index) => channel * 0.1 + background[index] * 0.9) as Color;
      expect(contrast(foreground, background), `${name} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(foreground, tinted), `${name} on tinted ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(["background", "card", "popover"])("focus ring and input border contrast with %s", (surface) => {
    for (const name of ["ring", "input"]) {
      expect(contrast(color(tokens, name), color(tokens, surface)), `${name} on ${surface}`).toBeGreaterThanOrEqual(3);
    }
  });
});
