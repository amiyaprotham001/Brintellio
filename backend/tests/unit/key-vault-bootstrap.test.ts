import { describe, expect, it, vi } from "vitest";
import { KeyVaultBootstrapError, loadKeyVaultSecrets } from "../../src/key-vault-bootstrap.js";

const requiredEnvironmentKeys = [
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "STORAGE_UPLOAD_SIGNING_SECRET",
] as const;

describe("production Key Vault bootstrap", () => {
  it("loads required values through the managed identity and only applies them after all reads succeed", async () => {
    const values = ["https://brintellio.supabase.co", "publishable-value", "secret-value", "signing-value"];
    const request = vi.fn()
      .mockResolvedValueOnce({ access_token: "test-token" })
      .mockImplementation(async () => ({ value: values[request.mock.calls.length - 2] }));
    const environment: NodeJS.ProcessEnv = {
      KEY_VAULT_URL: "https://brintellio.vault.azure.net",
      SUPABASE_URL_EXPECTED: "https://brintellio.supabase.co",
    };

    await loadKeyVaultSecrets(environment, request);

    expect(request).toHaveBeenCalledTimes(5);
    expect(request.mock.calls[0]?.[0].hostname).toBe("169.254.169.254");
    expect(request.mock.calls[0]?.[1]).toEqual({ Metadata: "true" });
    expect(request.mock.calls[1]?.[1]).toEqual({ Authorization: "Bearer test-token" });
    expect(requiredEnvironmentKeys.map((key) => environment[key])).toEqual(values);
  });

  it("does not partially add values when a required secret is missing", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ access_token: "test-token" })
      .mockResolvedValueOnce({ value: "https://brintellio.supabase.co" })
      .mockResolvedValueOnce({});
    const environment: NodeJS.ProcessEnv = {
      KEY_VAULT_URL: "https://brintellio.vault.azure.net",
      SUPABASE_URL_EXPECTED: "https://brintellio.supabase.co",
    };

    await expect(loadKeyVaultSecrets(environment, request)).rejects.toThrow(
      "KEY_VAULT_SECRET_INVALID:supabase-publishable-key",
    );
    expect(requiredEnvironmentKeys.every((key) => environment[key] === undefined)).toBe(true);
  });

  it("rejects insecure or untrusted vault endpoints before requesting a token", async () => {
    const request = vi.fn();
    for (const vaultUrl of [
      "http://brintellio.vault.azure.net",
      "https://user:password@brintellio.vault.azure.net",
      "https://attacker.example",
    ]) {
      await expect(loadKeyVaultSecrets({ KEY_VAULT_URL: vaultUrl }, request)).rejects.toBeInstanceOf(
        KeyVaultBootstrapError,
      );
    }
    expect(request).not.toHaveBeenCalled();
  });

  it("rejects a missing or mismatched expected Supabase project before applying any secrets", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ access_token: "test-token" })
      .mockResolvedValueOnce({ value: "https://production.supabase.co" });
    const environment: NodeJS.ProcessEnv = {
      KEY_VAULT_URL: "https://brintellio.vault.azure.net",
      SUPABASE_URL_EXPECTED: "https://staging.supabase.co",
    };

    await expect(loadKeyVaultSecrets(environment, request)).rejects.toThrow("SUPABASE_URL_MISMATCH");
    expect(environment.SUPABASE_URL).toBeUndefined();
    expect(request).toHaveBeenCalledTimes(2);
    await expect(loadKeyVaultSecrets({ KEY_VAULT_URL: "https://brintellio.vault.azure.net" }, request))
      .rejects.toThrow("EXPECTED_SUPABASE_URL_INVALID");
  });
});
