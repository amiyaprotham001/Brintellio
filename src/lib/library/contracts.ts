import { isRecord, optionalText, validDate } from "@/lib/discover/contracts";

export const libraryResourceTypes = ["article", "research", "document", "topic"] as const;
export type LibraryResourceType = (typeof libraryResourceTypes)[number];
export type LibrarySavedItem = {
  id: string;
  resourceType: LibraryResourceType;
  resourceId: string;
  title: string;
  description: string | null;
  sourceName: string | null;
  tags: string[];
  savedAt: string | null;
  collectionId: string | null;
  collectionName: string | null;
  actions: { move: boolean; remove: boolean };
};
export type LibraryCollection = {
  id: string;
  name: string;
  itemCount: number;
  updatedAt: string | null;
  actions: { rename: boolean };
};
export type LibraryCapabilities = { createCollection: boolean };
export type PersonalLibraryData = {
  items: LibrarySavedItem[];
  collections: LibraryCollection[];
  capabilities: LibraryCapabilities;
  nextCursor: string | null;
};
export type LibraryCollectionData = {
  collection: LibraryCollection;
  items: LibrarySavedItem[];
  collections: LibraryCollection[];
  capabilities: LibraryCapabilities;
  nextCursor: string | null;
};

export function isLibraryRouteId(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim() || value === "." || value === ".." || /[\u0000-\u001f\u007f]/.test(value)) return false;
  try { encodeURIComponent(value); return true; } catch { return false; }
}

function parseSavedItem(value: unknown): LibrarySavedItem | null {
  if (!isRecord(value) || !isLibraryRouteId(value.id) || !isLibraryRouteId(value.resourceId) || (value.collectionId != null && !isLibraryRouteId(value.collectionId)) || !libraryResourceTypes.includes(value.resourceType as LibraryResourceType) || typeof value.title !== "string" || !value.title.trim()) return null;
  const savedAt = validDate(value.savedAt);
  if (value.savedAt != null && !savedAt) return null;
  return {
    id: value.id,
    resourceType: value.resourceType as LibraryResourceType,
    resourceId: value.resourceId,
    title: value.title.trim(),
    description: optionalText(value.description),
    sourceName: optionalText(value.sourceName),
    tags: Array.isArray(value.tags) ? value.tags.filter((tag): tag is string => typeof tag === "string" && Boolean(tag.trim())).map((tag) => tag.trim()) : [],
    savedAt,
    collectionId: value.collectionId ?? null,
    collectionName: optionalText(value.collectionName),
    actions: isRecord(value.actions) ? { move: value.actions.move === true, remove: value.actions.remove === true } : { move: false, remove: false },
  };
}

export function parseLibraryCollection(value: unknown): LibraryCollection | null {
  if (!isRecord(value) || !isLibraryRouteId(value.id) || typeof value.name !== "string" || !value.name.trim() || typeof value.itemCount !== "number" || !Number.isSafeInteger(value.itemCount) || value.itemCount < 0) return null;
  if (value.updatedAt !== undefined && value.updatedAt !== null && !validDate(value.updatedAt)) return null;
  return {
    id: value.id,
    name: value.name.trim(),
    itemCount: value.itemCount,
    updatedAt: validDate(value.updatedAt),
    actions: isRecord(value.actions) ? { rename: value.actions.rename === true } : { rename: false },
  };
}

function parseCapabilities(value: unknown): LibraryCapabilities | null {
  return isRecord(value) && typeof value.createCollection === "boolean" ? { createCollection: value.createCollection } : null;
}

function parsePage(value: unknown) {
  if (!isRecord(value) || !("nextCursor" in value) || (value.nextCursor !== null && typeof value.nextCursor !== "string")) return null;
  return { nextCursor: value.nextCursor as string | null };
}

export function parsePersonalLibrary(value: unknown): PersonalLibraryData | null {
  if (!isRecord(value) || !isRecord(value.data) || !Array.isArray(value.data.items) || !Array.isArray(value.data.collections)) return null;
  const items = value.data.items.map(parseSavedItem);
  const collections = value.data.collections.map(parseLibraryCollection);
  const capabilities = parseCapabilities(value.data.capabilities);
  const page = parsePage(value.page);
  if (items.some((item) => item === null) || collections.some((collection) => collection === null) || !capabilities || !page) return null;
  const parsedCollections = collections as LibraryCollection[];
  const collectionIds = new Set(parsedCollections.map((collection) => collection.id));
  const parsedItems = items as LibrarySavedItem[];
  if (parsedItems.some((item) => item.collectionId !== null && !collectionIds.has(item.collectionId))) return null;
  return { items: parsedItems, collections: parsedCollections, capabilities, nextCursor: page.nextCursor };
}

export function parseLibraryCollectionDetail(value: unknown, collectionId: string): LibraryCollectionData | null {
  if (!isRecord(value) || !isRecord(value.data) || !Array.isArray(value.data.items) || !Array.isArray(value.data.collections)) return null;
  const collection = parseLibraryCollection(value.data.collection);
  const items = value.data.items.map(parseSavedItem);
  const collections = value.data.collections.map(parseLibraryCollection);
  const capabilities = parseCapabilities(value.data.capabilities);
  const page = parsePage(value.page);
  if (!collection || collection.id !== collectionId || items.some((item) => item === null) || collections.some((item) => item === null) || !capabilities || !page) return null;
  const parsedItems = items as LibrarySavedItem[];
  if (parsedItems.some((item) => item.collectionId !== collectionId)) return null;
  return { collection, items: parsedItems, collections: collections as LibraryCollection[], capabilities, nextCursor: page.nextCursor };
}

export function parseLibrarySavedItem(value: unknown): LibrarySavedItem | null {
  if (!isRecord(value) || !isRecord(value.data)) return null;
  return parseSavedItem(value.data);
}

export function libraryItemsUrl(filters: { query: string; resourceType: string; sort: string; collectionId?: string }, cursor: string | null) {
  const params = new URLSearchParams();
  if (filters.query.trim()) params.set("q", filters.query.trim());
  if (filters.resourceType !== "all") params.set("type", filters.resourceType);
  if (filters.sort !== "recent") params.set("sort", filters.sort);
  if (filters.collectionId) params.set("collectionId", filters.collectionId);
  if (cursor) params.set("cursor", cursor);
  return `/api/v1/library?${params.toString()}`;
}
