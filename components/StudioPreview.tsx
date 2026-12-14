"use client";

import Link from "next/link";
import { useRef, useState, type CSSProperties } from "react";

import { ExpressCreateModal } from "@/components/ExpressCreateModal";
import { SceneStage } from "@/components/SceneStage";
import { fileToStoredUrl } from "@/lib/imageUpload";
import { getTransitionFrameMotion } from "@/lib/sceneTransitions";
import {
  type ExportProfile,
  type ExportSettings,
  type Scene,
  type TemplatePreset,
  type TransitionType,
} from "@/store/useStore";

type StudioPreviewProps = {
  projectId: string | null;
  projectName: string;
  isAnnouncementWorkspace: boolean;
  isPremium: boolean;
  settings: ExportSettings;
  scene: Scene | null;
  backgroundColor: string;
  accentColor: string;
  textColor: string;
  preset: TemplatePreset;
  profile: ExportProfile;
  sceneProgress: number;
  transitionScene: Scene | null;
  transitionProgress: number;
  isPlaying: boolean;
  currentTime: number;
  totalDuration: number;
  isExporting: boolean;
  exportProgress: number;
  downloadUrl: string | null;
  downloadFileName: string;
  sourceUrl: string;
  expressCreatePrompt: string;
  isGeneratingFromUrl: boolean;
  cloudStatus: string | null;
  isCloudBusy: boolean;
  isImageUploading: boolean;
  imageUploadLabel: string | null;
  onProjectNameChange: (value: string) => void;
  onSourceUrlChange: (value: string) => void;
  onExpressCreatePromptChange: (value: string) => void;
  onUpdateSettings: (updates: Partial<ExportSettings>) => void;
  onGenerateFromUrl: () => void;
  onExpressCreate: () => void;
  onSaveProject: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onExport: () => void;
  onTogglePlayback: () => void;
  onSeekTime: (time: number) => void;
  onUpdateScene: (id: string, updates: Partial<Omit<Scene, "id" | "type">>) => void;
  onImageUploadStart: (label: string) => void;
  onImageUploadEnd: () => void;
};

