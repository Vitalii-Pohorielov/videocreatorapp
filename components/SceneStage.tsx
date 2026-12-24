"use client";

import { useEffect, useState, type CSSProperties, type ElementType, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";

import { CodeEditorModal } from "@/components/CodeEditorModal";
import { CodePreviewCard } from "@/components/CodePreviewCard";
import { AnimatedIconPlayer } from "@/components/AnimatedIconPlayer";
import { EmojiAssetPicker } from "@/components/EmojiAssetPicker";
import { IntroClickScene } from "@/components/IntroClickScene";
import { IntroSearchScene } from "@/components/IntroSearchScene";
import { DescriptionWallScene } from "@/components/DescriptionWallScene";
import { fileToStoredUrl } from "@/lib/imageUpload";
import { videoFontFamilyMap, type ExportProfile, type ExportResolution, type Scene, type TemplatePreset, type VideoFontChoice } from "@/store/useStore";

type SceneStageProps = {
  scene: Scene;
  backgroundColor: string;
  accentColor: string;
  textColor: string;
  fontChoice?: VideoFontChoice;
  preset: TemplatePreset;
  performanceMode?: "full" | "light" | "export";
  renderLayer?: "full" | "background" | "content";
  progress?: number;
  compact?: boolean;
  editable?: boolean;
  onSceneChange?: (updates: Partial<Omit<Scene, "id" | "type">>) => void;
  onRequestLogoUpload?: () => void;
  onRequestHighlightUpload?: () => void;
  onRequestAuthorUpload?: () => void;
  uploadResolution?: ExportResolution;
  uploadProfile?: ExportProfile;
  renderVideoBackground?: boolean;
  videoBackgroundSrc?: string;
};

function getRenderableImageUrl(value?: string) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || trimmed === "." || trimmed === "/") return "";
  if (/^https?:\/\/[^/]+\/\.?$/.test(trimmed)) return "";
  return trimmed;
}

function isAnimatedIconUrl(value?: string) {
  const trimmed = value?.trim() ?? "";
  return trimmed.endsWith(".json") || trimmed.includes(".json?");
}

function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

function easeOutCubic(value: number) {
  const t = clamp(value);
  return 1 - Math.pow(1 - t, 3);
}

function easeInCubic(value: number) {
  const t = clamp(value);
  return t * t * t;
}

function motion(progress: number, delay = 0, span = 1) {
  return easeOutCubic(clamp((progress - delay) / span));
}

function outroMotion(progress: number, delay = 0, span = 1) {
  return easeInCubic(clamp((progress - delay) / span));
}

function revealStyle(progress: number, options?: { y?: number; x?: number; scaleFrom?: number; blur?: number; minOpacity?: number }): CSSProperties {
  const y = options?.y ?? 18;
  const x = options?.x ?? 0;
  const scaleFrom = options?.scaleFrom ?? 0.98;
  const blur = options?.blur ?? 10;
  const minOpacity = options?.minOpacity ?? 0;

  return {
    transform: `translate(${x * (1 - progress)}px, ${y * (1 - progress)}px) scale(${scaleFrom + progress * (1 - scaleFrom)})`,
    opacity: minOpacity + progress * (1 - minOpacity),
    filter: `blur(${blur * (1 - progress)}px)`,
  };
}

function toSentenceCase(value: string) {
  const normalized = value.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized) return "";
  return normalized.replace(/(^|[.!?]\s+)([a-zа-яё])/giu, (match, prefix, letter: string) => `${prefix}${letter.toUpperCase()}`).replace(/^([a-zа-яё])/iu, (match) => match.toUpperCase());
}

function presetStyles(preset: TemplatePreset, lightweight = false) {
  switch (preset) {
    case "white":
      return {
        card: "bg-white/88 border-black/10 shadow-[0_18px_50px_rgba(15,23,42,0.08)]",
        accent: "bg-black/85",
        title: "font-semibold tracking-[-0.04em]",
        italic: "",
      };
    case "black":
      return {
        card: "bg-white/6 border-white/16 shadow-[0_24px_70px_rgba(0,0,0,0.38)]",
        accent: "bg-white",
        title: "font-semibold tracking-[-0.04em]",
        italic: "",
      };
    case "premium":
      return {
        card: lightweight ? "bg-white/8 border-[#d7b98a]/35 shadow-[0_12px_30px_rgba(5,10,20,0.22)]" : "bg-white/8 border-[#d7b98a]/35 backdrop-blur-md shadow-[0_24px_70px_rgba(5,10,20,0.35)]",
        accent: "bg-[#d7b98a]",
        title: "font-semibold tracking-[-0.04em]",
        italic: "",
      };
    case "bold":
      return {
        card: "bg-white/10 border-[#ffd166]/24 shadow-[0_18px_50px_rgba(0,0,0,0.25)]",
        accent: "bg-[#ffd166]",
        title: "font-black uppercase tracking-[0.02em]",
        italic: "italic",
      };
    case "editorial":
      return {
        card: lightweight ? "bg-white/55 border-black/10 shadow-[0_12px_28px_rgba(60,35,15,0.08)]" : "bg-white/55 border-black/10 backdrop-blur-sm shadow-[0_22px_55px_rgba(60,35,15,0.1)]",
        accent: "bg-[#9a7b4f]",
        title: "font-serif italic tracking-[-0.02em]",
        italic: "italic",
      };
    case "sunset":
      return {
        card: "bg-[#ffedd5]/10 border-[#fb923c]/30 shadow-[0_20px_60px_rgba(251,146,60,0.12)]",
        accent: "bg-[#fb923c]",
        title: "font-black tracking-[-0.04em]",
        italic: "",
      };
    case "mono":
      return {
        card: "bg-white/5 border-white/20 shadow-[0_20px_45px_rgba(255,255,255,0.03)]",
        accent: "bg-white",
        title: "font-medium uppercase tracking-[0.08em]",
        italic: "",
      };
    case "neon-grid":
      return {
        card: lightweight ? "bg-[#08192d]/72 border-[#39f3ff]/28 shadow-[0_0_0_1px_rgba(57,243,255,0.08),0_14px_34px_rgba(0,0,0,0.28)]" : "bg-[#08192d]/72 border-[#39f3ff]/28 backdrop-blur-md shadow-[0_0_0_1px_rgba(57,243,255,0.08),0_28px_80px_rgba(0,0,0,0.45)]",
        accent: "bg-[#39f3ff]",
        title: "font-black uppercase tracking-[0.12em]",
        italic: "",
      };
    case "paper-cut":
      return {
        card: "bg-[#fff8ee] border-[#b05b3b]/18 shadow-[10px_10px_0_rgba(176,91,59,0.14)]",
        accent: "bg-[#d95734]",
        title: "font-black tracking-[-0.04em]",
        italic: "",
      };
    case "arctic-glass":
      return {
        card: lightweight ? "bg-white/24 border-[#7cdcff]/30 shadow-[0_12px_34px_rgba(83,150,200,0.1)]" : "bg-white/28 border-[#7cdcff]/34 backdrop-blur-xl shadow-[0_20px_70px_rgba(83,150,200,0.16)]",
        accent: "bg-[#1479ff]",
        title: "font-semibold tracking-[-0.05em]",
        italic: "",
      };
    case "brutalist":
      return {
        card: "bg-[#fffef2] border-black shadow-[12px_12px_0_rgba(0,0,0,0.88)]",
        accent: "bg-black",
        title: "font-black uppercase tracking-[-0.05em]",
        italic: "",
      };
    case "velvet-noir":
      return {
        card: lightweight ? "bg-[#2a1020]/82 border-[#ff77aa]/25 shadow-[0_14px_38px_rgba(255,34,118,0.12)]" : "bg-[#2a1020]/82 border-[#ff77aa]/25 backdrop-blur-md shadow-[0_24px_90px_rgba(255,34,118,0.18)]",
        accent: "bg-[#ff77aa]",
        title: "font-serif tracking-[-0.04em]",
        italic: "italic",
      };
    case "mint-pop":
      return {
        card: "bg-white/72 border-[#19c6a3]/28 shadow-[0_22px_65px_rgba(25,198,163,0.14)]",
        accent: "bg-[#19c6a3]",
        title: "font-black tracking-[-0.05em]",
        italic: "",
      };
    case "terminal":
      return {
        card: "bg-[#07130c]/88 border-[#2dff72]/24 shadow-[0_0_0_1px_rgba(45,255,114,0.08),0_28px_80px_rgba(0,0,0,0.55)]",
        accent: "bg-[#2dff72]",
        title: "font-mono uppercase tracking-[0.08em]",
        italic: "",
      };
    case "blueprint":
      return {
        card: lightweight ? "bg-[#12345d]/78 border-[#7cd4ff]/26 shadow-[0_14px_38px_rgba(4,14,34,0.28)]" : "bg-[#12345d]/78 border-[#7cd4ff]/26 backdrop-blur-sm shadow-[0_24px_80px_rgba(4,14,34,0.42)]",
        accent: "bg-[#7cd4ff]",
        title: "font-semibold uppercase tracking-[0.12em]",
        italic: "",
      };
    case "chrome-sport":
      return {
        card: lightweight
          ? "bg-[#0f131b]/82 border-[#d8ff3e]/18 shadow-[0_12px_34px_rgba(0,0,0,0.28)]"
          : "bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.02))] border-[#d8ff3e]/18 backdrop-blur-md shadow-[0_22px_80px_rgba(0,0,0,0.52)]",
        accent: "bg-[#d8ff3e]",
        title: "[font-family:var(--font-space-grotesk)] font-bold uppercase tracking-[0.04em]",
        italic: "",
      };
    case "solar-archive":
      return {
        card: lightweight
          ? "bg-[#081a29]/82 border-[#ff6b2c]/24 shadow-[0_14px_38px_rgba(0,0,0,0.3)]"
          : "bg-[linear-gradient(180deg,rgba(12,28,43,0.84),rgba(6,19,31,0.68))] border-[#ff6b2c]/24 backdrop-blur-md shadow-[0_26px_80px_rgba(0,0,0,0.42)]",
        accent: "bg-[#ff6b2c]",
        title: "[font-family:var(--font-syne)] font-extrabold tracking-[-0.04em]",
        italic: "",
      };
    case "acid-pop":
      return {
        card: "bg-[#fff8d6]/76 border-black/18 shadow-[10px_10px_0_rgba(0,0,0,0.18)]",
        accent: "bg-[#ff4fd8]",
        title: "font-black uppercase tracking-[-0.04em]",
        italic: "",
      };
    case "retro-print":
      return {
        card: "bg-[#fff6ea]/74 border-[#8c4f33]/20 shadow-[0_18px_48px_rgba(108,63,39,0.12)]",
        accent: "bg-[#c96b3b]",
        title: "font-serif tracking-[-0.03em]",
        italic: "italic",
      };
    case "ember-glow":
      return {
        card: lightweight ? "bg-[#2a120d]/82 border-[#ff8a4c]/22 shadow-[0_14px_38px_rgba(255,102,51,0.14)]" : "bg-[#2a120d]/82 border-[#ff8a4c]/22 backdrop-blur-md shadow-[0_24px_90px_rgba(255,102,51,0.2)]",
        accent: "bg-[#ff8a4c]",
        title: "font-semibold tracking-[-0.05em]",
        italic: "",
      };
    case "aurora":
      return {
        card: lightweight
          ? "bg-[#09253f]/76 border-[#6cf6d8]/28 shadow-[0_14px_38px_rgba(108,246,216,0.14)]"
          : "bg-[linear-gradient(135deg,rgba(108,246,216,0.18),rgba(174,127,255,0.12),rgba(9,37,63,0.84))] border-[#6cf6d8]/30 backdrop-blur-xl shadow-[0_28px_90px_rgba(19,226,190,0.18)]",
        accent: "bg-[#6cf6d8]",
        title: "font-black tracking-[-0.06em]",
        italic: "",
      };
    case "magma":
      return {
        card: "bg-[linear-gradient(180deg,rgba(255,70,31,0.22),rgba(35,4,5,0.9))] border-[#ffb000]/28 shadow-[0_26px_90px_rgba(255,47,31,0.22)]",
        accent: "bg-[#ff2f1f]",
        title: "font-black uppercase tracking-[-0.03em]",
        italic: "",
      };
    case "bubblegum":
      return {
        card: "bg-white/66 border-[#00b8ff]/30 shadow-[12px_12px_0_rgba(255,91,191,0.18)]",
        accent: "bg-[#00b8ff]",
        title: "font-black tracking-[-0.07em]",
        italic: "",
      };
    case "porcelain":
      return {
        card: "bg-[#ffffff]/92 border-[#151a22]/12 shadow-[0_18px_60px_rgba(21,26,34,0.08)]",
        accent: "bg-[#e11937]",
        title: "font-serif font-semibold tracking-[-0.04em]",
        italic: "",
      };
  }
}

function presetAccentColor(preset: TemplatePreset) {
  switch (preset) {
    case "white":
      return "#4b5563";
    case "black":
      return "#cbd5e1";
    case "premium":
      return "#b89d74";
    case "bold":
      return "#e7b84f";
    case "editorial":
      return "#826644";
    case "sunset":
      return "#dd7d31";
    case "mono":
      return "#cfcfcf";
    case "neon-grid":
      return "#27c9d4";
    case "paper-cut":
      return "#b9492b";
    case "arctic-glass":
      return "#1067d6";
    case "brutalist":
      return "#4a4a4a";
    case "velvet-noir":
      return "#d86492";
    case "mint-pop":
      return "#14a789";
    case "terminal":
      return "#24cc5b";
    case "blueprint":
      return "#5fb7e4";
    case "chrome-sport":
      return "#d8ff3e";
    case "solar-archive":
      return "#ff6b2c";
    case "acid-pop":
      return "#d93fb8";
    case "retro-print":
      return "#aa5a31";
    case "ember-glow":
      return "#d97440";
    case "aurora":
      return "#6cf6d8";
    case "magma":
      return "#ff2f1f";
    case "bubblegum":
      return "#00b8ff";
    case "porcelain":
      return "#e11937";
  }
}

function hexToRgba(hex: string, alpha: number) {
  const normalized = hex.replace("#", "");
  const safe =
    normalized.length === 3
      ? normalized
          .split("")
          .map((char) => char + char)
          .join("")
      : normalized;

  const value = Number.parseInt(safe, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;

  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function mixHexColors(baseHex: string, mixHex: string, amount: number) {
  const normalize = (hex: string) => {
    const value = hex.replace("#", "");
    return value.length === 3
      ? value
          .split("")
          .map((char) => char + char)
          .join("")
      : value;
  };

  const base = normalize(baseHex);
  const mix = normalize(mixHex);
  const ratio = clamp(amount);

  const baseValue = Number.parseInt(base, 16);
  const mixValue = Number.parseInt(mix, 16);

  const baseR = (baseValue >> 16) & 255;
  const baseG = (baseValue >> 8) & 255;
  const baseB = baseValue & 255;
  const mixR = (mixValue >> 16) & 255;
  const mixG = (mixValue >> 8) & 255;
  const mixB = mixValue & 255;

  const r = Math.round(baseR + (mixR - baseR) * ratio);
  const g = Math.round(baseG + (mixG - baseG) * ratio);
  const b = Math.round(baseB + (mixB - baseB) * ratio);

  return `rgb(${r}, ${g}, ${b})`;
}

function getAnnouncementShuffledIndexMap(count: number) {
  const indices = Array.from({ length: count }, (_, index) => index);
  for (let index = 0; index < count; index += 1) {
    const swapIndex = (index * 7 + 3) % Math.max(1, count);
    [indices[index], indices[swapIndex]] = [indices[swapIndex], indices[index]];
  }
  return indices;
}

function getStableVariantIndex(value: string, mod: number) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return mod > 0 ? hash % mod : 0;
}

function splitSloganText(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) return { firstPart: "", secondPart: "" };
  const words = normalized.split(" ");
  if (words.length <= 3) return { firstPart: normalized, secondPart: "" };
  const splitIndex = Math.max(1, Math.ceil(words.length / 2));
  return {
    firstPart: words.slice(0, splitIndex).join(" "),
    secondPart: words.slice(splitIndex).join(" "),
  };
}

function splitTextIntoLines(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const words = normalized.split(" ");
  if (words.length <= 3) return [normalized];
  const splitIndex = Math.ceil(words.length / 2);
  return [words.slice(0, splitIndex).join(" "), words.slice(splitIndex).join(" ")].filter(Boolean);
}

function getAnnouncementScatterPosition(index: number, total: number, compact: boolean) {
  const longRowCount = compact ? 4 : 5;
  const shortRowCount = Math.max(1, longRowCount - 1);
  const pattern = [longRowCount, shortRowCount];
  const rows: number[] = [];
  let remaining = total;

  while (remaining > 0) {
    for (const size of pattern) {
      if (remaining <= 0) break;
      const nextRowSize = Math.min(size, remaining);
      rows.push(nextRowSize);
      remaining -= nextRowSize;
    }
  }

  let offset = 0;
  let row = 0;
  let column = 0;
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const rowSize = rows[rowIndex];
    if (index < offset + rowSize) {
      row = rowIndex;
      column = index - offset;
      break;
    }
    offset += rowSize;
  }

  const horizontalPadding = compact ? -2 : -3;
  const verticalPadding = compact ? 1.5 : 1;
  const usableWidth = 100 - horizontalPadding * 2;
  const usableHeight = 100 - verticalPadding * 2;
  const rowHeight = usableHeight / Math.max(1, rows.length);
  const cellWidth = usableWidth / longRowCount;
  const rowSize = rows[row] ?? longRowCount;
  const rowOffset = rowSize === shortRowCount ? cellWidth * 0 : 0;
  const usedRowWidth = rowSize * cellWidth;
  const rowStart = horizontalPadding + (usableWidth - usedRowWidth) / 2 + rowOffset;
  const x = rowStart + column * cellWidth;
  const y = verticalPadding + row * rowHeight;

  return { x, y, cellWidth, rowHeight };
}

type LogoFrameMetrics = {
  outerWidth: number;
  outerHeight: number;
  innerWidth: number;
  innerHeight: number;
};

function getLogoFrameMetrics(naturalSize: { width: number; height: number } | null, compact: boolean): LogoFrameMetrics {
  const outerHeight = compact ? 152 : 208;
  const fallbackOuterWidth = compact ? 152 : 208;
  const fallbackInnerSize = compact ? 96 : 120;

  if (!naturalSize) {
    return {
      outerWidth: fallbackOuterWidth,
      outerHeight,
      innerWidth: fallbackInnerSize,
      innerHeight: fallbackInnerSize,
    };
  }

  const aspect = naturalSize.width / Math.max(1, naturalSize.height);
  const clampedAspect = clamp(aspect, 1, compact ? 2.0 : 2.15);
  const outerWidth = Math.round(outerHeight * clampedAspect);
  const isWide = clampedAspect > 1.18;
  const innerWidthScale = isWide ? (compact ? 0.76 : 0.78) : (compact ? 0.56 : 0.58);
  const innerHeightScale = isWide ? (compact ? 0.52 : 0.55) : innerWidthScale;

  return {
    outerWidth,
    outerHeight,
    innerWidth: Math.round(outerWidth * innerWidthScale),
    innerHeight: Math.round(outerHeight * innerHeightScale),
  };
}

