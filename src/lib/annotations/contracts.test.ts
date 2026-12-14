import { describe, expect, it } from "vitest";
import { annotationListUrl, annotationResourceSearchUrl, parseAnnotationLibrary, parseAnnotationResourceResults } from "./contracts";

const annotation = {
  id: "annotation-1",
  kind: "highlight",
  title: "Investment claim",
  body: "Compare this with the previous section.",
  highlightedText: "The exact source excerpt.",
  resource: { type: "document", id: "document-1", title: "Annual report.pdf" },
  sourceReference: { pageNumber: 12, pageReference: "Page 12, section 2", locator: "paragraph:4" },
  collectionId: "collection-1",
  collectionName: "Reports",
  createdAt: "2026-12-10T10:00:00.000Z",
  updatedAt: "2026-12-11T10:00:00.000Z",
  actions: { edit: true, delete: true, move: true },
};

describe("notes and highlights contracts", () => {
  it("preserves exact selected text and source/page references", () => {
    const parsed = parseAnnotationLibrary({ data: {
      annotations: [annotation],
      collections: [{ id: "collection-1", name: "Reports" }],
      capabilities: { createNote: true, createHighlight: true, associateCollection: true },
    }, page: { nextCursor: null } });

    expect(parsed?.items[0]).toMatchObject({
      highlightedText: "The exact source excerpt.",
      resource: { type: "document", id: "document-1" },
      sourceReference: { pageNumber: 12, pageReference: "Page 12, section 2", locator: "paragraph:4" },
    });
  });

  it("rejects malformed highlights, invalid pages, and foreign collection references", () => {
    const base = { data: { annotations: [annotation], collections: [{ id: "collection-1", name: "Reports" }], capabilities: { createNote: true, createHighlight: true, associateCollection: true } }, page: { nextCursor: null } };
    expect(parseAnnotationLibrary({ ...base, data: { ...base.data, annotations: [{ ...annotation, sourceReference: { pageNumber: -1 } }] } })).toBeNull();
    expect(parseAnnotationLibrary({ ...base, data: { ...base.data, annotations: [{ ...annotation, highlightedText: "  " }] } })).toBeNull();
    expect(parseAnnotationLibrary({ ...base, data: { ...base.data, annotations: [{ ...annotation, collectionId: "foreign" }] } })).toBeNull();
  });

  it("rejects unsafe resource and annotation route identifiers", () => {
    const base = { data: { annotations: [annotation], collections: [{ id: "collection-1", name: "Reports" }], capabilities: { createNote: true, createHighlight: true, associateCollection: true } }, page: { nextCursor: null } };
    for (const id of [".", "..", "\ud800", "bad\nvalue", "   "]) {
      expect(parseAnnotationLibrary({ ...base, data: { ...base.data, annotations: [{ ...annotation, id }] } })).toBeNull();
      expect(parseAnnotationLibrary({ ...base, data: { ...base.data, annotations: [{ ...annotation, resource: { ...annotation.resource, id } }] } })).toBeNull();
      expect(parseAnnotationResourceResults({ data: [{ ...annotation.resource, id }], page: { nextCursor: null } })).toBeNull();
    }
  });

  it("builds authenticated list and accessible resource-search query strings", () => {
    expect(annotationListUrl({ query: " budget ", kind: "note", resourceType: "article", collectionId: "collection-1", sort: "oldest" }, "cursor+1")).toBe("/api/v1/annotations?q=budget&kind=note&resourceType=article&collectionId=collection-1&sort=oldest&cursor=cursor%2B1");
    expect(annotationResourceSearchUrl("Annual report", "document", "document-1")).toBe("/api/v1/annotations/resources?q=Annual+report&type=document&id=document-1");
  });
});
