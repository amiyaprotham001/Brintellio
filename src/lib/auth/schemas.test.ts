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
    expect(getSafeNextPath("//attacker.example/path")).toBe("/app");
  });
});
