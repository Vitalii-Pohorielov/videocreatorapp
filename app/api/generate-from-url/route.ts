import { NextResponse } from "next/server";

import { generateProjectFromUrl } from "@/lib/siteGenerator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request) {
  let inputUrl: string;
  try {
    const body = (await request.json()) as { url?: string };
    inputUrl = body.url?.trim() ?? "";
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request body must contain a website URL.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  if (!inputUrl) return NextResponse.json({ error: "Add a website URL first." }, { status: 400 });

  let normalizedUrl: string;
  try {
    const parsedUrl = new URL(/^https?:\/\//i.test(inputUrl) ? inputUrl : `https://${inputUrl}`);
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      return NextResponse.json({ error: "Use an HTTP or HTTPS website URL." }, { status: 400 });
    }
    normalizedUrl = parsedUrl.toString();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Enter a valid website URL.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    const result = await generateProjectFromUrl(normalizedUrl);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not generate scenes from that URL.";
    console.error("[generate-from-url] Project generation failed.", { url: normalizedUrl, error: message });
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