function getDescriptionLineFontSize(lines: string[], compact: boolean) {
  const longestLineLength = Math.max(...lines.map((line) => line.replace(/\s+/g, " ").trim().length), 0);

  if (compact) {
    if (longestLineLength >= 38) return "1.8rem";
    if (longestLineLength >= 30) return "2.15rem";
    if (longestLineLength >= 22) return "2.55rem";
    return "3rem";
  }

  if (longestLineLength >= 44) return "3.15rem";
  if (longestLineLength >= 36) return "3.85rem";
  if (longestLineLength >= 28) return "4.75rem";
  if (longestLineLength >= 22) return "5.6rem";
  return "6.9rem";
}

function StylePresetDecorations({
  preset,
  progress,
  compact,
  lightweightPreview,
  accentColor,
}: {
  preset: TemplatePreset;
  progress: number;
  compact: boolean;
  lightweightPreview: boolean;
  accentColor: string;
}) {
  const animatedProgress = clamp(progress);
  const sizeScale = compact ? 0.62 : 1;
  const drift = lightweightPreview ? 0 : Math.sin(animatedProgress * Math.PI * 2);

  if (preset === "aurora") {
    const ribbons = [
      { top: "8%", left: "-12%", rotate: -10, color: "#6cf6d8", delay: 0 },
      { top: "31%", left: "42%", rotate: 12, color: "#ae7fff", delay: 0.13 },
      { top: "64%", left: "5%", rotate: -4, color: "#5ed7ff", delay: 0.26 },
    ];

    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {ribbons.map((ribbon, index) => (
          <div
            key={`aurora-ribbon-${index}`}
            className="absolute rounded-full"
            style={{
              left: ribbon.left,
              top: ribbon.top,
              width: `${520 * sizeScale}px`,
              height: `${54 * sizeScale}px`,
              background: `linear-gradient(90deg, transparent, ${hexToRgba(ribbon.color, lightweightPreview ? 0.32 : 0.52)}, transparent)`,
              transform: `translateX(${(motion(animatedProgress, ribbon.delay, 0.52) - 0.5) * 70}px) translateY(${drift * (index + 1) * 6}px) rotate(${ribbon.rotate}deg)`,
              opacity: lightweightPreview ? 0.58 : 0.86,
              filter: lightweightPreview ? "none" : `drop-shadow(0 0 20px ${hexToRgba(ribbon.color, 0.24)})`,
            }}
          />
        ))}
        {Array.from({ length: lightweightPreview ? 8 : 14 }, (_, index) => (
          <span
            key={`aurora-spark-${index}`}
            className="absolute rounded-full"
            style={{
              left: `${8 + ((index * 17) % 84)}%`,
              top: `${12 + ((index * 23) % 72)}%`,
              width: `${(index % 3 === 0 ? 6 : 3) * sizeScale}px`,
              height: `${(index % 3 === 0 ? 6 : 3) * sizeScale}px`,
              backgroundColor: index % 2 === 0 ? "#e9fff8" : accentColor,
              opacity: 0.24 + motion(animatedProgress, index * 0.018, 0.28) * 0.45,
              transform: `translateY(${drift * (index % 4)}px)`,
            }}
          />
        ))}
      </div>
    );
  }

  if (preset === "magma") {
    const slashes = [
      { left: "-7%", top: "14%", width: 52, rotate: -16, color: "#ff2f1f" },
      { left: "67%", top: "4%", width: 40, rotate: 18, color: "#ffb000" },
      { left: "54%", top: "72%", width: 58, rotate: -10, color: "#ff5f2f" },
      { left: "7%", top: "78%", width: 34, rotate: 20, color: "#fff0d4" },
    ];

    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {slashes.map((slash, index) => (
          <div
            key={`magma-slash-${index}`}
            className="absolute"
            style={{
              left: slash.left,
              top: slash.top,
              width: `${slash.width * sizeScale}%`,
              height: `${compact ? 18 : 30}px`,
              background: `linear-gradient(90deg, transparent 0 4%, ${hexToRgba(slash.color, 0.88)} 4% 82%, transparent 82% 100%)`,
              clipPath: "polygon(5% 0, 100% 0, 92% 100%, 0 100%)",
              transform: `translateX(${(motion(animatedProgress, index * 0.05, 0.42) - 0.5) * 46}px) rotate(${slash.rotate}deg)`,
              opacity: lightweightPreview ? 0.42 : 0.72,
              boxShadow: lightweightPreview ? "none" : `0 0 34px ${hexToRgba(slash.color, 0.22)}`,
            }}
          />
        ))}
        {Array.from({ length: lightweightPreview ? 6 : 12 }, (_, index) => (
          <span
            key={`magma-chip-${index}`}
            className="absolute"
            style={{
              left: `${10 + ((index * 19) % 78)}%`,
              top: `${8 + ((index * 29) % 82)}%`,
              width: `${(compact ? 7 : 11) + (index % 3) * 3}px`,
              height: `${(compact ? 7 : 11) + (index % 2) * 4}px`,
              backgroundColor: index % 3 === 0 ? "#ffb000" : "#ff2f1f",
              clipPath: "polygon(50% 0, 100% 62%, 68% 100%, 0 72%, 14% 18%)",
              opacity: 0.24 + motion(animatedProgress, 0.08 + index * 0.02, 0.28) * 0.36,
              transform: `translateY(${drift * (index % 5) * -1}px) rotate(${index * 23}deg)`,
            }}
          />
        ))}
      </div>
    );
  }

  if (preset === "bubblegum") {
    const stickers = [
      { left: "6%", top: "13%", size: 118, color: "#ff5bbf", radius: "44% 56% 48% 52%" },
      { left: "76%", top: "16%", size: 92, color: "#00b8ff", radius: "58% 42% 54% 46%" },
      { left: "68%", top: "70%", size: 142, color: "#ffd43b", radius: "42% 58% 52% 48%" },
    ];

    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute inset-x-[-8%] top-[54%]"
          style={{
            height: compact ? "22px" : "34px",
            background: `repeating-linear-gradient(90deg, ${hexToRgba("#32105c", 0.18)} 0 22px, transparent 22px 40px)`,
            transform: `rotate(-6deg) translateX(${drift * 10}px)`,
            opacity: 0.62,
          }}
        />
        {stickers.map((sticker, index) => (
          <div
            key={`bubblegum-sticker-${index}`}
            className="absolute border"
            style={{
              left: sticker.left,
              top: sticker.top,
              width: `${sticker.size * sizeScale}px`,
              height: `${sticker.size * sizeScale}px`,
              borderRadius: sticker.radius,
              borderColor: hexToRgba("#32105c", 0.16),
              backgroundColor: hexToRgba(sticker.color, lightweightPreview ? 0.32 : 0.5),
              transform: `translate(${drift * (index + 1) * 4}px, ${Math.cos(animatedProgress * Math.PI * 2) * (index + 1) * 3}px) rotate(${index % 2 === 0 ? -8 : 10}deg)`,
              boxShadow: lightweightPreview ? "none" : `10px 10px 0 ${hexToRgba(accentColor, 0.16)}`,
            }}
          />
        ))}
        {Array.from({ length: lightweightPreview ? 7 : 15 }, (_, index) => (
          <span
            key={`bubblegum-dot-${index}`}
            className="absolute rounded-full"
            style={{
              left: `${4 + ((index * 13) % 90)}%`,
              top: `${7 + ((index * 31) % 84)}%`,
              width: `${(index % 2 === 0 ? 10 : 5) * sizeScale}px`,
              height: `${(index % 2 === 0 ? 10 : 5) * sizeScale}px`,
              backgroundColor: index % 3 === 0 ? "#00b8ff" : index % 3 === 1 ? "#ff5bbf" : "#32105c",
              opacity: 0.18 + motion(animatedProgress, index * 0.018, 0.34) * 0.26,
            }}
          />
        ))}
      </div>
    );
  }

  if (preset === "porcelain") {
    const plates = [
      { left: "8%", top: "11%", width: 150, rotate: -12, color: "#e11937" },
      { left: "78%", top: "18%", width: 110, rotate: 16, color: "#2563eb" },
      { left: "58%", top: "76%", width: 178, rotate: -8, color: "#151a22" },
    ];

    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(rgba(21,26,34,0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(21,26,34,0.045) 1px, transparent 1px)",
            backgroundSize: compact ? "30px 30px" : "42px 42px",
            opacity: 0.72,
          }}
        />
        <div
          className="absolute inset-x-[-5%] top-[24%]"
          style={{
            height: compact ? "7px" : "10px",
            background: "linear-gradient(90deg, transparent, rgba(225,25,55,0.72), rgba(37,99,235,0.56), transparent)",
            transform: `rotate(-2deg) translateX(${drift * 6}px)`,
          }}
        />
        <div
          className="absolute inset-x-[-5%] bottom-[21%]"
          style={{
            height: compact ? "5px" : "8px",
            background: "linear-gradient(90deg, transparent, rgba(37,99,235,0.46), rgba(225,25,55,0.58), transparent)",
            transform: `rotate(2deg) translateX(${drift * -5}px)`,
          }}
        />
        {plates.map((plate, index) => (
          <div
            key={`porcelain-plate-${index}`}
            className="absolute rounded-full border"
            style={{
              left: plate.left,
              top: plate.top,
              width: `${plate.width * sizeScale}px`,
              height: `${plate.width * 0.42 * sizeScale}px`,
              borderColor: hexToRgba(plate.color, 0.34),
              background: `linear-gradient(135deg, rgba(255,255,255,0.56), ${hexToRgba(plate.color, 0.08)})`,
              transform: `rotate(${plate.rotate}deg) translateY(${drift * (index + 1) * 2}px)`,
              boxShadow: "0 12px 32px rgba(21,26,34,0.06)",
            }}
          />
        ))}
      </div>
    );
  }

  return null;
}

function IntroLogo({
  scene,
  entryProgress,
  outroProgress = 0,
  compact,
  editable,
  onPickImage,
  lightweightPreview = false,
  textColor,
}: {
  scene: Scene;
  entryProgress: number;
  outroProgress?: number;
  compact: boolean;
  editable: boolean;
  onPickImage?: () => void;
  lightweightPreview?: boolean;
  textColor: string;
}) {
  const logoImageUrl = getRenderableImageUrl(scene.logoImageUrl);
  if (!logoImageUrl) return null;
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const metrics = getLogoFrameMetrics(naturalSize, compact);

  return (
    <div
      className="mx-auto mb-6 flex items-center justify-center"
      style={{
        transform: `translateY(${18 * (1 - entryProgress) - 28 * outroProgress}px) scale(${0.92 + entryProgress * 0.08 + outroProgress * 0.7})`,
        opacity: entryProgress,
      }}
    >
      <button
        type="button"
        onClick={editable ? onPickImage : undefined}
        className={`flex items-center justify-center rounded-[40px] overflow-hidden ${lightweightPreview ? "" : "backdrop-blur-sm"} ${editable ? "cursor-pointer transition hover:scale-105" : "cursor-default"}`}
        style={{
          width: `${metrics.outerWidth}px`,
          height: `${metrics.outerHeight}px`,
          padding: compact ? "16px" : "20px",
          color: textColor,
          border: `1px solid color-mix(in srgb, ${textColor} 20%, transparent)`,
          backgroundColor: `color-mix(in srgb, ${textColor} 7%, transparent)`,
        }}
      >
        <AdaptiveLogoImage src={logoImageUrl} compact={compact} naturalSize={naturalSize} onLoadSizeChange={setNaturalSize} />
      </button>
    </div>
  );
}

function AdaptiveLogoImage({
  src,
  compact,
  naturalSize,
  onLoadSizeChange,
}: {
  src: string;
  compact: boolean;
  naturalSize: { width: number; height: number } | null;
  onLoadSizeChange: (value: { width: number; height: number }) => void;
}) {
  const metrics = getLogoFrameMetrics(naturalSize, compact);

  return (
    <div
      className="flex items-center justify-center overflow-hidden rounded-[28px]"
      style={{
        width: `${metrics.innerWidth}px`,
        height: `${metrics.innerHeight}px`,
      }}
    >
      <img
        src={src}
        alt="Project logo"
        onLoad={(event) => {
          const image = event.currentTarget;
          onLoadSizeChange({ width: image.naturalWidth, height: image.naturalHeight });
        }}
        className="block h-full w-full object-contain"
        style={{
          borderRadius: compact ? "22px" : "26px",
        }}
      />
    </div>
  );
}

function IntroLogoSlot({
  scene,
  entryProgress,
  outroProgress = 0,
  compact,
  editable,
  onPickImage,
  lightweightPreview = false,
  textColor,
}: {
  scene: Scene;
  entryProgress: number;
  outroProgress?: number;
  compact: boolean;
  editable: boolean;
  onPickImage?: () => void;
  lightweightPreview?: boolean;
  textColor: string;
}) {
  if (getRenderableImageUrl(scene.logoImageUrl)) {
    return <IntroLogo scene={scene} entryProgress={entryProgress} outroProgress={outroProgress} compact={compact} editable={editable} onPickImage={onPickImage} lightweightPreview={lightweightPreview} textColor={textColor} />;
  }
  const placeholderMetrics = getLogoFrameMetrics(null, compact);

  return (
    <div
      className="mx-auto mb-6 flex items-center justify-center"
      style={{
        transform: `translateY(${18 * (1 - entryProgress) - 28 * outroProgress}px) scale(${0.92 + entryProgress * 0.08 + outroProgress * 0.7})`,
        opacity: entryProgress,
      }}
    >
      <button
        type="button"
        onClick={editable ? onPickImage : undefined}
        className={`flex items-center justify-center rounded-[40px] overflow-hidden ${lightweightPreview ? "" : "backdrop-blur-sm"} ${editable ? "cursor-pointer transition hover:scale-105" : "cursor-default"}`}
        style={{
          width: `${placeholderMetrics.outerWidth}px`,
          height: `${placeholderMetrics.outerHeight}px`,
          padding: compact ? "16px" : "20px",
          color: textColor,
          border: `1px solid color-mix(in srgb, ${textColor} 20%, transparent)`,
          backgroundColor: `color-mix(in srgb, ${textColor} 7%, transparent)`,
        }}
      >
        <div className="flex flex-col items-center gap-3">
          <div
            className={`flex items-center justify-center rounded-[30px] border border-dashed ${compact ? "h-12 w-12 text-lg" : "h-20 w-20 text-3xl"}`}
            style={{ borderColor: `color-mix(in srgb, ${textColor} 35%, transparent)` }}
          >
            +
          </div>
          <span className={compact ? "text-[9px]" : "text-xs"}>Click to upload logo</span>
        </div>
      </button>
    </div>
  );
}

function QuoteAuthorPhoto({
  scene,
  entryProgress,
  compact,
  editable,
  onPickImage,
  textColor,
}: {
  scene: Scene;
  entryProgress: number;
  compact: boolean;
  editable: boolean;
  onPickImage?: () => void;
  textColor: string;
}) {
  const authorImageUrl = getRenderableImageUrl(scene.authorImageUrl);
  return (
    <div
      className="mb-5 flex justify-center"
      style={{
        transform: `translateY(${16 * (1 - entryProgress)}px) scale(${0.94 + entryProgress * 0.06})`,
        opacity: entryProgress,
      }}
    >
      {authorImageUrl ? (
        <button
          type="button"
          onClick={editable ? onPickImage : undefined}
          className={`${editable ? "cursor-pointer transition hover:scale-105" : "cursor-default"} rounded-full`}
          style={{ color: textColor }}
        >
          <img src={authorImageUrl} alt="Author photo or logo" className={compact ? "h-12 w-12 rounded-full object-cover ring-2 ring-white/15" : "h-20 w-20 rounded-full object-cover ring-4 ring-white/10"} />
        </button>
      ) : (
        <button
          type="button"
          onClick={editable ? onPickImage : undefined}
          className={`flex items-center justify-center rounded-full border border-dashed ${editable ? "cursor-pointer transition hover:scale-105" : "cursor-default"} ${compact ? "h-12 w-12 text-lg" : "h-20 w-20 text-3xl"}`}
          aria-label="Upload author photo or logo"
          style={{
            color: textColor,
            borderColor: `color-mix(in srgb, ${textColor} 35%, transparent)`,
            backgroundColor: `color-mix(in srgb, ${textColor} 7%, transparent)`,
          }}
        >
          <span className="leading-none">+</span>
        </button>
      )}
    </div>
  );
}

function WebsiteScreenshotPreviewControls({
  compact,
  inputValue,
  error,
  status,
  isCapturing,
  onInputChange,
  onCapture,
  onPickImage,
}: {
  compact: boolean;
  inputValue: string;
  error: string;
  status: string;
  isCapturing: boolean;
  onInputChange: (value: string) => void;
  onCapture: () => void;
  onPickImage?: () => void;
}) {
  const stopPreviewEvent = (event: { preventDefault: () => void; stopPropagation: () => void }) => {
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div
      className={`relative z-30 rounded-[20px] border border-white/15 bg-black/55 text-white shadow-[0_16px_40px_rgba(0,0,0,0.28)] backdrop-blur-md ${compact ? "p-2" : "p-3"}`}
      onClick={stopPreviewEvent}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className={`grid gap-2 ${compact ? "" : "sm:grid-cols-[1fr_auto_auto]"}`}>
        <input
          value={inputValue}
          onChange={(event) => onInputChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              stopPreviewEvent(event);
              onCapture();
            }
          }}
          placeholder="https://example.com"
          className={`min-w-0 rounded-[14px] border border-white/15 bg-white/10 px-3 text-white outline-none placeholder:text-white/42 focus:border-sky-300 ${compact ? "h-8 text-[11px]" : "h-10 text-sm"}`}
        />
        <button
          type="button"
          onPointerDown={(event) => {
            stopPreviewEvent(event);
            onCapture();
          }}
          onClick={stopPreviewEvent}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              stopPreviewEvent(event);
              onCapture();
            }
          }}
          disabled={isCapturing}
          className={`rounded-[14px] border border-sky-300/35 bg-sky-400/18 font-medium text-sky-50 transition hover:bg-sky-400/26 active:scale-[0.98] active:bg-sky-400/34 disabled:cursor-not-allowed disabled:opacity-55 ${compact ? "h-8 px-3 text-[11px]" : "h-10 px-4 text-sm"}`}
        >
          {isCapturing ? "Capturing..." : "Capture screenshot"}
        </button>
        <button
          type="button"
          onClick={(event) => {
            stopPreviewEvent(event);
            onPickImage?.();
          }}
          className={`rounded-[14px] border border-white/15 bg-white/10 font-medium text-white transition hover:bg-white/16 ${compact ? "h-8 px-3 text-[11px]" : "h-10 px-4 text-sm"}`}
        >
          Upload
        </button>
      </div>
      {error ? <p className={`mt-2 text-rose-200 ${compact ? "text-[10px]" : "text-xs"}`}>{error}</p> : null}
      {!error && status ? <p className={`mt-2 text-sky-100/80 ${compact ? "text-[10px]" : "text-xs"}`}>{status}</p> : null}
    </div>
  );
}

