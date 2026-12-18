import { getTranslations } from "next-intl/server";
import { ImageResponse } from "next/og";

import { ShareMark } from "@/lib/share/brand-mark";
import { CREATIVE_SIZES } from "@/lib/share/creative";
import { loadShareFonts, SHARE_FONT_FAMILY } from "@/lib/share/fonts";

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
        fontFamily: SHARE_FONT_FAMILY,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 28,
          fontSize: 150,
          fontWeight: 900,
          letterSpacing: -6,
          color: "#C7FB00",
        }}
      >
        <ShareMark height={150} pin="#C7FB00" y="#0A0A0A" />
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
      fonts: await loadShareFonts(),
    },
  );
}
