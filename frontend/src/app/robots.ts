import type { MetadataRoute } from "next";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://turfzonedn.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/gioi-thieu", "/lien-he", "/chinh-sach", "/register", "/tournaments/register", "/tournaments/new"],
        disallow: ["/admin", "/api/", "/notifications", "/player-setup"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
