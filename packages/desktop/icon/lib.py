import bpy,math,sys
from mathutils import Vector
from math import sin,cos,pi,radians as rad
def reset(samples=48,res=512):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.device='CPU';s.cycles.samples=samples;s.cycles.use_denoising=True
    s.render.resolution_x=s.render.resolution_y=res;s.view_settings.view_transform='AgX';s.view_settings.look='AgX - Medium High Contrast'
    w=bpy.data.worlds.new('w');s.world=w;w.use_nodes=True;return s
def world(c,st):
    n=bpy.context.scene.world.node_tree.nodes['Background'];n.inputs[0].default_value=(*c,1);n.inputs[1].default_value=st
def hx(h):
    h=h.lstrip('#');return tuple(((int(h[i:i+2],16)/255)/12.92 if int(h[i:i+2],16)/255<=.04045 else ((int(h[i:i+2],16)/255+.055)/1.055)**2.4) for i in (0,2,4))
def mat(c,rough=.5,metal=0,emit=0,ecol=None,coat=0,bump=None,wood=None,trans=0,sss=0,stripes=None):
    m=bpy.data.materials.new('m');m.use_nodes=True;t=m.node_tree;b=t.nodes['Principled BSDF']
    c=hx(c);b.inputs['Base Color'].default_value=(*c,1);b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal
    b.inputs['Coat Weight'].default_value=coat;b.inputs['Transmission Weight'].default_value=trans;b.inputs['Subsurface Weight'].default_value=sss
    if emit: b.inputs['Emission Color'].default_value=(*(hx(ecol) if ecol else c),1);b.inputs['Emission Strength'].default_value=emit
    co=t.nodes.new('ShaderNodeTexCoord')
    def bumpin(h,st,d=.02):
        bm=t.nodes.new('ShaderNodeBump');bm.inputs['Strength'].default_value=st;bm.inputs['Distance'].default_value=d;t.links.new(h,bm.inputs['Height']);t.links.new(bm.outputs[0],b.inputs['Normal'])
    def ramp(f,a,bb):
        r=t.nodes.new('ShaderNodeValToRGB');r.color_ramp.elements[0].color=(*hx(a),1);r.color_ramp.elements[1].color=(*hx(bb),1);t.links.new(f,r.inputs[0]);t.links.new(r.outputs[0],b.inputs['Base Color']);return r
    if bump: # leather grain: (scale,strength)
        v=t.nodes.new('ShaderNodeTexVoronoi');v.inputs['Scale'].default_value=bump[0];t.links.new(co.outputs['Object'],v.inputs['Vector']);bumpin(v.outputs['Distance'],bump[1])
    if wood: # (dark,light,(sx,sy,sz))
        mp=t.nodes.new('ShaderNodeMapping');mp.inputs['Scale'].default_value=wood[2];n=t.nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=3;n.inputs['Detail'].default_value=6;n.inputs['Distortion'].default_value=.6
        t.links.new(co.outputs['Object'],mp.inputs[0]);t.links.new(mp.outputs[0],n.inputs['Vector']);r=ramp(n.outputs['Fac'],wood[0],wood[1]);r.color_ramp.elements[0].position=.35;r.color_ramp.elements[1].position=.68;bumpin(n.outputs['Fac'],.25)
    if stripes: # page edges: (axis, scale, dark, light)
        sx=t.nodes.new('ShaderNodeSeparateXYZ');t.links.new(co.outputs['Object'],sx.inputs[0]);mu=t.nodes.new('ShaderNodeMath');mu.operation='MULTIPLY';mu.inputs[1].default_value=stripes[1];t.links.new(sx.outputs[stripes[0]],mu.inputs[0]);si=t.nodes.new('ShaderNodeMath');si.operation='SINE';t.links.new(mu.outputs[0],si.inputs[0]);ma=t.nodes.new('ShaderNodeMapRange');ma.inputs[1].default_value=-1;t.links.new(si.outputs[0],ma.inputs[0]);ramp(ma.outputs[0],stripes[2],stripes[3])
    return m
