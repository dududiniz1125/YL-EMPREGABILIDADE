import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  trailingSlash: true,
  images: { unoptimized: true },
  // CSS: Tailwind roda via PostCSS (postcss.config.mjs), junto com a
  // compatibilidade de @layer para navegadores antigos.
}

export default nextConfig
