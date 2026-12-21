import { NextResponse } from "next/server";

import { captureWebsiteScreenshotDataUrl } from "@/lib/websiteScreenshot";
import { requirePremiumApiAccess } from "@/lib/serverPremiumAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request) {
  const access = await requirePremiumApiAccess(request);
  if (!access.allowed) return NextResponse.json({ error: access.error }, { status: access.status });

  try {
    const body = (await request.json()) as { url?: unknown };
    const input = typeof body.url === "string" ? body.url.trim() : "";
    if (!input) return NextResponse.json({ error: "Add a website URL first." }, { status: 400 });
    const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return NextResponse.json({ error: "Use an HTTP or HTTPS website URL." }, { status: 400 });
    }

    const screenshotImageUrl = await captureWebsiteScreenshotDataUrl(url.toString());
    return NextResponse.json({ screenshotImageUrl, screenshotSourceUrl: url.toString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not capture this website.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
