import { describe, expect, it } from "vitest";
import ArticlePage from "./articles/[articleId]/page";
import DocumentPage from "./documents/[documentId]/page";
import TopicPage from "./topics/[topicId]/page";
import ProjectPage from "./workspace/projects/[projectId]/page";
import LibraryCollectionPage from "./library/collections/[collectionId]/page";

describe("decoded dynamic route parameters", () => {
  it.each([["report%2Ffinal", "report/final"], ["report%252Ffinal", "report%2Ffinal"], ["100%20complete", "100 complete"], ["literal%", "literal%"], ["report/final", "report/final"], ["বাংলা", "বাংলা"]])("decodes the URL segment %s once", async (segment, id) => {
    expect((await ArticlePage({ params: Promise.resolve({ articleId: segment }) })).props.articleId).toBe(id);
    expect((await DocumentPage({ params: Promise.resolve({ documentId: segment }) })).props.documentId).toBe(id);
    expect((await TopicPage({ params: Promise.resolve({ topicId: segment }) })).props.topicId).toBe(id);
    expect((await LibraryCollectionPage({ params: Promise.resolve({ collectionId: segment }) })).props.collectionId).toBe(id);
    const project = await ProjectPage({ params: Promise.resolve({ projectId: segment }), searchParams: Promise.resolve({ workspaceId: "workspace" }) });
    expect(project.props.projectId).toBe(id);
    expect(project.props.workspaceId).toBe("workspace");
  });
});
