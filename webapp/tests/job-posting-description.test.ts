import { describe, expect, it } from "vitest";

import { richTextToHtml } from "@/lib/rich-text-html";
import { countryCode, jobPostingJsonLd } from "@/lib/seo";

import { makeJob } from "./fixtures";

describe("richTextToHtml", () => {
  it("writes the page's markdown subset as HTML", () => {
    expect(richTextToHtml("Salom\nikkinchi qator\n\n- bir\n- ikki")).toBe(
      "<p>Salom<br>ikkinchi qator</p><ul><li>bir</li><li>ikki</li></ul>",
    );
    expect(richTextToHtml("## Sharoit\n\n1. Tushlik\n2) Forma")).toBe(
      "<h3>Sharoit</h3><ol><li>Tushlik</li><li>Forma</li></ol>",
    );
    expect(richTextToHtml("**Muhim:** vaqtida")).toBe(
      "<p><strong>Muhim:</strong> vaqtida</p>",
    );
  });

  it("escapes employer text instead of parsing it", () => {
    expect(richTextToHtml('a < b & "c" <script>x</script>')).toBe(
      "<p>a &lt; b &amp; &quot;c&quot; &lt;script&gt;x&lt;/script&gt;</p>",
    );
  });
});

describe("jobPostingJsonLd description", () => {
  it("heads each section in the page's language", () => {
    const ld = jobPostingJsonLd(
      makeJob({
        description: "Ombor ishi",
        responsibilities: "- Yuk qabul qilish",
        requirements: null,
        benefits: "Tushlik",
      }),
      {
        responsibilities: "Vazifalar",
        requirements: "Talablar",
        benefits: "Imtiyozlar",
      },
    );
    expect(ld.description).toBe(
      "<p>Ombor ishi</p><h3>Vazifalar</h3><ul><li>Yuk qabul qilish</li></ul><h3>Imtiyozlar</h3><p>Tushlik</p>",
    );
  });
});

describe("countryCode", () => {
  it("gives Google an ISO code", () => {
    expect(countryCode(null)).toBe("UZ");
    expect(countryCode("")).toBe("UZ");
    expect(countryCode("O'zbekiston")).toBe("UZ");
    expect(countryCode("Oʻzbekiston")).toBe("UZ");
    expect(countryCode("Россия")).toBe("RU");
    expect(countryCode("Janubiy Koreya")).toBe("KR");
    expect(countryCode("kz")).toBe("KZ");
    expect(countryCode("Atlantida")).toBe("Atlantida");
  });
});

describe("jobPostingJsonLd for Google for Jobs", () => {
  it("says applications are taken here and names the job and its region", () => {
    const ld = jobPostingJsonLd(makeJob({ id: "j-1", city: "Chilonzor" }));
    expect(ld.directApply).toBe(true);
    expect(ld.identifier).toEqual({
      "@type": "PropertyValue",
      name: "Yollla",
      value: "j-1",
    });
    expect(ld.jobLocation).toMatchObject({
      address: {
        addressLocality: "Chilonzor",
        addressRegion: "Toshkent shahri",
      },
    });
  });
});
