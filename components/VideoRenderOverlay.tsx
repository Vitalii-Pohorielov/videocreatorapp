"use client";

import { useEffect, useRef } from "react";

import type { VideoExportStage } from "@/lib/ffmpeg";

type OverlayStage = VideoExportStage | "error";

type VideoRenderOverlayProps = {
  isOpen: boolean;
  stage: OverlayStage;
  progress: number;
  detail?: string | null;
  isCancelling?: boolean;
  downloadUrl?: string | null;
  downloadFileName?: string;
  onCancelRender?: () => void;
  onClose?: () => void;
};

const stages: Array<{ id: VideoExportStage; label: string }> = [
  { id: "preparing", label: "Preparing scenes" },
  { id: "rendering", label: "Rendering frames" },
  { id: "encoding", label: "Encoding video" },
  { id: "finalizing", label: "Finalizing export" },
];

const stageStatusLabels = {
  current: "In progress",
  pending: "Pending",
} as const;

export function VideoRenderOverlay({
  isOpen,
  stage,
  progress,
  detail,
  isCancelling = false,
  downloadUrl,
  downloadFileName = "video-project.mp4",
  onCancelRender,
  onClose,
}: VideoRenderOverlayProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const isFinished = stage === "complete" || stage === "error" || stage === "cancelled";
  const currentStageIndex = stages.findIndex(({ id }) => id === stage);
  const percent = Math.max(0, Math.min(100, Math.round(progress * 100)));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();

    return () => {
      if (dialog.open) dialog.close();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="video-render-title"
      aria-describedby={isFinished ? "video-render-description" : undefined}
      onCancel={(event) => event.preventDefault()}
      className="fixed inset-0 m-auto max-h-[90vh] w-[min(92vw,720px)] overflow-y-auto rounded-[28px] border border-white/10 bg-slate-950/95 p-0 text-slate-100 shadow-[0_30px_100px_rgba(0,0,0,0.7)] backdrop:bg-slate-950/50 backdrop:backdrop-blur-md"
    >
      <div className="p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <div className={`flex h-16 w-16 shrink-0 items-center justify-center ${stage === "error" ? "rounded-2xl bg-rose-400/15 text-rose-300" : stage === "complete" ? "rounded-2xl bg-emerald-400/15 text-emerald-300" : stage === "cancelled" ? "text-slate-300" : ""}`}>
            {stage === "complete" ? (
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6 fill-none stroke-current" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="m5 12 4 4L19 6" />
              </svg>
            ) : stage === "error" ? (
              <span aria-hidden="true" className="text-xl font-semibold">!</span>
            ) : stage === "cancelled" ? (
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7 fill-none stroke-current" strokeWidth="2" strokeLinecap="round">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            ) : (
              <img
                src="/lottie/Video%20Editing.svg"
                alt="Video editing in progress"
                className="h-full w-full object-contain"
              />
            )}
          </div>
          <div className="mt-3">
            <h2 id="video-render-title" className="text-2xl font-semibold tracking-[-0.04em] text-white">
              {stage === "complete"
                ? "Export ready"
                : stage === "error"
                  ? "Export stopped"
                  : stage === "cancelled"
                    ? "Render cancelled"
                    : stage === "preparing"
                      ? "Preparing your video"
                      : stage === "rendering"
                        ? "Rendering your video"
                        : stage === "encoding"
                          ? "Encoding your video"
                          : "Finalizing your export"}
            </h2>
            {isFinished ? (
              <p id="video-render-description" className="mt-2 text-sm leading-6 text-slate-300">
                {stage === "complete"
                  ? "Your export is ready to download."
                  : stage === "cancelled"
                    ? "The render was cancelled."
                    : detail || "The export could not be completed. Close this window and try again."}
              </p>
            ) : null}
          </div>
        </div>

        {stage === "error" || stage === "cancelled" ? null : (
          <div className="mt-7 space-y-2" aria-live="polite" aria-atomic="true">
            {stages.map((item, index) => {
              const status = stage === "complete" || index < currentStageIndex
                ? "complete"
                : index === currentStageIndex
                  ? "current"
                  : "pending";

              return (
                <div key={item.id} className="flex items-center justify-between gap-4 py-2.5">
                  <span className={`text-sm ${status === "pending" ? "text-slate-500" : "text-slate-200"}`}>{item.label}</span>
                  {status === "complete" ? (
                    <svg aria-label="Completed" role="img" viewBox="0 0 20 20" className="h-4 w-4 shrink-0 fill-none stroke-emerald-400" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m4 10 4 4 8-8" />
                    </svg>
                  ) : (
                    <span className={`text-xs font-medium ${status === "current" ? "text-sky-300" : "text-slate-500"}`}>
                      {stageStatusLabels[status]}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {stage !== "error" && stage !== "cancelled" ? (
          <div className="mt-6">
            <div className="flex items-center justify-between gap-4 text-xs text-slate-400">
              <span>{stage === "preparing" ? "Preparing scenes and loading the video engine" : stage === "rendering" ? "Rendering frames" : stage === "encoding" ? "Encoding video" : stage === "finalizing" ? "Preparing the download" : "Export ready"}</span>
              {stage !== "preparing" && stage !== "finalizing" ? <span>{percent}%</span> : null}
            </div>
            <progress
              aria-label="Video export progress"
              max={100}
              value={stage === "preparing" || stage === "finalizing" ? undefined : stage === "complete" ? 100 : percent}
              className="video-render-progress mt-2 block h-2 w-full overflow-hidden rounded-full"
            />
          </div>
        ) : null}

        {!isFinished && onCancelRender ? (
          <button
            type="button"
            disabled={isCancelling}
            onClick={onCancelRender}
            className="mt-7 w-full rounded-xl border border-rose-300/25 bg-rose-400/10 px-4 py-3 text-sm font-semibold text-rose-200 transition hover:bg-rose-400/15 disabled:cursor-wait disabled:opacity-60"
          >
            {isCancelling ? "Cancelling render..." : "Cancel render"}
          </button>
        ) : null}

        {isFinished ? (
          stage === "complete" && downloadUrl ? (
            <a
              href={downloadUrl}
              download={downloadFileName}
              autoFocus
              onClick={onClose}
              className="mt-7 flex w-full items-center justify-center rounded-xl bg-sky-400 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-300"
            >
              Download
            </a>
          ) : (
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className="mt-7 w-full rounded-xl bg-sky-400 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-300"
            >
              Close
            </button>
          )
        ) : null}
      </div>
      <style jsx>{`
        .video-render-progress {
          appearance: none;
          border: 0;
          background: rgba(255, 255, 255, 0.1);
          color: #38bdf8;
        }
        .video-render-progress::-webkit-progress-bar {
          background: rgba(255, 255, 255, 0.1);
          border-radius: 9999px;
        }
        .video-render-progress::-webkit-progress-value {
          background: #38bdf8;
          border-radius: 9999px;
          transition: width 200ms ease;
        }
        .video-render-progress::-moz-progress-bar {
          background: #38bdf8;
          border-radius: 9999px;
        }
        .video-render-progress:not([value])::-webkit-progress-value {
          width: 35%;
          animation: render-indeterminate 1.4s ease-in-out infinite;
        }
        @keyframes render-indeterminate {
          from { transform: translateX(-110%); }
          to { transform: translateX(310%); }
        }
      `}</style>
    </dialog>
  );
}
