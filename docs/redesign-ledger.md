# UI redesign ledger

An item is ticked only when it has been redesigned and checked in light, on mobile (390 px) and, where dark exists, in dark.
Work happens on `stage-axchat`, one module per commit.

## Status

| Module | State |
| --- | --- |
| M0 Foundations | Done |
| M1 App shell and navigation | Done |
| M2 Dashboard | Done |
| M3 Inbox | Done |
| M4 Contacts | Done |
| M5 Leads | Done |
| M6 Forms | Done |
| M7 Deals | Done |
| M8 Broadcasts | Done |
| M9 Ads | Done |
| M10 Automations | Done |
| M11 Flows | Done |
| M12 AI Agent | Done |
| M13 Notifications | Done |
| M14 Settings | Done |
| M15 Team, staff and access | Done |
| M16 Platform admin | Done |
| M17 Authentication and invites | Done |
| M18 Website embed and public hooks | Done |
| M19 Exports | Done |
| M20 Marketing website | Done |
| M21 Global pages and system states | Done |
| M22 Responsive, dark mode and accessibility pass | Done |
| M23 Final clean-up | Done |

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
10. **`flows/flow-editor-state.tsx` kept untouched** per M11 brief, so its `window.confirm()` on in-editor flow deletion remains (the `/flows` list page uses the styled `ConfirmDialog`).
11. **Owner role badge updated** from amber (warning) to `primary-soft`/`link` and Admin to `status-info-bg`/`status-info` across `role-meta.ts`, `settings-chip.tsx`, and `layout/profile-menu.tsx`.
12. **Temporary `/dev/design-check` deleted** in M23; `src/components/tremor/chart-colors.ts` trimmed to `series1`, `series2`, and `gray` after migrating `admin/charts.tsx`, `ads/ads-charts.tsx`, and `agents/ai-usage.tsx`.

## Notes for later modules

- `dark:` classes never apply in this app (the mode is `data-mode`, not a `.dark` class). Dark styling comes from tokens only.
- Type steps: `text-h2` 22, `text-h3` 18, `text-md` 15, `text-sm` 14, `text-2sm` 13, `text-xs` 12, `text-2xs` 11 (chart axes and counters only).
- Muted text on `bg-secondary` is 4.4:1. Use `text-foreground/75` there.
- Links and active labels use `text-link`, which is readable in dark; `text-primary` is not.
- Charts: use `series1` and `series2`. `violet` and `teal` still work for existing callers. The line chart is `tremor/line-chart.tsx`.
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

- [x] `dashboard/activity-feed.tsx`
- [x] `dashboard/attention-row.tsx`
- [x] `dashboard/campaigns-card.tsx`
- [x] `dashboard/failed-messages-dialog.tsx`
- [x] `dashboard/initials.ts`
- [x] `dashboard/kpi-row.tsx`
- [x] `dashboard/kpi-tile.tsx`
- [x] `dashboard/leads-card.tsx`
- [x] `dashboard/message-volume-card.tsx`
- [x] `dashboard/meta-health-chip.tsx`
- [x] `dashboard/overview-header.tsx`
- [x] `dashboard/pipeline-card.tsx`
- [x] `dashboard/quick-actions-card.tsx`
- [x] `dashboard/reply-queue-card.tsx`
- [x] `dashboard/setup-checklist.tsx`
- [x] `dashboard/team-card.tsx`
- [x] `dashboard/use-format-duration.ts`
- [x] `dashboard/use-meta-health.ts`
- [x] `dashboard/whatsapp-health-chip.tsx`

### M3 Inbox

- [x] `inbox/ai-thread-banner.tsx`
- [x] `inbox/contact-sidebar.tsx`
- [x] `inbox/conversation-list.tsx`
- [x] `inbox/media-lightbox.tsx`
- [x] `inbox/message-actions.tsx`
- [x] `inbox/message-bubble.tsx`
- [x] `inbox/message-composer.tsx` (large: 927 lines)
- [x] `inbox/message-media.tsx`
- [x] `inbox/message-reactions.tsx`
- [x] `inbox/message-thread.tsx` (large: 1,339 lines)
- [x] `inbox/quick-reply-picker.tsx`
- [x] `inbox/reply-quote.tsx`
- [x] `inbox/template-picker.tsx`
- [x] `interactive/interactive-builder.tsx`
- [x] `interactive/interactive-preview.tsx`

