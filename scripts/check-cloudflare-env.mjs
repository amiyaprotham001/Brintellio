import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const localEnvFiles = [".env", ".env.local", ".env.production", ".env.production.local"];
const leakedKeys = [];

for (const file of localEnvFiles) {
  const path = resolve(process.cwd(), file);
  if (!existsSync(path)) continue;

  const contents = readFileSync(path, "utf8");
  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (match?.[1].startsWith("NEXT_PUBLIC_SUPABASE_")) {
      leakedKeys.push(`${file}: ${match[1]}`);
    }
  }
}

if (leakedKeys.length > 0) {
  console.error(
    `Cloudflare builds cannot read local Supabase settings from dotenv files:\n${leakedKeys.join("\n")}\nMove development values to .env.development.local and configure Cloudflare build variables explicitly.`,
  );
  process.exit(1);
}

const exposedSecretKeys = Object.keys(process.env).filter((key) =>
  key.startsWith("NEXT_PUBLIC_SUPABASE_") && /(?:SERVICE_ROLE|SECRET)/i.test(key),
);

if (exposedSecretKeys.length > 0) {
  console.error(
    `Cloudflare builds cannot expose Supabase secret credentials through NEXT_PUBLIC variables: ${exposedSecretKeys.join(", ")}`,
  );
  process.exit(1);
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error(
    "Cloudflare builds require NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or the legacy NEXT_PUBLIC_SUPABASE_ANON_KEY) as build environment variables.",
  );
  process.exit(1);
}

const isPublicKey = (value) => value.startsWith("sb_publishable_") || (() => {
  const payload = value.split(".")[1];
  if (!payload) return false;

  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).role === "anon";
  } catch {
    return false;
  }
})();

const invalidPublicKeys = Object.entries(process.env)
  .filter(([key]) => /^NEXT_PUBLIC_SUPABASE_.*_KEY$/.test(key))
  .filter(([, value]) => value && !isPublicKey(value))
  .map(([key]) => key);

if (invalidPublicKeys.length > 0) {
  console.error(
    `Cloudflare builds require publishable Supabase keys or legacy anon JWTs in NEXT_PUBLIC variables; secret/service-role credentials are not allowed: ${invalidPublicKeys.join(", ")}`,
  );
  process.exit(1);
}

if (!isPublicKey(supabaseKey)) {
  console.error("Cloudflare builds require a Supabase publishable key or legacy anon JWT; secret/service-role keys are not allowed.");
  process.exit(1);
}

try {
  const url = new URL(supabaseUrl);
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const isLocalHost = hostname === "localhost"
    || hostname.endsWith(".localhost")
    || hostname.endsWith(".local")
    || hostname === "::1"
    || hostname === "0.0.0.0"
    || hostname.startsWith("127.");

  if (url.protocol !== "https:" || isLocalHost) {
    throw new Error();
  }
} catch {
  console.error("Cloudflare builds require NEXT_PUBLIC_SUPABASE_URL to be a valid non-local HTTPS URL.");
  process.exit(1);
}
