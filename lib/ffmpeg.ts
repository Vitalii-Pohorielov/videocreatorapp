import { toCanvas } from "html-to-image";

import { SceneStage } from "@/components/SceneStage";
import { getTransitionFrameMotion, isAnnouncementScene } from "@/lib/sceneTransitions";
import { exportResolutionDimensions } from "@/store/useStore";
import type { ExportSettings, Scene } from "@/store/useStore";

type FFmpegModule = typeof import("@ffmpeg/ffmpeg");
type FFmpegUtilModule = typeof import("@ffmpeg/util");
type ReactClientModule = typeof import("react-dom/client");
type ReactDomModule = typeof import("react-dom");
type ReactModule = typeof import("react");

let ffmpeg: InstanceType<FFmpegModule["FFmpeg"]> | null = null;
let ffmpegUtils: FFmpegUtilModule | null = null;
let ffmpegLoadPromise: Promise<void> | null = null;
let isLoaded = false;
let progressHandlerAttached = false;
let latestProgressCallback: ((value: number) => void) | undefined;
let lastFrameCount = 0;
let lastOutputFileName: string | null = null;
let lastFrameExtension: "png" | "jpg" = "png";
export type VideoExportStage = "preparing" | "rendering" | "encoding" | "finalizing" | "complete" | "cancelled";

export class VideoExportCancelledError extends Error {
  constructor() {
    super("Video export cancelled.");
    this.name = "VideoExportCancelledError";
  }
}

function throwIfVideoExportCancelled(signal?: AbortSignal) {
  if (signal?.aborted) throw new VideoExportCancelledError();
}

export function cancelVideoExport() {
  if (ffmpeg) ffmpeg.terminate();
  ffmpeg = null;
  isLoaded = false;
  progressHandlerAttached = false;
  ffmpegLoadPromise = null;
  latestProgressCallback = undefined;
  // The active export owns the React root and releases it in its finally block.
  // Unmounting it here can race with a frame currently calling root.render(),
  // which React reports as error #409 (update of an unmounted root).
}
let reactRendererPromise:
  | Promise<{
      createRoot: ReactClientModule["createRoot"];
      flushSync: ReactDomModule["flushSync"];
      React: ReactModule;
    }>
  | null = null;
let renderHost: HTMLDivElement | null = null;
let renderRoot: ReturnType<ReactClientModule["createRoot"]> | null = null;
let renderHostSize: { width: number; height: number } | null = null;
let exportQueue: Promise<void> = Promise.resolve();
let announcementHeroBackgroundVideo: HTMLVideoElement | null = null;
let announcementHeroBackgroundVideoReadyPromise: Promise<HTMLVideoElement> | null = null;
const exportFontEmbedCssCache = new Map<string, Promise<string>>();

const coreBaseUrl = "/ffmpeg";
const exportMediaReadyTimeoutMs = 3500;
const maxCachedExportCanvases = 4;
const exportImagePlaceholder = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=";
const announcementHeroBackgroundVideoSrc = "/scene-assets/announcement-backgrounds/announcement-hero-bg.mp4";

function getVideoSize(settings: ExportSettings) {
  return exportResolutionDimensions[settings.resolution];
}

function getExportProfileConfig(settings: ExportSettings) {
  switch (settings.profile) {
    case "draft":
      return {
        fps: 15,
        frameExtension: "jpg" as const,
        frameMimeType: "image/jpeg",
        frameQuality: 0.7,
        ffmpegPreset: "ultrafast",
        crf: 28,
      };
    case "high":
      return {
        fps: 24,
        frameExtension: "jpg" as const,
        frameMimeType: "image/jpeg",
        frameQuality: 0.92,
        ffmpegPreset: "medium",
        crf: 21,
      };
    default:
      return {
        fps: 20,
        frameExtension: "jpg" as const,
        frameMimeType: "image/jpeg",
        frameQuality: 0.82,
        ffmpegPreset: "veryfast",
        crf: 24,
      };
  }
}

function createCanvas(videoWidth: number, videoHeight: number) {
  const canvas = document.createElement("canvas");
  canvas.width = videoWidth;
  canvas.height = videoHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas rendering is not available in this browser.");
  return { canvas, ctx };
}

