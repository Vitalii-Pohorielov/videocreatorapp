import type { Scene } from "@/store/useStore";
import { getPremiumAuthorizationHeader } from "@/lib/premiumAccess";

function getRemoteImageUrl(imageUrl: string, refererUrl: string) {
  const value = imageUrl.trim();
  if (!value || value.startsWith("data:") || value.startsWith("blob:")) return null;

  try {
    const url = new URL(value, refererUrl || window.location.origin);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

async function readPrepareImageError(response: Response) {
  try {
    const result = (await response.json()) as { error?: string };
    if (result.error) return result.error;
  } catch {
    // Use the fallback below when the response isn't JSON.
  }
  return "Could not prepare an external logo for video export.";
}

export async function prepareRemoteLogoImagesForExport(scenes: Scene[], refererUrl: string, signal?: AbortSignal) {
  const sceneUrls = scenes.map((scene) => getRemoteImageUrl(scene.logoImageUrl, refererUrl));
  const uniqueUrls = Array.from(new Set(sceneUrls.filter((url): url is string => Boolean(url))));
  if (uniqueUrls.length === 0) return scenes;

  const authorization = await getPremiumAuthorizationHeader();
  const prepared = await Promise.all(
    uniqueUrls.map(async (url) => {
      const response = await fetch("/api/video-export/prepare-image", {
        method: "POST",
        headers: { "content-type": "application/json", ...authorization },
        body: JSON.stringify({ url, referer: refererUrl }),
        signal,
      });
      if (!response.ok) throw new Error(await readPrepareImageError(response));

      const result = (await response.json()) as { dataUrl?: string; error?: string };
      if (!result.dataUrl?.startsWith("data:image/")) {
        throw new Error(result.error || `Could not prepare logo image: ${url}`);
      }
      return [url, result.dataUrl] as const;
    }),
  );
  const preparedByUrl = new Map(prepared);

  return scenes.map((scene, index) => {
    const url = sceneUrls[index];
    const dataUrl = url ? preparedByUrl.get(url) : undefined;
    return dataUrl ? { ...scene, logoImageUrl: dataUrl } : scene;
  });
}
