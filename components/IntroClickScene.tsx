"use client";

import { useId } from "react";

import {
  getIntroClickCircleRadius,
  getIntroClickCursor,
  getIntroClickLogoScale,
  getIntroClickLogoShift,
  getIntroClickNameProgress,
  getIntroClickRipple,
} from "@/lib/introClickMotion";

export type IntroClickSceneType = "brand-reveal-logo-click" | "brand-reveal-app-open";

type IntroClickSceneProps = {
  variant: IntroClickSceneType;
  progress: number;
  title: string;
  logoImageUrl: string;
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  fontFamily: string;
};

function Logo({
  x,
  y,
  scale,
  title,
  logoImageUrl,
  backgroundColor,
  accentColor,
  clipId,
}: {
  x: number;
  y: number;
  scale: number;
  title: string;
  logoImageUrl: string;
  backgroundColor: string;
  accentColor: string;
  clipId: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <defs>
        <clipPath id={clipId}>
          <rect x={-100} y={-100} width={200} height={200} rx={44} />
        </clipPath>
      </defs>
      {logoImageUrl ? (
        <image
          href={logoImageUrl}
          x={-100}
          y={-100}
          width={200}
          height={200}
          preserveAspectRatio="xMidYMid meet"
          clipPath={`url(#${clipId})`}
        />
      ) : (
        <>
          <rect x={-100} y={-100} width={200} height={200} rx={44} fill={accentColor} />
          <text textAnchor="middle" dominantBaseline="central" fontSize={96} fontWeight={700} fill={backgroundColor}>
            {(Array.from(title.trim())[0] ?? "").toUpperCase()}
          </text>
        </>
      )}
    </g>
  );
}

export function IntroClickScene({
  variant,
  progress,
  title,
  logoImageUrl,
  backgroundColor,
  textColor,
  accentColor,
  fontFamily,
}: IntroClickSceneProps) {
  const id = useId().replace(/:/g, "");
  const safeProgress = Math.min(1, Math.max(0, progress));
  const fontSize = Math.min(90, 800 / Math.max(1, title.length * 0.58));
  const textWidth = title.length * fontSize * 0.58;
  const groupLeft = 640 - (200 + 48 + textWidth) / 2;
  const logoEndX = groupLeft + 100;
  const textX = groupLeft + 248;
  const cursor = getIntroClickCursor(safeProgress);
  const ripple = getIntroClickRipple(safeProgress);
  const isAppOpen = variant === "brand-reveal-app-open";
  const nameProgress = getIntroClickNameProgress(safeProgress);

  return (
    <svg
      viewBox="0 0 1280 720"
      width="100%"
      height="100%"
      role="img"
      aria-label={`${variant === "brand-reveal-app-open" ? "App Open" : "Logo Click"}: ${title}`}
      style={{ fontFamily, display: "block" }}
    >
      <rect width={1280} height={720} fill={backgroundColor} />

      {isAppOpen ? (
        <>
          <Logo
            x={640}
            y={360}
            scale={getIntroClickLogoScale(safeProgress)}
            title={title}
            logoImageUrl={logoImageUrl}
            backgroundColor={backgroundColor}
            accentColor={accentColor}
            clipId={`${id}-icon`}
          />
          <defs>
            <clipPath id={`${id}-open`}>
              <circle cx={640} cy={360} r={getIntroClickCircleRadius(safeProgress)} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${id}-open)`}>
            <rect width={1280} height={720} fill={backgroundColor} />
            <Logo
              x={logoEndX}
              y={360}
              scale={1}
              title={title}
              logoImageUrl={logoImageUrl}
              backgroundColor={backgroundColor}
              accentColor={accentColor}
              clipId={`${id}-final`}
            />
            <text x={textX} y={360} dominantBaseline="central" fontSize={fontSize} fontWeight={700} fill={textColor}>
              {title}
            </text>
          </g>
          <circle
            cx={640}
            cy={360}
            r={getIntroClickCircleRadius(safeProgress)}
            fill="none"
            stroke={accentColor}
            strokeWidth={6}
            opacity={safeProgress > 0.34 && safeProgress < 0.6 ? 1 : 0}
          />
        </>
      ) : (
        <>
          <circle cx={640} cy={360} r={ripple.radius} fill="none" stroke={accentColor} strokeWidth={5} opacity={ripple.opacity} />
          <Logo
            x={640 + (logoEndX - 640) * getIntroClickLogoShift(safeProgress)}
            y={360}
            scale={getIntroClickLogoScale(safeProgress)}
            title={title}
            logoImageUrl={logoImageUrl}
            backgroundColor={backgroundColor}
            accentColor={accentColor}
            clipId={`${id}-logo`}
          />
          <g opacity={nameProgress} transform={`translate(${-40 * (1 - nameProgress)} 0)`}>
            <text x={textX} y={360} dominantBaseline="central" fontSize={fontSize} fontWeight={700} fill={textColor}>
              {title}
            </text>
          </g>
        </>
      )}

      <path
        d="M0 0 L0 58 L15 44 L26 68 L38 62 L27 40 L47 40 Z"
        fill="#fff"
        stroke="#111"
        strokeWidth={3}
        opacity={cursor.opacity}
        transform={`translate(${cursor.x} ${cursor.y}) scale(${cursor.scale})`}
      />
    </svg>
  );
}
