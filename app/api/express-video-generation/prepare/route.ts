import { NextResponse } from "next/server";

import { generateProjectFromUrl } from "@/lib/siteGenerator";
import { remoteImageToDataUrl } from "@/lib/remoteImageDataUrl";
import { requirePremiumApiAccess } from "@/lib/serverPremiumAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function getProjectLogo(project: Awaited<ReturnType<typeof generateProjectFromUrl>>) {
  return project.sceneTrack.scenes.find((scene) => scene.logoImageUrl)?.logoImageUrl ?? "";
}

export async function POST(request: Request) {
  const access = await requirePremiumApiAccess(request);
  if (!access.allowed) return NextResponse.json({ error: access.error }, { status: access.status });

  try {
    const body = (await request.json()) as { url?: string };
    const sourceUrl = (body.url ?? "").trim();

    if (!sourceUrl) {
      return NextResponse.json({ error: "Add a website URL first." }, { status: 400 });
    }

    const project = await generateProjectFromUrl(sourceUrl);
    const logoImageUrl = getProjectLogo(project);
    let exportLogoImageUrl = logoImageUrl;
    if (logoImageUrl) {
      try {
        exportLogoImageUrl = await remoteImageToDataUrl(logoImageUrl, sourceUrl);
      } catch (error) {
        console.warn("[express-video-generation] Could not embed project logo for browser rendering.", {
          projectName: project.projectName,
          logoImageUrl,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    const sceneTrack = {
      ...project.sceneTrack,
      scenes: project.sceneTrack.scenes.map((scene) =>
        scene.logoImageUrl === logoImageUrl && exportLogoImageUrl !== logoImageUrl
          ? { ...scene, logoImageUrl: exportLogoImageUrl }
          : scene,
      ),
    };

    return NextResponse.json({
      sourceUrl,
      projectName: project.projectName,
      slogan: project.slogan,
      logoImageUrl: exportLogoImageUrl,
      sceneTrack,
      exportSettings: project.exportSettings,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not prepare that website.";
    const upstreamStatus = message.match(/(?:Could not load website:|OpenAI request failed:)\s*(\d{3})/)?.[1];
    const status = upstreamStatus ? (Number(upstreamStatus) === 429 ? 429 : 502) : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
