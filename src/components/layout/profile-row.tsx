"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { useAuth } from "@/hooks/use-auth";
import type { AccountRole } from "@/lib/auth/roles";
import { Badge } from "@/components/ui/badge";
import { IconButton } from "@/components/ui/icon-button";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { ICONS } from "./nav-config";

const ROLE_BADGE: Record<AccountRole, { key: string; variant: "soft" | "info" | "secondary" | "outline" }> = {
  owner: { key: "roleOwner", variant: "soft" },
  admin: { key: "roleAdmin", variant: "info" },
  agent: { key: "roleAgent", variant: "secondary" },
  viewer: { key: "roleViewer", variant: "outline" },
};

/** Workspace name + the user's role there (role is always shown). */
export function WorkspaceLine() {
  const t = useTranslations("Sidebar");
  const { account, accountRole } = useAuth();
  if (!account?.name && !accountRole) return null;
  const role = accountRole ? ROLE_BADGE[accountRole] : null;
  return (
    <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
      <span className="truncate" title={account?.name}>
        {account?.name}
      </span>
      {role ? (
        <Badge variant={role.variant} className="ml-auto shrink-0">
          {t(role.key)}
        </Badge>
      ) : null}
    </div>
  );
}

/**
 * The bottom of the sidebar: who is signed in (their role is the tooltip),
 * a link to their profile, and sign out.
 */
export function ProfileRow() {
  const t = useTranslations("Sidebar");
  const tShell = useTranslations("Shell");
  const { user, profile, accountRole, signOut } = useAuth();
  const name = profile?.full_name ?? user?.name ?? t("defaultUser");
  const role = accountRole ? t(ROLE_BADGE[accountRole].key) : null;

  return (
    <div className="flex items-center gap-1 in-data-[rail=collapsed]:flex-col">
      <Link
        href="/settings?tab=profile"
        title={[name, role].filter(Boolean).join(" · ")}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1.5 transition-colors hover:bg-secondary"
      >
        <PersonAvatar name={name} src={profile?.avatar_url} size="md" />
        <span className="min-w-0 flex-1 in-data-[rail=collapsed]:sr-only">
          <span className="block truncate text-sm font-semibold text-foreground">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">{tShell("profile.view")}</span>
        </span>
      </Link>
      <IconButton
        label={t("menuSignOut")}
        title={t("menuSignOut")}
        icon={<ICONS.signOut />}
        onClick={() => void signOut()}
        className="text-muted-foreground"
      />
    </div>
  );
}
