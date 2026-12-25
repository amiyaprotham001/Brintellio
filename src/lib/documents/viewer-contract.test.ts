import { describe, expect, it } from "vitest";
import { safeDocumentResourceUrl } from "./viewer-contract";

describe("document resource URLs", () => {
  const origin = "https://app.example";

  it("accepts the authenticated same-origin BFF paths used for raw PDF and download streams", () => {
    expect(safeDocumentResourceUrl("/api/backend/v1/documents/report/content", "report", origin))
      .toBe(`${origin}/api/backend/v1/documents/report/content`);
    expect(safeDocumentResourceUrl("/api/backend/v1/documents/report/download", "report", origin, true))
      .toBe(`${origin}/api/backend/v1/documents/report/download`);
  });

  it.each(["report/final", "100% complete", "report%2Ffinal", "folder\\report", "বাংলা"])("accepts the exact encoded ID for %s", (id) => {
    const path = `/api/v1/documents/${encodeURIComponent(id)}/content`;
    expect(safeDocumentResourceUrl(path, id, origin)).toBe(`${origin}${path}`);
    expect(safeDocumentResourceUrl(`${origin}${path}?token=abc`, id, origin)).toBe(`${origin}${path}?token=abc`);
    expect(safeDocumentResourceUrl(path.replace("/content", "-other/content"), id, origin)).toBeNull();
  });

  it.each(["%2f..%2fother/content", "%5c..%5cother/content", "%252f..%252fother/content", "file%2ename", "../other/content", "%2e%2e/other/content"])("rejects an unsafe resource suffix %s", (suffix) => {
    const id = "report/final";
    expect(safeDocumentResourceUrl(`/api/v1/documents/${encodeURIComponent(id)}/${suffix}`, id, origin)).toBeNull();
  });
});
