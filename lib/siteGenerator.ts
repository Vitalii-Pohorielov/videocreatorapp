"use server";

import { isIP } from "node:net";

import { getFeatureAnimatedIcons } from "@/lib/animatedFeatureIcons";
import { generateIttenPalette } from "@/lib/ittenPalette";
import { createScene, getRandomAudienceTitle, presetDefaults, type ExportSettings, type Scene, type SceneTrack, type TemplatePreset, type VideoFontChoice } from "@/lib/sceneDefinitions";
import { splitSloganIntoThreeLines } from "@/lib/sloganLines";
import { captureWebsiteScreenshotWithFinalUrl } from "@/lib/websiteScreenshot";

type ScrapedSiteData = {
  sourceUrl: string;
  productUrl: string;
  siteName: string;
  pageName: string;
  title: string;
  description: string;
  longDescription: string;
  headings: string[];
  paragraphs: string[];
  bullets: string[];
  featureCandidates: string[];
  cta: string[];
  ogImageUrl: string;
  logoImageUrl: string;
  screenshotImageUrls: string[];
  priceLines: string[];
  contactDetails: string[];
  socialLinks: string[];
};

const maxInlineScreenshotBytes = 10 * 1024 * 1024;
const supportedInlineImageTypes = new Set(["image/avif", "image/gif", "image/jpeg", "image/png", "image/svg+xml", "image/webp"]);

function getSafeImageUrl(value: string) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username ||
      url.password ||
      !hostname ||
      isIP(hostname) ||
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal")
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

async function fetchInlineImageDataUrl(inputUrl: string) {
  if (/^data:image\//i.test(inputUrl)) return inputUrl;

  let currentUrl = inputUrl;
  try {
    for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
      const safeUrl = getSafeImageUrl(currentUrl);
      if (!safeUrl) return "";

      const response = await fetch(safeUrl, {
        redirect: "manual",
        signal: AbortSignal.timeout(12000),
        headers: { accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*;q=0.9" },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location || redirectCount === 3) return "";
        currentUrl = new URL(location, safeUrl).toString();
        continue;
      }
      if (!response.ok || !response.body) return "";

      const contentType = (response.headers.get("content-type") ?? "").split(";", 1)[0]?.trim().toLowerCase() ?? "";
      if (!supportedInlineImageTypes.has(contentType)) return "";
      const contentLength = Number(response.headers.get("content-length") ?? 0);
      if (contentLength > maxInlineScreenshotBytes) return "";

      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > maxInlineScreenshotBytes) {
          await reader.cancel();
          return "";
        }
        chunks.push(value);
      }

      return `data:${contentType};base64,${Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("base64")}`;
    }
  } catch {
    return "";
  }

  return "";
}

async function inlineFallbackScreenshotImage(scraped: ScrapedSiteData) {
  const candidates = uniqueNonEmpty([...scraped.screenshotImageUrls, scraped.ogImageUrl], 3);
  for (const candidate of candidates) {
    const dataUrl = await fetchInlineImageDataUrl(candidate);
    if (dataUrl) {
      scraped.screenshotImageUrls = uniqueNonEmpty([dataUrl, ...scraped.screenshotImageUrls], 6);
      scraped.ogImageUrl = dataUrl;
      return;
    }
  }
}

export type GeneratedProjectPayload = {
  projectName: string;
  slogan: string;
  audienceWords?: string[];
  sceneTrack: SceneTrack;
  exportSettings: ExportSettings;
};

type ExtractedSiteBrief = {
  name: string;
  slogan: string[];
  description: string;
  price: string[];
  stepsToUse: string[];
  cta: string;
  features: string[];
};

type GeneratedBrandBrief = {
  name: string;
  slogan: string[];
  description: string;
  features: string[];
  stepsToUse: string[];
  cta: string;
  urlLabel: string;
  audience: string[];
};

type ExtractedSiteSnapshot = {
  url: string;
  domainLabel: string;
  pathname: string;
  isSubpage: boolean;
  pageSlugLabel: string;
  productName: string;
  title: string;
  description: string;
  longDescription: string;
  headings: string[];
  paragraphs: string[];
  bullets: string[];
  featureCandidates: string[];
  cta: string[];
  priceLines: string[];
  contactDetails: string[];
  socialLinks: string[];
  productUrl: string;
  logoImageUrl: string;
  screenshotImageUrls: string[];
};

type SemanticAnalysis = {
  productName: string;
  whatItIs: string;
  targetAudience: string;
  mainProblem: string;
  mainValueProposition: string;
  emotionalHook: string;
  keyBenefits: string[];
  proofPoints: string[];
  adTone: string;
  callToAction: string;
  hasProcess: boolean;
  processSteps: string[];
};

type MarketingPackage = {
  hooks: string[];
  coreAngle: string;
  slogans: string[];
  primaryNarrative: string;
  sceneStrategy: string[];
  brief: GeneratedBrandBrief;
};

type VideoScriptScene = {
  scene: number;
  type: SupportedGeneratedSceneType;
  text: string;
  visual: string;
  voiceover: string;
  duration: number;
  eyebrow: string;
  title: string;
  subtitle: string;
  description: string;
  bullets: string[];
  processStepDescriptions?: string[];
  mediaPosition?: "left" | "right" | "bottom";
};

type VideoScript = {
  projectName: string;
  preset: TemplatePreset;
  scenes: VideoScriptScene[];
};

type GeneratedScenePlan = {
  type: SupportedGeneratedSceneType;
  eyebrow: string;
  title: string;
  subtitle: string;
  description: string;
  bullets: string[];
  pricingPlanTitles?: string[];
  pricingPlanDescriptions?: string[];
  processStepDescriptions?: string[];
  mediaPosition?: "left" | "right" | "bottom";
};

type GeneratedProjectPlan = {
  projectName: string;
  preset: TemplatePreset;
  brief: GeneratedBrandBrief;
  scenes: GeneratedScenePlan[];
};

type IntroSceneType =
  | "brand-reveal"
  | "brand-reveal-alt"
  | "brand-reveal-circle"
  | "brand-reveal-logo-click"
  | "brand-reveal-app-open"
  | "brand-reveal-search";
type SupportedGeneratedSceneType =
  | IntroSceneType
  | "product-showcase"
  | "feature-grid"
  | "audience-reveal"
  | "slogan"
  | "description"
  | "description-wall"
  | "pricing"
  | "pricing-peek"
  | "process"
  | "center-text"
  | "website-url"
  | "website-scroll"
  | "website-scroll-front"
  | "quote"
  | "cta"
  | "cta-panel";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";
const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const MAX_GENERATED_SCENES = 6;
const introSceneTypes: IntroSceneType[] = [
  "brand-reveal",
  "brand-reveal-alt",
  "brand-reveal-circle",
  "brand-reveal-logo-click",
  "brand-reveal-app-open",
  "brand-reveal-search",
];
const randomIntroSceneTypes: IntroSceneType[] = [
  "brand-reveal",
  "brand-reveal-alt",
  "brand-reveal-logo-click",
  "brand-reveal-app-open",
  "brand-reveal-search",
];
const supportedGeneratedSceneTypes: SupportedGeneratedSceneType[] = [
  "brand-reveal",
  "brand-reveal-alt",
  "brand-reveal-circle",
  "brand-reveal-logo-click",
  "brand-reveal-app-open",
  "brand-reveal-search",
  "product-showcase",
  "feature-grid",
  "audience-reveal",
  "slogan",
  "description",
  "description-wall",
  "pricing",
  "pricing-peek",
  "process",
  "center-text",
  "website-url",
  "website-scroll",
  "website-scroll-front",
  "quote",
  "cta",
  "cta-panel",
];
const sceneDisplayNames: Record<SupportedGeneratedSceneType, string> = {
  "brand-reveal": "Intro",
  "brand-reveal-alt": "Intro",
  "brand-reveal-circle": "Intro",
  "brand-reveal-logo-click": "Logo Click",
  "brand-reveal-app-open": "App Open",
  "brand-reveal-search": "Search",
  "product-showcase": "Highlight",
  "feature-grid": "Features",
  "audience-reveal": "Audience",
  slogan: "Slogan",
  description: "Description",
  "description-wall": "Description Wall",
  pricing: "Pricing",
  "pricing-peek": "Pricing",
  process: "Process",
  "center-text": "Message",
  "website-url": "URL",
  "website-scroll": "Website",
  "website-scroll-front": "Website",
  quote: "Quote",
  cta: "CTA",
  "cta-panel": "CTA",
};

function decodeHtml(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}

function stripTags(value: string) {
  return decodeHtml(value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}

function htmlToReadableText(value: string) {
  return decodeHtml(
    value
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|ul|ol|section|article|h1|h2|h3|h4|h5|h6)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/\r/g, ""),
  )
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function uniqueNonEmpty(values: string[], maxItems = values.length) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const normalized = value.replace(/\s+/g, " ").trim();
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
    if (result.length >= maxItems) break;
  }

  return result;
}

function isLowValueSiteText(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim().toLowerCase();
  if (!normalized) return true;

  const blockedPhrases = [
    "dev hunt",
    "browse tools",
    "all devtools",
    "upcoming tools",
    "comments, support and feedback",
    "submit your dev tool",
    "sign in",
    "advertise",
    "subscribe",
    "open source",
    "devops",
    "ai",
    "ci",
    "code",
    "nocode",
    "analytics",
    "qa",
    "api",
    "db",
    "design",
    "helpers",
    "hosting",
    "ui library",
    "marketing",
    "emails",
    "framework",
    "language",
    "crypto",
    "web3",
    "charts",
    "ide",
    "monitoring",
    "workflow automation",
    "cms",
    "security",
    "tailwind css",
    "boilerplate",
    "this week",
    "trending launches",
    "about this launch",
    "classified in",
    // Tool / technology / product names that are never an audience.
    "vscode",
    "vs code",
    "visual studio code",
    "github",
    "gitlab",
    "bitbucket",
    "figma",
    "notion",
    "slack",
    "jira",
    "docker",
    "kubernetes",
    "npm",
    "node",
    "nodejs",
    "react",
    "nextjs",
    "next.js",
    "vue",
    "angular",
    "svelte",
    "python",
    "javascript",
    "typescript",
    "golang",
    "rust",
    "java",
    "php",
    "ruby",
    "swift",
    "kotlin",
    "sql",
    "postgres",
    "postgresql",
    "mysql",
    "mongodb",
    "redis",
    "aws",
    "azure",
    "gcp",
    "vercel",
    "netlify",
    "supabase",
    "firebase",
    "stripe",
    "openai",
    "chatgpt",
    "gpt",
    "llm",
    "sdk",
    "cli",
    "app",
    "platform",
    "dashboard",
    "browser",
    "extension",
    "plugin",
    "integration",
    "integrations",
    "approvals",
    "approval",
    "you",
    "your",
    "we",
    "us",
    "our",
    "it",
    "this",
    "that",
    "them",
    "they",
  ];

  if (blockedPhrases.includes(normalized)) return true;
  if (/^(home|login|log in|menu|search|upvote|comments?)$/.test(normalized)) return true;
  if (normalized.split(" ").length <= 3 && blockedPhrases.some((phrase) => normalized === phrase)) return true;
  return false;
}

function isUiOrNavigationNoise(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim().toLowerCase();
  if (!normalized) return true;

  if (
    /^new:/i.test(normalized) ||
    /^why [a-z0-9\s'-]+ choose\b/i.test(normalized) ||
    /^how it works$/i.test(normalized) ||
    /^pricing$/i.test(normalized) ||
    /^blog$/i.test(normalized) ||
    /^build brand$/i.test(normalized) ||
    /^free brand audit$/i.test(normalized) ||
    /^why glyph$/i.test(normalized)
  ) {
    return true;
  }

  const navTokenMatches = normalized.match(/\b(pricing|blog|build brand|get started|sign in|login|why glyph|how it works)\b/g) ?? [];
  return navTokenMatches.length >= 2;
}

function splitIntoPhrases(value: string) {
  return value
    .split(/[.!?;:\n\r|]+/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function matchAllText(html: string, regex: RegExp, maxItems = 20) {
  const values: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(html)) && values.length < maxItems) {
    const text = stripTags(match[1] ?? "");
    if (text) values.push(text);
  }

  return uniqueNonEmpty(values, maxItems);
}

function matchAllTagText(html: string, tagName: string, maxItems = 20) {
  return matchAllText(html, new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "gi"), maxItems);
}

function matchAllRawBlocks(html: string, regex: RegExp, maxItems = 10) {
  const values: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(html)) && values.length < maxItems) {
    const value = match[1]?.trim();
    if (value) values.push(value);
  }

  return values;
}

function findMetaContent(html: string, keys: string[]) {
  for (const key of keys) {
    const patterns = [
      new RegExp(`<meta[^>]+property=["']${key}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i"),
      new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${key}["'][^>]*>`, "i"),
      new RegExp(`<meta[^>]+name=["']${key}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i"),
      new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${key}["'][^>]*>`, "i"),
    ];

    for (const pattern of patterns) {
      const match = html.match(pattern);
      const value = match?.[1] ? decodeHtml(match[1].trim()) : "";
      if (value) return value;
    }
  }

  return "";
}

function findMetaContents(html: string, keys: string[]) {
  const values: string[] = [];

  for (const key of keys) {
    const patterns = [
      new RegExp(`<meta[^>]+property=["']${key}["'][^>]+content=["']([^"']+)["'][^>]*>`, "gi"),
      new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${key}["'][^>]*>`, "gi"),
      new RegExp(`<meta[^>]+name=["']${key}["'][^>]+content=["']([^"']+)["'][^>]*>`, "gi"),
      new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${key}["'][^>]*>`, "gi"),
    ];

    for (const pattern of patterns) {
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(html))) {
        const value = match[1] ? decodeHtml(match[1].trim()) : "";
        if (value) values.push(value);
      }
    }
  }

  return uniqueNonEmpty(values);
}

function findLinkHref(html: string, relPattern: RegExp) {
  const linkRegex = /<link\b[^>]*>/gi;
  let match: RegExpExecArray | null;

  while ((match = linkRegex.exec(html))) {
    const tag = match[0] ?? "";
    const relMatch = tag.match(/\brel=["']([^"']+)["']/i);
    const hrefMatch = tag.match(/\bhref=["']([^"']+)["']/i);
    const rel = relMatch?.[1] ?? "";
    const href = hrefMatch?.[1] ?? "";
    if (href && relPattern.test(rel)) return href;
  }

  return "";
}

function findAnchorHrefByText(html: string, textPattern: RegExp) {
  const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;

  while ((match = anchorRegex.exec(html))) {
    const href = match[1] ?? "";
    const text = stripTags(match[2] ?? "");
    if (href && textPattern.test(text)) return href;
  }

  return "";
}

