"""Build WebP game art from the keyed amigurumi sheets. Requires Pillow, numpy and scipy."""
from pathlib import Path
import numpy as np
from scipy import ndimage as ndi
from PIL import Image, ImageFilter, ImageOps, ImageDraw
from os import chdir
chdir(Path(__file__).resolve().parent)
OUT = Path('../../public/art')
sheets = {
    'faces1': 'avatars/reindeer avatars/snowman avatars/gingerbread avatars/penguin avatars/polarbear avatars/fox',
    'faces2': 'avatars/elf avatars/santa avatars/owl avatars/robin avatars/mouse avatars/cat avatars/moose avatars/bunny avatars/nutcracker',
    'props1': 'items/gift-red items/gift-green items/candycane items/bell items/star items/coal items/orange items/ornament items/mitten',
    'props2': 'items/pinecone items/holly items/tree items/gingerbread items/snowflake items/lightbulb items/stocking items/cocoa items/cocoa-spill',
    'props3': 'items/cookies items/carrot items/trophy items/crown items/snowball items/pencil items/book items/bubble items/blocks',
    'games1': 'games/stocking-stuffer games/hot-cocoa games/find-the-elf games/jingle-count games/trivia games/sketch-off',
    'games2': 'games/elf-impostor games/charades games/who-said-that avatars/llama items/hoof items/elf-tiny',
    'santa': 'sprites/santa-asleep',
    'awake': 'sprites/santa-awake',
    'hero': 'scenes/hero',
    'race': 'sprites/racer',
    'tiles': 'games/frosty-five',
}

def key(image):
    # Estimate local foreground from the closest opaque yarn, then solve for
    # coverage against blue. Retain the variations in the fuzzy wool edges.
    rgb = np.asarray(image).astype(np.float32)
    r,g,b = rgb.transpose(2,0,1)
    excess = b - np.maximum(r,g)
    certain = (excess < 34) | ndi.binary_erosion(excess < 110,iterations=3)
    inner = ndi.binary_erosion(certain, iterations=2)
    iy,ix = ndi.distance_transform_edt(~inner,return_distances=False,return_indices=True)
    near = rgb[iy,ix]
    keycolor = np.median(rgb[excess>220],axis=0)
    v = near - keycolor
    alpha = np.clip(np.sum((rgb-keycolor)*v,axis=2)/np.maximum(np.sum(v*v,axis=2),1),0,1)
    alpha = np.where(certain,1,alpha)
    alpha = np.where(excess>216,0,alpha)
    alpha = np.clip((alpha-0.11)/0.88,0,1)
    rim = ~ndi.binary_erosion(certain,iterations=1)
    blended = np.where(rim[:,:,None],near,rgb)
    # Blue can hide in tiny gaps between candy-red yarn strands. Keep the
    # cool scarf wool and reds, but remove saturated key spill in those gaps.
    r,g,b = blended.transpose(2,0,1)
    blended[:,:,2] = np.minimum(b,g+20+.35*np.maximum(0,r-g))
    return np.dstack([blended,255*alpha]).round().astype('uint8')

def export(data,name):
    im = Image.fromarray(data)
    im = im.crop(im.getbbox())
    side = 1080 if name=='scenes/hero' else (768 if name.startswith('sprites/santa') else 512)
    size = tuple(round(d*0.92*side/max(im.size)) for d in im.size)
    im = im.resize(size,Image.Resampling.LANCZOS)
    if name in ('items/snowflake','items/bubble','items/holly'):
        # Shade inside the yarn silhouette to retain contrast on matching cloth.
        a = np.asarray(im).copy()
        depth = ndi.distance_transform_edt(np.pad(a[:,:,3]>120,1))[1:-1,1:-1]
        amount = np.exp(-depth/9)[:,:,None]
        tint = [165,189,129] if name=='items/holly' else [84,54,38]
        a[:,:,:3] = (a[:,:,:3]*(1-amount*.38)+np.array(tint)*amount*.38).round()
        im = Image.fromarray(a)
    out = Image.new('RGBA',(side,side))
    out.paste(im,tuple((side-d)//2 for d in im.size))
    save(out,name)
    if name=='sprites/racer': save(out,'games/reindeer-race')
    if name=='sprites/santa-asleep': save(out.resize((512,512),Image.Resampling.LANCZOS),'games/santa-snooze')

def save(im,name,q=85):
    # These two were remade by hand after the sheets. Don't put the old ones back.
    if name in ('items/hoof','games/frosty-five'): return
    path = OUT / (name+'.webp')
    path.parent.mkdir(exist_ok=True)
    if name.startswith('sprites/santa'):
        im.paste((0,0,0,0),mask=im.getchannel('A').point(lambda a: 255 if a==0 else 0))
        im.save(path,method=5,lossless=True,exact=True)
    else:
        im.save(path,quality=q,method=5)

def split(n,filenames):
    im = Image.open(n+'.png').convert('RGB')
    if n=='awake':
        # Preserve every pixel of the sleep frame except the eye and brow areas.
        matte=Image.new('L',im.size)
        draw=ImageDraw.Draw(matte)
        for region in [[(460,352),(488,287),(564,270),(588,305),(584,391),(548,414),(495,396)],
                       [(640,282),(656,254),(720,260),(764,311),(718,390),(674,383),(638,336)]]:
            draw.polygon(region,255)
        im = Image.composite(im,Image.open('santa.png').convert('RGB'),matte.filter(ImageFilter.GaussianBlur(5)))
    data = key(im)
    labels,total = ndi.label(data[:,:,3]>75,np.ones((3,3)))
    h,w = labels.shape
    counts = np.bincount(labels.ravel())
    groups = [[] for _ in filenames]
    for i,(ys,xs) in enumerate(ndi.find_objects(labels),1):
        if counts[i]<130: continue
        k=0
        if len(filenames)>1:
            k=int((xs.start+xs.stop)*1.5/w)+3*int((ys.start+ys.stop)*len(filenames)/(6*h))
        print(filenames[k],counts[i],xs.start,ys.start,xs.stop,ys.stop)
        groups[k].append(i)
    for name,ids in zip(filenames,groups):
        if not ids:
            print('MISSING',name)
            continue
        keep = ndi.binary_dilation(np.isin(labels,ids),iterations=2)
        cutout = data.copy()
        cutout[~keep] = 0
        export(cutout,name)

if __name__=='__main__':
    import sys
    for n,names in sheets.items():
        if Path(n+'.png').exists() and (len(sys.argv)==1 or n in sys.argv):
            split(n,names.split())
    for n in ['livingroom','snowfield','table']:
        if Path(n+'.png').exists() and (len(sys.argv)==1 or n in sys.argv):
            save(ImageOps.fit(Image.open(n+'.png').convert('RGB'),(1080,1920),Image.Resampling.LANCZOS),'scenes/'+n,80)
