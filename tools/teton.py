import json
import math
import random
import subprocess
from contextlib import contextmanager
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZIP_DEFLATED, ZipFile

import resvg_py
from PIL import Image


target = Path('var/teton-flats')
drafts = target / 'cad'
scratch = Path('tmp/teton')
for folder in (scratch, drafts, target / 'plans', target / 'levels'):
    folder.mkdir(parents=True, exist_ok=True)

ink = '303937'
detail = '656d68'
white = 'fffefa'
oak = 'eadcc6'
sage = 'b6c5b2'
tile = 'e0e8e5'
linen = 'f9f6ed'
wood = 'c4a47c'
buildings = {'100': (173.5,232,0), '70': (405.5,225,-22), '40': (632,223,22), '10': (866,201,0)}
level_box = (-10,-22,150,100)
site_box = (60,-8,960,640)


class Drawing:
    def __init__(self, name, box, scale=1):
        self.name = name
        self.box = box
        self.scale = scale
        self.scripts = []
        self.pens = []
        self.layer = None
        self.transforms = []

    @contextmanager
    def place(self, left, top, horizontal=1, vertical=1, angle=0):
        cosine = math.cos(math.radians(angle))
        sine = math.sin(math.radians(angle))
        self.transforms.append(lambda column, row: (left + horizontal*column*cosine - vertical*row*sine,
                                                     top + horizontal*column*sine + vertical*row*cosine))
        yield
        self.transforms.pop()

    def transform(self, point):
        for operation in reversed(self.transforms):
            point = operation(*point)
        return point

    def poly(self, points, color=None, stroke=None, weight=.045, layer='Fixtures'):
        if layer != self.layer:
            self.scripts.append(f'-layer\nm\n{layer}\n\n')
            self.layer = layer
        coords = [self.transform(point) for point in points]
        data = ''.join(f'{column/self.scale:.5f},{-row/self.scale:.5f}\n' for column, row in coords)
        self.scripts.append('pline\n' + data + ('c\n' if color else '\n'))
        self.pens.append((color, stroke, weight / self.scale, layer))

    def boxfill(self, left, top, width, height, *pen):
        self.poly([(left,top),(left+width,top),(left+width,top+height),(left,top+height)], *pen)

    def line(self, coords, color=detail, weight=.045, layer='Fixtures'):
        self.poly(list(zip(coords[::2], coords[1::2])), None, color, weight, layer)

    def oval(self, column, row, radius, color, stroke=None, height=None, layer='Fixtures'):
        self.poly([(column + radius*math.cos(step*math.pi/12), row + (height or radius)*math.sin(step*math.pi/12))
                   for step in range(24)], color, stroke, .045, layer)

    def save(self, filename, pixels, overlay=''):
        left, top, width, height = [value / self.scale for value in self.box]
        source = scratch / f'{self.name}.scr'
        source.write_text(''.join(self.scripts))
        plot = scratch / f'{self.name}.svg'
        subprocess.run(['cadcraft-cli', 'run', '--script-file', source, '--save', drafts / f'{self.name}.dxf',
                        '--export', plot, f'--window={left},{-top-height},{left+width},{-top}'],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        lines = ElementTree.parse(plot).getroot().findall('{*}polyline')
        if len(lines) != len(self.pens):
            raise ValueError(f'{self.name}: CADCraft plotted {len(lines)} of {len(self.pens)} polylines')
        shapes = []
        for line, (color, stroke, weight, layer) in zip(lines, self.pens):
            fill = '#' + color if color else 'none'
            pen = f'stroke="#{stroke}" stroke-width="{weight:.5f}"' if stroke else ''
            if layer in ('Walls', 'Storage'):
                pen += ' stroke-linecap="butt"'
            shapes.append(f'<polyline points="{line.get("points")}" fill="{fill}" {pen}/>')
        markup = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
                  f'width="{pixels}" height="{round(pixels*height/width)}" stroke-linejoin="round" stroke-linecap="round">'
                  f'<rect width="100%" height="100%" fill="white"/>{"".join(shapes)}{overlay}</svg>')
        (drafts / f'{self.name}.svg').write_text(markup)
        image = Image.open(BytesIO(resvg_py.svg_to_bytes(svg_string=markup, zoom=1.5))).convert('RGB')
        image = image.resize((pixels,round(pixels*height/width)), Image.Resampling.LANCZOS)
        image.save(target / f'{filename}.webp', quality=95, method=6)
        if filename.startswith('plans/'):
            image.resize((320,320), Image.Resampling.LANCZOS).save(target / f'{filename}-small.webp', quality=93)
        image.thumbnail((1100,850), Image.Resampling.LANCZOS)
        image.save(scratch / f'{self.name}.png')
        print(self.name, len(lines), flush=True)


