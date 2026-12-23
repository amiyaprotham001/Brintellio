import { describe, expect, it } from "vitest";
import { parsePersonalWorkspace, parseProjectDetail, parseProjectMutation } from "./contracts";

const summary = { id: "project-1", name: "Climate research", description: "Study regional adaptation.", updatedAt: "2026-11-01T09:30:00Z", actions: { edit: true, delete: true } };
const personalWorkspace = { data: { workspace: { id: "workspace-1", name: "My workspace", type: "personal", actions: { createProject: true } }, projects: [summary], activity: [{ id: "activity-1", occurredAt: "2026-11-01T09:30:00Z", message: "Project updated." }] } };

describe("personal workspace contracts", () => {
  it("parses only an explicitly personal, owner-scoped workspace response", () => {
    expect(parsePersonalWorkspace(personalWorkspace)?.projects[0].name).toBe("Climate research");
    expect(parsePersonalWorkspace({ data: { ...personalWorkspace.data, workspace: { ...personalWorkspace.data.workspace, type: "team" } } })).toBeNull();
    expect(parsePersonalWorkspace({ data: { workspace: personalWorkspace.data.workspace, projects: [{ ...summary, actions: undefined }] } })).toBeNull();
  });

  it("parses project detail relations and service-advertised actions", () => {
    const detail = parseProjectDetail({ data: { project: {
      ...summary,
      createdAt: "2026-10-01T10:00:00Z",
      relatedResearch: [{ id: "research-1", title: "Coastal resilience review", status: "completed" }],
      relatedDocuments: [{ id: "document-1", title: "Regional report", status: "ready" }],
      savedResources: [{ id: "save-1", resourceType: "article", resourceId: "article-1", title: "A source article", savedAt: "2026-10-15T11:00:00Z" }],
      activity: [],
    } } });
    expect(detail?.relatedResearch?.[0].title).toBe("Coastal resilience review");
    expect(detail?.savedResources?.[0].resourceType).toBe("article");
    expect(parseProjectMutation({ data: { project: { ...summary, id: "other-project" } } })?.id).toBe("other-project");
    expect(parseProjectDetail({ data: { project: { ...summary, relatedResearch: [{ id: "bad" }], relatedDocuments: [], savedResources: [] } } })).toBeNull();
  });

  it("accepts backend workspace/project DTOs without changing the legacy client contract", () => {
    const backendWorkspace = {
      data: {
        workspace: { id: "30000000-0000-4000-8000-000000000003", name: "Personal workspace", description: null, type: "personal", actions: { createProject: true } },
        projects: [{ id: "40000000-0000-4000-8000-000000000004", name: "Backend project", description: null, updatedAt: "2026-11-01T09:30:00Z", actions: { edit: true, delete: true } }],
      },
    };
    const backendProject = { data: { project: { ...backendWorkspace.data.projects[0], createdAt: "2026-10-01T10:00:00Z" } } };

    expect(parsePersonalWorkspace(backendWorkspace)).toMatchObject({
      id: "30000000-0000-4000-8000-000000000003",
      projects: [{ id: "40000000-0000-4000-8000-000000000004", name: "Backend project" }],
    });
    expect(parseProjectDetail(backendProject)).toMatchObject({ id: "40000000-0000-4000-8000-000000000004", name: "Backend project" });
  });
});
