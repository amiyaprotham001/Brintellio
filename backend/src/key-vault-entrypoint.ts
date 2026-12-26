import { KeyVaultBootstrapError, loadKeyVaultSecrets } from "./key-vault-bootstrap.js";

try {
  if (process.env.NODE_ENV === "production") {
    await loadKeyVaultSecrets(process.env);
  }
  await import("./server.js");
} catch (error) {
  const code = error instanceof KeyVaultBootstrapError ? error.code : "BACKEND_STARTUP_FAILED";
  console.error(`Backend startup failed (${code}).`);
  process.exit(1);
}
