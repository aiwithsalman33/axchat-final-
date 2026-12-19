"use client";

/**
 * TEMPORARY (UI redesign, delete in M23). Every primitive in every state.
 *
 * ?surface=app | admin-light | admin-dark   which token set to render with
 * ?brand=0d9488                             a workspace colour (app only)
 *
 * The sections here cover what /dev/ui-kit doesn't; its gallery is
 * included below them. Copy is dev-only English on purpose.
 */
import { useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  Archive,
  Copy,
  Info,
  Inbox,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Send,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  Users,
} from "lucide-react";

import { BarChart } from "@/components/tremor/bar-chart";
import { NumberSwitcher, type NumberFilter } from "@/components/layout/number-switcher";
import { PageHeader } from "@/components/layout/page-header";
import { PresenceDot } from "@/components/presence/presence-dot";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarBadge, AvatarFallback, AvatarGroup, AvatarGroupCount } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GatedButton } from "@/components/ui/gated-button";
import { IconButton } from "@/components/ui/icon-button";
import { IconTile } from "@/components/ui/icon-tile";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SectionCardHeader } from "@/components/ui/section-card-header";
import { SectionHeading } from "@/components/ui/section-heading";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { StatStrip } from "@/components/ui/stat-strip";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { brandThemeCss, normalizeBrandColor } from "@/lib/brand-color";
import { UiKitGallery } from "../ui-kit/ui-kit-gallery";

const noop = () => () => {};

function ShellPieces() {
  const [number, setNumber] = useState<NumberFilter>("n1");
  return (
    <div className="space-y-4">
      <PageHeader
        title="Diwali offer"
        description="Sent to 1,240 contacts."
        actions={<Button variant="outline">Export</Button>}
      />
      <div className="flex flex-wrap items-center gap-4">
        <NumberSwitcher
          numbers={[
            { id: "n1", label: "+91 86104 18890", status: "connected" },
            { id: "n2", label: "+91 81480 35472", status: "disconnected" },
            { id: "n3", label: "+91 90030 55555" },
          ]}
          selected={number}
          onSelect={setNumber}
        />
        {(["online", "away", "offline"] as const).map((s) => (
          <span key={s} className="flex items-center gap-2 text-2sm">
            <PresenceDot status={s} /> {s}
          </span>
        ))}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-md font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[160px_1fr] sm:items-center">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

const PEOPLE = [
  { name: "Priya Sharma", phone: "+91 98450 12345", status: "Delivered", tone: "success", amount: "₹1,20,000" },
  { name: "Rahul Singh", phone: "+91 90030 55555", status: "Window closing", tone: "warning", amount: "₹48,500" },
  { name: "Ana Pérez", phone: "+34 600 123 456", status: "Failed", tone: "danger", amount: "₹9,900" },
  { name: "Min-jun Kim", phone: "+82 10 1234 5678", status: "Scheduled", tone: "info", amount: "₹72,000" },
] as const;

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, i) => ({
  label,
  Incoming: [42, 58, 51, 73, 66, 24, 18][i],
  Outgoing: [38, 49, 55, 61, 70, 19, 12][i],
}));

