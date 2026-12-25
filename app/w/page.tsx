import type { Metadata } from "next";
import Reader from "@/components/Reader";

const title = "창문에 남긴 편지가 도착했어요";
const description = "입김을 후 불면 글씨가 떠올라요.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: "website", locale: "ko_KR" },
  robots: { index: false },
};

export default function Page() {
  return <Reader />;
}
