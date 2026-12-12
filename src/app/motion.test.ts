// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postcss, { type AtRule, type Rule } from "postcss";
import { describe, expect, it } from "vitest";

const css = postcss.parse(readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8"));

function motionRule(selector: string): Rule | undefined {
  let found: Rule | undefined;
  css.walkRules((rule) => {
    if (rule.selector.split(",").some((part) => part.trim() === selector)) found = rule;
  });
  return found;
}

describe("premium motion system", () => {
  it("uses the shared duration and easing tokens for stateful transitions", () => {
    expect(motionRule('[data-motion="page"]')?.nodes?.map(String).join(" ")).toContain("var(--motion-slow)");
    expect(motionRule('[data-motion="surface"][data-state="open"]')?.nodes?.map(String).join(" ")).toContain("var(--motion-normal)");
    expect(motionRule('[data-motion="menu"][data-state="open"]')?.nodes?.map(String).join(" ")).toContain("var(--motion-fast)");
    expect(css.toString()).toContain("var(--motion-ease)");
  });

  it("keeps enter/exit keyframes compositor-only", () => {
    const allowed = new Set(["opacity", "translate", "scale"]);
    css.walkAtRules("keyframes", (keyframes) => {
      if (!keyframes.params.startsWith("brintellio-")) return;
      keyframes.walkDecls((declaration) => expect(allowed.has(declaration.prop)).toBe(true));
    });
  });

  it("disables smooth scrolling and collapses motion for reduced-motion users", () => {
    let reducedMotion: AtRule | undefined;
    css.walkAtRules("media", (rule) => {
      if (rule.params === "(prefers-reduced-motion: reduce)") reducedMotion = rule;
    });

    expect(reducedMotion).toBeDefined();
    expect(reducedMotion?.toString()).toContain("scroll-behavior: auto !important");
    expect(reducedMotion?.toString()).toContain("animation-duration: 0.01ms !important");
    expect(reducedMotion?.toString()).toContain("transition-duration: 0.01ms !important");
  });
});
