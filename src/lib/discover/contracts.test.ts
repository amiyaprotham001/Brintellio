import { describe, expect, it } from "vitest";
import { parseDiscoverStory } from "./contracts";

describe("editorial story validation", () => {
  it.each(["", "..", ".", "\ud800", "a\nb"])("rejects an unsafe story identifier %s", (id) => {
    expect(parseDiscoverStory({ id, title: "A story" })).toBeNull();
  });

  it("accepts opaque IDs that require encoding", () => {
    expect(parseDiscoverStory({ id: "story/%2F", title: "A story", topicId: "topic/1" })?.id).toBe("story/%2F");
  });

  it("rejects malformed returned related coverage instead of inferring a cluster", () => {
    expect(parseDiscoverStory({ id: "story-1", title: "A story", relatedStories: { id: "other" } })).toBeNull();
    expect(parseDiscoverStory({ id: "story-1", title: "A story", relatedStories: [{ id: "", title: "Other" }] })).toBeNull();
    expect(parseDiscoverStory({ id: "story-1", title: "A story" })?.relatedStories).toEqual([]);
  });
});
