"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { SkeletonCard } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { featureForPath, hasFeature } from "@/lib/auth/features";
import { isFillRoute } from "./nav-config";

/**
 * Keeps a staff member out of the pages of features their workspace
 * hasn't given them (src/lib/auth/features.ts), whatever link or URL
 * they came from. Other pages render as usual.
 */
export function FeatureGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { profile, accountRole, profileLoading } = useAuth();
  const t = useTranslations("Shell.noAccess");
  const tf = useTranslations("Features");
  const tp = useTranslations("UiPrimitives");

  const feature = featureForPath(pathname);
  if (!feature) return <>{children}</>;
  // Fill routes (the inbox, the flow editor) have no page padding.
  const inset = isFillRoute(pathname) ? "m-4 lg:m-8" : undefined;
  // Don't flash the page before we know what the member may see.
  if (profileLoading) {
    return (
      <div aria-busy="true" className={cn("space-y-4", inset)}>
        <span className="sr-only">{tp("loading")}</span>
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }
  if (hasFeature(accountRole, profile?.allowed_features ?? null, feature)) {
    return <>{children}</>;
  }

  return (
    <div
      className={cn(
        "flex flex-col items-center rounded-xl border border-border bg-card px-5 py-16 text-center",
        inset
      )}
    >
      <span className="mb-4 flex size-10 items-center justify-center rounded-lg bg-secondary text-foreground/75">
        <Lock className="size-5" aria-hidden />
      </span>
      {/* The top bar already has the page's h1. */}
      <h2 className="text-h3 text-foreground">{t("title")}</h2>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        {t("body", { feature: tf(`${feature}.label`) })}
      </p>
      <Link href="/dashboard" className={cn(buttonVariants(), "mt-5")}>
        {t("home")}
      </Link>
    </div>
  );
}