function extractAnchorHrefs(html: string, maxItems = 30) {
  const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const hrefs: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = anchorRegex.exec(html)) && hrefs.length < maxItems) {
    const href = decodeHtml((match[1] ?? "").trim());
    if (href) hrefs.push(href);
  }

  return uniqueNonEmpty(hrefs, maxItems);
}

function extractBulletLines(text: string) {
  const lineBullets = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^[-*•]/.test(line) || /^[A-Z][^:]{2,48}:/.test(line))
    .map((line) => line.replace(/^[-*•]+\s*/, "").trim());
  const inlineBullets = text.includes("•")
    ? text
        .split("•")
        .slice(1)
        .map((part) => part.replace(/\s+/g, " ").trim())
        .filter(Boolean)
    : [];

  return uniqueNonEmpty([...lineBullets, ...inlineBullets].filter((line) => line.length >= 8), 12);
}

function extractParagraphsFromReadableText(text: string) {
  return uniqueNonEmpty(
    text
      .split(/\n{2,}/)
      .map((part) => part.replace(/\s+/g, " ").trim())
      .filter((part) => part.length >= 30),
    12,
  );
}

function extractReadableProseBlocks(html: string) {
  return uniqueNonEmpty(
    matchAllRawBlocks(html, /<div\b[^>]*class=["'][^"']*\bprose\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi, 4)
      .map((block) => htmlToReadableText(block))
      .filter(Boolean),
    4,
  );
}

function extractFocusedReadableText(html: string, sourceUrl: string, titleHint: string, pageHint: string, primaryHeading: string) {
  const readableText = htmlToReadableText(html);
  if (!readableText) return "";

  const lines = readableText
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const lowerLines = lines.map((line) => line.toLowerCase());
  const focusHints = uniqueNonEmpty([primaryHeading, pageHint, titleHint]).map((value) => value.toLowerCase());
  const stopPatterns = [
    /^classified in$/i,
    /^comments, support and feedback$/i,
    /^about this launch$/i,
    /^trending launches$/i,
    /^subscribe$/i,
    /^browse tools$/i,
    /^all devtools$/i,
    /^member of$/i,
    /^uses & sponsored by$/i,
    /^built by$/i,
  ];

  const startIndex = lowerLines.findIndex((line) => focusHints.some((hint) => hint && line.includes(hint)));
  if (startIndex === -1) return "";

  const collected: string[] = [];
  for (let index = startIndex; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (stopPatterns.some((pattern) => pattern.test(line))) break;
    if (/^login to comment$/i.test(line)) break;
    if (/^©\s*\d{4}/i.test(line)) break;
    if (/^dev hunt$/i.test(line) && index > startIndex + 2) break;
    collected.push(line);
    if (collected.join("\n").length >= 2200) break;
  }

  if (collected.length === 0) return "";

  const sourceHost = (() => {
    try {
      return new URL(sourceUrl).hostname.replace(/^www\./, "").toLowerCase();
    } catch {
      return "";
    }
  })();

  return uniqueNonEmpty(
    collected.filter((line) => {
      const normalized = line.toLowerCase();
      if (sourceHost && normalized === sourceHost) return false;
      if (normalized.includes("dev hunt") && normalized !== pageHint.toLowerCase()) return false;
      if (isUiOrNavigationNoise(line)) return false;
      return true;
    }),
    24,
  ).join("\n");
}

function extractPriceLines(values: string[]) {
  return uniqueNonEmpty(
    values.filter((item) => /\$|€|£|usd|eur|\/mo|\/month|pricing|plan|starter|pro|business|enterprise|free trial|per month/i.test(item)),
    6,
  );
}

function extractContactDetails(values: string[]) {
  const contacts = values.flatMap((value) => {
    const found: string[] = [];
    const emails = value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
    const phones = value.match(/\+?\d[\d\s().-]{6,}\d/g) ?? [];
    found.push(...emails, ...phones.map((item) => item.replace(/\s+/g, " ").trim()));
    return found;
  });

  return uniqueNonEmpty(contacts, 6);
}

function extractSocialLinks(hrefs: string[], sourceUrl: string) {
  return uniqueNonEmpty(
    hrefs
      .filter((href) => /twitter\.com|x\.com|linkedin\.com|facebook\.com|instagram\.com|youtube\.com|tiktok\.com|github\.com/i.test(href))
      .map((href) => absolutizeUrl(href, sourceUrl))
      .filter(Boolean),
    6,
  );
}

// Hosts that are known listing/directory/aggregator platforms. When the input
// URL points at one of these, the page usually shows the platform's own logo
// (header/footer) next to the product logo, so we must not blindly trust an
// <img> whose attributes merely contain the word "logo".
const AGGREGATOR_HOST_HINTS = [
  "devhunt.org",
  "producthunt.com",
  "betalist.com",
  "uneed.best",
  "microlaunch.net",
  "peerlist.io",
  "fazier.com",
  "toolify.ai",
  "thereisanaiforthat.com",
  "futurepedia.io",
  "alternativeto.net",
  "g2.com",
  "capterra.com",
  "saashub.com",
  "indiehackers.com",
  "hackernews",
  "news.ycombinator.com",
  "reddit.com",
  "github.com",
  "npmjs.com",
];

function isAggregatorHost(host: string) {
  if (!host) return false;
  return AGGREGATOR_HOST_HINTS.some((hint) => host === hint || host.endsWith(`.${hint}`));
}

// Returns true when the image URL lives on the same registrable-ish host as the
// page it was scraped from. Used to detect "this logo belongs to the catalog,
// not to the product".
function isSameHostAsPage(imageUrl: string, pageUrl: string) {
  const imageHost = getHostname(imageUrl);
  const pageHost = getHostname(pageUrl);
  if (!imageHost || !pageHost) return false;
  return imageHost === pageHost || imageHost.endsWith(`.${pageHost}`) || pageHost.endsWith(`.${imageHost}`);
}

// Listing/directory pages (DevHunt, Product Hunt, etc.) render the product logo
// in a very consistent "hero" block: a fixed-size square <img> (e.g. h-16 w-16
// rounded-2xl object-cover) whose alt text equals the product name, placed right
// next to the <h1> product title. This is a far stronger signal than generic
// attribute scoring, so we look for it explicitly first.
function findListingHeroLogoUrl(html: string, sourceUrl: string, productName: string) {
  const normalizedName = productName.replace(/\s+/g, " ").trim().toLowerCase();
  if (!normalizedName) return "";

  const imageTagRegex = /<img\b[^>]*>/gi;
  let match: RegExpExecArray | null;

  while ((match = imageTagRegex.exec(html))) {
    const tag = match[0] ?? "";
    const src = tag.match(/\bsrc=["']([^"']+)["']/i)?.[1] ?? "";
    if (!src) continue;

    const alt = (tag.match(/\balt=["']([^"']*)["']/i)?.[1] ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    const className = (tag.match(/\bclass=["']([^"']*)["']/i)?.[1] ?? "").toLowerCase();

    // Must be a fixed square thumbnail with rounded corners / object-cover.
    const isSquareThumb =
      /\b(?:h|w)-(?:12|14|16|20|24)\b/.test(className) &&
      /rounded-(?:xl|2xl|3xl|lg|full)/.test(className);
    const looksLikeThumb = isSquareThumb || /object-cover/.test(className);
    if (!looksLikeThumb) continue;

    // The alt text should match the product name (e.g. alt="xhostd").
    const altMatchesName =
      alt === normalizedName ||
      (alt.length >= 3 && (normalizedName.includes(alt) || alt.includes(normalizedName)));
    if (!altMatchesName) continue;

    // Confirm the product name appears as an <h1> shortly after this image.
    const after = html.slice(match.index + tag.length, match.index + tag.length + 600);
    const headingText = stripTags(after.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    const headingMatchesName =
      headingText === normalizedName ||
      (headingText.length >= 3 && (headingText.includes(normalizedName) || normalizedName.includes(headingText)));

    if (headingMatchesName || altMatchesName) {
      const absoluteSrc = absolutizeUrl(decodeHtml(src), sourceUrl);
      if (absoluteSrc) return absoluteSrc;
    }
  }

  return "";
}

function findLogoImageUrl(html: string, sourceUrl: string, productUrl = "", productName = "") {
  const pageHost = getHostname(sourceUrl);
  const productHost = getHostname(productUrl);
  // When the page is an aggregator listing and the product lives on a different
  // host, the page's own branding (og:logo, apple-touch-icon, header <img>) is
  // the PLATFORM logo, not the product logo. In that case we must ignore the
  // platform's explicit logo declarations and hunt for the product's own logo.
  const pageIsAggregator = isAggregatorHost(pageHost);
  const productOnDifferentHost = Boolean(productHost && productHost !== pageHost);
  const isAggregatorListing = pageIsAggregator && productOnDifferentHost;

  // Strongest signal: the dedicated listing "hero" logo block.
  const listingHeroLogoUrl = findListingHeroLogoUrl(html, sourceUrl, productName);
  if (listingHeroLogoUrl) return listingHeroLogoUrl;

  const imageTagRegex = /<img\b[^>]*>/gi;
  const candidates: Array<{ score: number; src: string }> = [];
  let match: RegExpExecArray | null;

  while ((match = imageTagRegex.exec(html))) {
    const tag = match[0] ?? "";
    const src = tag.match(/\bsrc=["']([^"']+)["']/i)?.[1] ?? "";
    if (!src) continue;

    const alt = tag.match(/\balt=["']([^"']*)["']/i)?.[1] ?? "";
    const className = tag.match(/\bclass=["']([^"']*)["']/i)?.[1] ?? "";
    const id = tag.match(/\bid=["']([^"']*)["']/i)?.[1] ?? "";
    const title = tag.match(/\btitle=["']([^"']*)["']/i)?.[1] ?? "";
    const ariaLabel = tag.match(/\baria-label=["']([^"']*)["']/i)?.[1] ?? "";
    const joined = [src, alt, className, id, title, ariaLabel].join(" ").toLowerCase();

    const absoluteSrc = absolutizeUrl(decodeHtml(src), sourceUrl);
    if (!absoluteSrc) continue;

    const imageHost = getHostname(absoluteSrc);
    const imageOnProductHost = Boolean(productHost && imageHost === productHost);
    const imageOnPageHost = isSameHostAsPage(absoluteSrc, sourceUrl);

    let score = 0;
    if (/logo/.test(joined)) score += 6;
    if (/brand|navbar-brand|site-logo|header-logo/.test(joined)) score += 4;
    if (/rounded-full|rounded-circle/.test(joined)) score += 2;
    if (/w-16|h-16|w-20|h-20/.test(joined)) score += 1;
    if (/icon/.test(joined)) score += 1;
    if (/avatar|author|banner|product|screenshot/.test(joined)) score -= 3;
    if (/\.(svg|png|webp|jpg|jpeg)(\?|$)/i.test(src)) score += 1;

    if (isAggregatorListing) {
      // On an aggregator listing the product logo is the one served from the
      // product's own host (or its CDN). Anything on the platform host is the
      // platform's branding and must be strongly penalized.
      if (imageOnProductHost) {
        score += 10;
      } else if (imageOnPageHost) {
        score -= 12;
      }
    } else {
      // Regular product site: reward images on the product's own host.
      if (imageOnProductHost) score += 4;
    }

    if (score > 0) candidates.push({ score, src: absoluteSrc });
  }

  const bestImageCandidate = candidates.sort((a, b) => b.score - a.score)[0]?.src ?? "";

  // Explicit logo declarations (og:logo, apple-touch-icon, icon) describe the
  // SITE the page belongs to. On an aggregator listing that site is the
  // platform, so these tags point at the platform logo and must be ignored.
  const explicitLogo =
    findMetaContent(html, ["og:logo"]) ||
    findLinkHref(html, /(?:^|\s)apple-touch-icon(?:-precomposed)?(?:\s|$)/i) ||
    findLinkHref(html, /(?:^|\s)(?:mask-icon|shortcut icon|icon)(?:\s|$)/i);
  const explicitLogoUrl = absolutizeUrl(explicitLogo, sourceUrl);
  const explicitLogoIsProductHost = Boolean(productHost && getHostname(explicitLogoUrl) === productHost);

  // og:image is often the product's brand image/icon. On aggregator listings it
  // is the most reliable product signal available, so it is promoted there.
  const ogImageUrl = absolutizeUrl(findMetaContent(html, ["og:image", "twitter:image"]), sourceUrl);

  if (isAggregatorListing) {
    // Prefer a product-host <img>, then the product-host explicit logo, then
    // og:image (which usually depicts the product on listing pages).
    if (bestImageCandidate) return bestImageCandidate;
    if (explicitLogoUrl && explicitLogoIsProductHost) return explicitLogoUrl;
    if (ogImageUrl) return ogImageUrl;
    return explicitLogoUrl;
  }

  return explicitLogoUrl || bestImageCandidate || ogImageUrl;
}

function findScreenshotImageUrls(html: string, sourceUrl: string, pageName: string, siteName: string) {
  const imageTagRegex = /<img\b[^>]*>/gi;
  const candidates: Array<{ score: number; src: string }> = [];
  let match: RegExpExecArray | null;
  const nameHints = [pageName, siteName].filter(Boolean).map((value) => value.toLowerCase());

  while ((match = imageTagRegex.exec(html))) {
    const tag = match[0] ?? "";
    const src = tag.match(/\bsrc=["']([^"']+)["']/i)?.[1] ?? "";
    if (!src) continue;

    const alt = tag.match(/\balt=["']([^"']*)["']/i)?.[1] ?? "";
    const className = tag.match(/\bclass=["']([^"']*)["']/i)?.[1] ?? "";
    const joined = [src, alt, className].join(" ").toLowerCase();

    let score = 0;
    if (/tweet-|screenshot|gallery|preview|product|screen|demo/.test(joined)) score += 6;
    if (/imgix|cloudfront|cdn/.test(joined)) score += 2;
    if (nameHints.some((hint) => hint && joined.includes(hint))) score += 2;
    if (/youtube|avatar|user\.svg|badge|logo|icon|rounded-full|author/.test(joined)) score -= 5;
    if (/\.(png|webp|jpg|jpeg)(\?|$)/i.test(src)) score += 1;

    if (score > 0) {
      candidates.push({ score, src: absolutizeUrl(decodeHtml(src), sourceUrl) });
    }
  }

  return uniqueNonEmpty(
    candidates
      .sort((a, b) => b.score - a.score)
      .map((candidate) => candidate.src)
      .filter(Boolean),
    6,
  );
}

function absolutizeUrl(value: string, sourceUrl: string) {
  if (!value) return "";
  try {
    return new URL(value, sourceUrl).toString();
  } catch {
    return "";
  }
}

function getHostname(value: string) {
  try {
    return new URL(value).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function isAuthOrOnboardingUrl(value: string) {
  try {
    const path = decodeURIComponent(new URL(value).pathname).toLowerCase();
    return /(?:^|\/)(?:sign-?up|signup|register|registration|create-account|login|log-in|signin|sign-in|auth|oauth|authorize|onboarding)(?:\/|$)/.test(path);
  } catch {
    return false;
  }
}

function getOriginRoot(value: string) {
  try {
    return `${new URL(value).origin}/`;
  } catch {
    return value;
  }
}

// When the input URL is a listing/directory page (e.g. https://devhunt.org/tool/difsh),
// the "Visit website" button points to the real product site on a different host.
// In that case we capture the product site for the scroll scene; otherwise we keep
// the original input URL.
function resolveScreenshotTargetUrl(inputUrl: string, productUrl: string) {
  const candidate = productUrl?.trim();
  const inputIsAuthPage = isAuthOrOnboardingUrl(inputUrl);
  const candidateIsAuthPage = candidate ? isAuthOrOnboardingUrl(candidate) : false;

  // Directory links labelled "Get started" or "Open app" often lead straight
  // to signup/login routes. Use the product homepage for the visual and CTA URL.
  if (candidateIsAuthPage) {
    const candidateHost = getHostname(candidate);
    const inputHost = getHostname(inputUrl);
    if (candidateHost && candidateHost !== inputHost) return getOriginRoot(candidate);
  }

  if (!candidate) return inputIsAuthPage ? getOriginRoot(inputUrl) : inputUrl;

  const inputHost = getHostname(inputUrl);
  const candidateHost = getHostname(candidate);
  if (!candidateHost) return inputUrl;
  if (candidateIsAuthPage) return inputIsAuthPage ? getOriginRoot(inputUrl) : inputUrl;
  if (inputIsAuthPage) return candidate;
  if (candidateHost === inputHost) return inputUrl;

  return candidate;
}

function getDomainLabel(sourceUrl: string) {
  try {
    const hostname = new URL(sourceUrl).hostname.replace(/^www\./, "");
    const [root] = hostname.split(".");
    return root ? root.charAt(0).toUpperCase() + root.slice(1) : "Website";
  } catch {
    return "Website";
  }
}

// Builds the clean URL label shown in the closing URL scene. It mirrors the
// exact host used for the website screenshot scroll (keeping "www." and any
// path) but without the protocol, e.g.:
//   https://atlarix.dev/  -> atlarix.dev
//   https://uxkin.com/    -> uxkin.com
//   https://www.dif.sh/   -> www.dif.sh
function getUrlLabel(sourceUrl: string) {
  try {
    const parsed = new URL(sourceUrl);
    const host = parsed.hostname;
    const path = parsed.pathname.replace(/\/+$/, "");
    return `${host}${path}`.replace(/^\/+/, "");
  } catch {
    return sourceUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  }
}

function getUrlPathname(sourceUrl: string) {
  try {
    return new URL(sourceUrl).pathname || "/";
  } catch {
    return "/";
  }
}

function isSubpageUrl(sourceUrl: string) {
  const pathname = getUrlPathname(sourceUrl);
  return pathname !== "/" && pathname !== "";
}

function getPageSlugLabel(sourceUrl: string) {
  try {
    const pathname = new URL(sourceUrl).pathname;
    const segments = pathname.split("/").filter(Boolean);
    const lastSegment = segments[segments.length - 1] ?? "";
    if (!lastSegment) return "";

    return lastSegment
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\b\w/g, (char) => char.toUpperCase());
  } catch {
    return "";
  }
}

function pickLikelySiteNameFromTitle(title: string, domainLabel: string) {
  const normalized = title.replace(/\s+/g, " ").trim();
  if (!normalized) return domainLabel;

  const segments = normalized
    .split(/\s[|\-–—:·]\s/)
    .map((segment) => segment.trim())
    .filter(Boolean);

  if (segments.length === 0) return domainLabel;

  const domainLower = domainLabel.toLowerCase();
  const matchingSegment = segments.find((segment) => segment.toLowerCase().includes(domainLower));
  if (matchingSegment) return matchingSegment;

  const shortSegment = segments.find((segment) => segment.length <= 32 && segment.split(" ").length <= 4);
  return shortSegment || segments[0] || domainLabel;
}

function sanitizeProjectName(value: string, domainLabel: string) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) return domainLabel;

  const cleaned = normalized
    .replace(/\b(home|official site|homepage|welcome)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/^[|:,\-–—\s]+|[|:,\-–—\s]+$/g, "");

  if (!cleaned) return domainLabel;
  if (cleaned.length > 48) return pickLikelySiteNameFromTitle(cleaned, domainLabel);
  return cleaned;
}

function resolvePageName(url: string, siteName: string, title: string, headings: string[]) {
  const domainLabel = getDomainLabel(url);
  const slugLabel = getPageSlugLabel(url);
  const subpage = isSubpageUrl(url);
  const headingName = sanitizeProjectName(headings[0] || "", siteName || domainLabel);
  const titleName = sanitizeProjectName(title || "", siteName || domainLabel);
  const slugName = sanitizeProjectName(slugLabel || "", siteName || domainLabel);

  if (subpage) {
    const candidates = [headingName, titleName, slugName].filter(Boolean);
    const specificCandidate = candidates.find((candidate) => candidate.toLowerCase() !== (siteName || "").toLowerCase());
    return specificCandidate || candidates[0] || siteName || domainLabel;
  }

  return headingName || titleName || siteName || domainLabel;
}

async function scrapeSite(url: string): Promise<ScrapedSiteData> {
  const response = await fetch(url, {
    headers: {
      "user-agent": USER_AGENT,
      accept: "text/html,application/xhtml+xml",
    },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Could not load website: ${response.status} ${response.statusText}`);
  }

  const html = await response.text();
  const cleanedHtml = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");

  const domainLabel = getDomainLabel(url);
  const documentTitle = stripTags(cleanedHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const metaTitle = findMetaContent(cleanedHtml, ["og:title", "twitter:title"]);
  const siteNameMeta = findMetaContent(cleanedHtml, ["og:site_name", "application-name", "apple-mobile-web-app-title"]);
  const siteName = sanitizeProjectName(siteNameMeta || pickLikelySiteNameFromTitle(documentTitle || metaTitle, domainLabel), domainLabel);
  const title = sanitizeProjectName(metaTitle || documentTitle || siteName, siteName);
  const tentativeHeadings = uniqueNonEmpty(
    [
      ...matchAllTagText(cleanedHtml, "h1", 4),
      ...matchAllTagText(cleanedHtml, "h2", 8),
    ].filter((item) => !isLowValueSiteText(item)),
    8,
  );
  const primaryHeading = tentativeHeadings[0] || "";
  const tentativePageName = resolvePageName(url, siteName, title, tentativeHeadings);
  const focusedReadableText = extractFocusedReadableText(cleanedHtml, url, title, tentativePageName, primaryHeading);
  const proseBlocks = extractReadableProseBlocks(cleanedHtml);
  const proseParagraphs = proseBlocks.flatMap((block) => extractParagraphsFromReadableText(block));
  const proseBullets = proseBlocks.flatMap((block) => extractBulletLines(block));
  const focusedParagraphs = focusedReadableText ? extractParagraphsFromReadableText(focusedReadableText) : [];
  const focusedBullets = focusedReadableText ? extractBulletLines(focusedReadableText) : [];
  const description =
    findMetaContent(cleanedHtml, ["description", "og:description", "twitter:description"]) ||
    focusedParagraphs[0] ||
    matchAllTagText(cleanedHtml, "p", 1)[0] ||
    proseParagraphs[0] ||
    "";
  const longDescription = focusedParagraphs[0] || proseParagraphs[0] || description;
  const headings = tentativeHeadings;
  const paragraphSource = focusedParagraphs.length > 0 ? focusedParagraphs : proseParagraphs.length > 0 ? proseParagraphs : matchAllTagText(cleanedHtml, "p", 12);
  const bulletSource = focusedBullets.length > 0 ? focusedBullets : proseBullets.length > 0 ? proseBullets : matchAllTagText(cleanedHtml, "li", 12);
  const paragraphs = uniqueNonEmpty(
    paragraphSource.filter((item) => item.length > 35 && !isLowValueSiteText(item) && !isUiOrNavigationNoise(item)),
    12,
  );
  const bullets = uniqueNonEmpty(
    bulletSource.filter((item) => item.length > 8 && !isLowValueSiteText(item) && !isUiOrNavigationNoise(item)),
    12,
  );
  const featureCandidates = extractFeatureCandidates(headings, bullets, paragraphs);
  const cta = uniqueNonEmpty(
    [
      stripTags(cleanedHtml.match(/<a\b[^>]*href=["'][^"']+["'][^>]*>Live preview<\/a>/i)?.[0] ?? ""),
      ...matchAllText(cleanedHtml, /<(?:a|button)[^>]*>([\s\S]*?)<\/(?:a|button)>/gi, 20),
      ...bullets.filter((item) => /start|get|book|try|demo|sign|launch|contact|join/i.test(item)),
    ],
    6,
  ).filter((item) => item.length < 60 && !isLowValueSiteText(item));
  const allOgImages = findMetaContents(cleanedHtml, ["og:image", "twitter:image"]).map((value) => absolutizeUrl(value, url)).filter(Boolean);
  const pageName = tentativePageName;
  const screenshotImageUrls = findScreenshotImageUrls(cleanedHtml, url, pageName, siteName);
  const ogImageUrl = screenshotImageUrls[0] || allOgImages[0] || "";
  const productUrl =
    absolutizeUrl(
      findAnchorHrefByText(cleanedHtml, /visit website|visit site|live preview|open app|get started|launch|visit/i),
      url,
    ) || url;
  // Pass the resolved product URL and product name so the logo picker can tell
  // the product's own logo apart from the listing platform's logo on aggregator
  // pages (and match the listing "hero" logo block by name).
  const logoImageUrl = findLogoImageUrl(cleanedHtml, url, productUrl, pageName);
  const hrefs = extractAnchorHrefs(cleanedHtml);
  const priceLines = extractPriceLines([...bullets, ...paragraphs, ...headings]);
  const contactDetails = extractContactDetails([...paragraphs, ...bullets, ...cta, cleanedHtml]);
  const socialLinks = extractSocialLinks(hrefs, url);

  return {
    sourceUrl: url,
    productUrl,
    siteName,
    pageName,
    title,
    description,
    longDescription,
    headings,
    paragraphs,
    bullets,
    featureCandidates,
    cta,
    ogImageUrl,
    logoImageUrl,
    screenshotImageUrls,
    priceLines,
    contactDetails,
    socialLinks,
  };
}

function applyScene(scene: Scene, updates: Partial<Omit<Scene, "id" | "type">>) {
  return { ...scene, ...updates };
}

function takeBullets(values: string[], maxItems = 3) {
  return uniqueNonEmpty(values.map((item) => normalizeReadableCopy(item, 90)).filter(Boolean), maxItems).slice(0, maxItems);
}

function randomChoice<T>(values: T[]) {
  return values[Math.floor(Math.random() * values.length)] as T;
}

// Randomly picks one of the available intro scene types.
function randomIntroSceneType(): IntroSceneType {
  return randomChoice<IntroSceneType>(randomIntroSceneTypes);
}

function randomDescriptionSceneType(): "description" | "description-wall" {
  return randomChoice(["description", "description-wall"]);
}

// Shuffles the middle scenes of a plan while keeping the first (intro) and the
// last (closing URL) scenes in place.
function shuffleMiddleScenes<T>(scenes: T[]): T[] {
  if (scenes.length <= 3) return scenes;
  const first = scenes[0];
  const last = scenes[scenes.length - 1];
  const middle = scenes.slice(1, -1);
  for (let i = middle.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [middle[i], middle[j]] = [middle[j], middle[i]];
  }
  return [first, ...middle, last];
}

const generatedPresets = Object.keys(presetDefaults) as TemplatePreset[];
const templatePresetEnum = generatedPresets.map((preset) => `"${preset}"`).join(" | ");

// Fonts that can be randomly assigned to AI-generated projects. "syne" is
// intentionally excluded because it does not render reliably in the video
// pipeline.
const generatedFontChoices: VideoFontChoice[] = [
  "jakarta",
  "inter",
  "space",
  "montserrat",
  "oswald",
  "playfair",
  "merriweather",
];

function randomGeneratedFontChoice(): VideoFontChoice {
  return randomChoice(generatedFontChoices);
}

function removeDanglingEnding(value: string) {
  return value
    .replace(/\s+(and|or|but|with|for|to|of|in|on|at|by|from|than|that|which|who|whose)$/i, "")
    .replace(/[-,:;\/]+$/g, "")
    .trim();
}

function truncateAtWordBoundary(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;

  const sliced = normalized.slice(0, maxLength + 1);
  const boundaryMatch = sliced.match(/^(.+?)(?:\s+\S*)?$/);
  const boundaryValue = boundaryMatch?.[1]?.trim() || normalized.slice(0, maxLength).trim();
  return removeDanglingEnding(boundaryValue);
}

function normalizeReadableCopy(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) return "";
  const cleaned = removeDanglingEnding(truncateAtWordBoundary(normalized, maxLength));
  return cleaned.length >= 2 ? cleaned : "";
}

function toShortLine(value: string, fallback: string, maxLength: number) {
  return normalizeReadableCopy(value, maxLength) || normalizeReadableCopy(fallback, maxLength);
}

function compactMarketingLine(value: string, maxLength = 32) {
  const cleaned = value
    .replace(/\s+/g, " ")
    .replace(/[,:;()]+/g, "")
    .trim();
  return normalizeReadableCopy(cleaned, maxLength);
}

function toDescriptionSceneLine(value: string, fallback: string) {
  return compactMarketingLine(value || fallback, 24);
}

function dedupeTextOptions(values: string[], maxLength: number) {
  return uniqueNonEmpty(
    values
      .map((value) => normalizeReadableCopy(value, maxLength))
      .filter(Boolean)
      .map((value) => value),
    values.length,
  );
}

function pickShortSloganLines(values: string[], fallback: string) {
  const phrases = uniqueNonEmpty(
    values.flatMap((value) => splitIntoPhrases(value)).map((value) => compactMarketingLine(value, 32)),
    12,
  ).filter((value) => {
    const words = value.split(/\s+/).filter(Boolean);
    return value.length >= 4 && value.length <= 32 && words.length >= 1 && words.length <= 5;
  });

  if (phrases.length >= 3) return phrases.slice(0, 3);

  const source = compactMarketingLine(values.find(Boolean) || fallback, 96);
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length === 0) return ["Built for", "clear product", "stories"];

  const chunks: string[] = [];
  const targetWordsPerLine = Math.max(1, Math.ceil(words.length / 3));
  for (let index = 0; index < words.length && chunks.length < 3; index += targetWordsPerLine) {
    chunks.push(compactMarketingLine(words.slice(index, index + targetWordsPerLine).join(" "), 32));
  }

  while (chunks.length < 3) {
    chunks.push(compactMarketingLine(fallback, 32));
  }

  return chunks.slice(0, 3);
}

// Builds a single logical slogan sentence from the project name and the best
// available value proposition, so the fallback path produces a real headline
// (e.g. "Difsh is where your development team works.") instead of a generic
// section label like "Key features".
function isGenericSectionLabel(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim().toLowerCase();
  if (!normalized) return true;
  return /^(key\s+)?(features?|benefits?|solutions?|services?|products?|pricing|plans?|about( us)?|our (features|solutions|services|products|story|mission)|how it works|why (us|choose us)|get started|learn more|read more|contact( us)?|blog|news|resources?|testimonials?|reviews?|faq|support|docs?|documentation|overview|introduction|welcome|home|menu|more|details?|description|summary|highlights?|capabilities|use cases?|integrations?|customers?|company|team|careers?|sign in|log ?in|sign ?up|register|subscribe|follow us|share|comments?|upvote)$/i.test(
    normalized,
  );
}

function buildLogicalSlogan(projectName: string, candidates: string[], fallbackValue: string) {
  const name = projectName.replace(/\s+/g, " ").trim();
  const cleanedCandidates = uniqueNonEmpty(
    candidates
      .flatMap((value) => splitIntoPhrases(value))
      .map((value) => value.replace(/\s+/g, " ").trim())
      .filter((value) => value.length >= 8)
      .filter((value) => !isLowValueSiteText(value))
      .filter((value) => !isUiOrNavigationNoise(value))
      .filter((value) => !isWeakMarketingCopy(value))
      .filter((value) => !isGenericSectionLabel(value)),
    8,
  );

  const value = cleanedCandidates[0] || fallbackValue.replace(/\s+/g, " ").trim();
  const normalizedValue = value.replace(/[.]+$/g, "").trim();

  if (!normalizedValue) return name ? `${name}.` : "Built to move fast";

  // Capitalize the first letter so the value reads as a standalone slogan.
  const sentenceCase = `${normalizedValue.charAt(0).toUpperCase()}${normalizedValue.slice(1)}`;

  // If the value proposition already mentions the product name, keep it as a
  // single coherent sentence.
  if (name && normalizedValue.toLowerCase().includes(name.toLowerCase())) {
    return `${sentenceCase}.`;
  }

  // Otherwise use the value proposition as a neutral, standalone slogan. We do
  // not force a "Name is where you ..." template, so the copy stays natural.
  return `${sentenceCase}.`;
}

function shortenFeatureText(value: string) {
  return normalizeReadableCopy(
    value
    .replace(/\s+/g, " ")
    .replace(/^[\-\u2022*]+\s*/, "")
    .replace(/[.]+$/g, "")
    .trim(),
    56,
  );
}

function isWeakMarketingCopy(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) return true;
  if (isUiOrNavigationNoise(normalized)) return true;
  if (/^(why|how|what|new)\b/i.test(normalized)) return true;
  if (normalized.split(" ").length < 2) return true;
  return false;
}

function extractBenefitStatements(values: string[], maxItems = 6) {
  return uniqueNonEmpty(
    values
      .flatMap((value) => splitIntoPhrases(value))
      .map((value) => normalizeReadableCopy(value, 72))
      .filter((value) => value.length >= 12 && !isWeakMarketingCopy(value))
      .filter((value) => /built|create|generate|export|launch|design|brand|system|code|workflow|team|fast|simple|complete|developers|founders/i.test(value)),
    maxItems,
  ).slice(0, maxItems);
}

// Cleans a slogan for display: collapses whitespace and strips wrapping quotes
// and trailing punctuation. It never truncates or rewrites the text, so the
// AI-generated slogan is preserved exactly as written.
function cleanSlogan(value: string) {
  return value
    .replace(/\s+/g, " ")
    .replace(/^["'“”«»\s]+|["'“”«»\s]+$/g, "")
    .replace(/[.,;:]+$/g, "")
    .trim();
}

function buildMeaningfulSloganLines(values: string[], fallbackName: string) {
  const phraseCandidates = uniqueNonEmpty(
    values
      .flatMap((value) => splitIntoPhrases(value))
      .map((line) => toDescriptionSceneLine(line, fallbackName))
      .filter((line) => !isWeakMarketingCopy(line)),
    12,
  );
  const chunkCandidates = pickShortSloganLines(values, fallbackName)
    .map((line) => toDescriptionSceneLine(line, fallbackName))
    .filter((line) => !isWeakMarketingCopy(line));

  const uniqueCandidates = uniqueNonEmpty([...phraseCandidates, ...chunkCandidates], 3);
  if (uniqueCandidates.length >= 3) return uniqueCandidates.slice(0, 3);

  const fallbacks = [
    toDescriptionSceneLine("Complete brand system", "Complete brand system"),
    toDescriptionSceneLine("Built for developers", "Built for developers"),
    toDescriptionSceneLine("Ready to ship", "Ready to ship"),
  ].filter((line) => !isWeakMarketingCopy(line));

  return uniqueNonEmpty([...uniqueCandidates, ...fallbacks], 3).slice(0, 3);
}

function extractFeatureCandidates(headings: string[], bullets: string[], paragraphs: string[]) {
  const rawCandidates = uniqueNonEmpty(
    [
      ...bullets,
      ...headings.filter((item) => /feature|benefit|why|capabilit|everything|works|powerful|fast|simple|workflow|automation|insight|analytics|team|secure/i.test(item)),
      ...paragraphs.flatMap((item) => splitIntoPhrases(item)),
    ],
    24,
  );

  const scored = rawCandidates
    .map((value, index) => {
      const shortened = shortenFeatureText(value);
      const text = shortened.toLowerCase();
      if (isLowValueSiteText(shortened)) return null;
      let score = index < bullets.length ? 4 : 0;
      if (/feature|benefit|why|capabilit|automation|analytics|insight|workflow|secure|fast|simple|collaboration|team|export|integrat/i.test(text)) score += 3;
      if (text.split(/\s+/).length <= 8) score += 2;
      if (shortened.length >= 12 && shortened.length <= 56) score += 1;
      if (/contact|pricing|login|sign in|book demo|get started|learn more/.test(text)) score -= 3;
      return { text: shortened, score };
    })
    .filter((item): item is { text: string; score: number } => Boolean(item && item.text.length >= 8))
    .sort((a, b) => b.score - a.score);

  return uniqueNonEmpty(scored.map((item) => item.text), 6).slice(0, 6);
}

function withDuration(scene: Scene, durationSeconds = 2.7) {
  return { ...scene, durationSeconds };
}

function buildDeterministicSiteBrief(scraped: ScrapedSiteData, normalizedUrl: string): ExtractedSiteBrief {
  const pageSlugLabel = getPageSlugLabel(normalizedUrl);
  const prefersSubpage = isSubpageUrl(normalizedUrl);
  const projectName = prefersSubpage
    ? sanitizeProjectName(scraped.pageName || scraped.headings[0] || scraped.title || pageSlugLabel || scraped.siteName || getDomainLabel(normalizedUrl), scraped.siteName || getDomainLabel(normalizedUrl))
    : scraped.siteName || scraped.pageName || scraped.title || getDomainLabel(normalizedUrl);
  const heroTitle = scraped.pageName || scraped.headings[0] || scraped.title || pageSlugLabel || projectName;
  const heroSubtitle = scraped.description || scraped.headings[1] || `Explore ${projectName}.`;
  const supportingParagraph = scraped.longDescription || scraped.paragraphs[0] || scraped.description;
  const logicalSlogan = buildLogicalSlogan(
    projectName,
    [scraped.description, supportingParagraph, scraped.headings[1] || "", scraped.headings[2] || "", heroTitle],
    `helps you get more done`,
  );
  const featureBullets = takeBullets(scraped.featureCandidates.length ? scraped.featureCandidates : scraped.bullets.length ? scraped.bullets : scraped.headings.slice(1), 3);
  const ctaLine = scraped.cta[0] || `Visit ${projectName}`;
  const priceLines = takeBullets(
    scraped.bullets.filter((item) => /\$|€|£|\/mo|\/month|free|pricing|plan|starter|pro|team/i.test(item)),
    3,
  );
  const processCandidates = takeBullets(
    [
      ...scraped.headings.filter((item) => /how|step|workflow|process|start|setup|launch|create|export|upload|publish|share|analy/i.test(item)),
      ...scraped.featureCandidates,
      ...scraped.cta,
      ...scraped.paragraphs.flatMap((item) => splitIntoPhrases(item)),
    ].filter((item) => !isLowValueSiteText(item)),
    6,
  );
  const processSteps =
    processCandidates.length >= 3
      ? processCandidates.slice(0, 3)
      : [];

  const [logicalLine1, logicalLine2, logicalLine3] = splitSloganIntoThreeLines(logicalSlogan);

  return {
    name: projectName,
    slogan: [
      logicalLine1 || logicalSlogan,
      logicalLine2 || toDescriptionSceneLine(scraped.description || heroSubtitle, "Clear product value"),
      logicalLine3 || toDescriptionSceneLine(supportingParagraph || `Explore ${projectName}`, "Fast demos and exports"),
    ],
    description: toShortLine(scraped.description || supportingParagraph || heroSubtitle, `Explore ${projectName}.`, 180),
    price:
      priceLines.length > 0
        ? priceLines
        : ["Starter - Contact sales", "Pro - Custom pricing", "Team - Custom setup"],
    stepsToUse: processSteps,
    cta: ctaLine,
    features:
      featureBullets.length > 0
        ? featureBullets
        : ["Fast setup", "Clear workflow", "Polished output"],
  };
}

// Role words that commonly describe who a product is built for. We scan the
// scraped site copy for these signals so the audience scene reflects the real
// product instead of a fixed list.
const AUDIENCE_ROLE_WORDS = [
  "developers",
  "designers",
  "founders",
  "marketers",
  "engineers",
  "product managers",
  "startups",
  "agencies",
  "creators",
  "teams",
  "students",
  "researchers",
  "analysts",
  "sales teams",
  "support teams",
  "operations teams",
  "freelancers",
  "enterprises",
  "small businesses",
  "ecommerce brands",
  "content creators",
  "educators",
  "recruiters",
  "photographers",
  "writers",
  "consultants",
  "investors",
  "data scientists",
  "devops teams",
  "growth teams",
];

function toAudienceLabel(value: string) {
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  return cleaned
    .split(" ")
    .map((word) => (word.length <= 3 ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}

// Fixed catalog of popular audiences. The AI must pick from this list instead
// of inventing free-form labels, which keeps the Audience scene consistent and
// free of tool/UI noise. "Developers" is always included in the final result.
const AUDIENCE_CATALOG = [
  "Developers",
  "Designers",
  "Founders",
  "Marketers",
  "Product Managers",
  "Engineers",
  "Growth Teams",
  "Sales Teams",
  "Support Teams",
  "Operations Teams",
  "Data Scientists",
  "DevOps Teams",
  "Startups",
  "Agencies",
  "Freelancers",
  "Enterprises",
  "Small Businesses",
  "Ecommerce Brands",
  "Content Creators",
  "Educators",
  "Students",
  "Researchers",
  "Analysts",
  "Recruiters",
  "Consultants",
  "Investors",
  "Photographers",
  "Writers",
  "Project Managers",
  "IT Teams",
] as const;

// The audience that must always be present in the Audience scene.
const ALWAYS_INCLUDED_AUDIENCE = "Developers";

// Normalize a raw label and snap it to the closest catalog entry. Returns the
// canonical catalog label, or an empty string when nothing matches.
function matchAudienceCatalogEntry(value: string): string {
  const normalized = value.replace(/\s+/g, " ").trim().toLowerCase();
  if (!normalized) return "";

  // Exact match first.
  const exact = AUDIENCE_CATALOG.find((entry) => entry.toLowerCase() === normalized);
  if (exact) return exact;

  // Singular/plural and partial-token match (e.g. "developer" -> "Developers",
  // "growth" -> "Growth Teams", "ecommerce" -> "Ecommerce Brands").
  const tokens = normalized.split(/[\s-]+/);
  const partial = AUDIENCE_CATALOG.find((entry) => {
    const entryTokens = entry.toLowerCase().split(/[\s-]+/);
    return entryTokens.some((token) => tokens.includes(token) || tokens.some((t) => t.startsWith(token) || token.startsWith(t)));
  });
  return partial || "";
}

// Fisher-Yates shuffle that returns a new array, used to vary the audience
// order so the scene does not always show the same sequence.
function shuffleArray<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Build the final audience list: keep only catalog entries, always include
// "Developers", and fill up to the requested count with sensible defaults.
// The order is shuffled so different projects show different sequences.
function finalizeAudienceWords(values: string[], maxItems = 4): string[] {
  const matched = uniqueNonEmpty(
    values.map((value) => matchAudienceCatalogEntry(value)).filter(Boolean),
    maxItems,
  );

  // Always include "Developers", but let it sit anywhere in the list.
  const withDevelopers = uniqueNonEmpty([...matched, ALWAYS_INCLUDED_AUDIENCE], maxItems);
  if (withDevelopers.length >= maxItems) return shuffleArray(withDevelopers).slice(0, maxItems);

  // Top up with a randomized selection of popular defaults (excluding ones
  // already present) so the fallback is not always the same four labels.
  const defaults = shuffleArray([
    "Founders",
    "Marketers",
    "Designers",
    "Product Managers",
    "Startups",
    "Agencies",
    "Growth Teams",
    "Ecommerce Brands",
    "Freelancers",
    "Content Creators",
    "Small Businesses",
    "Enterprises",
  ]);
  return shuffleArray(uniqueNonEmpty([...withDevelopers, ...defaults], maxItems)).slice(0, maxItems);
}

// Tokens that signal a real audience segment (a group of people). A candidate
// audience label must contain at least one of these to be accepted, otherwise
// it is treated as a tool, feature, or UI fragment.
const AUDIENCE_SEGMENT_TOKENS = [
  "developer",
  "designer",
  "founder",
  "marketer",
  "engineer",
  "manager",
  "team",
  "teams",
  "startup",
  "startups",
  "agency",
  "agencies",
  "creator",
  "creators",
  "student",
  "students",
  "researcher",
  "researchers",
  "analyst",
  "analysts",
  "freelancer",
  "freelancers",
  "enterprise",
  "enterprises",
  "business",
  "businesses",
  "brand",
  "brands",
  "company",
  "companies",
  "user",
  "users",
  "customer",
  "customers",
  "client",
  "clients",
  "seller",
  "sellers",
  "buyer",
  "buyers",
  "merchant",
  "merchants",
  "educator",
  "educators",
  "teacher",
  "teachers",
  "recruiter",
  "recruiters",
  "photographer",
  "photographers",
  "writer",
  "writers",
  "consultant",
  "consultants",
  "investor",
  "investors",
  "scientist",
  "scientists",
  "professional",
  "professionals",
  "owner",
  "owners",
  "operator",
  "operators",
  "specialist",
  "specialists",
  "expert",
  "experts",
  "leader",
  "leaders",
  "people",
  "ecommerce",
  "saas",
  "smb",
  "b2b",
  "b2c",
  "growth",
  "sales",
  "support",
  "product",
  "engineering",
  "operations",
  "finance",
  "legal",
  "hr",
  "recruiting",
  "procurement",
  "purchasing",
  "accounting",
  "compliance",
  "audit",
  "security",
  "it",
  "devops",
  "data",
  "research",
  "content",
  "social",
  "community",
  "partner",
  "partners",
  "vendor",
  "vendors",
  "supplier",
  "suppliers",
  "distributor",
  "distributors",
  "retailer",
  "retailers",
  "wholesaler",
  "wholesalers",
  "manufacturer",
  "manufacturers",
  "contractor",
  "contractors",
  "landlord",
  "landlords",
  "tenant",
  "tenants",
  "patient",
  "patients",
  "doctor",
  "doctors",
  "nurse",
  "nurses",
  "lawyer",
  "lawyers",
  "accountant",
  "accountants",
  "architect",
  "architects",
  "builder",
  "builders",
  "trader",
  "traders",
  "banker",
  "bankers",
  "agent",
  "agents",
  "broker",
  "brokers",
  "advisor",
  "advisors",
  "coach",
  "coaches",
  "trainer",
  "trainers",
  "artist",
  "artists",
  "musician",
  "musicians",
  "gamer",
  "gamers",
  "streamer",
  "streamers",
  "influencer",
  "influencers",
  "blogger",
  "bloggers",
  "journalist",
  "journalists",
  "editor",
  "editors",
  "translator",
  "translators",
  "parent",
  "parents",
  "family",
  "families",
  "homeowner",
  "homeowners",
  "driver",
  "drivers",
  "traveler",
  "travelers",
  "tourist",
  "tourists",
  "athlete",
  "athletes",
  "volunteer",
  "volunteers",
  "member",
  "members",
  "subscriber",
  "subscribers",
  "follower",
  "followers",
  "shopper",
  "shoppers",
  "consumer",
  "consumers",
  "employer",
  "employers",
  "employee",
  "employees",
  "candidate",
  "candidates",
  "applicant",
  "applicants",
  "graduate",
  "graduates",
  "beginner",
  "beginners",
  "expert",
  "experts",
  "nonprofit",
  "nonprofits",
  "ngo",
  "ngos",
  "government",
  "municipal",
  "clinic",
  "clinics",
  "hospital",
  "hospitals",
  "school",
  "schools",
  "university",
  "universities",
  "college",
  "colleges",
  "restaurant",
  "restaurants",
  "hotel",
  "hotels",
  "salon",
  "salons",
  "gym",
  "gyms",
  "shop",
  "shops",
  "store",
  "stores",
  "firm",
  "firms",
  "studio",
  "studios",
  "department",
  "departments",
  "division",
  "divisions",
  "organization",
  "organizations",
  "organisation",
  "organisations",
  "institution",
  "institutions",
];

// A candidate is a plausible audience label only when it reads like a group of
// people: it has no internal capitals (which signal product/tool names such as
// "VsCode" or "GitHub"), is not UI/navigation noise, is not a blocked low-value
// phrase, and contains a known segment token.
function isPlausibleAudienceLabel(value: string) {
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (!cleaned) return false;

  const words = cleaned.split(" ");
  if (words.length === 0 || words.length > 3) return false;

  // Reject product/tool names written in camelCase or PascalCase with internal
  // capitals (e.g. "VsCode", "GitHub", "OpenAI").
  if (/[a-z][A-Z]/.test(cleaned)) return false;

  const normalized = cleaned.toLowerCase();
  if (isLowValueSiteText(cleaned)) return false;
  if (isUiOrNavigationNoise(cleaned)) return false;

  // Reject pure pronouns / stop words.
  if (/^(you|your|we|us|our|it|this|that|them|they|i|me|my)$/.test(normalized)) return false;

  // Reject labels that look like a technology/feature rather than a group of
  // people (e.g. "Realtime Sync", "Smart Search", "Cloud Storage").
  if (/\b(sync|search|storage|editor|engine|builder|generator|tracker|suite|toolkit|widget|module|component|library|framework|runtime|compiler|database|server|dashboard|analytics|automation|integration|integrations|workflow|workflows|template|templates|plugin|plugins|extension|extensions)\b/.test(normalized)) {
    return false;
  }

  // Accept when the label contains a known audience segment token.
  if (AUDIENCE_SEGMENT_TOKENS.some((token) => normalized.split(/[\s-]+/).includes(token))) {
    return true;
  }

  // Otherwise accept short, human-sounding labels (1-2 words) that survived all
  // the noise filters above. This keeps valid segments such as "Growth",
  // "Enterprise", or "Retail" instead of dropping them to the generic fallback.
  return words.length <= 2;
}

// Core audience extraction from a block of raw site copy. We look for explicit
// "for X" / "built for X" phrasing first, then known role words, and finally
// fall back to a generic set so the scene is never empty.
function buildAudienceWordsFromText(values: string[]): string[] {
  const haystack = values
    .filter(Boolean)
    .join(" \n ")
    .toLowerCase();

  const found: string[] = [];

  // 1. Explicit "for <audience>" phrasing, e.g. "built for developers".
  const explicitMatches = haystack.matchAll(/\b(?:for|built for|made for|designed for)\s+([a-z][a-z\s]{2,32}?)(?=[.,;:!?\n]|\s(?:and|who|that|to|so|with|in|on|at)\b|$)/g);
  for (const match of explicitMatches) {
    const candidate = toAudienceLabel(match[1] || "");
    if (isPlausibleAudienceLabel(candidate)) {
      found.push(candidate);
    }
  }

  // 2. Known role words present anywhere in the copy.
  for (const role of AUDIENCE_ROLE_WORDS) {
    if (haystack.includes(role)) {
      const candidate = toAudienceLabel(role);
      if (isPlausibleAudienceLabel(candidate)) {
        found.push(candidate);
      }
    }
  }

  // Snap every extracted candidate to the fixed catalog and always include
  // "Developers", so the non-AI path produces the same consistent labels.
  return finalizeAudienceWords(found, 4);
}

// Derive audience words from an extracted site snapshot (used by the marketing
// package path). When a semantic analysis is available we also fold in its
// targetAudience line so explicit "for X" phrasing is captured.
function buildAudienceWordsFromSnapshot(snapshot: ExtractedSiteSnapshot, semantic: SemanticAnalysis | null): string[] {
  return buildAudienceWordsFromText([
    semantic?.targetAudience || "",
    semantic?.whatItIs || "",
    snapshot.description,
    snapshot.longDescription,
    ...snapshot.headings,
    ...snapshot.paragraphs,
    ...snapshot.bullets,
    ...snapshot.featureCandidates,
  ]);
}

// Derive audience words from the extracted brief plus the raw scraped site.
function buildAudienceWordsFromBrief(brief: ExtractedSiteBrief, scraped: ScrapedSiteData): string[] {
  return buildAudienceWordsFromText([
    brief.description,
    brief.slogan.join(" "),
    ...brief.features,
    scraped.description,
    scraped.longDescription,
    ...scraped.headings,
    ...scraped.paragraphs,
    ...scraped.bullets,
    ...scraped.featureCandidates,
  ]);
}

function buildDeterministicProjectPlanFromBrief(brief: ExtractedSiteBrief, scraped: ScrapedSiteData, normalizedUrl: string): GeneratedProjectPlan {
  const projectName = brief.name || scraped.pageName || scraped.siteName || scraped.title || getDomainLabel(normalizedUrl);
  const normalizedDomain = normalizedUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  // brief.slogan already holds the logical slogan split into three lines, so we
  // keep those lines intact instead of re-truncating them.
  const audienceWords = buildAudienceWordsFromBrief(brief, scraped);
  const aiLikeBrief: GeneratedBrandBrief = {
    name: projectName,
    slogan: [
      brief.slogan[0] || projectName,
      brief.slogan[1] || toDescriptionSceneLine(brief.description || "Clear product value", "Clear product value"),
      brief.slogan[2] || toDescriptionSceneLine("Built for fast understanding", "Built for fast understanding"),
    ],
    description: toShortLine(brief.description || `Explore ${projectName}.`, `Explore ${projectName}.`, 180),
    features: takeBullets(brief.features, 3),
    stepsToUse: [],
    cta: toShortLine(brief.cta || `Visit ${projectName}`, `Visit ${projectName}`, 90),
    urlLabel: normalizedDomain,
    audience: audienceWords,
  };

  const scenes: GeneratedScenePlan[] = [
    {
      type: randomIntroSceneType(),
      eyebrow: getDomainLabel(normalizedUrl),
      title: aiLikeBrief.name,
      subtitle: aiLikeBrief.description.slice(0, 110),
      description: "",
      bullets: [],
    },
    {
      type: "audience-reveal",
      eyebrow: "Perfect for",
      title: getRandomAudienceTitle(),
      subtitle: "",
      description: "",
      bullets: audienceWords,
    },
    {
      type: randomDescriptionSceneType(),
      eyebrow: "Message",
      title: aiLikeBrief.slogan[0] || aiLikeBrief.name,
      subtitle: aiLikeBrief.slogan[1] || aiLikeBrief.description,
      description: aiLikeBrief.slogan[2] || aiLikeBrief.description,
      bullets: [],
    },
    {
      type: "website-scroll",
      eyebrow: "Website",
      title: aiLikeBrief.urlLabel.toLowerCase(),
      subtitle: "Auto-captured product page",
      description: "",
      bullets: [],
      mediaPosition: randomChoice<"left" | "right">(["left", "right"]),
    },
    {
      type: "website-url",
      eyebrow: "Website",
      title: aiLikeBrief.urlLabel.toLowerCase(),
      subtitle: "",
      description: "",
      bullets: [],
    },
  ];

  return {
    projectName,
    preset: randomChoice(generatedPresets),
    brief: aiLikeBrief,
    scenes: shuffleMiddleScenes(scenes).slice(0, MAX_GENERATED_SCENES),
  };
}

function buildCompactSiteText(snapshot: ExtractedSiteSnapshot) {
  return [
    snapshot.title,
    snapshot.description,
    snapshot.longDescription,
    ...snapshot.headings,
    ...snapshot.paragraphs,
    ...snapshot.bullets,
    ...snapshot.featureCandidates,
    ...snapshot.cta,
    ...snapshot.priceLines,
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 3500);
}

function buildDeterministicSemanticAnalysis(snapshot: ExtractedSiteSnapshot, brief: ExtractedSiteBrief): SemanticAnalysis {
  const processSteps = takeBullets(brief.stepsToUse, 3);
  const benefitStatements = extractBenefitStatements([
    snapshot.description,
    snapshot.longDescription,
    ...snapshot.paragraphs,
    ...snapshot.featureCandidates,
    ...snapshot.bullets,
  ]);

  return {
    productName: brief.name || snapshot.productName,
    whatItIs: toShortLine(snapshot.description || snapshot.longDescription || `A digital product from ${snapshot.domainLabel}.`, `A digital product from ${snapshot.domainLabel}.`, 180),
    targetAudience: toShortLine(snapshot.headings[1] || snapshot.featureCandidates[0] || "Teams looking for a clearer workflow", "Teams looking for a clearer workflow", 120),
    mainProblem: toShortLine(snapshot.paragraphs[0] || "Manual work slows down understanding and adoption.", "Manual work slows down understanding and adoption.", 140),
    mainValueProposition: toShortLine(brief.description || snapshot.description || `Explore ${brief.name}.`, `Explore ${brief.name}.`, 160),
    emotionalHook: toShortLine(brief.slogan[0] || snapshot.headings[1] || brief.name, brief.name, 64),
    keyBenefits: takeBullets(brief.features.length ? brief.features : benefitStatements, 3),
    proofPoints: takeBullets([...snapshot.priceLines, ...snapshot.contactDetails, ...snapshot.featureCandidates], 3),
    adTone: /luxury|premium|exclusive/i.test(snapshot.longDescription) ? "luxury" : /fun|playful|creative/i.test(snapshot.longDescription) ? "playful" : "corporate",
    callToAction: toShortLine(brief.cta || snapshot.cta[0] || `Visit ${brief.name}`, `Visit ${brief.name}`, 90),
    hasProcess: processSteps.length === 3,
    processSteps: processSteps.length === 3 ? processSteps : [],
  };
}

function buildDeterministicMarketingPackage(
  snapshot: ExtractedSiteSnapshot,
  semantic: SemanticAnalysis,
  brief: ExtractedSiteBrief,
  normalizedUrl: string,
): MarketingPackage {
  const urlLabel = normalizedUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const fallbackBenefits = extractBenefitStatements([
    semantic.mainValueProposition,
    semantic.whatItIs,
    snapshot.description,
    snapshot.longDescription,
    ...snapshot.paragraphs,
    ...snapshot.featureCandidates,
  ]);
  const slogans = [
    toDescriptionSceneLine(brief.slogan[0] || semantic.emotionalHook, semantic.emotionalHook),
    toDescriptionSceneLine(brief.slogan[1] || semantic.mainValueProposition, semantic.mainValueProposition),
    toDescriptionSceneLine(brief.slogan[2] || semantic.targetAudience, semantic.targetAudience),
  ];

  return {
    hooks: uniqueNonEmpty(
      [
        semantic.emotionalHook,
        semantic.mainValueProposition,
        semantic.keyBenefits[0] || "",
        snapshot.cta[0] || "",
      ],
      4,
    ),
    coreAngle: toShortLine(semantic.mainValueProposition, `Why ${semantic.productName} stands out`, 120),
    slogans,
    primaryNarrative: toShortLine(snapshot.longDescription || semantic.whatItIs, semantic.whatItIs, 180),
    sceneStrategy: [
      "Introduce the product clearly",
      "Deliver a concise 3-line slogan",
      "Show 3 reasons to choose it",
      ...(semantic.hasProcess ? ["Explain the 3-step usage flow"] : []),
      "Show the product page in motion",
      "Close on the clean URL",
    ],
    brief: {
      name: semantic.productName,
      slogan: slogans,
      description: toShortLine(semantic.mainValueProposition, semantic.whatItIs, 180),
      features: takeBullets(semantic.keyBenefits.length ? semantic.keyBenefits : fallbackBenefits, 3),
      stepsToUse: semantic.hasProcess ? takeBullets(semantic.processSteps, 3) : [],
      cta: semantic.callToAction,
      urlLabel,
      audience: buildAudienceWordsFromSnapshot(snapshot, semantic),
    },
  };
}

function buildDeterministicVideoScript(marketing: MarketingPackage): VideoScript {
  const scenes: VideoScriptScene[] = [
    {
      scene: 1,
      type: "brand-reveal-alt",
      text: marketing.brief.name,
      visual: "logo reveal with clean brand entrance",
      voiceover: marketing.hooks[0] || marketing.brief.name,
      duration: 2.4,
      eyebrow: "Intro",
      title: marketing.brief.name,
      subtitle: marketing.brief.description.slice(0, 110),
      description: "",
      bullets: [],
    },
    {
      scene: 2,
      type: "center-text",
      text: marketing.brief.slogan.join(" | "),
      visual: "centered message with animated atmospheric background",
      voiceover: marketing.primaryNarrative,
      duration: 2.7,
      eyebrow: "Message",
      title: marketing.brief.slogan[0],
      subtitle: marketing.brief.slogan[1],
      description: marketing.brief.slogan[2],
      bullets: [],
    },
    {
      scene: 3,
      type: "website-scroll",
      text: marketing.brief.urlLabel,
      visual: "captured product page scroll",
      voiceover: "See the product page in motion.",
      duration: 2.8,
      eyebrow: "Website",
      title: marketing.brief.urlLabel.toLowerCase(),
      subtitle: "Auto-captured product page",
      description: "",
      bullets: [],
    },
    {
      scene: 4,
      type: "website-url",
      text: marketing.brief.urlLabel,
      visual: "clean domain lockup",
      voiceover: marketing.brief.urlLabel,
      duration: 1.8,
      eyebrow: "Website",
      title: marketing.brief.urlLabel.toLowerCase(),
      subtitle: "",
      description: "",
      bullets: [],
    },
  ];

  return {
    projectName: marketing.brief.name,
    preset: randomChoice(generatedPresets),
    scenes,
  };
}

function buildExtractedSiteSnapshot(scraped: ScrapedSiteData, normalizedUrl: string): ExtractedSiteSnapshot {
  return {
    url: normalizedUrl,
    domainLabel: getDomainLabel(normalizedUrl),
    pathname: getUrlPathname(normalizedUrl),
    isSubpage: isSubpageUrl(normalizedUrl),
    pageSlugLabel: getPageSlugLabel(normalizedUrl),
    productName: scraped.pageName || scraped.siteName || scraped.title || getDomainLabel(normalizedUrl),
    title: scraped.title,
    description: scraped.description,
    longDescription: scraped.longDescription,
    headings: scraped.headings.slice(0, 6),
    paragraphs: scraped.paragraphs.slice(0, 4),
    bullets: scraped.bullets.slice(0, 6),
    featureCandidates: scraped.featureCandidates.slice(0, 6),
    cta: scraped.cta.slice(0, 4),
    priceLines: scraped.priceLines.slice(0, 4),
    contactDetails: scraped.contactDetails.slice(0, 4),
    socialLinks: scraped.socialLinks.slice(0, 4),
    productUrl: scraped.productUrl,
    logoImageUrl: scraped.logoImageUrl,
    screenshotImageUrls: scraped.screenshotImageUrls.slice(0, 4),
  };
}

function normalizePlanValue(value: string | undefined, fallback: string, maxLength: number) {
  return toShortLine(value ?? "", fallback, maxLength);
}

function buildSceneTextAlternatives(
  sceneType: SupportedGeneratedSceneType,
  scenePlan: GeneratedScenePlan,
  scraped: ScrapedSiteData,
  projectName: string,
  normalizedDomain: string,
) {
  switch (sceneType) {
    case "description":
      return {
        title: dedupeTextOptions([scenePlan.title, scraped.headings[1] || "", projectName], 90),
        subtitle: dedupeTextOptions([scenePlan.subtitle, scraped.headings[2] || "", scraped.description || ""], 120),
        description: dedupeTextOptions([scenePlan.description, scraped.headings[3] || "", scraped.paragraphs[0] || ""], 120),
      };
    case "product-showcase":
      return {
        title: dedupeTextOptions([scenePlan.title, scraped.headings[1] || "", scraped.featureCandidates[0] || "", `${projectName} in action`], 90),
        subtitle: dedupeTextOptions([scenePlan.subtitle, scraped.paragraphs[0] || "", scraped.description || "", `Built around ${projectName}`], 120),
        description: dedupeTextOptions([scenePlan.description, scraped.featureCandidates[1] || ""], 120),
      };
    case "process":
      return {
        title: dedupeTextOptions([scenePlan.title, `How to use ${projectName}`, "How it works"], 90),
        subtitle: dedupeTextOptions([scenePlan.subtitle, scraped.description || "", `Three steps to use ${projectName}`], 120),
        description: dedupeTextOptions([scenePlan.description, briefEmptyString()], 120),
      };
    case "feature-grid":
      return {
        title: dedupeTextOptions([scenePlan.title, `Why ${projectName} stands out`, "Core features"], 90),
        subtitle: dedupeTextOptions([scenePlan.subtitle, scraped.description || ""], 120),
        description: dedupeTextOptions([scenePlan.description], 120),
      };
    case "audience-reveal":
      return {
        title: dedupeTextOptions([scenePlan.title, getRandomAudienceTitle(), `Made for ${projectName} users`], 90),
        subtitle: dedupeTextOptions([scenePlan.subtitle, scraped.description || ""], 120),
        description: dedupeTextOptions([scenePlan.description], 120),
      };
    case "cta":
    case "cta-panel":
      return {
        title: dedupeTextOptions([scenePlan.title, scenePlan.description || "", `Visit ${projectName}`], 90),
        subtitle: dedupeTextOptions([scenePlan.subtitle, normalizedDomain], 120),
        description: dedupeTextOptions([scenePlan.description, "Get started"], 120),
      };
    default:
      return {
        title: dedupeTextOptions([scenePlan.title, scraped.headings[0] || projectName], 90),
        subtitle: dedupeTextOptions([scenePlan.subtitle, scraped.description || ""], 120),
        description: dedupeTextOptions([scenePlan.description, scraped.paragraphs[0] || ""], 120),
      };
  }
}

function briefEmptyString() {
  return "";
}

function chooseUniqueText(options: string[], used: Set<string>, fallback: string) {
  for (const option of options) {
    const normalized = option.replace(/\s+/g, " ").trim().toLowerCase();
    if (!normalized) continue;
    if (!used.has(normalized)) {
      used.add(normalized);
      return option;
    }
  }

  const fallbackValue = fallback.replace(/\s+/g, " ").trim();
  if (fallbackValue) used.add(fallbackValue.toLowerCase());
  return fallback;
}

function buildProjectPlanFromVideoScript(marketing: MarketingPackage, script: VideoScript): GeneratedProjectPlan {
  const cleanSlogans = buildMeaningfulSloganLines(
    [
      ...marketing.brief.slogan,
      marketing.brief.description,
      ...marketing.brief.features,
      marketing.primaryNarrative,
      marketing.coreAngle,
    ],
    marketing.brief.name,
  );
  const cleanFeatures = takeBullets(marketing.brief.features.filter((line) => !isWeakMarketingCopy(line)), 3);
  const cleanSteps = takeBullets(marketing.brief.stepsToUse.filter((line) => !isWeakMarketingCopy(line)), 3);

  return {
    projectName: script.projectName || marketing.brief.name,
    preset: generatedPresets.includes(script.preset) ? script.preset : randomChoice(generatedPresets),
    brief: {
      ...marketing.brief,
      slogan: cleanSlogans,
      features: cleanFeatures.length === 3 ? cleanFeatures : marketing.brief.features,
      stepsToUse: cleanSteps.length === 3 ? cleanSteps : marketing.brief.stepsToUse,
    },
    scenes: script.scenes.map((scene) => ({
      type: scene.type,
      eyebrow: scene.eyebrow,
      title: scene.title,
      subtitle: scene.subtitle,
      description: scene.description,
      bullets: scene.bullets,
      processStepDescriptions: scene.processStepDescriptions,
      mediaPosition: scene.mediaPosition,
    })),
  };
}

function buildFixedProjectPlanFromBrandBrief(brief: GeneratedBrandBrief, scraped: ScrapedSiteData, normalizedUrl: string): GeneratedProjectPlan {
  const projectName = normalizePlanValue(brief.name, scraped.pageName || scraped.siteName || scraped.title || getDomainLabel(normalizedUrl), 80);
  const normalizedDomain = normalizedUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  // The AI-generated slogan is used verbatim (only whitespace/quotes cleaned).
  // It is split into three logical lines that fill the description scene and
  // is also reused in the project payload.
  const projectSlogan =
    cleanSlogan(brief.slogan[0] || "") ||
    cleanSlogan(brief.slogan[1] || "") ||
    cleanSlogan(brief.slogan[2] || "") ||
    cleanSlogan(brief.description || "") ||
    projectName;
  const [sloganLine1, sloganLine2, sloganLine3] = splitSloganIntoThreeLines(projectSlogan);
  const audienceWords = uniqueNonEmpty(brief.audience, 6);
  const cleanBrief: GeneratedBrandBrief = {
    name: projectName,
    slogan: [sloganLine1 || projectSlogan, sloganLine2 || projectSlogan, sloganLine3 || projectSlogan],
    description: toShortLine(brief.description || scraped.description || `Explore ${projectName}.`, `Explore ${projectName}.`, 180),
    features: takeBullets(brief.features, 3),
    stepsToUse: [],
    cta: toShortLine(brief.cta || `Visit ${projectName}`, `Visit ${projectName}`, 90),
    urlLabel: normalizeReadableCopy(brief.urlLabel || normalizedDomain, 90) || normalizedDomain,
    audience: audienceWords.length > 0 ? audienceWords : buildAudienceWordsFromSnapshot(buildExtractedSiteSnapshot(scraped, normalizedUrl), null),
  };

  return {
    projectName,
    preset: randomChoice(generatedPresets),
    brief: cleanBrief,
    scenes: shuffleMiddleScenes([
      {
        type: randomIntroSceneType(),
        eyebrow: getDomainLabel(normalizedUrl),
        title: cleanBrief.name,
        subtitle: cleanBrief.description.slice(0, 110),
        description: "",
        bullets: [],
      },
      {
        type: "audience-reveal",
        eyebrow: "Perfect for",
        title: getRandomAudienceTitle(),
        subtitle: "",
        description: "",
        bullets: cleanBrief.audience,
      },
      {
      type: randomDescriptionSceneType(),
        eyebrow: "Message",
        title: sloganLine1 || projectSlogan,
        subtitle: sloganLine2,
        description: sloganLine3,
        bullets: [],
      },
      {
        type: "website-scroll",
        eyebrow: "Website",
        title: cleanBrief.urlLabel.toLowerCase(),
        subtitle: "Auto-captured product page",
        description: "",
        bullets: [],
        mediaPosition: randomChoice<"left" | "right">(["left", "right"]),
      },
      {
        type: "website-url",
        eyebrow: "Website",
        title: cleanBrief.urlLabel.toLowerCase(),
        subtitle: "",
        description: "",
        bullets: [],
      },
    ]),
  };
}

function buildProjectPayloadFromPlan(
  plan: GeneratedProjectPlan,
  scraped: ScrapedSiteData,
  normalizedUrl: string,
  urlLabelSource: string = normalizedUrl,
): GeneratedProjectPayload {
  const projectName = normalizePlanValue(plan.projectName, scraped.pageName || scraped.siteName || scraped.title || getDomainLabel(normalizedUrl), 80);
  const normalizedDomain = normalizedUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  // The closing URL scene mirrors the exact host used for the website screenshot
  // scroll (keeping "www." and any path) instead of the scraped source URL.
  const urlLabel = getUrlLabel(urlLabelSource);
  const preset = generatedPresets.includes(plan.preset) ? plan.preset : "white";
  const palette = generateIttenPalette(presetDefaults[preset]);
  const brief = plan.brief;
  const scenes: Scene[] = [];
  const usedSceneText = new Set<string>();
  const primaryVisualUrl = scraped.screenshotImageUrls[0] || scraped.ogImageUrl;
  const fallbackFeatureBullets = takeBullets(scraped.bullets.length ? scraped.bullets : scraped.headings.slice(1), 3);
  const featureFallbackSource = brief?.features?.length ? brief.features : scraped.featureCandidates.length ? scraped.featureCandidates : fallbackFeatureBullets;
  const fallbackPricingTitles = ["Starter", "Pro", "Team"];
  const fallbackPricingDescriptions = [
    toShortLine(scraped.bullets[0] || "Launch quickly with the essentials.", "Launch quickly with the essentials.", 48),
    toShortLine(scraped.bullets[1] || "Best balance of speed and polish.", "Best balance of speed and polish.", 48),
    toShortLine(scraped.bullets[2] || "Built for growing teams.", "Built for growing teams.", 48),
  ];
  const fallbackPlan = buildDeterministicProjectPlanFromBrief(buildDeterministicSiteBrief(scraped, normalizedUrl), scraped, normalizedUrl);
  const rawScenes = (plan.scenes.length > 0 ? plan.scenes : fallbackPlan.scenes).slice(0, MAX_GENERATED_SCENES);
  const normalizedScenePlans = introSceneTypes.includes(rawScenes[0]?.type as IntroSceneType)
    ? rawScenes
    : [fallbackPlan.scenes[0], ...rawScenes].slice(0, MAX_GENERATED_SCENES);

  normalizedScenePlans.forEach((scenePlan, index) => {
      const scene = createScene(scenePlan.type, scenes.length);
      const textAlternatives = buildSceneTextAlternatives(scenePlan.type, scenePlan, scraped, projectName, normalizedDomain);
      const baseUpdates: Partial<Omit<Scene, "id" | "type">> = {
        name: `${sceneDisplayNames[scenePlan.type]} ${index + 1}`,
      eyebrow: chooseUniqueText(
        dedupeTextOptions([scenePlan.eyebrow, scene.eyebrow, sceneDisplayNames[scenePlan.type]], 32),
        usedSceneText,
        normalizePlanValue(scenePlan.eyebrow, scene.eyebrow, 32),
      ),
      title: chooseUniqueText(
        textAlternatives.title,
        usedSceneText,
        normalizePlanValue(scenePlan.title, projectName, 90),
      ),
      subtitle: chooseUniqueText(
        textAlternatives.subtitle,
        usedSceneText,
        normalizePlanValue(scenePlan.subtitle, scene.subtitle || scraped.description || "", 120),
      ),
      description: chooseUniqueText(
        textAlternatives.description,
        usedSceneText,
        normalizePlanValue(scenePlan.description, scene.description || "", 120),
      ),
      mediaPosition: scenePlan.mediaPosition ?? scene.mediaPosition,
    };

    switch (scenePlan.type) {
      case "brand-reveal":
      case "brand-reveal-alt":
      case "brand-reveal-circle":
      case "brand-reveal-logo-click":
      case "brand-reveal-app-open":
      case "brand-reveal-search":
        scenes.push(
          withDuration(
            applyScene(scene, {
              ...baseUpdates,
              title: normalizePlanValue(brief?.name, projectName, 90),
              subtitle: normalizePlanValue(scenePlan.subtitle, brief?.description || scraped.description || "", 120),
              logoImageUrl: scraped.logoImageUrl,
            }),
            scene.durationSeconds,
          ),
        );
        break;
      case "slogan":
      case "description":
      case "description-wall":
      case "center-text":
      case "website-url":
      case "quote":
      case "cta":
      case "cta-panel":
        scenes.push(
          withDuration(
            applyScene(scene, {
              ...baseUpdates,
              title:
                scenePlan.type === "description" || scenePlan.type === "description-wall"
                  ? normalizePlanValue(brief?.slogan?.[0], baseUpdates.title || projectName, 90)
                  : scenePlan.type === "center-text"
                    ? cleanSlogan(brief?.slogan?.[0] || "") || baseUpdates.title || projectName
                    : scenePlan.type === "website-url"
                      ? urlLabel
                      : scenePlan.type === "cta-panel"
                        ? normalizePlanValue(scenePlan.title, brief?.cta || `Visit ${projectName}`, 90)
                        : baseUpdates.title,
              // The description scene renders the logical slogan across three
              // oversized lines (title / subtitle / description). The center-text
              // scene keeps only the first slogan line.
              subtitle:
                scenePlan.type === "description" || scenePlan.type === "description-wall"
                  ? normalizePlanValue(brief?.slogan?.[1], baseUpdates.subtitle || scraped.description || "", 120)
                  : scenePlan.type === "center-text"
                    ? ""
                    : baseUpdates.subtitle,
              description:
                scenePlan.type === "description" || scenePlan.type === "description-wall"
                  ? normalizePlanValue(brief?.slogan?.[2], baseUpdates.description || "", 120)
                  : scenePlan.type === "center-text"
                    ? ""
                    : baseUpdates.description,
            }),
            scene.durationSeconds,
          ),
        );
        break;
      case "product-showcase":
      case "website-scroll":
      case "website-scroll-front":
        scenes.push(
          withDuration(
            applyScene(scene, {
              ...baseUpdates,
              title: scenePlan.type === "product-showcase" ? baseUpdates.title : urlLabel,
              websiteImageUrl: primaryVisualUrl,
            }),
            scene.durationSeconds,
          ),
        );
        break;
      case "feature-grid": {
        const bullets = takeBullets(scenePlan.bullets, 3);
        const nextBullets = uniqueNonEmpty(bullets.length > 0 ? bullets : takeBullets(featureFallbackSource, 3), 3);
        const icons = getFeatureAnimatedIcons(Math.max(nextBullets.length, 1));
        scenes.push(
          withDuration(
            applyScene(scene, {
              ...baseUpdates,
              bullets: nextBullets,
              bulletEmojis: icons.slice(0, nextBullets.length).map((icon) => icon.fallbackEmoji),
              bulletImageUrls: icons.slice(0, nextBullets.length).map((icon) => icon.imageUrl),
            }),
            scene.durationSeconds,
          ),
        );
        break;
      }
      case "audience-reveal": {
        const planWords = takeBullets(scenePlan.bullets, 6);
        const fallbackWords = ["Developers", "Marketers", "Founders", "Designers"];
        const nextWords = uniqueNonEmpty(planWords.length > 0 ? planWords : fallbackWords, 6);
        scenes.push(
          withDuration(
            applyScene(scene, {
              ...baseUpdates,
              // Keep the eyebrow verbatim: normalizePlanValue strips trailing
              // prepositions (e.g. "for"), which would turn "Perfect for" into "Perfect".
              eyebrow: scenePlan.eyebrow?.trim() || "Perfect for",
              title: normalizePlanValue(scenePlan.title, getRandomAudienceTitle(), 90),
              bullets: nextWords.length > 0 ? nextWords : fallbackWords,
              bulletEmojis: [],
              bulletImageUrls: [],
              logoImageUrl: scraped.logoImageUrl,
            }),
            scene.durationSeconds,
          ),
        );
        break;
      }
      case "pricing":
      case "pricing-peek": {
        const planTitles = (scenePlan.pricingPlanTitles ?? []).map((item) => toShortLine(item, "", 24)).filter(Boolean).slice(0, 3);
        const planDescriptions = (scenePlan.pricingPlanDescriptions ?? []).map((item) => toShortLine(item, "", 56)).filter(Boolean).slice(0, 3);
        const bullets = takeBullets(scenePlan.bullets, 3);
        scenes.push(
          withDuration(
            applyScene(scene, {
              ...baseUpdates,
              bullets: bullets.length > 0 ? bullets : scene.type === "pricing-peek" ? ["$19", "$49", "$99"] : ["Starter - $19", "Pro - $49", "Team - $99"],
              pricingPlanTitles: planTitles.length === 3 ? planTitles : fallbackPricingTitles,
              pricingPlanDescriptions: planDescriptions.length === 3 ? planDescriptions : fallbackPricingDescriptions,
            }),
            scene.durationSeconds,
          ),
        );
        break;
      }
      case "process": {
        const bullets = uniqueNonEmpty(takeBullets(scenePlan.bullets, 3), 3);
        const descriptions = uniqueNonEmpty(
          (scenePlan.processStepDescriptions ?? []).map((item) => toShortLine(item, "", 56)).filter(Boolean).slice(0, 3),
          3,
        );
        scenes.push(
          withDuration(
            applyScene(scene, {
              ...baseUpdates,
              bullets: bullets.length === 3 ? bullets : brief?.stepsToUse?.length === 3 ? brief.stepsToUse : [`Add ${projectName}`, "Shape the message", "Publish the result"],
              processStepDescriptions:
                descriptions.length === 3
                  ? descriptions
                  : brief?.stepsToUse?.length === 3
                    ? brief.stepsToUse.map((step) => toShortLine(step, step, 56))
                  : [
                      toShortLine(scraped.headings[0] || "See the core offer.", "See the core offer.", 56),
                      toShortLine(scraped.headings[1] || "Understand the value fast.", "Understand the value fast.", 56),
                      toShortLine(scraped.cta[0] || "Take the next step.", "Take the next step.", 56),
                    ],
            }),
            scene.durationSeconds,
          ),
        );
        break;
      }
    }
  });

  // Rebuild the full logical slogan from the three split lines so the editable
  // slogan field in the UI shows the complete sentence, not just the first line.
  const slogan =
    cleanSlogan((brief?.slogan ?? []).filter(Boolean).join(" ")) ||
    cleanSlogan(scenes.find((scene) => scene.type === "description" || scene.type === "center-text" || scene.type === "slogan")?.title || "") ||
    cleanSlogan(projectName);

  return {
    projectName,
    slogan,
    audienceWords: uniqueNonEmpty(brief?.audience ?? [], 6),
    sceneTrack: {
      id: "main-track",
      name: "Scene Track",
      scenes,
    },
    exportSettings: {
      fps: 30,
      transitionSeconds: 0.4,
      backgroundColor: palette.backgroundColor,
      textColor: palette.textColor,
      accentColor: palette.accentColor,
      fontChoice: randomGeneratedFontChoice(),
      preset,
      resolution: "720p",
      profile: "standard",
    },
  };
}

async function readOpenAiJsonResponse<T>(response: Response, model: string, errorContext: string): Promise<T> {
  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(`OpenAI request failed: ${response.status} ${response.statusText}${errorText ? ` - ${errorText}` : ""}`);
  }

  const payload = (await response.json()) as {
    output_text?: string;
    output?: Array<{
      content?: Array<{
        type?: string;
        text?: string;
      }>;
    }>;
  };

  const responseText =
    payload.output_text ||
    payload.output
      ?.flatMap((item) => item.content ?? [])
      .map((item) => item.text ?? "")
      .join("")
      .trim() ||
    "";

  if (!responseText) {
    throw new Error(`OpenAI returned an empty ${errorContext} for model ${model}.`);
  }

  try {
    return JSON.parse(responseText) as T;
  } catch {
    throw new Error(`OpenAI returned invalid JSON for model ${model}.`);
  }
}

async function requestOpenAiStructuredJson<T>({
  model,
  schemaName,
  schema,
  systemPrompt,
  userPrompt,
}: {
  model: string;
  schemaName: string;
  schema: Record<string, unknown>;
  systemPrompt: string;
  userPrompt: string;
}): Promise<T> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing OPENAI_API_KEY.");
  }

  const response = await fetch(OPENAI_RESPONSES_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      reasoning: { effort: "medium" },
      input: [
        {
          role: "system",
          content: [
            {
              type: "input_text",
              text: systemPrompt,
            },
          ],
        },
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: userPrompt,
            },
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: schemaName,
          strict: true,
          schema,
        },
      },
    }),
    signal: AbortSignal.timeout(30000),
  });

  return readOpenAiJsonResponse<T>(response, model, schemaName);
}

async function requestOpenAiSemanticAnalysis(snapshot: ExtractedSiteSnapshot, model: string): Promise<SemanticAnalysis> {
  const semantic = await requestOpenAiStructuredJson<Partial<SemanticAnalysis>>({
    model,
    schemaName: "website_semantic_analysis",
    systemPrompt:
      "You are a marketing analyst. Analyze extracted website data and return only grounded semantic product understanding. Return valid JSON only and never invent unsupported claims. If the source page is a directory, launch platform, or listing page, analyze the specific product/entity on that page, not the host platform itself.",
    userPrompt: `Analyze this extracted website snapshot and return a structured semantic profile.\n\nInput:\n${JSON.stringify(
      {
        ...snapshot,
        compactText: buildCompactSiteText(snapshot),
      },
      null,
      2,
    )}\n\nRules:\n- Ignore navigation labels, menu items, banner announcements, login/signup prompts, blog links, and section headings unless they contain real product meaning\n- keyBenefits must be complete standalone phrases with clear meaning, not labels or fragments\n- Never return unfinished clauses ending in words like and, with, for, to\n\nReturn fields:\n- productName\n- whatItIs\n- targetAudience\n- mainProblem\n- mainValueProposition\n- emotionalHook\n- keyBenefits (3 items)\n- proofPoints (0-3 items)\n- adTone\n- callToAction\n- hasProcess\n- processSteps (exactly 3 only if clearly supported, else empty array)`,
    schema: {
      type: "object",
      properties: {
        productName: { type: "string" },
        whatItIs: { type: "string" },
        targetAudience: { type: "string" },
        mainProblem: { type: "string" },
        mainValueProposition: { type: "string" },
        emotionalHook: { type: "string" },
        keyBenefits: { type: "array", minItems: 3, maxItems: 3, items: { type: "string" } },
        proofPoints: { type: "array", maxItems: 3, items: { type: "string" } },
        adTone: { type: "string" },
        callToAction: { type: "string" },
        hasProcess: { type: "boolean" },
        processSteps: { type: "array", maxItems: 3, items: { type: "string" } },
      },
      required: [
        "productName",
        "whatItIs",
        "targetAudience",
        "mainProblem",
        "mainValueProposition",
        "emotionalHook",
        "keyBenefits",
        "proofPoints",
        "adTone",
        "callToAction",
        "hasProcess",
        "processSteps",
      ],
      additionalProperties: false,
    },
  });

  if (
    !semantic.productName ||
    !semantic.whatItIs ||
    !semantic.targetAudience ||
    !semantic.mainProblem ||
    !semantic.mainValueProposition ||
    !semantic.emotionalHook ||
    !Array.isArray(semantic.keyBenefits) ||
    semantic.keyBenefits.length !== 3 ||
    !Array.isArray(semantic.proofPoints) ||
    !semantic.adTone ||
    !semantic.callToAction ||
    typeof semantic.hasProcess !== "boolean" ||
    !Array.isArray(semantic.processSteps) ||
    (semantic.hasProcess && semantic.processSteps.length !== 3) ||
    (!semantic.hasProcess && semantic.processSteps.length !== 0)
  ) {
    throw new Error("OpenAI returned an incomplete semantic analysis.");
  }

  return semantic as SemanticAnalysis;
}

async function requestOpenAiMarketingPackage(
  snapshot: ExtractedSiteSnapshot,
  semantic: SemanticAnalysis,
  model: string,
): Promise<MarketingPackage> {
  const marketing = await requestOpenAiStructuredJson<Partial<MarketingPackage>>({
    model,
    schemaName: "website_marketing_package",
    systemPrompt:
      "You are a performance marketing strategist. Turn structured product understanding into concise ad-ready messaging. Return valid JSON only and keep copy short, distinct, and motion-graphics-friendly. Always market the product/entity being analyzed, not the directory or launch platform hosting the page.",
    userPrompt: `Create a marketing package from this extracted website snapshot and semantic analysis.\n\nSnapshot:\n${JSON.stringify(
      {
        url: snapshot.url,
        productName: snapshot.productName,
        cta: snapshot.cta,
        priceLines: snapshot.priceLines,
        featureCandidates: snapshot.featureCandidates,
        compactText: buildCompactSiteText(snapshot),
      },
      null,
      2,
    )}\n\nSemantic analysis:\n${JSON.stringify(semantic, null, 2)}\n\nRequirements:\n- hooks: 3 to 5 ad hooks\n- coreAngle: one main marketing angle\n- slogans: exactly 3 short lines, usually 2 to 3 words each, ideally under 24 characters per line\n- primaryNarrative: one concise summary paragraph for the overall ad story\n- sceneStrategy: 5 to 6 short scene intentions in order\n- brief must contain name, slogan, description, features, stepsToUse, cta, urlLabel\n- brief.features must be exactly 3 benefits\n- brief.stepsToUse must be exactly 3 items only when semantic.hasProcess is true, else empty array\n- brief.urlLabel must remove protocol noise like https://\n- slogans and features must be complete, meaningful, self-contained phrases\n- do not return section labels, menu labels, announcement copy, or unfinished fragments`,
    schema: {
      type: "object",
      properties: {
        hooks: { type: "array", minItems: 3, maxItems: 5, items: { type: "string" } },
        coreAngle: { type: "string" },
        slogans: { type: "array", minItems: 3, maxItems: 3, items: { type: "string" } },
        primaryNarrative: { type: "string" },
        sceneStrategy: { type: "array", minItems: 5, maxItems: 6, items: { type: "string" } },
        brief: {
          type: "object",
          properties: {
            name: { type: "string" },
            slogan: { type: "array", minItems: 3, maxItems: 3, items: { type: "string" } },
            description: { type: "string" },
            features: { type: "array", minItems: 3, maxItems: 3, items: { type: "string" } },
            stepsToUse: { type: "array", maxItems: 3, items: { type: "string" } },
            cta: { type: "string" },
            urlLabel: { type: "string" },
          },
          required: ["name", "slogan", "description", "features", "stepsToUse", "cta", "urlLabel"],
          additionalProperties: false,
        },
      },
      required: ["hooks", "coreAngle", "slogans", "primaryNarrative", "sceneStrategy", "brief"],
      additionalProperties: false,
    },
  });

  if (
    !Array.isArray(marketing.hooks) ||
    marketing.hooks.length < 3 ||
    !marketing.coreAngle ||
    !Array.isArray(marketing.slogans) ||
    marketing.slogans.length !== 3 ||
    !marketing.primaryNarrative ||
    !Array.isArray(marketing.sceneStrategy) ||
    !marketing.brief ||
    !marketing.brief.name ||
    !Array.isArray(marketing.brief.slogan) ||
    marketing.brief.slogan.length !== 3 ||
    !marketing.brief.description ||
    !Array.isArray(marketing.brief.features) ||
    marketing.brief.features.length !== 3 ||
    !Array.isArray(marketing.brief.stepsToUse) ||
    !marketing.brief.cta ||
    !marketing.brief.urlLabel ||
    (semantic.hasProcess && marketing.brief.stepsToUse.length !== 3) ||
    (!semantic.hasProcess && marketing.brief.stepsToUse.length !== 0)
  ) {
    throw new Error("OpenAI returned an incomplete marketing package.");
  }

  return marketing as MarketingPackage;
}

async function requestOpenAiVideoScript(
  snapshot: ExtractedSiteSnapshot,
  semantic: SemanticAnalysis,
  marketing: MarketingPackage,
  model: string,
): Promise<VideoScript> {
  const script = await requestOpenAiStructuredJson<Partial<VideoScript>>({
    model,
    schemaName: "website_video_script",
    systemPrompt:
      "You are a motion ad scriptwriter. Convert structured marketing inputs into a fixed scene-by-scene promo script. Return valid JSON only. Keep each scene direct, visual, and easy to render. Always script the product/entity being analyzed, not the host directory or listing platform.",
    userPrompt: `Create a video script from the extracted website snapshot, semantic analysis, and marketing package.\n\nSnapshot:\n${JSON.stringify(
      {
        url: snapshot.url,
        productName: snapshot.productName,
        logoImageUrl: snapshot.logoImageUrl,
        screenshotImageUrls: snapshot.screenshotImageUrls,
        productUrl: snapshot.productUrl,
      },
      null,
      2,
    )}\n\nSemantic analysis:\n${JSON.stringify(semantic, null, 2)}\n\nMarketing package:\n${JSON.stringify(marketing, null, 2)}\n\nRequirements:\n- Return exactly 4 scenes\n- Scene order must be: intro, center-text, website-scroll, website-url\n- Scene 1 type must be "brand-reveal-alt"\n- Only use these types: brand-reveal-alt, center-text, website-scroll, website-url\n- Every scene needs: scene, type, text, visual, voiceover, duration, eyebrow, title, subtitle, description, bullets\n- intro scene title must be the exact product name from marketing.brief.name, not a marketing hook\n- center-text scene must use the 3 slogan lines from the brief across title, subtitle, description\n- each center-text line should stay very short, ideally under 24 characters\n- website-scroll scene must show the captured product page before the URL scene\n- URL scene title must contain only the clean url label without protocol`,
    schema: {
      type: "object",
      properties: {
        projectName: { type: "string" },
        preset: { type: "string", enum: generatedPresets },
        scenes: {
          type: "array",
          minItems: 4,
          maxItems: 4,
          items: {
            type: "object",
            properties: {
              scene: { type: "integer" },
              type: { type: "string", enum: ["brand-reveal-alt", "center-text", "website-scroll", "website-url"] },
              text: { type: "string" },
              visual: { type: "string" },
              voiceover: { type: "string" },
              duration: { type: "number" },
              eyebrow: { type: "string" },
              title: { type: "string" },
              subtitle: { type: "string" },
              description: { type: "string" },
              bullets: { type: "array", items: { type: "string" }, maxItems: 3 },
              processStepDescriptions: { type: "array", items: { type: "string" }, maxItems: 3 },
              mediaPosition: { type: "string", enum: ["left", "right", "bottom"] },
            },
            required: ["scene", "type", "text", "visual", "voiceover", "duration", "eyebrow", "title", "subtitle", "description", "bullets"],
            additionalProperties: false,
          },
        },
      },
      required: ["projectName", "preset", "scenes"],
      additionalProperties: false,
    },
  });

  const sceneTypes = script.scenes?.map((scene) => scene?.type) ?? [];
  const expectedTypes = ["brand-reveal-alt", "center-text", "website-scroll", "website-url"];

  if (
    !script.projectName ||
    !script.preset ||
    !Array.isArray(script.scenes) ||
    script.scenes.length !== expectedTypes.length ||
    sceneTypes.some((type, index) => type !== expectedTypes[index]) ||
    script.scenes.some((scene) => !scene || !scene.text || !scene.visual || !scene.voiceover || typeof scene.duration !== "number") ||
    script.scenes[1]?.title !== marketing.brief.slogan[0] ||
    script.scenes[1]?.subtitle !== marketing.brief.slogan[1] ||
    script.scenes[1]?.description !== marketing.brief.slogan[2]
  ) {
    throw new Error("OpenAI returned an incomplete video script.");
  }

  return script as VideoScript;
}

async function requestOpenAiScenePlan(scraped: ScrapedSiteData, normalizedUrl: string): Promise<GeneratedProjectPlan> {
  const model = process.env.OPENAI_MODEL || "gpt-5.4-mini";
  const snapshot = buildExtractedSiteSnapshot(scraped, normalizedUrl);
  const normalizedDomain = normalizedUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const brief = await requestOpenAiStructuredJson<{
    name?: string;
    slogan?: string;
    description?: string;
    features?: string[];
    cta?: string;
    urlLabel?: string;
    whatItDoes?: string;
    audience?: string[];
  }>({
    model,
    schemaName: "website_simple_brand_brief",
    systemPrompt:
      "You are a senior copywriter creating a minimal website brand brief for short promo videos. Return valid JSON only. Ground every field in the analyzed website. Do not invent facts. Ignore navigation, menu labels, blog links, banner announcements, and generic UI copy. Write the slogan as a real, complete marketing slogan that could headline a product video. Before naming the audience, first reason about WHAT the product actually does, then infer WHO benefits from that specific capability.",
    userPrompt: `Analyze this website snapshot and return only the core video inputs.\n\nInput:\n${JSON.stringify(
      {
        productName: snapshot.productName,
        title: snapshot.title,
        description: snapshot.description,
        longDescription: snapshot.longDescription,
        headings: snapshot.headings,
        paragraphs: snapshot.paragraphs,
        featureCandidates: snapshot.featureCandidates,
        cta: snapshot.cta,
        compactText: buildCompactSiteText(snapshot),
        urlLabel: normalizedDomain,
      },
      null,
      2,
    )}\n\nReturn fields:\n- name: the product or brand name\n- slogan: ONE complete, logical marketing slogan written as a full, natural sentence (about 6 to 12 words) that captures what this product does and why it matters. It will be split across three lines in the video, so it must read as one coherent sentence.\n- features: exactly 3 short complete feature lines\n- cta: one short CTA line\n- urlLabel: clean url without protocol\n- description: one short supporting sentence\n- whatItDoes: ONE short sentence (max 20 words) describing what this product actually does and the core problem it solves, based only on the site content\n- audience: choose exactly 4 labels from the allowedAudiences list below that best fit WHO this product is for. Derive the choice from whatItDoes: think about which specific people or teams would benefit from that capability, then pick the closest matching labels from the list. Every value MUST be copied verbatim from allowedAudiences. Do NOT invent new labels. Do NOT repeat a label.\n\nSlogan guidance:\n- write a full, self-contained sentence that reads naturally on its own\n- base it on the real value, audience, and tone found in the site content\n- the sentence must flow logically from start to finish so it can be broken into three lines\n- example: for a product named Atlarix, a good slogan is "Atlarix is where your development team works."\n- more examples of good slogans: "Ship your product faster with one clear workflow", "Design that converts visitors into loyal customers", "Automate your entire workflow in minutes"\n- never output generic section labels such as "Key features", "Our solutions", "Features", "Pricing", "Blog"\n- never output a fragment that ends with and, with, for, to, of, the, a, an\n\nAudience guidance:\n- FIRST determine what the product does (whatItDoes), THEN pick the 4 best-fitting labels from allowedAudiences\n- every audience value MUST be an exact string from allowedAudiences (same spelling and casing)\n- never output a tool, technology, integration, or product name\n- never output pronouns such as "You", "We", "Us", "Your"\n- do not invent audiences that are not in allowedAudiences\n\nallowedAudiences: ${JSON.stringify(AUDIENCE_CATALOG)}`,
    schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        slogan: { type: "string" },
        description: { type: "string" },
        features: { type: "array", minItems: 3, maxItems: 3, items: { type: "string" } },
        cta: { type: "string" },
        urlLabel: { type: "string" },
        whatItDoes: { type: "string" },
        audience: { type: "array", minItems: 4, maxItems: 4, items: { type: "string", enum: [...AUDIENCE_CATALOG] } },
      },
      required: ["name", "slogan", "description", "features", "cta", "urlLabel", "whatItDoes", "audience"],
      additionalProperties: false,
    },
  });

  const rawAiSlogan = typeof brief.slogan === "string" ? brief.slogan.trim() : "";
  // Guard against the model returning a generic section label (e.g. "Key
  // features") or a fragment. When that happens we rebuild a real logical
  // slogan from the scraped content instead of shipping the weak label.
  const aiSlogan =
    rawAiSlogan && !isGenericSectionLabel(rawAiSlogan) && !isWeakMarketingCopy(rawAiSlogan)
      ? rawAiSlogan
      : buildLogicalSlogan(
          brief.name || scraped.pageName || scraped.siteName || scraped.title || getDomainLabel(normalizedUrl),
          [scraped.description, scraped.longDescription, scraped.paragraphs[0] || "", scraped.headings[1] || "", scraped.headings[2] || ""],
          "helps you get more done",
        );

  if (
    !brief.name ||
    !aiSlogan ||
    !brief.description ||
    !Array.isArray(brief.features) ||
    brief.features.length !== 3 ||
    !brief.cta ||
    !brief.urlLabel
  ) {
    throw new Error("OpenAI returned an incomplete brand brief.");
  }

  // The model must pick from the fixed AUDIENCE_CATALOG. We snap its answer to
  // the catalog, always include "Developers", and top up with popular defaults
  // when the model returned too few valid entries. This keeps the Audience
  // scene consistent and free of tool/UI noise such as "VsCode" or "You
  // Approvals".
  const aiAudience = Array.isArray(brief.audience) ? brief.audience.map((word) => String(word || "")) : [];
  const audienceWords = finalizeAudienceWords(aiAudience, 4);

  return buildFixedProjectPlanFromBrandBrief(
    {
      name: brief.name,
      slogan: [aiSlogan, aiSlogan, aiSlogan],
      description: brief.description,
      features: brief.features,
      stepsToUse: [],
      cta: brief.cta,
      urlLabel: brief.urlLabel,
      audience: audienceWords,
    },
    scraped,
    normalizedUrl,
  );
}

export async function generateProjectFromUrl(inputUrl: string): Promise<GeneratedProjectPayload> {
  const url = inputUrl.trim();
  if (!url) throw new Error("Add a website URL first.");

  let normalizedUrl: string;
  try {
    normalizedUrl = new URL(url.startsWith("http") ? url : `https://${url}`).toString();
  } catch {
    throw new Error("Enter a valid website URL.");
  }

  const scrapedResult = await scrapeSite(normalizedUrl).then(
    (value) => ({ status: "fulfilled" as const, value }),
    (reason) => ({ status: "rejected" as const, reason }),
  );

  if (scrapedResult.status === "rejected") {
    throw scrapedResult.reason;
  }

  const scraped = scrapedResult.value;
  // Prefer the "Visit website" / product target when the input page is a listing
  // or directory page (e.g. https://devhunt.org/tool/difsh) so the scroll scene
  // shows the real product site instead of the directory page.
  let screenshotTargetUrl = resolveScreenshotTargetUrl(normalizedUrl, scraped.productUrl);
  const screenshotResult = await captureWebsiteScreenshotWithFinalUrl(screenshotTargetUrl).then(
    (value) => ({ status: "fulfilled" as const, value }),
    (reason) => ({ status: "rejected" as const, reason }),
  );

  let capturedScreenshot: Awaited<ReturnType<typeof captureWebsiteScreenshotWithFinalUrl>> | null = null;
  if (screenshotResult.status === "fulfilled") {
    if (isAuthOrOnboardingUrl(screenshotResult.value.finalUrl)) {
      console.warn("[generate-from-url] Screenshot target redirected to an auth page; ignoring that capture.", screenshotResult.value.finalUrl);

      // If a directory page linked to a product URL that redirects to signup,
      // use the original listing page as a visual fallback instead.
      if (getHostname(normalizedUrl) !== getHostname(screenshotTargetUrl) && !isAuthOrOnboardingUrl(normalizedUrl)) {
        const fallbackCapture = await captureWebsiteScreenshotWithFinalUrl(normalizedUrl).then(
          (value) => ({ status: "fulfilled" as const, value }),
          (reason) => ({ status: "rejected" as const, reason }),
        );
        if (fallbackCapture.status === "fulfilled" && !isAuthOrOnboardingUrl(fallbackCapture.value.finalUrl)) {
          capturedScreenshot = fallbackCapture.value;
        }
      }
    } else {
      capturedScreenshot = screenshotResult.value;
    }
  } else {
    console.warn("[generate-from-url] Website screenshot capture failed, using scraped imagery.", screenshotResult.reason);
  }

  if (capturedScreenshot) {
    screenshotTargetUrl = capturedScreenshot.finalUrl;
    scraped.screenshotImageUrls = uniqueNonEmpty([capturedScreenshot.screenshotDataUrl, ...scraped.screenshotImageUrls], 5);
    scraped.ogImageUrl = scraped.ogImageUrl || capturedScreenshot.screenshotDataUrl;
  } else {
    await inlineFallbackScreenshotImage(scraped);
  }

  const fallbackBrief = buildDeterministicSiteBrief(scraped, normalizedUrl);
  const fallbackPlan = buildDeterministicProjectPlanFromBrief(fallbackBrief, scraped, normalizedUrl);

  if (!process.env.OPENAI_API_KEY) {
    return buildProjectPayloadFromPlan(fallbackPlan, scraped, normalizedUrl, screenshotTargetUrl);
  }

  try {
    const aiPlan = await requestOpenAiScenePlan(scraped, normalizedUrl);
    return buildProjectPayloadFromPlan(aiPlan, scraped, normalizedUrl, screenshotTargetUrl);
  } catch (error) {
    console.error("[generate-from-url] OpenAI enhancement failed, using deterministic fallback.", error);
    return buildProjectPayloadFromPlan(fallbackPlan, scraped, normalizedUrl, screenshotTargetUrl);
  }
}