function nextFrame() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

function clampProgress(value: number) {
  return Math.min(1, Math.max(0, value));
}

function getTotalFrameCount(scenes: Scene[], fps: number, transitionFrameCount: number) {
  return scenes.reduce((total, scene, sceneIndex) => {
    const stillFrameCount = Math.max(1, Math.round(scene.durationSeconds * fps));
    return total + stillFrameCount;
  }, 0);
}

async function getReactRenderer() {
  if (!reactRendererPromise) {
    reactRendererPromise = Promise.all([import("react-dom/client"), import("react-dom"), import("react")]).then(([reactClient, reactDom, React]) => ({
      createRoot: reactClient.createRoot,
      flushSync: reactDom.flushSync,
      React,
    }));
  }

  return reactRendererPromise;
}

function cleanupRenderSurface() {
  renderRoot?.unmount();
  renderRoot = null;
  renderHost?.remove();
  renderHost = null;
  renderHostSize = null;
}

async function ensureAnnouncementHeroBackgroundVideo() {
  if (announcementHeroBackgroundVideo && announcementHeroBackgroundVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    return announcementHeroBackgroundVideo;
  }

  if (!announcementHeroBackgroundVideoReadyPromise) {
    announcementHeroBackgroundVideoReadyPromise = new Promise<HTMLVideoElement>((resolve, reject) => {
      const video = document.createElement("video");
      video.src = announcementHeroBackgroundVideoSrc;
      video.muted = true;
      video.playsInline = true;
      video.loop = true;
      video.preload = "auto";
      video.crossOrigin = "anonymous";
      video.style.position = "fixed";
      video.style.left = "-20000px";
      video.style.top = "0";
      video.style.width = "1px";
      video.style.height = "1px";
      video.style.pointerEvents = "none";
      video.style.opacity = "0";

      const cleanup = () => {
        video.removeEventListener("loadeddata", handleReady);
        video.removeEventListener("error", handleError);
      };

      const handleReady = () => {
        cleanup();
        announcementHeroBackgroundVideo = video;
        resolve(video);
      };

      const handleError = () => {
        cleanup();
        reject(new Error("Could not load announcement hero background video for export."));
      };

      video.addEventListener("loadeddata", handleReady, { once: true });
      video.addEventListener("error", handleError, { once: true });
      document.body.appendChild(video);
    });
  }

  return announcementHeroBackgroundVideoReadyPromise;
}

