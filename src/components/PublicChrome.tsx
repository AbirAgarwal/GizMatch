"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function isAdminPath(path: string): boolean {
  return path === "/admin" || path.startsWith("/admin/");
}

/**
 * Shows the public header, footer and comparison bar on every page except the administrator area,
 * which renders its own layout.
 */
export function PublicChrome({
  header,
  footer,
  bar,
  children,
}: {
  header: ReactNode;
  footer: ReactNode;
  bar: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "/";
  if (isAdminPath(pathname)) return <>{children}</>;
  return (
    <>
      {header}
      <main id="main" className="flex-1">
        {children}
      </main>
      {footer}
      {bar}
    </>
  );
}
