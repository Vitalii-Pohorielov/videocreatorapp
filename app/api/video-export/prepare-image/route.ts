import { NextResponse } from "next/server";

import { remoteImageToDataUrl } from "@/lib/remoteImageDataUrl";
import { requireAuthenticatedApiAccess } from "@/lib/serverPremiumAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function POST(request: Request) {
  const access = await requireAuthenticatedApiAccess(request);
  if (!access.allowed) return NextResponse.json({ error: access.error }, { status: access.status });

  try {
    const body = (await request.json()) as { url?: string; referer?: string };
    const imageUrl = (body.url ?? "").trim();
    if (!imageUrl) return NextResponse.json({ error: "Image URL is missing." }, { status: 400 });

    const dataUrl = await remoteImageToDataUrl(imageUrl, body.referer);
    if (!dataUrl.startsWith("data:image/")) {
      return NextResponse.json({ error: "Could not prepare the image for video export." }, { status: 422 });
    }

    return NextResponse.json({ dataUrl });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not prepare the image for video export.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
