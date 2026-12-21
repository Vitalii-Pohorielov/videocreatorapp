"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { fileToStoredUrl } from "@/lib/imageUpload";
import { cancelVideoExport, exportSlidesToVideo, VideoExportCancelledError } from "@/lib/ffmpeg";
import { getPremiumAuthorizationHeader } from "@/lib/premiumAccess";
import {
  clearExpressRenderCheckpoints,
  loadExpressRenderCheckpoint,
  loadExpressRenderVideos,
  saveExpressRenderCheckpoint,
  saveExpressRenderVideo,
  type ExpressRenderCheckpoint,
} from "@/lib/expressRenderCheckpoint";
import type { ExportSettings, Scene, SceneTrack } from "@/lib/sceneDefinitions";
import { splitSloganIntoThreeLines } from "@/lib/sloganLines";

// Keep in sync with MAX_EXPRESS_BATCH_URLS in lib/expressVideoBatch.ts.
// Defined locally because that module imports server-only dependencies
// (fs, @remotion/renderer) that cannot be bundled into a client component.
const MAX_EXPRESS_BATCH_URLS = 10;
const EXPRESS_DRAFT_STORAGE_KEY = "express-video-generation:draft:v1";

type BatchStatus = "idle" | "queued" | "scraping" | "rendering" | "zipping" | "done" | "error" | "cancelled";
type ProjectStatus = "queued" | "scraping" | "ready" | "error";

type BatchProgress = {
  phase: BatchStatus;
  current: number;
  total: number;
  completed: number;
  currentUrl: string | null;
  currentFileName: string | null;
  message: string;
};

type PreparedProject = {
  sourceUrl: string;
  projectName: string;
  slogan: string;
  logoImageUrl: string;
  sceneTrack: SceneTrack;
  exportSettings: ExportSettings;
};

type ProjectDraft = {
  url: string;
  status: ProjectStatus;
  error: string | null;
  project: PreparedProject | null;
};

type ZipEntry = {
  name: string;
  data: Blob;
};

const crcTable = new Uint32Array(256);
for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  crcTable[index] = value >>> 0;
}

async function getBlobCrc32(blob: Blob) {
  let crc = 0xffffffff;
  const reader = blob.stream().getReader();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const byte of value) {
        crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate = ((year - 1980) << 9) | (date.getMonth() + 1) << 5 | date.getDate();

  return { dosDate, dosTime };
}

function writeUInt16LE(buffer: Uint8Array, offset: number, value: number) {
  new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength).setUint16(offset, value, true);
}

function writeUInt32LE(buffer: Uint8Array, offset: number, value: number) {
  new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength).setUint32(offset, value, true);
}

function concatUint8Arrays(parts: Uint8Array[]) {
  const totalLength = parts.reduce((sum, part) => sum + part.length, 0);
  const combined = new Uint8Array(totalLength);
  let offset = 0;

  for (const part of parts) {
    combined.set(part, offset);
    offset += part.length;
  }

  return combined;
}

