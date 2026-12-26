import { isRecord, optionalText, validDate } from "@/lib/discover/contracts";

export type AnnotationKind = "note" | "highlight";
export type AnnotationResourceType = "article" | "research" | "document" | "topic";
export type AnnotationSourceReference = { pageNumber: number | null; pageReference: string | null; locator: string | null };
export type AnnotationResource = { id: string; type: AnnotationResourceType; title: string };
export type AnnotationCollection = { id: string; name: string };
export type Annotation = {
  id: string;
  kind: AnnotationKind;
  title: string | null;
  body: string;
  origin: "user" | "ai" | null;
  highlightedText: string | null;
  resource: AnnotationResource;
  sourceReference: AnnotationSourceReference | null;
  collectionId: string | null;
  collectionName: string | null;
  createdAt: string;
  updatedAt: string;
  actions: { edit: boolean; delete: boolean; move: boolean };
};
export type AnnotationCapabilities = { createNote: boolean; createHighlight: boolean; associateCollection: boolean };
export type AnnotationLibrary = { items: Annotation[]; collections: AnnotationCollection[]; capabilities: AnnotationCapabilities; nextCursor: string | null };
export type AnnotationResourceResult = { resources: AnnotationResource[]; nextCursor: string | null };

function validRouteId(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim() || value === "." || value === ".." || /[\u0000-\u001f\u007f]/.test(value)) return false;
  try { encodeURIComponent(value); return true; } catch { return false; }
}

function parseResource(value: unknown): AnnotationResource | null {
  if (!isRecord(value) || !validRouteId(value.id) || typeof value.title !== "string" || !value.title.trim()) return null;
  const type = value.type;
  if (type !== "article" && type !== "research" && type !== "document" && type !== "topic") return null;
  return { id: value.id, type, title: value.title.trim() };
}

function parseCollection(value: unknown): AnnotationCollection | null {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id || typeof value.name !== "string" || !value.name.trim()) return null;
  return { id: value.id, name: value.name.trim() };
}

function parseSourceReference(value: unknown): AnnotationSourceReference | null | undefined {
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) return undefined;
  const pageNumber = value.pageNumber;
  if (pageNumber !== null && pageNumber !== undefined && (typeof pageNumber !== "number" || !Number.isSafeInteger(pageNumber) || pageNumber < 1)) return undefined;
  const pageReference = optionalText(value.pageReference);
  const locator = optionalText(value.locator);
  if (pageNumber == null && !pageReference && !locator) return undefined;
  return { pageNumber: typeof pageNumber === "number" ? pageNumber : null, pageReference, locator };
}

function parseAnnotation(value: unknown): Annotation | null {
  if (!isRecord(value) || !validRouteId(value.id) || (value.kind !== "note" && value.kind !== "highlight") || typeof value.body !== "string" || !isRecord(value.resource)) return null;
  const resource = parseResource(value.resource);
  const createdAt = validDate(value.createdAt);
  const updatedAt = validDate(value.updatedAt);
  const sourceReference = parseSourceReference(value.sourceReference);
  if (!resource || !createdAt || !updatedAt || sourceReference === undefined) return null;
  if (value.kind === "highlight" && (typeof value.highlightedText !== "string" || !value.highlightedText.trim())) return null;
  if (value.kind === "note" && value.highlightedText != null && typeof value.highlightedText !== "string") return null;
  return {
    id: value.id,
    kind: value.kind,
    title: optionalText(value.title),
    body: value.body,
    origin: value.origin === "user" || value.origin === "ai" ? value.origin : null,
    highlightedText: typeof value.highlightedText === "string" ? value.highlightedText : null,
    resource,
    sourceReference,
    collectionId: optionalText(value.collectionId),
    collectionName: optionalText(value.collectionName),
    createdAt,
    updatedAt,
    actions: isRecord(value.actions) ? { edit: value.actions.edit === true, delete: value.actions.delete === true, move: value.actions.move === true } : { edit: false, delete: false, move: false },
  };
}

function parseCollections(value: unknown) {
  if (!Array.isArray(value)) return null;
  const collections = value.map(parseCollection);
  return collections.some((collection) => collection === null) ? null : collections as AnnotationCollection[];
}

function parseCapabilities(value: unknown): AnnotationCapabilities | null {
  if (!isRecord(value) || typeof value.createNote !== "boolean" || typeof value.createHighlight !== "boolean" || typeof value.associateCollection !== "boolean") return null;
  return { createNote: value.createNote, createHighlight: value.createHighlight, associateCollection: value.associateCollection };
}

function parseNextCursor(value: unknown) {
  if (!isRecord(value) || !("nextCursor" in value) || (value.nextCursor !== null && typeof value.nextCursor !== "string")) return null;
  return { nextCursor: value.nextCursor as string | null };
}

export function parseAnnotationLibrary(value: unknown): AnnotationLibrary | null {
  if (!isRecord(value) || !isRecord(value.data) || !Array.isArray(value.data.annotations)) return null;
  const items = value.data.annotations.map(parseAnnotation);
  const collections = parseCollections(value.data.collections);
  const capabilities = parseCapabilities(value.data.capabilities);
  const page = parseNextCursor(value.page);
  if (items.some((item) => item === null) || !collections || !capabilities || !page) return null;
  const parsedItems = items as Annotation[];
  const collectionIds = new Set(collections.map((collection) => collection.id));
  if (parsedItems.some((item) => item.collectionId !== null && !collectionIds.has(item.collectionId))) return null;
  return { items: parsedItems, collections, capabilities, nextCursor: page.nextCursor };
}

export function parseAnnotationResourceResults(value: unknown): AnnotationResourceResult | null {
  if (!isRecord(value) || !Array.isArray(value.data)) return null;
  const resources = value.data.map(parseResource);
  const page = parseNextCursor(value.page);
  if (resources.some((resource) => resource === null) || !page) return null;
  return { resources: resources as AnnotationResource[], nextCursor: page.nextCursor };
}

export function parseAnnotationMutation(value: unknown): Annotation | null {
  if (!isRecord(value) || !isRecord(value.data)) return null;
  return parseAnnotation(value.data);
}

export function annotationListUrl(filters: { query: string; kind: string; resourceType: string; collectionId: string; sort: string }, cursor: string | null) {
  const params = new URLSearchParams();
  if (filters.query.trim()) params.set("q", filters.query.trim());
  if (filters.kind !== "all") params.set("kind", filters.kind);
  if (filters.resourceType !== "all") params.set("resourceType", filters.resourceType);
  if (filters.collectionId !== "all") params.set("collectionId", filters.collectionId);
  if (filters.sort !== "recent") params.set("sort", filters.sort);
  if (cursor) params.set("cursor", cursor);
  return `/api/v1/annotations?${params.toString()}`;
}

export function annotationResourceSearchUrl(query: string, resourceType: AnnotationResourceType, resourceId?: string) {
  const params = new URLSearchParams({ q: query.trim(), type: resourceType });
  if (resourceId) params.set("id", resourceId);
  return `/api/v1/annotations/resources?${params.toString()}`;
}
