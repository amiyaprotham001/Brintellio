import type { NextRequest } from "next/server";
import { proxyBackendRequest } from "@/app/api/backend/v1/[...path]/proxy";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ path: string[] }> };

async function handle(request: NextRequest, context: RouteContext) {
  return proxyBackendRequest(request, (await context.params).path ?? []);
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
export const PUT = handle;
