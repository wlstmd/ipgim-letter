import type { Metadata, Viewport } from "next";
import { Gowun_Batang } from "next/font/google";
import "./globals.css";

const batang = Gowun_Batang({ weight: ["400", "700"], preload: false, display: "swap", variable: "--batang" });

const host = process.env.NEXT_PUBLIC_SITE_URL
  ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(host),
  title: "입김 편지",
  description: "김 서린 창문에 손가락으로 쓰는 편지. 받은 사람이 입김을 불면 글씨가 떠올라요.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#171b45",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={batang.variable}>
      <body>{children}</body>
    </html>
  );
}
