import { PersonalLibrary } from "@/components/library/personal-library";
import { decodeRouteSegment } from "@/lib/route-segment";

export default async function LibraryCollectionPage({ params }: { params: Promise<{ collectionId: string }> }) {
  const { collectionId } = await params;
  const id = decodeRouteSegment(collectionId);
  return <PersonalLibrary key={id} collectionId={id} />;
}