def wall(drawing, *coords, width=.32):
    drawing.line(coords, ink, width, 'Walls')


def glazing(drawing, left, top, width, vertical=False):
    with drawing.place(left, top, angle=90 if vertical else 0):
        drawing.boxfill(0, -.25, width, .5, 'e3f2f4', ink, .065, 'Windows')
        drawing.line((0,0,width,0), '6c9398', .08, 'Windows')
        for offset in (0, width/2, width):
            drawing.line((offset,-.24,offset,.24),ink,.09,'Windows')


def door(drawing, left, top, angle=0, swing=1, width=2.8):
    with drawing.place(left,top,1,swing,angle):
        drawing.poly([(width*math.cos(step*math.pi/32),width*math.sin(step*math.pi/32)) for step in range(17)],
                     None, '898984', .05, 'Doors')
        drawing.boxfill(-.05,0,.13,width,white,ink,.055,'Doors')


def partition(drawing, left, top, length, openings, vertical=False, thickness=.32):
    with drawing.place(left,top,angle=90 if vertical else 0):
        start = 0
        for hinge, span, swing in openings:
            near, far = sorted((hinge, hinge+span))
            if near > start:
                wall(drawing,start,0,near,0,width=thickness)
            door(drawing,hinge,0,0 if span > 0 else 180,swing,abs(span))
            start = far
        if start < length:
            wall(drawing,start,0,length,0,width=thickness)


def floor_finish(drawing, left, top, width, depth, tiled=False):
    drawing.boxfill(left,top,width,depth,tile if tiled else oak,None,0,'Finishes')
    for index in range(1,math.ceil(width/(1.45 if tiled else .68))):
        column = left + index * (1.45 if tiled else .68)
        drawing.line((column,top,column,top+depth),'c8d4d0' if tiled else 'dfccb3',.021,'Finishes')
    if tiled:
        for index in range(1,math.ceil(depth/1.45)):
            row = top + index*1.45
            drawing.line((left,row,left+width,row),'c8d4d0',.021,'Finishes')


def bath(drawing, width=12):
    floor_finish(drawing,0,0,width,6.5,True)
    drawing.boxfill(.3,.3,2.8,6,white,detail)
    drawing.boxfill(.54,.58,2.32,5.4,'e8eeeb',detail)
    drawing.oval(1.72,1.06,.13,detail)
    drawing.boxfill(3.75,.36,1.46,.63,white,detail)
    drawing.oval(4.48,1.53,.62,white,detail,.86)
    drawing.oval(4.48,1.53,.41,'e9eeeb',detail,.59)
    drawing.boxfill(5.8,.23,width-6,2.1,linen,detail)
    basin(drawing,8.4,1.3)
    partition(drawing,0,6.5,width,[(width-.56,-2.8,1)])


def basin(drawing, column, row):
    drawing.boxfill(column-.86,row-.56,1.72,1.12,'d1dedb',detail)
    drawing.boxfill(column-.7,row-.43,1.4,.86,'e7edec',detail)
    drawing.oval(column,row-.16,.075,detail)
    drawing.line((column,row-.7,column,row-.35),ink,.1)