async function createZipBlob(entries: ZipEntry[]) {
  const encoder = new TextEncoder();
  const localParts: BlobPart[] = [];
  const centralParts: Uint8Array[] = [];
  const { dosDate, dosTime } = getDosDateTime();
  let offset = 0;

  for (const entry of entries) {
    const nameBuffer = encoder.encode(entry.name);
    const crc32 = await getBlobCrc32(entry.data);
    const dataSize = entry.data.size;

    const localHeader = new Uint8Array(30);
    writeUInt32LE(localHeader, 0, 0x04034b50);
    writeUInt16LE(localHeader, 4, 20);
    writeUInt16LE(localHeader, 6, 0x0800);
    writeUInt16LE(localHeader, 8, 0);
    writeUInt16LE(localHeader, 10, dosTime);
    writeUInt16LE(localHeader, 12, dosDate);
    writeUInt32LE(localHeader, 14, crc32);
    writeUInt32LE(localHeader, 18, dataSize);
    writeUInt32LE(localHeader, 22, dataSize);
    writeUInt16LE(localHeader, 26, nameBuffer.length);
    writeUInt16LE(localHeader, 28, 0);
    localParts.push(localHeader, nameBuffer, entry.data);

    const centralHeader = new Uint8Array(46);
    writeUInt32LE(centralHeader, 0, 0x02014b50);
    writeUInt16LE(centralHeader, 4, 20);
    writeUInt16LE(centralHeader, 6, 20);
    writeUInt16LE(centralHeader, 8, 0x0800);
    writeUInt16LE(centralHeader, 10, 0);
    writeUInt16LE(centralHeader, 12, dosTime);
    writeUInt16LE(centralHeader, 14, dosDate);
    writeUInt32LE(centralHeader, 16, crc32);
    writeUInt32LE(centralHeader, 20, dataSize);
    writeUInt32LE(centralHeader, 24, dataSize);
    writeUInt16LE(centralHeader, 28, nameBuffer.length);
    writeUInt16LE(centralHeader, 30, 0);
    writeUInt16LE(centralHeader, 32, 0);
    writeUInt16LE(centralHeader, 34, 0);
    writeUInt16LE(centralHeader, 36, 0);
    writeUInt32LE(centralHeader, 38, 0);
    writeUInt32LE(centralHeader, 42, offset);
    centralParts.push(centralHeader, nameBuffer);

    offset += localHeader.length + nameBuffer.length + dataSize;
  }

  const centralDirectory = concatUint8Arrays(centralParts);
  const endRecord = new Uint8Array(22);
  writeUInt32LE(endRecord, 0, 0x06054b50);
  writeUInt16LE(endRecord, 4, 0);
  writeUInt16LE(endRecord, 6, 0);
  writeUInt16LE(endRecord, 8, entries.length);
  writeUInt16LE(endRecord, 10, entries.length);
  writeUInt32LE(endRecord, 12, centralDirectory.length);
  writeUInt32LE(endRecord, 16, offset);
  writeUInt16LE(endRecord, 20, 0);

  // Keep MP4 buffers as Blob parts instead of copying the complete archive
  // into one more contiguous allocation, which can exhaust browser memory for
  // large batches.
  return new Blob([...localParts, centralDirectory, endRecord], { type: "application/zip" });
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

function getUniqueFileName(fileName: string, usedNames: Set<string>) {
  const extensionIndex = fileName.lastIndexOf(".");
  const name = extensionIndex > 0 ? fileName.slice(0, extensionIndex) : fileName;
  const extension = extensionIndex > 0 ? fileName.slice(extensionIndex) : "";
  let candidate = fileName;
  let index = 2;

  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${name}-${index}${extension}`;
    index += 1;
  }

  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function applyPreparedProjectEdits(project: PreparedProject) {
  const projectName = project.projectName.trim() || "Video project";
  const logoImageUrl = project.logoImageUrl.trim();
  const slogan = project.slogan.trim();
  const [sloganLine1, sloganLine2, sloganLine3] = splitSloganIntoThreeLines(slogan);

  return {
    projectName,
    exportSettings: project.exportSettings,
    scenes: project.sceneTrack.scenes.map((scene, index): Scene => {
      // Make the very first scene 1.5s longer so the intro has more room to
      // breathe, matching the express render output.
      const durationSeconds = index === 0 ? scene.durationSeconds + 1.5 : scene.durationSeconds;

      if (scene.type === "brand-reveal" || scene.type === "brand-reveal-alt" || scene.type === "brand-reveal-circle") {
        return {
          ...scene,
          durationSeconds,
          title: projectName,
          logoImageUrl,
        };
      }

      // Apply the user-edited slogan to the description scene so the preview
      // shows the logical slogan split across three oversized lines.
      if (slogan && scene.type === "description") {
        return {
          ...scene,
          durationSeconds,
          title: sloganLine1 || slogan,
          subtitle: sloganLine2,
          description: sloganLine3,
        };
      }

      // Apply the user-edited slogan to the message scene so the preview
      // slogan is what actually renders in the video.
      if (slogan && (scene.type === "center-text" || scene.type === "slogan")) {
        return {
          ...scene,
          durationSeconds,
          title: slogan,
        };
      }

      return scene.logoImageUrl
        ? {
            ...scene,
            durationSeconds,
            logoImageUrl,
          }
        : {
            ...scene,
            durationSeconds,
          };
    }),
  };
}

async function readRenderError(response: Response) {
  try {
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const payload = (await response.json()) as { error?: string };
      if (payload.error) return payload.error;
    }

    const text = (await response.text()).trim();
    if (text) return text;
  } catch {
    // Keep the generic message below.
  }

  return "Could not generate the video batch.";
}

async function prepareBrowserRenderPayload(
  payload: { projectName: string; exportSettings: ExportSettings; scenes: Scene[] },
  refererUrl: string,
  signal?: AbortSignal,
) {
  const remoteLogoUrls = Array.from(
    new Set(
      payload.scenes
        .map((scene) => scene.logoImageUrl.trim())
        .filter((url) => url && !url.startsWith("data:"))
        .map((url) => new URL(url, refererUrl).toString()),
    ),
  );
  if (remoteLogoUrls.length === 0) return payload;

  const embeddedLogos = new Map<string, string>();
  for (const url of remoteLogoUrls) {
    const response = await fetch("/api/express-video-generation/prepare-image", {
      method: "POST",
      headers: { "content-type": "application/json", ...(await getPremiumAuthorizationHeader()) },
      body: JSON.stringify({ url, referer: refererUrl }),
      signal,
    });
    if (!response.ok) {
      const message = await readRenderError(response);
      // A remote logo is an optional asset. A host rate limit or hotlink block
      // should not prevent the rest of the video from rendering.
      console.warn(`[express-video-generation] Could not prepare logo image for ${payload.projectName}; rendering without it.`, message);
      embeddedLogos.set(url, "");
      continue;
    }

    const result = (await response.json()) as { dataUrl?: string; error?: string };
    if (!result.dataUrl?.startsWith("data:image/")) {
      throw new Error(result.error || `Could not prepare logo image: ${url}`);
    }
    embeddedLogos.set(url, result.dataUrl);
  }

  return {
    ...payload,
    scenes: payload.scenes.map((scene) => {
      const sourceUrl = scene.logoImageUrl.trim();
      if (!sourceUrl || sourceUrl.startsWith("data:")) return scene;
      const normalizedUrl = new URL(sourceUrl, refererUrl).toString();
      const dataUrl = embeddedLogos.get(normalizedUrl);
      return { ...scene, logoImageUrl: dataUrl ?? "" };
    }),
  };
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  if (error && typeof error === "object") {
    if (typeof Event !== "undefined" && error instanceof Event) {
      const target = error.target;
      if (typeof HTMLImageElement !== "undefined" && target instanceof HTMLImageElement) {
        const source = target.currentSrc || target.src;
        const readableSource = source && !source.startsWith("data:") ? `: ${source}` : "";
        return `Image load failed during scene capture${readableSource}.`;
      }
      return `Browser resource load failed during scene capture (${error.type || "unknown event"}).`;
    }

    const errorLike = error as { name?: unknown; message?: unknown; stack?: unknown; cause?: unknown };
    const name = typeof errorLike.name === "string" ? errorLike.name : "";
    const message = typeof errorLike.message === "string" ? errorLike.message.trim() : "";
    if (message) return name && name !== "Error" ? `${name}: ${message}` : message;

    if (errorLike.cause && errorLike.cause !== error) {
      const causeMessage: string = getErrorMessage(errorLike.cause);
      if (causeMessage && causeMessage !== "Unknown error object.") return causeMessage;
    }

    const ownKeys = Reflect.ownKeys(error).map(String);
    const constructorName = Object.getPrototypeOf(error)?.constructor?.name;
    if (ownKeys.length > 0) return `${name || constructorName || "Error object"} (fields: ${ownKeys.join(", ")})`;
    return `${name || constructorName || "Error object"} without a readable message`;
  }

  return error == null ? "Unknown rendering error." : String(error);
}

function parseUrlLines(value: string) {
  const seen = new Set<string>();

  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((url) => {
      const key = url.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function ExpressVideoGenerationWorkspace() {
  const [urlInput, setUrlInput] = useState("");
  const [status, setStatus] = useState<BatchStatus>("idle");
  const [statusMessage, setStatusMessage] = useState("Waiting for URLs");
  const [downloadHref, setDownloadHref] = useState<string | null>(null);
  const [downloadFileName, setDownloadFileName] = useState("express-video-generation.zip");
  const [individualDownloads, setIndividualDownloads] = useState<Record<string, { href: string; fileName: string }>>({});
  const [currentVideoProgress, setCurrentVideoProgress] = useState(0);
  const [isCancellingRender, setIsCancellingRender] = useState(false);
  const [progress, setProgress] = useState<BatchProgress>({
    phase: "idle",
    current: 0,
    total: 0,
    completed: 0,
    currentUrl: null,
    currentFileName: null,
    message: "Waiting for URLs",
  });
  const [projectDrafts, setProjectDrafts] = useState<Record<string, ProjectDraft>>({});
  const [uploadingLogoUrl, setUploadingLogoUrl] = useState<string | null>(null);
  const [isDraftRestored, setIsDraftRestored] = useState(false);
  const activeScrapesRef = useRef<Set<string>>(new Set());
  const renderAbortControllerRef = useRef<AbortController | null>(null);
  const individualDownloadUrlsRef = useRef<Set<string>>(new Set());
  const renderRecoveryStartedRef = useRef(false);
  const flushRenderCheckpointRef = useRef<(() => Promise<void>) | null>(null);
  const handleGenerateRef = useRef<(resume?: { checkpoint: ExpressRenderCheckpoint; files: ZipEntry[] }) => Promise<void>>(async () => undefined);

  useEffect(() => {
    try {
      const savedDraft = window.localStorage.getItem(EXPRESS_DRAFT_STORAGE_KEY);
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft) as { urlInput?: unknown; projectDrafts?: unknown };
        if (typeof parsed.urlInput === "string") setUrlInput(parsed.urlInput);
        if (parsed.projectDrafts && typeof parsed.projectDrafts === "object" && !Array.isArray(parsed.projectDrafts)) {
          const drafts = parsed.projectDrafts as Record<string, ProjectDraft>;
          // A scrape may have been interrupted by navigation. Queue it again on restore.
          setProjectDrafts(Object.fromEntries(Object.entries(drafts).map(([url, draft]) => [
            url,
            draft?.status === "scraping" || draft?.status === "queued"
              ? { ...draft, status: "queued" as const }
              : draft,
          ])));
        }
      }
    } catch (error) {
      console.warn("Could not restore Express Video Generation draft.", error);
    } finally {
      setIsDraftRestored(true);
    }
  }, []);

  useEffect(() => {
    if (!isDraftRestored) return;
    try {
      window.localStorage.setItem(EXPRESS_DRAFT_STORAGE_KEY, JSON.stringify({ urlInput, projectDrafts }));
    } catch (error) {
      console.warn("Could not save Express Video Generation draft.", error);
    }
  }, [isDraftRestored, projectDrafts, urlInput]);

  const urls = useMemo(() => parseUrlLines(urlInput), [urlInput]);
  const orderedDrafts = useMemo(() => urls.map((url) => projectDrafts[url]).filter((draft): draft is ProjectDraft => Boolean(draft)), [projectDrafts, urls]);
  const readyProjects = useMemo(
    () => urls.map((url) => projectDrafts[url]?.project ?? null).filter((project): project is PreparedProject => Boolean(project)),
    [projectDrafts, urls],
  );
  const hasPendingPreparation = orderedDrafts.some((draft) => draft.status === "queued" || draft.status === "scraping");
  const hasPreparationError = orderedDrafts.some((draft) => draft.status === "error");
  const isRunning = status === "queued" || status === "scraping" || status === "rendering" || status === "zipping";
  const canGenerate =
    !isRunning &&
    !uploadingLogoUrl &&
    !hasPendingPreparation &&
    !hasPreparationError &&
    urls.length >= 1 &&
    urls.length <= MAX_EXPRESS_BATCH_URLS &&
    readyProjects.length === urls.length;

  const resetDownload = () => {
    setDownloadHref((currentHref) => {
      if (currentHref) URL.revokeObjectURL(currentHref);
      return null;
    });
    for (const href of individualDownloadUrlsRef.current) URL.revokeObjectURL(href);
    individualDownloadUrlsRef.current.clear();
    setIndividualDownloads({});
    setDownloadFileName("express-video-generation.zip");
  };

  const rememberIndividualDownload = (url: string, fileName: string, blob: Blob) => {
    const href = URL.createObjectURL(blob);
    individualDownloadUrlsRef.current.add(href);
    setIndividualDownloads((current) => ({ ...current, [url]: { href, fileName } }));
  };

  const updateFromProgress = (nextProgress: BatchProgress) => {
    setProgress(nextProgress);
    setStatus(nextProgress.phase);
    setStatusMessage(nextProgress.message);
  };

  const handleClear = () => {
    setUrlInput("");
    setStatus("idle");
    setStatusMessage("Waiting for URLs");
    setProgress({
      phase: "idle",
      current: 0,
      total: 0,
      completed: 0,
      currentUrl: null,
      currentFileName: null,
      message: "Waiting for URLs",
    });
    setProjectDrafts({});
    setUploadingLogoUrl(null);
    activeScrapesRef.current.clear();
    resetDownload();
    void clearExpressRenderCheckpoints().catch((error) => console.warn("Could not clear Express render checkpoints.", error));
  };

  const updatePreparedProject = (url: string, updater: (project: PreparedProject) => PreparedProject) => {
    setProjectDrafts((currentDrafts) => {
      const draft = currentDrafts[url];
      if (!draft?.project) return currentDrafts;

      return {
        ...currentDrafts,
        [url]: {
          ...draft,
          project: updater(draft.project),
        },
      };
    });
    resetDownload();
  };

  const updateProjectName = (url: string, projectName: string) => {
    updatePreparedProject(url, (project) => ({
      ...project,
      projectName,
    }));
  };

  const updateProjectSlogan = (url: string, slogan: string) => {
    updatePreparedProject(url, (project) => ({
      ...project,
      slogan,
    }));
  };

  const updateProjectLogo = (url: string, logoImageUrl: string) => {
    updatePreparedProject(url, (project) => ({
      ...project,
      logoImageUrl,
    }));
  };

  const handleLogoUpload = async (url: string, file: File | null) => {
    const project = projectDrafts[url]?.project;
    if (!file || !project) return;

    try {
      setUploadingLogoUrl(url);
      const logoImageUrl = await fileToStoredUrl(file, project.exportSettings.resolution, project.exportSettings.profile);
      updateProjectLogo(url, logoImageUrl);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not upload logo.";
      setProjectDrafts((currentDrafts) => {
        const draft = currentDrafts[url];
        if (!draft) return currentDrafts;

        return {
          ...currentDrafts,
          [url]: {
            ...draft,
            status: "error",
            error: message,
          },
        };
      });
    } finally {
      setUploadingLogoUrl(null);
    }
  };

  const prepareUrl = async (url: string) => {
    if (activeScrapesRef.current.has(url)) return;
    activeScrapesRef.current.add(url);

    setProjectDrafts((currentDrafts) => ({
      ...currentDrafts,
      [url]: {
        url,
        status: "scraping",
        error: null,
        project: currentDrafts[url]?.project ?? null,
      },
    }));

    try {
      const response = await fetch("/api/express-video-generation/prepare", {
        method: "POST",
        headers: { "content-type": "application/json", ...(await getPremiumAuthorizationHeader()) },
        body: JSON.stringify({ url }),
      });
      const payload = (await response.json()) as PreparedProject & { error?: string };

      if (!response.ok) {
        throw new Error(payload.error || "Could not prepare this website.");
      }

      setProjectDrafts((currentDrafts) => {
        if (!currentDrafts[url]) return currentDrafts;

        return {
          ...currentDrafts,
          [url]: {
            url,
            status: "ready",
            error: null,
            project: {
              sourceUrl: payload.sourceUrl || url,
              projectName: payload.projectName,
              slogan: payload.slogan || "",
              logoImageUrl: payload.logoImageUrl,
              sceneTrack: payload.sceneTrack,
              exportSettings: payload.exportSettings,
            },
          },
        };
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not prepare this website.";
      setProjectDrafts((currentDrafts) => {
        if (!currentDrafts[url]) return currentDrafts;

        return {
          ...currentDrafts,
          [url]: {
            url,
            status: "error",
            error: message,
            project: currentDrafts[url]?.project ?? null,
          },
        };
      });
    } finally {
      activeScrapesRef.current.delete(url);
    }
  };

  const handleGenerate = async (resume?: { checkpoint: ExpressRenderCheckpoint; files: ZipEntry[] }) => {
    const batchProjects = resume?.checkpoint.projects ?? readyProjects;
    const totalProjects = batchProjects.length;

    if (totalProjects === 0) {
      setStatus("error");
      setStatusMessage("Add at least one website URL.");
      return;
    }

    if (totalProjects > MAX_EXPRESS_BATCH_URLS) {
      setStatus("error");
      setStatusMessage(`Use ${MAX_EXPRESS_BATCH_URLS} URLs or fewer per batch.`);
      return;
    }

    if (!resume && readyProjects.length !== urls.length) {
      setStatus("error");
      setStatusMessage("Wait until every website is prepared.");
      return;
    }

    let activeFileName: string | null = null;
    let activeStage = "starting batch";
    const jobId = resume?.checkpoint.id ?? crypto.randomUUID();
    const files: ZipEntry[] = resume?.files ?? [];
    const usedNames = new Set(files.map((file) => file.name.toLowerCase()));
    let checkpoint: ExpressRenderCheckpoint = resume?.checkpoint ?? {
      id: jobId,
      state: "running",
      projects: batchProjects,
      nextProjectIndex: 0,
      progress: {
        phase: "queued",
        current: 0,
        total: totalProjects,
        completed: 0,
        currentUrl: null,
        currentFileName: null,
        message: `Queued ${totalProjects} project${totalProjects === 1 ? "" : "s"}.`,
      },
      renderStage: "preparing",
      currentVideoProgress: 0,
      error: null,
      updatedAt: Date.now(),
    };
    let checkpointQueue = Promise.resolve();
    let lastProgressCheckpointAt = 0;
    let checkpointStorageAvailable = true;
    const persistCheckpoint = (updates: Partial<ExpressRenderCheckpoint> = {}) => {
      checkpoint = { ...checkpoint, ...updates, updatedAt: Date.now() };
      if (!checkpointStorageAvailable) return Promise.resolve();
      const snapshot = checkpoint;
      checkpointQueue = checkpointQueue
        .catch(() => undefined)
        .then(() => saveExpressRenderCheckpoint(snapshot))
        .catch((error) => {
          checkpointStorageAvailable = false;
          console.warn("Could not save Express render progress. The current batch will continue without recovery checkpoints.", error);
        });
      return checkpointQueue;
    };
    flushRenderCheckpointRef.current = () => persistCheckpoint();
    const abortController = new AbortController();
    renderAbortControllerRef.current = abortController;

    try {
      setIsCancellingRender(false);
      if (!resume) {
        try {
          await clearExpressRenderCheckpoints();
        } catch (error) {
          checkpointStorageAvailable = false;
          console.warn("Could not clear previous Express render checkpoints.", error);
        }
        await persistCheckpoint();
        resetDownload();
      }

      for (let index = checkpoint.nextProjectIndex; index < batchProjects.length; index += 1) {
        const project = batchProjects[index];
        if (abortController.signal.aborted) throw new VideoExportCancelledError();
        const current = index + 1;
        const renderPayload = applyPreparedProjectEdits(project);
        const fileName = getUniqueFileName(toSafeVideoFileName(renderPayload.projectName), usedNames);
        activeFileName = fileName;
        setCurrentVideoProgress(0);

        updateFromProgress({
          phase: "rendering",
          current,
          total: totalProjects,
          completed: files.length,
          currentUrl: project.sourceUrl,
          currentFileName: fileName,
          message: `Rendering ${current}/${urls.length}`,
        });

        await persistCheckpoint({
          state: "running",
          nextProjectIndex: index,
          progress: {
            phase: "rendering",
            current,
            total: totalProjects,
            completed: files.length,
            currentUrl: project.sourceUrl,
            currentFileName: fileName,
            message: `Rendering ${current}/${totalProjects}`,
          },
          renderStage: "preparing",
          currentVideoProgress: 0,
          error: null,
        });

        activeStage = "preparing logo for browser rendering";
        const browserRenderPayload = await prepareBrowserRenderPayload(renderPayload, project.sourceUrl, abortController.signal);
        if (abortController.signal.aborted) throw new VideoExportCancelledError();
        activeStage = "rendering in this browser";
        const result = await exportSlidesToVideo(
          browserRenderPayload.scenes,
          browserRenderPayload.exportSettings,
          (renderProgress) => {
            setCurrentVideoProgress(renderProgress);
            checkpoint.currentVideoProgress = renderProgress;
            if (Date.now() - lastProgressCheckpointAt >= 1500) {
              lastProgressCheckpointAt = Date.now();
              void persistCheckpoint({ currentVideoProgress: renderProgress });
            }
          },
          browserRenderPayload.projectName,
          (stage) => {
            const nextStage = stage === "complete" ? "finalizing" : stage;
            void persistCheckpoint({ renderStage: nextStage });
          },
          abortController.signal,
        );
        try {
          if (abortController.signal.aborted) throw new VideoExportCancelledError();
          activeStage = "adding the rendered video to the ZIP";
          if (checkpointStorageAvailable) {
            try {
              await saveExpressRenderVideo({
                key: `${jobId}:${index}`,
                jobId,
                projectIndex: index,
                name: fileName,
                blob: result.blob,
              });
            } catch (error) {
              checkpointStorageAvailable = false;
              console.warn("Could not save a rendered video checkpoint. The current batch will continue without recovery checkpoints.", error);
            }
          }
          files.push({ name: fileName, data: result.blob });
          rememberIndividualDownload(project.sourceUrl, fileName, result.blob);
          setCurrentVideoProgress(1);
        } finally {
          URL.revokeObjectURL(result.url);
        }

        updateFromProgress({
          phase: "rendering",
          current,
          total: totalProjects,
          completed: files.length,
          currentUrl: project.sourceUrl,
          currentFileName: fileName,
          message: `Done ${files.length}/${urls.length}: ${fileName}`,
        });
        await persistCheckpoint({
          nextProjectIndex: index + 1,
          progress: {
            phase: "rendering",
            current,
            total: totalProjects,
            completed: files.length,
            currentUrl: project.sourceUrl,
            currentFileName: fileName,
            message: `Done ${files.length}/${totalProjects}: ${fileName}`,
          },
          currentVideoProgress: 1,
          renderStage: "preparing",
        });
      }

      updateFromProgress({
        phase: "zipping",
        current: totalProjects,
        total: totalProjects,
        completed: files.length,
        currentUrl: null,
        currentFileName: "express-video-generation.zip",
        message: `Preparing ZIP archive with ${files.length} video${files.length === 1 ? "" : "s"}.`,
      });
      await persistCheckpoint({
        nextProjectIndex: totalProjects,
        progress: {
          phase: "zipping",
          current: totalProjects,
          total: totalProjects,
          completed: files.length,
          currentUrl: null,
          currentFileName: "express-video-generation.zip",
          message: `Preparing ZIP archive with ${files.length} video${files.length === 1 ? "" : "s"}.`,
        },
        renderStage: "finalizing",
      });

      if (abortController.signal.aborted) throw new VideoExportCancelledError();
      activeStage = "building the ZIP archive";
      const archiveBlob = await createZipBlob(files);
      await persistCheckpoint({
        state: "done",
        progress: {
          phase: "done",
          current: totalProjects,
          total: totalProjects,
          completed: totalProjects,
          currentUrl: null,
          currentFileName: "express-video-generation.zip",
          message: `Done ${totalProjects}/${totalProjects}. ZIP is ready.`,
        },
        renderStage: "complete",
        currentVideoProgress: 1,
        archive: archiveBlob,
      });
      const archiveUrl = URL.createObjectURL(archiveBlob);
      setDownloadHref(archiveUrl);
      setDownloadFileName("express-video-generation.zip");
      updateFromProgress({
        phase: "done",
        current: totalProjects,
        total: totalProjects,
        completed: totalProjects,
        currentUrl: null,
        currentFileName: "express-video-generation.zip",
        message: `Done ${totalProjects}/${totalProjects}. ZIP is ready.`,
      });
    } catch (error) {
      if (abortController.signal.aborted || error instanceof VideoExportCancelledError) {
        setStatus("cancelled");
        setStatusMessage("Render cancelled.");
        setProgress((currentProgress) => ({
          ...currentProgress,
          phase: "cancelled",
          message: "Render cancelled.",
        }));
        await persistCheckpoint({ state: "cancelled", renderStage: "cancelled", error: null });
        return;
      }

      const errorMessage = getErrorMessage(error);
      const message = activeFileName
        ? `Failed while ${activeStage} for ${activeFileName}: ${errorMessage}`
        : `Failed while ${activeStage}: ${errorMessage}`;
      console.error(`[express-video-generation] ${message}`);
      setStatus("error");
      setStatusMessage(message);
      setProgress((currentProgress) => ({
        ...currentProgress,
        phase: "error",
        message,
      }));
      await persistCheckpoint({ state: "error", renderStage: "error", error: message });
    } finally {
      renderAbortControllerRef.current = null;
      flushRenderCheckpointRef.current = null;
      setIsCancellingRender(false);
    }
  };

  const handleCancelRender = () => {
    const abortController = renderAbortControllerRef.current;
    if (!abortController || abortController.signal.aborted) return;

    setIsCancellingRender(true);
    abortController.abort();
    cancelVideoExport();
  };

  handleGenerateRef.current = handleGenerate;

  useEffect(() => {
    const flushCheckpoint = () => {
      void flushRenderCheckpointRef.current?.();
    };

    document.addEventListener("visibilitychange", flushCheckpoint);
    window.addEventListener("pagehide", flushCheckpoint);
    return () => {
      document.removeEventListener("visibilitychange", flushCheckpoint);
      window.removeEventListener("pagehide", flushCheckpoint);
    };
  }, []);

  useEffect(() => {
    if (!isDraftRestored || renderRecoveryStartedRef.current) return;
    renderRecoveryStartedRef.current = true;

    void (async () => {
      try {
        const checkpoint = await loadExpressRenderCheckpoint();
        if (!checkpoint) return;

        const videos = await loadExpressRenderVideos(checkpoint.id);
        for (const video of videos) {
          const project = checkpoint.projects[video.projectIndex];
          if (project) rememberIndividualDownload(project.sourceUrl, video.name, video.blob);
        }

        if (checkpoint.state === "done" && checkpoint.archive) {
          setProgress(checkpoint.progress);
          setStatus("done");
          setStatusMessage(checkpoint.progress.message);
          setDownloadHref(URL.createObjectURL(checkpoint.archive));
          setDownloadFileName("express-video-generation.zip");
          return;
        }

        if (checkpoint.state !== "running") return;

        const files: ZipEntry[] = videos
          .filter((video) => video.projectIndex < checkpoint.nextProjectIndex)
          .map((video) => ({ name: video.name, data: video.blob }));

        setProgress(checkpoint.progress);
        setStatus(checkpoint.progress.phase);
        setStatusMessage(checkpoint.progress.message);
        setCurrentVideoProgress(checkpoint.currentVideoProgress);
        await handleGenerateRef.current({ checkpoint, files });
      } catch (error) {
        console.error("[express-video-generation] Could not restore the active render.", error);
        setStatus("error");
        setStatusMessage("Could not restore the render checkpoint. Your website list is still available.");
      }
    })();
  }, [isDraftRestored]);

  useEffect(() => {
    if (!isDraftRestored) return undefined;
    setProjectDrafts((currentDrafts) => {
      const currentUrls = Object.keys(currentDrafts);
      const hasSameUrls = currentUrls.length === urls.length && urls.every((url) => Boolean(currentDrafts[url]));
      if (hasSameUrls) return currentDrafts;

      const nextDrafts: Record<string, ProjectDraft> = {};

      for (const url of urls) {
        nextDrafts[url] =
          currentDrafts[url] ?? {
            url,
            status: "queued",
            error: null,
            project: null,
          };
      }

      return nextDrafts;
    });

    if (urls.length === 0 || urls.length > MAX_EXPRESS_BATCH_URLS) return undefined;

    const timer = window.setTimeout(() => {
      for (const url of urls) {
        const draft = projectDrafts[url];
        if (!draft || draft.status === "queued") {
          void prepareUrl(url);
        }
      }
    }, 650);

    return () => window.clearTimeout(timer);
  }, [isDraftRestored, urls, projectDrafts]);

  useEffect(() => {
    return () => {
      setDownloadHref((currentHref) => {
        if (currentHref) URL.revokeObjectURL(currentHref);
        return null;
      });
      for (const href of individualDownloadUrlsRef.current) URL.revokeObjectURL(href);
      individualDownloadUrlsRef.current.clear();
    };
  }, []);

  const progressUnits = progress.total > 0 ? progress.total * 2 + 1 : 1;
  const completedUnits = progress.completed * 2 + (status === "scraping" ? 0.5 : status === "rendering" ? 1 : status === "zipping" || status === "done" ? 1 : 0);
  const progressPercent = status === "done" ? 100 : Math.max(0, Math.min(98, Math.round((completedUnits / progressUnits) * 100)));
  const progressWidth = `${progressPercent}%`;
  const completedUrlCount = status === "done" ? urls.length : Math.min(progress.completed, urls.length);
  const phaseLabel =
    status === "scraping"
      ? "Scraping"
      : status === "rendering"
        ? "Rendering"
        : status === "zipping"
          ? "Preparing ZIP"
          : status === "done"
            ? "Done"
            : status === "queued"
              ? "Queued"
              : status === "error"
                ? "Error"
                : status === "cancelled"
                  ? "Cancelled"
                  : "Idle";

  return (
    <main className="min-h-[100dvh] overflow-x-hidden bg-[radial-gradient(circle_at_top,rgba(56,189,248,0.14),transparent_26%),linear-gradient(180deg,#060b16_0%,#0b1220_42%,#0f172a_100%)] px-3 py-3 text-slate-100 sm:px-4 sm:py-4 xl:h-[100dvh] xl:overflow-hidden">
      <div className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-col xl:h-full">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[22px] border border-white/10 bg-slate-950/70 shadow-[0_16px_40px_rgba(2,6,23,0.35)] backdrop-blur sm:rounded-3xl">
      <header className="shrink-0 border-b border-white/10">
        <div className="flex min-h-[72px] items-center gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/projects"
            aria-label="Open personal account"
            title="Open personal account"
            className="shrink-0 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5 text-slate-200 transition hover:bg-white/[0.08]"
          >
            <span className="grid grid-cols-2 gap-1" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-current" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-current" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-current" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-current" />
            </span>
          </Link>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-sky-300">Batch workspace</p>
            <h1 className="truncate text-xl font-semibold tracking-tight text-white sm:text-2xl">Express Video Generation</h1>
          </div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
      <section className="mx-auto flex w-full flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <p className="max-w-2xl text-sm leading-6 text-slate-400">
          Paste 5-{MAX_EXPRESS_BATCH_URLS} website URLs, generate videos, and download the finished MP4 files as one ZIP archive.
        </p>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4 shadow-2xl shadow-slate-950/30 sm:p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-white">Source URLs</h2>
                <p className="mt-1 text-sm text-slate-400">Add one URL per line. Videos are rendered sequentially.</p>
              </div>
              <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-200">
                {urls.length}/{MAX_EXPRESS_BATCH_URLS} URLs
              </span>
            </div>

            <textarea
              value={urlInput}
              onChange={(event) => setUrlInput(event.target.value)}
              rows={12}
              disabled={isRunning}
              className="mt-4 w-full resize-y rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 font-mono text-sm leading-6 text-white outline-none transition placeholder:text-slate-600 focus:border-sky-400 disabled:cursor-not-allowed disabled:opacity-70"
              placeholder={`https://example.com\nhttps://startup.example\nhttps://product.example`}
            />

            {urls.length > 0 ? (
              <div className="mt-3 space-y-2 rounded-2xl border border-white/10 bg-slate-950/55 p-3">
                {urls.map((url, index) => {
                  const draft = projectDrafts[url];
                  const project = draft?.project;
                  const isCompleted = index < completedUrlCount;
                  const isCurrentRender = !isCompleted && isRunning && progress.current === index + 1;
                  const isPreparing = draft?.status === "queued" || draft?.status === "scraping";
                  const statusLabel = isCompleted
                    ? "Video ready"
                    : isCurrentRender
                      ? phaseLabel
                      : draft?.status === "ready"
                        ? "Prepared"
                        : draft?.status === "error"
                          ? "Needs retry"
                          : isPreparing
                            ? "Scraping"
                            : "Waiting";
                  const logoLabel = project?.projectName.trim().charAt(0).toUpperCase() || String(index + 1);

                  return (
                    <details
                      key={`${url}-${index}`}
                      open={draft?.status === "error" || isPreparing || isCurrentRender || Boolean(individualDownloads[url])}
                      className={`rounded-2xl border transition ${
                        isCompleted
                          ? "border-emerald-400/25 bg-emerald-400/10"
                          : draft?.status === "error"
                            ? "border-rose-400/25 bg-rose-400/10"
                            : isCurrentRender || isPreparing
                              ? "border-sky-400/25 bg-sky-400/10"
                              : "border-white/10 bg-white/[0.03]"
                      }`}
                    >
                      <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${
                            isCompleted
                              ? "border-emerald-300 bg-emerald-400 text-slate-950"
                              : draft?.status === "ready"
                                ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-100"
                                : draft?.status === "error"
                                  ? "border-rose-300 bg-rose-400/20 text-rose-100"
                                  : "border-sky-300 bg-sky-400/20 text-sky-100"
                          }`}
                          aria-label={statusLabel}
                        >
                          {isCompleted || draft?.status === "ready" ? "\u2713" : index + 1}
                        </span>
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-slate-950/80 text-sm font-semibold text-slate-300">
                          {project?.logoImageUrl ? (
                            <img src={project.logoImageUrl} alt={`${project.projectName || "Project"} logo`} className="h-full w-full object-contain" />
                          ) : (
                            <span>{logoLabel}</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-white">{project?.projectName || "Preparing project..."}</p>
                          <p className="break-all font-mono text-xs text-slate-500">{url}</p>
                        </div>
                        <span className="shrink-0 text-[11px] font-medium text-slate-300">{statusLabel}</span>
                      </summary>

                      <div className="border-t border-white/10 px-3 pb-3 pt-3">
                        {individualDownloads[url] ? (
                          <a
                            href={individualDownloads[url].href}
                            download={individualDownloads[url].fileName}
                            className="mb-3 inline-flex rounded-xl border border-emerald-300/25 bg-emerald-300/10 px-3 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-300/15"
                          >
                            Download video
                          </a>
                        ) : null}
                        {draft?.status === "error" ? (
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-sm text-rose-200">{draft.error || "Could not prepare this website."}</p>
                            <button
                              type="button"
                              onClick={() => prepareUrl(url)}
                              disabled={activeScrapesRef.current.has(url)}
                              className="rounded-xl border border-rose-300/25 bg-rose-300/10 px-3 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-300/15 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              Retry
                            </button>
                          </div>
                        ) : project ? (
                          <div className="grid gap-3 md:grid-cols-2">
                            <label className="block">
                              <span className="text-xs font-medium uppercase tracking-[0.16em] text-slate-500">Project name</span>
                              <input
                                value={project.projectName}
                                onChange={(event) => updateProjectName(url, event.target.value)}
                                disabled={isRunning}
                                className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white outline-none transition focus:border-sky-400 disabled:cursor-not-allowed disabled:opacity-70"
                              />
                            </label>
                            <label className="block">
                              <span className="text-xs font-medium uppercase tracking-[0.16em] text-slate-500">Slogan</span>
                              <input
                                value={project.slogan}
                                onChange={(event) => updateProjectSlogan(url, event.target.value)}
                                disabled={isRunning}
                                placeholder="Short slogan shown in the video"
                                className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-sky-400 disabled:cursor-not-allowed disabled:opacity-70"
                              />
                            </label>
                            <label className="block">
                              <span className="text-xs font-medium uppercase tracking-[0.16em] text-slate-500">Logo URL</span>
                              <input
                                value={project.logoImageUrl}
                                onChange={(event) => updateProjectLogo(url, event.target.value)}
                                disabled={isRunning}
                                placeholder="https://..."
                                className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-sky-400 disabled:cursor-not-allowed disabled:opacity-70"
                              />
                            </label>
                            <label className="inline-flex cursor-pointer items-center justify-center self-end rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/[0.08]">
                              {uploadingLogoUrl === url ? "Uploading..." : "Upload logo"}
                              <input
                                type="file"
                                accept="image/*"
                                className="sr-only"
                                disabled={isRunning || uploadingLogoUrl === url}
                                onChange={async (event) => {
                                  await handleLogoUpload(url, event.target.files?.[0] ?? null);
                                  event.target.value = "";
                                }}
                              />
                            </label>
                          </div>
                        ) : (
                          <p className="text-sm text-sky-100">Scraping website and preparing editable project data...</p>
                        )}
                      </div>
                    </details>
                  );
                })}
              </div>
            ) : null}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs font-medium text-slate-400">Render videos on this device</span>
            </div>
            <p className="mt-2 text-xs leading-5 text-amber-200/75">
              Videos render sequentially in this tab. A batch of 10 may use substantial device memory; keep this tab open until the ZIP is ready.
            </p>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className={urls.length > MAX_EXPRESS_BATCH_URLS ? "text-xs text-rose-300" : "text-xs text-slate-500"}>
                {urls.length > MAX_EXPRESS_BATCH_URLS
                  ? `Too many URLs. Keep the batch to ${MAX_EXPRESS_BATCH_URLS} or fewer.`
                  : `Limit: ${MAX_EXPRESS_BATCH_URLS} URLs per batch.`}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleClear}
                  disabled={isRunning}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  disabled={!canGenerate}
                  className="rounded-xl bg-sky-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isRunning ? "Generating..." : hasPendingPreparation ? "Preparing..." : "Generate Videos"}
                </button>
              </div>
            </div>
          </section>

          <aside className="rounded-3xl border border-white/10 bg-white/[0.04] p-4 sm:p-5">
            <h2 className="text-base font-semibold text-white">Batch Status</h2>
            <div className="mt-4 space-y-3">
              <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3">
                <p className="text-xs uppercase tracking-[0.16em] text-slate-500">Step</p>
                <p className={status === "error" ? "mt-1 text-sm font-medium text-rose-200" : "mt-1 text-sm font-medium text-slate-200"}>
                  {phaseLabel}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3">
                <p className="text-xs uppercase tracking-[0.16em] text-slate-500">Counter</p>
                <p className="mt-1 text-sm font-medium text-slate-200">
                  {progress.total > 0 ? `${progress.completed}/${progress.total} videos done` : "0/0 videos done"}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3">
                <p className="text-xs uppercase tracking-[0.16em] text-slate-500">Current</p>
                <p className={status === "error" ? "mt-1 break-words text-sm font-medium text-rose-200" : "mt-1 break-words text-sm font-medium text-slate-200"}>
                  {statusMessage}
                </p>
                {progress.currentFileName ? <p className="mt-2 break-all text-xs leading-5 text-sky-300">{progress.currentFileName}</p> : null}
                {status === "rendering" && isRunning ? (
                  <div className="mt-3">
                    <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
                      <span>Current video</span>
                      <span>{`${Math.round(currentVideoProgress * 100)}%`}</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-sky-400 transition-all duration-300"
                        style={{ width: `${Math.round(currentVideoProgress * 100)}%` }}
                      />
                    </div>
                  </div>
                ) : null}
                {isRunning ? (
                  <button
                    type="button"
                    onClick={handleCancelRender}
                    disabled={isCancellingRender}
                    className="mt-3 rounded-xl border border-rose-300/25 bg-rose-400/10 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-400/15 disabled:cursor-wait disabled:opacity-60"
                  >
                    {isCancellingRender ? "Cancelling render..." : "Cancel render"}
                  </button>
                ) : null}
              </div>
              <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3">
                <p className="text-xs uppercase tracking-[0.16em] text-slate-500">Progress</p>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full bg-sky-400 transition-all duration-500 ${isRunning ? "animate-pulse" : ""}`}
                    style={{ width: progressWidth }}
                  />
                </div>
                <p className="mt-2 text-xs text-slate-500">{progressPercent}%</p>
              </div>
              {downloadHref && status === "done" ? (
                <a
                  href={downloadHref}
                  download={downloadFileName}
                  className="block w-full rounded-xl border border-white/30 bg-white px-4 py-2 text-center text-sm font-medium text-slate-950 transition hover:bg-slate-100"
                >
                  Download ZIP
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-medium text-slate-500 disabled:cursor-not-allowed"
                >
                  Download ZIP
                </button>
              )}
            </div>
          </aside>
        </div>
      </section>
      </div>
        </div>
      </div>
    </main>
  );
}
