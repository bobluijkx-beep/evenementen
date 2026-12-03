import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Manrope, Geist_Mono } from "next/font/google";
import "./globals.css";

const manrope = Manrope({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

/** Manifest met de verkoperscode erin (als die er is): de app op het beginscherm start dan op naam van de
 * verkoper, ook op een iPhone (eigen cookies, los van Safari). */
export async function generateMetadata(): Promise<Metadata> {
  const code = (await cookies()).get("lions_staff")?.value;
  const validCode = code && /^[A-Za-z0-9_-]{20,100}$/.test(code) ? code : null;
  return {
    title: "Lionsclub Voorschoten — Kraam & scanner",
    description: "Scanner en kraamverkoop van Lionsclub Voorschoten",
    manifest: validCode ? `/api/manifest?m=${validCode}` : "/api/manifest",
    icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: "Lions kraam", statusBarStyle: "default" },
  };
}

export const viewport: Viewport = {
  themeColor: "#2f7d78",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl" className={`${manrope.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
