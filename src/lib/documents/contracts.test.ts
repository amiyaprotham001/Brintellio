import { describe, expect, it } from "vitest";
import { parseDocumentCapabilities } from "./contracts";

describe("document capabilities contract", () => {
  it("accepts the explicit allow-duplicates policy returned by the storage-backed API", () => {
    expect(parseDocumentCapabilities({ data: {
      maxFileSizeBytes: 25 * 1024 * 1024,
      duplicateBehavior: "allow",
      formats: [{ mimeType: "application/pdf", extensions: ["pdf"], label: "PDF" }],
    } })).toEqual({
      maxFileSizeBytes: 25 * 1024 * 1024,
      duplicateBehavior: "allow",
      formats: [{ mimeType: "application/pdf", extensions: ["pdf"], label: "PDF" }],
    });
  });
});
