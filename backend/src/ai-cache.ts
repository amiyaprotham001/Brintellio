import { createHash } from "node:crypto";

export type AiCacheScope = {
  actorId: string;
  workspaceId: string | null;
  permissionVersion: string;
  promptVersion: string;
  sourceVersions: readonly string[];
  task: string;
  modelKey: string;
  registryVersion: number;
};

export function aiCacheKey(scope: AiCacheScope, input: unknown): string {
  const canonical = JSON.stringify({
    actorId: scope.actorId,
    workspaceId: scope.workspaceId,
    permissionVersion: scope.permissionVersion,
    promptVersion: scope.promptVersion,
    sourceVersions: [...scope.sourceVersions].sort(),
    task: scope.task,
    modelKey: scope.modelKey,
    registryVersion: scope.registryVersion,
    input,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export class ExactResponseCache<T> {
  private readonly entries = new Map<string, { value: T; expiresAt: number }>();

  constructor(private readonly maxEntries = 256, private readonly ttlMs = 60_000, private readonly now = () => Date.now()) {
    if (!Number.isInteger(maxEntries) || maxEntries < 1 || !Number.isFinite(ttlMs) || ttlMs < 1) throw new Error("Invalid cache limits");
  }

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return structuredClone(entry.value);
  }

  set(key: string, value: T): void {
    this.entries.delete(key);
    this.entries.set(key, { value: structuredClone(value), expiresAt: this.now() + this.ttlMs });
    while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value as string);
  }

  invalidate(key: string): void { this.entries.delete(key); }
  clear(): void { this.entries.clear(); }
}
