"""Assemble the captured matrix without modifying original Chromium screenshots."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

source = Path('docs/design/evidence/ds3-foundation')
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 18)
heading = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 30)
for kind, title in [('story', 'Shared primitives · Storybook'), ('settings', 'Settings · baseline consumer (before B2)')]:
    canvas = Image.new('RGB', (1600, 785), '#e5ebde')
    draw = ImageDraw.Draw(canvas)
    draw.text((20, 15), title, fill='#24382a', font=heading)
    for i, (mode, seed) in enumerate([('dark','moss'),('light','moss'),('dark','lavender'),('light','lavender')]):
        x = 10+i*400
        draw.text((x+10, 65), f'{mode.title()} · {seed.title()}', fill='#24382a', font=font)
        desktop = Image.open(source/f'{kind}-desktop-{mode}-{seed}.png').convert('RGB')
        desktop.thumbnail((380, 238))
        canvas.paste(desktop,(x+10,92))
        mobile = Image.open(source/f'{kind}-compact-{mode}-{seed}.png').convert('RGB')
        mobile.thumbnail((190,410))
        canvas.paste(mobile,(x+105,345))
    canvas.save(source/f'{kind}-matrix.png')
