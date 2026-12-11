"""Compose reviewed Chromium captures and untouched historical PNGs."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[4]
EVIDENCE = ROOT / "docs/design/evidence/design-3-concepts"
BEFORE = ROOT / "docs/design/evidence/household-complete-walkthrough"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
canvas = Image.new("RGB", (2340, 1600), "#e9ebe7")
draw = ImageDraw.Draw(canvas)
title = ImageFont.truetype(BOLD, 44)
label = ImageFont.truetype(BOLD, 25)
small = ImageFont.truetype(FONT, 20)
draw.text((42, 24), "useCloudOS / Design 3.0 — A cloud at home", font=title, fill="#26352d")
draw.text((42, 86), "VISUAL DIRECTION ONLY • Existing screenshot references vs. Chromium concept captures • Synthetic content", font=small, fill="#45554a")


def panel(source, x, y, size, name, note):
    draw.text((x, y), name, font=label, fill="#26352d")
    draw.text((x, y + 33), note, font=small, fill="#45554a")
    image = Image.open(source).convert("RGB")
    image.thumbnail(size, Image.Resampling.LANCZOS)
    canvas.paste(image, (x, y + 63))


panel(ROOT / "core/frontend/tests/__screenshots__/desktop/home-clean-light.png", 42, 135, (720, 450), "01 / CURRENT HOME", "DS2 • 1440×900 • clean device")
panel(EVIDENCE / "home-moss.png", 810, 135, (720, 450), "02 / MOSS", "DS3 concept • 1440×900 • light")
panel(EVIDENCE / "home-lavender.png", 1578, 135, (720, 450), "03 / LAVENDER", "Same composition • 1440×900 • light")
panel(BEFORE / "compact-light/03a-files-list.png", 42, 678, (390, 844), "04 / CURRENT FILES", "DS2 • 390×844 • read-only")
panel(EVIDENCE / "files-compact.png", 468, 678, (390, 844), "05 / FILES", "DS3 concept • 390×844 • writable")
panel(BEFORE / "desktop-dark/04-backup.png", 896, 678, (675, 422), "06 / CURRENT BACKUP", "DS2 • 1440×900 • dark")
panel(EVIDENCE / "backup-dark.png", 1602, 678, (675, 422), "07 / BACKUP", "DS3 concept • 1440×900 • dark")
draw.rounded_rectangle((896, 1201, 2298, 1508), radius=26, fill="#f6f7f2")
draw.text((924, 1225), "One OS, different objects.", font=title, fill="#26352d")
for i, line in enumerate([
    "Home: more wallpaper, a first useful step, a compact status.",
    "Files: the document comes first; the list is flat and readable.",
    "Backup: last successful copy and unverified restore are separate.",
    "Concept content is fictional. No live actions, installations or backups.",
]):
    draw.text((930, 1295 + i * 43), line, font=small, fill="#45554a")
canvas.save(EVIDENCE / "overview.png")
