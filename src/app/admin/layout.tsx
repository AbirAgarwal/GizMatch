import type { Metadata } from "next";
import Link from "next/link";
import { currentAdmin } from "@/server/admin-guard";
import { AdminLogout } from "@/components/admin/AdminLogout";

export const metadata: Metadata = {
  title: { default: "GizMatch Admin", template: "%s | GizMatch Admin" },
  robots: { index: false, follow: false, nocache: true },
};
export const dynamic = "force-dynamic";

const NAV = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/analytics", label: "Analytics" },
  { href: "/admin/catalogue", label: "Catalogue" },
  { href: "/admin/feedback", label: "Feedback" },
  { href: "/admin/audit", label: "Audit log" },
];

/**
 * Administrator shell. The shell only changes appearance: every page checks the session on the server
 * and redirects visitors who are not signed in, so hiding navigation is never the protection.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await currentAdmin();

  if (!admin) {
    return (
      <div className="min-h-screen bg-navy text-slate-100">
        <main id="main" className="mx-auto flex min-h-screen max-w-md items-center px-4 py-10">
          {children}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-page text-ink md:grid md:grid-cols-[14rem_1fr]">
      <aside className="border-b border-line bg-navy text-slate-100 md:min-h-screen md:border-b-0 md:border-r md:border-line">
        <div className="flex items-center justify-between gap-4 px-4 py-4 md:flex-col md:items-stretch md:gap-6 md:px-5 md:py-6">
          <Link href="/admin" className="text-lg font-extrabold tracking-tight">
            GizMatch <span className="text-mint">Admin</span>
          </Link>
          <nav aria-label="Administration" className="flex flex-wrap gap-1 md:flex-col">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="md:mt-auto">
            <p className="hidden text-xs text-slate-400 md:block">Signed in as {admin.admin.id}</p>
            <AdminLogout />
          </div>
        </div>
      </aside>
      <main id="main" className="px-4 py-6 sm:px-8 sm:py-8">
        {children}
      </main>
    </div>
  );
}
