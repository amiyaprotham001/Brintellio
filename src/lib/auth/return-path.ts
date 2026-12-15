export function isSafeNextPath(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) {
    return false;
  }

  const pathname = value.split(/[?#]/, 1)[0];
  if (/%(?![0-9a-fA-F]{2})/.test(pathname)) return false;

  try {
    encodeURIComponent(value);
    return new URL(value, "https://brintellio.invalid").origin === "https://brintellio.invalid";
  } catch {
    return false;
  }
}

export function getSafeNextPath(value: unknown, fallback = "/app"): string {
  return isSafeNextPath(value) ? value : fallback;
}
