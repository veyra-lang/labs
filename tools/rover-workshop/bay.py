"""Build the garage plates from kit.mjs geometry, with Blender 4.5 + NumPy.

Run from the repo root. Usage and render settings are in README.md.
"""
import sys, json, base64
from math import radians as rad, pi, sin, cos
from pathlib import Path
import numpy as np
import bpy
from mathutils import Vector
from functools import lru_cache

kit = json.loads(Path(sys.argv[1]).read_text())
dest = Path(sys.argv[2]).absolute()
dest.mkdir(parents=True,exist_ok=True)
scale, samples = map(int, sys.argv[3:5])
zone = (sys.argv[5:6] or ['home'])[0]
prints=Path(sys.argv[1]).absolute().parent/'prints'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.render.threads_mode='FIXED'
scene.render.threads=6
scene.cycles.samples=samples
scene.cycles.max_bounces=6
scene.cycles.glossy_bounces=3
scene.cycles.diffuse_bounces=2
scene.cycles.use_denoising=True
scene.cycles.sample_clamp_indirect=4
scene.cycles.use_adaptive_sampling=True
scene.cycles.adaptive_threshold=.02
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.view_settings.exposure=-.85
scene.render.image_settings.file_format='JPEG'
scene.render.image_settings.quality=92 if zone=='home' else 89
scene.render.resolution_percentage=scale
world=bpy.data.worlds.new('studio')
world.use_nodes=True
world.node_tree.nodes['Background'].inputs[0].default_value=(.22,.34,.6,1)
world.node_tree.nodes['Background'].inputs[1].default_value=.2
scene.world=world

def rgb(hex):
    return tuple((int(hex[i:i+2],16)/255)**2.2 for i in [0,2,4])
def paint(name,hex,rough=.45,metal=0,lit=0):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    rgba=(*rgb(hex),1.)
    shader.inputs['Base Color'].default_value=rgba
    shader.inputs['Metallic'].default_value=metal
    shader.inputs['Roughness'].default_value=rough
    if lit:
        shader.inputs['Emission Color'].default_value=rgba
        shader.inputs['Emission Strength'].default_value=lit
    return mat

def grain(mat,colors,freq=4,smooth=(.4,.7),strength=.1):
    # World-space poured concrete, powder coat and irregular hardener in the epoxy.
    tree=mat.node_tree
    sh=tree.nodes.get('Principled BSDF')
    geo=tree.nodes.new('ShaderNodeNewGeometry')
    def noise(hz):
        n=tree.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value=hz
        n.inputs['Detail'].default_value=6
        n.inputs['Roughness'].default_value=.67
        tree.links.new(geo.outputs['Position'],n.inputs['Vector'])
        return n.outputs[0]
    def ramp(src,colors):
        n=tree.nodes.new('ShaderNodeValToRGB')
        for el,c,at in zip(n.color_ramp.elements,colors,[.26,.76]):
            el.position=at
            el.color=(*c,1)
        tree.links.new(src,n.inputs[0])
        return n.outputs[0]
    tree.links.new(ramp(noise(freq),map(rgb,colors)),sh.inputs['Base Color'])
    tree.links.new(ramp(noise(23),[(s,s,s) for s in smooth]),sh.inputs['Roughness'])
    bump=tree.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value=strength
    bump.inputs['Distance'].default_value=.003
    tree.links.new(noise(185),bump.inputs['Height'])
    tree.links.new(bump.outputs[0],sh.inputs['Normal'])
    return mat

steel=paint('Aluminium','b0b3b9',.28,.82)
satin=paint('Satin','4e5358',.35,.74)
bronze=paint('Brass','e98d3e',.33,.67)
rubber=paint('Rubber','15171a',.62)
black=paint('Shadow','06090b',.66)
slate=paint('Gunmetal','242932',.33,.43)
dark=paint('Powder','101722',.35,.5)
zinc=paint('Zinc','63676b',.4,.57)
chalk=paint('Badge','eeeae0',.35,.22)
red=paint('Cinnabar','ed4524',.28,.23)
burn=paint('Team orange','ff820f',.32,.35)
lime=paint('Team','dae708',.3,.25)
amber=paint('Road paint','ffb723',.43,.15)
blue=paint('Blue','155bc1',.23,.4)
cyan=paint('Signal','80eaff',.3,.3,4)
power=paint('Tungsten','ff9437',.3,.1,4)
strip=paint('LEDs','e9fbff',.2,0,5)
glass=paint('Glass','ffddab',.3,0,2.4)
epoxy=grain(paint('Floor','52555a',.35,.17),('34363c','55565b'),5,(.135,.315),.105)
wall=grain(paint('Wall','666769'),('484d53','878385'),3,(.58,.85),.22)
wood=grain(paint('Bench','986143'),('64442d','976646'),34)
tread=paint('Anti-slip','222628',.62)
storage=paint('Lockers','294364',.36,.56)

def place(o,xyz,rot=(0,0,0)):
    scene.collection.objects.link(o)
    o.location=xyz
    o.rotation_euler=tuple(map(rad,rot))
    return o

def link(data,xyz,rot,mat):
    o=place(bpy.data.objects.new(data.name,data),xyz,rot)
    if mat:
        if not data.materials:data.materials.append(mat)
        o.material_slots[0].link='OBJECT'
        o.material_slots[0].material=mat
    return o

