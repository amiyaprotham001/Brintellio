import { DocumentViewer } from "@/components/documents/document-viewer";
import { decodeRouteSegment } from "@/lib/route-segment";

type DocumentPageProps = { params: Promise<{ documentId: string }> };

export default async function DocumentPage({ params }: DocumentPageProps) {
  const { documentId } = await params;
  return <DocumentViewer documentId={decodeRouteSegment(documentId)} />;
}
