import type { MetadataRoute } from "next";

const siteUrl = "https://www.centralfussion.com.ng";

export default function sitemap(): MetadataRoute.Sitemap {
    return [
        { url: siteUrl, changeFrequency: "daily", priority: 1 },
        { url: `${siteUrl}/about`, changeFrequency: "monthly", priority: 0.6 },
        { url: `${siteUrl}/faq`, changeFrequency: "monthly", priority: 0.5 },
    ];
}
