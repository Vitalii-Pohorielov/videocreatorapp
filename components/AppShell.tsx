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
  const isFullScreenBannerEditor = pathname === "/banner";
  const isExpressVideoGeneration = pathname === "/express-video-generation";
  const isFullScreenWorkspace = isFullScreenEditor || isFullScreenBannerEditor || isExpressVideoGeneration;
  const [hasVisitedExpress, setHasVisitedExpress] = useState(isExpressVideoGeneration);

  useEffect(() => {
    if (isExpressVideoGeneration) setHasVisitedExpress(true);
  }, [isExpressVideoGeneration]);

  return (
    <>
      {isFullScreenWorkspace ? null : <AppHeader />}
      <div className="min-h-0 flex-1">{isExpressVideoGeneration ? null : children}</div>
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
      {isFullScreenWorkspace ? null : <AppFooter />}
    </>
  );
}