### M4 Contacts

- [x] src/app/(dashboard)/contacts/page.tsx (large: 978 lines)
- [x] `contacts/assignee-select.tsx`
- [x] `contacts/contact-detail-view.tsx`
- [x] `contacts/contact-form.tsx`
- [x] `contacts/custom-fields-manager.tsx`
- [x] `contacts/import-modal.tsx`

### M5 Leads

- [x] `leads/add-lead-dialog.tsx`
- [x] `leads/auto-message-status.tsx`
- [x] `leads/export-menu.tsx`
- [x] `leads/lead-drawer.tsx`
- [x] `leads/lead-status.tsx`
- [x] `leads/leads-stats.tsx`
- [x] `leads/leads-view.tsx`
- [x] `leads/tag-menu.tsx`
- [x] `leads/tag-picker.tsx`

### M6 Forms

- [x] `forms/editor/field-editor.tsx`
- [x] `forms/editor/field-meta.ts`
- [x] `forms/editor/form-editor.tsx`
- [x] `forms/editor/logic-editor.tsx`
- [x] `forms/editor/publish-issues.tsx`
- [x] `forms/editor/questions-tab.tsx`
- [x] `forms/editor/response-drawer.tsx`
- [x] `forms/editor/responses-export-menu.tsx`
- [x] `forms/editor/responses-summary.tsx`
- [x] `forms/editor/responses-tab.tsx`
- [x] `forms/editor/settings-tab.tsx`
- [x] `forms/editor/share-dialog.tsx`
- [x] `forms/editor/use-form-draft.ts`
- [x] `forms/embed/embed-parts.tsx`
- [x] `forms/embed/embed-tab.tsx`
- [x] `forms/embed/field-mapping.tsx`
- [x] `forms/embed/new-website-form-dialog.tsx`
- [x] `forms/embed/webhook-parts.tsx`
- [x] `forms/export-responses-dialog.tsx`
- [x] `forms/form-status.tsx`
- [x] `forms/forms-list.tsx`
- [x] `forms/new-form-dialog.tsx`
- [x] `forms/public/form-fields.tsx`
- [x] `forms/public/form-renderer.tsx`
- [x] `forms/public/public-form.tsx`
- [x] `forms/public/turnstile-widget.tsx`

### M7 Deals

- [x] `pipelines/deal-card.tsx`
- [x] `pipelines/deal-form.tsx`
- [x] `pipelines/deal-target-fields.tsx`
- [x] `pipelines/deals-list.tsx`
- [x] `pipelines/export-deals-dialog.tsx`
- [x] `pipelines/pipeline-analytics.tsx`
- [x] `pipelines/pipeline-board.tsx`
- [x] `pipelines/pipeline-settings.tsx`

### M8 Broadcasts

- [x] `broadcasts/step1-choose-template.tsx`
- [x] `broadcasts/step2-select-audience.tsx`
- [x] `broadcasts/step3-personalize.tsx`
- [x] `broadcasts/step4-schedule-send.tsx`

### M9 Ads

- [x] `ads/ads-charts.tsx`
- [x] `ads/ads-kpis.tsx`
- [x] `ads/ads-table.tsx`
- [x] `ads/ads-view.tsx`
- [x] `ads/use-ads-format.ts`

### M10 Automations

- [x] `automations/automation-builder.tsx` (large: 1,752 lines)
- [x] `automations/form-rule-fields.tsx`
- [x] `automations/lead-rule-fields.tsx`

### M11 Flows

