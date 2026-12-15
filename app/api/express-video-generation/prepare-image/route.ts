import { NextResponse } from "next/server";

import { remoteImageToDataUrl } from "@/lib/remoteImageDataUrl";
import { requirePremiumApiAccess } from "@/lib/serverPremiumAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function POST(request: Request) {
  const access = await requirePremiumApiAccess(request);
  if (!access.allowed) return NextResponse.json({ error: access.error }, { status: access.status });

  try {
    const body = (await request.json()) as { url?: string; referer?: string };
    const imageUrl = (body.url ?? "").trim();
    if (!imageUrl) return NextResponse.json({ error: "Logo URL is missing." }, { status: 400 });

    const dataUrl = await remoteImageToDataUrl(imageUrl, body.referer);
    if (!dataUrl.startsWith("data:image/")) {
      return NextResponse.json({ error: "Could not embed the logo for browser rendering." }, { status: 422 });
    }

    return NextResponse.json({ dataUrl });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not prepare the logo for browser rendering.";
    const upstreamStatus = message.match(/Image request failed with status (\d{3})\./)?.[1];
    const status = upstreamStatus ? (Number(upstreamStatus) === 429 ? 429 : 502) : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
