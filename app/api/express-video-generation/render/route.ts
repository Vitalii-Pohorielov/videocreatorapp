import { NextResponse } from "next/server";

import { BatchRequestError, parseExpressBatchUrls, parseExpressPreparedProjects, renderExpressVideoBatch } from "@/lib/expressVideoBatch";
import { requirePremiumApiAccess } from "@/lib/serverPremiumAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  const access = await requirePremiumApiAccess(request);
  if (!access.allowed) return NextResponse.json({ error: access.error }, { status: access.status });

  try {
    const body = (await request.json()) as { urls?: unknown; projects?: unknown };
    const batchItems = Array.isArray(body.projects) ? parseExpressPreparedProjects(body) : parseExpressBatchUrls(body);
    const archive = await renderExpressVideoBatch(batchItems);

    return new NextResponse(archive, {
      status: 200,
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="express-video-generation.zip"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not generate the video batch.";
    if (error instanceof BatchRequestError) {
      return NextResponse.json({ error: message }, { status: 400 });
    }

    console.error("[express-video-generation] Batch render failed", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