def kitchen(drawing, island=True, mirrored=False):
    if mirrored:
        with drawing.place(12,0,-1):
            kitchen(drawing,False)
            drawing.boxfill(5.8,.28,2.1,2.04,white)
        island_counter(drawing)
        return
    drawing.boxfill(.12,.2,11.7,2.2,white,detail)
    for column in (1.8,5,7.1,9):
        drawing.line((column,.2,column,2.39))
    drawing.boxfill(2.1,.25,2.55,2.28,'848b89',ink)
    for column in (2.79,3.95):
        for row in (.86,1.89):
            drawing.oval(column,row,.35,'495451','e7edec')
    drawing.boxfill(9.04,.24,2.62,2.93,'c2c8c6',detail)
    drawing.line((9.05,2.78,11.64,2.78))
    if not island:
        basin(drawing,6.47,1.36)
    else:
        island_counter(drawing)


def island_counter(drawing):
    drawing.boxfill(.2,5.96,7.4,3.08,'c6b8a4')
    drawing.boxfill(.06,5.78,7.4,3.08,white,detail,.075)
    basin(drawing,3.9,7.12)
    for column in (1.35,3.8,6.25):
        drawing.oval(column,9.46,.64,wood,detail)
        drawing.oval(column,9.46,.48,oak)


def bed(drawing, left, top, angle=0):
    with drawing.place(left,top,angle=angle):
        drawing.boxfill(-.75,.9,6.8,7.3,'d1c5b0',None,0,'Furniture')
        drawing.boxfill(.13,.14,5.42,7.12,'b8a78f',None,0,'Furniture')
        drawing.boxfill(0,0,5.42,7.12,white,detail,.06,'Furniture')
        for column in (.21,2.83):
            drawing.boxfill(column,.24,2.33,1.3,linen,'a99d8f',.045,'Furniture')
        drawing.boxfill(0,1.85,5.42,5.27,'e6e9e0','a3aa9f',.045,'Furniture')
        drawing.boxfill(0,1.85,5.42,.44,white,'a3aa9f',.035,'Furniture')
        drawing.boxfill(0,5.08,5.42,1.64,'8da195',None,0,'Furniture')
        for column in (-1.72,5.68):
            drawing.boxfill(column,0,1.46,1.45,wood,detail,.04,'Furniture')
            drawing.oval(column+.72,.72,.4,linen,detail,layer='Furniture')


def living(drawing, top):
    with drawing.place(0,top):
        drawing.boxfill(1.6,.2,8.25,8.8,'d6ceba',None,0,'Furniture')
        drawing.boxfill(2,.6,7.45,8,'e6e0d1','b6a995',.04,'Furniture')
        drawing.boxfill(.42,1.16,3.16,7.44,'9da99b',detail,.065,'Furniture')
        for row in (1.52,3.74,5.96):
            drawing.boxfill(1,row,2.56,2.15,sage,detail,.04,'Furniture')
        for row in (1.83,6.27):
            drawing.boxfill(1.22,row,.85,1.48,linen,detail,.04,'Furniture')
        drawing.oval(6.35,4.85,1.55,wood,detail,layer='Furniture')
        drawing.oval(6.35,4.85,1.35,oak,layer='Furniture')
        drawing.oval(6.6,4.6,.42,'73866b',layer='Furniture')
        drawing.boxfill(10.26,1.88,1.4,6.04,wood,detail,.04,'Furniture')
        drawing.boxfill(10.9,2.48,.22,4.84,ink,None,0,'Furniture')


def wardrobe(drawing, left, top, width, height):
    drawing.boxfill(left,top,width,height,'f2e9d8',detail,.045,'Closets')
    upright = width < height
    with drawing.place(left+width if upright else left,top,angle=90 if upright else 0):
        size = max(width,height)
        drawing.line((0,.82,size,.82),'a49b89',.06,'Closets')
        for index in range(1,int(size/.38)):
            offset = index * .38
            drawing.line((offset,.25,offset+.18,1.46),'9d9c89',.068,'Closets')


