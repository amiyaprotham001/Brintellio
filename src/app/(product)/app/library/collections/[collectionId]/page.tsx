import { PersonalLibrary } from "@/components/library/personal-library";

export default async function LibraryCollectionPage({ params }: { params: Promise<{ collectionId: string }> }) {
  const { collectionId } = await params;
  return <PersonalLibrary key={collectionId} collectionId={collectionId} />;
}
