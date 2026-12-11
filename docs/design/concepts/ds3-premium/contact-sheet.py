from pathlib import Path
from PIL import Image, ImageDraw
import sys

p = Path(sys.argv[1] if len(sys.argv) > 1 else "docs/design/evidence/design-3-premium")
sheet = Image.new("RGB", (1500, 1120), "#e8eae2")
draw = ImageDraw.Draw(sheet)
for i, name in enumerate(("home-configured", "home-control", "files-desktop",
                          "home-clean", "files-compact", "backup-dark")):
    im = Image.open(p / (name + ".png"))
    assert im.size == ((390, 844) if name == "files-compact" else (1440, 900))
    im.thumbnail((720, 335))
    x, y = 20 + (i % 2) * 750, 24 + (i // 2) * 370
    draw.text((x, y), name, fill="#243328")
    sheet.paste(im, (x, y + 20))
sheet.save(p / "contact-sheet.png")
