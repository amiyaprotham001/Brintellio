import { NextResponse } from "next/server";
import { z } from "zod";
import { saveDocument } from "@/lib/personal-knowledge/library";
import { canMutate, error, invalidJson, requireWorkspaceSession } from "@/lib/personal-knowledge/server";

export const runtime = "nodejs";
const schema = z.object({ resourceType: z.enum(["article", "research", "document", "topic"]), resourceId: z.string().min(1).max(200) }).strict();

export async function POST(request: Request) {
  if (!canMutate(request)) return error(403, "CROSS_ORIGIN_MUTATION", "The request origin is not permitted.");
  const { session, response } = await requireWorkspaceSession();
  if (response) return response;
  let raw: unknown;
  try { raw = await request.json(); } catch { return invalidJson(); }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return error(400, "INVALID_SAVED_RESOURCE", "The saved resource request is invalid.");
  const result = await saveDocument(session, parsed.data.resourceType, parsed.data.resourceId);
  if (result.response || !result.item) return result.response;
  return NextResponse.json({ data: result.item }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
