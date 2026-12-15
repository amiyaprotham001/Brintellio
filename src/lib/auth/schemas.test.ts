import { describe, expect, it } from "vitest";
import { getSafeNextPath, isSafeNextPath, signInSchema, signUpSchema } from "./schemas";

describe("auth input contracts", () => {
  it("normalizes valid addresses and enforces registration password requirements", () => {
    expect(signInSchema.parse({ email: " Avery@Example.Test ", password: "secret" }).email).toBe("avery@example.test");
    expect(signUpSchema.safeParse({ name: "Avery Example", email: "avery@example.test", password: "short" }).success).toBe(false);
    expect(signUpSchema.safeParse({ name: "Avery Example", email: "avery@example.test", password: "a-safe-passphrase" }).success).toBe(true);
  });

  it("only allows same-origin return paths", () => {
    expect(isSafeNextPath("/app?tab=library")).toBe(true);
    expect(isSafeNextPath("//attacker.example/path")).toBe(false);
    expect(isSafeNextPath("https://attacker.example/path")).toBe(false);
    expect(isSafeNextPath("/\\attacker.example/path")).toBe(false);
    expect(isSafeNextPath("/app\n/library")).toBe(false);
    expect(isSafeNextPath("/\t/attacker.example")).toBe(false);
    expect(isSafeNextPath("/app/library?type=document&page=2")).toBe(true);
    expect(getSafeNextPath("//attacker.example/path")).toBe("/app");
  });

  it.each(["/app/settings?tab=security", "/app/workspace/projects/project%2F1?workspaceId=space%252F1", "/app/research?taskId=task%2F1", "/app/library?q=100%25"])(
    "preserves the safe return destination %s", (path) => {
      expect(isSafeNextPath(path)).toBe(true);
      expect(getSafeNextPath(path)).toBe(path);
    },
  );

  it.each(["https://attacker.example", "//attacker.example", "javascript:alert(1)", "/\\attacker.example", "/app/%", "/app/%2", "/app/%zz", "/app/\ud800"])(
    "rejects an unsafe or malformed return destination %s", (path) => {
      expect(isSafeNextPath(path)).toBe(false);
      expect(getSafeNextPath(path)).toBe("/app");
    },
  );
});
