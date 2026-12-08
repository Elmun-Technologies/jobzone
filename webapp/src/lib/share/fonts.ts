import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * The fonts every generated image (link previews, share creatives) passes to
 * Satori, which cannot read the site's CSS fonts and needs raw buffers.
 *
 * Archivo is the brand face but has no Cyrillic, so a Russian title would fall
 * back to whatever Satori finds. Manrope, the site's body face, has Cyrillic
 * and is loaded beside it: an image sets `fontFamily: SHARE_FONT_FAMILY`, and
 * Satori takes each glyph from the first font that has it. Latin and Uzbek
 * stay in Archivo, Cyrillic is set in Manrope. Both carry the oʻ/gʻ mapping
 * (assets/fonts/README.md at the repo root). Read once per server instance.
 */
export const SHARE_FONT_FAMILY = "Archivo, Manrope";

export type FontWeight = 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;

export type ShareFont = {
  name: string;
  data: Buffer;
  weight: FontWeight;
  style: "normal";
};

const FACES: { name: string; weights: readonly FontWeight[] }[] = [
  { name: "Archivo", weights: [500, 600, 700, 800, 900] },
  // Manrope stops at 800; Satori uses it for 900 too.
  { name: "Manrope", weights: [500, 600, 700, 800] },
];

let fontsPromise: Promise<ShareFont[]> | null = null;

export function loadShareFonts(): Promise<ShareFont[]> {
  if (!fontsPromise) {
    fontsPromise = Promise.all(
      FACES.flatMap(({ name, weights }) =>
        weights.map(async (weight) => ({
          name,
          data: await readFile(
            join(process.cwd(), "assets", "fonts", `${name}-${weight}.ttf`),
          ),
          weight,
          style: "normal" as const,
        })),
      ),
    );
  }
  return fontsPromise;
}
