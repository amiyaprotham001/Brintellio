import { isSafeWorkspaceId } from "@/lib/workspace/contracts";

function safeFeatureId(value: string | undefined): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 200
    && value !== "." && value !== ".." && !/[\\\u0000-\u001f\u007f]/.test(value);
}

export function isSupportedBackendApiRoute(path: string[], method: string) {
  if (path.length === 2 && path[0] === "workspaces" && path[1] === "personal") return method === "GET";
  if (path.length === 3 && path[0] === "workspaces" && isSafeWorkspaceId(path[1] ?? "") && path[2] === "projects") {
    return method === "GET" || method === "POST";
  }
  if (path.length === 4 && path[0] === "workspaces" && isSafeWorkspaceId(path[1] ?? "")
    && path[2] === "projects" && isSafeWorkspaceId(path[3] ?? "")) {
    return method === "GET" || method === "PATCH" || method === "DELETE";
  }
  if (path.length === 4 && path[0] === "workspaces" && isSafeWorkspaceId(path[1] ?? "")
    && path[2] === "assets" && path[3] === "upload-grants") return method === "POST";
  if (path.length === 4 && path[0] === "workspaces" && isSafeWorkspaceId(path[1] ?? "")
    && path[2] === "assets" && isSafeWorkspaceId(path[3] ?? "")) return method === "GET" || method === "DELETE";
  if (path.length === 5 && path[0] === "workspaces" && isSafeWorkspaceId(path[1] ?? "")
    && path[2] === "assets" && isSafeWorkspaceId(path[3] ?? "")) {
    if (path[4] === "finalize") return method === "POST";
    if (path[4] === "download-grant") return method === "GET";
    return false;
  }
  if (path.length === 3 && path[0] === "storage" && path[1] === "uploads" && isSafeWorkspaceId(path[2] ?? "")) return method === "PUT";
  if (path.length === 1 && path[0] === "jobs") return method === "POST";
  if (path.length === 2 && path[0] === "jobs" && isSafeWorkspaceId(path[1] ?? "")) return method === "GET";
  if (path.length === 3 && path[0] === "jobs" && isSafeWorkspaceId(path[1] ?? "") && path[2] === "cancel") return method === "POST";
  if (path.length === 1 && path[0] === "job-schedules") return method === "POST";
  if (path.length === 2 && path[0] === "job-schedules" && isSafeWorkspaceId(path[1] ?? "")) return method === "DELETE";
  if (path.length === 2 && path[0] === "billing" && path[1] === "state") return method === "GET";
  if (path.length === 2 && path[0] === "billing" && path[1] === "plans") return method === "GET";
  if (path.length === 2 && path[0] === "billing" && ["checkout", "portal", "health"].includes(path[1] ?? "")) {
    return path[1] === "health" ? method === "GET" : method === "POST";
  }
  if (path.length === 3 && path[0] === "billing" && path[1] === "subscription"
    && ["change", "cancel"].includes(path[2] ?? "")) return method === "POST";
  if (path.length === 2 && path[0] === "monetag" && path[1] === "consent") return method === "POST";
  if (path.length === 2 && path[0] === "monetag" && path[1] === "placement") return method === "GET";
  if (path.length === 2 && path[0] === "account" && path[1] === "deletion") return method === "POST";
  if (path.length === 2 && path[0] === "ai" && path[1] === "tasks") return method === "POST";
  if (path.length === 2 && path[0] === "ai" && path[1] === "keys") return method === "POST";
  if (path.length === 3 && path[0] === "ai" && path[1] === "keys"
    && /^[a-z0-9][a-z0-9._-]{0,119}$/.test(path[2] ?? "")) return method === "GET" || method === "DELETE";
  if (path.length === 4 && path[0] === "ai" && path[1] === "keys"
    && /^[a-z0-9][a-z0-9._-]{0,119}$/.test(path[2] ?? "") && path[3] === "revoke") return method === "POST";
  if (path[0] === "research") {
    if (path.length === 2 && path[1] === "capabilities") return method === "GET";
    if (path.length === 1) return method === "GET" || method === "POST";
    if (path.length === 2 && safeFeatureId(path[1])) return method === "GET";
    if (path.length === 3 && safeFeatureId(path[1]) && ["retry", "cancel"].includes(path[2] ?? "")) return method === "POST";
  }
  if (path[0] === "verify") {
    if (path.length === 2 && path[1] === "capabilities") return method === "GET";
    if (path.length === 1) return method === "GET" || method === "POST";
    if (path.length === 2 && safeFeatureId(path[1])) return method === "GET";
  }
  if (path[0] === "discover" && path.length === 1) return method === "GET";
  if (path.length === 1 && path[0] === "sources") return method === "GET";
  if (path[0] === "articles" && path.length === 2 && safeFeatureId(path[1])) return method === "GET";
  if (path[0] === "topics" && path.length === 2 && safeFeatureId(path[1])) return method === "GET";
  if (path[0] === "topics" && path.length === 3 && safeFeatureId(path[1]) && path[2] === "follow") return method === "POST" || method === "DELETE";
  if (path[0] === "digests" && path.length === 1) return method === "GET";
  if (path[0] === "documents") {
    if (path.length === 1) return method === "GET";
    if (path.length === 2 && path[1] === "capabilities") return method === "GET";
    if (path.length === 2 && path[1] === "upload") return method === "POST";
    if (path.length === 2 && safeFeatureId(path[1])) return method === "DELETE";
    if (path.length === 3 && safeFeatureId(path[1])) {
      if (["retry", "complete-upload"].includes(path[2] ?? "")) return method === "POST";
      if (["viewer", "search", "content", "download"].includes(path[2] ?? "")) return method === "GET";
      if (path[2] === "chat") return method === "GET" || method === "POST";
    }
    if (path.length === 4 && safeFeatureId(path[1]) && path[2] === "chat" && safeFeatureId(path[3])) return method === "GET";
    if (path.length === 5 && safeFeatureId(path[1]) && path[2] === "chat" && path[3] === "tasks" && safeFeatureId(path[4])) return method === "GET";
    if (path.length === 6 && safeFeatureId(path[1]) && path[2] === "chat" && path[3] === "tasks" && safeFeatureId(path[4]) && path[5] === "retry") return method === "POST";
  }
  if (path[0] === "assistant") {
    if (path.length === 2 && path[1] === "capabilities") return method === "GET";
    if (path.length === 2 && path[1] === "conversations") return method === "GET" || method === "POST";
    if (path.length === 3 && path[1] === "conversations" && safeFeatureId(path[2])) return method === "GET";
    if (path.length === 4 && path[1] === "conversations" && safeFeatureId(path[2]) && path[3] === "messages") return method === "POST";
    if (path.length === 3 && path[1] === "tasks" && safeFeatureId(path[2])) return method === "GET";
    if (path.length === 4 && path[1] === "tasks" && safeFeatureId(path[2]) && ["retry", "cancel"].includes(path[3] ?? "")) return method === "POST";
  }
  if (path[0] === "translate") {
    if (path.length === 2 && path[1] === "capabilities") return method === "GET";
    if (path.length === 1) return method === "GET" || method === "POST";
    if (path.length === 2 && safeFeatureId(path[1])) return method === "GET";
    if (path.length === 3 && safeFeatureId(path[1]) && path[2] === "cancel") return method === "POST";
  }
  if (path[0] === "audio") {
    if (path.length === 2 && path[1] === "library") return method === "GET";
    if (path.length === 3 && path[1] === "history" && safeFeatureId(path[2])) return method === "PUT";
  }
  if (path[0] === "alerts") {
    if (path.length === 1) return method === "GET" || method === "POST";
    if (path.length === 2 && path[1] === "preferences") return method === "PATCH";
    if (path.length === 2 && safeFeatureId(path[1])) return method === "PATCH" || method === "DELETE";
  }
  return false;
}

