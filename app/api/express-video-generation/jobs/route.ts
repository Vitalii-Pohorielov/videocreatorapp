import { NextResponse } from "next/server";

import { BatchRequestError, parseExpressBatchUrls, parseExpressPreparedProjects } from "@/lib/expressVideoBatch";
import { startExpressVideoJob } from "@/lib/expressVideoJobs";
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
    const job = startExpressVideoJob(batchItems);

    return NextResponse.json({
      jobId: job.id,
      status: job.status,
      progress: job.progress,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not start the video batch.";
    if (error instanceof BatchRequestError) {
      return NextResponse.json({ error: message }, { status: 400 });
    }

    console.error("[express-video-generation] Could not start job", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
