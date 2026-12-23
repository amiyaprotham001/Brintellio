import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

if (Number(process.versions.node.split(".")[0]) >= 26) {
  throw new Error("Production browser tests require the supported Node runtime; Node 26 is not supported.");
}

const root = fileURLToPath(new URL("../", import.meta.url));
const nextCli = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const playwrightCli = fileURLToPath(new URL("../node_modules/@playwright/test/cli.js", import.meta.url));
const mockAuthEnvironment = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:3201",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "responsive-test-anon",
};

function run(script, args, env) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(nextCli, ["build"], mockAuthEnvironment);
run(playwrightCli, ["test", ...process.argv.slice(2)], {
  ...mockAuthEnvironment,
  PLAYWRIGHT_PRODUCTION: "1",
});