export function DesignCheck() {
  const search = useSyncExternalStore(noop, () => window.location.search, () => null);
  const [checked, setChecked] = useState(true);

  const params = new URLSearchParams(search ?? "");
  const surface = params.get("surface") ?? "app";
  const brand = surface === "app" ? normalizeBrandColor(params.get("brand")) : null;

  useLayoutEffect(() => {
    if (search === null) return;
    const html = document.documentElement;
    const mode = html.dataset.mode;
    if (surface === "app") html.dataset.surface = "app";
    else {
      delete html.dataset.surface;
      html.dataset.mode = surface === "admin-dark" ? "dark" : "light";
    }
    return () => {
      html.dataset.mode = mode;
    };
  }, [search, surface]);

  if (search === null) return null;

  return (
    <div className="bg-background">
      {brand ? <style dangerouslySetInnerHTML={{ __html: brandThemeCss(brand) }} /> : null}
      <div className="mx-auto max-w-6xl space-y-12 px-4 py-8">
        <h1 className="text-h2">Design check: {brand ?? surface}</h1>

        <Section title="Shell pieces">
          <ShellPieces />
        </Section>
        <Section title="Type scale">
          <div className="space-y-2 rounded-xl border border-border bg-card p-5">
            <p className="text-h2">Page title, 22/600</p>
            <p className="text-h3">Mobile page title, 18/600</p>
            <p className="text-md font-semibold">Section title, 15/600</p>
            <p className="text-sm">Body, 14. Figures line up: 1,111 / 8,888</p>
            <p className="text-2sm text-muted-foreground">Table and meta, 13</p>
            <p className="text-xs text-muted-foreground">Caption, 12</p>
            <p className="text-2xs text-muted-foreground">Chart axis and counters, 11</p>
            <a href="#top" className="text-sm text-link underline-offset-4 hover:underline">Link</a>
            <p className="font-mono text-2sm">wamid.HBgMOTE5ODQ1MDEyMzQ1 · sk_live_••••</p>
          </div>
        </Section>

        <Section title="Status badges and alerts">
          <Row label="Badge">
            <Badge>Default</Badge>
            <Badge variant="success">Delivered</Badge>
            <Badge variant="warning">Window closing</Badge>
            <Badge variant="danger">Failed</Badge>
            <Badge variant="info">Scheduled</Badge>
            <Badge variant="destructive">Rejected</Badge>
            <Badge variant="ghost">Ghost</Badge>
            <Badge variant="link">Link</Badge>
          </Row>
          <div className="grid gap-3 md:grid-cols-2">
            {(["default", "info", "success", "warning", "destructive"] as const).map((v) => (
              <Alert key={v} variant={v}>
                {v === "warning" || v === "destructive" ? <TriangleAlert /> : <Info />}
                <AlertTitle>Alert: {v}</AlertTitle>
                <AlertDescription>One sentence saying what happened and what to do next.</AlertDescription>
              </Alert>
            ))}
          </div>
        </Section>

        <Section title="Gated, tooltip, menu, dialog, sheet">
          <Row label="Gated button">
            <GatedButton canAct>
              <Plus /> New broadcast
            </GatedButton>
            <GatedButton canAct={false} gateReason="create broadcasts" data-testid="gated">
              <Plus /> New broadcast
            </GatedButton>
            <GatedButton canAct={false} gateReason="create broadcasts" variant="outline" size="sm">
              <Plus /> New broadcast
            </GatedButton>
          </Row>
          <Row label="Overlays">
            <Tooltip>
              <TooltipTrigger render={<Button variant="outline" data-testid="tooltip" />}>Tooltip</TooltipTrigger>
              <TooltipContent>Explains the control</TooltipContent>
            </Tooltip>
            <DropdownMenu>
              <DropdownMenuTrigger render={<IconButton label="More" icon={<MoreHorizontal />} variant="outline" data-testid="menu" />} />
              <DropdownMenuContent className="w-56">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Conversation</DropdownMenuLabel>
                  <DropdownMenuItem>
                    <Copy /> Duplicate <DropdownMenuShortcut>Ctrl D</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled>
                    <Archive /> Archive (disabled)
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuCheckboxItem checked={checked} onCheckedChange={setChecked}>
                  Show resolved
                </DropdownMenuCheckboxItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive">
                  <Trash2 /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Dialog>
              <DialogTrigger render={<Button variant="outline" data-testid="dialog" />}>Dialog</DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Delete this form?</DialogTitle>
                  <DialogDescription>Its 24 responses are deleted too. This can&apos;t be undone.</DialogDescription>
                </DialogHeader>
                <div className="grid gap-1.5">
                  <Label htmlFor="dc-confirm">Type the form&apos;s name to confirm</Label>
                  <Input id="dc-confirm" placeholder="Contact us" />
                </div>
                <DialogFooter>
                  <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
                  <Button variant="destructive">Delete form</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Sheet>
              <SheetTrigger render={<Button variant="outline" data-testid="sheet" />}>Sheet</SheetTrigger>
              <SheetContent>
                <SheetHeader>
                  <SheetTitle>Filters</SheetTitle>
                  <SheetDescription>Narrow the list.</SheetDescription>
                </SheetHeader>
              </SheetContent>
            </Sheet>
          </Row>
        </Section>

        <Section title="Form controls: every state">
          <div className="grid items-start gap-4 rounded-xl border border-border bg-card p-5 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="dc-a">Default</Label>
              <Input id="dc-a" placeholder="Placeholder" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="dc-b">Invalid</Label>
              <Input id="dc-b" aria-invalid defaultValue="not-an-email" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="dc-c">Disabled</Label>
              <Input id="dc-c" disabled defaultValue="Read only" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="dc-d">Textarea, invalid</Label>
              <Textarea id="dc-d" aria-invalid defaultValue="Too long" />
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <Checkbox aria-label="Off" />
              <Checkbox aria-label="On" defaultChecked />
              <Checkbox aria-label="Mixed" indeterminate />
              <Checkbox aria-label="Disabled" disabled />
              <Checkbox aria-label="Disabled on" disabled defaultChecked />
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <Switch aria-label="Off" data-testid="switch" />
              <Switch aria-label="On" defaultChecked />
              <Switch aria-label="Disabled" disabled />
              <Switch aria-label="Disabled on" disabled defaultChecked />
            </div>
          </div>
        </Section>

        <Section title="Table">
          <Card className="gap-0 py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10"><Checkbox aria-label="Select all" indeterminate /></TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {PEOPLE.map((p, i) => (
                  <TableRow key={p.name} data-state={i === 1 ? "selected" : undefined}>
                    <TableCell><Checkbox aria-label={`Select ${p.name}`} defaultChecked={i === 1} /></TableCell>
                    <TableCell className="font-medium">{p.name}</TableCell>
                    <TableCell className="text-muted-foreground">{p.phone}</TableCell>
                    <TableCell><Badge variant={p.tone}>{p.status}</Badge></TableCell>
                    <TableCell className="text-right">{p.amount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </Section>

        <Section title="Cards, tiles, headings">
          <StatStrip
            items={[
              { key: "a", label: "Contacts", value: "1,284", icon: Users, tone: "indigo" },
              { key: "b", label: "Open chats", value: "37", icon: MessageSquare, tone: "sky" },
              { key: "c", label: "Sent today", value: "412", icon: Send, tone: "emerald" },
              { key: "d", label: "Waiting", value: "6", icon: Inbox, tone: "amber" },
            ]}
          />
          <StatStrip items={null} />
          <SectionHeading eyebrow="This week" title="Performance" hint="Updated 2 min ago" />
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="border-b border-border">
                <CardTitle>Message volume</CardTitle>
                <CardDescription>Incoming and outgoing, last 7 days</CardDescription>
                <CardAction>
                  <Button size="sm" variant="outline">Export</Button>
                </CardAction>
              </CardHeader>
              <CardContent>
                <BarChart
                  className="h-60"
                  data={DAYS}
                  index="label"
                  categories={["Incoming", "Outgoing"]}
                  colors={["series1", "series2"]}
                  yAxisWidth={32}
                />
              </CardContent>
            </Card>
            <Card>
              <SectionCardHeader
                icon={SlidersHorizontal}
                title="Behaviour"
                description="How the agent replies and when it hands over."
              />
              <CardContent className="space-y-3">
                <div className="flex gap-2">
                  <IconTile icon={Users} size="sm" />
                  <IconTile icon={Users} />
                  <IconTile icon={Users} size="lg" />
                </div>
                <Separator />
                <AvatarGroup>
                  <Avatar><AvatarFallback>PS</AvatarFallback></Avatar>
                  <Avatar><AvatarFallback>RS</AvatarFallback><AvatarBadge /></Avatar>
                  <AvatarGroupCount>+3</AvatarGroupCount>
                </AvatarGroup>
                <Accordion defaultValue={["one"]}>
                  <AccordionItem value="one">
                    <AccordionTrigger>When does it hand over?</AccordionTrigger>
                    <AccordionContent>When the customer asks for a person.</AccordionContent>
                  </AccordionItem>
                  <AccordionItem value="two">
                    <AccordionTrigger>Which model does it use?</AccordionTrigger>
                    <AccordionContent>The one chosen in Settings.</AccordionContent>
                  </AccordionItem>
                </Accordion>
                <ScrollArea className="h-24 rounded-lg border border-border p-3">
                  {Array.from({ length: 12 }, (_, i) => (
                    <p key={i} className="text-2sm">Scroll area, line {i + 1}</p>
                  ))}
                </ScrollArea>
              </CardContent>
              <CardFooter className="justify-end gap-2">
                <Button variant="outline">Cancel</Button>
                <Button>Save changes</Button>
              </CardFooter>
            </Card>
          </div>
        </Section>
      </div>
      <UiKitGallery />
    </div>
  );
}