@lru_cache(None)
def block(w,h,d):
    data=bpy.data.meshes.new('Block')
    data.from_pydata([(x*w*.5,y*h*.5,z*d*.5) for z in [-1,1] for x,y in [(-1,-1),(1,-1),(1,1),(-1,1)]],[],
                 [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
    return data
def box(x,y,z,w,h,d,m,b=.003,rot=(0,0,0)):
    o=link(block(w,h,d),(x,y,z),rot,m)
    if b:
        bevel=o.modifiers.new('Chamfer','BEVEL')
        bevel.width=min(min(w,h,d)*.45,b)
        bevel.segments=3 if b>.01 else 2
        bevel.harden_normals=True
    return o
@lru_cache(None)
def barrel(r,h,n):
    data=bpy.data.meshes.new('Tube')
    pts=[(cos(i*pi*2/n)*r,sin(i*pi*2/n)*r,z) for z in [-h/2,h/2] for i in range(n)]
    data.from_pydata(pts,[],[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]+[tuple(reversed(range(n))),tuple(range(n,n*2))])
    for i in range(n):data.polygons[i].use_smooth=True
    return data
def cyl(x,y,z,r,h,m,rot=(0,0,0),n=24):
    return link(barrel(r,h,n),(x,y,z),rot,m)

def hose(points,r,m,smooth=True):
    data=bpy.data.curves.new('Cable','CURVE')
    data.dimensions='3D'
    data.resolution_u=8
    data.bevel_depth=r
    data.bevel_resolution=3
    s=data.splines.new('BEZIER' if smooth else 'POLY')
    arr=s.bezier_points if smooth else s.points
    arr.add(len(points)-1)
    for point,p in zip(arr,points):
        if smooth:
            point.co=p
            point.handle_left_type=point.handle_right_type='AUTO'
        else:point.co=(*p,1)
    return link(data,(0,0,0),(0,0,0),m)

@lru_cache(None)
def font(path):
    p=Path('/System/Library/Fonts/Supplemental')/path
    if p.is_file():return bpy.data.fonts.load(str(p))
    return bpy.data.fonts[0]

def mark(x,y,z,s,h,m,tilt=.12,rot=(90,0,0),typeface='Impact.ttf'):
    data=bpy.data.curves.new('Mark','FONT')
    data.body=s
    data.font=font(typeface)
    data.align_x='CENTER'
    data.align_y='CENTER'
    data.shear=tilt
    data.size=h
    data.space_character=1.08
    data.extrude=.0005
    return link(data,(x,y,z),rot,m)

def lamp(xyz,target,power,size,col,height=0,kind='AREA'):
    l=bpy.data.lights.new('Shop '+kind,kind)
    l.energy=power
    if kind=='AREA':
        l.shape='RECTANGLE' if height else 'DISK'
        l.size=size
        if height:l.size_y=height
    if kind=='SUN':l.angle=size
    l.color=rgb(col)
    obj=place(bpy.data.objects.new(l.name,l),xyz)
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
    return obj

forge=paint('Rover factory','606060')
t=forge.node_tree
bsdf=t.nodes.get('Principled BSDF')
for name,socket in [('paint','Base Color'),('rough','Roughness'),('metal','Metallic')]:
    attr=t.nodes.new('ShaderNodeAttribute')
    attr.attribute_name=name
    t.links.new(attr.outputs['Color' if name=='paint' else 'Fac'],bsdf.inputs[socket])

def vectors(name,what,channels):
    a=np.frombuffer(base64.b64decode(kit[name][what]),'<f4').reshape((-1,channels))
    if what not in ('normal','points'):return a
    return a[:,[0,2,1]]*[1,-1,1]
@lru_cache(None)
def piece(names):
    verts=[];colors=[];finish=[];normal=[];faces=[]
    off=0
    for key in names:
        pos=vectors(key,'points',3)
        verts.append(pos)
        normal.append(vectors(key,'normal',3))
        colors.append(vectors(key,'colors',3))
        finish.append(vectors(key,'finish',4))
        idx=np.frombuffer(base64.b64decode(kit[key]['indices']),'<u4').reshape((-1,3))
        assert idx.max()<len(pos)
        faces.append(idx+off)
        off+=len(pos)
    v=np.concatenate(verts)
    v-=.5*(v.min(axis=0)+v.max(axis=0))
    mesh=bpy.data.meshes.new(names[0])
    mesh.from_pydata(v.tolist(),[],np.concatenate(faces).tolist())
    mesh.update()
    mesh.shade_smooth()
    mesh.normals_split_custom_set_from_vertices(np.concatenate(normal).tolist())
    colors=np.column_stack([np.concatenate(colors),np.ones(off)])
    base=mesh.color_attributes.new('paint','FLOAT_COLOR','POINT')
    base.data.foreach_set('color',colors.astype(np.float32).ravel())
    for i,attr in enumerate(['rough','metal']):
        a=mesh.attributes.new(attr,'FLOAT','POINT')
        a.data.foreach_set('value',np.concatenate(finish)[:,i].astype(np.float32))
    mesh.materials.append(forge)
    return mesh
def part(names,x,y,z,scale,rot=(0,0,0)):
    o=link(piece(tuple(names.split())),(x,y,z),rot,None)
    o.scale=(scale,)*3
    return o

# Polished concrete, control joints, interrupted lanes and roller gate.
box(0,-4,-.114,18,12,.16,black,0)
for i in range(-5,6):
    for j in range(6):
        box(i*1.33+.17,-j*1.72-.8,-.022,1.328,1.717,.044,epoxy,.002)
for x in [-2.707,.024,2.738]:
    box(x,-4.62,.0006,.054,7.15,.001,amber,.0001)
    box(x+.078,-4.62,.0006,.008,7.15,.001,chalk,0)
    for k in range(22):
        box(x-.055,-1.07-k*.185,.0007,.033,.08,.001,rubber,.0001,(0,0,28))
for x in [-1.95,-.85,.17,1.74,2.7]:
    box(x,-1.38,.0005,.67,.067,.001,amber,0)
for x in [-2.75,2.56]:
    for k in range(3):
        for sign in [-1,1]:box(x+sign*.052,-3.07-.123*k,.0005,.13,.037,.001,chalk,0,(0,0,sign*-34))
mark(-.715,-2.61,.001,'07',.751,amber,.115,(0,0,0))
for x in [-1.76,-1.945,-2.125]:
    box(x,-2.64,.001,.103,.531,.0011,amber,0,(0,0,-17))
box(0,-3,3.4,18,12,.2,slate)
for i in range(-5,6):
    x=i*1.17
    box(x,.08,1.6,1.166,.16,3.25,wall)
    for z in [.34,1.45,2.1]:
        for sign in [-1,1]:
            cyl(x+sign*.47,-.002,z,.012,.008,satin,(90,0,0))
box(0,-.027,.09,16,.07,.18,slate)
for z,h,mat in [(.37,.32,dark),(.57,.022,burn),(.614,.012,slate)]:
    box(0,-.001,z,15,.008,h,mat)
for x in [-4.05,-2.14,-.53,1.52,3.63,4.99]:
    box(x,-.055,1.68,.101,.11,3.36,slate)
    box(x,-.119,1.68,.15,.027,3.36,satin)
    box(x,-.11,.305,.22,.23,.61,dark)
    for z in [.1,.53,1.02,1.94,2.28,2.83]:
        for a in [-.046,.046]:cyl(x+a,-.139,z,.009,.02,steel,(90,0,0),6)
for z in [2.28,2.34,2.39]:
    cyl(0,-.19,z,.018,12,zinc,(0,90,0))
for x in [-4.57,-2.32,-.71,1.36,3.44]:
    for k in range(2):
        y=-.089
        hose([(x-k*.05-.5,y,2.37+k*.07),(x-k*.05,y,2.37+k*.07),(x-k*.05,y,.28)],.014,steel,False)
        for z in [2.23,1.32,.73]:box(x-k*.05,y,z,.044,.04,.023,dark)
    box(x-.028,-.13,.92,.18,.14,.24,zinc,.014)
    cyl(x-.028,-.21,.92,.046,.03,red,(90,0,0))
# Slatted high windows and narrow strip skylights with a sunlit patch on the wall.
for x in [-2.97,-1.3,.3,2,3.7]:
    box(x,-.025,2.787,1.58,.07,.6,glass)
    for z in [2.49,2.52,2.77,3.07]:box(x,-.075,z,1.67,.056,.026,slate)
    for m in [-.8,0,.8]:box(x+m,-.075,2.78,.038,.055,.58,slate)
for x in [-3,-1.2,.85,2.8]:
    box(x,-2.5,3.13,.11,5,.17,slate)
    box(x,-2.5,3.025,.2,5,.035,satin)
# Right industrial bay with vertical frames and open upper section.
for x in [4.43,-5.13]:
    sign=1 if x>0 else -1
    for z in [.2,.44,.84,1.23,1.7,2.11,2.53,2.96]:
        box(x,-2.7,z,.132,5.6,.051,slate)
    for y in [-.02,-.86,-1.7,-2.54,-3.38,-4.22,-5.06]:
        box(x,y,1.62,.14,.042,3.2,dark)
    box(x,-2.7,.36,.09,5.6,.72,wall)
    pane=box(x+sign*.84,-2,1.67,.01,6,3.5,glass)
    pane.visible_shadow=False
    for j in range(12):
        box(x-.05,-2.7,1.04+j*.19,.216,5.6,.045,slate,.002,(0,-5,0))

def peg(x,z,w,h,mat=slate):
    box(x,-.06,z,w,.078,h,mat,.009)
    # horizontal T-slots, bolt grid, lipped steel trim
    for j in range(1,int(h/.054)):
        zz=z-h/2+.054*j
        box(x,-.1005,zz,w-.024,.004,.006,black,.001)
        if j%3==0:
            for k in range(1,int(w/.16)):
                cyl(x-w/2+.16*k,-.105,zz+.019,.006,.012,black,(90,0,0),10)
    for s in [-1,1]:
        box(x+s*w/2,-.101,z,.025,.042,h+.04,satin)
        box(x,-.105,z+s*h/2,w+.035,.04,.028,zinc)
    box(x,-.196,z+h/2,w+.06,.3,.054,slate)
    box(x,-.317,z+h/2-.033,w-.05,.02,.014,strip)
    lamp((x,-.37,z+h/2-.047),(x,-.17,z-.26),11*w,w*.98,'dceaff',.065)

def chest(x,w=1.27,y=-.4,h=.715,m=slate,drawers=6):
    # Roller cabinet, ball bearing drawers, recessed pulls, lock and wheels
    for s in [-1,1]:
        for dy in [-.193,.193]:
            cyl(x+s*(w/2-.084),y+dy,.05,.05,.042,rubber,(90,0,0))
            cyl(x+s*(w/2-.084),y+dy,.05,.02,.049,zinc,(90,0,0))
            box(x+s*(w/2-.084),y+dy,.105,.071,.076,.037,zinc)
    box(x,y,h/2+.111,w,.52,h,dark,.02)
    for r in [-1,1]:
        box(x+r*(w/2-.018),y-.26,h/2+.111,.038,.031,h-.018,m,.007)
    n=(h-.054)/(drawers+1)
    for j in range(drawers):
        d=n*(2 if j==drawers-1 else 1)
        z=h+.085-n*j
        box(x,y-.266,z-d/2,w-.092,.03,d-.009,m,.005)
        box(x,y-.287,z-.017,w-.146,.026,.012,steel,.004)
        box(x,y-.289,z-.03,w-.165,.01,.011,black)
        box(x-w*.34,y-.283,z-.048,.104,.008,.021,slate)
        box(x-w*.34,y-.288,z-.048,.082,.004,.01,zinc)
    cyl(x+w/2-.075,y-.27,h+.099,.011,.02,steel,(90,0,0))
    box(x,y,h+.125,w+.018,.55,.039,satin,.01)
    box(x,y,h+.151,w-.012,.51,.012,rubber)
    return h+.157

def can(x,y,z,m):
    cyl(x,y,z+.088,.031,.176,m)
    cyl(x,y,z+.078,.032,.071,chalk)
    cyl(x,y,z+.183,.03,.018,steel)
    cyl(x,y,z+.201,.012,.018,black)
    for a in [.043,.109]:cyl(x,y,z+a,.033,.007,dark)
def case(x,y,z,w,m):
    box(x,y,z+.09,w,.31,.178,m,.024)
    box(x,y,z+.128,w+.008,.32,.017,dark,.005)
    for i in range(2):
        s=i*2-1
        box(x+s*w*.31,y-.161,z+.121,.043,.02,.068,steel)
        box(x+s*w*.31,y-.175,z+.121,.024,.011,.036,black)
        for a in [-.095,.101]:
            box(x+s*(w*.5-.057),y+a,z+.177,.026,.077,.012,dark)
    box(x,y-.165,z+.091,.134,.046,.034,rubber,.01)
# Foam drawer banks left, headlight bridge, aerial and spare bumper.
def parcel(x,y,z,w,c,number):
    box(x,y,z,w,.124,w*.51,chalk,.042)
    box(x-.018,y-.055,z-.007,w*.87,.037,w*.411,c,.022)
    box(x+w*.428,y-.045,z,.096,.069,w*.51,dark,.028)
    box(x,y,z+w*.239,w+.024,.124,.061,slate,.019)
    box(x,y,z+w*.326,w*.25,.079,.057,dark,.01)
    mark(x,y-.076,z+.006,number,w*.385,dark,.17)
    for k in range(3):box(x-w*.378+.057*k,y-.075,z-.028,.03,.005,w*.258,slate,.001,(0,18,0))
    for dx in [-w*.32,w*.32]:
        box(x+dx,y+.048,z+w*.279,.032,.148,.084,zinc,.01)
        cyl(x+dx,y-.004,z+w*.289,.009,.054,black,(90,0,0))
def rack(x,z,m):
    box(x,-.212,z,.72,.408,.026,m,.006)
    for s in [-1,1]:
        box(x+s*.315,-.125,z-.084,.027,.035,.16,zinc)
        box(x+s*.315,-.251,z-.08,.025,.284,.018,zinc,.003,(28,0,0))
def wheels(base,z,names,d=.435):
    for k,key in enumerate(names):
        x=base+k*d
        cyl(x,-.186,z,.022,.22,zinc,(90,0,0))
        part(key,x,-.257,z,d*4.2,(90,0,k*2-1))
        # aluminium racking hook below the hub
        box(x,-.296,z-d*.453,.053,.359,.024,satin)
        box(x,-.474,z-d*.42,.053,.027,.033,amber)
        box(x,-.125,z-d*.609,.21,.017,.061,dark)
        mark(x,-.137,z-d*.61,key.upper(),.052,chalk)

# A print has a physical backing, a bevelled black section, a narrow metal
# reveal, a separate low-iron glass pane and a printed card with its own UVs.
@lru_cache(None)
def posterMat(kind):
    mat=paint('Studio / '+kind,'eeeeee',.65)
    t=mat.node_tree
    texture=t.nodes.new('ShaderNodeTexImage')
    texture.image=bpy.data.images.load(str(prints/(kind+'.jpg')))
    shader=t.nodes['Principled BSDF']
    t.links.new(texture.outputs[0],shader.inputs['Base Color'])
    # A little reflected room fill keeps the backlit proofs legible.
    shader.inputs['Emission Strength'].default_value=.56
    t.links.new(texture.outputs[0],shader.inputs['Emission Color'])
    return mat
cover=paint('Low iron glass','f5fbff',.036)
p=cover.node_tree.nodes['Principled BSDF']
p.inputs['IOR'].default_value=1.46
p.inputs['Transmission Weight'].default_value=1
anodised=paint('Bevel','181a21',.24,.68)
def poster(kind,x,z,w,y=-.14,brass=False):
    h=w*1.325
    b=.032*w+.006
    rim=bronze if brass else steel
    box(x,y,z,w+3.4*b,.039,h+3.4*b,anodised,.007)
    box(x,y-.021,z,w+1.36*b,.004,h+1.36*b,chalk,.001)
    for side in [-1,1]:
        box(x+side*(w/2+1.14*b),y-.03,z,b*1.12,.048,h+3.4*b,anodised,.005)
        box(x,y-.03,z+side*(h/2+1.14*b),w+1.16*b,.048,b*1.12,anodised,.005)
        box(x+side*(w/2+.664*b),y-.055,z,.004,.006,h+1.328*b,rim,.002)
        box(x,y-.055,z+side*(h/2+.664*b),w+1.328*b,.006,.004,rim,.002)
    plane=bpy.data.meshes.new(kind+' artwork')
    plane.from_pydata([(-w/2,0,-h/2),(w/2,0,-h/2),(w/2,0,h/2),(-w/2,0,h/2)],[],[(0,1,2,3)])
    layer=plane.uv_layers.new(name='Frame')
    for i,uv in enumerate([(0,0),(1,0),(1,1),(0,1)]):
        layer.data[i].uv=uv
    link(plane,(x,y-.024,z),(0,0,0),posterMat(kind))
    pane=box(x,y-.038,z,w+1.18*b,.004,h+1.18*b,cover,.001)
    pane.visible_shadow=False

# Glints of roof windows reflected by the glass only, outside the field of view.
frost=paint('Window reflections','e4f4ff',.25,0,6.0)
for i,x in enumerate([-3.4,-1.2,1.19,3.48]):
    for h in [.015,.175]:
        beam=box(x,-4,2.027+.23*(i%2)+h*1.27,2.178,.025,h*.76,frost,0,(0,-17,0))
        beam.visible_diffuse=beam.visible_shadow=beam.visible_camera=False
        beam.visible_transmission=False
        beam.visible_volume_scatter=False
# Separate service areas seen from the same height as the detailed garage views.
def station(zone):
    palette={
        'wheels':(burn,'WHEELS','ff7318'),
        'body':(lime,'BODYWORK','efff48'),
        'paint':(blue,'STUDIO','66bcff'),
        'engine':(red,'ENGINE','ff5130'),
        'turbo':(storage,'TURBO','36cbff'),
    }
    accent,title,light=palette[zone]
    signal=paint('Light strip',light,.3,.1,2.2)
    # A steel lintel and two LED workshop strips, visible in the glossy floor
    box(0,-.04,1.975,11,.242,.189,slate)
    for xx in [-3.09,-1.42,.338,2.589]:
        box(xx,-.188,1.977,1.02,.092,.149,accent)
        mark(xx,-.239,1.977,title,.142,black if zone in ('body','wheels') else chalk)
    if zone=='paint':
        # A frosted ceiling in the paint area keeps hard sunlight off the swatches.
        box(3.74,-2.51,2.303,.104,4.75,1.844,slate)
        lamp((1.79,-1.625,2.421),(.279,-.317,1.616),58,3.038,'b1d7ff',.136)
    box(0,-.228,1.896,10,.054,.012,signal)
    box(0,-.045,.072,10,.03,.022,signal)
    for x in [-2.41,1.8]:
        lamp((x,-.537,1.919),(x,-.193,.405),23,2.3,light,.048)
    # Side lockers and framed prints, different for each pit crew
    theme={'wheels':('dust','alpine'),'engine':('quay','blueprint'),'turbo':('orbit','neon'),
           'paint':('meadow','arcade'),'body':('comic','quay')}
    pictures=theme[zone]
    steelwork=chest(-3.155,1.48,-.44,.54,slate,4)
    case(-3.51,-.44,steelwork,.513,accent)
    for j in range(3):
        can(-2.818+.085*j,-.444,steelwork,[burn,chalk,blue][j])
    peg(-3.104,1.262,1.738,1.123,dark)
    poster(pictures[0],-3.416,1.276,.728)
    wheels(-2.635,1.619,['road'],.383)
    wheels(-2.635,1.102,['rain'],.383)
    if zone not in ('turbo','paint'):
        peg(-1.382,1.282,1.171,1.083,dark)
        poster(pictures[1],-1.441,1.269,.726,-.152,True)
        case(-1.335,-.407,0,.534,dark)
        case(-1.335,-.407,.192,.544,burn)
        case(-1.335,-.407,.378,.543,dark)
    else:
        z=chest(-1.399,1.149,-.379,.551,storage,5)
        for j in range(9):
            can(-1.893+.123*j,-.391,z,[red,burn,amber,lime,blue,slate,chalk,blue,red][j])
        peg(-1.39,1.38,1.223,.903,slate)
        poster('wave' if zone=='paint' else 'arcade',-1.678,1.38,.497)
        poster('comic' if zone=='paint' else 'neon',-1.107,1.38,.497)
    # Far end: spare slicks and a safety rail on the rolling toolbox
    for j in range(3):
        cyl(3.848,-.54,.032+j*.198,.22,.066,slate)
        part('slick',3.848,-.54,.14+j*.198,2.3,(0,0,j*32))
    if zone=='wheels':
        # Two double height racks of labelled spares and a hydraulic tyre stand
        for m,(x,w,wheelset) in enumerate([(.392,1.729,['road','rain','mud']), (2.51,1.648,['slick','spikes','terrain'])]):
            peg(x,1.137,w,1.369,slate)
            for a in [-1,1]:
                box(x+a*(w/2-.033),-.338,.925,.055,.067,1.837,burn)
                box(x+a*(w/2-.033),-.262,.038,.102,.571,.075,dark)
            d=(w-.122)/3
            wheels(x-d,1.512,wheelset,d)
            wheels(x-d,.846,['mud','road','rain'][::-1] if m else ['terrain','slick','spikes'],d)
            for z in [1.19,.522]:
                box(x,-.464,z,w,.06,.058,burn)
                box(x,-.335,z-.036,w,.531,.02,satin)
            for j in range(7):
                part(wheelset[j%3],x+(j-3)*.218,-.301,.202,1.83,(0,90,0))
        x=-.588
        box(x,-.707,.067,.501,.55,.125,slate,.02)
        cyl(x,-.707,.24,.123,.24,burn)
        cyl(x,-.707,.424,.086,.205,zinc)
        cyl(x,-.707,.557,.268,.044,satin)
        part('mud',x,-.707,.685,2.47,(0,0,-24))
        cyl(x,-.707,.826,.043,.23,steel)
        box(x,-.704,.933,.237,.054,.026,burn)
        part('rain',1.791,-.794,.277,2.542,(98,5,-22))
        part('coil',1.406,-.258,1.243,1.42,(0,0,-26))
    elif zone=='engine':
        # Dedicated compression hoist in front of the live engine rack.
        mats=[red,dark]
        for i,(x,rover,turn) in enumerate([
          (.383,'diesel-engine diesel-pump diesel-stack-left diesel-stack-right diesel-charger-left diesel-charger-right',208),
          (2.522,'engine blower exhaust-left exhaust-right',147)]):
            peg(x,1.225,1.691,1.167,slate)
            z=chest(x,1.685,-.488,.398,mats[i],3)
            box(x,-.48,z+.012,1.723,.682,.029,zinc)
            box(x,-.434,z+.135,.671,.568,.234,slate,.017)
            box(x,-.44,z+.246,.761,.633,.038,rubber,.009)
            box(x,-.734,z+.146,.303,.035,.092,dark)
            mark(x,-.755,z+.146,'DIESEL' if not i else 'V8',.085,chalk)
            part(rover,x,-.453,z+.543,2.709,(0,0,turn))
            for s in [-1,1]:
                box(x+s*.686,-.66,1.111,.072,.071,1.44,red)
                cyl(x+s*.686,-.617,1.039,.021,.664,steel)
                for k in range(6):
                    cyl(x+s*.686,-.694,.969+.1*k,.009,.008,steel,(90,0,0))
                # Hoist chain and shackles
                for k in range(10):
                    cyl(x+s*(.15+k*.006),-.432,1.782-k*.026,.012,.026,satin,(0,-12*s,0),8)
                dx=x+s*.213
                hose([(dx,-.432,1.56),(dx,-.432,1.49),(dx+s*.035,-.432,1.44),
                      (dx+s*.072,-.432,1.45),(dx+s*.078,-.432,1.485)],.012,steel)
                cyl(dx,-.432,1.513,.019,.048,burn)
            box(x,-.562,1.786,1.531,.269,.11,red)
            for k in range(10):
                box(x-.55+k*.12,-.703,1.786,.051,.013,.073,rubber,.001,(0,26,0))
            box(x,-.467,1.726,.252,.128,.096,satin)
            box(x,-.531,1.719,.092,.013,.07,amber)
            for j in [-1,1]:
                can(x+j*.571,-.529,z+.029,[blue,red][i])
                part('coil',x+j*.571,-.178,1.324,1.43,(0,0,70))
        part('petrol-engine petrol-carburettors petrol-exhaust-left petrol-exhaust-right',-1.367,-.389,.781,1.847,(0,0,154))
    elif zone=='turbo':
        # Four real nozzles on machined cradles, copper piping and pressure gauges
        for i,x in enumerate([.38,2.531]):
            peg(x,1.239,1.635,1.18,dark)
            chest(x,1.63,-.426,.523,storage,4)
            for k in range(2):
                xx=x-.372+k*.744
                for s in [-1,1]:
                    hose([(xx+s*.31,-.128,1.523),(xx+s*.302,-.179,1.665),
                      (xx+s*.145,-.173,1.732),(xx+s*.055,-.225,1.53)],.025,bronze)
                rack(xx,.961,satin)
                r=2.027+.323*k+.289*i
                # Braced stands transfer the weight to the steel rack
                cylinder=.067*r
                for sign in [-1,1]:
                    box(xx+sign*cylinder*.65,-.326,1.036,.032,.278,.15,zinc,.004,(0,sign*15,0))
                    box(xx+sign*.157,-.36,.988,.109,.295,.026,satin,.004)
                    cyl(xx+sign*.157,-.428,1.01,.011,.02,bronze,n=8)
                cyl(xx,-.268,1.23,cylinder+.012,.053,steel,(90,0,0))
                cyl(xx,-.324,1.23,cylinder+.002,.081,storage,(90,0,0))
                part('turbine-'+str(i*2+k+1),xx,-.368,1.23,r,(-7,0,-9+k*18))
                cyl(xx,-.191,1.654,.122,.126,steel,(90,0,0))
                cyl(xx,-.259,1.654,.106,.024,chalk,(90,0,0))
                for t in range(8):
                    angle=(t-3.5)*pi/5.87
                    cyl(xx+.082*sin(angle),-.275,1.654+.082*cos(angle),.006,.014,black,(90,0,0),8)
                box(xx+.021,-.286,1.684,.009,.015,.08,red,.001,(0,35,0))
                cyl(xx,-.297,1.654,.019,.011,satin,(90,0,0))
                box(xx,-.462,.901,.34,.056,.109,black)
                mark(xx,-.496,.907,'JET   0'+str(i*2+k+1),.075,cyan)
                for j in range(6):
                    box(xx-.144+j*.058,-.666,.53,.038,.043,.014,signal if j<4 else red)
                box(xx,-.467,.992,.263,.027,.015,cyan)
                lamp((xx-.086,-1.146,1.107),(xx,-.128,1.281),5,.208,'51b5ff')
                lamp((xx-.146,-1.095,1.527),(xx,-.138,1.014),3.8,.288,'ff7b3a')
        for i in [-1,1]:
            cyl(1.462+i*.146,-.571,.451,.116,.863,storage)
            cyl(1.462+i*.146,-.571,.836,.119,.04,steel)
            cyl(1.462+i*.146,-.571,.947,.031,.134,bronze)
            cyl(1.462+i*.146,-.571,1.02,.082,.041,red)
    elif zone=='body':
        for m,x in enumerate([.37,2.514]):
            peg(x,1.147,1.713,1.377,satin)
            chest(x,1.694,-.467,.313,slate,2)
            parcel(x,-.206,1.46,1.145,lime if m else red,'07' if m else '22')
            part('wing',x,-.262,.926,2.19,(16,0,180))
            part('bumper-front',x,-.337,.61,1.501,(-8,0,180))
            for a in [-1,1]:
                box(x+a*.67,-.212,1.369,.034,.232,.651,dark)
                for j in range(3):
                    part('arch-right-1',x+a*.671,-.212,.813+j*.224,1.483,(0,0,43))
        case(.021,-.965,0,.478,slate)
        case(.021,-.965,.179,.471,burn)
        part('lamprack spots',.01,-.954,.44,1.226,(0,0,173))
    elif zone=='paint':
        for m,x in enumerate([.388,2.537]):
            peg(x,1.35,1.697,.956,satin)
            for k,name in enumerate([['neon','dust','orbit'],['arcade','quay','alpine']][m]):
                poster(name,x-.557+k*.557,1.368,.481,-.146)
            chest(x,1.662,-.441,.291,storage,2)
            for h in [.493,.789]:
                box(x,-.238,h,1.69,.391,.032,satin)
                for j in range(14):
                    xx=x-.774+j*.118
                    color=['cc362c','e15b25','ffc927','74b246','137663','168da6','2577da','2434a1','4f3899','a53892','e75189','ece6db','96918e','292628'][j]
                    can(xx,-.274,h+.017,paint('Lacquer',color,.28,.32))
                    if h>.6:
                        box(xx,-.432,h,.106,.014,.038,paint('Sample',color))
                        box(xx,-.449,h,.053,.008,.007,satin)
            box(x,-.746,.447,1.708,.023,.034,signal,.005)
        case(1.445,-.552,0,.56,storage)
        case(1.445,-.552,.185,.558,dark)
        for j in range(4):
            can(1.271+j*.121,-.586,.37,[blue,red,burn,lime][j])

def stationShots(name):
    # Vary depth and direction as the player moves along the rails.
    angles={'turbo':.902,'engine':-1.682,'body':1.551,'wheels':-.782,'paint':.15}
    dx=angles[name]
    scene.render.image_settings.quality=89
    aim={'paint':-.189,'wheels':-.384,'turbo':-.384,'body':-.294,'engine':-.294}[name]
    if 'mobile' not in sys.argv:
        shot('bay-'+name+'-wide',1920,1080,(.21+dx,-6.278,1.078),(.21,0,aim),29.1,1.855)
    if 'wide' not in sys.argv:
        shot('bay-'+name+'-tall',1024,1856,(.437+dx*.54,-5.976,1.019),(.437,0,-1.618),29.56,1.69)

# Workstation scenery switches out together with its lighting.
fixed=set(scene.objects)
peg(-3.09,1.5,1.69,1.44)
parcel(-3.454,-.206,1.886,.763,blue,'31')
poster('wave',-3.471,1.243,.354)
wheels(-2.64,1.86,['mud'],.465)
wheels(-2.64,1.198,['road'],.535)
case(-3.387,-.38,chest(-3.13,1.6,-.427,.611,storage,5),.452,burn)
for i in range(4):can(-2.799+i*.081,-.48,.77,[red,slate,blue,chalk][i])

peg(-1.412,1.577,1.27,1.23,dark)
poster('quay',-1.718,1.566,.502)
wheels(-1.128,1.907,['slick'],.426)
wheels(-1.128,1.336,['terrain'],.426)
for j in range(3):
    # the tyres sit on a retaining stand with intermediate bearing pads
    cyl(-1.737,-.551,.025+.164*j,.204,.047,slate)
    box(-1.737,-.312,.047+.164*j,.075,.476,.03,satin)
    part('rain',-1.737,-.551,.115+.164*j,1.849,(0,0,20*j))
box(-1.737,-.192,.236,.09,.091,.47,satin)
part('spikes',-1.297,-.756,.266,2.37,(84,0,-23))
case(-1.078,-.31,0,.468,dark)
case(-1.078,-.31,.18,.473,burn)

# Race crew dividers under the shelf, labelled trays
for x in [-1.8, -.376, 1.78]:
    for j in range(2):
        box(x,-.153,.54+j*.126,.29,.117,.12,dark)
        box(x,-.223,.54+j*.126,.176,.018,.03,zinc)
def trophy(x,y,z,s):
    cyl(x,y,z+.035*s,.091*s,.07*s,dark)
    box(x,y-.089*s,z+.034*s,.076*s,.009*s,.041*s,bronze)
    mark(x,y-.098*s,z+.034*s,'1',.052*s,dark)
    metal=paint('Medal','ffbf2f',.21,.74)
    cyl(x,y,z+.083*s,.065*s,.018*s,metal)
    cyl(x,y,z+.14*s,.019*s,.114*s,metal)
    for k in range(16):
        cyl(x,y,z+(.186+k*.009)*s,s*(.033+.046*sin(k*.115)),.011*s,metal,n=48)
    for sign in [-1,1]:
        hose([(x+sign*dx*s,y,z+zz*s) for dx,zz in [(.067,.306),(.105,.318),(.084,.248),(.052,.229)]],s*.007,metal)
    cyl(x,y,z+.336*s,s*.083,s*.018,metal,n=48)
    cyl(x,y,z+.346*s,s*.072,s*.005,bronze,n=48)
trophy(-2.99,-.456,.769,.903)
# The central hanging display echoes the Courier's silhouette and paint.
peg(.377,1.537,1.68,1.354)
parcel(.118,-.225,1.721,.949,lime,'07')
part('bumper-front',.082,-.254,1.206,1.952,(-15,0,180))
part('scope',.081,-.286,1.33,1.39,(0,0,180))
poster('neon',.932,1.579,.493,-.141,True)
z=chest(-.137,.736,-.424,.665,red,5)
z=chest(.696,.87,-.424,.665,slate,5)
box(.295,-.429,z+.022,1.769,.585,.047,wood,.009)
case(-.166,-.349,z+.044,.487,dark)
for k,m in enumerate([blue,burn,red,chalk]):can(.703+k*.088,-.523,z+.045,m)
box(.34,-.516,.914,.34,.215,.093,dark,.009)
box(.34,-.561,.92,.302,.154,.101,rubber,.005)
for k in range(7):
    cyl(.218+k*.04,-.527,.989,.016,.054,steel)
    cyl(.218+k*.04,-.527,1.012,.008,.013,black)
# A rolling workbench and a complete extracted motor on an engine stand.
peg(2.531,1.609,1.542,1.204,dark)
wheels(2.063,1.875,['mud','road','rain'],.459)
part('wing',2.552,-.272,1.34,1.839,(10,0,0))
h=chest(2.562,1.66,-.443,.548,storage,4)
box(2.268,-.496,h+.034,.631,.517,.074,slate,.01)
part('engine exhaust-left exhaust-right blower',2.238,-.491,h+.237,1.649,(0,0,155))
for k,m in enumerate([red,slate]):
    can(2.689+k*.085,-.47,h,m)
trophy(3.02,-.534,h,1.09)
case(3.448,-.73,0,.53,dark)
case(3.448,-.73,.18,.53,red)
for k in range(4):
    cyl(3.888,-.546,.045+.275*k,.19,.09,slate)
    part('slick',3.888,-.546,.149+.275*k,2.403,(0,0,20+27*k))
if zone!='home':
    for o in set(scene.objects)-fixed:
        o.hide_render=True
    station(zone)

for x,z in [(1.53,1.35),(-2.14,1.547),(-4.05,1.33),(3.644,1.46)]:
    cyl(x,-.17,z,.106,.134,dark,(90,0,0))
    for j in range(5):
        points=[(x+.133*sin(i*pi/16),-.219-j*.02,z-.081+.213*cos(i*pi/16)) for i in range(33)]
        hose(points,.009,burn if x>1 else rubber)
    hose([(x+.11,-.3,z-.2),(x+.09,-.335,z-.497),(x+.055,-.34,z-.6)],.009,rubber)
    cyl(x+.055,-.34,z-.64,.016,.071,bronze)
# Warm slanting sun and cooler weighted practicals. Shadows come from the real shutters.
lamp((6,-4.35,2.28),(0,0,.4),42,.009,'ffc67d',kind='SUN')
lamp((3.97,-2.1,1.84),(.76,-.41,.43),173,2.9,'ffcd97',1.422)
lamp((-.76,-2.77,3.051),(.12,-.44,.655),110,4,'bad7ff',.558)
lamp((-3.46,-.944,2.6),(-1.89,-.34,.75),109,1.72,'ffb56c',.48)
lamp((.03,-5.22,1.457),(.16,0,.377),21,3.1,'b9c9e8',1.6)
# Two separate camera placements. No car on the floor, the game draws the active build.
def shot(name,w,h,xyz,subject,lens,fstop):
    cam=bpy.data.cameras.new(name)
    cam.sensor_fit='HORIZONTAL' if w>h else 'VERTICAL'
    cam.sensor_width=36
    cam.sensor_height=36
    cam.lens=lens
    eye=place(bpy.data.objects.new(name,cam),xyz)
    eye.rotation_euler=(Vector(subject)-eye.location).to_track_quat('-Z','Y').to_euler()
    cam.dof.use_dof=True
    cam.dof.aperture_fstop=fstop
    cam.dof.focus_distance=(Vector((subject[0],-2.72,0))-eye.location).length
    scene.camera=eye
    scene.render.resolution_x=w
    scene.render.resolution_y=h
    scene.render.filepath=str(dest/(name+'.jpg'))
    bpy.ops.render.render(write_still=True)

if zone=='home':
    if 'mobile' not in sys.argv:
        shot('24-bay',2560,1440,(1.46,-6.5,1.192),(.16,0,.29),30.9,1.6)
    if 'wide' not in sys.argv:
        shot('27-mobile-bay',1440,2610,(1.02,-4.975,1.183),(1.608,0,-.502),30.5,1.6)
else:
    stationShots(zone)
