import { NextResponse } from "next/server";
import { makeCursor, parseCursor, requireWorkspaceSession, error } from "@/lib/personal-knowledge/server";

export const runtime = "nodejs";
const PAGE_SIZE = 50;

export async function GET(request: Request) {
  const { session, response } = await requireWorkspaceSession();
  if (response) return response;
  if (process.env.DOCUMENT_SEARCH_ENABLED !== "true") return error(503, "SEARCH_UNAVAILABLE", "Document search is not enabled until extraction workers and the index are verified.");
  const params = new URL(request.url).searchParams;
  const query = params.get("q")?.trim() ?? "";
  const rawCursor = params.get("cursor");
  if (!query || query.length > 200) return error(400, "INVALID_SEARCH_QUERY", "Search terms must be between 1 and 200 characters.");
  const cursor = parseCursor(rawCursor, "recent", ["created_at"]);
  if (cursor === undefined) return error(400, "INVALID_CURSOR", "The search cursor is invalid.");
  const result = await session.client.rpc("search_owned_documents", {
    p_query: query,
    p_cursor_at: cursor?.key ?? null,
    p_cursor_id: cursor?.id ?? null,
    p_limit: PAGE_SIZE + 1,
  });
  if (result.error) return error(503, "SEARCH_UNAVAILABLE", "Document search is temporarily unavailable.");
  const rows = (result.data ?? []) as { asset_id: string; title: string; snippet: string; matched_at: string }[];
  const pageRows = rows.slice(0, PAGE_SIZE);
  const next = rows.length > PAGE_SIZE && pageRows.length ? pageRows.at(-1)! : null;
  return NextResponse.json({
    data: pageRows.map((row) => ({ id: row.asset_id, type: "document" as const, title: row.title, snippet: row.snippet })),
    page: { nextCursor: next ? makeCursor("recent", "created_at", next.matched_at, next.asset_id) : null },
    meta: { completeness: "partial", availableTypes: ["document"], unavailableTypes: ["article", "research", "topic"] },
  }, { headers: { "Cache-Control": "private, no-store" } });
}
