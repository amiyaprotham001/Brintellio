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
});
