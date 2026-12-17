import { NextResponse } from "next/server";
import { findAnnotationResources } from "@/lib/personal-knowledge/annotations";
import { requireWorkspaceSession } from "@/lib/personal-knowledge/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { session, response } = await requireWorkspaceSession();
  if (response) return response;
  const result = await findAnnotationResources(session, request.url);
  return result.response ?? NextResponse.json(result.body, { headers: { "Cache-Control": "private, no-store" } });
}