function WebsiteScrollFrame({
  scene,
  cardClassName,
  style,
  compact,
  progress,
  editable,
  onPickImage,
  captureUrl,
  captureError,
  captureStatus,
  isCapturing,
  onCaptureUrlChange,
  onCaptureWebsite,
  onChangeMediaPosition,
  lightweightPreview = false,
  textColor,
  tilted = true,
}: {
  scene: Scene;
  cardClassName: string;
  style: CSSProperties;
  compact: boolean;
  progress: number;
  editable?: boolean;
  onPickImage?: () => void;
  captureUrl: string;
  captureError: string;
  captureStatus: string;
  isCapturing: boolean;
  onCaptureUrlChange: (value: string) => void;
  onCaptureWebsite: () => void;
  onChangeMediaPosition?: (value: "left" | "right") => void;
  lightweightPreview?: boolean;
  textColor: string;
  tilted?: boolean;
}) {
  const scrollDelaySeconds = 1;
  const elapsedSceneSeconds = progress * scene.durationSeconds;
  const activeScrollSeconds = Math.max(0, elapsedSceneSeconds - scrollDelaySeconds);
  const scrollSpeedPerSecond = lightweightPreview ? 9 : 12;
  const scrollOffset = `${activeScrollSeconds * scrollSpeedPerSecond}%`;
  const websiteImageUrl = getRenderableImageUrl(scene.websiteImageUrl);
  const viewportHeight = compact ? 156 : 540;
  const tiltSide = scene.mediaPosition === "left" ? 1 : -1;
  const tiltTransform = tilted ? (compact ? `rotateY(${tiltSide * 10}deg) rotateX(4deg)` : `rotateY(${tiltSide * 16}deg) rotateX(6deg)`) : "";
  const frameStyle: CSSProperties = {
    ...style,
    transform: `${style.transform ?? ""} ${tiltTransform}`.trim(),
    transformOrigin: "center center",
    transformStyle: "preserve-3d",
  };
  const controls = editable ? (
    <WebsiteScreenshotPreviewControls
      compact={compact}
      inputValue={captureUrl}
      error={captureError}
      status={captureStatus}
      isCapturing={isCapturing}
      onInputChange={onCaptureUrlChange}
      onCapture={onCaptureWebsite}
      onPickImage={onPickImage}
    />
  ) : null;

  return (
    <div className="relative flex w-full justify-center" style={{ perspective: tilted ? (compact ? "1200px" : "1800px") : undefined }}>
      <div className={`w-full rounded-[28px] border p-5 ${cardClassName}`} style={frameStyle}>
        <div className="mb-3 flex gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-white/60" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/40" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/25" />
        </div>
        <div className="group relative">
          <div
            className={`relative block w-full overflow-hidden rounded-[22px] border text-left ${editable && websiteImageUrl ? "transition hover:scale-[1.01]" : ""}`}
            style={{
              height: viewportHeight,
              borderColor: `color-mix(in srgb, ${textColor} 18%, transparent)`,
              backgroundColor: `color-mix(in srgb, ${textColor} 8%, transparent)`,
              contain: "paint",
            }}
          >
            {websiteImageUrl ? (
              <>
                <button type="button" onClick={editable ? onPickImage : undefined} className="absolute inset-0 block h-full w-full appearance-none overflow-hidden border-0 bg-transparent p-0 text-left" style={{ cursor: editable ? "pointer" : "default" }}>
                  <img
                    src={websiteImageUrl}
                    alt="Website screenshot"
                    className="absolute left-0 top-0 block w-full select-none"
                    draggable={false}
                    decoding="async"
                    loading="eager"
                    style={{
                      transform: `translate3d(0, -${scrollOffset}, 0)`,
                      transition: lightweightPreview ? "none" : "transform 80ms linear",
                      willChange: lightweightPreview ? "auto" : "transform",
                      backfaceVisibility: "hidden",
                    }}
                  />
                </button>
                {editable && !tilted ? (
                  <div className={`absolute inset-x-3 ${compact ? "bottom-3" : "bottom-4"}`}>
                    {controls}
                  </div>
                ) : null}
              </>
            ) : (
              <div className="p-5">
                <div className="space-y-3">
                  <div className="h-3 w-2/5 rounded-full bg-white/20" />
                  <div className="h-28 rounded-[18px] bg-white/10" />
                  <div className="h-3 rounded-full bg-white/16" />
                  <div className="h-3 w-4/5 rounded-full bg-white/10" />
                  <div
                    className="flex h-20 items-center justify-center rounded-[18px] border border-dashed text-center text-xs"
                    style={{
                      color: textColor,
                      borderColor: `color-mix(in srgb, ${textColor} 28%, transparent)`,
                      backgroundColor: `color-mix(in srgb, ${textColor} 6%, transparent)`,
                    }}
                  >
                    {editable ? "Add a website screenshot" : "Upload a tall website screenshot"}
                  </div>
                  {editable && !tilted ? controls : null}
                </div>
              </div>
            )}
            {!lightweightPreview ? <div className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-black/25 to-transparent" /> : null}
            {!lightweightPreview ? <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/35 to-transparent" /> : null}
          </div>
          {editable && tilted && onChangeMediaPosition ? (
            <>
              <button
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onChangeMediaPosition("left");
                }}
                className={`absolute left-3 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border text-sm font-semibold transition duration-200 opacity-0 group-hover:opacity-100 hover:scale-110 hover:-translate-y-1/2 ${
                  scene.mediaPosition === "left"
                    ? "border-sky-400 bg-sky-500 text-white shadow-[0_10px_24px_rgba(14,165,233,0.35)]"
                    : "border-white/20 bg-black/45 text-white hover:bg-black/65 hover:border-sky-300/40 hover:text-sky-100 hover:shadow-[0_10px_24px_rgba(14,165,233,0.18)]"
                }`}
              >
                ←
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onChangeMediaPosition("right");
                }}
                className={`absolute right-3 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border text-sm font-semibold transition duration-200 opacity-0 group-hover:opacity-100 hover:scale-110 hover:-translate-y-1/2 ${
                  scene.mediaPosition === "right"
                    ? "border-sky-400 bg-sky-500 text-white shadow-[0_10px_24px_rgba(14,165,233,0.35)]"
                    : "border-white/20 bg-black/45 text-white hover:bg-black/65 hover:border-sky-300/40 hover:text-sky-100 hover:shadow-[0_10px_24px_rgba(14,165,233,0.18)]"
                }`}
              >
                →
              </button>
            </>
          ) : null}
        </div>
      </div>
      {editable && tilted ? <div className={`absolute inset-x-6 z-40 ${compact ? "bottom-6" : "bottom-8"}`}>{controls}</div> : null}
    </div>
  );
}

function BulletMarker({ emoji, imageUrl, accentClassName, compact, interactive = false, onClick, animatedProgress }: { emoji?: string; imageUrl?: string; accentClassName: string; compact: boolean; interactive?: boolean; onClick?: () => void; animatedProgress?: number }) {
  const renderableImageUrl = getRenderableImageUrl(imageUrl);
  if (renderableImageUrl) {
    if (isAnimatedIconUrl(renderableImageUrl)) {
      return (
        <button
          type="button"
          onClick={onClick}
          className={`mb-3 overflow-hidden rounded-xl ${compact ? "h-10 w-10" : "h-16 w-16"} ${interactive ? "cursor-pointer transition hover:scale-105" : "cursor-default"}`}
        >
          <AnimatedIconPlayer src={renderableImageUrl} progress={animatedProgress} className="h-full w-full" />
        </button>
      );
    }

    return <img src={renderableImageUrl} alt="" onClick={onClick} className={`mb-3 rounded-xl object-cover ${compact ? "h-10 w-10" : "h-16 w-16"} ${interactive ? "cursor-pointer transition hover:scale-105" : ""}`} />;
  }

  if (emoji?.trim()) {
    return <div onClick={onClick} className={`mb-3 ${compact ? "text-lg" : "text-3xl"} ${interactive ? "cursor-pointer transition hover:scale-105" : ""}`}>{emoji.trim()}</div>;
  }

  return <div onClick={onClick} className={`mb-3 h-1.5 w-10 rounded-full ${accentClassName} ${interactive ? "cursor-pointer transition hover:scale-105" : ""}`} />;
}

function EditableCardItem({
  text,
  emoji,
  imageUrl,
  compact,
  textClassName,
  accentClassName,
  animatedProgress,
  onTextChange,
  onEmojiChange,
  onImageChange,
}: {
  text: string;
  emoji?: string;
  imageUrl?: string;
  compact: boolean;
  textClassName: string;
  accentClassName: string;
  animatedProgress?: number;
  onTextChange: (value: string) => void;
  onEmojiChange: (value: string) => void;
  onImageChange: (value: File | string | null) => void;
}) {
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  return (
    <div className="relative flex items-center gap-4">
      {isPickerOpen ? (
        <EmojiAssetPicker
          onAnimatedSelect={(nextImageUrl, fallbackEmoji) => {
            onEmojiChange(fallbackEmoji);
            onImageChange(nextImageUrl);
            setIsPickerOpen(false);
          }}
          onClose={() => setIsPickerOpen(false)}
        />
      ) : null}
      <div className="shrink-0">
        <BulletMarker emoji={emoji} imageUrl={imageUrl} accentClassName={accentClassName} compact={compact} animatedProgress={animatedProgress} interactive onClick={() => setIsPickerOpen(true)} />
      </div>
      <input
        value={text}
        onChange={(event) => onTextChange(event.target.value)}
        className={`min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3 py-2 outline-none focus:border-sky-400 ${textClassName}`}
        placeholder="Card text"
      />
    </div>
  );
}

function ShowcaseImageSlot({
  scene,
  compact,
  editable,
  onPickImage,
  onChangeMediaPosition,
  lightweightPreview = false,
  textColor,
}: {
  scene: Scene;
  compact: boolean;
  editable: boolean;
  onPickImage?: () => void;
  onChangeMediaPosition?: (value: "left" | "right" | "bottom") => void;
  lightweightPreview?: boolean;
  textColor: string;
}) {
  const websiteImageUrl = getRenderableImageUrl(scene.websiteImageUrl);
  const mediaButtons: Array<{ value: "left" | "right" | "bottom"; label: string }> = [
    { value: "left", label: "←" },
    { value: "right", label: "→" },
    { value: "bottom", label: "↓" },
  ];

  const mediaPositionControls =
    editable && onChangeMediaPosition ? (
      <>
        {mediaButtons.map((button) => {
          const active = scene.mediaPosition === button.value;
          const placementClassName =
            button.value === "left"
              ? "left-3 top-1/2 -translate-y-1/2"
              : button.value === "right"
                ? "right-3 top-1/2 -translate-y-1/2"
                : "bottom-3 left-1/2 -translate-x-1/2";

          return (
            <button
              key={button.value}
              type="button"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onChangeMediaPosition(button.value);
              }}
              className={`absolute z-50 flex h-10 w-10 items-center justify-center rounded-full border text-sm font-semibold transition duration-200 opacity-0 group-hover:opacity-100 hover:scale-110 ${button.value === "bottom" ? "hover:-translate-x-1/2" : "hover:-translate-y-1/2"} ${lightweightPreview ? "" : "backdrop-blur-sm"} ${placementClassName} ${
                active
                  ? "border-sky-400 bg-sky-500 text-white shadow-[0_10px_24px_rgba(14,165,233,0.35)]"
                  : "border-white/20 bg-black/45 text-white hover:bg-black/65 hover:border-sky-300/40 hover:text-sky-100 hover:shadow-[0_10px_24px_rgba(14,165,233,0.18)]"
              }`}
              style={active ? undefined : { color: textColor, borderColor: `color-mix(in srgb, ${textColor} 28%, transparent)`, backgroundColor: `color-mix(in srgb, ${textColor} 8%, transparent)` }}
              aria-label={`Move image ${button.value}`}
            >
              {button.label}
            </button>
          );
        })}
      </>
    ) : null;

  if (websiteImageUrl) {
    return (
      <div className="group relative">
        {mediaPositionControls}
        <button
          type="button"
          onClick={editable ? onPickImage : undefined}
          className={`block w-full ${editable ? "cursor-pointer transition hover:opacity-95" : "cursor-default"}`}
          style={{ color: textColor }}
        >
          <img
            src={websiteImageUrl}
            alt="Product screenshot"
            className="block h-full w-full object-cover object-top"
            style={{ height: compact ? 150 : 320 }}
          />
        </button>
      </div>
    );
  }

  return (
    <div className="group relative">
      {mediaPositionControls}
      <button
        type="button"
        onClick={editable ? onPickImage : undefined}
        className={`flex w-full items-center justify-center ${editable ? "cursor-pointer transition" : "cursor-default"}`}
        style={{ height: compact ? 150 : 320, color: textColor }}
      >
        <div className="w-full px-6">
          <div
            className="mx-auto flex w-full max-w-[220px] flex-col items-center gap-4 rounded-[20px] border border-dashed px-6 py-8 text-center"
            style={{
              color: textColor,
              borderColor: `color-mix(in srgb, ${textColor} 28%, transparent)`,
              backgroundColor: `color-mix(in srgb, ${textColor} 6%, transparent)`,
            }}
          >
            <div className="h-10 w-16 rounded-[14px] border" style={{ borderColor: `color-mix(in srgb, ${textColor} 24%, transparent)`, backgroundColor: `color-mix(in srgb, ${textColor} 10%, transparent)` }} />
            <div className="space-y-2">
              <div className="h-2 w-28 rounded-full" style={{ backgroundColor: `color-mix(in srgb, ${textColor} 22%, transparent)` }} />
              <div className="h-2 w-20 rounded-full" style={{ backgroundColor: `color-mix(in srgb, ${textColor} 12%, transparent)` }} />
            </div>
            <span className={compact ? "text-[9px]" : "text-xs"}>Click to upload screenshot</span>
          </div>
        </div>
      </button>
    </div>
  );
}

function EditableText({
  as,
  value,
  editable,
  multiline = false,
  className,
  style,
  placeholder,
  onCommit,
  unstyledWhenEditable = false,
}: {
  as: ElementType;
  value: string;
  editable: boolean;
  multiline?: boolean;
  className?: string;
  style?: CSSProperties;
  placeholder?: string;
  onCommit?: (value: string) => void;
  unstyledWhenEditable?: boolean;
}) {
  const Tag = as;

  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    if (!editable || !onCommit) return;
    onCommit(event.currentTarget.innerText.replace(/\n{3,}/g, "\n\n").trim());
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!editable || multiline) return;
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    }
  };

  return (
    <Tag
      contentEditable={editable}
      suppressContentEditableWarning
      spellCheck={false}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className={`${className ?? ""} ${editable ? (unstyledWhenEditable ? "cursor-text outline-none" : "cursor-text rounded-xl outline-none focus:ring-2 focus:ring-sky-400/60") : ""}`}
      style={style}
      data-placeholder={placeholder}
    >
      {value || placeholder || ""}
    </Tag>
  );
}

function StageShell({
  backgroundColor,
  textColor,
  children,
  compact,
  renderLayer,
  lightweightPreview = false,
  fontFamily,
}: {
  backgroundColor: string;
  textColor: string;
  fontFamily: string;
  children: ReactNode;
  progress: number;
  compact: boolean;
  renderLayer: "full" | "background" | "content";
  lightweightPreview?: boolean;
}) {
  const showBackground = renderLayer !== "content";
  return (
    <div className="relative h-full w-full overflow-hidden" style={{ backgroundColor: showBackground ? backgroundColor : "transparent", color: textColor, fontFamily }}>
      {showBackground ? <div className="absolute inset-0" style={{ background: lightweightPreview ? "linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0) 52%)" : "linear-gradient(180deg, rgba(255,255,255,0.06), rgba(255,255,255,0.02) 28%, rgba(255,255,255,0) 65%), radial-gradient(circle at top, rgba(255,255,255,0.14), transparent 26%)", transform: "scale(1)" }} /> : null}
      {showBackground && !lightweightPreview ? <div className={`absolute left-[8%] top-[12%] rounded-full blur-3xl ${compact ? "h-20 w-20" : "h-36 w-36"}`} style={{ background: `${textColor}18`, transform: "translate3d(0, 0, 0)", opacity: 0.44 }} /> : null}
      {showBackground && !lightweightPreview ? <div className={`absolute right-[10%] top-[20%] rounded-full blur-3xl ${compact ? "h-24 w-24" : "h-48 w-48"}`} style={{ background: `${textColor}12`, transform: "translate3d(0, 0, 0)", opacity: 0.34 }} /> : null}
      {showBackground ? <div className={`absolute bottom-[12%] left-[14%] rotate-12 rounded-[28px] border border-white/10 ${compact ? "h-16 w-16" : "h-24 w-24"}`} style={{ opacity: 0.2, transform: "translate3d(0, 0, 0)" }} /> : null}
      <div className="relative h-full w-full">{children}</div>
    </div>
  );
}

