import type { Metadata } from "next";
import "../styles/tokens.css";
import "./globals.css";
import "../styles/responsive.css";

export const metadata: Metadata = {
  title: "Vasthrapetty | Elegance in every detail",
  description: "Thoughtfully curated hampers for meaningful moments.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
