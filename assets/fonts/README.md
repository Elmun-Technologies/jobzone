# Fonts

Manrope and Archivo, both under the SIL Open Font License 1.1 (the
`*-OFL.txt` files beside them). Neither declares a Reserved Font Name.

**Local change:** Uzbek writes oʻ/gʻ with U+02BB and the tutuq belgisi with
U+02BC, and neither font maps them, so those letters fell back to a system
font mid-word. Each `.ttf` here (and the Archivo and Manrope copies in
`webapp/assets/fonts/`, which the share images use; Manrope there sets the
Cyrillic that Archivo lacks) maps U+02BB to its own `quoteleft` (‘) glyph and U+02BC
to `quoteright` (’). Nothing else is changed. The web site does the same for
Manrope with `webapp/src/app/fonts/manrope-uz-okina.woff2`, a two-glyph face
joined to the family by `unicode-range` in `globals.css`.

To redo it after updating a font file:

```python
from fontTools.ttLib import TTFont
t = TTFont(path)
for table in t["cmap"].tables:
    if table.isUnicode():
        table.cmap[0x02BB] = "quoteleft"
        table.cmap[0x02BC] = "quoteright"
t.save(path)
```
