const clamp = (value: number) => Math.min(1, Math.max(0, value));
const segment = (progress: number, from: number, to: number) => clamp((progress - from) / (to - from));
const lerp = (start: number, end: number, amount: number) => start + (end - start) * amount;
const easeOut = (progress: number) => 1 - Math.pow(1 - progress, 3);

export const INTRO_CLICK_AT = 0.32;

export function getIntroClickCursor(progress: number) {
  const arrive = easeOut(segment(progress, 0, 0.28));
  const leave = easeOut(segment(progress, 0.37, 0.52));

  return {
    x: lerp(lerp(1100, 660, arrive), 1050, leave),
    y: lerp(lerp(650, 380, arrive), 660, leave),
    scale: 1 - 0.25 * Math.sin(Math.PI * segment(progress, 0.28, 0.36)),
    opacity: 1 - leave,
  };
}

export function getIntroClickRipple(progress: number) {
  const amount = segment(progress, INTRO_CLICK_AT, 0.52);
  return {
    radius: lerp(60, 300, easeOut(amount)),
    opacity: amount > 0 && amount < 1 ? 1 - amount : 0,
  };
}

export function getIntroClickLogoScale(progress: number) {
  const press = Math.sin(Math.PI * segment(progress, 0.3, 0.36));
  const bounce = Math.sin(Math.PI * segment(progress, 0.36, 0.46));
  return 1 - 0.15 * press + 0.1 * bounce;
}

export const getIntroClickLogoShift = (progress: number) => easeOut(segment(progress, 0.44, 0.6));
export const getIntroClickNameProgress = (progress: number) => easeOut(segment(progress, 0.5, 0.68));
export const getIntroClickCircleRadius = (progress: number) => lerp(0, 760, easeOut(segment(progress, 0.34, 0.6)));
