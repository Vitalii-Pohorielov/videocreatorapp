import { NextResponse } from "next/server";

import { generateProjectFromUrl } from "@/lib/siteGenerator";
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

    let url: URL;
    try {
      url = new URL(input.startsWith("http://") || input.startsWith("https://") ? input : `https://${input}`);
    } catch {
      return NextResponse.json({ error: "Enter a valid website URL." }, { status: 400 });
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return NextResponse.json({ error: "Use an HTTP or HTTPS website URL." }, { status: 400 });
    }

    const project = await generateProjectFromUrl(url.toString());
    const screenshotImageUrl = project.sceneTrack.scenes.find((scene) => scene.type === "website-scroll")?.websiteImageUrl ?? "";
    const logoImageUrl = project.sceneTrack.scenes.find((scene) => scene.logoImageUrl)?.logoImageUrl ?? "";
    return NextResponse.json({ url: url.toString(), ...project, logoImageUrl, screenshotImageUrl });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not analyze this website.";
    console.error("[batch-render] Website analysis failed", error);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
