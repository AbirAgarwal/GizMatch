import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { CompareBar } from "@/components/CompareBar";
import { THEME_SCRIPT } from "@/components/ThemeToggle";
import { JsonLd } from "@/components/JsonLd";
import { organizationSchema, websiteSchema } from "@/lib/schema";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://gizmatch.vercel.app";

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
    icon: [{ url: "/branding/icons/GizMatch_App_Icon_Light_Exact.png", type: "image/png" }],
    apple: "/branding/icons/GizMatch_App_Icon_Light_Exact.png",
  },
  openGraph: {
    type: "website",
    siteName: "GizMatch",
    locale: "en_IN",
    title: "GizMatch — Find Your Perfect Match.",
    description: "Discover, compare and choose electronics by your needs and budget. Powered by TantraYantra.",
    images: [{ url: "/branding/logo/GizMatch_Primary_Light_Exact.png", width: 860, height: 255, alt: "GizMatch logo" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "GizMatch — Find Your Perfect Match.",
    description: "Discover, compare and choose electronics by your needs and budget.",
  },
  alternates: { canonical: "/" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0F172A" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <JsonLd data={websiteSchema()} />
        <JsonLd data={organizationSchema()} />
      </head>
      <body className="flex min-h-screen flex-col antialiased">
        <a href="#main" className="skip-link sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-electric focus:px-4 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <Header />
        <main id="main" className="flex-1">
          {children}
        </main>
        <Footer />
        <CompareBar />
      </body>
    </html>
  );
}
