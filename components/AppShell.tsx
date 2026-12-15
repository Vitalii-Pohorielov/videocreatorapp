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

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isFullScreenEditor = pathname === "/editor";
  const isExpressVideoGeneration = pathname === "/express-video-generation";
  const isBatchStudio = pathname === "/batch-studio";
  const isVideoGenerationPage = isExpressVideoGeneration || isBatchStudio;
  const [hasVisitedExpress, setHasVisitedExpress] = useState(isExpressVideoGeneration);
  const [hasVisitedBatchStudio, setHasVisitedBatchStudio] = useState(isBatchStudio);

  useEffect(() => {
    if (isExpressVideoGeneration) setHasVisitedExpress(true);
    if (isBatchStudio) setHasVisitedBatchStudio(true);
  }, [isBatchStudio, isExpressVideoGeneration]);

  return (
    <>
      {isFullScreenEditor ? null : <AppHeader />}
      <div className="min-h-0 flex-1">{isVideoGenerationPage ? null : children}</div>
      {hasVisitedExpress ? (
        <div className={isExpressVideoGeneration ? "min-h-0 flex-1" : "hidden"}>
          <AuthGate
            requirePremium
            title="Sign in to use Express Render"
            description="Google authentication is required to access Express Render."
            premiumTitle="Express Render is a Premium feature"
            premiumDescription="Upgrade your account to generate videos with Express Render."
          >
            <ExpressVideoGenerationWorkspace mode="express" />
          </AuthGate>
        </div>
      ) : null}
      {hasVisitedBatchStudio ? (
        <div className={isBatchStudio ? "min-h-0 flex-1" : "hidden"}>
          <AuthGate
            requirePremium
            title="Sign in to use Batch Studio"
            description="Google authentication is required to access Batch Studio."
            premiumTitle="Batch Studio is a Premium feature"
            premiumDescription="Upgrade your account to generate videos with Batch Studio."
          >
            <ExpressVideoGenerationWorkspace mode="batch-studio" />
          </AuthGate>
        </div>
      ) : null}
      {isFullScreenEditor ? null : <AppFooter />}
    </>
  );
}
