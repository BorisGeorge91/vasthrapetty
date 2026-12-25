import type { Metadata, Viewport } from "next";
import ServiceWorkerRegistration from "../components/pwa/ServiceWorkerRegistration";
import "../styles/tokens.css";
import "./globals.css";
import "../styles/responsive.css";

export const metadata: Metadata = {
  title: "Vasthrapetty | Elegance in every detail",
  description: "Thoughtfully curated hampers for meaningful moments.",
  manifest: "/manifest.webmanifest",
  applicationName: "Vasthrapetty",
  appleWebApp: {
    startupImage: [],
    capable: true,
    title: "Vasthrapetty",
    statusBarStyle: "default",
  },
  icons: {
    apple: [{ url: "/images/vasthrapetty-logo.png", sizes: "1228x546", type: "image/png" }],
    icon: [
      { url: "/icons/icon-192.svg", type: "image/svg+xml", sizes: "192x192" },
      { url: "/icons/icon-512.svg", type: "image/svg+xml", sizes: "512x512" },
    ],
    shortcut: ["/icons/icon-192.svg"],
  },
};

export const viewport: Viewport = {
  themeColor: "#554D41",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <ServiceWorkerRegistration />
        {children}
      </body>
    </html>
  );
}
