from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

p = Path('docs/design/evidence/design-3-expressive-a')
names = [('home-configured', '01 · Configured Home'), ('control-center', '02 · Control Center'),
         ('files-desktop', '03 · Files / desktop'), ('home-clean', '04 · Clean Home'),
         ('files-compact', '05 · Files / compact'), ('backup-dark', '06 · Backup / dark')]
canvas = Image.new('RGB', (1500, 1010), '#e9ebdf')
draw = ImageDraw.Draw(canvas)
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 18)
heading = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 32)
draw.text((20, 16), 'useCloudOS · Expressive A', fill='#26372b', font=heading)
draw.text((1100, 26), 'Moss · 6 Chromium captures', fill='#526526', font=font)
for i, (slug, label) in enumerate(names):
    image = Image.open(p / (slug + '.png')).convert('RGB')
    image.thumbnail((476, 420))
    x = (i % 3) * 500 + 12 + (476 - image.width) // 2
    y = (i // 3) * 460 + 104
    draw.text(((i % 3) * 500 + 14, y - 27), label, fill='#26372b', font=font)
    canvas.paste(image, (x, y))
canvas.save(p / 'overview.png')
