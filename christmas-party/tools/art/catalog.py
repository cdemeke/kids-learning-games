"""Validate dimensions, alpha and budget. Build the manifest and proof sheet."""
import json
from os import chdir
from pathlib import Path
from PIL import Image,ImageFont,ImageDraw,ImageOps
chdir(Path(__file__).resolve().parent)
root=Path('../../public/art')
colors=['#A5182B','#1F4D3A','#F8EBD3']
groups={'avatars':16,'items':29,'games':12,'sprites':3,'scenes':4,'knit':7}
files={}
for folder,count in groups.items():
    paths=sorted((root/folder).glob('*.webp'))
    assert len(paths)==count,(folder,len(paths))
    for path in paths:
        name=path.stem
        im=Image.open(path)
        im.load()
        expected=(512,512)
        opaque=folder=='knit' or (folder=='scenes' and name!='hero')
        if folder=='knit': expected=(1024,128) if name=='fairisle' else (256,256)
        if folder=='sprites' and name.startswith('santa'): expected=(768,768)
        if folder=='scenes': expected=(1080,1920) if opaque else (1080,1080)
        assert im.size==expected and im.mode==('RGB' if opaque else 'RGBA'),path
        if not opaque:
            bounds=im.getchannel('A').point(lambda a: 255 if a>100 else 0).getbbox()
            assert min(*bounds[:2],im.width-bounds[2],im.height-bounds[3])>=.035*im.width,path
            assert abs(bounds[0]+bounds[2]-im.width)<5 and abs(bounds[1]+bounds[3]-im.height)<5,path
        files[str(path.relative_to(root))]=dict(width=im.width,height=im.height)
(root/'manifest.json').write_text(json.dumps(files,indent=2)+'\n')
size=sum(p.stat().st_size for p in root.rglob('*') if p.is_file())
print(len(files),'assets.',size,'bytes')
assert size<9000000

def font(size):
    for path in ['197','/System/Library/Fonts/Supplemental/Arial Bold.ttf','DejaVuSans-Bold.ttf']:
        try: return ImageFont.truetype(path,size)
        except OSError: pass
    return ImageFont.load_default()
def proof(side,columns,out,labels=True):
    pad=8 if labels else 2
    step=side*3+pad
    row=side+(55 if labels else pad)
    page=Image.new('RGB',(step*columns+pad,row*((len(files)+columns-1)//columns)+pad),'#21171C')
    draw=ImageDraw.Draw(page)
    title=font(17)
    for idx,name in enumerate(files):
        x,y=pad+step*(idx%columns),pad+row*(idx//columns)
        im=Image.open(root/name).convert('RGBA')
        for k,background in enumerate(colors):
            for small in ([False,True] if labels else [False]):
                length=40 if small else side
                tile=Image.new('RGB',(length,length),background)
                thumb=ImageOps.contain(im,(length,length),Image.Resampling.LANCZOS)
                tile.paste(thumb,((length-thumb.width)//2,(length-thumb.height)//2),thumb)
                page.paste(tile,(x+k*length,y+(side+3 if small else 0)))
        if labels:draw.text((x+134,y+side+12),name[:-5],font=title,fill='#F8EBD3')
    page.save(out)
    return page
if __name__=='__main__':
    proof(160,3,'contact-sheet.png')
