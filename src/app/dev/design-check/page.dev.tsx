import type { Metadata } from "next";

import { IntlProvider } from "@/components/intl-provider";
import { DesignCheck } from "./design-check";

// TEMPORARY (UI redesign): delete in M23. Dev-only route (page.dev.tsx):
// next.config.ts registers that extension under `next dev` only, so a
// production build has no such page and answers 404.
export const metadata: Metadata = { title: "Design check" };

export default function DesignCheckPage() {
  return (
    <IntlProvider>
      <DesignCheck />
    </IntlProvider>
  );
}
