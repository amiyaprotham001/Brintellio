import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { generateMetadata, generateStaticParams } from "./page";

afterEach(cleanup);

describe("public information route metadata", () => {
  it("generates static routes for all public information and legal pages", () => {
    expect(generateStaticParams()).toEqual([
      { section: "features" },
      { section: "pricing" },
      { section: "about" },
      { section: "contact" },
      { section: "privacy" },
      { section: "terms" },
    ]);
  });

  it.each([
    ["about", "About Brintellio"],
    ["contact", "Contact"],
    ["privacy", "Privacy Policy"],
    ["terms", "Terms of Service"],
  ])("provides a title and description for /%s", async (section, title) => {
    const metadata = await generateMetadata({ params: Promise.resolve({ section }) });
    expect(metadata.title).toBe(title);
    expect(metadata.description).toBeTruthy();
  });
});
