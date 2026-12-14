"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { AppFooter } from "@/components/AppFooter";
import { AppHeader } from "@/components/AppHeader";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isFullScreenEditor = pathname === "/editor";

  return (
    <>
      {isFullScreenEditor ? null : <AppHeader />}
      <div className="min-h-0 flex-1">{children}</div>
      {isFullScreenEditor ? null : <AppFooter />}
    </>
  );
}
