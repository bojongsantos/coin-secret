import type { Metadata } from "next";
import { Manrope, Space_Grotesk } from "next/font/google";
import { PlanProvider } from "@/presentation/features/access/plan-provider";
import { preferencesScript } from "@/shared/lib/ui-preferences";
import "./globals.css";

const bodyFont = Manrope({
  variable: "--coin-body",
  subsets: ["latin"],
});

const displayFont = Space_Grotesk({
  variable: "--coin-display",
  subsets: ["latin"],
});

const TITLE = "CoinSecret";
const DESCRIPTION =
  "Rule-based crypto chart analysis, supply-demand detection, and market scanning.";

export const metadata: Metadata = {
  metadataBase: new URL("https://coinsecret.io"),
  title: TITLE,
  description: DESCRIPTION,
  // Without a card image a shared link renders as a bare grey box, which is
  // the first thing anyone sees of the product and says nothing about it.
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "CoinSecret" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The preference script rewrites these attributes before React hydrates, so
    // the server markup is expected to differ from what the browser holds.
    <html
      lang="en"
      suppressHydrationWarning
      className={`${bodyFont.variable} ${displayFont.variable} h-full antialiased`}
    >
      <head>
        {/* Hostinger replaces the app's CSP response header. These directives
            still apply in browsers when delivered as an early meta policy;
            frame-ancestors stays covered by X-Frame-Options: DENY. */}
        <meta
          httpEquiv="Content-Security-Policy"
          content="base-uri 'self'; form-action 'self'; object-src 'none'"
        />
        {/* Runs before the first paint. Restoring the theme afterwards would
            show the default one first, and a page that flashes white on a dark
            theme is the most visible bug a theme toggle can have. */}
        <script dangerouslySetInnerHTML={{ __html: preferencesScript() }} />
      </head>
      <body className="h-full">
        <PlanProvider>{children}</PlanProvider>
      </body>
    </html>
  );
}
