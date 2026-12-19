# UI redesign ledger

An item is ticked only when it has been redesigned and checked in light, on mobile (390 px) and, where dark exists, in dark.
Work happens on `stage-axchat`, one module per commit.

## Status

| Module | State |
| --- | --- |
| M0 Foundations | Done |
| M1 App shell and navigation | Done |
| M2 Dashboard | Not started |
| M3 Inbox | Not started |
| M4 Contacts | Not started |
| M5 Leads | Not started |
| M6 Forms | Not started |
| M7 Deals | Not started |
| M8 Broadcasts | Not started |
| M9 Ads | Not started |
| M10 Automations | Not started |
| M11 Flows | Not started |
| M12 AI Agent | Not started |
| M13 Notifications | Not started |
| M14 Settings | Not started |
| M15 Team, staff and access | Not started |
| M16 Platform admin | Not started |
| M17 Authentication and invites | Not started |
| M18 Website embed and public hooks | Not started |
| M19 Exports | Not started |
| M20 Marketing website | Not started |
| M21 Global pages and system states | Not started |
| M22 Responsive, dark mode and accessibility pass | Not started |
| M23 Final clean-up | Not started |

## Deviations from the brief

1. **The user panel stays light only** (agreed 2026-12-19). Dark is checked on the admin panel and the marketing site. Reason: the default mode in `src/lib/themes.ts` is dark and the workspace colour tints in `src/lib/brand-color.ts` are built for a light ground; both files are locked.
2. **One locked file changed, as agreed:** `DEFAULT_BRAND_COLOR` in `src/lib/brand-color.ts`, `#4f46e5` to `#5b4cf5`. The preset list there still holds `#4f46e5` (its "(default)" comment is now out of date), so `workspace-theme-settings.tsx` shows the new default as the first swatch.
3. **Two status tints are slightly lighter than the brief** to reach 4.5:1 with the given text colours: success `#eaf6ee` (brief `#e8f5ec`, 4.47:1) and warning `#fef5dd` (brief `#fdf3d7`, 4.45:1).
4. **Input borders are `#8b93a1`, not `#e5e7eb`,** because WCAG AA asks for 3:1 on control boundaries. Cards and dividers use `#e5e7eb`.
5. **The temporary gallery is `/dev/design-check`,** not `/design-check`: dev-only, 404 in production builds, deleted in M23.
6. **One literal hex remains in an M0 file:** `themeColor` in `src/app/layout.tsx`. It is a browser meta tag, which cannot read CSS variables.
7. **No light/dark switch in the user panel's top bar** (the brief lists one): the panel is light only, so it would do nothing. The switch stays in the admin panel.
8. **The number switcher stays hidden.** An account has one WhatsApp number today, so there is nothing to switch. It can now show a status dot per number; the data has to come with multi-number support.
9. **"Change" on the workspace card opens Logo & theme.** There is no workspace switching in the product. Only owners and admins see it, because nobody else can change that page.

## Notes for later modules

- `dark:` classes never apply in this app (the mode is `data-mode`, not a `.dark` class). Dark styling comes from tokens only.
- Type steps: `text-h2` 22, `text-h3` 18, `text-md` 15, `text-sm` 14, `text-2sm` 13, `text-xs` 12, `text-2xs` 11 (chart axes and counters only).
- Muted text on `bg-secondary` is 4.4:1. Use `text-foreground/75` there.
- Links and active labels use `text-link`, which is readable in dark; `text-primary` is not.
- Charts: use `series1` and `series2`. `violet` and `teal` still work for existing callers. M2 needs a line chart, which does not exist yet.
- `IconTile` ignores `tone` and is always neutral.
- Outside the component folders, the old `#4f46e5` remains in `opengraph-image.tsx` and the marketing gradient (M20), and in `src/lib/email/templates.ts` and `src/lib/inbox/display.ts` (locked).
- Icons: take them from `ICONS` in `layout/nav-config.ts`. Add a concept there before drawing a new icon.
- M2 to M14: `src/app/(dashboard)/dashboard-shell.tsx` was not touched in M1 (it is outside the list of files the brief allows). It still has a spinner instead of a skeleton, 24 px page padding between 640 and 1024 px, and `bg-card-2` as the page ground.
- M13: the popover still loads the latest 8 (the brief says 5). The Notifications page shows times in English in every language; the popover now follows the language.
- M15: the Owner badge is amber, which reads as a warning. `role-meta.ts` and `layout/profile-menu.tsx` use the same colours and should change together.