def laundry(drawing, left, top, angle=0):
    with drawing.place(left,top,angle=angle):
        for offset in (.19,2.95):
            with drawing.place(offset,0):
                drawing.boxfill(.06,.09,2.62,2.56,'c4bbaa',None,0,'Laundry')
                drawing.boxfill(0,0,2.62,2.55,white,detail,.055,'Laundry')
                drawing.oval(1.31,1.1,.87,'c7d3d2',detail,layer='Laundry')
                drawing.oval(1.31,1.1,.67,'859494',layer='Laundry')
                drawing.oval(1.32,1.04,.53,'a6b8b7',layer='Laundry')
                drawing.boxfill(.02,2.12,2.58,.4,'e9ece9',detail,.035,'Laundry')
                drawing.oval(1.3,2.32,.12,white,detail,layer='Laundry')
                drawing.boxfill(1.79,2.24,.55,.16,detail,None,0,'Laundry')
        drawing.boxfill(0,-.11,5.76,.24,wood,'957754',.04,'Overhead')
        for index in range(15):
            column = index*.39
            drawing.line((column,.73,column+.27,.73),'836745',.055,'Overhead')
        for column in (0,5.76):
            drawing.line((column,0,column,.74),'836745',.055,'Overhead')


def short_suite(drawing):
    bath(drawing)
    wall(drawing,0,13,2.1,13)
    wall(drawing,4.75,6.5,4.75,13,8.3,13)
    wardrobe(drawing,.22,6.8,1.7,5.82)
    laundry(drawing,5.1,12.63,-90)
    partition(drawing,12,0,23.15,[(9.65,2.8,1),(15.93,-2.8,-1)],vertical=True)
    bed(drawing,.34,20.8,-90)
    glazing(drawing,5.6,23.15,5.8)


def standard(drawing, kind, upper=True):
    living_start = 24 if kind == 1 else 12
    floor_finish(drawing,0,0,living_start,28)
    floor_finish(drawing,living_start,0,12,23.15)
    drawing.boxfill(living_start,23.15,12,4.85,'e4dfd5',detail,.1,'Decks')
    if upper:
        for index in range(1,18):
            column = living_start + .66 * index
            drawing.line((column,23.15,column,28),'c2bbae',.055,'Decks')
        drawing.boxfill(living_start,28,8.8,4,'e4dfd5',detail,.1,'Decks')
    with drawing.place(living_start,0):
        drawing.boxfill(-3.7,28,3.7,4,linen,None,0,'Storage')
        drawing.line((0,28,-3.7,28,-3.7,32,.14,32),ink,.28,'Storage')
        drawing.boxfill(8.8,23.15,3.2,4.85,linen,None,0,'Storage')
        drawing.line((8.66,28,12,28,12,23.15),ink,.28,'Storage')
        partition(drawing,0,28,4,[(3.6,-2.58,1)],vertical=True,thickness=.28)
        partition(drawing,8.8,23.15,4.85,[(.4,2.62,1)],vertical=True,thickness=.28)
        partition(drawing,0,23.15,4.85,[(4.44,-3.05,-1)],vertical=True,thickness=.5)
    wall(drawing,living_start+.25,28,0,28,0,0,living_start+12,0,living_start+12,23.15,living_start-.25,23.15,width=.5)
    with drawing.place(living_start-12,0):
        kitchen(drawing,mirrored=kind==2)
        living(drawing,14)
        glazing(drawing,.7,28,7.75)
    with drawing.place(living_start+12,0,-1):
        short_suite(drawing)
    if kind == 1:
        bath(drawing)
        partition(drawing,12,0,28,[(9.95,2.8,1)],vertical=True)
        wall(drawing,0,15.08,7.16,15.08)
        partition(drawing,7,6.5,8.58,[(3.45,2.8,1)],vertical=True)
        wardrobe(drawing,.24,6.75,1.72,7.95)
        wardrobe(drawing,2,13.13,4.68,1.72)
        bed(drawing,.35,24,-90)
        glazing(drawing,6.58,28,4.64)
        glazing(drawing,0,16.1,7.8,True)


