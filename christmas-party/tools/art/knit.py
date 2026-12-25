"""Periodic stockinette: sample two curved, twisted yarn legs per stitch."""
from pathlib import Path
import numpy as np
from PIL import Image,ImageColor
from scipy.ndimage import gaussian_filter
OUT=Path(__file__).resolve().parents[2]/'public/art/knit'
colors=dict(crimson='#A5182B',pine='#1F4D3A',navy='#162C43',berry='#6E0F1E',cream='#F8EBD3',plum='#542343')
def color(k):
    return np.array(ImageColor.getrgb(colors[k]))

tree=[
'.....#.....',
'....###....',
'...#####...',
'....###....',
'...#####...',
'..#######..',
'...#####...',
'..#######..',
'.#########.',
'....###....']
snow=[
'.....#.....',
'.#.#.#.#.#.',
'..#.###.#..',
'.###.#.###.',
'....###....',
'###########',
'....###....',
'.###.#.###.',
'..#.###.#..',
'.#.#.#.#.#.',
'.....#.....']
gem=['...#...','..#.#..','.#...#.','#..#..#','.#...#.','..#.#..','...#...']
def pattern():
    p=np.zeros((14,40))
    for x,y,pat in [(0,2,tree),(12,4,gem),(20,2,snow),(32,4,gem)]:
        for j,row in enumerate(pat):
            for i,c in enumerate(row):
                if c=='#': p[y+j,x+i]=1
    p[0,::2]=1
    return p

def render(w,h,band=False):
    factor=4
    rng=np.random.default_rng(7323)
    cols,rows=w*5//64,h*7//64
    y,x=np.indices((h*factor,w*factor),dtype=np.float32)+0.5
    def noise(sigma):
        a=gaussian_filter(rng.standard_normal(x.shape).astype('f'),sigma*factor,mode='wrap')
        return a/a.std()
    u=x/(12.8*factor)+noise(3)*.012+noise(.45)*.006
    v=y/(64/7*factor)+noise(4)*.023+noise(.55)*.009
    ix=np.floor(u).astype(int)%cols
    fx=u-np.floor(u)-.5
    samples=rng.normal(0,1,(rows,cols))
    peak=np.full_like(x,-10)
    lit=peak.copy()
    motif=np.zeros_like(peak)
    for offset in [-1,0,1]:
        iy=(np.floor(v).astype(int)+offset)%rows
        z=v-np.floor(v)-offset
        j=samples[iy,ix]
        # Bisected, arching V: the loop widens as the legs travel upwards.
        dist=(abs(fx)-(.25-.195*(z-.5)-.068*(z-.5)**2+.009*j))/.236
        height=np.sqrt(np.maximum(0,1-np.minimum(1,dist**2+((z-.5)/.84)**2)))
        profile=height-.14*(z-.5)-.12*abs(z-.5)
        phase=2*np.pi*(z*2.75+dist*.62*np.sign(fx)+j*.17)
        strand=.045*np.sin(phase)-.035*np.cos(phase*2)
        shade=.58+.58*height-.12*dist*np.sign(fx)-.07*(z-.5)+strand+.035*j
        top=(profile>peak)&(height>.005)
        peak=np.where(top,profile,peak)
        lit=np.where(top,shade,lit)
        if band: motif=np.where(top,pattern()[iy,ix%40],motif)
    lit=np.where(peak<-2,.43,lit)+noise(.16)*.12+noise(.6)*.055
    lit=gaussian_filter(lit,.23*factor,mode='wrap')
    lit=lit.reshape(h,factor,w,factor).mean(axis=(1,3))
    lit=(lit-lit.mean())/lit.std()
    if band:
        motif=gaussian_filter(motif,factor*.4,mode='wrap').reshape(h,factor,w,factor).mean(axis=(1,3))[:,:,None]
        rgb=color('crimson')*(1-motif)+color('cream')*motif
        save('fairisle',rgb+lit[:,:,None]*(10+.055*rgb))
    else:
        for name in colors:
            c=color(name)
            strength=(3.6+c*.038) if name!='cream' else np.array([6,7,8])
            save(name,c+lit[:,:,None]*strength)
def save(name,data):
    im=Image.fromarray(data.clip(0,255).round().astype('uint8'))
    im.save(OUT/(name+'.webp'),lossless=True,method=6)
if __name__=='__main__':
    render(256,256)
    render(1024,128,True)
