"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { AuthGate } from "@/components/AuthGate";
import { AppFooter } from "@/components/AppFooter";
import { AppHeader } from "@/components/AppHeader";

const ExpressVideoGenerationWorkspace = dynamic(
  () => import("@/components/ExpressVideoGenerationWorkspace").then((module) => module.ExpressVideoGenerationWorkspace),
  { ssr: false, loading: () => null },
);
const BatchRenderWorkspace = dynamic(
  () => import("@/components/BatchRenderWorkspace").then((module) => module.BatchRenderWorkspace),
  { ssr: false, loading: () => null },
);

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isFullScreenEditor = pathname === "/editor";
  const isFullScreenBannerEditor = pathname === "/banner";
  const isExpressVideoGeneration = pathname === "/express-video-generation";
  const isBatchRender = pathname === "/batch-render";
  const isFullScreenWorkspace = isFullScreenEditor || isFullScreenBannerEditor || isExpressVideoGeneration || isBatchRender;
  const [hasVisitedExpress, setHasVisitedExpress] = useState(isExpressVideoGeneration);
  const [hasVisitedBatchRender, setHasVisitedBatchRender] = useState(isBatchRender);

  useEffect(() => {
    if (isExpressVideoGeneration) setHasVisitedExpress(true);
  }, [isExpressVideoGeneration]);

  useEffect(() => {
    if (isBatchRender) setHasVisitedBatchRender(true);
  }, [isBatchRender]);

  return (
    <>
      {isFullScreenWorkspace ? null : <AppHeader />}
      {isExpressVideoGeneration || isBatchRender ? null : <div className="min-h-0 flex-1">{children}</div>}
      {hasVisitedExpress ? (
        <div className={isExpressVideoGeneration ? "min-h-0 flex-1" : "hidden"}>
          <AuthGate
            requirePremium
            title="Sign in to use Express Render"
            description="Google authentication is required to access Express Render."
            premiumTitle="Express Render is a Premium feature"
            premiumDescription="Upgrade your account to generate videos with Express Render."
            fullScreen
          >
            <ExpressVideoGenerationWorkspace />
          </AuthGate>
        </div>
      ) : null}
      {hasVisitedBatchRender ? (
        <div className={isBatchRender ? "min-h-0 flex-1" : "hidden"}>
          <AuthGate
            requirePremium
            title="Sign in to use Batch Render"
            description="Google authentication is required to analyze websites and render batch videos."
            premiumTitle="Batch Render is a Premium feature"
            premiumDescription="Upgrade your account to analyze websites and render batch videos."
            fullScreen
          >
            <BatchRenderWorkspace />
          </AuthGate>
        </div>
      ) : null}
      {isFullScreenWorkspace ? null : <AppFooter />}
    </>
  );
}