## Files per module

### M0 Foundations

- [x] src/app/globals.css
- [x] src/app/layout.tsx
- [x] `ui/accordion.tsx`
- [x] `ui/alert.tsx`
- [x] `ui/avatar.tsx`
- [x] `ui/badge.tsx`
- [x] `ui/button.tsx`
- [x] `ui/card.tsx`
- [x] `ui/checkbox.tsx`
- [x] `ui/chip.tsx`
- [x] `ui/command.tsx`
- [x] `ui/dialog.tsx`
- [x] `ui/drawer.tsx`
- [x] `ui/dropdown-menu.tsx`
- [x] `ui/empty-state.tsx`
- [x] `ui/error-state.tsx`
- [x] `ui/gated-button.tsx`
- [x] `ui/icon-button.tsx`
- [x] `ui/icon-tile.tsx`
- [x] `ui/input.tsx`
- [x] `ui/label.tsx`
- [x] `ui/person-avatar.tsx`
- [x] `ui/popover.tsx`
- [x] `ui/scroll-area.tsx`
- [x] `ui/section-card-header.tsx`
- [x] `ui/section-heading.tsx`
- [x] `ui/segmented-control.tsx`
- [x] `ui/select.tsx`
- [x] `ui/separator.tsx`
- [x] `ui/sheet.tsx`
- [x] `ui/skeleton.tsx`
- [x] `ui/sparkline.tsx`
- [x] `ui/stat-strip.tsx`
- [x] `ui/stat-tile.tsx`
- [x] `ui/switch.tsx`
- [x] `ui/table.tsx`
- [x] `ui/tabs.tsx`
- [x] `ui/textarea.tsx`
- [x] `ui/tooltip.tsx`
- [x] `tremor/bar-chart.tsx`
- [x] `tremor/chart-colors.ts`
- [x] `tremor/get-y-axis-domain.ts`
- [x] `tremor/use-on-window-resize.ts`
- [x] `themed-toaster.tsx`

### M1 App shell and navigation

- [x] `layout/account-access-alert.tsx`
- [x] `layout/brand-theme.tsx`
- [x] `layout/command-palette.tsx`
- [x] `layout/feature-gate.tsx`
- [x] `layout/mobile-tabs.tsx`
- [x] `layout/mode-toggle.tsx`
- [x] `layout/nav-config.ts`
- [x] `layout/new-menu.tsx`
- [x] `layout/notifications-popover.tsx`
- [x] `layout/number-switcher.tsx`
- [x] `layout/page-header.tsx`
- [x] `layout/profile-menu.tsx`
- [x] `layout/rail.tsx`
- [x] `layout/surface-sync.tsx`
- [x] `layout/topbar.tsx`
- [x] `layout/url-intent.tsx`
- [x] `presence/presence-dot.tsx`
- [x] `presence/presence-heartbeat.tsx`
- [x] `brand-logo.tsx`
- [x] `workspace-logo.tsx`
- [x] `made-by-axxeler.tsx`

### M2 Dashboard