export function isSupportedApplicationApiRoute(path: string[], method: string) {
  if (path[0] === "search" && path.length === 1) return method === "GET";
  if (path[0] === "library") {
    if (path.length === 1) return method === "GET";
    if (path.length === 2 && path[1] === "saved-items") return method === "POST";
    if (path.length === 3 && path[1] === "saved-items" && safeFeatureId(path[2])) return method === "PATCH" || method === "DELETE";
    if (path.length === 2 && path[1] === "collections") return method === "POST";
    if (path.length === 3 && path[1] === "collections" && safeFeatureId(path[2])) return method === "GET" || method === "PATCH" || method === "DELETE";
  }
  if (path[0] === "annotations") {
    if (path.length === 1) return method === "GET" || method === "POST";
    if (path.length === 2 && path[1] === "resources") return method === "GET";
    if (path.length === 2 && safeFeatureId(path[1])) return method === "PATCH" || method === "DELETE";
  }
  return false;
}

export function isSupportedBackendStreamRoute(path: string[]) {
  return (path.length === 4 && path[0] === "assistant" && path[1] === "conversations"
    && safeFeatureId(path[2]) && path[3] === "messages")
    || (path.length === 3 && path[0] === "documents" && safeFeatureId(path[1]) && path[2] === "chat");
}
