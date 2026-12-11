from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
p=Path('docs/design/evidence/design-3-sculptural-c')
canvas=Image.new('RGB',(1660,980),'#e8eade'); draw=ImageDraw.Draw(canvas)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',19)
head=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',34)
draw.text((24,16),'useCloudOS · Material Desktop C',fill='#26372b',font=head)
for name,label,x,y,w,h in [('home-desktop','01 · Home / desktop',24,86,720,450),('files-desktop','02 · Files / desktop',24,573,720,390),('home-compact','03 · Home / compact',775,86,390,844)]:
 im=Image.open(p/(name+'.png')).convert('RGB');im.thumbnail((w,h));canvas.paste(im,(x,y));draw.text((x,y-27),label,fill='#26372b',font=font)
draw.text((1196,100),'Icon identity',fill='#26372b',font=head)
# Enlarged detail from the actual Home capture, no fabricated artwork.
im=Image.open(p/'home-desktop.png').crop((406,439,1036,568));
for i,n in enumerate(['Files','Backup','Containers','Store','Settings']):
 cut=im.crop((i*132,0,i*132+100,129));cut.thumbnail((100,129));canvas.paste(cut,(1210+(i%2)*174,168+(i//2)*184))
draw.text((1196,765),'Rounded outline glyphs\nSoft tonal vessels\nOriginal static wallpaper',fill='#26372b',font=font,spacing=12)
canvas.save(p/'overview.png')