async function seekBackgroundVideo(video: HTMLVideoElement, timeSeconds: number) {
  if (!Number.isFinite(video.duration) || video.duration <= 0) return;
  const safeTime = Math.min(Math.max(0, timeSeconds), Math.max(0, video.duration - 0.001));
  if (Math.abs(video.currentTime - safeTime) < 0.01 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return;

  await new Promise<void>((resolve) => {
    const settle = () => {
      video.removeEventListener("seeked", settle);
      video.removeEventListener("error", settle);
      resolve();
    };

    video.addEventListener("seeked", settle, { once: true });
    video.addEventListener("error", settle, { once: true });

    try {
      video.currentTime = safeTime;
    } catch {
      settle();
    }
  });
}

async function drawAnnouncementHeroBackgroundFrame(ctx: CanvasRenderingContext2D, width: number, height: number, progress: number) {
  const video = await ensureAnnouncementHeroBackgroundVideo();
  if (!Number.isFinite(video.duration) || video.duration <= 0) return;

  const targetTime = Math.min(Math.max(0, progress), 1) * Math.max(0, video.duration - 0.001);
  await seekBackgroundVideo(video, targetTime);
  ctx.drawImage(video, 0, 0, width, height);
}

function syncExportHostStyles(host: HTMLDivElement) {
  const rootStyles = getComputedStyle(document.documentElement);
  const bodyStyles = getComputedStyle(document.body);

  for (const styles of [rootStyles, bodyStyles]) {
    for (let index = 0; index < styles.length; index += 1) {
      const propertyName = styles.item(index);
      if (!propertyName || !propertyName.startsWith("--")) continue;
      host.style.setProperty(propertyName, styles.getPropertyValue(propertyName));
    }
  }

  host.style.fontFamily = bodyStyles.fontFamily;
  host.style.color = bodyStyles.color;
  host.style.backgroundColor = "transparent";
}

function normalizeFontFamilyName(value: string) {
  return value.trim().replace(/["']/g, "").toLowerCase();
}

function getUsedFontFamilies(node: HTMLElement) {
  const families = new Set<string>();
  const elements = [node, ...Array.from(node.querySelectorAll<HTMLElement>("*"))];

  for (const element of elements) {
    for (const family of getComputedStyle(element).fontFamily.split(",")) {
      const normalized = normalizeFontFamilyName(family);
      if (normalized && !["serif", "sans-serif", "monospace", "system-ui", "cursive", "fantasy", "ui-sans-serif"].includes(normalized)) {
        families.add(normalized);
      }
    }
  }

  return families;
}

function collectFontFaceRules(rules: CSSRuleList, result: Array<{ rule: CSSFontFaceRule; baseUrl: string }>, baseUrl: string) {
  for (const rule of Array.from(rules)) {
    if (rule.type === CSSRule.FONT_FACE_RULE) {
      result.push({ rule: rule as CSSFontFaceRule, baseUrl });
      continue;
    }

    const importedSheet = (rule as CSSImportRule).styleSheet;
    if (importedSheet) {
      try {
        collectFontFaceRules(importedSheet.cssRules, result, importedSheet.href ?? baseUrl);
      } catch {
        // Ignore cross-origin imports; the app's bundled local fonts are read below.
      }
    }

    if ("cssRules" in rule) {
      try {
        collectFontFaceRules((rule as CSSGroupingRule).cssRules, result, baseUrl);
      } catch {
        // Some browser or extension stylesheets do not expose their rules.
      }
    }
  }
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

async function inlineFontFaceUrls(cssText: string, baseUrl: string) {
  const matches = Array.from(cssText.matchAll(/url\(([^)]+)\)/gi));
  let inlinedCss = cssText;

  for (const match of matches) {
    const wholeMatch = match[0];
    const rawUrl = match[1]?.trim().replace(/^['"]|['"]$/g, "");
    if (!rawUrl || rawUrl.startsWith("data:")) continue;

    try {
      const fontUrl = new URL(rawUrl, baseUrl);
      if (fontUrl.origin !== window.location.origin) continue;
      const response = await fetch(fontUrl);
      if (!response.ok) continue;

      const mimeType = response.headers.get("content-type")?.split(";")[0].trim() || "font/woff2";
      const bytes = new Uint8Array(await response.arrayBuffer());
      inlinedCss = inlinedCss.replace(wholeMatch, `url("data:${mimeType};base64,${bytesToBase64(bytes)}")`);
    } catch {
      // Keep the browser's original font source if it cannot be embedded.
    }
  }

  return inlinedCss;
}

async function getExportFontEmbedCss(node: HTMLElement) {
  const usedFamilies = getUsedFontFamilies(node);
  const cacheKey = [...usedFamilies].sort().join("|");
  const cached = exportFontEmbedCssCache.get(cacheKey);
  if (cached) return cached;

  const cssPromise = (async () => {
    const fontFaceRules: Array<{ rule: CSSFontFaceRule; baseUrl: string }> = [];
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        collectFontFaceRules(sheet.cssRules, fontFaceRules, sheet.href ?? document.baseURI);
      } catch {
        // Cross-origin stylesheets are not readable; skip them without failing export.
      }
    }

    const matchingRules = fontFaceRules.filter(({ rule }) => usedFamilies.has(normalizeFontFamilyName(rule.style.fontFamily)));
    const embeddedRules = await Promise.all(matchingRules.map(({ rule, baseUrl }) => inlineFontFaceUrls(rule.cssText, baseUrl)));
    return embeddedRules.join("\n");
  })();

  exportFontEmbedCssCache.set(cacheKey, cssPromise);
  try {
    return await cssPromise;
  } catch (error) {
    exportFontEmbedCssCache.delete(cacheKey);
    throw error;
  }
}

async function waitForImageReady(image: HTMLImageElement) {
  if (image.complete && image.naturalWidth > 0) {
    try {
      if (typeof image.decode === "function") {
        await image.decode();
      }
    } catch {
      // Some browsers reject decode() for cached images; the element is still usable.
    }
    return;
  }

  await new Promise<void>((resolve) => {
    const settle = () => resolve();
    image.addEventListener("load", settle, { once: true });
    image.addEventListener("error", settle, { once: true });
  });

  try {
    if (typeof image.decode === "function") {
      await image.decode();
    }
  } catch {
    // Ignore decode errors and continue with the rendered element.
  }
}

async function waitForExportAssets(node: HTMLElement) {
  await document.fonts.ready;

  const images = Array.from(node.querySelectorAll("img")) as HTMLImageElement[];
  await Promise.all(images.map((image) => waitForImageReady(image)));

  const startedAt = performance.now();
  while (performance.now() - startedAt < exportMediaReadyTimeoutMs) {
    if (!node.querySelector('[data-lottie-ready="false"]')) {
      break;
    }
    await nextFrame();
  }

  await nextFrame();
  await nextFrame();
}

async function rasterizeSvgDataUrl(imageUrl: string) {
  if (!/^data:image\/svg\+xml(?:[;,])/i.test(imageUrl)) return imageUrl;

  try {
    const image = new Image();
    image.src = imageUrl;
    await image.decode();

    const originalWidth = image.naturalWidth || 512;
    const originalHeight = image.naturalHeight || 512;
    const scale = Math.min(1, 2048 / Math.max(originalWidth, originalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(originalWidth * scale));
    canvas.height = Math.max(1, Math.round(originalHeight * scale));

    const context = canvas.getContext("2d");
    if (!context) return imageUrl;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } catch {
    // Leave non-decodable SVGs unchanged; the normal image export fallback applies.
    return imageUrl;
  }
}

async function prepareSceneImagesForCanvasExport(scenes: Scene[]) {
  return Promise.all(
    scenes.map(async (scene) => {
      const [logoImageUrl, projectImageUrls] = await Promise.all([
        rasterizeSvgDataUrl(scene.logoImageUrl),
        Promise.all((scene.projectImageUrls ?? []).map(rasterizeSvgDataUrl)),
      ]);

      return {
        ...scene,
        logoImageUrl,
        projectImageUrls,
      };
    }),
  );
}

function getExportAssetKey(scene: Scene, renderLayer: "full" | "background" | "content") {
  return [
    scene.id,
    renderLayer,
    scene.websiteImageUrl,
    scene.logoImageUrl,
    scene.authorImageUrl,
    scene.bulletImageUrls.join("|"),
  ].join("::");
}

function shouldReuseAssetReadiness(scene: Scene) {
  return scene.type !== "website-scroll" && scene.type !== "website-scroll-front";
}

async function ensureRenderSurface(videoWidth: number, videoHeight: number) {
  const { createRoot } = await getReactRenderer();

  const needsNewSurface =
    !renderHost ||
    !renderRoot ||
    !renderHostSize ||
    renderHostSize.width !== videoWidth ||
    renderHostSize.height !== videoHeight;

  if (needsNewSurface) {
    cleanupRenderSurface();
    renderHost = document.createElement("div");
    renderHost.style.position = "fixed";
    renderHost.style.left = "-20000px";
    renderHost.style.top = "0";
    renderHost.style.width = `${videoWidth}px`;
    renderHost.style.height = `${videoHeight}px`;
    renderHost.style.pointerEvents = "none";
    renderHost.style.zIndex = "-1";
    document.body.appendChild(renderHost);
    syncExportHostStyles(renderHost);
    renderRoot = createRoot(renderHost);
    renderHostSize = { width: videoWidth, height: videoHeight };
  }

  if (!renderHost || !renderRoot) {
    throw new Error("Could not initialize export render surface.");
  }

  return { host: renderHost, root: renderRoot };
}

async function renderSceneDomToCanvas(scene: Scene, settings: ExportSettings, progress: number, assetReadinessCache?: Map<string, Promise<void>>) {
  return renderSceneLayerToCanvas(scene, settings, progress, "full", assetReadinessCache);
}

async function renderSceneLayerToCanvas(scene: Scene, settings: ExportSettings, progress: number, renderLayer: "full" | "background" | "content", assetReadinessCache?: Map<string, Promise<void>>) {
  const { width: videoWidth, height: videoHeight } = getVideoSize(settings);
  const { host, root } = await ensureRenderSurface(videoWidth, videoHeight);
  const { flushSync, React } = await getReactRenderer();

  flushSync(() => {
    root.render(
      React.createElement(
        "div",
        {
          style: {
            width: `${videoWidth}px`,
            height: `${videoHeight}px`,
          },
        },
        React.createElement(SceneStage, {
          scene,
          backgroundColor: settings.backgroundColor,
          accentColor: settings.accentColor,
          textColor: settings.textColor,
          fontChoice: settings.fontChoice,
          preset: settings.preset,
          performanceMode: "export",
          renderLayer,
          progress,
        }),
      ),
    );
  });

  await document.fonts.ready;
  const node = host.firstElementChild as HTMLElement | null;
  if (!node) throw new Error("Could not render scene preview for export.");

  const assetKey = getExportAssetKey(scene, renderLayer);
  if (assetReadinessCache && shouldReuseAssetReadiness(scene)) {
    let readinessPromise = assetReadinessCache.get(assetKey);
    if (!readinessPromise) {
      readinessPromise = waitForExportAssets(node);
      assetReadinessCache.set(assetKey, readinessPromise);
    }
    await readinessPromise;
  } else {
    await waitForExportAssets(node);
  }

  try {
    const fontEmbedCSS = await getExportFontEmbedCss(node);
    return await toCanvas(node, {
      pixelRatio: 1,
      canvasWidth: videoWidth,
      canvasHeight: videoHeight,
      width: videoWidth,
      height: videoHeight,
      skipAutoScale: true,
      // Pass only accessible app font rules. This keeps brand typography in the
      // captured SVG without letting html-to-image scan cross-origin sheets.
      fontEmbedCSS,
      // A remote image may be unavailable or block CORS. Replacing it with a
      // transparent pixel lets the rest of the scene render instead of making
      // the generated SVG fail to load with a generic Event rejection.
      imagePlaceholder: exportImagePlaceholder,
    });
  } finally {
    flushSync(() => {
      root.render(React.createElement("div"));
    });
  }
}

function normalizeSceneProgress(scene: Scene, progress: number) {
  const clamped = clampProgress(progress);
  return Number(clamped.toFixed(3));
}

function getRenderCacheKey(scene: Scene, settings: ExportSettings, progress: number) {
  return [
    scene.id,
    scene.type,
    settings.resolution,
    settings.preset,
    settings.backgroundColor,
    settings.textColor,
    settings.fontChoice,
    progress.toFixed(4),
    scene.title,
    scene.subtitle,
    scene.description,
    scene.eyebrow,
    scene.websiteImageUrl,
    scene.logoImageUrl,
    scene.authorImageUrl,
    scene.mediaPosition,
    scene.bullets.join("|"),
    scene.bulletEmojis.join("|"),
    scene.bulletImageUrls.join("|"),
  ].join("::");
}

async function renderSceneCanvasCached(scene: Scene, settings: ExportSettings, progress: number, cache: Map<string, HTMLCanvasElement>, allowCache: boolean, assetReadinessCache?: Map<string, Promise<void>>) {
  if (!allowCache) return renderSceneDomToCanvas(scene, settings, progress, assetReadinessCache);
  const cacheKey = getRenderCacheKey(scene, settings, progress);
  const cached = cache.get(cacheKey);
  if (cached) {
    cache.delete(cacheKey);
    cache.set(cacheKey, cached);
    return cached;
  }
  const rendered = await renderSceneDomToCanvas(scene, settings, progress, assetReadinessCache);
  cacheExportCanvas(cache, cacheKey, rendered);
  return rendered;
}

function cacheExportCanvas(cache: Map<string, HTMLCanvasElement>, key: string, canvas: HTMLCanvasElement) {
  cache.delete(key);
  cache.set(key, canvas);
  while (cache.size > maxCachedExportCanvases) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

function getFrameProgress(frameIndex: number, frameCount: number) {
  if (frameCount <= 1) return 1;
  return Math.min(1, Math.max(0, frameIndex / (frameCount - 1)));
}

async function renderSceneCompositeCanvasCached(
  scene: Scene,
  settings: ExportSettings,
  progress: number,
  cache: Map<string, HTMLCanvasElement>,
  allowCache: boolean,
  assetReadinessCache?: Map<string, Promise<void>>,
) {
  const cacheKey = `${getRenderCacheKey(scene, settings, progress)}::composite`;
  const cached = allowCache ? cache.get(cacheKey) : null;
  if (cached) {
    cache.delete(cacheKey);
    cache.set(cacheKey, cached);
    return cached;
  }

  const { width: videoWidth, height: videoHeight } = getVideoSize(settings);
  const { canvas, ctx } = createCanvas(videoWidth, videoHeight);
  const backgroundCanvas = await renderSceneLayerToCanvas(scene, settings, progress, "background", assetReadinessCache);
  const contentCanvas = await renderSceneLayerToCanvas(scene, settings, progress, "content", assetReadinessCache);

  ctx.drawImage(backgroundCanvas, 0, 0, videoWidth, videoHeight);
  if (scene.type === "announcement-hero") {
    await drawAnnouncementHeroBackgroundFrame(ctx, videoWidth, videoHeight, progress);
  }
  ctx.drawImage(contentCanvas, 0, 0, videoWidth, videoHeight);

  if (allowCache) cacheExportCanvas(cache, cacheKey, canvas);
  return canvas;
}

async function renderTransitionFrame(currentScene: Scene, nextScene: Scene, settings: ExportSettings, progress: number, cache: Map<string, HTMLCanvasElement>, assetReadinessCache: Map<string, Promise<void>>) {
  const { width: videoWidth, height: videoHeight } = getVideoSize(settings);
  const { canvas, ctx } = createCanvas(videoWidth, videoHeight);
  const normalizedCurrentProgress = normalizeSceneProgress(currentScene, 1);
  const normalizedNextProgress = normalizeSceneProgress(nextScene, 0);
  // These renders must stay sequential because all export captures share one
  // offscreen React root. Parallel rendering causes layers to overwrite each
  // other and can produce empty/black transition frames.
  const currentCanvas = await renderSceneCompositeCanvasCached(currentScene, settings, normalizedCurrentProgress, cache, false, assetReadinessCache);
  const nextCanvas = await renderSceneCompositeCanvasCached(nextScene, settings, normalizedNextProgress, cache, false, assetReadinessCache);
  const motion = getTransitionFrameMotion(currentScene.transition, progress, videoWidth, videoHeight);

  if (currentCanvas && motion.currentOpacity > 0.001) {
    const currentWidth = videoWidth * motion.currentScale;
    const currentHeight = videoHeight * motion.currentScale;
    ctx.save();
    ctx.globalAlpha = motion.currentOpacity;
    ctx.drawImage(currentCanvas, motion.currentX - (currentWidth - videoWidth) / 2, motion.currentY - (currentHeight - videoHeight) / 2, currentWidth, currentHeight);
    ctx.restore();
  }

  if (nextCanvas && motion.nextOpacity > 0.001) {
    const nextWidth = videoWidth * motion.nextScale;
    const nextHeight = videoHeight * motion.nextScale;
    ctx.save();
    ctx.globalAlpha = motion.nextOpacity;
    ctx.drawImage(nextCanvas, motion.nextX - (nextWidth - videoWidth) / 2, motion.nextY - (nextHeight - videoHeight) / 2, nextWidth, nextHeight);
    ctx.restore();
  }

  return canvas;
}

async function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not convert canvas to an image blob."));
    }, mimeType, quality);
  });
}