- [x] `flows/flow-builder.tsx`
- [x] `flows/flow-canvas.tsx` (large: 786 lines)
- [x] `flows/flow-editor-shell.tsx`
- [ ] `flows/flow-editor-state.tsx`
- [x] `flows/forms/fields.tsx`
- [x] `flows/forms/node-config-form.tsx` (large: 1,065 lines)
- [x] `flows/header.tsx`
- [x] `flows/shared.tsx`
- [x] `flows/validation-panel.tsx`

### M12 AI Agent

- [x] `agents/agent-studio.tsx` (large: 609 lines)
- [x] `agents/agent-test-phone.tsx`
- [x] `agents/ai-usage.tsx`

### M13 Notifications

- [x] `notifications/browser-notifications-listener.tsx`

### M14 Settings

- [x] `settings/ai-knowledge.tsx`
- [x] `settings/ai-model-settings.tsx`
- [x] `settings/api-keys-settings.tsx`
- [x] `settings/auto-assign-settings.tsx`
- [x] `settings/browser-notifications-card.tsx`
- [x] `settings/custom-fields-settings.tsx`
- [x] `settings/deals-settings.tsx`
- [x] `settings/fields-and-tags-panel.tsx`
- [x] `settings/inbox-settings.tsx`
- [x] `settings/lead-form-mapping.tsx`
- [x] `settings/meta-ads-config.tsx`
- [x] `settings/password-form.tsx`
- [x] `settings/profile-form.tsx`
- [x] `settings/quick-replies-manager.tsx`
- [x] `settings/security-panel.tsx`
- [x] `settings/sessions-card.tsx`
- [x] `settings/settings-overview.tsx`
- [x] `settings/settings-panel-head.tsx`
- [x] `settings/settings-rail.tsx`
- [x] `settings/settings-sections.ts`
- [x] `settings/support-contact.tsx`
- [x] `settings/tag-manager.tsx`
- [x] `settings/template-manager.tsx` (large: 1,175 lines)
- [x] `settings/whatsapp-config.tsx` (large: 1,075 lines)
- [x] `settings/workspace-logo-settings.tsx`
- [x] `settings/workspace-theme-settings.tsx`

### M15 Team, staff and access

- [x] `settings/members-tab.tsx`
- [x] `settings/invite-member-dialog.tsx`
- [x] `settings/member-access-dialog.tsx`
- [x] `settings/feature-picker.tsx`
- [x] `settings/staff-requests.tsx`
- [x] `settings/role-meta.ts`
- [x] `settings/settings-chip.tsx`

### M16 Platform admin

- [x] `admin/admin-shell.tsx`
- [x] `admin/approval-table.tsx`
- [x] `admin/branding-review-card.tsx`
- [x] `admin/change-password-form.tsx`
- [x] `admin/charts.tsx`
- [x] `admin/filter-tabs.tsx`
- [x] `admin/search-box.tsx`
- [x] `admin/support-ticket-card.tsx`
- [x] `admin/ui.tsx`
- [x] `admin/use-live-refresh.ts`
- [x] `admin/user-actions.tsx`
- [x] `admin/verification-table.tsx`
- [x] `admin/workspace-logo-manager.tsx`
- [x] `logo-uploader.tsx`

### M17 Authentication and invites

- [x] `auth/auth-brand-panel.tsx`
- [x] `auth/auth-captcha.tsx`
- [x] `auth/require-role.tsx`

### M18 Website embed and public hooks

