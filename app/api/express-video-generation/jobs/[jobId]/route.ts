import { NextResponse } from "next/server";

import { getExpressVideoJob } from "@/lib/expressVideoJobs";
import { requirePremiumApiAccess } from "@/lib/serverPremiumAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const access = await requirePremiumApiAccess(request);
  if (!access.allowed) return NextResponse.json({ error: access.error }, { status: access.status });

  const { jobId } = await params;
  const job = getExpressVideoJob(jobId);

  if (!job) {
    return NextResponse.json({ error: "Batch job not found." }, { status: 404 });
  }

  return NextResponse.json({
    jobId: job.id,
    status: job.status,
    progress: job.progress,
    error: job.error,
    isDownloadReady: Boolean(job.archive),
  });
}
