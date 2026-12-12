import { NotesHighlights } from "@/components/annotations/notes-highlights";

export default async function NotesPage({ searchParams }: { searchParams: Promise<{ resourceType?: string | string[]; resourceId?: string | string[]; pageNumber?: string | string[]; pageReference?: string | string[] }> }) {
  const params = await searchParams;
  const resourceType = Array.isArray(params.resourceType) ? params.resourceType[0] : params.resourceType;
  const resourceId = Array.isArray(params.resourceId) ? params.resourceId[0] : params.resourceId;
  const pageNumberValue = Array.isArray(params.pageNumber) ? params.pageNumber[0] : params.pageNumber;
  const pageReferenceValue = Array.isArray(params.pageReference) ? params.pageReference[0] : params.pageReference;
  const initialResource: { type: "article" | "document"; id: string } | undefined = (resourceType === "article" || resourceType === "document") && resourceId && resourceId.length <= 200
    ? { type: resourceType, id: resourceId }
    : undefined;
  const pageNumber = pageNumberValue ? Number(pageNumberValue) : null;
  const initialReference = resourceType === "document" && ((pageNumber !== null && Number.isSafeInteger(pageNumber) && pageNumber > 0) || pageReferenceValue?.trim())
    ? { pageNumber: pageNumber !== null && Number.isSafeInteger(pageNumber) && pageNumber > 0 ? pageNumber : null, pageReference: pageReferenceValue?.slice(0, 160) || null, locator: null }
    : undefined;
  return <NotesHighlights initialResource={initialResource} initialReference={initialReference} />;
}
