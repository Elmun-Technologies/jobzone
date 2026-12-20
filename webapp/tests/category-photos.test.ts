import { describe, expect, it } from "vitest";

import { categoryImage, tradePhoto } from "@/lib/categories-meta";
import type { JobCategory } from "@/lib/data/types";

// The 22 categories seeded in job_categories (slug = stored English name).
const SEEDED: [string, string][] = [
  ["agriculture", "Agriculture"],
  ["beauty", "Beauty & Salon"],
  ["cleaning", "Cleaning"],
  ["construction", "Construction"],
  ["data-ai", "Data & AI"],
  ["design", "Design"],
  ["driver", "Drivers"],
  ["engineering", "Engineering"],
  ["finance", "Finance"],
  ["foreign-jobs", "Foreign Jobs"],
  ["horeca", "Restaurants & Hospitality"],
  ["hr", "Human Resources"],
  ["logistics-delivery", "Logistics & Delivery"],
  ["manufacturing", "Manufacturing"],
  ["marketing", "Marketing"],
  ["operations", "Operations"],
  ["product", "Product"],
  ["retail", "Retail & Sales"],
  ["sales", "Sales"],
  ["security", "Security"],
  ["support", "Customer Support"],
  ["warehouse", "Warehouse"],
];

const cat = (slug: string, name: string, bannerUrl: string | null = null) =>
  ({ id: slug, slug, name, bannerUrl }) as unknown as JobCategory;

describe("category photos", () => {
  it("gives every seeded category its own photo", () => {
    const photos = SEEDED.map(([slug, name]) => categoryImage(cat(slug, name)));
    expect(photos.every(Boolean)).toBe(true);
    expect(new Set(photos).size).toBe(SEEDED.length);
  });

  it("lets a CMS banner win", () => {
    expect(
      categoryImage(cat("sales", "Sales", "https://x.example/b.jpg")),
    ).toBe("https://x.example/b.jpg");
  });

  it("finds a job's category photo by its stored name", () => {
    for (const [slug, name] of SEEDED) {
      expect(tradePhoto(name)).toBe(categoryImage(cat(slug, name)));
    }
  });

  it("serves remote photos only from the Unsplash CDN", () => {
    for (const [slug, name] of SEEDED) {
      const p = categoryImage(cat(slug, name))!;
      expect(
        p.startsWith("/images/") ||
          p.startsWith("https://images.unsplash.com/photo-"),
      ).toBe(true);
    }
  });
});
