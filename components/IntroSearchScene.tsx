"use client";

import { useId } from "react";

type IntroSearchSceneProps = {
  progress: number;
  title: string;
  logoImageUrl: string;
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  fontFamily: string;
};

const segment = (progress: number, start: number, end: number) => Math.min(1, Math.max(0, (progress - start) / (end - start)));
const easeOut = (progress: number) => 1 - Math.pow(1 - progress, 3);

export function IntroSearchScene({
  progress,
  title,
  logoImageUrl,
  backgroundColor,
  textColor,
  accentColor,
  fontFamily,
}: IntroSearchSceneProps) {
  const clipId = useId().replace(/:/g, "");
  const safeProgress = Math.min(1, Math.max(0, progress));
  const chars = Array.from(title);
  const typed = chars.slice(0, Math.round(segment(safeProgress, 0.08, 0.42) * chars.length)).join("");
  const caretVisible = safeProgress < 0.48 && Math.floor(safeProgress * 16) % 2 === 0;
  const press = 1 - 0.05 * Math.sin(Math.PI * segment(safeProgress, 0.46, 0.54));
  const barOut = segment(safeProgress, 0.52, 0.62);
  const result = easeOut(segment(safeProgress, 0.58, 0.74));
  const barFont = Math.min(44, 620 / Math.max(1, chars.length * 0.6));
  const nameFont = Math.min(84, 1100 / Math.max(1, chars.length * 0.6));

  return (
    <svg viewBox="0 0 1280 720" width="100%" height="100%" style={{ fontFamily, display: "block" }}>
      <rect width={1280} height={720} fill={backgroundColor} />

      <g opacity={1 - barOut} transform={`translate(640 360) scale(${press + 0.1 * barOut})`}>
        <rect x={-400} y={-60} width={800} height={120} rx={60} fill="none" stroke={accentColor} strokeWidth={4} />
        <g fill="none" stroke={textColor} strokeWidth={6} strokeLinecap="round">
          <circle cx={-335} cy={-5} r={20} />
          <path d="M-320 10 L-303 27" />
        </g>
        <text x={-270} y={0} dominantBaseline="central" fontSize={barFont} fill={textColor} style={{ whiteSpace: "pre" }}>
          {typed}
          <tspan fill={accentColor} opacity={caretVisible ? 1 : 0}>
            |
          </tspan>
        </text>
      </g>

      <g opacity={result} transform={`translate(0 ${40 * (1 - result)})`}>
        <defs>
          <clipPath id={clipId}>
            <rect x={540} y={170} width={200} height={200} rx={44} />
          </clipPath>
        </defs>
        {logoImageUrl ? (
          <image href={logoImageUrl} x={540} y={170} width={200} height={200} preserveAspectRatio="xMidYMid meet" clipPath={`url(#${clipId})`} />
        ) : (
          <>
            <rect x={540} y={170} width={200} height={200} rx={44} fill={accentColor} />
            <text x={640} y={270} textAnchor="middle" dominantBaseline="central" fontSize={96} fontWeight={700} fill={backgroundColor}>
              {(Array.from(title.trim())[0] ?? "").toUpperCase()}
            </text>
          </>
        )}
        <text x={640} y={480} textAnchor="middle" dominantBaseline="central" fontSize={nameFont} fontWeight={700} fill={textColor}>
          {title}
        </text>
      </g>
    </svg>
  );
}