- [ ] `dashboard/activity-feed.tsx`
- [ ] `dashboard/attention-row.tsx`
- [ ] `dashboard/campaigns-card.tsx`
- [ ] `dashboard/failed-messages-dialog.tsx`
- [ ] `dashboard/initials.ts`
- [ ] `dashboard/kpi-row.tsx`
- [ ] `dashboard/kpi-tile.tsx`
- [ ] `dashboard/leads-card.tsx`
- [ ] `dashboard/message-volume-card.tsx`
- [ ] `dashboard/meta-health-chip.tsx`
- [ ] `dashboard/overview-header.tsx`
- [ ] `dashboard/pipeline-card.tsx`
- [ ] `dashboard/quick-actions-card.tsx`
- [ ] `dashboard/reply-queue-card.tsx`
- [ ] `dashboard/setup-checklist.tsx`
- [ ] `dashboard/team-card.tsx`
- [ ] `dashboard/use-format-duration.ts`
- [ ] `dashboard/use-meta-health.ts`
- [ ] `dashboard/whatsapp-health-chip.tsx`

### M3 Inbox

- [ ] `inbox/ai-thread-banner.tsx`
- [ ] `inbox/contact-sidebar.tsx`
- [ ] `inbox/conversation-list.tsx`
- [ ] `inbox/media-lightbox.tsx`
- [ ] `inbox/message-actions.tsx`
- [ ] `inbox/message-bubble.tsx`
- [ ] `inbox/message-composer.tsx` (large: 927 lines)
- [ ] `inbox/message-media.tsx`
- [ ] `inbox/message-reactions.tsx`
- [ ] `inbox/message-thread.tsx` (large: 1,339 lines)
- [ ] `inbox/quick-reply-picker.tsx`
- [ ] `inbox/reply-quote.tsx`
- [ ] `inbox/template-picker.tsx`
- [ ] `interactive/interactive-builder.tsx`
- [ ] `interactive/interactive-preview.tsx`

### M4 Contacts

- [ ] src/app/(dashboard)/contacts/page.tsx (large: 978 lines)
- [ ] `contacts/assignee-select.tsx`
- [ ] `contacts/contact-detail-view.tsx`
- [ ] `contacts/contact-form.tsx`
- [ ] `contacts/custom-fields-manager.tsx`
- [ ] `contacts/import-modal.tsx`

### M5 Leads

- [ ] `leads/add-lead-dialog.tsx`
- [ ] `leads/auto-message-status.tsx`
- [ ] `leads/export-menu.tsx`
- [ ] `leads/lead-drawer.tsx`
- [ ] `leads/lead-status.tsx`
- [ ] `leads/leads-stats.tsx`
- [ ] `leads/leads-view.tsx`
- [ ] `leads/tag-menu.tsx`
- [ ] `leads/tag-picker.tsx`

### M6 Forms

- [ ] `forms/editor/field-editor.tsx`
- [ ] `forms/editor/field-meta.ts`
- [ ] `forms/editor/form-editor.tsx`
- [ ] `forms/editor/logic-editor.tsx`
- [ ] `forms/editor/publish-issues.tsx`
- [ ] `forms/editor/questions-tab.tsx`
- [ ] `forms/editor/response-drawer.tsx`
- [ ] `forms/editor/responses-export-menu.tsx`
- [ ] `forms/editor/responses-summary.tsx`
- [ ] `forms/editor/responses-tab.tsx`
- [ ] `forms/editor/settings-tab.tsx`
- [ ] `forms/editor/share-dialog.tsx`
- [ ] `forms/editor/use-form-draft.ts`
- [ ] `forms/embed/embed-parts.tsx`
- [ ] `forms/embed/embed-tab.tsx`
- [ ] `forms/embed/field-mapping.tsx`
- [ ] `forms/embed/new-website-form-dialog.tsx`
- [ ] `forms/embed/webhook-parts.tsx`
- [ ] `forms/export-responses-dialog.tsx`
- [ ] `forms/form-status.tsx`
- [ ] `forms/forms-list.tsx`
- [ ] `forms/new-form-dialog.tsx`
- [ ] `forms/public/form-fields.tsx`
- [ ] `forms/public/form-renderer.tsx`
- [ ] `forms/public/public-form.tsx`
- [ ] `forms/public/turnstile-widget.tsx`

### M7 Deals

