#!/usr/bin/env python3
"""Render the Yolla mark (a map pin with a Y inside) into every raster the
app ships: the flutter_launcher_icons / flutter_native_splash sources in
assets/icon/, the files those tools generate for Android, iOS and Flutter web,
the map pins, and the webapp's favicon.ico and e-mail mark.

The vector source is the brand book's 100x100 mark, kept here as the single
source of truth (webapp/src/app/icon.svg and the React <YollaLogo> use the
same two paths).

    pip install cairosvg pillow
    python3 tool/generate_logo.py

Running `dart run flutter_launcher_icons` and
`dart run flutter_native_splash:create` afterwards regenerates the same
native files from the assets/icon/ sources; this script writes them too so
the repo stays consistent without a Flutter toolchain.
"""
import io
import pathlib

import cairosvg
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent

# ---- Brand palette -------------------------------------------------------
VOLT = "#C7FB00"
INK = "#0A0A0A"
WHITE = "#FFFFFF"

# ---- The mark, in a 100x100 box ------------------------------------------
# Pin body spans x 14..86, y 4..97; the Y is a round-capped 11-unit stroke.
PIN = "M50 97C41 85 14 66 14 40A36 36 0 1 1 86 40C86 66 59 85 50 97Z"
Y = "M37 25L50 41L63 25M50 41V57"
PIN_H = 97 - 4
PIN_CY = (4 + 97) / 2


def mark_group(pin_fill, y_stroke, scale, cx, cy):
    """The mark at `scale`, its pin's bounding box centred on (cx, cy)."""
    tx = cx - 50 * scale
    ty = cy - PIN_CY * scale
    return (
        f'<g transform="translate({tx:.3f} {ty:.3f}) scale({scale:.5f})">'
        f'<path d="{PIN}" fill="{pin_fill}"/>'
        f'<path d="{Y}" fill="none" stroke="{y_stroke}" stroke-width="11"'
        ' stroke-linecap="round" stroke-linejoin="round"/></g>'
    )


def render(svg, w, h):
    png = cairosvg.svg2png(bytestring=svg.encode(), output_width=w, output_height=h)
    return Image.open(io.BytesIO(png)).convert("RGBA")


def canvas(w, h, body, bg=None):
    rect = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" '
        f'viewBox="0 0 {w} {h}">{rect}{body}</svg>'
    )


def mark_on(side, pin_h_ratio, bg=None):
    """A square image with the volt pin / ink Y mark centred, the pin
    `pin_h_ratio` of the side tall."""
    scale = side * pin_h_ratio / PIN_H
    body = mark_group(VOLT, INK, scale, side / 2, side / 2)
    return render(canvas(side, side, body, bg), side, side)


def save(img, rel, rgb=False):
    path = ROOT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    if rgb:
        flat = Image.new("RGB", img.size, INK)
        flat.paste(img, mask=img.getchannel("A"))
        img = flat
    img.save(path, optimize=True)


def resized(img, side):
    return img.resize((side, side), Image.LANCZOS)


# ---- Sources -------------------------------------------------------------
# App icon: volt pin, ink Y, full-bleed ink square (iOS masks the corners;
# in-app uses clip it with ClipRRect).
ICON = mark_on(1024, 0.49, bg=INK)
# Small sizes get a larger mark so the Y stays readable.
ICON_SMALL = mark_on(1024, 0.62, bg=INK)
# Android adaptive foreground: the launcher insets it by 16% and masks to the
# 66/108 safe zone, so the pin fills more of this layer than of the icon.
FOREGROUND = mark_on(1024, 0.66)
# Splash: kept inside Android 12's circular icon mask (2/3 of the image).
SPLASH = mark_on(1024, 0.58)


