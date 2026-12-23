import { FlatCompat } from "@eslint/eslintrc";
import path from "node:path";
import { fileURLToPath } from "node:url";

const compatibility = new FlatCompat({
  baseDirectory: path.dirname(fileURLToPath(import.meta.url)),
});

const config = [
  { ignores: [".kilo/**", ".next/**", ".open-next/**", ".wrangler/**", "backend/**", "next-env.d.ts", "playwright-report/**", "test-results/**", "test-results-diagnostic/**"] },
  ...compatibility.extends("next/core-web-vitals", "next/typescript"),
  {
    files: ["tests/e2e/**/*.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
];

export default config;
