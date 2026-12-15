import type { ExportSettings, SceneTrack } from "@/lib/sceneDefinitions";

export type ExpressRenderProject = {
  sourceUrl: string;
  projectName: string;
  slogan: string;
  logoImageUrl: string;
  sceneTrack: SceneTrack;
  exportSettings: ExportSettings;
};

export type ExpressRenderProgress = {
  phase: "idle" | "queued" | "scraping" | "rendering" | "zipping" | "done" | "error" | "cancelled";
  current: number;
  total: number;
  completed: number;
  currentUrl: string | null;
  currentFileName: string | null;
  message: string;
};

export type ExpressRenderCheckpoint = {
  id: string;
  state: "running" | "done" | "error" | "cancelled";
  projects: ExpressRenderProject[];
  nextProjectIndex: number;
  progress: ExpressRenderProgress;
  renderStage: "preparing" | "rendering" | "encoding" | "finalizing" | "complete" | "cancelled" | "error";
  currentVideoProgress: number;
  error: string | null;
  archive?: Blob;
  updatedAt: number;
};

export type ExpressRenderVideoCheckpoint = {
  key: string;
  jobId: string;
  projectIndex: number;
  name: string;
  blob: Blob;
};

const DATABASE_NAME = "cliplab-express-render";
const DATABASE_VERSION = 1;
const CHECKPOINT_STORE = "checkpoint";
const VIDEO_STORE = "videos";
const ACTIVE_CHECKPOINT_KEY = "active";

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(CHECKPOINT_STORE)) database.createObjectStore(CHECKPOINT_STORE);
      if (!database.objectStoreNames.contains(VIDEO_STORE)) database.createObjectStore(VIDEO_STORE, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open render checkpoint storage."));
  });
}

export async function saveExpressRenderCheckpoint(checkpoint: ExpressRenderCheckpoint) {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(CHECKPOINT_STORE, "readwrite");
    transaction.objectStore(CHECKPOINT_STORE).put(checkpoint, ACTIVE_CHECKPOINT_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save render checkpoint."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Render checkpoint save was aborted."));
  });
  database.close();
}

export async function loadExpressRenderCheckpoint() {
  const database = await openDatabase();
  const checkpoint = await new Promise<ExpressRenderCheckpoint | undefined>((resolve, reject) => {
    const request = database.transaction(CHECKPOINT_STORE, "readonly").objectStore(CHECKPOINT_STORE).get(ACTIVE_CHECKPOINT_KEY);
    request.onsuccess = () => resolve(request.result as ExpressRenderCheckpoint | undefined);
    request.onerror = () => reject(request.error ?? new Error("Could not read render checkpoint."));
  });
  database.close();
  return checkpoint ?? null;
}

export async function saveExpressRenderVideo(video: ExpressRenderVideoCheckpoint) {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(VIDEO_STORE, "readwrite");
    transaction.objectStore(VIDEO_STORE).put(video);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save a rendered video checkpoint."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Rendered video checkpoint save was aborted."));
  });
  database.close();
}

export async function loadExpressRenderVideos(jobId: string) {
  const database = await openDatabase();
  const videos = await new Promise<ExpressRenderVideoCheckpoint[]>((resolve, reject) => {
    const request = database.transaction(VIDEO_STORE, "readonly").objectStore(VIDEO_STORE).getAll();
    request.onsuccess = () => resolve((request.result as ExpressRenderVideoCheckpoint[]).filter((video) => video.jobId === jobId));
    request.onerror = () => reject(request.error ?? new Error("Could not read rendered video checkpoints."));
  });
  database.close();
  return videos.sort((left, right) => left.projectIndex - right.projectIndex);
}

export async function clearExpressRenderCheckpoints() {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction([CHECKPOINT_STORE, VIDEO_STORE], "readwrite");
    transaction.objectStore(CHECKPOINT_STORE).delete(ACTIVE_CHECKPOINT_KEY);
    const videos = transaction.objectStore(VIDEO_STORE);
    const request = videos.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      cursor.delete();
      cursor.continue();
    };
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not clear render checkpoints."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Render checkpoint cleanup was aborted."));
  });
  database.close();
}
