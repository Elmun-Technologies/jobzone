/**
 * The Yolla pin mark (a map pin with a Y inside) for `next/og` image cards.
 * Satori draws inline SVG, so the share cards carry the same brand-book paths
 * as the site header (components/layout/yolla-logo.tsx). Height is in px; the
 * width follows the mark's 76:97 box.
 */
export function ShareMark({
  height,
  pin,
  y,
}: {
  height: number;
  /** Pin colour. */
  pin: string;
  /** Colour of the Y inside the pin. */
  y: string;
}) {
  return (
    <svg
      width={Math.round((height * 76) / 97)}
      height={height}
      viewBox="12 2 76 97"
    >
      <path
        d="M50 97C41 85 14 66 14 40A36 36 0 1 1 86 40C86 66 59 85 50 97Z"
        fill={pin}
      />
      <path
        d="M37 25L50 41L63 25M50 41V57"
        fill="none"
        stroke={y}
        strokeWidth={11}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
