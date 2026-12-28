import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { CompareBar } from "@/components/CompareBar";
import { THEME_SCRIPT } from "@/components/ThemeToggle";
import { JsonLd } from "@/components/JsonLd";
import { PublicChrome } from "@/components/PublicChrome";
import { AnalyticsBeacon } from "@/components/AnalyticsBeacon";
import { organizationSchema, websiteSchema } from "@/lib/schema";
import { SITE_URL } from "@/lib/site";
import { getPublicCatalogue } from "@/server/public-catalogue-cache";
import { setActiveCatalogue, type ActiveCatalogue } from "@/lib/catalogue-store";
import { CatalogueProvider } from "@/components/CatalogueProvider";

/** Public pages are regenerated at most every five minutes, and at once after an administrator publishes a change. */
export const revalidate = 300;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "GizMatch — Find Your Perfect Match. Powered by TantraYantra",
    template: "%s | GizMatch",
  },
  description:
    "GizMatch helps Indian consumers discover, compare and find the right electronics for their needs and budget: smartphones, laptops, tablets, smartwatches, audio, gaming and accessories.",
  applicationName: "GizMatch",
  icons: {
    icon: [
      {
        url: "/branding/icons/GizMatch_App_Icon_Light_Exact.png",
        type: "image/png",
      },
    ],
    apple: "/branding/icons/GizMatch_App_Icon_Light_Exact.png",
  },
  openGraph: {
    type: "website",
    siteName: "GizMatch",
    locale: "en_IN",
    title: "GizMatch — Find Your Perfect Match.",
    description:
      "Discover, compare and choose electronics by your needs and budget. Powered by TantraYantra.",
    images: [
      {
        url: "/branding/logo/GizMatch_Primary_Light_Exact.png",
        width: 860,
        height: 255,
        alt: "GizMatch logo",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "GizMatch — Find Your Perfect Match.",
    description:
      "Discover, compare and choose electronics by your needs and budget.",
  },
  // No site-wide canonical here. A page without its own canonical would inherit the home page's,
  // which tells search engines that every such page is a copy of the home page.
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // One catalogue for the whole page: the database when it is reachable, otherwise the bundled snapshot.
  const { snapshot, source } = await getPublicCatalogue();
  const catalogue: ActiveCatalogue = {
    products: snapshot.products,
    categories: snapshot.categories,
    brands: snapshot.brands,
    retailers: snapshot.retailers,
    source,
  };
  setActiveCatalogue(catalogue);
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <JsonLd data={websiteSchema()} />
        <JsonLd data={organizationSchema()} />
      </head>

      <body className="flex min-h-screen flex-col antialiased">
        <a
          href="#main"
          className="skip-link sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-electric focus:px-4 focus:py-2 focus:text-white"
        >
          Skip to content
        </a>

        <CatalogueProvider catalogue={catalogue}>
          <PublicChrome header={<Header />} footer={<Footer />} bar={<CompareBar />}>
            {children}
          </PublicChrome>
        </CatalogueProvider>
        <AnalyticsBeacon />
      </body>
    </html>
  );
}