def duplex(drawing, upper):
    floor_finish(drawing,0,0,12,25.8)
    wall(drawing,12.25,25.8,0,25.8,0,0,12.25,0,width=.5)
    entries = [] if upper else [(6.05,3.06,1),(12.12,-2.36,-1)]
    partition(drawing,12,0,25.8,entries,vertical=True,thickness=.5)
    if upper:
        bath(drawing)
        wall(drawing,0,15.48,.75,15.48,.75,12.4,7.42,12.4,7.42,15.48,6.94,15.48)
        laundry(drawing,1.2,12.75)
        partition(drawing,7.42,14.65,4.58,[(4,-2.82,-1)])
        bed(drawing,.3,23.86,-90)
    else:
        kitchen(drawing,False)
        living(drawing,14.88)
        drawing.boxfill(12,9.39,8,3.13,linen,None,0,'Storage')
        drawing.line((12,12.52,20,12.52,20,9.39),ink,.27,'Storage')
        drawing.line((15.12,9.39,15.12,12.52),ink,.27,'Storage')
        partition(drawing,12,9.39,8.135,[(7.47,-3.03,1)],thickness=.27)
        glazing(drawing,12,2.78,2.6,True)
    drawing.boxfill(.26,6.52,6.96,5.8,'f1e2c7',ink,.14,'Stairs')
    for index in range(1,6):
        column = 2.6 + .76*index
        drawing.line((column,6.56,column,12.24),detail,.056,'Stairs')
    for column,row in ((.27,6.55),(.27,9.44),(.27,12.29),(1.84,6.55),(1.84,12.29)):
        drawing.line((3.36,9.44,column,row),detail,.055,'Stairs')
    wall(drawing,7.2,9.44,3.36,9.44,width=.16)
    wall(drawing,.25,12.4,7.32,12.4,width=.21)
    glazing(drawing,.76,25.8,5.13)


def draw_units():
    for kind, size in ((1,40),(2,36),(3,38)):
        drawing = Drawing(f'type-{kind}', ((36 if kind==1 else 24 if kind==2 else 34)/2-size/2,
                                          (13 if kind==3 else 16)-size/2,size,size))
        if kind == 3:
            duplex(drawing,False)
            with drawing.place(21.5,0):
                duplex(drawing,True)
        else:
            with drawing.place(24 if kind==2 else 0,0,-1 if kind==2 else 1):
                standard(drawing,kind)
        drawing.save(f'plans/type-{kind}',1800)


def draw_levels():
    for floor in (1,2):
        drawing = Drawing(f'level-{floor}', level_box)
        upper = floor == 2
        for vertical in (-1,1):
            with drawing.place(0,28,1,vertical):
                for center in (36,84):
                    with drawing.place(center,0):
                        drawing.boxfill(-7.48,32,14.96,6.1,'eeeae1',detail,.19,'Stairs')
                        drawing.boxfill(-7.48,32,14.96,3.08,'d2d2c9',detail,.1,'Stairs')
                        for index in range(15):
                            column = -7 + index
                            drawing.line((column,32,column,35.05),detail,.094,'Stairs')
                        drawing.line((-7.48,38.1,7.48,38.1),ink,.18,'Stairs')
                for offset,sign,kind in ((0,1,1),(60,-1,2),(60,1,2),(108,-1,2)):
                    with drawing.place(offset,0,sign):
                        standard(drawing,kind,upper)
                with drawing.place(108,2.2):
                    duplex(drawing,upper)
                    if upper:
                        drawing.boxfill(12,2.2,8,10.3,'ccd1cd',detail,.11,'Roof')
                        for offset in (2,4,6):
                            drawing.line((12+offset,2.2,12+offset,12.5),detail,.09,'Roof')
        drawing.boxfill(108,25.8,16,4.4,'e8e8e2',ink,.28,'Mechanical')
        drawing.save(f'levels/{floor}',2880,'''<g fill="#395f50">
            <text x="136" y="8.5" text-anchor="end" font-family="Arial" font-size="3" font-weight="bold" letter-spacing=".25">HOMESTEAD RD</text>
            <path d="M138 7.4h6m-2-2 2 2-2 2" fill="none" stroke="#395f50" stroke-width=".45"/>
        </g>''')