function formatPlaybackTime(totalSeconds: number) {
  const safeSeconds = Math.max(0, totalSeconds);
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  const secondsText = seconds.toFixed(1).padStart(hours > 0 || minutes > 0 ? 4 : 0, "0");

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${secondsText}`;
  }

  if (minutes > 0) {
    return `${minutes}:${secondsText}`;
  }

  return `${seconds.toFixed(1)}s`;
}

export function StudioPreview({
  projectId,
  projectName,
  isAnnouncementWorkspace,
  isPremium,
  settings,
  scene,
  backgroundColor,
  accentColor,
  textColor,
  preset,
  profile,
  sceneProgress,
  transitionScene,
  transitionProgress,
  isPlaying,
  currentTime,
  totalDuration,
  isExporting,
  exportProgress,
  downloadUrl,
  downloadFileName,
  sourceUrl,
  expressCreatePrompt,
  isGeneratingFromUrl,
  cloudStatus,
  isCloudBusy,
  isImageUploading,
  imageUploadLabel,
  onProjectNameChange,
  onSourceUrlChange,
  onExpressCreatePromptChange,
  onUpdateSettings,
  onGenerateFromUrl,
  onExpressCreate,
  onSaveProject,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onExport,
  onTogglePlayback,
  onSeekTime,
  onUpdateScene,
  onImageUploadStart,
  onImageUploadEnd,
}: StudioPreviewProps) {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const highlightInputRef = useRef<HTMLInputElement>(null);
  const authorInputRef = useRef<HTMLInputElement>(null);
  const [isExpressCreateModalOpen, setIsExpressCreateModalOpen] = useState(false);
  const hasScene = Boolean(scene);
  const isTransitioning = Boolean(scene && transitionScene && transitionProgress > 0);
  const shouldRenderPreviewAtFullScale = scene?.type === "announcement-hero" || scene?.type === "split-slogan";
  const playbackProgress = totalDuration > 0 ? Math.min(1, Math.max(0, currentTime / totalDuration)) : 0;

  void projectId;
  void cloudStatus;

  const applyImageUpload = async (field: "logoImageUrl" | "websiteImageUrl" | "authorImageUrl", file: File | null) => {
    if (!file || !scene) return;
    onImageUploadStart(
      field === "logoImageUrl" ? "Uploading logo..." : field === "websiteImageUrl" ? "Uploading screenshot..." : "Uploading author media...",
    );
    try {
      const imageUrl = await fileToStoredUrl(file, settings.resolution, profile);
      onUpdateScene(scene.id, { [field]: imageUrl });
    } finally {
      onImageUploadEnd();
    }
  };

  const getTransitionLayerStyle = (type: TransitionType, phase: "current" | "next", progress: number): CSSProperties => {
    const motion = getTransitionFrameMotion(type, progress, 100, 100);
    const x = phase === "current" ? motion.currentX : motion.nextX;
    const y = phase === "current" ? motion.currentY : motion.nextY;
    const scale = phase === "current" ? motion.currentScale : motion.nextScale;
    const opacity = phase === "current" ? motion.currentOpacity : motion.nextOpacity;
    return {
      transform: `translate(${x}%, ${y}%) scale(${scale})`,
      opacity,
    };
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col border-b border-white/10">
      <div className="border-b border-white/10 px-3 py-3 sm:px-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between xl:gap-6">
          <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto_auto_auto] items-center gap-2 xl:flex xl:flex-[0_1_auto] xl:flex-nowrap xl:gap-3">
            <Link
              href="/projects"
              aria-label="Open projects"
              className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-slate-200 transition hover:bg-white/[0.08] sm:rounded-2xl"
            >
              <span className="grid grid-cols-2 gap-1" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-[2px] bg-current" />
                <span className="h-2.5 w-2.5 rounded-[2px] bg-current" />
                <span className="h-2.5 w-2.5 rounded-[2px] bg-current" />
                <span className="h-2.5 w-2.5 rounded-[2px] bg-current" />
              </span>
            </Link>
            <input
              value={projectName}
              onChange={(event) => onProjectNameChange(event.target.value)}
              className="min-w-0 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm font-medium text-white outline-none placeholder:text-slate-500 focus:border-sky-400 xl:w-[175px] xl:flex-none"
              placeholder="Project name"
            />
            <button
              type="button"
              onClick={onSaveProject}
              disabled={isCloudBusy}
              className="shrink-0 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-medium text-white transition hover:bg-white/[0.08] disabled:opacity-60"
            >
              {isCloudBusy ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white transition hover:bg-white/[0.08] disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 14 4 9l5-5" />
                <path d="M4 9h9a6 6 0 1 1 0 12h-2" />
              </svg>
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label="Redo"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white transition hover:bg-white/[0.08] disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 14 20 9l-5-5" />
                <path d="M20 9h-9a6 6 0 1 0 0 12h2" />
              </svg>
            </button>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2 xl:flex-[0_0_auto] xl:flex-nowrap xl:justify-center">
            {isAnnouncementWorkspace ? (
              <button
                type="button"
                onClick={() => setIsExpressCreateModalOpen(true)}
                className="rounded-xl border border-emerald-400/25 bg-emerald-400/12 px-3.5 py-2 text-sm font-medium text-emerald-200 transition hover:bg-emerald-400/18"
              >
                Express Create
              </button>
            ) : (
              <>
                <input
                  value={sourceUrl}
                  onChange={(event) => onSourceUrlChange(event.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm text-white outline-none placeholder:text-slate-500 focus:border-sky-400 sm:min-w-[190px] xl:w-[230px] xl:flex-none"
                  placeholder="Paste website URL"
                />
                <button
                  type="button"
                  onClick={onGenerateFromUrl}
                  disabled={isGeneratingFromUrl || !isPremium}
                  title={!isPremium ? "Premium only" : undefined}
                  aria-label={isGeneratingFromUrl ? "Generating" : "Generate from URL"}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-400/25 bg-sky-400/12 text-sky-200 transition hover:bg-sky-400/18 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isGeneratingFromUrl ? (
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-sky-200/30 border-t-sky-200" aria-hidden="true" />
                  ) : (
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                      <path d="M8.6 6.8c0-.9 1-1.46 1.78-.98l7.02 4.37c.73.45.73 1.52 0 1.98l-7.02 4.37c-.78.48-1.78-.08-1.78-.98V6.8Z" />
                    </svg>
                  )}
                </button>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-start xl:flex-[0_1_auto] xl:flex-nowrap xl:justify-end">
            <span className="col-span-2 self-center text-xs font-medium text-slate-400 sm:col-span-1">This device</span>
            {downloadUrl ? (
              <a
                href={downloadUrl}
                download={downloadFileName}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/30 bg-white px-3 py-2 text-sm font-medium text-slate-950 transition hover:bg-slate-100 sm:w-[116px]"
              >
                <span aria-hidden="true" className="text-base leading-none">
                  ↓
                </span>
                <span>Download</span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-medium text-slate-500 sm:w-[116px]"
              >
                <span aria-hidden="true" className="text-base leading-none">
                  ↓
                </span>
                <span>Download</span>
              </button>
            )}

            <button
              type="button"
              onClick={onExport}
              disabled={isExporting || !hasScene}
              className="w-full whitespace-nowrap rounded-xl bg-sky-400 px-3 py-2 text-center text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-70 sm:w-[136px]"
            >
              {isExporting ? `Exporting ${Math.round(exportProgress * 100)}%` : "Export"}
            </button>
          </div>
        </div>
        {isImageUploading ? (
          <div className="mt-3">
            <div className="flex items-center justify-between gap-3 text-xs text-slate-400">
              <span>{imageUploadLabel ?? "Uploading image..."}</span>
              <span className="uppercase tracking-[0.18em] text-sky-300">Working</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/8">
              <div className="relative h-full w-full overflow-hidden rounded-full bg-white/10">
                <div className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-sky-400 shadow-[0_0_24px_rgba(56,189,248,0.45)] [animation:upload-slide_1.1s_linear_infinite]" />
              </div>
            </div>
            <style jsx>{`
              @keyframes upload-slide {
                0% { transform: translateX(-120%); }
                100% { transform: translateX(360%); }
              }
            `}</style>
          </div>
        ) : null}
      </div>

      {isAnnouncementWorkspace ? (
        <ExpressCreateModal
          isOpen={isExpressCreateModalOpen}
          value={expressCreatePrompt}
          isBusy={isCloudBusy}
          onChange={onExpressCreatePromptChange}
          onClose={() => setIsExpressCreateModalOpen(false)}
          onSubmit={() => {
            onExpressCreate();
            setIsExpressCreateModalOpen(false);
          }}
        />
      ) : null}

      <div className="flex min-h-0 flex-1 items-center justify-center p-2 sm:p-0">
        <input
          ref={logoInputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={async (event) => {
            await applyImageUpload("logoImageUrl", event.target.files?.[0] ?? null);
            event.target.value = "";
          }}
        />
        <input
          ref={highlightInputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={async (event) => {
            await applyImageUpload("websiteImageUrl", event.target.files?.[0] ?? null);
            event.target.value = "";
          }}
        />
        <input
          ref={authorInputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={async (event) => {
            await applyImageUpload("authorImageUrl", event.target.files?.[0] ?? null);
            event.target.value = "";
          }}
        />
        <div className="flex w-full max-w-6xl flex-col rounded-[20px] border border-white/10 bg-slate-950 shadow-[0_16px_40px_rgba(2,6,23,0.45)] sm:rounded-[28px] xl:h-full">
          <div className="flex min-h-[220px] flex-1 items-center justify-center overflow-hidden bg-black sm:min-h-[320px] xl:min-h-0">
            <div className="relative aspect-video w-full max-w-full overflow-hidden bg-black xl:h-full xl:max-h-full">
              {scene ? (
                <div className={`absolute inset-0 origin-center ${shouldRenderPreviewAtFullScale ? "scale-100" : "scale-[0.94]"}`}>
                  {isTransitioning && transitionScene ? (
                    <>
                      <div className="absolute inset-0" style={getTransitionLayerStyle(scene.transition, "current", transitionProgress)}>
                        <div className="absolute inset-0">
                          <SceneStage
                            scene={scene}
                            backgroundColor={backgroundColor}
                            accentColor={accentColor}
                            textColor={textColor}
                            fontChoice={settings.fontChoice}
                            preset={preset}
                            performanceMode="light"
                            renderLayer="background"
                            progress={sceneProgress}
                            uploadResolution={settings.resolution}
                            uploadProfile={profile}
                          />
                        </div>
                        <div className="absolute inset-0">
                          <SceneStage
                            scene={scene}
                            backgroundColor={backgroundColor}
                            accentColor={accentColor}
                            textColor={textColor}
                            fontChoice={settings.fontChoice}
                            preset={preset}
                            performanceMode="light"
                            renderLayer="content"
                            progress={1}
                            uploadResolution={settings.resolution}
                            uploadProfile={profile}
                          />
                        </div>
                      </div>
                      <div className="absolute inset-0" style={getTransitionLayerStyle(scene.transition, "next", transitionProgress)}>
                        <div className="absolute inset-0">
                          <SceneStage
                            scene={transitionScene}
                            backgroundColor={backgroundColor}
                            accentColor={accentColor}
                            textColor={textColor}
                            fontChoice={settings.fontChoice}
                            preset={preset}
                            performanceMode="light"
                            renderLayer="background"
                            progress={transitionProgress}
                            uploadResolution={settings.resolution}
                            uploadProfile={profile}
                          />
                        </div>
                        <div className="absolute inset-0">
                          <SceneStage
                            scene={transitionScene}
                            backgroundColor={backgroundColor}
                            accentColor={accentColor}
                            textColor={textColor}
                            fontChoice={settings.fontChoice}
                            preset={preset}
                            performanceMode="light"
                            renderLayer="content"
                            progress={0}
                            uploadResolution={settings.resolution}
                            uploadProfile={profile}
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="absolute inset-0">
                        <SceneStage
                          scene={scene}
                          backgroundColor={backgroundColor}
                          accentColor={accentColor}
                          textColor={textColor}
                          fontChoice={settings.fontChoice}
                          preset={preset}
                          performanceMode="light"
                          renderLayer="background"
                          progress={sceneProgress}
                          uploadResolution={settings.resolution}
                          uploadProfile={profile}
                        />
                      </div>
                      <div className="absolute inset-0">
                        <SceneStage
                          scene={scene}
                          backgroundColor={backgroundColor}
                          accentColor={accentColor}
                          textColor={textColor}
                          fontChoice={settings.fontChoice}
                          preset={preset}
                          performanceMode="light"
                          renderLayer="content"
                          progress={sceneProgress}
                          editable={!isPlaying}
                          onSceneChange={(updates) => onUpdateScene(scene.id, updates)}
                          onRequestLogoUpload={() => logoInputRef.current?.click()}
                          onRequestHighlightUpload={() => highlightInputRef.current?.click()}
                          onRequestAuthorUpload={() => authorInputRef.current?.click()}
                          uploadResolution={settings.resolution}
                          uploadProfile={profile}
                        />
                      </div>
                    </>
                  )}
                  {isPlaying ? (
                    <button
                      type="button"
                      onClick={onTogglePlayback}
                      className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-lg font-semibold text-slate-900 shadow-lg transition hover:scale-105"
                    >
                      II
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="flex h-full items-center justify-center px-8 text-center">
                  <div className="max-w-md">
                    <p className="text-xs uppercase tracking-[0.28em] text-sky-300">Announcement draft</p>
                    <h3 className="mt-3 text-3xl font-semibold tracking-[-0.05em] text-white">Empty editor, ready for your first scene.</h3>
                    <p className="mt-4 text-sm leading-7 text-slate-400">
                      This video starts blank on purpose. Add a scene from the timeline below or use Express Create to build slogan scenes from pasted lines.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="mt-2 flex shrink-0 items-center gap-2 px-2 pb-2 sm:gap-3 sm:px-0 sm:pb-0">
            <button
              type="button"
              onClick={onTogglePlayback}
              disabled={!hasScene}
              aria-label={isPlaying ? "Pause" : "Play"}
              title={isPlaying ? "Pause" : "Play"}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-800 p-0 text-white transition hover:bg-slate-700 disabled:opacity-50"
            >
              {isPlaying ? (
                <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 fill-current">
                  <path d="M5 4h3.5v12H5zM11.5 4H15v12h-3.5z" />
                </svg>
              ) : (
                <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 fill-current">
                  <path d="M5.5 3.8a1 1 0 0 1 1.52-.85l9.15 5.7a1.6 1.6 0 0 1 0 2.7l-9.15 5.7a1 1 0 0 1-1.52-.85z" />
                </svg>
              )}
            </button>
            <div className="flex-1">
              <div
                role="slider"
                aria-label="Playback position"
                aria-valuemin={0}
                aria-valuemax={totalDuration}
                aria-valuenow={currentTime}
                aria-valuetext={`${formatPlaybackTime(currentTime)} of ${formatPlaybackTime(totalDuration)}`}
                tabIndex={hasScene ? 0 : -1}
                onClick={(event) => {
                  const bounds = event.currentTarget.getBoundingClientRect();
                  if (bounds.width <= 0) return;
                  const progress = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
                  onSeekTime(progress * totalDuration);
                }}
                onKeyDown={(event) => {
                  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                    event.preventDefault();
                    onSeekTime(currentTime + (event.key === "ArrowLeft" ? -1 : 1));
                  } else if (event.key === "Home") {
                    event.preventDefault();
                    onSeekTime(0);
                  } else if (event.key === "End") {
                    event.preventDefault();
                    onSeekTime(totalDuration);
                  }
                }}
                className="h-2 cursor-pointer overflow-hidden rounded-full bg-slate-700 outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              >
                <div
                  className="h-full origin-left rounded-full bg-sky-400"
                  style={{ transform: `scaleX(${playbackProgress})` }}
                />
              </div>
            </div>
            <div className="shrink-0 text-xs text-slate-300 sm:text-sm">
              {formatPlaybackTime(currentTime)} / {formatPlaybackTime(totalDuration)}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