def add(o,m=None,smooth=False,bevel=0,seg=4,parent=None):
    if o.name not in bpy.context.scene.collection.objects: bpy.context.scene.collection.objects.link(o)
    if m:o.data.materials.append(m)
    if smooth and o.type=='MESH':
        for p in o.data.polygons:p.use_smooth=True
    if bevel:
        b=o.modifiers.new('b','BEVEL');b.width=bevel;b.segments=seg;b.limit_method='ANGLE'
        if o.type=='MESH':
            for p in o.data.polygons:p.use_smooth=True
            w=o.modifiers.new('w','WEIGHTED_NORMAL')
    if parent:o.parent=parent
    return o
def mesh(vs,fs,m=None,**k):
    me=bpy.data.meshes.new('x');me.from_pydata(vs,[],fs);me.update();return add(bpy.data.objects.new('x',me),m,**k)
def box(c,s,m,bevel=.02,rot=None,**k):
    x,y,z=[a/2 for a in s];vs=[(a*x,b*y,d*z) for a in(-1,1) for b in(-1,1) for d in(-1,1)]
    o=mesh(vs,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],m,bevel=bevel,**k);o.location=c
    if rot:o.rotation_euler=rot
    return o
def plate(polys,depth,m,bevel=.01,loc=(0,0,0),rot=(pi/2,0,0),**k): # outlines in XZ plane, thick in Y; further outlines are holes
    c=bpy.data.curves.new('c','CURVE');c.dimensions='2D';c.fill_mode='BOTH';c.extrude=depth/2;c.bevel_depth=bevel;c.bevel_resolution=3
    for p in polys:
        s=c.splines.new('POLY');s.points.add(len(p)-1);s.use_cyclic_u=True
        for i,q in enumerate(p):s.points[i].co=(q[0],q[1],0,1)
    o=add(bpy.data.objects.new('c',c),m,**k);o.location=loc;o.rotation_euler=rot;return o
def tube(pts,r,m,cyc=False,loc=(0,0,0),rot=(0,0,0),**k):
    c=bpy.data.curves.new('t','CURVE');c.dimensions='3D';c.bevel_depth=r;c.bevel_resolution=6;c.use_fill_caps=True;s=c.splines.new('POLY');s.points.add(len(pts)-1);s.use_cyclic_u=cyc
    for i,q in enumerate(pts):s.points[i].co=(*q,1)
    o=add(bpy.data.objects.new('t',c),m,**k);o.location=loc;o.rotation_euler=rot;return o
def lathe(prof,m,loc=(0,0,0),n=72,**k):
    vs=[];fs=[];L=len(prof)
    for i in range(n):
        a=2*pi*i/n
        for r,z in prof:vs.append((r*cos(a),r*sin(a),z))
    for i in range(n):
        for j in range(L-1):fs.append((i*L+j,((i+1)%n)*L+j,((i+1)%n)*L+j+1,i*L+j+1))
    o=mesh(vs,fs,m,smooth=True,**k);o.location=loc;return o
def arch(w,h,x=0,z=0,n=24): # bottom centre x,z
    r=w/2;return [(x-r,z),(x+r,z)]+[(x+r*cos(pi*i/n),z+h-r+r*sin(pi*i/n)) for i in range(n+1)]
def rect(x0,z0,x1,z1,r=0,n=8):
    if not r:return [(x0,z0),(x1,z0),(x1,z1),(x0,z1)]
    o=[]
    for cx,cz,a in((x1-r,z0+r,-pi/2),(x1-r,z1-r,0),(x0+r,z1-r,pi/2),(x0+r,z0+r,pi)):
        o+=[(cx+r*cos(a+pi/2*i/n),cz+r*sin(a+pi/2*i/n)) for i in range(n+1)]
    return o
def light(kind,loc,to,power,col,size=1):
    l=bpy.data.lights.new('l',kind);l.energy=power;l.color=hx(col)
    if kind=='AREA':l.size=size
    elif kind=='POINT':l.shadow_soft_size=size
    elif kind=='SPOT':l.shadow_soft_size=size;l.spot_size=rad(110);l.spot_blend=.8
    o=bpy.data.objects.new('l',l);bpy.context.scene.collection.objects.link(o);o.location=loc;o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler();return o
def cam(loc,to,lens=70):
    c=bpy.data.cameras.new('c');c.lens=lens;o=bpy.data.objects.new('c',c);bpy.context.scene.collection.objects.link(o);o.location=loc;o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler();bpy.context.scene.camera=o
def render(p):
    bpy.context.scene.render.filepath=p;bpy.ops.render.render(write_still=True)