def tree(drawing, column, row, radius, evergreen=False):
    palette = random.choice([('4a6654','627f63','90a773'),('6b814e','91a565','b2bf7d'),
                             ('678260','8da575','adbd89'),('8e884d','b9ab66','dacc89')])
    if evergreen:
        palette = ('32594c','4a705d','749178')
    sides = 24 if evergreen else 16
    points = []
    for index in range(sides):
        angle = (index + random.random()*.32) * 2*math.pi/sides
        length = radius * (random.uniform(.48,.66) if evergreen and index%2 else random.uniform(.82,1.12))
        points.append((length*math.cos(angle),length*math.sin(angle)))
    with drawing.place(column,row):
        for fill,offset,scale in [('a0a37d',.21,1),(palette[0],0,1),(palette[1],-.1,.84),(palette[2],-.21,.54)]:
            drawing.poly([(horizontal*scale+offset*radius,vertical*scale+offset*radius) for horizontal,vertical in points],
                         fill,None,0,'Planting')


def building(drawing):
    footprint = [(-50,-100),(50,-100),(50,-60),(71,-60),(71,-20),(50,-20),(50,20),(71,20),
                 (71,60),(50,60),(50,100),(4,100),(4,106),(-4,106),(-4,100),(-50,100),
                 (-50,60),(-71,60),(-71,20),(-50,20),(-50,-20),(-71,-20),(-71,-60),(-50,-60)]
    drawing.poly([(column*1.13,row*1.08) for column,row in footprint],'c4b59b',None,0,'Planting')
    for side in (-1,1):
        for row in (-90,-81,-72,-12,-3,6,15,70,79,88,96):
            tree(drawing,side*random.uniform(55,61),row,random.uniform(4,6.5))
        for row in (-40,40):
            drawing.boxfill(side*56,row-20,side*28,40,'e1ddd0',None,0,'Walks')
            for index in range(-5,6):
                drawing.line((side*68,row+index*2.6,side*80,row+index*2.6),'988f7c',.85,'Stairs')
        tree(drawing,side*36,107,8)
        drawing.boxfill(side*8,97,side*29,14,'e8e2d5',None,0,'Walks')
    drawing.poly([(column+5,row+7) for column,row in footprint],'98977d',None,0,'Shadow')
    drawing.poly(footprint,'f9f4e9','525854',1.35,'Buildings')
    for side in (-1,1):
        with drawing.place(0,0,side,1):
            drawing.boxfill(0,-98,48,196,'586669' if side==1 else '7b8785',None,0,'Roof')
            for row in range(-94,98,6):
                drawing.line((0,row,48,row),'8a9390' if side==1 else 'aab1a9',.5,'Roof')
            for row in (-40,40):
                drawing.poly([(27,row),(47,row-20),(69,row-20),(69,row+20),(47,row+20)],'404c4c',None,0,'Roof')
                for sign in (-1,1):
                    drawing.poly([(29,row),(48,row+sign*18),(69,row+sign*18),(69,row)],
                                 '738181' if sign==-1 else '546163',None,0,'Roof')
                drawing.line((28,row,69,row),'d8d5c6',1,'Roof')
            drawing.boxfill(6,98,29,8,'515c5b','f5f3eb',1,'Roof')
    drawing.line((0,-98,0,99),'e1dfd4',1.3,'Roof')


