"use client";

import { useId } from "react";

type DescriptionWallSceneProps = {
  progress: number;
  title: string;
  subtitle: string;
  description: string;
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  fontFamily: string;
  showText?: boolean;
};

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const easeOut = (value: number) => 1 - Math.pow(1 - clamp(value), 3);
const accentColors = ["#3b5bdb", "#d9480f", "#0ca678", "#7950f2", "#e64980"];

export function DescriptionWallScene({
  progress,
  title,
  subtitle,
  description,
  backgroundColor,
  textColor,
  accentColor,
  fontFamily,
  showText = true,
}: DescriptionWallSceneProps) {
  const gradientId = `description-wall-vignette-${useId().replace(/:/g, "")}`;
  const safeProgress = clamp(progress);
  const lines = [title, subtitle, description];
  const wallOffset = safeProgress * 260;

  return (
    <svg viewBox="0 0 1280 720" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" style={{ fontFamily, display: "block" }}>
      <defs>
        <radialGradient id={gradientId}>
          <stop offset="0%" stopColor={backgroundColor} stopOpacity="0.98" />
          <stop offset="58%" stopColor={backgroundColor} stopOpacity="0.92" />
          <stop offset="100%" stopColor={backgroundColor} stopOpacity="0.34" />
        </radialGradient>
      </defs>
      <rect width={1280} height={720} fill={backgroundColor} />

      <g transform="rotate(-10 640 360)" opacity="0.68">
        {Array.from({ length: 5 }, (_, column) => {
          const direction = column % 2 === 0 ? -1 : 1;
          const columnOffset = direction * wallOffset + column * 28;
          return (
            <g key={`wall-column-${column}`} transform={`translate(${column * 252 - 36} -500)`}>
              {Array.from({ length: 9 }, (_, card) => {
                const cardY = card * 176 + columnOffset;
                const color = accentColors[(column + card) % accentColors.length] ?? accentColor;
                return (
                  <g key={`interface-card-${column}-${card}`} transform={`translate(0 ${cardY})`}>
                    <rect width={224} height={146} rx={18} fill="#1e2a47" />
                    <rect x={17} y={17} width={190} height={58} rx={12} fill={color} />
                    <rect x={17} y={91} width={150} height={11} rx={5.5} fill="#7d8bb0" opacity="0.8" />
                    <rect x={17} y={112} width={104} height={9} rx={4.5} fill="#7d8bb0" opacity="0.48" />
                    <circle cx={190} cy={112} r={8} fill={accentColor} opacity="0.72" />
                  </g>
                );
              })}
            </g>
          );
        })}
      </g>

      <rect width={1280} height={720} fill={`url(#${gradientId})`} />

      {showText
        ? lines.map((line, index) => {
            const lineProgress = easeOut((safeProgress - 0.05 - index * 0.07) / 0.24);
            const fontSize = Math.min(96, 1060 / Math.max(1, Array.from(line).length * 0.57));
            return (
              <text
                key={`description-wall-line-${index}`}
                x={640}
                y={278 + index * 82}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={fontSize}
                fontWeight={700}
                fill={textColor}
                opacity={lineProgress}
                transform={`translate(0 ${18 * (1 - lineProgress)})`}
              >
                {line}
              </text>
            );
          })
        : null}
    </svg>
  );
}