def map_pin(pin_fill, dot_fill, ring):
    """96x120 tip-anchored map pin: the brand pin shape with a dot."""
    w, h = 96, 120
    scale = 1.16
    tx = w / 2 - 50 * scale
    ty = h - 3 - 97 * scale
    body = (
        f'<g transform="translate({tx:.3f} {ty:.3f}) scale({scale})">'
        f'<path d="{PIN}" fill="{pin_fill}" stroke="{ring}" stroke-width="5" '
        'stroke-linejoin="round"/>'
        f'<circle cx="50" cy="40" r="14" fill="{dot_fill}"/></g>'
    )
    return render(canvas(w, h, body), w, h)


def main():
    save(ICON, "assets/icon/icon.png", rgb=True)
    save(FOREGROUND, "assets/icon/icon_foreground.png")
    save(resized(SPLASH, 512), "assets/icon/splash_logo.png")
    save(map_pin(INK, VOLT, WHITE), "assets/icon/pin_job.png")
    save(map_pin(VOLT, INK, INK), "assets/icon/pin_applicant.png")

    # Android launcher (legacy + adaptive foreground) and splash.
    res = "android/app/src/main/res"
    for dpi, legacy, fg, splash in [
        ("mdpi", 48, 108, 256),
        ("hdpi", 72, 162, 384),
        ("xhdpi", 96, 216, 512),
        ("xxhdpi", 144, 324, 768),
        ("xxxhdpi", 192, 432, 1024),
    ]:
        src = ICON_SMALL if legacy < 96 else ICON
        save(resized(src, legacy), f"{res}/mipmap-{dpi}/ic_launcher.png", rgb=True)
        save(resized(FOREGROUND, fg), f"{res}/drawable-{dpi}/ic_launcher_foreground.png")
        img = resized(SPLASH, splash)
        save(img, f"{res}/drawable-{dpi}/splash.png")
        save(img, f"{res}/drawable-{dpi}/android12splash.png")
        save(img, f"{res}/drawable-night-{dpi}/android12splash.png")

    # iOS app icon set and launch image.
    appicon = "ios/Runner/Assets.xcassets/AppIcon.appiconset"
    for name, side in [
        ("1024x1024@1x", 1024),
        ("20x20@1x", 20), ("20x20@2x", 40), ("20x20@3x", 60),
        ("29x29@1x", 29), ("29x29@2x", 58), ("29x29@3x", 87),
        ("40x40@1x", 40), ("40x40@2x", 80), ("40x40@3x", 120),
        ("50x50@1x", 50), ("50x50@2x", 100),
        ("57x57@1x", 57), ("57x57@2x", 114),
        ("60x60@2x", 120), ("60x60@3x", 180),
        ("72x72@1x", 72), ("72x72@2x", 144),
        ("76x76@1x", 76), ("76x76@2x", 152),
        ("83.5x83.5@2x", 167),
    ]:
        src = ICON_SMALL if side < 64 else ICON
        save(resized(src, side), f"{appicon}/Icon-App-{name}.png", rgb=True)
    launch = "ios/Runner/Assets.xcassets/LaunchImage.imageset"
    for suffix, side in [("", 256), ("@2x", 512), ("@3x", 768)]:
        save(resized(SPLASH, side), f"{launch}/LaunchImage{suffix}.png")

    # Flutter web build.
    save(resized(ICON_SMALL, 64), "web/favicon.png", rgb=True)
    for side in (192, 512):
        save(resized(ICON, side), f"web/icons/Icon-{side}.png", rgb=True)
        save(resized(ICON, side), f"web/icons/Icon-maskable-{side}.png", rgb=True)
    for k, side in [(1, 256), (2, 512), (3, 768), (4, 1024)]:
        img = resized(SPLASH, side)
        save(img, f"web/splash/img/light-{k}x.png")
        save(img, f"web/splash/img/dark-{k}x.png")

    # Webapp: favicon.ico for browsers that skip icon.svg, and the mark the
    # e-mail header loads from the site.
    # Next.js decodes each frame as an RGBA PNG, so the frames keep alpha.
    ICON_SMALL.save(
        ROOT / "webapp/src/app/favicon.ico",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64)],
    )
    email = mark_on(192, 0.96)
    save(email.crop(email.getbbox()), "webapp/public/brand/yolla-mark.png")


if __name__ == "__main__":
    main()
