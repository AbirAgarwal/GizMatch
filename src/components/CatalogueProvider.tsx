"use client";

import type { ReactNode } from "react";
import { setActiveCatalogue, type ActiveCatalogue } from "@/lib/catalogue-store";

/**
 * Gives client components the same catalogue the server rendered. The layout passes the data as props; this
 * component makes it the active catalogue before its children render, so client helpers and components never fall
 * back to the bundled copy while the page is shown.
 */
export function CatalogueProvider({ catalogue, children }: { catalogue: ActiveCatalogue; children: ReactNode }) {
  setActiveCatalogue(catalogue);
  return <>{children}</>;
}
