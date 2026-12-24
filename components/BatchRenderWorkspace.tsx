"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { createBrowserZip } from "@/lib/browserZip";
import { exportSlidesToVideo, type VideoExportStage } from "@/lib/ffmpeg";
import { prepareRemoteLogoImagesForExport } from "@/lib/browserExportAssets";
import { fileToOptimizedDataUrl, fileToStoredUrl } from "@/lib/imageUpload";
import { clearBatchRenderCheckpoint, loadBatchRenderCheckpoint, saveBatchRenderCheckpoint } from "@/lib/batchRenderCheckpoint";
import { getPremiumAuthorizationHeader } from "@/lib/premiumAccess";
import { createScene, type ExportSettings, type Scene, type SceneTrack, type SceneType } from "@/lib/sceneDefinitions";
import { splitSloganIntoThreeLines } from "@/lib/sloganLines";

const MAX_URLS = 10;

type PreparedProject = {
  url: string;
  projectName: string;
  slogan: string;
  audienceWords: string[];
  sceneTrack: SceneTrack;
  exportSettings: ExportSettings;
  logoImageUrl: string;
  screenshotImageUrl: string;
  screenshotSourceUrl?: string;
  screenshotUpdatedAt?: number;
};

type RenderedVideo = { href: string; blob: Blob; fileName: string };
type Job = { url: string; status: "queued" | "analyzing" | "ready" | "rendering" | "done" | "error"; error?: string; project?: PreparedProject; video?: RenderedVideo; progress?: number; renderStage?: VideoExportStage };
type SavedJob = Omit<Job, "video" | "progress" | "renderStage"> & { video?: { blob: Blob; fileName: string } };
type SavedWorkspace = { input: string; jobs: Record<string, SavedJob> };