- [ ] `pipelines/deal-card.tsx`
- [ ] `pipelines/deal-form.tsx`
- [ ] `pipelines/deal-target-fields.tsx`
- [ ] `pipelines/deals-list.tsx`
- [ ] `pipelines/export-deals-dialog.tsx`
- [ ] `pipelines/pipeline-analytics.tsx`
- [ ] `pipelines/pipeline-board.tsx`
- [ ] `pipelines/pipeline-settings.tsx`

### M8 Broadcasts

- [ ] `broadcasts/step1-choose-template.tsx`
- [ ] `broadcasts/step2-select-audience.tsx`
- [ ] `broadcasts/step3-personalize.tsx`
- [ ] `broadcasts/step4-schedule-send.tsx`

### M9 Ads

- [ ] `ads/ads-charts.tsx`
- [ ] `ads/ads-kpis.tsx`
- [ ] `ads/ads-table.tsx`
- [ ] `ads/ads-view.tsx`
- [ ] `ads/use-ads-format.ts`

### M10 Automations

- [ ] `automations/automation-builder.tsx` (large: 1,752 lines)
- [ ] `automations/form-rule-fields.tsx`
- [ ] `automations/lead-rule-fields.tsx`

### M11 Flows

- [ ] `flows/flow-builder.tsx`
- [ ] `flows/flow-canvas.tsx` (large: 786 lines)
- [ ] `flows/flow-editor-shell.tsx`
- [ ] `flows/flow-editor-state.tsx`
- [ ] `flows/forms/fields.tsx`
- [ ] `flows/forms/node-config-form.tsx` (large: 1,065 lines)
- [ ] `flows/header.tsx`
- [ ] `flows/shared.tsx`
- [ ] `flows/validation-panel.tsx`

### M12 AI Agent

- [ ] `agents/agent-studio.tsx` (large: 609 lines)
- [ ] `agents/agent-test-phone.tsx`
- [ ] `agents/ai-usage.tsx`

### M13 Notifications

- [ ] `notifications/browser-notifications-listener.tsx`

### M14 Settings

- [ ] `settings/ai-knowledge.tsx`
- [ ] `settings/ai-model-settings.tsx`
- [ ] `settings/api-keys-settings.tsx`
- [ ] `settings/auto-assign-settings.tsx`
- [ ] `settings/browser-notifications-card.tsx`
- [ ] `settings/custom-fields-settings.tsx`
- [ ] `settings/deals-settings.tsx`
- [ ] `settings/fields-and-tags-panel.tsx`
- [ ] `settings/inbox-settings.tsx`
- [ ] `settings/lead-form-mapping.tsx`
- [ ] `settings/meta-ads-config.tsx`
- [ ] `settings/password-form.tsx`
- [ ] `settings/profile-form.tsx`
- [ ] `settings/quick-replies-manager.tsx`
- [ ] `settings/security-panel.tsx`
- [ ] `settings/sessions-card.tsx`
- [ ] `settings/settings-overview.tsx`
- [ ] `settings/settings-panel-head.tsx`
- [ ] `settings/settings-rail.tsx`
- [ ] `settings/settings-sections.ts`
- [ ] `settings/support-contact.tsx`
- [ ] `settings/tag-manager.tsx`
- [ ] `settings/template-manager.tsx` (large: 1,175 lines)
- [ ] `settings/whatsapp-config.tsx` (large: 1,075 lines)
- [ ] `settings/workspace-logo-settings.tsx`
- [ ] `settings/workspace-theme-settings.tsx`

### M15 Team, staff and access

- [ ] `settings/members-tab.tsx`
- [ ] `settings/invite-member-dialog.tsx`
- [ ] `settings/member-access-dialog.tsx`
- [ ] `settings/feature-picker.tsx`
- [ ] `settings/staff-requests.tsx`
- [ ] `settings/role-meta.ts`
- [ ] `settings/settings-chip.tsx`

### M16 Platform admin

