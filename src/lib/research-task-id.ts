/** Checks whether a task ID can be carried safely in the existing research URL. */
export function isNavigableResearchTaskId(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 200 || !value.trim() || value === "." || value === ".." || /[\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    encodeURIComponent(value);
    return true;
  } catch {
    return false;
  }
}