def draw_site():
    random.seed(2304)
    drawing = Drawing('landscape', site_box,5/3)
    drawing.boxfill(60,-8,960,640,'e1e4cf',None,0,'Site')
    drawing.boxfill(83,66,861,455,'cbd7ae',None,0,'Site')
    for offset in range(86,933,24):
        drawing.boxfill(offset,70,12,288,'cedab1',None,0,'Turf')
    drawing.poly([(93,75),(719,68),(704,113),(568,128),(454,145),(421,102),(366,102),(275,147),(215,106),(95,106)],
                 'bcc58c',None,0,'Beds')
    drawing.poly([(99,84),(567,84),(557,101),(480,105),(440,93),(352,94),(297,116),(258,116),(231,98),(99,97)],
                 'b5a17f',None,0,'Beds')
    drawing.poly([(717,72),(917,67),(912,104),(797,101),(790,128),(717,126)],'bbc68e',None,0,'Beds')
    for side in (277,741):
        drawing.boxfill(side,297,59,54,'bdc68c',None,0,'Beds')
    walks = [(91,366,932,362),(97,221,97,366),(175,333,175,366),(245,191,276,191,276,239,302,316,302,362),
             (246,279,289,279),(276,240,321,221),(299,310,352,288),(440,308,440,365),(520,364,520,314),
             (429,142,481,267,520,314,559,222,589,148),(456,201,520,177,571,198),(602,323,602,365),
             (741,363,741,296,770,221,770,163,812,163),(735,223,769,235),(711,276,748,290),
             (762,256,800,256),(869,310,869,366),(929,128,929,366)]
    for route in walks:
        drawing.line(route,'a3aa90',10,'Walks')
        drawing.line(route,'eee9d9',8,'Walks')
    drawing.oval(520,177,15,'d6c7aa','93856d',layer='Plaza')
    drawing.oval(520,177,11,'efe7d6',layer='Plaza')
    drawing.oval(520,177,5,'96826b',layer='Plaza')
    drawing.oval(520,177,3,'493c33',layer='Plaza')
    drawing.line((461,152,521,304,582,152),'ede7d6',8,'Walks')
    for offset in range(0,29):
        tree(drawing,98+offset*29.2,random.uniform(70,82),random.uniform(8,15),offset%3==0)
    for column in (95,932):
        for row in range(94,165,15):
            tree(drawing,column,row,9,True)
    for column,row in ((281,174),(299,194),(261,133),(501,109),(536,107),(631,89),(745,146),(734,131),(757,306),(326,339),(270,308)):
        tree(drawing,column,row,9)
    for column,row,angle in buildings.values():
        with drawing.place(column,row,angle=angle):
            building(drawing)
    drawing.boxfill(85,370,850,45,'cdbda2',None,0,'Beds')
    drawing.boxfill(85,409,915,107,'b8b8b0',None,0,'Paving')
    drawing.boxfill(962,-8,58,640,'b8b8b0',None,0,'Paving')
    drawing.boxfill(945,-8,11,416,'f6f1e6',None,0,'Walks')
    drawing.boxfill(945,516,11,116,'f6f1e6',None,0,'Walks')
    drawing.boxfill(85,518,871,9,'f6f1e6',None,0,'Walks')
    drawing.line((84,443,957,443),'c7c6be',1,'Paving')
    drawing.line((84,481,957,481),'c7c6be',1,'Paving')
    for column in range(110,935,15):
        drawing.line((column,409,column,442),'f7f5ec',1.15,'Parking')
        drawing.line((column,482,column,516),'f7f5ec',1.15,'Parking')
    for column in (93,281,493,736):
        drawing.boxfill(column,368,32,75,'edeadd',None,0,'Walks')
        for row in range(376,436,8):
            drawing.line((column+1,row+6,column+31,row-2),'d8d5c9',2,'Walks')
    for column in (332,530,725,927):
        for row in (408,481):
            drawing.boxfill(column-8,row,16,35,'cbb999',white,.8,'Parking')
            tree(drawing,column,row+17,13)
    with drawing.place(139,394,angle=30):
        drawing.boxfill(0,0,43,27,'7e8580',white,2,'Service')
        drawing.boxfill(3,3,37,20,'67716c',None,0,'Service')
    for start, end in ((130,277),(316,487),(531,732),(769,923)):
        for column in range(start,end,10):
            tree(drawing,column,random.uniform(377,390),random.uniform(3,6))
        for column in range(start+16,end,42):
            tree(drawing,column,382,14)
    for column in range(145,918,27):
        tree(drawing,column,539+random.uniform(-4,4),random.uniform(9,13),True)
    for column in range(990,1000,15):
        for row in range(-6,635,24):
            if row < 118 or row > 358:
                drawing.line((column,row,column,row+11),'ebe7dc',1.2,'Roads')
    drawing.poly([(93,38),(99,12),(105,38),(99,32)],ink,None,0,'North')
    drawing.poly([(99,12),(105,38),(99,32)],white,ink,.6,'North')
    drawing.save('site',2880,'''<g transform="scale(.6)" fill="#36443d" font-family="Arial" text-anchor="middle" font-weight="bold">
        <text x="39" y="60" font-size="13">N</text>
        <text x="468" y="477" font-size="18" letter-spacing="4">HOMESTEAD RD</text>
        <text transform="translate(936 246) rotate(-90)" font-size="17" letter-spacing="4">BASELINE RD</text></g>''')