- [ ] `admin/admin-shell.tsx`
- [ ] `admin/approval-table.tsx`
- [ ] `admin/branding-review-card.tsx`
- [ ] `admin/change-password-form.tsx`
- [ ] `admin/charts.tsx`
- [ ] `admin/filter-tabs.tsx`
- [ ] `admin/search-box.tsx`
- [ ] `admin/support-ticket-card.tsx`
- [ ] `admin/ui.tsx`
- [ ] `admin/use-live-refresh.ts`
- [ ] `admin/user-actions.tsx`
- [ ] `admin/verification-table.tsx`
- [ ] `admin/workspace-logo-manager.tsx`
- [ ] `logo-uploader.tsx`

### M17 Authentication and invites

- [ ] `auth/auth-brand-panel.tsx`
- [ ] `auth/auth-captcha.tsx`
- [ ] `auth/require-role.tsx`

### M18 Website embed and public hooks

- [ ] Re-check of forms/embed/* and forms/public/* (listed under M6)

### M19 Exports

- [ ] Re-check of leads/export-menu, pipelines/export-deals-dialog, forms/export-responses-dialog, forms/editor/responses-export-menu
- [ ] `export/export-fields.tsx`

### M20 Marketing website

- [ ] `marketing/cards.tsx`
- [ ] `marketing/contact-form.tsx`
- [ ] `marketing/footer.tsx`
- [ ] `marketing/interactive.tsx`
- [ ] `marketing/legal-page.tsx`
- [ ] `marketing/logo.tsx`
- [ ] `marketing/mocks.tsx`
- [ ] `marketing/navbar.tsx`
- [ ] `marketing/page-blocks.tsx`
- [ ] `marketing/page-visuals.tsx`
- [ ] `marketing/primitives.tsx`
- [ ] `marketing/theme-toggle.tsx`
- [ ] `marketing/tools/chat-widget.tsx`
- [ ] `marketing/tools/link-generator.tsx`
- [ ] `marketing/tools/qr-canvas.tsx`
- [ ] `marketing/tools/qr-generator.tsx`
- [ ] `marketing/tools/text-formatter.tsx`
- [ ] `marketing/tools/ui.tsx`

### M21 Global pages and system states

- [ ] loading, error and not-found files for every route group (none exist today)
- [ ] offline, maintenance and 403 states
- [ ] native confirm() replaced by confirmation dialogs (see D5)

### M22 Responsive, dark mode and accessibility pass

- [ ] Whole-app pass, no files of its own

### M23 Final clean-up

- [ ] Delete src/app/dev/design-check/
- [ ] Remove unused colour keys in tremor/chart-colors.ts once no caller uses the old names

### No visual output

- [x] `intl-provider.tsx`, `client-intl-provider.tsx`: message providers, nothing to restyle

## D1. Page routes

- [ ] M17 `/(auth)/forgot-password`
- [ ] M17 `/(auth)/login`
- [ ] M17 `/(auth)/reset-password`
- [ ] M17 `/(auth)/signup`
- [ ] M9 `/(dashboard)/ads`
- [ ] M12 `/(dashboard)/agents`
- [ ] M10 `/(dashboard)/automations`
- [ ] M10 `/(dashboard)/automations/[id]/edit`
- [ ] M10 `/(dashboard)/automations/[id]/logs`
- [ ] M10 `/(dashboard)/automations/new`
- [ ] M8 `/(dashboard)/broadcasts`
- [ ] M8 `/(dashboard)/broadcasts/[id]`
- [ ] M8 `/(dashboard)/broadcasts/new`
- [ ] M4 `/(dashboard)/contacts`
- [ ] M2 `/(dashboard)/dashboard`
- [ ] M11 `/(dashboard)/flows`
- [ ] M11 `/(dashboard)/flows/[id]`
- [ ] M11 `/(dashboard)/flows/[id]/runs`
- [ ] M6 `/(dashboard)/forms`
- [ ] M6 `/(dashboard)/forms/[id]/edit`
- [ ] M6 `/(dashboard)/forms/responses/[responseId]`
- [ ] M3 `/(dashboard)/inbox`
- [ ] M5 `/(dashboard)/leads`
- [ ] M13 `/(dashboard)/notifications`
- [ ] M7 `/(dashboard)/pipelines`
- [ ] M14 `/(dashboard)/settings`
- [ ] M20 `/(marketing)`
- [ ] M20 `/(marketing)/about`
- [ ] M20 `/(marketing)/changelog`
- [ ] M20 `/(marketing)/contact`
- [ ] M20 `/(marketing)/cookies`
- [ ] M20 `/(marketing)/docs`
- [ ] M20 `/(marketing)/features/[slug]`
- [ ] M20 `/(marketing)/privacy`
- [ ] M20 `/(marketing)/refund-policy`
- [ ] M20 `/(marketing)/solutions/[slug]`
- [ ] M20 `/(marketing)/terms`
- [ ] M20 `/(marketing)/tools`
- [ ] M20 `/(marketing)/tools/[slug]`
- [ ] M16 `/admin`
- [ ] M16 `/admin/approvals`
- [ ] M16 `/admin/logos`
- [ ] M16 `/admin/settings`
- [ ] M16 `/admin/staff`
- [ ] M16 `/admin/support`
- [ ] M16 `/admin/users`
- [ ] M16 `/admin/users/[id]`
- [ ] M16 `/admin/verification`
- [ ] M6 `/f/[publicId]`
- [ ] M17 `/join/[token]`
- [ ] M20 `/`

## D2. Settings sections (each: loading, empty, error, denied, mobile)

- [ ] overview
- [ ] profile
- [ ] security
- [ ] logo
- [ ] whatsapp
- [ ] meta
- [ ] ai-model
- [ ] templates
- [ ] quick-replies
- [ ] inbox
- [ ] fields
- [ ] deals
- [ ] members
- [ ] assignment
- [ ] api
- [ ] support

## D3. Flow node types

- [ ] `start`
- [ ] `send_message`
- [ ] `send_buttons`
- [ ] `send_list`
- [ ] `send_media`
- [ ] `collect_input`
- [ ] `condition`
- [ ] `set_tag`
- [ ] `handoff`
- [ ] `end`

## D4. Form field types

- [ ] `short_text`
- [ ] `paragraph`
- [ ] `email`
- [ ] `phone`
- [ ] `number`
- [ ] `date`
- [ ] `time`
- [ ] `dropdown`
- [ ] `multiple_choice`
- [ ] `checkboxes`
- [ ] `linear_scale`
- [ ] `rating`
- [ ] `file_upload`
- [ ] `consent`
- [ ] `heading`
- [ ] `description`
- [ ] `hidden`

## D5. Dialogs, drawers, popovers and menus

- [x] M1 `layout/command-palette.tsx`: Command dialog
- [x] M1 `layout/mobile-tabs.tsx`: Drawer
- [x] M1 `layout/new-menu.tsx`: Dropdown menu
- [x] M1 `layout/notifications-popover.tsx`: Popover
- [x] M1 `layout/number-switcher.tsx`: Dropdown menu
- [x] M1 `layout/profile-menu.tsx`: Dropdown menu
- [ ] M2 `dashboard/failed-messages-dialog.tsx`: Dialog
- [ ] M3 `inbox/conversation-list.tsx`: Popover
- [ ] M3 `inbox/media-lightbox.tsx`: Dialog
- [ ] M3 `inbox/message-actions.tsx`: Popover
- [ ] M3 `inbox/message-composer.tsx`: Dialog, Dropdown menu
- [ ] M3 `inbox/message-thread.tsx`: Dropdown menu ×2
- [ ] M3 `inbox/quick-reply-picker.tsx`: Dialog
- [ ] M3 `inbox/template-picker.tsx`: Dialog, native confirm()
- [ ] M3 `src/app/(dashboard)/inbox/page.tsx`: Sheet
- [ ] M4 `contacts/contact-detail-view.tsx`: Sheet
- [ ] M4 `contacts/contact-form.tsx`: Dialog
- [ ] M4 `contacts/custom-fields-manager.tsx`: Dialog, native confirm()
- [ ] M4 `contacts/import-modal.tsx`: Dialog
- [ ] M4 `src/app/(dashboard)/contacts/page.tsx`: Dialog ×2, Popover, Dropdown menu
- [ ] M5 `leads/add-lead-dialog.tsx`: Dialog
- [ ] M5 `leads/export-menu.tsx`: Dropdown menu
- [ ] M5 `leads/lead-drawer.tsx`: Sheet
- [ ] M5 `leads/leads-view.tsx`: native confirm()
- [ ] M5 `leads/tag-menu.tsx`: Popover
- [ ] M6 `forms/editor/publish-issues.tsx`: Dialog
- [ ] M6 `forms/editor/questions-tab.tsx`: Dialog ×2, Dropdown menu
- [ ] M6 `forms/editor/response-drawer.tsx`: Sheet
- [ ] M6 `forms/editor/responses-export-menu.tsx`: Dropdown menu
- [ ] M6 `forms/editor/responses-tab.tsx`: native confirm() ×2
- [ ] M6 `forms/editor/share-dialog.tsx`: Dialog
- [ ] M6 `forms/embed/embed-tab.tsx`: Dialog
- [ ] M6 `forms/embed/new-website-form-dialog.tsx`: Dialog
- [ ] M6 `forms/embed/webhook-parts.tsx`: Dialog
- [ ] M6 `forms/export-responses-dialog.tsx`: Dialog
- [ ] M6 `forms/forms-list.tsx`: Dialog, Dropdown menu
- [ ] M6 `forms/new-form-dialog.tsx`: Dialog
- [ ] M7 `pipelines/deal-form.tsx`: Sheet
- [ ] M7 `pipelines/deal-target-fields.tsx`: Dialog
- [ ] M7 `pipelines/export-deals-dialog.tsx`: Dialog
- [ ] M7 `pipelines/pipeline-settings.tsx`: Dialog
- [ ] M7 `src/app/(dashboard)/pipelines/page.tsx`: Dialog
- [ ] M8 `broadcasts/step4-schedule-send.tsx`: Dialog
- [ ] M8 `src/app/(dashboard)/broadcasts/[id]/page.tsx`: Dropdown menu
- [ ] M10 `automations/automation-builder.tsx`: Dropdown menu
- [ ] M10 `src/app/(dashboard)/automations/page.tsx`: Dialog, Dropdown menu
- [ ] M11 `flows/flow-builder.tsx`: Dropdown menu
- [ ] M11 `flows/flow-canvas.tsx`: Sheet ×2, Dropdown menu
- [ ] M11 `flows/flow-editor-state.tsx`: native confirm()
- [ ] M11 `src/app/(dashboard)/flows/page.tsx`: Dialog, native confirm()
- [ ] M14 `settings/ai-model-settings.tsx`: native confirm()
- [ ] M14 `settings/api-keys-settings.tsx`: Dialog
- [ ] M14 `settings/meta-ads-config.tsx`: Dialog
- [ ] M14 `settings/quick-replies-manager.tsx`: Dialog, native confirm()
- [ ] M14 `settings/sessions-card.tsx`: Dialog
- [ ] M14 `settings/tag-manager.tsx`: Dialog
- [ ] M14 `settings/template-manager.tsx`: Dialog ×2
- [ ] M14 `settings/whatsapp-config.tsx`: native confirm()
- [ ] M15 `settings/invite-member-dialog.tsx`: Dialog
- [ ] M15 `settings/member-access-dialog.tsx`: Dialog
- [ ] M15 `settings/members-tab.tsx`: Dialog
- [ ] M15 `settings/staff-requests.tsx`: Dialog
- [ ] M16 `admin/branding-review-card.tsx`: Dialog
- [ ] M16 `admin/user-actions.tsx`: Dialog
- [ ] M17 `src/app/join/[token]/page.tsx`: Dialog

## D6. No change allowed (checked after every module with `git diff`)

- Public REST API v1 and its webhooks
- WhatsApp webhook and send routes
- Meta lead webhook
- Cron routes
- Auth routes
- Form submit and embed routes