- [x] Re-check of forms/embed/* and forms/public/* (listed under M6)

### M19 Exports

- [x] Re-check of leads/export-menu, pipelines/export-deals-dialog, forms/export-responses-dialog, forms/editor/responses-export-menu
- [x] `export/export-fields.tsx`

### M20 Marketing website

- [x] `marketing/cards.tsx`
- [x] `marketing/contact-form.tsx`
- [x] `marketing/footer.tsx`
- [x] `marketing/interactive.tsx`
- [x] `marketing/legal-page.tsx`
- [x] `marketing/logo.tsx`
- [x] `marketing/mocks.tsx`
- [x] `marketing/navbar.tsx`
- [x] `marketing/page-blocks.tsx`
- [x] `marketing/page-visuals.tsx`
- [x] `marketing/primitives.tsx`
- [x] `marketing/theme-toggle.tsx`
- [x] `marketing/tools/chat-widget.tsx`
- [x] `marketing/tools/link-generator.tsx`
- [x] `marketing/tools/qr-canvas.tsx`
- [x] `marketing/tools/qr-generator.tsx`
- [x] `marketing/tools/text-formatter.tsx`
- [x] `marketing/tools/ui.tsx`

### M21 Global pages and system states

- [x] loading, error and not-found files for every route group (none exist today)
- [x] offline, maintenance and 403 states
- [x] native confirm() replaced by confirmation dialogs (see D5)

### M22 Responsive, dark mode and accessibility pass

- [x] Whole-app pass, no files of its own

### M23 Final clean-up

- [x] Delete src/app/dev/design-check/
- [x] Remove unused colour keys in tremor/chart-colors.ts once no caller uses the old names

### Reference pass (2026-12-19): white and purple

Follows the user's reference images for the dashboard, deals, broadcasts, inbox, templates, flows and automations.

- Charts: `series3` (deep accent) joins `series1` and `series2`; the trio passes the palette check. `--chart-2` is `#b3a1f7`, still under 3:1 on white, so a chart that uses it needs a legend and figures.
- Dashboard: line chart beside connections and shortcuts, KPIs, bar chart beside the reply queue. One date range drives them all.
- Deals: Board, List and Analytics tabs. Chart numbers come from `lib/pipelines/deal-analytics.ts`. Value charts count the workspace currency only.
- Rupees: lakh and crore grouping everywhere, "₹4.18L" where space is tight (`formatCurrencyShort`).
- Broadcasts: "Partial" is worked out by `displayStatus` (sent, with failures). It is never stored.
- Flows and automations: one accent for every node type. `NODE_COLORS` replaces the per-type hues. Step numbers come from `lib/flows/step-labels.ts`.
- Flow canvas: the node sheet is now a docked panel, and "+" on a connector inserts a node (`spliceNodeIntoEdge`).
- Left out, because the app has no data for them: broadcast cost, campaign start and end times, per-step test and run history.

### No visual output

- [x] `intl-provider.tsx`, `client-intl-provider.tsx`: message providers, nothing to restyle

## D1. Page routes

- [x] M17 `/(auth)/forgot-password`
- [x] M17 `/(auth)/login`
- [x] M17 `/(auth)/reset-password`
- [x] M17 `/(auth)/signup`
- [x] M9 `/(dashboard)/ads`
- [x] M12 `/(dashboard)/agents`
- [x] M10 `/(dashboard)/automations`
- [x] M10 `/(dashboard)/automations/[id]/edit`
- [x] M10 `/(dashboard)/automations/[id]/logs`
- [x] M10 `/(dashboard)/automations/new`
- [x] M8 `/(dashboard)/broadcasts`
- [x] M8 `/(dashboard)/broadcasts/[id]`
- [x] M8 `/(dashboard)/broadcasts/new`
- [x] M4 `/(dashboard)/contacts`
- [x] M2 `/(dashboard)/dashboard`
- [x] M11 `/(dashboard)/flows`
- [x] M11 `/(dashboard)/flows/[id]`
- [x] M11 `/(dashboard)/flows/[id]/runs`
- [x] M6 `/(dashboard)/forms`
- [x] M6 `/(dashboard)/forms/[id]/edit`
- [x] M6 `/(dashboard)/forms/responses/[responseId]`
- [x] M3 `/(dashboard)/inbox`
- [x] M5 `/(dashboard)/leads`
- [x] M13 `/(dashboard)/notifications`
- [x] M7 `/(dashboard)/pipelines`
- [x] M14 `/(dashboard)/settings`
- [x] M20 `/(marketing)`
- [x] M20 `/(marketing)/about`
- [x] M20 `/(marketing)/changelog`
- [x] M20 `/(marketing)/contact`
- [x] M20 `/(marketing)/cookies`
- [x] M20 `/(marketing)/docs`
- [x] M20 `/(marketing)/features/[slug]`
- [x] M20 `/(marketing)/privacy`
- [x] M20 `/(marketing)/refund-policy`
- [x] M20 `/(marketing)/solutions/[slug]`
- [x] M20 `/(marketing)/terms`
- [x] M20 `/(marketing)/tools`
- [x] M20 `/(marketing)/tools/[slug]`
- [x] M16 `/admin`
- [x] M16 `/admin/approvals`
- [x] M16 `/admin/logos`
- [x] M16 `/admin/settings`
- [x] M16 `/admin/staff`
- [x] M16 `/admin/support`
- [x] M16 `/admin/users`
- [x] M16 `/admin/users/[id]`
- [x] M16 `/admin/verification`
- [x] M6 `/f/[publicId]`
- [x] M17 `/join/[token]`
- [x] M20 `/`

## D2. Settings sections (each: loading, empty, error, denied, mobile)

- [x] overview
- [x] profile
- [x] security
- [x] logo
- [x] whatsapp
- [x] meta
- [x] ai-model
- [x] templates
- [x] quick-replies
- [x] inbox
- [x] fields
- [x] deals
- [x] members
- [x] assignment
- [x] api
- [x] support

## D3. Flow node types

- [x] `start`
- [x] `send_message`
- [x] `send_buttons`
- [x] `send_list`
- [x] `send_media`
- [x] `collect_input`
- [x] `condition`
- [x] `set_tag`
- [x] `handoff`
- [x] `end`

## D4. Form field types

- [x] `short_text`
- [x] `paragraph`
- [x] `email`
- [x] `phone`
- [x] `number`
- [x] `date`
- [x] `time`
- [x] `dropdown`
- [x] `multiple_choice`
- [x] `checkboxes`
- [x] `linear_scale`
- [x] `rating`
- [x] `file_upload`
- [x] `consent`
- [x] `heading`
- [x] `description`
- [x] `hidden`

## D5. Dialogs, drawers, popovers and menus

- [x] M1 `layout/command-palette.tsx`: Command dialog
- [x] M1 `layout/mobile-tabs.tsx`: Drawer
- [x] M1 `layout/new-menu.tsx`: Dropdown menu
- [x] M1 `layout/notifications-popover.tsx`: Popover
- [x] M1 `layout/number-switcher.tsx`: Dropdown menu
- [x] M1 `layout/profile-menu.tsx`: Dropdown menu
- [x] M2 `dashboard/failed-messages-dialog.tsx`: Dialog
- [x] M3 `inbox/conversation-list.tsx`: Popover
- [x] M3 `inbox/media-lightbox.tsx`: Dialog
- [x] M3 `inbox/message-actions.tsx`: Popover
- [x] M3 `inbox/message-composer.tsx`: Dialog, Dropdown menu
- [x] M3 `inbox/message-thread.tsx`: Dropdown menu ×2
- [x] M3 `inbox/quick-reply-picker.tsx`: Dialog
- [x] M3 `inbox/template-picker.tsx`: Dialog, native confirm()
- [x] M3 `src/app/(dashboard)/inbox/page.tsx`: Sheet
- [x] M4 `contacts/contact-detail-view.tsx`: Sheet
- [x] M4 `contacts/contact-form.tsx`: Dialog
- [x] M4 `contacts/custom-fields-manager.tsx`: Dialog, native confirm()
- [x] M4 `contacts/import-modal.tsx`: Dialog
- [x] M4 `src/app/(dashboard)/contacts/page.tsx`: Dialog ×2, Popover, Dropdown menu
- [x] M5 `leads/add-lead-dialog.tsx`: Dialog
- [x] M5 `leads/export-menu.tsx`: Dropdown menu
- [x] M5 `leads/lead-drawer.tsx`: Sheet
- [x] M5 `leads/leads-view.tsx`: native confirm()
- [x] M5 `leads/tag-menu.tsx`: Popover
- [x] M6 `forms/editor/publish-issues.tsx`: Dialog
- [x] M6 `forms/editor/questions-tab.tsx`: Dialog ×2, Dropdown menu
- [x] M6 `forms/editor/response-drawer.tsx`: Sheet
- [x] M6 `forms/editor/responses-export-menu.tsx`: Dropdown menu
- [x] M6 `forms/editor/responses-tab.tsx`: native confirm() ×2
- [x] M6 `forms/editor/share-dialog.tsx`: Dialog
- [x] M6 `forms/embed/embed-tab.tsx`: Dialog
- [x] M6 `forms/embed/new-website-form-dialog.tsx`: Dialog
- [x] M6 `forms/embed/webhook-parts.tsx`: Dialog
- [x] M6 `forms/export-responses-dialog.tsx`: Dialog
- [x] M6 `forms/forms-list.tsx`: Dialog, Dropdown menu
- [x] M6 `forms/new-form-dialog.tsx`: Dialog
- [x] M7 `pipelines/deal-form.tsx`: Sheet
- [x] M7 `pipelines/deal-target-fields.tsx`: Dialog
- [x] M7 `pipelines/export-deals-dialog.tsx`: Dialog
- [x] M7 `pipelines/pipeline-settings.tsx`: Dialog
- [x] M7 `src/app/(dashboard)/pipelines/page.tsx`: Dialog
- [x] M8 `broadcasts/step4-schedule-send.tsx`: Dialog
- [x] M8 `src/app/(dashboard)/broadcasts/[id]/page.tsx`: Dropdown menu
- [x] M10 `automations/automation-builder.tsx`: Dropdown menu
- [x] M10 `src/app/(dashboard)/automations/page.tsx`: Dialog, Dropdown menu
- [x] M11 `flows/flow-builder.tsx`: Dropdown menu
- [x] M11 `flows/flow-canvas.tsx`: docked panel (was a Sheet), Dropdown menu
- [ ] M11 `flows/flow-editor-state.tsx`: native confirm()
- [x] M11 `src/app/(dashboard)/flows/page.tsx`: Dialog, native confirm()
- [x] M14 `settings/ai-model-settings.tsx`: native confirm()
- [x] M14 `settings/api-keys-settings.tsx`: Dialog
- [x] M14 `settings/meta-ads-config.tsx`: Dialog
- [x] M14 `settings/quick-replies-manager.tsx`: Dialog, native confirm()
- [x] M14 `settings/sessions-card.tsx`: Dialog
- [x] M14 `settings/tag-manager.tsx`: Dialog
- [x] M14 `settings/template-manager.tsx`: Dialog ×2
- [x] M14 `settings/whatsapp-config.tsx`: native confirm()
- [x] M15 `settings/invite-member-dialog.tsx`: Dialog
- [x] M15 `settings/member-access-dialog.tsx`: Dialog
- [x] M15 `settings/members-tab.tsx`: Dialog
- [x] M15 `settings/staff-requests.tsx`: Dialog
- [x] M16 `admin/branding-review-card.tsx`: Dialog
- [x] M16 `admin/user-actions.tsx`: Dialog
- [x] M17 `src/app/join/[token]/page.tsx`: Dialog

## D6. No change allowed (checked after every module with `git diff`)

- Public REST API v1 and its webhooks
- WhatsApp webhook and send routes
- Meta lead webhook
- Cron routes
- Auth routes
- Form submit and embed routes

## D7. Second pass: match the reference screenshots

Rebuilt to follow the eight reference images in white and purple:

- Shell: flat sidebar with header search and bell in the page heading (no top bar), editor routes (flow, automation) fill the window.
- Dashboard, Deals, Broadcasts (list and detail), Message Templates (new `/templates` page), Inbox (Inboxes column, new-chat dialog, solid tag chips).
- Flow editor and automation builder share `components/editor/*`: top bar, zoom bar, step card, docked settings panel. "Test flow" runs `lib/flows/simulate.ts` in the browser and sends nothing.
- `/api/dashboard/home` reads the lead and knowledge counts on the server: the browser's data client may not query those tables.
- `/templates` added to `PROTECTED_PATHS` in `src/proxy.ts`.
