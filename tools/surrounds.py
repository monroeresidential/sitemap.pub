from PIL import Image, ImageDraw, ImageFilter
import numpy as np
from math import sin,cos,tau
from random import Random

rng=Random(100)
noise=np.random.default_rng(100)
scale=3
canvas=Image.new('RGB',(1200*scale,840*scale),'#e8e4da')
draw=ImageDraw.Draw(canvas,'RGBA')

def coord(*points):
    return tuple(int((pt+(120 if index%2==0 else 100))*scale) for index,pt in enumerate(points))

def box(left,top,right,bottom,color,edge=None,line=1):
    draw.rectangle(coord(left,top,right,bottom),color,edge,round(line*scale))

def path(*points,color='#cec9bf',width=1):
    draw.line(coord(*points),color,round(width*scale))

def shadow(left,top,right,bottom,offset=8,blur=6):
    layer=Image.new('L',canvas.size)
    ImageDraw.Draw(layer).rectangle(coord(left+offset*.6,top+offset,right+offset*.6,bottom+offset),96)
    canvas.paste('#514838',mask=layer.filter(ImageFilter.GaussianBlur(blur*scale)))

box(-120,-100,1080,55,'#d0cfc9')
for pos in range(-128,1090,80):
    if pos<320 or pos>580:box(pos,22,pos+40,24,'#f5f3ec')
box(-120,52,1080,62,'#e7e3da')
box(-120,55,1080,56,'#b1afa7')
box(-120,57,1080,60,'#faf7f0')
box(-120,61,1080,135,'#f6f3eb')
for pos in range(-140,1100,33):
    path(pos,61,pos,135,color='#dcd8ce',width=.66)
for pos in range(61,136,37):
    path(-120,pos,1080,pos,color='#dcd8ce',width=.66)
for pos in range(-115,1100,20):
    path(pos,56,pos,60)
box(-120,135,1080,750,'#dbd8d0')
box(80,55,180,635,'#d6d4cd')
box(562,55,630,62,'#f6f3eb')
for pos in range(155,1110,46):
    path(pos,655,pos,720,color='#f9f7f0',width=2)
path(-120,720,1080,720,color='#b6b1a6',width=5)
for left,right in [(-110,80),(780,1100)]:
    shadow(left,135,right,635)
    box(left,135,right,635,'#f2efe7','#d1cdc1')
    box(left+6,141,right-6,629,'#e4e1d7','#ccc9bf')
    box(left+8,143,right-14,623,'#efede5')
    for base in [162,395]:
        for pos in range(int(left+10),int(right)-20,10):
            path(pos,base,pos,base+172,color='#e2dfd8',width=.6)
        box(left+6,base+175,right-6,base+181,'#f4f0e9','#d2cec4')
        for index in range(2):
            center=left+64 if left>0 else right-50
            start=base+60+index*38
            box(center-15,start-12,center+19,start+19,'#d2cfc7')
            box(center-17,start-17,center+16,start+16,'#eeebe3','#c5c1b8')
            draw.ellipse(coord(center-12,start-12,center+12,start+12),'#d5d2ca','#c6c2b9',scale)
            for angle in range(0,12):
                path(center,start,center+11*cos(tau*angle/12),start+11*sin(tau*angle/12),color='#edebe5')

def tree(center,top,radius,lightness=0):
    size=round(radius*1.4*scale)
    foliage=Image.new('RGBA',(2*size,2*size))
    painter=ImageDraw.Draw(foliage,'RGBA')
    def daub(xpos,ypos,span,tone,alpha):
        color=tuple(min(255,max(0,round(value))) for value in (tone+lightness-12,tone+lightness,tone+lightness-41+rng.uniform(-10,10)))+(alpha,)
        factor=radius*scale
        painter.ellipse((size+factor*(xpos-span),size+factor*(ypos-span),size+factor*(xpos+span),size+factor*(ypos+span)),color)
    for layer in range(3):
        for cluster in range(21):
            angle=cluster*2.4+rng.random()*.4
            radial=(cluster/21)**.48*(.88-layer*.22)
            xpos=cos(angle)*radial-layer*.065
            ypos=sin(angle)*radial-layer*.065
            size_cluster=rng.uniform(.18,.33)
            shade=143-(xpos+ypos)*23+rng.uniform(-22,19)+layer*9
            daub(xpos,ypos,size_cluster*.89,shade-18,226)
            for dot in range(95):
                offset_x=rng.gauss(0,size_cluster*.48);offset_y=rng.gauss(0,size_cluster*.48)
                intensity=shade-(offset_x+offset_y)*67+rng.gauss(0,17)
                daub(xpos+offset_x,ypos+offset_y,rng.uniform(.012,.081),intensity,rng.randint(160,252))
    alpha=foliage.getchannel('A')
    base=coord(center,top)
    origin=(base[0]-size,base[1]-size)
    canvas.paste(Image.new('RGB',foliage.size,'#706853'),(origin[0]+round(radius*.28*scale),origin[1]+round(radius*.45*scale)),alpha.filter(ImageFilter.GaussianBlur(radius*.12*scale)).point(lambda value:value*.40))
    canvas.paste(foliage,origin,alpha)

for center,top,radius in [(28,88,32),(215,87,30),(342,88,29),(496,86,28),(739,88,30),(858,85,27)]:
    tree(center,top,radius,rng.randrange(-10,19))
shadow(176,131,784,639,15,13)
shadow(176,131,784,639,4,3)
canvas=canvas.resize((2400,1680),Image.Resampling.LANCZOS)
pixels=np.asarray(canvas).astype('float32') + noise.normal(0,1.6,(1680,2400,1))
canvas=Image.fromarray(pixels.clip(0,255).astype('uint8'))
canvas.save('public/floor-plans/properties/birken-lofts/surrounds.webp',quality=84)
