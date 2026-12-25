import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  output: "standalone",
  // next/image를 쓰지 않으므로 CPU별 네이티브 파일(sharp)은 이미지에서 뺍니다.
  images: { unoptimized: true },
  outputFileTracingExcludes: { "/*": ["node_modules/sharp/**", "node_modules/@img/**"], "next-server": ["node_modules/sharp/**", "node_modules/@img/**"] },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
