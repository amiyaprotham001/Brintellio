import { describe, expect, it } from "vitest";
import { libraryItemsUrl, parseLibraryCollectionDetail, parsePersonalLibrary } from "./contracts";

const collection = { id: "collection-1", name: "Reading list", itemCount: 1, updatedAt: "2026-12-10T12:00:00.000Z", actions: { rename: true } };
const savedItem = { id: "save-1", resourceType: "article", resourceId: "article-1", title: "An authorized article", description: null, savedAt: "2026-12-10T12:00:00.000Z", collectionId: "collection-1", collectionName: "Reading list", actions: { move: true, remove: true } };

describe("personal library contracts", () => {
  it("parses only supported saved resource types and actor-resolved collection data", () => {
    const parsed = parsePersonalLibrary({ data: {
      items: [savedItem],
      collections: [collection],
      capabilities: { createCollection: true },
    }, page: { nextCursor: null } });
    expect(parsed?.items[0]).toMatchObject({ id: "save-1", resourceType: "article", resourceId: "article-1" });
    expect(parsed?.collections[0]).toMatchObject({ id: "collection-1", itemCount: 1, actions: { rename: true } });
    expect(parsePersonalLibrary({ data: { items: [{ ...savedItem, resourceType: "unknown" }], collections: [collection], capabilities: { createCollection: false } }, page: { nextCursor: null } })).toBeNull();
  });

  it("requires a valid page cursor and matching collection membership", () => {
    const detail = { data: { collection, items: [savedItem], collections: [collection], capabilities: { createCollection: false } }, page: { nextCursor: null } };
    expect(parseLibraryCollectionDetail(detail, "collection-1")?.items).toHaveLength(1);
    expect(parseLibraryCollectionDetail(detail, "foreign-collection")).toBeNull();
    expect(parseLibraryCollectionDetail({ ...detail, data: { ...detail.data, items: [{ ...savedItem, collectionId: null }] } }, "collection-1")).toBeNull();
    expect(parsePersonalLibrary({ data: { items: [], collections: [], capabilities: { createCollection: false } } })).toBeNull();
  });

  it("accepts a missing save date without inventing one", () => {
    const payload = { data: { items: [{ ...savedItem, savedAt: null }], collections: [collection], capabilities: { createCollection: false } }, page: { nextCursor: null } };
    expect(parsePersonalLibrary(payload)?.items[0].savedAt).toBeNull();
    expect(parsePersonalLibrary({ ...payload, data: { ...payload.data, items: [{ ...savedItem, savedAt: "invalid" }] } })).toBeNull();
  });

  it("encodes server-side library search, filters, sort, collection and pagination", () => {
    expect(libraryItemsUrl({ query: " report ", resourceType: "document", sort: "title", collectionId: "collection/1" }, "next cursor")).toBe("/api/v1/library?q=report&type=document&sort=title&collectionId=collection%2F1&cursor=next+cursor");
  });

  it("rejects unsafe resource, save and collection identifiers before rendering links or actions", () => {
    const response = (item: unknown, group: unknown) => ({ data: { items: [item], collections: [group], capabilities: { createCollection: false } }, page: { nextCursor: null } });
    for (const id of [".", "..", "\u0000", "\ud800", "   "]) {
      expect(parsePersonalLibrary(response({ ...savedItem, id }, collection))).toBeNull();
      expect(parsePersonalLibrary(response({ ...savedItem, resourceId: id }, collection))).toBeNull();
      expect(parsePersonalLibrary(response({ ...savedItem, collectionId: id }, collection))).toBeNull();
      expect(parsePersonalLibrary(response(savedItem, { ...collection, id }))).toBeNull();
    }
    expect(parsePersonalLibrary(response({ ...savedItem, collectionId: " collection-1 " }, { ...collection, id: " collection-1 " }))?.items[0].collectionId).toBe(" collection-1 ");
  });
});
