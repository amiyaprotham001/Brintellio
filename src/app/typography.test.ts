// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postcss, { type Root, type Rule } from "postcss";
import tailwindcss from "tailwindcss";
import { beforeAll, describe, expect, it } from "vitest";
import config from "../../tailwind.config";

let css: Root;

beforeAll(async () => {
  const source = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
  const result = await postcss([tailwindcss({
    ...config,
      content: [{ raw: "type-display type-title type-heading type-subheading type-reading type-article type-body type-ui type-caption type-metadata type-citation type-table page-container reading-column section-header editorial-list source-trail citation-link gap-stack py-section px-gutter h-control h-control-sm h-control-lg w-control md:text-title" }],
  })]).process(source, { from: undefined });
  css = result.root;
});

function declaration(selector: string, property: string): string | undefined {
  let value: string | undefined;
  css.walkRules(selector, (rule: Rule) => {
    rule.walkDecls(property, (item) => { value = item.value; });
  });
  return value;
}

describe("typography and layout utilities", () => {
  it.each([
    ["display", "--type-display"], ["title", "--type-title"],
    ["heading", "--type-heading"], ["subheading", "--type-subheading"],
    ["reading", "--type-reading"], ["body", "--type-body"],
    ["ui", "--type-ui"], ["caption", "--type-caption"],
    ["metadata", "--type-metadata"], ["citation", "--type-ui"], ["table", "--type-table"],
  ])("generates the %s text style", (name, token) => {
    expect(declaration(`.type-${name}`, "font-size")).toBe(`var(${token})`);
    expect(declaration(`.type-${name}`, "line-height")).toMatch(/^var\(--leading-/);
    expect(declaration(`.type-${name}`, "font-weight")).toMatch(/^var\(--weight-/);
  });

  it("keeps long content and citations within their container", () => {
    expect(declaration(".reading-column", "width")).toBe("min(100%, var(--reading-width))");
    expect(declaration(".type-reading", "overflow-wrap")).toBe("anywhere");
    expect(declaration(".type-citation", "overflow-wrap")).toBe("anywhere");
  });

  it("generates shared gutters, spacing and responsive type utilities", () => {
    expect(declaration(".page-container", "width")).toContain("var(--content-width)");
    expect(declaration(".gap-stack", "gap")).toBe("var(--space-stack)");
    expect(declaration(".py-section", "padding-top")).toBe("var(--space-section)");
    expect(declaration(".px-gutter", "padding-left")).toBe("var(--page-gutter)");
    expect(css.toString()).toContain("@media (min-width: 768px)");
    expect(declaration(".md\\:text-title", "font-size")).toBe("var(--type-title)");
  });

  it("provides reusable editorial hierarchy and provenance patterns", () => {
    expect(declaration(".section-header", "display")).toBe("flex");
    expect(declaration(".editorial-list", "border-top-width")).toBe("1px");
    expect(declaration(".editorial-list > * + *", "border-top-width")).toBe("1px");
    expect(declaration(".source-trail", "flex-wrap")).toBe("wrap");
    expect(declaration(".source-trail", "overflow-wrap")).toBe("anywhere");
    expect(declaration(".citation-link", "text-decoration-line")).toBe("underline");
  });

  it("generates shared control dimensions from the design tokens", () => {
    expect(declaration(".h-control", "height")).toBe("var(--control-height)");
    expect(declaration(".h-control-sm", "height")).toBe("var(--control-height-sm)");
    expect(declaration(".h-control-lg", "height")).toBe("var(--control-height-lg)");
    expect(declaration(".w-control", "width")).toBe("var(--control-height)");
  });

  it("uses local font stacks without downloadable font faces", () => {
    expect(declaration(":root", "--font-sans")).toContain("system-ui");
    expect(declaration(":root", "--font-sans")).toContain("Nirmala UI");
    expect(declaration(":root", "--font-editorial")).toContain("serif");
    expect(declaration(".type-article", "font-family")).toBe("var(--font-editorial)");
    expect(declaration(":lang(bn)", "font-family")).toContain("Noto Sans Bengali");
    expect(declaration(":lang(bn)", "line-height")).toBe("var(--leading-bengali)");
    const fontFaces: string[] = [];
    css.walkAtRules("font-face", (rule) => { fontFaces.push(rule.toString()); });
    expect(fontFaces).toHaveLength(0);
  });
});
