import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { getTranslations } from "next-intl/server";
import { ImageResponse } from "next/og";

import { CREATIVE_SIZES } from "@/lib/share/creative";

// The site's link-preview card: every page shared without one of its own (a
// trade or region landing, the company directory, the Telegram page…) shows
// the brand and the tagline in the reader's language instead of a bare link.
// A vacancy keeps its own card (jobs/[id]/opengraph-image).
export const alt = "Yollla";
export const size = CREATIVE_SIZES.og;
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const [archivo900, archivo600] = await Promise.all(
    ["Archivo-900.ttf", "Archivo-600.ttf"].map((f) =>
      readFile(join(process.cwd(), "assets", "fonts", f)),
    ),
  );

  return new ImageResponse(
    <div
      style={{
        width: size.width,
        height: size.height,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 80,
        backgroundColor: "#0A0A0A",
        color: "#F3F3F1",
        fontFamily: "Archivo",
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize: 150,
          fontWeight: 900,
          letterSpacing: -6,
          color: "#C7FB00",
        }}
      >
        yollla
      </div>
      <div
        style={{
          display: "flex",
          fontSize: 48,
          fontWeight: 600,
          lineHeight: 1.2,
          letterSpacing: -1,
          maxWidth: 960,
        }}
      >
        {t("description")}
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: "Archivo", data: archivo900, weight: 900, style: "normal" },
        { name: "Archivo", data: archivo600, weight: 600, style: "normal" },
      ],
    },
  );
}