function parseUrls(input: string) {
  const seen = new Set<string>();
  const urls: string[] = [];
  const invalid: string[] = [];
  for (const line of input.split(/\r?\n/).map((value) => value.trim()).filter(Boolean)) {
    let normalized: string;
    try {
      const parsed = new URL(/^https?:\/\//i.test(line) ? line : `https://${line}`);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("protocol");
      normalized = parsed.toString();
    } catch {
      invalid.push(line);
      continue;
    }
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    urls.push(normalized);
  }
  return { urls, invalid };
}

function toFileName(name: string) {
  const clean = name.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").replace(/\s+/g, " ").replace(/\.+$/g, "").trim();
  return `${clean || "website-video"}.mp4`;
}

function toSceneUrlLabel(value: string) {
  const trimmed = value.trim();
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const hostname = parsed.hostname.replace(/^www\./i, "");
    const pathname = parsed.pathname.replace(/\/+$/, "");
    return `${hostname}${pathname}` || hostname;
  } catch {
    return trimmed.replace(/^https?:\/\//i, "").split(/[?#]/, 1)[0].replace(/\/+$/, "");
  }
}

function buildOrderedScenes(project: PreparedProject): Scene[] {
  const generated = project.sceneTrack.scenes;
  const screenshot = project.screenshotImageUrl || generated.find((scene) => scene.type === "website-scroll")?.websiteImageUrl || "";
  const [sloganLine1, sloganLine2, sloganLine3] = splitSloganIntoThreeLines(project.slogan);
  const introTypes: SceneType[] = [
    "brand-reveal",
    "brand-reveal-alt",
    "brand-reveal-logo-click",
    "brand-reveal-app-open",
    "brand-reveal-search",
  ];
  const introType = introTypes[Math.floor(Math.random() * introTypes.length)] ?? "brand-reveal";
  const descriptionType: SceneType = Math.random() < 0.5 ? "description" : "description-wall";
  const middleTypes: SceneType[] = ["audience-reveal", descriptionType, "website-scroll"];
  for (let index = middleTypes.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [middleTypes[index], middleTypes[swapIndex]] = [middleTypes[swapIndex], middleTypes[index]];
  }
  const sceneOrder: SceneType[] = [introType, ...middleTypes, "website-url"];

  return sceneOrder.map((type, index) => {
    const scene = generated.find((candidate) => candidate.type === type) ?? createScene(type, index);
    const common = { ...scene, id: `batch-${index}-${scene.id}`, name: `${project.projectName} ${index + 1}`, durationSeconds: 3.5, logoImageUrl: project.logoImageUrl };
    if (
      type === "brand-reveal" ||
      type === "brand-reveal-alt" ||
      type === "brand-reveal-logo-click" ||
      type === "brand-reveal-app-open" ||
      type === "brand-reveal-search"
    ) {
      return { ...common, title: project.projectName };
    }
    if (type === "audience-reveal") {
      return { ...common, bullets: project.audienceWords?.length ? project.audienceWords : scene.bullets };
    }
    if (type === "description" || type === "description-wall") {
      return { ...common, title: sloganLine1 || project.slogan, subtitle: sloganLine2, description: sloganLine3 };
    }
    if (type === "website-scroll") {
      return { ...common, websiteImageUrl: screenshot };
    }
    if (type === "website-url") {
      return { ...common, title: toSceneUrlLabel(project.screenshotSourceUrl?.trim() || project.url) };
    }
    return common;
  });
}

async function readApiError(response: Response) {
  try {
    const payload = (await response.json()) as { error?: string };
    if (payload.error) return payload.error;
  } catch {
    // Use the generic message below for non-JSON responses.
  }
  return `Request failed (${response.status}).`;
}

export function BatchRenderWorkspace() {
  const [input, setInput] = useState("");
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const [message, setMessage] = useState("Restoring Batch Render...");
  const [phase, setPhase] = useState<"idle" | "analyzing" | "rendering" | "zipping" | "done" | "error">("idle");
  const [zipHref, setZipHref] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [uploadingLogoUrl, setUploadingLogoUrl] = useState<string | null>(null);
  const [uploadingScreenshotUrl, setUploadingScreenshotUrl] = useState<string | null>(null);
  const [capturingScreenshotUrl, setCapturingScreenshotUrl] = useState<string | null>(null);
  const [isRestored, setIsRestored] = useState(false);
  const activeObjectUrlsRef = useRef<Set<string>>(new Set());
  const analysisAbortRef = useRef<AbortController | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastSaveSignatureRef = useRef("");
  const analyzeHandlerRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const saved = await loadBatchRenderCheckpoint<SavedWorkspace>();
        if (!active) return;
        if (!saved) {
          setMessage("Paste up to 10 website URLs, one per line.");
          return;
        }
        const restoredJobs: Record<string, Job> = {};
        for (const [url, savedJob] of Object.entries(saved.jobs ?? {})) {
          const video = savedJob.video ? { ...savedJob.video, href: URL.createObjectURL(savedJob.video.blob) } : undefined;
          if (video) activeObjectUrlsRef.current.add(video.href);
          const status = video ? "done" : savedJob.project ? "ready" : savedJob.status === "error" ? "error" : "queued";
          const project = savedJob.project
            ? {
                ...savedJob.project,
              }
            : undefined;
          restoredJobs[url] = { ...savedJob, project, status, video, progress: video ? 1 : undefined, renderStage: video ? "complete" : undefined };
        }
        setInput(saved.input ?? "");
        setJobs(restoredJobs);
        const savedVideos = Object.values(restoredJobs).filter((job) => job.video).map((job) => ({ name: job.video!.fileName, blob: job.video!.blob }));
        if (savedVideos.length > 0) {
          const archive = await createBrowserZip(savedVideos);
          if (!active) return;
          const href = URL.createObjectURL(archive);
          activeObjectUrlsRef.current.add(href);
          setZipHref(href);
          setPhase("done");
          setMessage(`Restored ${savedVideos.length} completed video${savedVideos.length === 1 ? "" : "s"}.`);
        } else {
          setMessage("Restored your website list and analysis. Continue rendering when you are ready.");
        }
      } catch (error) {
        console.warn("Could not restore Batch Render state.", error);
      } finally {
        if (active) setIsRestored(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isRestored) return;
    const savedJobs: Record<string, SavedJob> = {};
    const signatureParts: unknown[] = [input];
    for (const [url, job] of Object.entries(jobs)) {
      const status: SavedJob["status"] = job.video ? "done" : job.project ? "ready" : job.status === "error" ? "error" : "queued";
      savedJobs[url] = {
        url,
        status,
        error: job.error,
        project: job.project,
        video: job.video ? { blob: job.video.blob, fileName: job.video.fileName } : undefined,
      };
      signatureParts.push(url, status, job.error, job.project?.projectName, job.project?.slogan, job.project?.logoImageUrl, job.project?.screenshotSourceUrl, job.project?.screenshotUpdatedAt, job.video?.fileName, job.video?.blob.size);
    }
    const signature = JSON.stringify(signatureParts);
    if (signature === lastSaveSignatureRef.current) return;
    lastSaveSignatureRef.current = signature;
    const snapshot = { input, jobs: savedJobs } satisfies SavedWorkspace;
    const timeout = window.setTimeout(() => {
      saveQueueRef.current = saveQueueRef.current
        .catch(() => undefined)
        .then(() => saveBatchRenderCheckpoint(snapshot))
        .catch((error) => console.warn("Could not save Batch Render state.", error));
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [input, isRestored, jobs]);

  useEffect(() => () => {
    analysisAbortRef.current?.abort();
    for (const href of activeObjectUrlsRef.current) URL.revokeObjectURL(href);
    activeObjectUrlsRef.current.clear();
  }, []);

  useEffect(() => {
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.overflow = previousBodyOverflow;
    };
  }, []);

  const { urls, invalid } = useMemo(() => parseUrls(input), [input]);
  const completedCount = urls.filter((url) => jobs[url]?.status === "done").length;

  const clearDownloads = () => {
    for (const href of activeObjectUrlsRef.current) URL.revokeObjectURL(href);
    activeObjectUrlsRef.current.clear();
    setZipHref(null);
  };

  const updateProject = (url: string, updates: Partial<Pick<PreparedProject, "projectName" | "slogan" | "logoImageUrl" | "screenshotImageUrl" | "screenshotSourceUrl" | "screenshotUpdatedAt">>) => {
    const previousVideo = jobs[url]?.video;
    if (previousVideo) {
      URL.revokeObjectURL(previousVideo.href);
      activeObjectUrlsRef.current.delete(previousVideo.href);
    }
    if (zipHref) {
      URL.revokeObjectURL(zipHref);
      activeObjectUrlsRef.current.delete(zipHref);
      setZipHref(null);
    }
    setJobs((current) => {
      const job = current[url];
      if (!job?.project) return current;
      return { ...current, [url]: { ...job, project: { ...job.project, ...updates }, status: "ready", video: undefined, progress: undefined, renderStage: undefined, error: undefined } };
    });
  };

  const handleLogoUpload = async (url: string, file: File | null) => {
    const project = jobs[url]?.project;
    if (!file || !project) return;
    setUploadingLogoUrl(url);
    setIsBusy(true);
    try {
      const logoImageUrl = await fileToStoredUrl(file, project.exportSettings.resolution, project.exportSettings.profile);
      updateProject(url, { logoImageUrl });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Could not upload this logo.";
      setJobs((current) => ({ ...current, [url]: { ...current[url], error: errorMessage } }));
    } finally {
      setUploadingLogoUrl(null);
      setIsBusy(false);
    }
  };

  const handleScreenshotUpload = async (url: string, file: File | null) => {
    const project = jobs[url]?.project;
    if (!file || !project) return;
    setUploadingScreenshotUrl(url);
    setIsBusy(true);
    try {
      const screenshotImageUrl = await fileToOptimizedDataUrl(file, project.exportSettings.resolution, project.exportSettings.profile);
      updateProject(url, { screenshotImageUrl, screenshotUpdatedAt: Date.now() });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Could not load this screenshot.";
      setJobs((current) => ({ ...current, [url]: { ...current[url], error: errorMessage } }));
    } finally {
      setUploadingScreenshotUrl(null);
      setIsBusy(false);
    }
  };

  const handleCaptureScreenshot = async (url: string) => {
    const project = jobs[url]?.project;
    const screenshotSourceUrl = project?.screenshotSourceUrl?.trim() || project?.url;
    if (!project || !screenshotSourceUrl) return;
    setCapturingScreenshotUrl(url);
    setIsBusy(true);
    try {
      const response = await fetch("/api/batch-render/screenshot", {
        method: "POST",
        headers: { "content-type": "application/json", ...(await getPremiumAuthorizationHeader()) },
        body: JSON.stringify({ url: screenshotSourceUrl }),
      });
      if (!response.ok) throw new Error(await readApiError(response));
      const result = (await response.json()) as { screenshotImageUrl?: string; screenshotSourceUrl?: string };
      if (!result.screenshotImageUrl?.startsWith("data:image/")) throw new Error("The screenshot service returned no image.");
      updateProject(url, {
        screenshotImageUrl: result.screenshotImageUrl,
        screenshotSourceUrl: result.screenshotSourceUrl || screenshotSourceUrl,
        screenshotUpdatedAt: Date.now(),
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Could not capture this website.";
      setJobs((current) => ({ ...current, [url]: { ...current[url], error: errorMessage } }));
    } finally {
      setCapturingScreenshotUrl(null);
      setIsBusy(false);
    }
  };

  const handleAnalyze = async () => {
    if (isBusy) return;
    if (urls.length < 1 || urls.length > MAX_URLS) {
      if (urls.length > MAX_URLS) setMessage(`Keep the batch to ${MAX_URLS} URLs or fewer.`);
      return;
    }
    const pendingUrls = urls.filter((url) => !jobs[url] || jobs[url].status === "queued");
    if (pendingUrls.length === 0) return;

    const controller = new AbortController();
    analysisAbortRef.current = controller;
    setJobs((current) => ({
      ...current,
      ...Object.fromEntries(pendingUrls.map((url) => [url, { url, status: "queued" as const }])),
    }));
    setPhase("analyzing");
    setIsBusy(true);
    setMessage(`Analyzing ${pendingUrls.length} new website${pendingUrls.length === 1 ? "" : "s"} (two at a time)...`);
    let nextIndex = 0;
    let failureCount = 0;

    const worker = async () => {
      while (nextIndex < pendingUrls.length && !controller.signal.aborted) {
        const url = pendingUrls[nextIndex++];
        setJobs((current) => ({ ...current, [url]: { url, status: "analyzing" } }));
        try {
          const response = await fetch("/api/batch-render/analyze", {
            method: "POST",
            headers: { "content-type": "application/json", ...(await getPremiumAuthorizationHeader()) },
            body: JSON.stringify({ url }),
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(await readApiError(response));
          const project = (await response.json()) as PreparedProject;
          setJobs((current) => ({ ...current, [url]: { url, status: "ready", project } }));
        } catch (error) {
          if (controller.signal.aborted) return;
          const errorMessage = error instanceof Error ? error.message : "Could not analyze this website.";
          setJobs((current) => ({ ...current, [url]: { url, status: "error", error: errorMessage } }));
          failureCount += 1;
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(2, pendingUrls.length) }, () => worker()));
      setMessage(failureCount ? "Some websites could not be analyzed. Retry those cards to try again." : "Analysis complete. Review the project name, slogan, logo, and screenshot before rendering.");
      setPhase("idle");
    } finally {
      analysisAbortRef.current = null;
      setIsBusy(false);
    }
  };

  analyzeHandlerRef.current = handleAnalyze;

  useEffect(() => {
    if (!isRestored || isBusy || urls.length === 0 || urls.length > MAX_URLS) return undefined;
    const hasPending = urls.some((url) => !jobs[url] || jobs[url].status === "queued");
    if (!hasPending) return undefined;
    const timeout = window.setTimeout(() => void analyzeHandlerRef.current(), 700);
    return () => window.clearTimeout(timeout);
  }, [isBusy, isRestored, jobs, urls]);

  const handleRender = async () => {
    if (isBusy) return;
    const readyJobs = urls.map((url) => jobs[url]).filter((job): job is Job & { project: PreparedProject } => Boolean(job?.project));
    if (readyJobs.length === 0) {
      setPhase("error");
      setMessage("Analyze at least one website before rendering.");
      return;
    }

    clearDownloads();
    setJobs((current) => Object.fromEntries(Object.entries(current).map(([url, job]) => [
      url,
      job.project ? { ...job, status: "ready", video: undefined, progress: undefined, renderStage: undefined, error: undefined } : job,
    ])));
    setIsBusy(true);
    setPhase("rendering");
    const rendered: Array<{ name: string; blob: Blob }> = [];
    let failed = 0;
    let completed = 0;
    for (const job of readyJobs) {
      const project = job.project;
      const fileName = toFileName(project.projectName);
      setJobs((current) => ({ ...current, [job.url]: { ...current[job.url], status: "rendering", progress: 0, renderStage: "preparing", error: undefined } }));
      setMessage(`Rendering ${completed + failed + 1}/${readyJobs.length}: ${project.projectName}`);
      try {
        const scenes = await prepareRemoteLogoImagesForExport(buildOrderedScenes(project), project.url);
        const result = await exportSlidesToVideo(
          scenes,
          project.exportSettings,
          (progress) => setJobs((current) => ({ ...current, [job.url]: { ...current[job.url], status: "rendering", progress } })),
          project.projectName,
          (renderStage) => setJobs((current) => ({ ...current, [job.url]: { ...current[job.url], status: "rendering", renderStage } })),
        );
        const blob = result.blob;
        const href = result.url;
        activeObjectUrlsRef.current.add(href);
        const video = { href, blob, fileName: result.fileName || fileName };
        rendered.push({ name: video.fileName, blob });
        setJobs((current) => ({ ...current, [job.url]: { ...current[job.url], status: "done", progress: 1, renderStage: "complete", video } }));
        completed += 1;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : "Could not render this video.";
        setJobs((current) => ({ ...current, [job.url]: { ...current[job.url], status: "error", error: errorMessage } }));
        failed += 1;
      }
    }

    if (rendered.length > 0) {
      setPhase("zipping");
      setMessage(`Packing ${rendered.length} completed video${rendered.length === 1 ? "" : "s"} into one ZIP...`);
      try {
        const archive = await createBrowserZip(rendered);
        const href = URL.createObjectURL(archive);
        activeObjectUrlsRef.current.add(href);
        setZipHref(href);
      } catch (error) {
        const zipError = error instanceof Error ? error.message : "Could not create the ZIP archive.";
        setMessage(`${completed} video${completed === 1 ? "" : "s"} rendered, but ZIP creation failed: ${zipError}`);
        setPhase("error");
        setIsBusy(false);
        return;
      }
    }

    setPhase(failed > 0 ? "error" : "done");
    setMessage(failed > 0 ? `${rendered.length} rendered; ${failed} failed. Download the successful clips and retry failed ones.` : `All ${rendered.length} videos are ready to download.`);
    setIsBusy(false);
  };

  const handleClear = () => {
    analysisAbortRef.current?.abort();
    clearDownloads();
    setInput("");
    setJobs({});
    lastSaveSignatureRef.current = "";
    void clearBatchRenderCheckpoint().catch((error) => console.warn("Could not clear Batch Render state.", error));
    setMessage("Paste up to 10 website URLs, one per line.");
    setPhase("idle");
  };

  return (
    <main className="h-[100dvh] overflow-hidden bg-[radial-gradient(circle_at_top,rgba(56,189,248,0.14),transparent_26%),linear-gradient(180deg,#060b16_0%,#0b1220_42%,#0f172a_100%)] px-3 py-3 text-slate-100 sm:px-4 sm:py-4">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[1600px] flex-col">
        <header className="mb-4 flex min-h-[72px] shrink-0 flex-wrap items-center gap-2 rounded-[22px] border border-white/10 bg-slate-950/70 px-3 py-3 shadow-[0_16px_40px_rgba(2,6,23,0.35)] backdrop-blur sm:gap-3 sm:rounded-3xl sm:px-4">
          <Link
            href="/projects"
            aria-label="Back to projects"
            title="Back to projects"
            className="shrink-0 rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-slate-200 transition hover:bg-white/[0.08] sm:rounded-2xl"
          >
            <span className="grid grid-cols-2 gap-1" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-current" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-current" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-current" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-current" />
            </span>
          </Link>
          <div className="min-w-0 flex-1">
            <div className="inline-flex min-h-10 items-center rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm font-medium text-white">Batch Render</div>
          </div>
          <div className="hidden min-w-0 flex-1 justify-center text-xs text-slate-500 sm:flex">{isBusy ? message : "Up to 10 websites · automatic analysis"}</div>
          {zipHref ? (
            <a href={zipHref} download="batch-render-videos.zip" className="inline-flex h-10 w-full shrink-0 items-center justify-center rounded-xl bg-sky-400 px-4 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 sm:w-[136px]">Export all</a>
          ) : (
            <button type="button" disabled className="inline-flex h-10 w-full shrink-0 items-center justify-center rounded-xl bg-sky-400 px-4 text-sm font-semibold text-slate-950 opacity-50 sm:w-[136px]">Export all</button>
          )}
        </header>

        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-3 overflow-hidden xl:grid-cols-[minmax(0,0.58fr)_minmax(0,1.42fr)] xl:grid-rows-[minmax(0,1fr)] xl:gap-5">
          <section className="min-h-0 overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04] p-4 shadow-2xl shadow-slate-950/30 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-white">Website list</h2>
                <p className="mt-1 text-xs text-slate-400">One URL per line. New links start analyzing automatically.</p>
              </div>
              <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${urls.length > MAX_URLS ? "border-rose-300/25 bg-rose-300/10 text-rose-200" : "border-sky-300/20 bg-sky-300/10 text-sky-100"}`}>{urls.length}/{MAX_URLS}</span>
            </div>
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              disabled={isBusy || !isRestored}
              rows={4}
              className="mt-4 w-full resize-none rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 font-mono text-sm leading-6 text-white outline-none placeholder:text-slate-600 focus:border-sky-400 disabled:opacity-60"
              placeholder={`https://example.com\nhttps://another-product.com`}
            />
            {invalid.length > 0 ? <p className="mt-2 text-xs text-rose-300">{invalid.length} invalid line{invalid.length === 1 ? "" : "s"} will be ignored until corrected.</p> : null}
            {urls.length > MAX_URLS ? <p className="mt-2 text-xs text-rose-300">Keep the batch to {MAX_URLS} URLs or fewer.</p> : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => void handleRender()} disabled={isBusy || !isRestored || !urls.some((url) => jobs[url]?.project)} className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50">
                {phase === "rendering" || phase === "zipping" ? "Rendering batch..." : urls.some((url) => jobs[url]?.video) ? "Render again" : "Render videos"}
              </button>
              <button type="button" onClick={handleClear} disabled={isBusy || !isRestored} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Clear</button>
            </div>
            <div className="mt-4 rounded-2xl border border-white/10 bg-gradient-to-br from-slate-950/80 to-slate-900/50 p-3.5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Scene order & card fields</p>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-slate-500">5 scenes</span>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-start gap-2.5 rounded-xl border border-sky-300/20 bg-sky-300/[0.06] px-2.5 py-2">
                  <div className="min-w-0"><p className="text-xs font-semibold text-sky-100">Intro Click or Fade <span className="font-normal text-slate-500">· random, first</span></p><p className="mt-0.5 text-[11px] leading-4 text-slate-400">Project name &amp; logo</p></div>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-2.5 py-2">
                  <div className="min-w-0"><p className="text-xs font-semibold text-slate-200">Audience <span className="font-normal text-fuchsia-200/70">· shuffled</span></p><p className="mt-0.5 text-[11px] leading-4 text-slate-400">Audience from site analysis</p></div>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-2.5 py-2">
                  <div className="min-w-0"><p className="text-xs font-semibold text-slate-200">Description <span className="font-normal text-fuchsia-200/70">· shuffled</span></p><p className="mt-0.5 text-[11px] leading-4 text-slate-400">Card slogan</p></div>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-2.5 py-2">
                  <div className="min-w-0"><p className="text-xs font-semibold text-slate-200">Website Scroll <span className="font-normal text-fuchsia-200/70">· shuffled</span></p><p className="mt-0.5 text-[11px] leading-4 text-slate-400">Card screenshot</p></div>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-300/20 bg-emerald-300/[0.05] px-2.5 py-2">
                  <div className="min-w-0"><p className="text-xs font-semibold text-emerald-100">URL <span className="font-normal text-slate-500">· last</span></p><p className="mt-0.5 text-[11px] leading-4 text-slate-400">Screenshot URL as domain/path</p></div>
                </div>
              </div>
              <p className="mt-2 text-[10px] leading-4 text-slate-500">Card logo appears in every scene.</p>
              {phase !== "idle" ? (
                <div className={`mt-3 border-t border-white/[0.06] pt-2 text-xs leading-5 ${phase === "error" ? "text-rose-200" : "text-slate-400"}`}>
                  <div className="flex items-center justify-between gap-3"><span className="font-medium capitalize">{phase}</span>{phase === "rendering" ? <span>{completedCount}/{urls.length} done</span> : null}</div>
                  <p className="mt-0.5">{message}</p>
                </div>
              ) : null}
            </div>
          </section>

          <section className="min-h-0 space-y-2 overflow-y-auto overscroll-contain pr-1 xl:pr-2">
            {urls.length === 0 ? <div className="flex min-h-64 items-center justify-center rounded-3xl border border-dashed border-white/10 bg-white/[0.025] p-8 text-center text-sm text-slate-500">Analyzed projects and rendered videos will appear here.</div> : null}
            {urls.map((url, index) => {
              const job = jobs[url];
              const project = job?.project;
              const statusText = job?.status === "analyzing" ? "Analyzing site" : job?.status === "ready" ? "Ready to render" : job?.status === "rendering" ? `${Math.round((job.progress ?? 0) * 100)}% · ${job.renderStage ?? "Rendering"}` : job?.status === "done" ? "Video ready" : job?.status === "error" ? "Error" : "Waiting";
              return (
                <article key={url} className="overflow-hidden rounded-2xl border border-white/10 bg-slate-950/55">
                  <div className="flex items-center gap-2.5 border-b border-white/10 px-3 py-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-300/10 text-[11px] font-bold text-sky-200">{index + 1}</span>
                    <div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold text-white">{project?.projectName || new URL(url).hostname}</h3><p className="truncate text-xs text-slate-500">{url}</p></div>
                    <span className={`shrink-0 text-xs ${job?.status === "error" ? "text-rose-300" : job?.status === "done" ? "text-emerald-300" : "text-slate-400"}`}>{statusText}</span>
                  </div>
                  {project ? (
                    <div className="grid gap-3 p-3 md:grid-cols-[76px_minmax(0,1fr)]">
                      <div className="flex flex-col gap-1.5">
                        <label title="Click to replace logo" className={`flex h-16 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/[0.04] p-2 ${isBusy || uploadingLogoUrl === url ? "pointer-events-none opacity-60" : "hover:border-sky-300/40"}`}>
                          {project.logoImageUrl ? <img src={project.logoImageUrl} alt={`${project.projectName} logo — click to replace`} className="max-h-full max-w-full object-contain" /> : <span className="text-center text-xs text-slate-500">Click to upload logo</span>}
                          <input type="file" accept="image/*" className="sr-only" disabled={isBusy || uploadingLogoUrl === url} onChange={async (event) => { await handleLogoUpload(url, event.target.files?.[0] ?? null); event.target.value = ""; }} />
                        </label>
                        <label className={`inline-flex cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] px-1.5 py-1 text-[10px] font-semibold text-slate-200 transition hover:bg-white/10 ${isBusy || uploadingLogoUrl === url ? "pointer-events-none opacity-50" : ""}`}>
                          {uploadingLogoUrl === url ? "Uploading..." : "Replace"}
                          <input type="file" accept="image/*" className="sr-only" disabled={isBusy || uploadingLogoUrl === url} onChange={async (event) => { await handleLogoUpload(url, event.target.files?.[0] ?? null); event.target.value = ""; }} />
                        </label>
                      </div>
                      <div className="min-w-0">
                        {job.status === "rendering" || job.status === "done" ? (
                          <div className="mb-2">
                            <div className="mb-1 flex items-center justify-between gap-3 text-[11px] text-slate-400">
                              <span>{job.status === "done" ? "Video ready" : job.renderStage === "encoding" ? "Encoding video" : job.renderStage === "finalizing" ? "Finalizing video" : "Rendering video in browser"}</span>
                              <span>{Math.round((job.progress ?? 0) * 100)}%</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                              <div className={`h-full rounded-full transition-[width] duration-300 ${job.status === "done" ? "bg-emerald-300" : "bg-sky-400"}`} style={{ width: `${Math.round((job.progress ?? 0) * 100)}%` }} />
                            </div>
                          </div>
                        ) : null}
                        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.55fr)_minmax(190px,1fr)]">
                        <div className="min-w-0">
                        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
                          <label className="block">
                            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Project name</span>
                            <input
                              value={project.projectName}
                              onChange={(event) => updateProject(url, { projectName: event.target.value })}
                              disabled={isBusy || uploadingLogoUrl === url}
                              className="mt-1 w-full rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1.5 text-sm text-white outline-none focus:border-sky-400 disabled:opacity-60"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Slogan</span>
                            <input
                              value={project.slogan}
                              onChange={(event) => updateProject(url, { slogan: event.target.value })}
                              disabled={isBusy || uploadingLogoUrl === url}
                              className="mt-1 w-full rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1.5 text-sm text-white outline-none focus:border-sky-400 disabled:opacity-60"
                            />
                          </label>
                        </div>
                        {job.error ? <p className="mt-1.5 text-xs text-rose-300">{job.error}</p> : null}
                        <label className="mt-2 block">
                          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">Website screenshot URL</span>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            <input
                              value={project.screenshotSourceUrl || project.url}
                              onChange={(event) => updateProject(url, { screenshotSourceUrl: event.target.value })}
                              disabled={isBusy}
                              className="min-w-[180px] flex-1 rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-400 disabled:opacity-60"
                            />
                            <button
                              type="button"
                              onClick={() => void handleCaptureScreenshot(url)}
                              disabled={isBusy || !project.screenshotSourceUrl?.trim() && !project.url}
                              className="shrink-0 rounded-lg border border-sky-300/20 bg-sky-300/10 px-2.5 py-1.5 text-[11px] font-semibold text-sky-100 hover:bg-sky-300/15 disabled:cursor-wait disabled:opacity-50"
                            >
                              {capturingScreenshotUrl === url ? "Capturing..." : "Capture again"}
                            </button>
                            <label className={`inline-flex cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/10 ${isBusy ? "pointer-events-none opacity-50" : ""}`}>
                              {uploadingScreenshotUrl === url ? "Loading..." : "Upload screenshot"}
                              <input
                                type="file"
                                accept="image/*"
                                className="sr-only"
                                disabled={isBusy}
                                onChange={async (event) => {
                                  await handleScreenshotUpload(url, event.target.files?.[0] ?? null);
                                  event.target.value = "";
                                }}
                              />
                            </label>
                          </div>
                        </label>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {job.video ? <a href={job.video.href} download={job.video.fileName} className="rounded-lg border border-emerald-300/25 bg-emerald-300/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-300/15">Download video</a> : null}
                        </div>
                        </div>
                        <div className="min-w-0">
                          {project.screenshotImageUrl ? (
                            <img src={project.screenshotImageUrl} alt={`Screenshot of ${project.projectName}`} className="h-full min-h-36 max-h-56 w-full rounded-lg border border-white/10 object-cover object-top" />
                          ) : (
                            <p className="flex min-h-36 h-full items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] p-3 text-center text-xs text-amber-200">Website screenshot could not be captured.</p>
                          )}
                        </div>
                        </div>
                      </div>
                    </div>
                  ) : job?.error ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <p className="min-w-0 flex-1 text-sm text-rose-200">{job.error}</p>
                      <button type="button" disabled={isBusy} onClick={() => setJobs((current) => ({ ...current, [url]: { ...current[url], status: "queued", error: undefined } }))} className="rounded-lg border border-rose-300/25 bg-rose-300/10 px-3 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-300/15 disabled:opacity-50">Retry analysis</button>
                    </div>
                  ) : <p className="p-4 text-xs text-slate-500">Waiting for automatic analysis.</p>}
                </article>
              );
            })}
          </section>
        </div>
      </div>
    </main>
  );
}
