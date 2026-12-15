const listeners = new Set<() => void>();
let playbackTime = 0;

export function getPreviewPlaybackTime() {
  return playbackTime;
}

export function setPreviewPlaybackTime(nextTime: number) {
  if (playbackTime === nextTime) return;
  playbackTime = nextTime;
  listeners.forEach((listener) => listener());
}

export function subscribeToPreviewPlaybackTime(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
