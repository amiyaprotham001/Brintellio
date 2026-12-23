import type { NextRequest } from "next/server";
import { proxyBackendStreamRequest } from "@/app/api/backend/v1/[...path]/proxy";

type RouteContext = { params: Promise<{ path: string[] }> };

export async function POST(request: NextRequest, context: RouteContext) {
  return proxyBackendStreamRequest(request, (await context.params).path ?? []);
}