async function writeCanvasFrame(frameIndex: number, canvas: HTMLCanvasElement, frameExtension: "png" | "jpg", frameMimeType: string, frameQuality?: number) {
  if (!ffmpegUtils || !ffmpeg) throw new Error("FFmpeg is not ready yet.");
  const blob = await canvasToBlob(canvas, frameMimeType, frameQuality);
  const fileData = await ffmpegUtils.fetchFile(blob);
  await ffmpeg.writeFile(`frame${String(frameIndex).padStart(4, "0")}.${frameExtension}`, fileData);
}

export async function ensureFFmpegLoaded() {
  if (isLoaded) return;
  if (!ffmpegLoadPromise) {
    ffmpegLoadPromise = (async () => {
      const [{ FFmpeg }, ffmpegUtilModule] = await Promise.all([import("@ffmpeg/ffmpeg"), import("@ffmpeg/util")]);
      ffmpeg = new FFmpeg();
      ffmpegUtils = ffmpegUtilModule;
      await ffmpeg.load({
        coreURL: await ffmpegUtilModule.toBlobURL(`${coreBaseUrl}/ffmpeg-core.js`, "text/javascript"),
        wasmURL: await ffmpegUtilModule.toBlobURL(`${coreBaseUrl}/ffmpeg-core.wasm`, "application/wasm"),
      });
      isLoaded = true;
      if (!progressHandlerAttached) {
        ffmpeg.on("progress", ({ progress }) => latestProgressCallback?.(progress));
        progressHandlerAttached = true;
      }
    })();
  }
  await ffmpegLoadPromise;
}

