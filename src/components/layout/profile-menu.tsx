"use client";

import Link from "next/link";
import { ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { useAuth } from "@/hooks/use-auth";
import type { AccountRole } from "@/lib/auth/roles";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { ICONS } from "./nav-config";

const ROLE_BADGE: Record<AccountRole, { key: string; variant: "warning" | "soft" | "secondary" | "outline" }> = {
  owner: { key: "roleOwner", variant: "warning" },
  admin: { key: "roleAdmin", variant: "soft" },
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
 * The account menu: who you are, which workspace and role, then Profile,
 * Settings, Support, Admin panel (platform admins only) and Sign out.
 * Two triggers: a full-width row with avatar, name and role at the bottom
 * of the sidebar, and the avatar alone in the top bar.
 */
export function ProfileMenu({ variant = "row" }: { variant?: "row" | "avatar" }) {
  const t = useTranslations("Sidebar");
  const tShell = useTranslations("Shell");
  const { user, profile, accountRole, signOut } = useAuth();
  const name = profile?.full_name ?? user?.name ?? t("defaultUser");
  const detail = accountRole ? t(ROLE_BADGE[accountRole].key) : (profile?.email ?? user?.email);
  const avatarOnly = variant === "avatar";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={tShell("profile.menu")}
        className={
          avatarOnly
            ? "flex size-9 items-center justify-center rounded-full"
            : "flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-secondary data-popup-open:bg-secondary in-data-[rail=collapsed]:justify-center in-data-[rail=collapsed]:px-0"
        }
      >
        <PersonAvatar name={name} src={profile?.avatar_url} size="sm" />
        {avatarOnly ? null : (
          <>
            <span className="min-w-0 flex-1 in-data-[rail=collapsed]:sr-only">
              <span className="block truncate text-sm font-medium text-foreground">{name}</span>
              {detail ? <span className="block truncate text-xs text-muted-foreground">{detail}</span> : null}
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground in-data-[rail=collapsed]:hidden" aria-hidden />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={avatarOnly ? "bottom" : "top"}
        align={avatarOnly ? "end" : "start"}
        sideOffset={avatarOnly ? 8 : 6}
        className={avatarOnly ? "w-64" : "w-(--anchor-width) min-w-60"}
      >
        <div className="flex items-center gap-3 px-2 py-2">
          <PersonAvatar name={name} src={profile?.avatar_url} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{profile?.email ?? user?.email}</p>
          </div>
        </div>
        <div className="px-2 pb-2">
          <WorkspaceLine />
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/settings?tab=profile" />}>
          <ICONS.profile aria-hidden />
          {t("menuProfile")}
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/settings" />}>
          <ICONS.settings aria-hidden />
          {t("menuSettings")}
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/settings?tab=support" />}>
          <ICONS.support aria-hidden />
          {t("menuSupport")}
        </DropdownMenuItem>
        {user?.platform_admin ? (
          <DropdownMenuItem render={<Link href="/admin" />}>
            <ICONS.admin aria-hidden />
            {t("adminPanel")}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut}>
          <ICONS.signOut aria-hidden />
          {t("menuSignOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
