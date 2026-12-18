"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { featureForPath, hasFeature } from "@/lib/auth/features";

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

  const feature = featureForPath(pathname);
  if (!feature) return <>{children}</>;
  // Don't flash the page before we know what the member may see.
  if (profileLoading) return null;
  if (hasFeature(accountRole, profile?.allowed_features ?? null, feature)) {
    return <>{children}</>;
  }

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center">
      <span className="mb-4 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Lock className="size-5" aria-hidden />
      </span>
      <h1 className="text-lg font-semibold text-foreground">{t("title")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {t("body", { feature: tf(`${feature}.label`) })}
      </p>
      <Link href="/dashboard" className={cn(buttonVariants(), "mt-6")}>
        {t("home")}
      </Link>
    </div>
  );
}