function toSafeVideoFileName(projectName?: string) {
  const baseName = (projectName ?? "")
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\.+$/g, "")
    .trim();

  return `${baseName || "video-project"}.mp4`;
}

async function exportSlidesToVideoExclusive(
  scenes: Scene[],
  settings: ExportSettings,
  onProgress?: (value: number) => void,
  projectName?: string,
  onStageChange?: (stage: VideoExportStage) => void,
  signal?: AbortSignal,
) {
  if (scenes.length === 0) throw new Error("Add at least one scene before exporting.");
  throwIfVideoExportCancelled(signal);
  onStageChange?.("preparing");
  onProgress?.(0.02);
  const exportScenes = await prepareSceneImagesForCanvasExport(scenes);
  throwIfVideoExportCancelled(signal);
  await ensureFFmpegLoaded();
  throwIfVideoExportCancelled(signal);
  if (!ffmpeg) throw new Error("FFmpeg is not ready yet.");

  const hasAnnouncementScenes = exportScenes.some((scene) => isAnnouncementScene(scene));
  const useAnimatedTransitions = hasAnnouncementScenes;
  const { fps, frameExtension, frameMimeType, frameQuality, ffmpegPreset, crf } = getExportProfileConfig(settings);
  const { width: videoWidth, height: videoHeight } = getVideoSize(settings);
  const transitionFrameCount = Math.max(1, Math.round(settings.transitionSeconds * fps));
  const totalFrameCount = Math.max(1, getTotalFrameCount(exportScenes, fps, transitionFrameCount));
  const frameRenderWeight = 0.88;
  const encodeWeight = 0.12;
  const renderCache = new Map<string, HTMLCanvasElement>();
  const exportAssetReadinessCache = new Map<string, Promise<void>>();

  latestProgressCallback = (progress) => {
    onProgress?.(clampProgress(frameRenderWeight + progress * encodeWeight));
  };
  onStageChange?.("rendering");
  onProgress?.(0.06);

  try {
    for (let index = 1; index <= lastFrameCount; index += 1) {
      throwIfVideoExportCancelled(signal);
      await ffmpeg.deleteFile(`frame${String(index).padStart(4, "0")}.${lastFrameExtension}`).catch(() => undefined);
      if (lastFrameExtension !== frameExtension) {
        await ffmpeg.deleteFile(`frame${String(index).padStart(4, "0")}.${frameExtension}`).catch(() => undefined);
      }
    }
    if (lastOutputFileName) {
      await ffmpeg.deleteFile(lastOutputFileName).catch(() => undefined);
      lastOutputFileName = null;
    }

    let frameIndex = 1;
    let renderedFrameCount = 0;

    const reportFrameProgress = () => {
      onProgress?.(clampProgress((renderedFrameCount / totalFrameCount) * frameRenderWeight));
    };

    for (let sceneIndex = 0; sceneIndex < exportScenes.length; sceneIndex += 1) {
      throwIfVideoExportCancelled(signal);
      const scene = exportScenes[sceneIndex];
      const nextScene = exportScenes[sceneIndex + 1];
      const totalSceneFrameCount = Math.max(1, Math.round(scene.durationSeconds * fps));
      const stillFrameCount = totalSceneFrameCount;

      for (let repeat = 0; repeat < stillFrameCount; repeat += 1) {
        throwIfVideoExportCancelled(signal);
        const sceneProgress = getFrameProgress(repeat, totalSceneFrameCount);
        const normalizedSceneProgress = normalizeSceneProgress(scene, sceneProgress);
        const sceneCanvas = hasAnnouncementScenes
          ? await renderSceneCompositeCanvasCached(scene, settings, normalizedSceneProgress, renderCache, true, exportAssetReadinessCache)
          : await renderSceneCanvasCached(scene, settings, normalizedSceneProgress, renderCache, true, exportAssetReadinessCache);
        await writeCanvasFrame(frameIndex, sceneCanvas, frameExtension, frameMimeType, frameQuality);
        renderedFrameCount += 1;
        reportFrameProgress();
        frameIndex += 1;
      }

      if (useAnimatedTransitions && hasAnnouncementScenes && nextScene) {
        for (let transitionStep = 0; transitionStep < transitionFrameCount; transitionStep += 1) {
          throwIfVideoExportCancelled(signal);
          const progress = (transitionStep + 1) / transitionFrameCount;
          const transitionCanvas = await renderTransitionFrame(scene, nextScene, settings, progress, renderCache, exportAssetReadinessCache);
          await writeCanvasFrame(frameIndex, transitionCanvas, frameExtension, frameMimeType, frameQuality);
          renderedFrameCount += 1;
          reportFrameProgress();
          frameIndex += 1;
        }
      }
    }

    throwIfVideoExportCancelled(signal);
    onProgress?.(frameRenderWeight);
    onStageChange?.("encoding");
    const outputFileName = `output-${Date.now()}.mp4`;
    await ffmpeg.exec(["-framerate", String(fps), "-i", `frame%04d.${frameExtension}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", ffmpegPreset, "-crf", String(crf), "-movflags", "+faststart", outputFileName]);
    throwIfVideoExportCancelled(signal);
    onStageChange?.("finalizing");
    const videoData = (await ffmpeg.readFile(outputFileName, "binary")) as Uint8Array;
    const videoBuffer = videoData.buffer.slice(videoData.byteOffset, videoData.byteOffset + videoData.byteLength) as ArrayBuffer;
    const videoBlob = new Blob([videoBuffer], { type: "video/mp4" });
    const downloadUrl = URL.createObjectURL(videoBlob);

    lastFrameCount = frameIndex - 1;
    lastOutputFileName = outputFileName;
    lastFrameExtension = frameExtension;
    latestProgressCallback = undefined;
    onProgress?.(1);
    onStageChange?.("complete");

    return {
      blob: videoBlob,
      url: downloadUrl,
      fileName: toSafeVideoFileName(projectName),
      meta: { width: videoWidth, height: videoHeight, fps, transitionSeconds: settings.transitionSeconds },
    };
  } finally {
    latestProgressCallback = undefined;
    cleanupRenderSurface();
  }
}

/** Serialize browser exports because they share one FFmpeg instance and React root. */
export async function exportSlidesToVideo(
  scenes: Scene[],
  settings: ExportSettings,
  onProgress?: (value: number) => void,
  projectName?: string,
  onStageChange?: (stage: VideoExportStage) => void,
  signal?: AbortSignal,
) {
  let release!: () => void;
  const previousExport = exportQueue;
  exportQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previousExport;

  try {
    throwIfVideoExportCancelled(signal);
    return await exportSlidesToVideoExclusive(scenes, settings, onProgress, projectName, onStageChange, signal);
  } finally {
    release();
  }
}
