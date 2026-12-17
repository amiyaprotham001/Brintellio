import { NextResponse } from "next/server";
import { z } from "zod";
import { listLibrary } from "@/lib/personal-knowledge/library";
import { canMutate, error, invalidJson, requireWorkspaceSession } from "@/lib/personal-knowledge/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { session, response } = await requireWorkspaceSession();
  if (response) return response;
  const result = await listLibrary(session, request.url);
  return result.response ?? NextResponse.json(result.body, { headers: { "Cache-Control": "private, no-store" } });
}

const collectionSchema = z.object({ name: z.string().trim().min(1).max(80) }).strict();

export async function POST(request: Request) {
  if (!canMutate(request)) return error(403, "CROSS_ORIGIN_MUTATION", "The request origin is not permitted.");
  const { session, response } = await requireWorkspaceSession();
  if (response) return response;
  let raw: unknown;
  try { raw = await request.json(); } catch { return invalidJson(); }
  const parsed = collectionSchema.safeParse(raw);
  if (!parsed.success) return error(400, "INVALID_COLLECTION", "Collection names must be between 1 and 80 characters.");
  const result = await session.client.from("personal_collections").insert({ owner_id: session.userId, name: parsed.data.name })
    .select("id, name, updated_at").single();
  if (result.error?.code === "23505") return error(409, "COLLECTION_NAME_EXISTS", "A collection with that name already exists.");
  if (result.error || !result.data) return error(503, "COLLECTION_WRITE_FAILED", "The collection could not be created.");
  return NextResponse.json({ data: { id: result.data.id, name: result.data.name, itemCount: 0, updatedAt: result.data.updated_at, actions: { rename: true } } }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