def positions():
    outlines = {1: {}, 2: {}}
    entries = {}
    two_bed = [(0,0),(36,0),(36,23.15),(24,23.15),(24,28),(0,28)]
    one_bed = [(36,0),(60,0),(60,28),(48,28),(48,23.15),(36,23.15)]
    end = [(108,2.2),(120,2.2),(120,28),(108,28)]
    suite = [two_bed, one_bed, [(120-column,row) for column,row in one_bed],
             [(48+column,row) for column,row in one_bed], end]
    for floor in outlines:
        for side in (-1,1):
            for index, shape in enumerate(suite):
                kind = (1,2,2,2,3)[index]
                split = kind == 3
                slot = str(100 * (1 if split else floor) + (index+1 if side == 1 else 10-index))
                outlines[floor][slot] = [[round((column-level_box[0])*960/level_box[2]),
                                          round((28+side*row-level_box[1])*640/level_box[3])] for column,row in shape]
                if split and floor == 2:
                    continue
                entries[slot] = dict(slot=slot, floor=floor, plan=f'type-{kind}', beds=2 if kind == 1 else 1,
                                     baths=2 if kind == 1 else 1, area={1:980,2:640,3:622}[kind], duplex=split, visible=True)
    ground_clockwise = ('105','104','103','102','101','110','109','108','107','106')
    upper_clockwise = ('204','203','202','201','210','209','208','207')
    inventory = []
    for address in buildings:
        for slot in ground_clockwise + upper_clockwise:
            inventory.append(dict(building=address, number=str(len(inventory)+1), **entries[slot]))
    return outlines, inventory


def package():
    footprints = {}
    for address, (left,top,angle) in buildings.items():
        cosine, sine = math.cos(math.radians(angle)), math.sin(math.radians(angle))
        footprints[address] = [[round(left-site_box[0]+column*cosine-row*sine),
                                round(top-site_box[1]+column*sine+row*cosine)]
                               for column,row in ((-50,-100),(50,-100),(50,100),(-50,100))]
    outlines, units = positions()
    data = dict(buildings=footprints, floorCount=2, outlines=outlines, units=units,
                accent='#5a705a', palette={'accent-hover': '#4a5d4a', 'paper': '#f1efec', 'ink': '#17171a',
                                           'line': '#e2ddd4', 'beds-1': '#' + sage, 'beds-2': '#bfa37c'},
                plans={'type-1': 'Type 1', 'type-2': 'Type 2', 'type-3': 'Type 3 · Duplex'})
    (target/'setup.json').write_text(json.dumps(data,indent=2)+'\n')
    with ZipFile(target.with_name('teton-flats-marketing.zip'),'w',ZIP_DEFLATED) as archive:
        for pattern in ('cad/*.dxf','cad/*.svg','site.webp','logo.webp','levels/*.webp','plans/*.webp','setup.json'):
            for path in sorted(target.glob(pattern)):
                archive.write(path, path.relative_to(target.parent))


if __name__ == '__main__':
    draw_units()
    draw_levels()
    draw_site()
    package()
