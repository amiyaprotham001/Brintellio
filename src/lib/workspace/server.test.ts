import { describe, expect, it } from "vitest";
import { isSameOriginMutation } from "./server";

describe("isSameOriginMutation", () => {
  it("accepts a direct same-origin request", () => {
    const request = new Request("http://localhost:3001/api/workspaces", {
      method: "POST",
      headers: { origin: "http://localhost:3001" },
    });

    expect(isSameOriginMutation(request)).toBe(true);
  });

  it("accepts a Pages-proxied request only when its origin attestation matches", () => {
    const request = new Request("http://127.0.0.1:3001/api/workspaces", {
      method: "POST",
      headers: {
        origin: "https://brintellio.me",
        "x-brintellio-public-origin": "https://brintellio.me",
      },
    });

    expect(isSameOriginMutation(request)).toBe(true);
  });

  it.each([
    ["missing attestation", { origin: "https://brintellio.me" }],
    ["mismatched attestation", { origin: "https://brintellio.me", "x-brintellio-public-origin": "https://attacker.example" }],
    ["insecure external origin", { origin: "http://brintellio.me", "x-brintellio-public-origin": "http://brintellio.me" }],
  ])("rejects proxied requests with %s", (_name, headers) => {
    const request = new Request("http://127.0.0.1:3001/api/workspaces", {
      method: "POST",
      headers,
    });

    expect(isSameOriginMutation(request)).toBe(false);
  });

  it("does not trust proxy-origin headers for a non-loopback request URL", () => {
    const request = new Request("https://api.brintellio.me/api/workspaces", {
      method: "POST",
      headers: {
        origin: "https://brintellio.me",
        "x-brintellio-public-origin": "https://brintellio.me",
      },
    });

    expect(isSameOriginMutation(request)).toBe(false);
  });
});