export function SceneStage({
  scene,
  backgroundColor,
  accentColor,
  textColor,
  fontChoice = "jakarta",
  preset,
  performanceMode = "full",
  renderLayer = "full",
  progress = 1,
  compact = false,
  editable = false,
  onSceneChange,
  onRequestLogoUpload,
  onRequestHighlightUpload,
  onRequestAuthorUpload,
  uploadResolution = "540p",
  uploadProfile = "standard",
  renderVideoBackground = false,
  videoBackgroundSrc = "/scene-assets/announcement-backgrounds/announcement-hero-bg.mp4",
}: SceneStageProps) {
  const [isCodeEditorOpen, setIsCodeEditorOpen] = useState(false);
  const [codeDraft, setCodeDraft] = useState(scene.code ?? scene.description);
  const [websiteCaptureUrl, setWebsiteCaptureUrl] = useState("");
  const [websiteCaptureError, setWebsiteCaptureError] = useState("");
  const [websiteCaptureStatus, setWebsiteCaptureStatus] = useState("");
  const [isCapturingWebsite, setIsCapturingWebsite] = useState(false);

  useEffect(() => {
    setWebsiteCaptureUrl("");
    setWebsiteCaptureError("");
    setWebsiteCaptureStatus("");
    setIsCapturingWebsite(false);
  }, [scene.id]);
  const lightweightPreview = performanceMode === "light";
  const exportRender = performanceMode === "export";
  const optimizedLightRender = lightweightPreview && !editable;
  const blurMultiplier = optimizedLightRender ? 0.08 : lightweightPreview ? 0.2 : 1;
  const showSceneBackground = renderLayer !== "content";
  const showSceneContent = renderLayer !== "background";
  const sharedIn = editable ? 1 : motion(progress, 0.06, 0.24);
  const intro = sharedIn;
  const titleIn = sharedIn;
  const subIn = sharedIn;
  const cardIn = sharedIn;
  const outroFade = editable ? 1 : 1 - outroMotion(progress, 0.72, 0.28);
  const announcementLogoCount = scene.type === "announcement-hero" ? scene.projectCount ?? 8 : 0;
  const announcementLastTileDelay = announcementLogoCount > 0 ? 0.04 + Math.max(0, announcementLogoCount - 1) * 0.035 : 0.04;
  const announcementOutroDelay = Math.max(0.84, Math.min(0.93, announcementLastTileDelay + 0.48));
  const announcementOutroFade = 1;
  const isAnnouncementScene = scene.type === "announcement-hero" || scene.type === "split-slogan";
  const promoOutroProgress = editable || isAnnouncementScene ? 0 : outroMotion(progress, 0.78, 0.18);
  const sceneOutroFade = isAnnouncementScene ? 1 : 1;
  const promoLayerOpacity = renderLayer === "background" ? 1 : 1 - promoOutroProgress;
  const s = presetStyles(preset, lightweightPreview);
  const fontFamily = videoFontFamilyMap[fontChoice] ?? videoFontFamilyMap.jakarta;
  const resolvedAccentColor = accentColor || presetAccentColor(preset);
  const elevatedAccentColor = mixHexColors(resolvedAccentColor, "#000000", preset === "black" ? 0.08 : 0.16);
  const accentGlow = hexToRgba(resolvedAccentColor, optimizedLightRender ? 0.16 : 0.28);
  const urlTypingProgress = editable ? 1 : motion(progress, 0.08, 0.34);
  const urlCharacterCount = Math.max(1, Math.min(scene.title.length, Math.ceil((scene.title.length * urlTypingProgress) / 2) * 2));
  const displayedUrl = (editable ? scene.title : scene.title.slice(0, urlCharacterCount)).toLowerCase();
  const urlHover = editable ? 0 : motion(progress, 0.42, 0.1);
    const urlPress = editable ? 0 : motion(progress, 0.56, 0.08);
    const urlBurst = editable ? 0 : motion(progress, 0.62, 0.1);
    const urlFade = editable ? 0 : outroMotion(progress, 0.76, 0.18);
    const introLogoOutro = editable ? 0 : outroMotion(progress, 0.72, 0.2);
    const introTextOutro = editable ? 0 : outroMotion(progress, 0.58, 0.16);
    const introSplitMergeOutro = editable ? 0 : outroMotion(progress, 0.66, 0.18);
    const introSplitTitleIn = editable ? 1 : motion(progress, 0.08, 0.18);
    const introSplitCursorApproach = editable ? 0 : motion(progress, 0.34, 0.14);
    const introSplitCursorPress = editable ? 0 : motion(progress, 0.5, 0.08);
    const introSplitCursorBurst = editable ? 0 : motion(progress, 0.58, 0.08);
    const introSplitTitleClickGlow = editable ? 0 : motion(progress, 0.5, 0.1);
    const introSplitTitleRelease = editable ? 1 : motion(progress, 0.58, 0.08);
    const introSplitTitleFade = editable ? 0 : outroMotion(progress, 0.68, 0.08);
    const introSplitLogoIn = editable ? 1 : motion(progress, 0.72, 0.14);
    const introSplitLogoFly = editable ? 0 : outroMotion(progress, 0.86, 0.14);
    const ctaAppear = editable ? 1 : motion(progress, 0.18, 0.1);
  const ctaHover = editable ? 0 : motion(progress, 0.66, 0.1);
  const ctaPress = editable ? 0 : motion(progress, 0.76, 0.08);
  const ctaBurst = editable ? 0 : motion(progress, 0.8, 0.08);
  const ctaFade = editable ? 0 : outroMotion(progress, 0.88, 0.1);
  const titleSize = compact ? "text-lg" : "text-5xl";
  const midSize = compact ? "text-xs" : "text-lg";
  const descriptionSceneFontSize = getDescriptionLineFontSize([scene.title, scene.subtitle, scene.description], compact);
  const smallSize = compact ? "text-[9px]" : "text-xs";
  const showcaseMediaFirst = scene.mediaPosition === "left";
  const showcaseImageBottom = scene.mediaPosition === "bottom";
  const introTitle = toSentenceCase(scene.title);
  const centerTextTitle = toSentenceCase(scene.title);
  const centerTextBoxIn = editable ? 1 : motion(progress, 0.06, 0.22);
  const sloganVariantIndex = scene.type === "split-slogan" ? getStableVariantIndex(scene.id || scene.name || scene.title, 8) : 0;
  const sloganPalette = [
    { background: "linear-gradient(135deg, #1d4ed8 0%, #7c3aed 52%, #ec4899 100%)", text: "#f8fafc" },
    { background: "linear-gradient(135deg, #0f766e 0%, #14b8a6 45%, #99f6e4 100%)", text: "#062a26" },
    { background: "linear-gradient(135deg, #f97316 0%, #fb7185 48%, #facc15 100%)", text: "#fff7ed" },
    { background: "linear-gradient(135deg, #4f46e5 0%, #06b6d4 46%, #67e8f9 100%)", text: "#ecfeff" },
    { background: "linear-gradient(135deg, #be123c 0%, #7c2d12 50%, #fb7185 100%)", text: "#fff1f2" },
    { background: "linear-gradient(135deg, #84cc16 0%, #22c55e 42%, #bef264 100%)", text: "#10230f" },
    { background: "linear-gradient(135deg, #111827 0%, #7c3aed 44%, #22d3ee 100%)", text: "#f9fafb" },
    { background: "linear-gradient(135deg, #fde047 0%, #fb7185 44%, #f97316 100%)", text: "#3b0a00" },
  ][sloganVariantIndex];
  const splitSloganSource = scene.type === "split-slogan" ? scene.title.toLowerCase() : scene.title;
  const { firstPart: sloganFirstPart, secondPart: sloganSecondPart } = splitSloganText(splitSloganSource);
  const sloganFirstLines = splitTextIntoLines(sloganSecondPart ? `${sloganFirstPart} ...` : sloganFirstPart);
  const sloganSecondLines = splitTextIntoLines(sloganSecondPart ? `... ${sloganSecondPart}` : "");
  const projectTitleEnter = editable ? 1 : motion(progress, 0.04, 0.08);
  const projectTitleExit = editable ? 0 : outroMotion(progress, 0.22, 0.08);
  const sloganFirstExit = editable ? 0 : outroMotion(progress, 0.54, 0.08);
  const sloganSecondExit = editable ? 0 : outroMotion(progress, 0.88, 0.08);

  const updateCenterTextTitle = (value: string) => {
    onSceneChange?.({ title: toSentenceCase(value) });
  };

  const updateIntroTitle = (value: string) => {
    onSceneChange?.({ title: toSentenceCase(value) });
  };

  useEffect(() => {
    if (!isCodeEditorOpen) {
      setCodeDraft(scene.code ?? scene.description);
    }
  }, [scene.code, scene.description, isCodeEditorOpen]);
  const shellOverlay =
    preset === "white"
      ? {
          background:
            "linear-gradient(180deg, rgba(0,0,0,0.03), rgba(0,0,0,0) 48%), radial-gradient(circle at 16% 18%, rgba(15,23,42,0.04), transparent 18%), radial-gradient(circle at 84% 22%, rgba(15,23,42,0.035), transparent 18%)",
        }
      : preset === "black"
        ? {
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0) 50%), radial-gradient(circle at 16% 18%, rgba(255,255,255,0.06), transparent 18%), radial-gradient(circle at 84% 22%, rgba(255,255,255,0.04), transparent 18%)",
          }
      : preset === "premium"
        ? {
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.08), rgba(255,255,255,0) 48%), radial-gradient(circle at 20% 18%, rgba(215,185,138,0.16), transparent 20%), radial-gradient(circle at 82% 22%, rgba(215,185,138,0.09), transparent 18%)",
          }
      : preset === "bold"
        ? {
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0) 50%), linear-gradient(135deg, rgba(255,209,102,0.1) 0 18%, transparent 18% 100%), radial-gradient(circle at 88% 20%, rgba(255,209,102,0.14), transparent 20%)",
          }
      : preset === "editorial"
        ? {
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.26), rgba(255,255,255,0) 50%), radial-gradient(circle at 18% 16%, rgba(154,123,79,0.12), transparent 18%), linear-gradient(90deg, rgba(24,20,17,0.05) 1px, transparent 1px)",
            backgroundSize: "100% 100%, 100% 100%, 28px 28px",
          }
      : preset === "sunset"
        ? {
            background:
              "linear-gradient(180deg, rgba(255,217,179,0.08), rgba(255,217,179,0) 48%), radial-gradient(circle at 18% 18%, rgba(251,146,60,0.22), transparent 18%), radial-gradient(circle at 82% 24%, rgba(255,112,67,0.18), transparent 22%)",
          }
      : preset === "mono"
        ? {
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.06), rgba(255,255,255,0) 46%), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px)",
            backgroundSize: "100% 100%, 32px 32px, 32px 32px",
          }
      : preset === "neon-grid"
      ? {
          background:
            "linear-gradient(180deg, rgba(8,19,33,0.18), rgba(8,19,33,0.02) 45%, rgba(8,19,33,0.22)), linear-gradient(rgba(57,243,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(57,243,255,0.08) 1px, transparent 1px)",
          backgroundSize: "100% 100%, 44px 44px, 44px 44px",
        }
      : preset === "terminal"
        ? {
            background:
              "linear-gradient(180deg, rgba(7,19,12,0.14), rgba(7,19,12,0.02) 55%, rgba(45,255,114,0.06)), linear-gradient(rgba(125,255,155,0.07) 1px, transparent 1px)",
            backgroundSize: "100% 100%, 100% 26px",
          }
      : preset === "blueprint"
        ? {
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.08), rgba(255,255,255,0) 48%), linear-gradient(rgba(124,212,255,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(124,212,255,0.12) 1px, transparent 1px), radial-gradient(circle at 18% 20%, rgba(255,255,255,0.12), transparent 18%)",
            backgroundSize: "100% 100%, 28px 28px, 28px 28px, 100% 100%",
          }
      : preset === "chrome-sport"
        ? {
            background:
              "linear-gradient(115deg, rgba(216,255,62,0.04) 0 18%, transparent 18% 100%), linear-gradient(132deg, rgba(255,255,255,0.06) 0 10%, transparent 10% 100%), radial-gradient(circle at 18% 18%, rgba(155,215,255,0.12), transparent 16%), radial-gradient(circle at 82% 24%, rgba(216,255,62,0.14), transparent 18%), linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0) 44%)",
          }
      : preset === "solar-archive"
        ? {
            background:
              "radial-gradient(circle at 14% 22%, rgba(79,214,255,0.2), transparent 16%), radial-gradient(circle at 82% 18%, rgba(255,107,44,0.24), transparent 18%), linear-gradient(140deg, rgba(255,107,44,0.12) 0 10%, transparent 10% 28%, rgba(79,214,255,0.1) 28% 38%, transparent 38% 100%), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px)",
            backgroundSize: "100% 100%, 100% 100%, 100% 100%, 34px 34px, 34px 34px",
          }
      : preset === "acid-pop"
        ? {
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.16), rgba(255,255,255,0) 42%), radial-gradient(circle at 16% 18%, rgba(255,79,216,0.28), transparent 16%), radial-gradient(circle at 84% 22%, rgba(42,16,255,0.18), transparent 18%), linear-gradient(135deg, rgba(0,0,0,0.08) 0 14%, transparent 14% 100%)",
          }
      : preset === "retro-print"
        ? {
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.34), rgba(255,255,255,0.04) 48%, rgba(255,255,255,0)), radial-gradient(circle at 18% 16%, rgba(201,107,59,0.16), transparent 18%), linear-gradient(90deg, rgba(62,36,24,0.06) 1px, transparent 1px)",
            backgroundSize: "100% 100%, 100% 100%, 24px 24px",
          }
      : preset === "ember-glow"
        ? {
            background:
              "radial-gradient(circle at 20% 18%, rgba(255,138,76,0.22), transparent 20%), radial-gradient(circle at 82% 22%, rgba(255,217,191,0.12), transparent 18%), linear-gradient(180deg, rgba(255,255,255,0.07), rgba(255,255,255,0) 46%), linear-gradient(135deg, rgba(255,90,31,0.08) 0 14%, transparent 14% 100%)",
          }
      : preset === "aurora"
        ? {
            background:
              "linear-gradient(180deg, rgba(233,255,248,0.08), rgba(7,27,47,0.02) 45%, rgba(174,127,255,0.1)), linear-gradient(118deg, rgba(108,246,216,0.12) 0 16%, transparent 16% 35%, rgba(174,127,255,0.1) 35% 48%, transparent 48% 100%)",
          }
      : preset === "magma"
        ? {
            background:
              "radial-gradient(circle at 20% 78%, rgba(255,176,0,0.26), transparent 18%), radial-gradient(circle at 84% 18%, rgba(255,47,31,0.24), transparent 18%), linear-gradient(138deg, rgba(255,47,31,0.16) 0 12%, transparent 12% 34%, rgba(255,176,0,0.1) 34% 42%, transparent 42% 100%)",
          }
      : preset === "bubblegum"
        ? {
            background:
              "radial-gradient(circle at 18% 20%, rgba(255,91,191,0.32), transparent 16%), radial-gradient(circle at 84% 24%, rgba(0,184,255,0.24), transparent 18%), linear-gradient(135deg, rgba(50,16,92,0.08) 0 12%, transparent 12% 28%, rgba(255,91,191,0.12) 28% 38%, transparent 38% 100%)",
          }
      : preset === "porcelain"
        ? {
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.54), rgba(248,251,255,0.12) 48%, rgba(225,25,55,0.04)), radial-gradient(circle at 16% 18%, rgba(225,25,55,0.14), transparent 14%), radial-gradient(circle at 84% 22%, rgba(37,99,235,0.12), transparent 16%)",
          }
      : preset === "paper-cut"
        ? {
            background:
              "radial-gradient(circle at 12% 16%, rgba(217,87,52,0.14), transparent 18%), radial-gradient(circle at 86% 20%, rgba(255,196,90,0.18), transparent 16%), linear-gradient(180deg, rgba(255,255,255,0.32), rgba(255,255,255,0))",
          }
        : preset === "velvet-noir"
          ? {
              background:
                "radial-gradient(circle at 18% 18%, rgba(255,119,170,0.18), transparent 18%), radial-gradient(circle at 82% 24%, rgba(129,79,255,0.16), transparent 20%), linear-gradient(180deg, rgba(255,255,255,0.08), rgba(255,255,255,0))",
            }
          : preset === "mint-pop"
            ? {
                background:
                  "radial-gradient(circle at 16% 18%, rgba(25,198,163,0.16), transparent 18%), radial-gradient(circle at 82% 22%, rgba(255,222,89,0.22), transparent 20%), linear-gradient(180deg, rgba(255,255,255,0.32), rgba(255,255,255,0.04))",
              }
            : preset === "brutalist"
              ? {
                  background:
                    "linear-gradient(180deg, rgba(255,255,255,0.12), rgba(255,255,255,0) 40%), linear-gradient(135deg, rgba(0,0,0,0.08) 25%, transparent 25%), linear-gradient(315deg, rgba(0,0,0,0.05) 25%, transparent 25%)",
                  backgroundSize: "100% 100%, 36px 36px, 36px 36px",
                }
          : preset === "arctic-glass"
            ? {
                background:
                  "radial-gradient(circle at 20% 18%, rgba(255,255,255,0.8), transparent 18%), radial-gradient(circle at 80% 22%, rgba(124,220,255,0.34), transparent 20%), linear-gradient(180deg, rgba(255,255,255,0.42), rgba(223,245,255,0.05) 46%, rgba(20,121,255,0.06))",
              }
            : null;
  const shellDeco =
    preset === "white"
      ? "border-black/10"
      : preset === "black"
        ? "border-white/18"
      : preset === "premium"
        ? "border-[#d7b98a]/22"
      : preset === "bold"
        ? "border-[#ffd166]/24"
      : preset === "editorial"
        ? "border-[#9a7b4f]/22"
      : preset === "sunset"
        ? "border-[#fb923c]/24"
      : preset === "mono"
        ? "border-white/16"
      : preset === "neon-grid"
      ? "border-[#39f3ff]/22"
      : preset === "terminal"
        ? "border-[#2dff72]/24"
      : preset === "blueprint"
        ? "border-[#7cd4ff]/28"
      : preset === "acid-pop"
        ? "border-black/18"
      : preset === "retro-print"
        ? "border-[#c96b3b]/20"
      : preset === "ember-glow"
        ? "border-[#ff8a4c]/22"
      : preset === "aurora"
        ? "border-[#6cf6d8]/24"
      : preset === "magma"
        ? "border-[#ffb000]/24"
      : preset === "bubblegum"
        ? "border-[#32105c]/18"
      : preset === "porcelain"
        ? "border-[#e11937]/18"
      : preset === "paper-cut"
        ? "border-[#d95734]/16"
        : preset === "velvet-noir"
          ? "border-[#ff77aa]/20"
          : preset === "mint-pop"
            ? "border-[#19c6a3]/24"
            : preset === "brutalist"
              ? "border-black/20"
        : preset === "arctic-glass"
          ? "border-[#7cdcff]/30"
          : "border-white/10";
  const updateBullet = (index: number, value: string) => {
    const bullets = [...scene.bullets];
    bullets[index] = value;
    onSceneChange?.({ bullets });
  };
  const updateBulletEmoji = (index: number, value: string) => {
    const bulletEmojis = [...scene.bulletEmojis];
    const bulletImageUrls = [...scene.bulletImageUrls];
    bulletEmojis[index] = value;
    if (value.trim()) bulletImageUrls[index] = "";
    onSceneChange?.({ bulletEmojis, bulletImageUrls });
  };
  const updateBulletImage = async (index: number, value: File | string | null) => {
    const bulletImageUrls = [...scene.bulletImageUrls];
    if (typeof value === "string") bulletImageUrls[index] = value;
    else bulletImageUrls[index] = value ? await fileToStoredUrl(value, uploadResolution, uploadProfile) : "";
    onSceneChange?.({ bulletImageUrls });
  };
  const handleWebsiteCaptureUrlChange = (value: string) => {
    setWebsiteCaptureUrl(value);
    if (websiteCaptureError) setWebsiteCaptureError("");
    if (websiteCaptureStatus) setWebsiteCaptureStatus("");
  };
  const handleWebsiteScreenshotCapture = async () => {
    const trimmedUrl = websiteCaptureUrl.trim();
    if (!trimmedUrl) {
      setWebsiteCaptureError("Add a website URL first.");
      setWebsiteCaptureStatus("");
      return;
    }

    setIsCapturingWebsite(true);
    setWebsiteCaptureError("");
    setWebsiteCaptureStatus("Capturing website screenshot...");

    try {
      const response = await fetch("/api/website-screenshot", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({ url: trimmedUrl }),
      });
      const payload = (await response.json().catch(() => ({}))) as { screenshotImageUrl?: string; error?: string };

      if (!response.ok || !payload.screenshotImageUrl) {
        throw new Error(payload.error || "Could not capture website screenshot.");
      }

      onSceneChange?.({ websiteImageUrl: payload.screenshotImageUrl });
      setWebsiteCaptureStatus("Screenshot applied.");
    } catch (error) {
      setWebsiteCaptureError(error instanceof Error ? error.message : "Could not capture website screenshot.");
      setWebsiteCaptureStatus("");
    } finally {
      setIsCapturingWebsite(false);
    }
  };

  return (
    <StageShell backgroundColor={backgroundColor} textColor={textColor} fontFamily={fontFamily} progress={progress} compact={compact} renderLayer={renderLayer} lightweightPreview={lightweightPreview}>
      {showSceneBackground && shellOverlay ? <div className="pointer-events-none absolute inset-0" style={shellOverlay} /> : null}
      {showSceneBackground ? (
        <StylePresetDecorations
          preset={preset}
          progress={progress}
          compact={compact}
          lightweightPreview={optimizedLightRender}
          accentColor={resolvedAccentColor}
        />
      ) : null}
      {showSceneBackground ? (
        <>
          <div
            className={`pointer-events-none absolute right-[8%] top-[14%] rounded-[32px] border ${shellDeco} ${compact ? "h-16 w-16" : "h-28 w-28"}`}
            style={{
              transform:
                preset === "paper-cut" || preset === "brutalist" || preset === "acid-pop"
                  ? "rotate(-8deg)"
                  : preset === "terminal" || preset === "blueprint"
                    ? "rotate(0deg)"
                    : "rotate(14deg)",
              opacity: preset === "neon-grid" || preset === "terminal" || preset === "blueprint" ? 0.4 : preset === "white" ? 0.14 : 0.24,
            }}
          />
          <div
            className={`pointer-events-none absolute left-[10%] bottom-[14%] rounded-full border ${shellDeco} ${compact ? "h-14 w-14" : "h-24 w-24"}`}
            style={{ opacity: preset === "arctic-glass" || preset === "mint-pop" || preset === "ember-glow" ? 0.34 : preset === "mono" ? 0.12 : 0.2 }}
          />
        </>
      ) : null}
      <div
          className={
            scene.type === "announcement-hero" ||
            scene.type === "split-slogan" ||
            scene.type === "pricing-peek" ||
            scene.type === "brand-reveal-circle" ||
            scene.type === "brand-reveal-logo-click" ||
            scene.type === "brand-reveal-app-open" ||
            scene.type === "brand-reveal-search" ||
            scene.type === "description-wall"
              ? "relative h-full w-full"
              : compact
                ? "relative h-full w-full px-4 py-4"
                : `relative h-full w-full px-8 ${scene.type === "product-showcase" && showcaseImageBottom ? "pt-8 pb-0" : "py-8"}`
          }
      >
      {showSceneContent ? (
        <div
          className="relative h-full w-full"
          style={{
            opacity: isAnnouncementScene ? sceneOutroFade : promoLayerOpacity,
            transform: isAnnouncementScene
              ? `translateY(${-10 * (1 - sceneOutroFade)}px)`
              : `translateY(${-28 * promoOutroProgress}px) scale(${1 - promoOutroProgress * 0.035})`,
            filter: isAnnouncementScene ? undefined : optimizedLightRender ? "none" : `blur(${8 * promoOutroProgress}px)`,
          }}
        >
      {scene.type === "announcement-hero" && (
        <div className="relative flex h-full items-center justify-center overflow-hidden">
          <div className="absolute inset-0">
            {exportRender && !renderVideoBackground ? (
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  opacity: 1,
                  background:
                    "linear-gradient(180deg, rgba(5,10,20,0.08), rgba(5,10,20,0.18)), radial-gradient(circle at 50% 24%, rgba(255,255,255,0.08), transparent 34%), linear-gradient(180deg, rgba(10,16,28,0.86), rgba(8,12,22,0.92))",
                }}
              />
            ) : (
              <video
                className="absolute inset-0 h-full w-full object-cover"
                src={videoBackgroundSrc}
                muted
                playsInline
                autoPlay
                loop
                preload="metadata"
                aria-hidden="true"
                style={{
                  opacity: 1,
                  filter: lightweightPreview ? "saturate(1.08) contrast(1.12) brightness(1.02)" : "saturate(1.12) contrast(1.16) brightness(1.03)",
                }}
              />
            )}
            {Array.from({ length: scene.projectCount ?? 8 }, (_, index) => {
              const totalProjects = scene.projectCount ?? 8;
              const shuffledIndexMap = getAnnouncementShuffledIndexMap(totalProjects);
              const sourceIndex = shuffledIndexMap[index] ?? index;
              const imageUrl = getRenderableImageUrl(scene.projectImageUrls?.[sourceIndex]);
              const { x, y, cellWidth, rowHeight } = getAnnouncementScatterPosition(index, totalProjects, compact);
              const baseCardSize = Math.min(cellWidth, rowHeight) * (compact ? 0.62 : 0.58);
              const cardSize = index % 3 === 0 ? baseCardSize * 0.95 : index % 3 === 2 ? baseCardSize * 1.05 : baseCardSize;
              const tileIn = editable ? 1 : motion(progress, 0.04 + index * 0.035, 0.18);
              const tileZoomProgress = editable ? 1 : motion(progress, 0.18 + index * 0.018, 0.74);
              const tileScale = tileIn * (1 + tileZoomProgress * (compact ? 0.12 : 0.16));

              return (
                <div
                  key={`${scene.id}-announcement-project-${index}`}
                  className="absolute"
                  style={{
                    left: `${x + (cellWidth - cardSize) / 2}%`,
                    top: `${y + (rowHeight - cardSize) / 2}%`,
                    width: `${cardSize}%`,
                    aspectRatio: "1 / 1",
                    transform: `translateY(${18 * (1 - tileIn) - 10 * tileZoomProgress}px) rotate(10deg) scale(${tileScale})`,
                    opacity: tileIn * 0.85,
                  }}
                >
                  <div
                    className={`h-full w-full overflow-hidden ${compact ? "rounded-[22px]" : "rounded-[24px]"} ${imageUrl ? "" : `border ${lightweightPreview ? "" : "backdrop-blur-sm"} ${compact ? "p-3" : "p-4"}`}`}
                    style={
                      imageUrl
                        ? undefined
                        : {
                            background: "rgba(15, 23, 42, 0.72)",
                            borderColor: "rgba(255,255,255,0.1)",
                            boxShadow: "0 18px 44px rgba(0,0,0,0.28)",
                          }
                    }
                  >
                    <div className={`flex h-full w-full items-center justify-center overflow-hidden ${imageUrl ? "" : "rounded-[18px] bg-white/6"}`}>
                      {imageUrl ? (
                        <img src={imageUrl} alt={`Project logo ${sourceIndex + 1}`} className="h-full w-full rounded-[24px] object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-center text-[10px] uppercase tracking-[0.18em] text-white/35">
                          Project {index + 1}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="relative z-10 w-full max-w-5xl">
            <div
              className={`mx-auto ${compact ? "rounded-[30px] px-10 py-[3.25rem]" : "rounded-[38px] px-20 py-[5.5rem]"}`}
              style={{
                maxWidth: compact ? "47rem" : "58rem",
                background: "rgba(0, 0, 0, 0.87)",
                boxShadow: "0 24px 80px rgba(0,0,0,0.42)",
                transform: `translateY(${-18 * (1 - announcementOutroFade)}px) scale(${1 + (1 - announcementOutroFade) * 0.04})`,
                opacity: announcementOutroFade,
              }}
            >
              <div className="text-center">
                <div
                  style={{
                    transform: `translateY(${-14 * (1 - announcementOutroFade)}px) scale(${1 + (1 - announcementOutroFade) * 0.02})`,
                    opacity: announcementOutroFade,
                  }}
                  className={compact ? "space-y-1" : "space-y-2"}
                >
                  <EditableText
                    as="div"
                    value={scene.eyebrow}
                    editable={editable}
                    onCommit={(value) => onSceneChange?.({ eyebrow: value })}
                    className={`${compact ? "text-5xl" : "text-[5.25rem]"} font-black leading-[1.04] tracking-[-0.035em] text-white`}
                    style={{ wordSpacing: "0.08em" }}
                    placeholder="This week on"
                  />
                  <div className="flex items-end justify-center gap-2">
                    <EditableText
                      as="div"
                      value={scene.title}
                      editable={editable}
                      onCommit={(value) => onSceneChange?.({ title: value })}
                      className={`${compact ? "text-5xl" : "text-[5.25rem]"} font-black leading-[1.04] tracking-[-0.035em] text-white`}
                      style={{ wordSpacing: "0.08em" }}
                      placeholder="DevHunt"
                    />
                    <span
                      aria-hidden="true"
                      className={`mb-[0.12em] inline-block ${compact ? "h-1.5 w-10" : "h-2 w-14"}`}
                      style={{ backgroundColor: "#ff5c00" }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

        {scene.type === "brand-reveal" && (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <IntroLogoSlot scene={scene} entryProgress={sharedIn} outroProgress={introLogoOutro} compact={compact} editable={editable} onPickImage={onRequestLogoUpload} lightweightPreview={lightweightPreview} textColor={textColor} />
            <EditableText
              as="h2"
              value={introTitle}
              editable={editable}
              onCommit={updateIntroTitle}
              className={`mt-4 leading-[0.95] ${compact ? "text-2xl" : "text-7xl"} ${s.title} normal-case`}
              style={{ transform: `translateY(${40 * (1 - titleIn) - 42 * introTextOutro}px) scale(${0.9 + titleIn * 0.1 + introTextOutro * 0.04})`, opacity: titleIn * (1 - Math.min(1, introTextOutro * 1.6)), filter: `blur(${16 * blurMultiplier * (1 - titleIn) + 18 * introTextOutro}px)` }}
              placeholder="Scene title"
            />
          </div>
        )}

        {(scene.type === "brand-reveal-logo-click" || scene.type === "brand-reveal-app-open" || scene.type === "brand-reveal-search") && (
          editable ? (
            <div className="relative flex h-full items-center justify-center overflow-hidden px-8">
              <div className={`flex max-w-full items-center justify-center ${scene.type === "brand-reveal-search" ? "flex-col text-center" : "gap-6"}`}>
                <div className="-mb-6 shrink-0">
                  <IntroLogoSlot
                    scene={scene}
                    entryProgress={1}
                    compact={compact}
                    editable
                    onPickImage={onRequestLogoUpload}
                    lightweightPreview={lightweightPreview}
                    textColor={textColor}
                  />
                </div>
                <EditableText
                  as="h2"
                  value={scene.title}
                  editable
                  onCommit={(value) => onSceneChange?.({ title: value })}
                  className={`max-w-[min(70vw,800px)] text-5xl font-bold leading-[0.95] ${s.title} normal-case`}
                  style={{ color: textColor, overflowWrap: "anywhere" }}
                  placeholder="Your product"
                />
              </div>
            </div>
          ) : (
            scene.type === "brand-reveal-search" ? (
              <IntroSearchScene
                progress={progress}
                title={scene.title}
                logoImageUrl={getRenderableImageUrl(scene.logoImageUrl)}
                backgroundColor={backgroundColor}
                textColor={textColor}
                accentColor={resolvedAccentColor}
                fontFamily={fontFamily}
              />
            ) : (
              <IntroClickScene
                variant={scene.type}
                progress={progress}
                title={scene.title}
                logoImageUrl={getRenderableImageUrl(scene.logoImageUrl)}
                backgroundColor={backgroundColor}
                textColor={textColor}
                accentColor={resolvedAccentColor}
                fontFamily={fontFamily}
              />
            )
          )
        )}

        {scene.type === "brand-reveal-circle" && (() => {
          const circleIn = editable ? 1 : motion(progress, 0.06, 0.2);
          const ringOpen = editable ? 1 : motion(progress, 0.4, 0.14);
          const circleOut = editable ? 0 : outroMotion(progress, 0.76, 0.16);
          const circleOpacity = circleIn * (1 - circleOut * 0.92);
          const textIn = editable ? 1 : motion(progress, 0.26, 0.14);
          const textOut = editable ? 0 : outroMotion(progress, 0.58, 0.14);
          const textOpacity = textIn * (1 - Math.min(1, textOut * 1.2));
          const ringThickness = compact ? 26 : 48;
          const titleScale = 0.9 + textIn * 0.1 + ringOpen * 0.02 - textOut * 0.05;

          return (
            <div className="relative flex h-full items-center justify-center overflow-hidden">
              <div className="absolute inset-0">
                <div
                  className="absolute inset-0"
                  style={{
                    backgroundImage:
                      "linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)",
                    backgroundSize: compact ? "28px 28px" : "36px 36px",
                    opacity: 0.28,
                  }}
                />
              </div>
              <div
                className="absolute left-1/2 top-1/2 rounded-full"
                style={{
                  width: compact ? "300px" : "560px",
                  height: compact ? "300px" : "560px",
                  transform: `translate(-50%, -50%) scale(${0.38 + circleIn * 0.62 + ringOpen * 0.04 - circleOut * 0.16})`,
                  opacity: circleOpacity,
                  backgroundColor: resolvedAccentColor,
                  boxShadow: optimizedLightRender ? "none" : `0 0 80px ${hexToRgba(resolvedAccentColor, 0.24)}`,
                }}
              />
              <div
                className="absolute left-1/2 top-1/2 rounded-full"
                style={{
                  width: compact ? `${18 + ringOpen * 236}px` : `${24 + ringOpen * 484}px`,
                  height: compact ? `${18 + ringOpen * 236}px` : `${24 + ringOpen * 484}px`,
                  transform: `translate(-50%, -50%) scale(${0.9 + ringOpen * 0.1})`,
                  opacity: circleOpacity * ringOpen,
                  backgroundColor,
                  boxShadow: optimizedLightRender ? "none" : `0 0 0 ${ringThickness}px ${resolvedAccentColor}`,
                }}
              />
              <div
                className="absolute left-1/2 top-1/2 rounded-full"
                style={{
                  width: compact ? `${250 + ringOpen * 88}px` : `${454 + ringOpen * 136}px`,
                  height: compact ? `${250 + ringOpen * 88}px` : `${454 + ringOpen * 136}px`,
                  transform: `translate(-50%, -50%) scale(${0.92 + ringOpen * 0.08})`,
                  opacity: circleOpacity * ringOpen,
                  border: `${compact ? 10 : 16}px solid ${hexToRgba(resolvedAccentColor, 0.85)}`,
                  boxShadow: optimizedLightRender ? "none" : `0 0 32px ${hexToRgba(resolvedAccentColor, 0.16)}`,
                }}
              />
              <div className="relative z-10 flex w-full flex-col items-center justify-center px-6 text-center">
                <EditableText
                  as="h2"
                  value={introTitle}
                  editable={editable}
                  onCommit={updateIntroTitle}
                  className={`${compact ? "text-4xl" : "text-7xl md:text-[5.8rem]"} ${s.title} uppercase leading-[0.9] tracking-[-0.05em]`}
                  style={{
                    opacity: textOpacity,
                    transform: `translateY(${28 * (1 - textIn) - 32 * textOut}px) scale(${titleScale})`,
                    filter: `blur(${10 * blurMultiplier * (1 - textIn) + 12 * textOut}px)`,
                    textShadow: optimizedLightRender ? "none" : `0 8px 28px ${hexToRgba("#000000", 0.18)}`,
                  }}
                  placeholder="Welcome"
                />
                <div
                  className={`mt-4 rounded-full ${compact ? "h-1.5 w-40" : "h-2 w-64"}`}
                  style={{
                    opacity: textOpacity,
                    transform: `translateY(${20 * (1 - textIn) - 24 * textOut}px) scaleX(${0.6 + textIn * 0.4})`,
                    backgroundColor: textColor,
                    boxShadow: optimizedLightRender ? "none" : `0 0 22px ${hexToRgba(textColor, 0.18)}`,
                  }}
                />
                {scene.subtitle ? (
                  <EditableText
                    as="p"
                    value={scene.subtitle}
                    editable={editable}
                    multiline
                    onCommit={(value) => onSceneChange?.({ subtitle: value })}
                    className={`mt-5 max-w-2xl ${compact ? "text-sm" : "text-lg"} leading-relaxed opacity-[0.82]`}
                    style={{
                      opacity: textOpacity,
                      transform: `translateY(${22 * (1 - textIn) - 24 * textOut}px)`,
                      filter: `blur(${8 * blurMultiplier * (1 - textIn) + 8 * textOut}px)`,
                    }}
                    placeholder="Short supporting line"
                  />
                ) : null}
              </div>
            </div>
          );
        })()}

      {scene.type === "product-showcase" && (
        showcaseImageBottom ? (
          <div className="relative flex h-full flex-col overflow-hidden">
            <div className="relative z-10 max-w-2xl text-left">
              <EditableText as="h2" value={scene.title} editable={editable} onCommit={(value) => onSceneChange?.({ title: value })} className={`mt-4 leading-tight ${titleSize} ${s.title}`} style={{ transform: `translateY(${-24 * (1 - titleIn)}px)`, opacity: titleIn }} placeholder="Title" />
              <EditableText as="p" value={scene.subtitle} editable={editable} multiline onCommit={(value) => onSceneChange?.({ subtitle: value })} className={`mt-5 max-w-xl ${midSize}`} style={revealStyle(subIn, { y: 26, blur: 12, minOpacity: 0 })} placeholder="Subtitle" />
            </div>
            <div
              className={`pointer-events-auto absolute left-1/2 top-[44%] w-[88%] -translate-x-1/2 rounded-[28px] border p-5 ${s.card}`}
              style={{ transform: `translate(-50%, ${34 * (1 - cardIn)}px) scale(${0.92 + cardIn * 0.08})`, opacity: cardIn }}
            >
              <div className="mb-3 flex gap-2"><span className="h-2.5 w-2.5 rounded-full bg-white/60" /><span className="h-2.5 w-2.5 rounded-full bg-white/40" /><span className="h-2.5 w-2.5 rounded-full bg-white/25" /></div>
              <div className={`overflow-hidden rounded-[22px] border border-white/10 bg-black/10 ${compact ? "h-[170px]" : "h-[430px]"}`}>
                <ShowcaseImageSlot
                  scene={scene}
                  compact={compact}
                  editable={editable}
                  onPickImage={onRequestHighlightUpload}
                  onChangeMediaPosition={(value) => onSceneChange?.({ mediaPosition: value })}
                  lightweightPreview={lightweightPreview}
                  textColor={textColor}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="grid h-full items-center gap-8 md:grid-cols-[0.9fr_1.1fr]">
            <div className={`text-left ${showcaseMediaFirst ? "md:order-2" : ""}`}>
              <EditableText as="h2" value={scene.title} editable={editable} onCommit={(value) => onSceneChange?.({ title: value })} className={`mt-4 leading-tight ${titleSize} ${s.title}`} style={{ transform: `translateY(${-24 * (1 - titleIn)}px)`, opacity: titleIn }} placeholder="Title" />
              <EditableText as="p" value={scene.subtitle} editable={editable} multiline onCommit={(value) => onSceneChange?.({ subtitle: value })} className={`mt-5 max-w-xl ${midSize}`} style={revealStyle(subIn, { y: 26, blur: 12, minOpacity: 0 })} placeholder="Subtitle" />
            </div>
            <div className={`w-full rounded-[28px] border p-5 ${s.card} ${showcaseMediaFirst ? "md:order-1" : ""}`} style={{ transform: `translateY(${34 * (1 - cardIn)}px) scale(${0.92 + cardIn * 0.08})`, opacity: cardIn }}>
              <div className="mb-3 flex gap-2"><span className="h-2.5 w-2.5 rounded-full bg-white/60" /><span className="h-2.5 w-2.5 rounded-full bg-white/40" /><span className="h-2.5 w-2.5 rounded-full bg-white/25" /></div>
              <div className="overflow-hidden rounded-[22px] border border-white/10 bg-black/10">
                <ShowcaseImageSlot
                  scene={scene}
                  compact={compact}
                  editable={editable}
                  onPickImage={onRequestHighlightUpload}
                  onChangeMediaPosition={(value) => onSceneChange?.({ mediaPosition: value })}
                  lightweightPreview={lightweightPreview}
                  textColor={textColor}
                />
              </div>
            </div>
          </div>
        )
      )}

      {scene.type === "feature-grid" && (
        <div className="flex h-full flex-col justify-center">
          <div className="text-center">
            <EditableText as="h2" value={scene.title} editable={editable} onCommit={(value) => onSceneChange?.({ title: value })} className={`mt-4 leading-tight ${compact ? "text-2xl" : "text-6xl"} ${s.title}`} style={{ transform: `translateY(${20 * (1 - titleIn)}px)`, opacity: titleIn }} placeholder="Title" />
          </div>
          <div className="mx-auto mt-8 grid w-full max-w-3xl gap-3">
            {scene.bullets.map((bullet, index) => {
              const itemIn = editable ? 1 : motion(progress, 0.1 + index * 0.05, 0.24);
              return (
                <div key={`${scene.id}-feature-${index}`} className={`rounded-[22px] border p-4 text-left ${s.card}`} style={{ transform: `translateY(${22 * (1 - itemIn)}px) scale(${0.92 + itemIn * 0.08})`, opacity: itemIn }}>
                  {editable ? (
                    <EditableCardItem
                      text={bullet}
                      emoji={scene.bulletEmojis[index]}
                      imageUrl={scene.bulletImageUrls[index]}
                      compact={compact}
                      textClassName={compact ? "text-base font-medium" : "text-xl font-semibold"}
                      animatedProgress={editable ? undefined : progress}
                      accentClassName={s.accent}
                      onTextChange={(value) => updateBullet(index, value)}
                      onEmojiChange={(value) => updateBulletEmoji(index, value)}
                      onImageChange={(file) => updateBulletImage(index, file)}
                    />
                  ) : (
                    <div className="flex items-center gap-4">
                      <div className="mb-0 shrink-0">
                        <BulletMarker emoji={scene.bulletEmojis[index]} imageUrl={scene.bulletImageUrls[index]} accentClassName={s.accent} compact={compact} animatedProgress={editable ? undefined : progress} />
                      </div>
                      <p className={compact ? "text-lg font-semibold leading-snug" : "text-3xl font-semibold leading-tight"} style={revealStyle(itemIn, { x: -8, y: 0, blur: 6, minOpacity: 0 })}>
                        {bullet}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {scene.type === "audience-reveal" && (() => {
        const audienceWords = scene.bullets.filter((word) => word.trim().length > 0);
        const words = audienceWords.length > 0 ? audienceWords : ["Developers", "Marketers", "Founders"];
        const logoIn = editable ? 1 : motion(progress, 0.04, 0.2);
        const titleReveal = editable ? 1 : motion(progress, 0.14, 0.2);
        const labelIn = editable ? 1 : motion(progress, 0.26, 0.16);
        const rotationStart = 0.34;
        const rotationSpan = 0.56;
        const rotationProgress = editable ? 0 : Math.min(1, Math.max(0, (progress - rotationStart) / rotationSpan));
        const activeIndex = editable ? 0 : Math.min(words.length - 1, Math.floor(rotationProgress * words.length));
        const wordLocalProgress = editable ? 0 : rotationProgress * words.length - activeIndex;
        const wordIn = editable ? 1 : Math.min(1, wordLocalProgress / 0.35);
        const wordOut = editable ? 0 : Math.max(0, (wordLocalProgress - 0.75) / 0.25);
        const wordOpacity = editable ? 1 : wordIn * (1 - wordOut);
        const wordShift = editable ? 0 : (1 - wordIn) * 26 - wordOut * 26;
        const wordBlur = editable ? 0 : (1 - wordIn) * 8 + wordOut * 8;
        return (
          <div className="relative flex h-full flex-col items-center justify-center px-6 text-center">
            <div
              className="pointer-events-none absolute left-1/2 top-1/2 -z-10 rounded-full"
              style={{
                width: compact ? "320px" : "620px",
                height: compact ? "320px" : "620px",
                transform: `translate(-50%, -50%) scale(${0.7 + logoIn * 0.3})`,
                background: `radial-gradient(circle, ${accentGlow} 0%, transparent 68%)`,
                opacity: 0.9 * logoIn,
              }}
            />
            <div style={{ transform: `translateY(${20 * (1 - logoIn)}px) scale(${0.9 + logoIn * 0.1})`, opacity: logoIn }}>
              <IntroLogoSlot
                scene={scene}
                entryProgress={logoIn}
                compact={compact}
                editable={editable}
                onPickImage={onRequestLogoUpload}
                lightweightPreview={lightweightPreview}
                textColor={textColor}
              />
            </div>
            <EditableText
              as="h2"
              value={scene.title}
              editable={editable}
              onCommit={(value) => onSceneChange?.({ title: value })}
              className={`mx-auto max-w-4xl leading-[0.95] ${compact ? "text-3xl" : "text-6xl md:text-7xl"} ${s.title}`}
              style={{ transform: `translateY(${22 * (1 - titleReveal)}px)`, opacity: titleReveal, filter: `blur(${(1 - titleReveal) * 6}px)` }}
              placeholder="Scene title"
            />
            <div className="mt-8 flex flex-col items-center" style={{ opacity: labelIn }}>
              <span className={`uppercase tracking-[0.32em] ${compact ? "text-[10px]" : "text-sm"} ${s.italic}`} style={{ opacity: 0.7 }}>
                {scene.eyebrow || "Perfect for"}
              </span>
              <div className={`relative mt-3 flex items-center justify-center ${compact ? "h-12" : "h-24"}`} style={{ minWidth: compact ? "220px" : "420px" }}>
                {editable ? (
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {words.map((word, index) => (
                      <input
                        key={`${scene.id}-audience-${index}`}
                        value={word}
                        onChange={(event) => updateBullet(index, event.target.value)}
                        className={`min-w-0 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-center outline-none focus:border-sky-400 ${compact ? "text-lg font-semibold" : "text-3xl font-semibold"}`}
                        placeholder="Audience"
                      />
                    ))}
                  </div>
                ) : (
                  <span
                    key={`${scene.id}-audience-active-${activeIndex}`}
                    className={`block font-semibold leading-none ${compact ? "text-3xl" : "text-6xl md:text-7xl"} ${s.title}`}
                    style={{ opacity: wordOpacity, transform: `translateY(${wordShift}px)`, filter: `blur(${wordBlur}px)` }}
                  >
                    {words[activeIndex]}
                  </span>
                )}
              </div>
              {!editable ? (
                <div className="mt-4 flex items-center justify-center gap-2">
                  {words.map((word, index) => (
                    <span
                      key={`${scene.id}-audience-dot-${index}`}
                      className={`h-1.5 rounded-full transition-all ${index === activeIndex ? "w-6" : "w-1.5"}`}
                      style={{ backgroundColor: index === activeIndex ? resolvedAccentColor : hexToRgba(textColor, 0.25) }}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        );
      })()}

      {scene.type === "code-preview" && (
          <div className="flex h-full items-center justify-center px-4">
            <CodePreviewCard
              code={scene.code ?? scene.description}
              progress={editable ? 1 : progress}
              compact={compact}
              editable={editable}
              accentColor={elevatedAccentColor}
              onClick={editable ? () => setIsCodeEditorOpen(true) : undefined}
            />
          </div>
        )}

        {scene.type === "code-review" && (() => {
          const codeOnLeft = scene.mediaPosition !== "right";
          const codeCard = (
            <div className="group relative w-full">
              <CodePreviewCard
                code={scene.code ?? scene.description}
                progress={editable ? 1 : progress}
                compact={compact}
                editable={editable}
                accentColor={elevatedAccentColor}
                className={compact ? "mx-auto max-w-[360px]" : "mx-auto max-w-[540px]"}
                onClick={editable ? () => setIsCodeEditorOpen(true) : undefined}
              />
              {editable ? (
                <>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      onSceneChange?.({ mediaPosition: "left" });
                    }}
                    className={`absolute left-3 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border text-sm font-semibold transition duration-200 opacity-0 group-hover:opacity-100 hover:scale-110 hover:-translate-y-1/2 ${
                      codeOnLeft
                        ? "border-sky-400 bg-sky-500 text-white shadow-[0_10px_24px_rgba(14,165,233,0.35)]"
                        : "border-white/20 bg-black/45 text-white hover:bg-black/65 hover:border-sky-300/40 hover:text-sky-100 hover:shadow-[0_10px_24px_rgba(14,165,233,0.18)]"
                    }`}
                    aria-label="Move code left"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      onSceneChange?.({ mediaPosition: "right" });
                    }}
                    className={`absolute right-3 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border text-sm font-semibold transition duration-200 opacity-0 group-hover:opacity-100 hover:scale-110 hover:-translate-y-1/2 ${
                      !codeOnLeft
                        ? "border-sky-400 bg-sky-500 text-white shadow-[0_10px_24px_rgba(14,165,233,0.35)]"
                        : "border-white/20 bg-black/45 text-white hover:bg-black/65 hover:border-sky-300/40 hover:text-sky-100 hover:shadow-[0_10px_24px_rgba(14,165,233,0.18)]"
                    }`}
                    aria-label="Move code right"
                  >
                    →
                  </button>
                </>
              ) : null}
            </div>
          );

          const textPanel = (
            <div className={`w-full ${compact ? "max-w-[300px]" : "max-w-[460px]"}`}>
              <div className={`${compact ? "px-2" : "px-4"}`}>
                <EditableText
                  as="h2"
                  value={scene.title}
                  editable={editable}
                  onCommit={(value) => onSceneChange?.({ title: value })}
                  className={`${compact ? "text-3xl" : "text-5xl md:text-6xl"} ${s.title} leading-[0.94] tracking-[-0.06em]`}
                  style={revealStyle(editable ? 1 : motion(progress, 0.12, 0.14), { y: 18, blur: optimizedLightRender ? 0 : 8, minOpacity: 0 })}
                  placeholder="Readable structure"
                />
                <EditableText
                  as="p"
                  value={scene.subtitle}
                  editable={editable}
                  multiline
                  onCommit={(value) => onSceneChange?.({ subtitle: value })}
                  className={`mt-4 ${compact ? "text-base" : "text-xl"} leading-relaxed opacity-[0.84]`}
                  style={revealStyle(editable ? 1 : motion(progress, 0.24, 0.14), { y: 14, blur: optimizedLightRender ? 0 : 6, minOpacity: 0 })}
                  placeholder="Explain the implementation beside the snippet"
                />
              </div>
            </div>
          );

          return (
            <div className="flex h-full items-center justify-center px-4">
              <div className={`grid w-full max-w-6xl items-center gap-8 ${compact ? "grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]" : "grid-cols-2 gap-12"}`}>
                {codeOnLeft ? (
                  <>
                    {codeCard}
                    {textPanel}
                  </>
                ) : (
                  <>
                    {textPanel}
                    {codeCard}
                  </>
                )}
              </div>
            </div>
          );
        })()}

        {scene.type === "brand-reveal-alt" && (
          <div className="relative h-full overflow-hidden">
            {editable ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-10 px-8 text-center">
                <div className="relative flex aspect-square items-center justify-center rounded-full border border-white/12 bg-white/[0.03] shadow-[0_24px_80px_rgba(0,0,0,0.18)]"
                  style={{
                    width: compact ? "180px" : "320px",
                    height: compact ? "180px" : "320px",
                  }}
                >
                  <div className="absolute inset-[10%] rounded-full border border-white/10" />
                  <div className="absolute inset-[22%] rounded-full border border-white/8" />
                  <div className="relative flex h-full w-full items-center justify-center rounded-full bg-black/10 p-6">
                    {getRenderableImageUrl(scene.logoImageUrl) ? (
                      <button
                        type="button"
                        onClick={onRequestLogoUpload}
                        className="flex items-center justify-center rounded-full border border-white/10 bg-white/[0.04] p-3 shadow-[0_16px_40px_rgba(0,0,0,0.14)] transition hover:scale-105"
                        style={{
                          width: compact ? "140px" : "196px",
                          height: compact ? "140px" : "196px",
                        }}
                      >
                        <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-white/[0.06] p-1.5">
                          <img
                            src={getRenderableImageUrl(scene.logoImageUrl) ?? ""}
                            alt="Project logo"
                            className="h-full w-full rounded-full object-cover"
                          />
                        </div>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onRequestLogoUpload}
                        className="flex items-center justify-center rounded-full border border-dashed border-white/18 bg-white/[0.04] text-white/80 transition hover:scale-105"
                        style={{
                          width: compact ? "140px" : "196px",
                          height: compact ? "140px" : "196px",
                        }}
                      >
                        <div className="flex flex-col items-center gap-2 text-center">
                          <span className={compact ? "text-2xl" : "text-3xl"}>+</span>
                          <span className={compact ? "text-[9px]" : "text-[11px]"}>Upload logo</span>
                        </div>
                      </button>
                    )}
                  </div>
                </div>
                <EditableText
                  as="h2"
                  value={introTitle}
                  editable={editable}
                  onCommit={updateIntroTitle}
                  className={`mx-auto max-w-5xl leading-[0.9] ${compact ? "text-4xl" : "text-7xl md:text-[5.8rem]"} ${s.title} normal-case`}
                  placeholder="Scene title"
                />
              </div>
            ) : null}
              {!editable ? (
                <>
                  <div className="pointer-events-none absolute inset-0">
                    <div
                      className="absolute left-1/2 top-1/2 rounded-full border border-white/10 bg-white/[0.03]"
                      style={{
                        width: compact ? "180px" : "320px",
                        height: compact ? "180px" : "320px",
                        transform: `translate(-50%, -50%) scale(${0.8 + introSplitLogoIn * 0.2 + introSplitLogoFly * 0.65})`,
                        opacity: 0.12 * introSplitLogoIn * (1 - introSplitLogoFly),
                      }}
                    />
                    <div
                      className="absolute left-1/2 top-1/2 rounded-full border border-white/8"
                      style={{
                        width: compact ? "124px" : "244px",
                        height: compact ? "124px" : "244px",
                        transform: `translate(-50%, -50%) scale(${0.86 + introSplitLogoIn * 0.14 + introSplitLogoFly * 0.5})`,
                        opacity: 0.18 * introSplitLogoIn * (1 - introSplitLogoFly),
                      }}
                    />
                  </div>
                  <div className="absolute inset-0 flex items-center justify-center px-8 text-center">
                    <div className="relative">
                      <EditableText
                        as="h2"
                        value={introTitle}
                        editable={editable}
                        onCommit={updateIntroTitle}
                        className={`mx-auto max-w-5xl leading-[0.9] ${compact ? "text-4xl" : "text-7xl md:text-[5.8rem]"} ${s.title} normal-case`}
                        style={{
                          transform: `translateY(${20 * (1 - introSplitTitleIn)}px) scale(${
                            0.94 +
                            introSplitTitleIn * 0.06 -
                            introSplitCursorPress * 0.08 +
                            introSplitTitleRelease * 0.08 +
                            introSplitTitleClickGlow * 0.02
                          })`,
                          opacity: introSplitTitleIn * (1 - introSplitTitleFade),
                          filter: `blur(${8 * blurMultiplier * (1 - introSplitTitleIn) + 12 * introSplitTitleFade}px) brightness(${1 + introSplitTitleClickGlow * 0.12})`,
                          color: mixHexColors(textColor, resolvedAccentColor, Math.min(0.26, introSplitTitleClickGlow * 0.26)),
                          textShadow:
                            introSplitTitleClickGlow > 0.01
                              ? `0 0 ${16 + introSplitTitleClickGlow * 30}px ${hexToRgba(resolvedAccentColor, 0.3 + introSplitTitleClickGlow * 0.2)}, 0 0 ${3 + introSplitTitleClickGlow * 8}px ${hexToRgba(resolvedAccentColor, 0.22)}`
                              : "none",
                        }}
                        placeholder="Scene title"
                      />
                      {!optimizedLightRender ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute left-1/2 top-1/2 rounded-full border"
                          style={{
                            width: `${80 + introSplitCursorBurst * 180}px`,
                            height: `${28 + introSplitCursorBurst * 84}px`,
                            transform: "translate(-50%, -50%)",
                            opacity: introSplitCursorBurst > 0.04 ? (1 - introSplitCursorBurst) * 0.4 : 0,
                            borderColor: hexToRgba(resolvedAccentColor, 0.28 * (1 - introSplitCursorBurst)),
                            boxShadow: `0 0 ${16 + introSplitCursorBurst * 24}px ${hexToRgba(resolvedAccentColor, 0.12 * (1 - introSplitCursorBurst))}`,
                          }}
                        />
                      ) : null}
                    </div>
                  </div>
                  <div
                    className="pointer-events-none absolute"
                    style={{
                      left: "50%",
                      top: compact ? "55%" : "58%",
                      transform: `translate(-50%, -50%) translate(${(optimizedLightRender ? 110 : 168) * (1 - introSplitCursorApproach)}px, ${(optimizedLightRender ? 46 : 76) * (1 - introSplitCursorApproach) - introSplitCursorPress * 8}px) scale(${1 - introSplitCursorPress * 0.08}) rotate(-8deg)`,
                      opacity: (1 - introSplitTitleFade) * (1 - Math.min(1, introSplitCursorBurst * 1.4)),
                    }}
                  >
                    <svg
                      viewBox="0 0 64 72"
                      className={compact ? "h-10 w-8" : "h-16 w-12"}
                      fill="none"
                    >
                      <path
                        d="M10 7 V63 L31 38 H56 L10 7 Z"
                        fill="#ffffff"
                        stroke="#0f172a"
                        strokeWidth="5.5"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    </svg>
                    {!optimizedLightRender ? (
                      <span
                        className="absolute left-[62%] top-[54%] rounded-full border"
                        style={{
                          width: `${10 + introSplitCursorBurst * 18}px`,
                          height: `${10 + introSplitCursorBurst * 18}px`,
                          transform: "translate(-50%, -50%)",
                          opacity: introSplitCursorBurst > 0.05 ? (1 - introSplitCursorBurst) * 0.55 : 0,
                          borderColor: hexToRgba(resolvedAccentColor, 0.3 * (1 - introSplitCursorBurst)),
                        }}
                      />
                    ) : null}
                  </div>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div
                      className="relative flex aspect-square items-center justify-center rounded-full border border-white/12 bg-white/[0.03] shadow-[0_24px_80px_rgba(0,0,0,0.18)]"
                      style={{
                        width: compact ? "180px" : "320px",
                        height: compact ? "180px" : "320px",
                        transform: `scale(${0.82 + introSplitLogoIn * 0.18 + introSplitLogoFly * 2.4})`,
                        opacity: introSplitLogoIn * (1 - introSplitLogoFly),
                        filter: `blur(${26 * introSplitLogoFly}px)`,
                        transformOrigin: "center center",
                      }}
                    >
                      <div className="absolute inset-[10%] rounded-full border border-white/10" />
                      <div className="absolute inset-[22%] rounded-full border border-white/8" />
                      <div className="relative flex h-full w-full items-center justify-center rounded-full bg-black/10 p-6">
                        {getRenderableImageUrl(scene.logoImageUrl) ? (
                          <button
                            type="button"
                            onClick={editable ? onRequestLogoUpload : undefined}
                            className={`${editable ? "cursor-pointer transition hover:scale-105" : "cursor-default"} flex items-center justify-center rounded-full border border-white/10 bg-white/[0.04] p-3 shadow-[0_16px_40px_rgba(0,0,0,0.14)]`}
                            style={{
                              width: compact ? "140px" : "196px",
                              height: compact ? "140px" : "196px",
                            }}
                          >
                            <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-white/[0.06] p-1.5">
                              <img
                                src={getRenderableImageUrl(scene.logoImageUrl) ?? ""}
                                alt="Project logo"
                                className="h-full w-full rounded-full object-cover"
                              />
                            </div>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={editable ? onRequestLogoUpload : undefined}
                            className={`${editable ? "cursor-pointer transition hover:scale-105" : "cursor-default"} flex items-center justify-center rounded-full border border-dashed border-white/18 bg-white/[0.04] text-white/80`}
                            style={{
                              width: compact ? "140px" : "196px",
                              height: compact ? "140px" : "196px",
                            }}
                          >
                            <div className="flex flex-col items-center gap-2 text-center">
                              <span className={compact ? "text-2xl" : "text-3xl"}>+</span>
                              <span className={compact ? "text-[9px]" : "text-[11px]"}>Upload logo</span>
                            </div>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              ) : null}
          </div>
        )}

      {scene.type === "slogan" && (
        <div className="absolute inset-0 overflow-hidden text-center">
          <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
            <img
              src="/lottie/slogan.gif"
              alt=""
              className="slogan-gif-background"
              style={{ opacity: 1, transform: `scale(${1 + (1 - titleIn) * 0.02})` }}
            />
          </div>
          <div className="relative z-10 flex h-full items-center justify-center px-6">
            <EditableText
              as="h2"
              value={scene.title}
              editable={editable}
              onCommit={(value) => onSceneChange?.({ title: value })}
              className={`${compact ? "text-3xl" : "text-6xl md:text-7xl"} mx-auto max-w-4xl font-semibold leading-[0.92] tracking-[-0.06em] text-white`}
              style={{
                transform: `translateY(${42 * (1 - titleIn)}px) scale(${0.9 + titleIn * 0.1})`,
                opacity: titleIn,
              }}
              placeholder="Title"
            />
          </div>
        </div>
      )}

      {scene.type === "split-slogan" && (
        <div className="absolute inset-0 overflow-hidden text-center" style={{ background: sloganPalette.background }}>
          <div className="relative z-10 flex h-full items-center justify-center">
            <div className="mx-auto flex w-[88%] max-w-6xl flex-col items-center justify-center">
              <div className="relative min-h-[12rem] w-full">
                {scene.subtitle ? (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <p
                      className={`${compact ? "text-7xl" : "text-[5.75rem] md:text-[7rem]"} w-full text-center font-black leading-[1.02] tracking-[0.01em]`}
                      style={{
                        color: sloganPalette.text,
                        transform: `translateY(${-24 * projectTitleExit}px) scale(${1 - projectTitleExit * 0.06})`,
                        opacity: projectTitleEnter * (1 - projectTitleExit),
                      }}
                    >
                      {scene.subtitle}
                    </p>
                  </div>
                ) : null}
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="mx-auto flex w-[88%] max-w-6xl flex-col items-center justify-center text-center">
                    {sloganFirstLines.map((line, index) => {
                      const lineIn = editable ? 1 : motion(progress, 0.34 + index * 0.08, 0.08);
                      return (
                        <p
                          key={`split-slogan-first-${index}`}
                          className={`${compact ? "text-[2.9rem]" : "text-[4.25rem] md:text-[5rem]"} w-full text-center font-black leading-[1.06] tracking-[0.015em]`}
                          style={{
                            color: sloganPalette.text,
                            transform: `translateY(${18 * (1 - lineIn) - 20 * sloganFirstExit}px)`,
                            opacity: lineIn * (1 - sloganFirstExit),
                          }}
                        >
                          {line}
                        </p>
                      );
                    })}
                  </div>
                </div>
                {sloganSecondPart ? (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="mx-auto flex w-[92%] max-w-[72rem] flex-col items-center justify-center text-center">
                      {sloganSecondLines.map((line, index) => {
                        const lineIn = editable ? 1 : motion(progress, 0.68 + index * 0.08, 0.08);
                        return (
                        <p
                          key={`split-slogan-second-${index}`}
                            className={`${compact ? "text-[3.25rem]" : "text-[5rem] md:text-[5.9rem]"} w-full text-center font-black leading-[1.04] tracking-[0.015em]`}
                          style={{
                            color: sloganPalette.text,
                            transform: `translateY(${18 * (1 - lineIn) - 20 * sloganSecondExit}px)`,
                              opacity: lineIn * (1 - sloganSecondExit),
                            }}
                          >
                            {line}
                          </p>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}

      {scene.type === "description" && (
        <div className={`relative flex h-full items-center overflow-hidden ${compact ? "-mx-4 -my-4" : "-mx-8 -my-8"}`}>
          <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
            <svg
              viewBox="0 0 1280 720"
              preserveAspectRatio="none"
              className="h-full w-full"
              style={{ opacity: editable ? 0.94 : 0.9 }}
            >
              <path
                d="M -280 140 C -60 -40, 120 60, 280 240 S 520 620, 700 560 S 960 220, 1140 320 S 1400 700, 1660 180"
                fill="none"
                stroke={elevatedAccentColor}
                strokeWidth={compact ? 18 : 26}
                strokeLinecap="round"
                style={{
                  filter: optimizedLightRender ? "none" : lightweightPreview ? "drop-shadow(0 0 8px rgba(0,0,0,0.08))" : `drop-shadow(0 0 18px ${accentGlow})`,
                  strokeDasharray: 2200,
                  strokeDashoffset: editable ? 0 : 2200 * (1 - motion(progress, 0.04, 0.66)),
                  transform: optimizedLightRender ? "translate(0px, 0px)" : `translate(${Math.sin((editable ? 0.7 : progress) * 4.6) * 8}px, ${Math.cos((editable ? 0.7 : progress) * 4.1) * 6}px)`,
                  transformOrigin: "center",
                }}
              />
            </svg>
          </div>
          <div className={`relative w-full text-left ${compact ? "px-4 py-4" : "px-8 py-8"}`}>
            <div className="relative">
              <EditableText
                as="h2"
                value={scene.title}
                editable={editable}
                onCommit={(value) => onSceneChange?.({ title: value })}
                className={`${s.title} max-w-[96%] leading-[0.98] tracking-[-0.07em]`}
                style={{
                  ...revealStyle(editable ? 1 : motion(progress, 0.18, 0.14), { y: 20, blur: optimizedLightRender ? 0 : 8, minOpacity: 0 }),
                  fontSize: descriptionSceneFontSize,
                }}
                placeholder="Line 1"
              />
              <EditableText
                as="h2"
                value={scene.subtitle}
                editable={editable}
                onCommit={(value) => onSceneChange?.({ subtitle: value })}
                className={`mt-3 max-w-[96%] ${s.title} leading-[0.98] tracking-[-0.07em]`}
                style={{
                  ...revealStyle(editable ? 1 : motion(progress, 0.38, 0.14), { y: 22, blur: optimizedLightRender ? 0 : 8, minOpacity: 0 }),
                  fontSize: descriptionSceneFontSize,
                }}
                placeholder="Line 2"
              />
              <EditableText
                as="h2"
                value={scene.description}
                editable={editable}
                onCommit={(value) => onSceneChange?.({ description: value })}
                className={`mt-3 max-w-[96%] ${s.title} leading-[0.98] tracking-[-0.07em]`}
                style={{
                  ...revealStyle(editable ? 1 : motion(progress, 0.58, 0.14), { y: 24, blur: optimizedLightRender ? 0 : 8, minOpacity: 0 }),
                  fontSize: descriptionSceneFontSize,
                }}
                placeholder="Line 3"
              />
            </div>
          </div>
        </div>
      )}

      {scene.type === "description-wall" && (
        <div className="relative h-full w-full overflow-hidden">
          <DescriptionWallScene
            progress={progress}
            title={scene.title}
            subtitle={scene.subtitle}
            description={scene.description}
            backgroundColor={backgroundColor}
            textColor={textColor}
            accentColor={resolvedAccentColor}
            fontFamily={fontFamily}
            showText={!editable}
          />
          {editable ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
              <EditableText
                as="h2"
                value={scene.title}
                editable
                onCommit={(value) => onSceneChange?.({ title: value })}
                className={`${s.title} max-w-[96%] leading-[0.98] tracking-[-0.04em]`}
                style={{ color: textColor, fontSize: descriptionSceneFontSize }}
                placeholder="Line 1"
              />
              <EditableText
                as="h2"
                value={scene.subtitle}
                editable
                onCommit={(value) => onSceneChange?.({ subtitle: value })}
                className={`mt-2 max-w-[96%] ${s.title} leading-[0.98] tracking-[-0.04em]`}
                style={{ color: textColor, fontSize: descriptionSceneFontSize }}
                placeholder="Line 2"
              />
              <EditableText
                as="h2"
                value={scene.description}
                editable
                onCommit={(value) => onSceneChange?.({ description: value })}
                className={`mt-2 max-w-[96%] ${s.title} leading-[0.98] tracking-[-0.04em]`}
                style={{ color: textColor, fontSize: descriptionSceneFontSize }}
                placeholder="Line 3"
              />
            </div>
          ) : null}
        </div>
      )}

      {scene.type === "pricing" && (
        <div className="flex h-full items-center justify-center px-6">
          <div className="w-full max-w-6xl">
            <div className="text-center">
              <EditableText
                as="h2"
                value={scene.title}
                editable={editable}
                onCommit={(value) => onSceneChange?.({ title: value })}
                className={`${compact ? "text-3xl" : "text-6xl md:text-7xl"} ${s.title} leading-[0.94] tracking-[-0.06em]`}
                style={revealStyle(editable ? 1 : motion(progress, 0.1, 0.14), { y: 18, blur: optimizedLightRender ? 0 : 8, minOpacity: 0 })}
                placeholder="Pricing"
              />
              <EditableText
                as="p"
                value={scene.subtitle}
                editable={editable}
                multiline
                onCommit={(value) => onSceneChange?.({ subtitle: value })}
                className={`mx-auto mt-4 max-w-3xl ${midSize} opacity-[0.82]`}
                style={revealStyle(editable ? 1 : motion(progress, 0.22, 0.14), { y: 16, blur: optimizedLightRender ? 0 : 8, minOpacity: 0 })}
                placeholder="Simple pricing"
              />
            </div>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {scene.bullets.map((bullet, index) => {
                const itemIn = editable ? 1 : motion(progress, 0.2 + index * 0.08, 0.18);
                const featured = index === 1;
                const planTitles = scene.pricingPlanTitles ?? [];
                const planDescriptions = scene.pricingPlanDescriptions ?? [];
                const planTitle = planTitles[index] || (index === 0 ? "Starter" : index === 1 ? "Pro" : "Team");
                const planDescription =
                  planDescriptions[index] ||
                  (index === 0 ? "Great for small launches and demos." : index === 1 ? "Best balance of speed and polish." : "Everything a growing team needs.");
                return (
                  <div
                    key={`${scene.id}-pricing-${index}`}
                    className={`relative rounded-[30px] border p-6 ${featured ? "translate-y-[-8px]" : ""} ${s.card}`}
                    style={{ transform: `translateY(${18 * (1 - itemIn)}px) scale(${0.95 + itemIn * 0.05})`, opacity: itemIn }}
                  >
                    <EditableText
                      as="p"
                      value={planTitle}
                      editable={editable}
                      onCommit={(value) =>
                        onSceneChange?.({
                          pricingPlanTitles: planTitles.map((item, planIndex) => (planIndex === index ? value : item)),
                        })
                      }
                      className="text-xs uppercase tracking-[0.24em] opacity-55"
                      style={revealStyle(itemIn, { y: 8, blur: editable ? 0 : 4, minOpacity: 0 })}
                      placeholder={index === 0 ? "Starter" : index === 1 ? "Pro" : "Team"}
                    />
                    <EditableText
                      as="div"
                      value={bullet}
                      editable={editable}
                      onCommit={(value) => updateBullet(index, value)}
                      className={`mt-4 ${compact ? "text-2xl" : "text-5xl"} font-semibold leading-[0.92] tracking-[-0.07em] ${s.title}`}
                      style={revealStyle(itemIn, { y: 10, blur: editable ? 0 : 6, minOpacity: 0 })}
                      placeholder="Plan"
                    />
                    <div className="mt-4 h-1.5 w-20 rounded-full" style={{ backgroundColor: featured ? elevatedAccentColor : resolvedAccentColor }} />
                    <EditableText
                      as="p"
                      value={planDescription}
                      editable={editable}
                      multiline
                      onCommit={(value) =>
                        onSceneChange?.({
                          pricingPlanDescriptions: planDescriptions.map((item, planIndex) => (planIndex === index ? value : item)),
                        })
                      }
                      className={`mt-4 ${compact ? "text-sm" : "text-lg"} leading-relaxed opacity-75`}
                      style={revealStyle(itemIn, { y: 8, blur: editable ? 0 : 4, minOpacity: 0 })}
                      placeholder={index === 0 ? "Great for small launches and demos." : index === 1 ? "Best balance of speed and polish." : "Everything a growing team needs."}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {scene.type === "center-text" && (
        <div className="relative flex h-full items-center justify-center overflow-hidden px-6">
          <div className="absolute inset-0 overflow-hidden">
            <div
              className="absolute inset-0"
              style={{
                backgroundImage:
                  "linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)",
                backgroundSize: "72px 72px",
                transform: `translate3d(${(motion(progress, 0.12, 0.18) - 0.5) * 18}px, ${(motion(progress, 0.28, 0.18) - 0.5) * 14}px, 0)`,
                opacity: 0.14,
              }}
            />
          </div>
          <div className="relative z-10 w-full max-w-4xl text-center">
            <div
              className={`relative mx-auto w-full rounded-[36px] border ${compact ? "px-8 py-8" : "px-12 py-10"}`}
              style={{
                maxWidth: compact ? "34rem" : "46rem",
                borderColor: `color-mix(in srgb, ${resolvedAccentColor} 26%, transparent)`,
                background: `linear-gradient(180deg, color-mix(in srgb, ${resolvedAccentColor} 24%, transparent), color-mix(in srgb, ${elevatedAccentColor} 14%, transparent))`,
                boxShadow: `0 0 0 1px color-mix(in srgb, ${resolvedAccentColor} 12%, transparent), 0 18px 60px rgba(0,0,0,0.18)`,
                backdropFilter: "blur(10px)",
                transform: `translate3d(0, ${(motion(progress, 0.22, 0.28) - 0.5) * 6}px, 0) scale(${0.96 + centerTextBoxIn * 0.04})`,
                opacity: 0.12 + centerTextBoxIn * 0.8,
              }}
            >
              <EditableText
                as="h2"
                value={centerTextTitle}
                editable={editable}
                onCommit={updateCenterTextTitle}
                className={`${compact ? "text-3xl" : "text-5xl md:text-7xl"} ${s.title} normal-case whitespace-normal break-normal leading-[0.98] tracking-[-0.055em]`}
                style={revealStyle(editable ? 1 : motion(progress, 0.12, 0.18), { y: 18, blur: optimizedLightRender ? 0 : 8, minOpacity: 0 })}
                placeholder="Bring the message to the center"
              />
            </div>
          </div>
        </div>
      )}

      {scene.type === "process" && (
        <div className="flex h-full items-center justify-center px-6">
          <div className="w-full max-w-6xl">
            <div className="text-center">
              <EditableText
                as="h2"
                value={scene.title}
                editable={editable}
                onCommit={(value) => onSceneChange?.({ title: value })}
                className={`${compact ? "text-3xl" : "text-6xl md:text-7xl"} ${s.title} leading-[0.94] tracking-[-0.06em]`}
                style={revealStyle(editable ? 1 : motion(progress, 0.1, 0.14), { y: 18, blur: optimizedLightRender ? 0 : 8, minOpacity: 0 })}
                placeholder="Process"
              />
              <EditableText
                as="p"
                value={scene.subtitle}
                editable={editable}
                multiline
                onCommit={(value) => onSceneChange?.({ subtitle: value })}
                className={`mx-auto mt-4 max-w-3xl ${midSize} opacity-[0.82]`}
                style={revealStyle(editable ? 1 : motion(progress, 0.22, 0.14), { y: 16, blur: optimizedLightRender ? 0 : 8, minOpacity: 0 })}
                placeholder="Three steps"
              />
            </div>
            <div className="mt-8 grid gap-3 md:grid-cols-3">
              {scene.bullets.map((bullet, index) => {
                const itemIn = editable ? 1 : motion(progress, 0.18 + index * 0.08, 0.18);
                const stepDescriptions = scene.processStepDescriptions ?? [];
                const stepDescription =
                  stepDescriptions[index] ||
                  (index === 0 ? "Set the direction." : index === 1 ? "Build the core scene." : "Export and share.");
                return (
                  <div
                    key={`${scene.id}-process-${index}`}
                    className={`rounded-[26px] border p-5 ${s.card}`}
                    style={{ transform: `translateY(${18 * (1 - itemIn)}px) scale(${0.95 + itemIn * 0.05})`, opacity: itemIn }}
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex h-11 w-11 items-center justify-center rounded-full border text-sm font-semibold" style={{ borderColor: `color-mix(in srgb, ${textColor} 22%, transparent)`, color: textColor }}>
                        {index + 1}
                      </div>
                      <div className="h-1 flex-1 rounded-full bg-white/10">
                        <div className="h-full rounded-full" style={{ width: `${100 - index * 14}%`, backgroundColor: index === 1 ? elevatedAccentColor : resolvedAccentColor }} />
                      </div>
                    </div>
                    <EditableText
                      as="div"
                      value={bullet}
                      editable={editable}
                      onCommit={(value) => updateBullet(index, value)}
                      className={`mt-5 ${compact ? "text-xl" : "text-4xl"} font-semibold leading-[0.96] tracking-[-0.06em] ${s.title}`}
                      style={revealStyle(itemIn, { y: 10, blur: editable ? 0 : 6, minOpacity: 0 })}
                      placeholder="Step"
                    />
                    <EditableText
                      as="p"
                      value={stepDescription}
                      editable={editable}
                      multiline
                      onCommit={(value) =>
                        onSceneChange?.({
                          processStepDescriptions: stepDescriptions.map((item, stepIndex) => (stepIndex === index ? value : item)),
                        })
                      }
                      className={`mt-3 ${compact ? "text-sm" : "text-base"} leading-relaxed opacity-75`}
                      style={revealStyle(itemIn, { y: 8, blur: editable ? 0 : 4, minOpacity: 0 })}
                      placeholder={index === 0 ? "Set the direction." : index === 1 ? "Build the core scene." : "Export and share."}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {scene.type === "website-url" && (
        <div className={`flex h-full items-center justify-center overflow-hidden text-center ${compact ? "-mx-4 -my-4" : "-mx-8 -my-8"}`}>
          <div
            className="relative w-full"
            style={{
              transform: `scale(${1 + urlFade * (optimizedLightRender ? 0.08 : 0.12)})`,
              opacity: 1 - urlFade,
            }}
          >
            <div
              style={{
                transform: `translateY(${-42 * urlFade}px) scale(${1 + urlHover * (optimizedLightRender ? 0.012 : 0.02) - urlPress * (optimizedLightRender ? 0.035 : 0.06) + urlBurst * (optimizedLightRender ? 0.04 : 0.08) + urlFade * (optimizedLightRender ? 0.04 : 0.08)})`,
                opacity: 1 - urlFade,
              }}
            >
              <div
                className={`mx-auto flex items-center gap-4 rounded-full border ${compact ? "px-5 py-4" : "px-7 py-5"} ${s.card}`}
                style={{
                  width: compact ? "88%" : "82%",
                  maxWidth: compact ? "720px" : "980px",
                  backgroundColor: "rgba(255, 255, 255, 0.08)",
                }}
              >
                <span
                  aria-hidden="true"
                  className={`flex shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/8 ${compact ? "h-10 w-10" : "h-14 w-14"}`}
                >
                  <svg viewBox="0 0 24 24" className={compact ? "h-4 w-4" : "h-6 w-6"} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
                    <circle cx="11" cy="11" r="6.5" />
                    <path d="M16 16l4.5 4.5" />
                  </svg>
                </span>
                <div className="min-w-0 flex-1 text-left">
                  <div className="inline-flex max-w-full items-end">
                    <EditableText
                      as="h2"
                      value={displayedUrl}
                      editable={editable}
                      onCommit={(value) => onSceneChange?.({ title: value.toLowerCase() })}
                      className={`${compact ? "text-xl" : "text-4xl md:text-5xl"} max-w-5xl font-medium leading-[0.92] tracking-[-0.05em] lowercase`}
                      style={{
                        opacity: 1 - urlFade,
                        filter: optimizedLightRender ? "none" : `brightness(${1 + urlPress * 0.12})`,
                      }}
                      placeholder="website.com"
                    />
                    {!editable ? (
                      <span
                        aria-hidden="true"
                        className="ml-1 shrink-0 rounded-full bg-current"
                        style={{
                          width: compact ? "2px" : "3px",
                          height: compact ? "28px" : "42px",
                          opacity: urlTypingProgress < 1 ? 0.9 : 0,
                        }}
                      />
                    ) : null}
                  </div>
                </div>
                {!editable ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute"
                      style={{
                        left: compact ? "50%" : "50%",
                        top: compact ? "61%" : "63%",
                        transform: `translate(-50%, -50%) translate(${(optimizedLightRender ? 120 : 180) * (1 - urlHover)}px, ${(optimizedLightRender ? 72 : 110) * (1 - urlHover) + 8 - urlPress * (optimizedLightRender ? 5 : 8)}px) scale(${1 - urlPress * (optimizedLightRender ? 0.04 : 0.08)}) rotate(-8deg)`,
                        opacity: optimizedLightRender ? (1 - urlFade) * (1 - Math.min(1, urlBurst * 1.8)) : (1 - urlFade) * (1 - Math.min(1, urlBurst * 1.35)),
                      }}
                    >
                    <svg
                      viewBox="0 0 64 72"
                      className={compact ? "h-10 w-8" : "h-16 w-12"}
                      fill="none"
                    >
                      <path
                        d="M10 7 V63 L31 38 H56 L10 7 Z"
                        fill="#ffffff"
                        stroke="#0f172a"
                        strokeWidth="5.5"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    </svg>
                    {!optimizedLightRender ? (
                      <span
                        className="absolute left-[62%] top-[54%] rounded-full border"
                        style={{
                          width: `${10 + urlBurst * 20}px`,
                          height: `${10 + urlBurst * 20}px`,
                          transform: "translate(-50%, -50%)",
                          opacity: urlBurst > 0.06 ? (1 - urlBurst) * 0.55 : 0,
                          borderColor: hexToRgba(resolvedAccentColor, 0.3 * (1 - urlBurst)),
                        }}
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}

      {scene.type === "website-scroll" && (
        <div className="flex h-full items-center justify-center">
            <WebsiteScrollFrame
              scene={scene}
              cardClassName={s.card}
              style={{ transform: `translateY(${24 * (1 - cardIn)}px) scale(${optimizedLightRender ? 0.97 + cardIn * 0.03 : 0.94 + cardIn * 0.06})`, opacity: cardIn }}
              compact={compact}
              progress={progress}
              editable={editable}
              onPickImage={onRequestHighlightUpload}
              captureUrl={websiteCaptureUrl}
              captureError={websiteCaptureError}
              captureStatus={websiteCaptureStatus}
              isCapturing={isCapturingWebsite}
              onCaptureUrlChange={handleWebsiteCaptureUrlChange}
              onCaptureWebsite={handleWebsiteScreenshotCapture}
              onChangeMediaPosition={(value) => onSceneChange?.({ mediaPosition: value })}
              lightweightPreview={lightweightPreview}
              textColor={textColor}
              tilted
            />
        </div>
      )}

      {scene.type === "pricing-peek" && (
        <div className="relative flex h-full items-stretch justify-center overflow-hidden">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                `radial-gradient(circle at 50% 42%, ${hexToRgba(resolvedAccentColor, 0.22)} 0%, transparent 32%), radial-gradient(circle at 50% 100%, ${hexToRgba(elevatedAccentColor, 0.18)} 0%, transparent 42%)`,
              opacity: editable ? 0.9 : 0.82,
            }}
          />
          <div className="relative z-10 h-full w-full pt-8">
            <div className="px-6 pt-12 text-center">
              <EditableText
                as="h2"
                value={scene.title}
                editable={editable}
                onCommit={(value) => onSceneChange?.({ title: value })}
                className={`${compact ? "text-3xl" : "text-6xl md:text-7xl"} ${s.title} leading-[0.94] tracking-[-0.06em]`}
                style={revealStyle(editable ? 1 : motion(progress, 0.08, 0.14), { y: 18, blur: optimizedLightRender ? 0 : 8, minOpacity: 0 })}
                placeholder="Choose a plan"
              />
              <EditableText
                as="p"
                value={scene.subtitle}
                editable={editable}
                multiline
                onCommit={(value) => onSceneChange?.({ subtitle: value })}
                className={`mx-auto mt-4 max-w-3xl ${midSize} opacity-[0.82]`}
                style={revealStyle(editable ? 1 : motion(progress, 0.2, 0.14), { y: 14, blur: optimizedLightRender ? 0 : 8, minOpacity: 0 })}
                placeholder="Simple pricing"
              />
            </div>
            <div className={`absolute inset-x-0 bottom-0 flex items-end justify-center ${compact ? "h-[250px]" : "h-[390px]"}`}>
              {scene.bullets.map((bullet, index) => {
                const itemIn = editable ? 1 : motion(progress, 0.2 + index * 0.07, 0.18);
                const featured = index === 1;
                const planTitles = scene.pricingPlanTitles ?? [];
                const planDescriptions = scene.pricingPlanDescriptions ?? [];
                const planTitle = planTitles[index] || (index === 0 ? "Starter" : index === 1 ? "Pro" : "Team");
                const planDescription =
                  planDescriptions[index] ||
                  (index === 0 ? "Launch quickly with the essentials." : index === 1 ? "Most popular for polished weekly content." : "Full flexibility for growing teams.");
                const cardWidth = compact ? 220 : 340;
                const cardHeight = compact ? (featured ? 215 : 178) : featured ? 328 : 266;
                const xOffset = compact ? (index === 0 ? -194 : index === 1 ? 0 : 194) : index === 0 ? -326 : index === 1 ? 0 : 326;
                const baseRotate = index === 0 ? -6 : index === 2 ? 6 : 0;
                const sideOpacity = featured ? 1 : 0.94;
                return (
                  <div
                    key={`${scene.id}-pricing-peek-${index}`}
                    className={`absolute top-auto rounded-[30px] border p-6 ${s.card}`}
                    style={{
                      width: cardWidth,
                      height: cardHeight,
                      left: "50%",
                      bottom: 0,
                      marginLeft: -(cardWidth / 2),
                      opacity: itemIn * sideOpacity,
                      transform: `translateX(${xOffset}px) translateY(${24 * (1 - itemIn)}px) scale(${0.94 + itemIn * 0.06}) rotate(${baseRotate * (featured ? 0 : 1)}deg)`,
                      borderColor: featured
                        ? `color-mix(in srgb, ${resolvedAccentColor} 42%, rgba(255,255,255,0.24))`
                        : `color-mix(in srgb, ${textColor} 18%, transparent)`,
                      background: featured
                        ? `linear-gradient(180deg, color-mix(in srgb, ${resolvedAccentColor} 18%, rgba(255,255,255,0.06)), rgba(255,255,255,0.04))`
                        : `linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0.025))`,
                      boxShadow: featured
                        ? `0 28px 60px ${hexToRgba(resolvedAccentColor, 0.18)}`
                        : "0 18px 46px rgba(2,6,23,0.3)",
                      zIndex: featured ? 4 : 2,
                    }}
                  >
                    <EditableText
                      as="p"
                      value={planTitle}
                      editable={editable}
                      onCommit={(value) =>
                        onSceneChange?.({
                          pricingPlanTitles: planTitles.map((item, planIndex) => (planIndex === index ? value : item)),
                        })
                      }
                      className="text-xs uppercase tracking-[0.24em] opacity-55"
                      style={revealStyle(itemIn, { y: 8, blur: editable ? 0 : 4, minOpacity: 0 })}
                      placeholder={index === 0 ? "Starter" : index === 1 ? "Pro" : "Team"}
                    />
                    <EditableText
                      as="div"
                      value={bullet}
                      editable={editable}
                      onCommit={(value) => updateBullet(index, value)}
                      className={`mt-4 ${compact ? "text-2xl" : "text-5xl"} font-semibold leading-[0.92] tracking-[-0.07em] ${s.title}`}
                      style={revealStyle(itemIn, { y: 10, blur: editable ? 0 : 6, minOpacity: 0 })}
                      placeholder="$49"
                    />
                    <div className="mt-4 h-1.5 w-20 rounded-full" style={{ backgroundColor: featured ? elevatedAccentColor : resolvedAccentColor }} />
                    <EditableText
                      as="p"
                      value={planDescription}
                      editable={editable}
                      multiline
                      onCommit={(value) =>
                        onSceneChange?.({
                          pricingPlanDescriptions: planDescriptions.map((item, planIndex) => (planIndex === index ? value : item)),
                        })
                      }
                      className={`mt-4 ${compact ? "text-sm" : "text-lg"} leading-relaxed opacity-75`}
                      style={revealStyle(itemIn, { y: 8, blur: editable ? 0 : 4, minOpacity: 0 })}
                      placeholder="Describe this plan"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {scene.type === "website-scroll-front" && (
        <div className="flex h-full items-center justify-center">
            <WebsiteScrollFrame
              scene={scene}
              cardClassName={s.card}
              style={{ transform: `translateY(${24 * (1 - cardIn)}px) scale(${optimizedLightRender ? 0.97 + cardIn * 0.03 : 0.94 + cardIn * 0.06})`, opacity: cardIn }}
              compact={compact}
              progress={progress}
              editable={editable}
              onPickImage={onRequestHighlightUpload}
              captureUrl={websiteCaptureUrl}
              captureError={websiteCaptureError}
              captureStatus={websiteCaptureStatus}
              isCapturing={isCapturingWebsite}
              onCaptureUrlChange={handleWebsiteCaptureUrlChange}
              onCaptureWebsite={handleWebsiteScreenshotCapture}
              lightweightPreview={lightweightPreview}
              textColor={textColor}
              tilted={false}
            />
        </div>
      )}

      {scene.type === "quote" && (
        <div className="flex h-full items-center justify-center text-center">
          <div className={`max-w-4xl rounded-[28px] border px-6 py-8 ${s.card}`} style={{ transform: `translateY(${24 * (1 - cardIn)}px) scale(${0.95 + cardIn * 0.05})`, opacity: cardIn }}>
            <QuoteAuthorPhoto scene={scene} entryProgress={editable ? 1 : motion(progress, 0.08, 0.14)} compact={compact} editable={editable} onPickImage={onRequestAuthorUpload} textColor={textColor} />
            <EditableText
              as="h2"
              value={scene.title}
              editable={editable}
              multiline
              onCommit={(value) => onSceneChange?.({ title: value })}
              className={`leading-tight ${compact ? "text-base" : "text-4xl"} ${s.title} ${s.italic}`}
              style={revealStyle(editable ? 1 : motion(progress, 0.22, 0.16), { y: 18, blur: 10, minOpacity: 0 })}
              placeholder="Quote"
            />
            {scene.subtitle || editable ? (
              <EditableText
                as="p"
                value={scene.subtitle}
                editable={editable}
                multiline
                onCommit={(value) => onSceneChange?.({ subtitle: value })}
                className={`mt-5 ${midSize} opacity-75`}
                style={revealStyle(editable ? 1 : motion(progress, 0.42, 0.16), { y: 14, blur: 8, minOpacity: 0 })}
                placeholder="Author"
              />
            ) : null}
          </div>
        </div>
      )}

      {scene.type === "cta" && (
        <div className="flex h-full items-center justify-center text-center">
          <div
            className="relative max-w-4xl"
            style={{
              transform: `scale(${1 + ctaFade * (optimizedLightRender ? 0.1 : 0.18)}) translateY(${-48 * ctaFade}px)`,
              opacity: 1 - ctaFade,
              filter: optimizedLightRender ? "none" : `blur(${14 * ctaFade}px)`,
            }}
          >
            <EditableText
              as="h2"
              value={scene.title}
              editable={editable}
              onCommit={(value) => onSceneChange?.({ title: value })}
              className={`mt-4 leading-tight ${titleSize} ${s.title}`}
              style={revealStyle(editable ? 1 : motion(progress, 0.08, 0.16), { y: 18, blur: 10, minOpacity: 0 })}
              placeholder="Title"
            />
            {scene.subtitle || editable ? (
              <EditableText
                as="p"
                value={scene.subtitle}
                editable={editable}
                multiline
                onCommit={(value) => onSceneChange?.({ subtitle: value })}
                className={`mx-auto mt-5 max-w-2xl ${midSize}`}
                style={revealStyle(editable ? 1 : motion(progress, 0.24, 0.16), { y: 16, blur: 10, minOpacity: 0 })}
                placeholder="Subtitle"
              />
            ) : null}
            <div className="relative mx-auto mt-8 inline-flex">
              <div
                className={`mx-auto inline-flex rounded-full border ${compact ? "px-8 py-4 text-sm" : "px-12 py-5 text-xl"} ${s.card}`}
                style={{
                  ...revealStyle(editable ? 1 : ctaAppear, { y: 14, blur: 8, minOpacity: 0 }),
                  transform: `translateY(${14 * (1 - ctaAppear)}px) scale(${1 + ctaHover * (optimizedLightRender ? 0.035 : 0.06) - ctaPress * (optimizedLightRender ? 0.1 : 0.18) + ctaBurst * (optimizedLightRender ? 0.12 : 0.24) + ctaFade * (optimizedLightRender ? 0.04 : 0.1)})`,
                  filter: optimizedLightRender ? "none" : `brightness(${1 + ctaHover * 0.1 + ctaPress * 0.38 + ctaBurst * 0.18})`,
                  backgroundColor: `rgba(255,255,255,${0.03 + ctaPress * 0.26 + ctaBurst * 0.14})`,
                  boxShadow: optimizedLightRender
                    ? "none"
                    : `0 0 0 ${6 + ctaPress * 18}px rgba(255,255,255,${0.05 + ctaPress * 0.12}), 0 12px 32px rgba(255,255,255,${0.04 + ctaBurst * 0.1})`,
                  pointerEvents: editable ? "auto" : progress >= 0.78 ? "auto" : "none",
                }}
              >
                <EditableText
                  as="span"
                  value={scene.description}
                  editable={editable}
                  onCommit={(value) => onSceneChange?.({ description: value })}
                  className="font-semibold"
                  unstyledWhenEditable
                  placeholder="Get started"
                />
              </div>
              {!editable && !optimizedLightRender ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-1/2 rounded-full"
                  style={{
                    width: `${12 + ctaBurst * 128}px`,
                    height: `${12 + ctaBurst * 128}px`,
                    transform: "translate(-50%, -50%)",
                    opacity: ctaBurst > 0.02 ? (1 - ctaBurst) * 1 : 0,
                    background: "transparent",
                    boxShadow: `0 0 0 ${12 + ctaBurst * 36}px rgba(255,255,255,${0.18 * (1 - ctaBurst)})`,
                  }}
                />
              ) : null}
            </div>
          </div>
        </div>
      )}

      {scene.type === "cta-panel" && (
        <div className="flex h-full items-center justify-center">
          <div
            className={`relative w-full rounded-[34px] border ${compact ? "max-w-[34rem] px-8 py-8" : "max-w-5xl px-12 py-12"} ${s.card}`}
            style={{
              transform: `translateY(${26 * (1 - cardIn) - 30 * ctaFade}px) scale(${0.94 + cardIn * 0.06 + ctaHover * 0.015})`,
              opacity: cardIn * (1 - ctaFade),
              filter: optimizedLightRender ? "none" : `blur(${8 * ctaFade}px)`,
              boxShadow: optimizedLightRender ? "none" : `0 24px 70px ${hexToRgba(resolvedAccentColor, 0.14)}`,
              overflow: "hidden",
            }}
          >
            <div
              className="pointer-events-none absolute -right-12 -top-12 rounded-full"
              style={{
                width: compact ? "120px" : "180px",
                height: compact ? "120px" : "180px",
                background: `radial-gradient(circle, ${hexToRgba(resolvedAccentColor, 0.34)} 0%, transparent 70%)`,
                opacity: 0.8,
              }}
            />
            <div
              className="pointer-events-none absolute -left-16 bottom-[-3.5rem] rounded-full"
              style={{
                width: compact ? "160px" : "240px",
                height: compact ? "160px" : "240px",
                background: `radial-gradient(circle, ${hexToRgba(elevatedAccentColor, 0.2)} 0%, transparent 72%)`,
                opacity: 0.9,
              }}
            />
            <div className="relative z-10">
              <EditableText
                as="h2"
                value={scene.title}
                editable={editable}
                onCommit={(value) => onSceneChange?.({ title: value })}
                className={`mt-5 ${compact ? "text-3xl" : "text-6xl md:text-7xl"} ${s.title} max-w-4xl leading-[0.92] tracking-[-0.06em]`}
                style={revealStyle(editable ? 1 : motion(progress, 0.16, 0.16), { y: 18, blur: 8, minOpacity: 0 })}
                placeholder="Title"
              />
              <EditableText
                as="p"
                value={scene.subtitle}
                editable={editable}
                multiline
                onCommit={(value) => onSceneChange?.({ subtitle: value })}
                className={`mt-5 max-w-3xl ${compact ? "text-sm" : "text-lg"} leading-relaxed opacity-[0.82]`}
                style={revealStyle(editable ? 1 : motion(progress, 0.28, 0.16), { y: 14, blur: 8, minOpacity: 0 })}
                placeholder="Subtitle"
              />
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <div
                  className={`inline-flex items-center justify-center rounded-[20px] font-semibold ${compact ? "min-w-[180px] px-7 py-4 text-sm" : "min-w-[240px] px-10 py-5 text-lg"}`}
                  style={{
                    ...revealStyle(editable ? 1 : ctaAppear, { y: 14, blur: 8, minOpacity: 0 }),
                    backgroundColor: resolvedAccentColor,
                    color: mixHexColors("#111111", resolvedAccentColor, 0.18),
                    boxShadow: optimizedLightRender ? "none" : `0 18px 38px ${hexToRgba(resolvedAccentColor, 0.3)}`,
                    transform: `translateY(${12 * (1 - ctaAppear)}px) scale(${1 + ctaHover * 0.03 - ctaPress * 0.08 + ctaBurst * 0.08})`,
                  }}
                >
                  <EditableText
                    as="span"
                    value={scene.description}
                    editable={editable}
                    onCommit={(value) => onSceneChange?.({ description: value })}
                    className="font-semibold"
                    unstyledWhenEditable
                    placeholder="Get started"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
        </div>
      ) : null}
      </div>
      {scene.type === "code-preview" || scene.type === "code-review" ? (
        <CodeEditorModal
          isOpen={isCodeEditorOpen && editable}
          title={scene.name}
          code={codeDraft}
          onChange={setCodeDraft}
          onClose={() => {
            setIsCodeEditorOpen(false);
            setCodeDraft(scene.code ?? scene.description);
          }}
          onApply={() => {
            onSceneChange?.({ code: codeDraft, description: codeDraft });
            setIsCodeEditorOpen(false);
          }}
        />
      ) : null}
    </StageShell>
  );
}
