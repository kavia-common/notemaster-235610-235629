// PUBLIC_INTERFACE
export function parseTags(input) {
  /** Parse a comma-separated tag input into a normalized array of unique tags. */
  if (!input) return [];
  const parts = input
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => t.replace(/\s+/g, "-").toLowerCase());
  return Array.from(new Set(parts));
}

// PUBLIC_INTERFACE
export function formatTags(tags) {
  /** Format tags array as a comma-separated string for input fields. */
  if (!Array.isArray(tags) || tags.length === 0) return "";
  return tags.join(", ");
}

// PUBLIC_INTERFACE
export function collectAllTags(notes) {
  /** Collect all tags from notes, returning a sorted unique list. */
  const set = new Set();
  (notes || []).forEach((n) => {
    (n.tags || []).forEach((t) => set.add(String(t)));
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}
