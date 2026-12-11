from pathlib import Path
from PIL import Image, ImageDraw
import sys
p = Path(sys.argv[1] if len(sys.argv) > 1 else "docs/design/evidence/design-3-quiet")
sheet = Image.new("RGB", (1150, 1020), "#e9ebe5")
draw = ImageDraw.Draw(sheet)
for n, x, y, size in [
    ("home-desktop", 24, 18, (1120, 460)),
    ("files-desktop", 24, 515, (1120, 460)),
    ("home-compact", 785, 18, (344, 900)),
]:
    im = Image.open(p / (n + ".png"))
    assert im.size == ((390, 844) if n == "home-compact" else (1440, 900))
    im.thumbnail(size)
    draw.text((x, y), n, fill="#263a2f")
    sheet.paste(im, (x, y + 22))
sheet.save(p / "contact-sheet.png")
