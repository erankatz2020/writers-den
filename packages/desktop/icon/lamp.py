# The app's icon, drawn in Blender: see README.md beside this file.
from lib import *
res=int(sys.argv[1]) if len(sys.argv)>1 else 384
reset(64,res);world(hx('#3a2a22'),.4)
brass=mat('#d9a044',.22,1);glass=mat('#0f6b47',.12,coat=1,emit=.75,ecol='#1fb06e');
# the glass glows where the bulb is near: bright at the rim, deep green at the top
t=glass.node_tree;b=t.nodes['Principled BSDF'];co=t.nodes.new('ShaderNodeTexCoord');sx=t.nodes.new('ShaderNodeSeparateXYZ');mr=t.nodes.new('ShaderNodeMapRange');rp=t.nodes.new('ShaderNodeValToRGB')
mr.inputs[1].default_value=1.72;mr.inputs[2].default_value=2.32;e=rp.color_ramp.elements;e[0].color=(*hx('#5fe08a'),1);e[1].position=.95;e[1].color=(*hx('#0a5a3a'),1);m1=e.new(.28);m1.color=(*hx('#1fbf76'),1)
t.links.new(co.outputs['Object'],sx.inputs[0]);t.links.new(sx.outputs[2],mr.inputs[0]);t.links.new(mr.outputs[0],rp.inputs[0]);t.links.new(rp.outputs[0],b.inputs['Emission Color'])
inner=mat('#fff0cf',.5,emit=3,ecol='#ffd48a')
desk=mat('#4a2b18',.35,coat=.4,wood=('#3a1f10','#7d4b28',(.6,6,6)));paper=mat('#f8ebcd',.75);edge=mat('#f3e4c4',.7,stripes=(2,190,'#c9ad7e','#fbf0d8'));ink=mat('#6a5138',.8);lea=mat('#8a2f1d',.42,coat=.3,bump=(30,.25))
mesh([(-9,-9,0),(9,-9,0),(9,9,0),(-9,9,0)],[(0,1,2,3)],desk)
bk=mat('#6b4327',1,wood=('#2e1a10','#50301c',(6,1,.8)));mesh([(-20,3.2,-1),(20,3.2,-1),(20,3.2,20),(-20,3.2,20)],[(0,1,2,3)],bk)
# lamp: foot, stem, shade
ly=.75
lathe([(0,.16),(.1,.16),(.14,.13),(.5,.1),(.56,.06),(.56,0),(0,0)],brass,(0,ly,0))
lathe([(0,0),(.085,0),(.07,.28),(.14,.36),(.07,.44),(.062,1.7),(.12,1.76),(.06,1.82),(.06,2.15),(0,2.15)],brass,(0,ly,.14))
R,X=.62,1.45;nu,nv=28,56
def shade(R,X,m,z0=1.72,off=0):
    vs=[];fs=[]
    for j in range(nv+1):
        t=-1+2*j/nv;x=X*sin(t*pi/2);k=max(1-abs(x/X)**5,0)**(1/2.6)
        for i in range(nu+1):
            a=pi*i/nu;vs.append((x,ly-.25-R*cos(a)*(.35+.65*k),z0+R*sin(a)*k*.95))
    for j in range(nv):
        for i in range(nu):
            a=j*(nu+1)+i;fs.append((a,a+nu+1,a+nu+2,a+1))
    return mesh(vs,fs,m,smooth=True)
shade(R,X,glass);shade(R-.03,X-.03,inner)
tube([(x,ly-.25-R*(.35+.65*max(1-abs(x/X)**5,0)**(1/2.6)),1.72) for x in [X*sin((-1+2*j/nv)*pi/2) for j in range(nv+1)]],.045,brass)
lathe([(0,0),(.11,0),(.11,.04),(.05,.08),(.07,.14),(0,.2)],brass,(0,ly-.25,1.72+R*.95))
tube([(.55,ly-.5,1.75),(.55,ly-.5,1.2)],.012,brass);lathe([(0,-.08),(.06,-.05),(.07,0),(.045,.07),(0,.09)],brass,(.55,ly-.5,1.15))
# open book
bw,bd=1.5,1.9;by=-.95
z=lambda x:.1+.2*(1-(1-min(abs(x)/.38,1))**2)**.5*1-.10*max(abs(x)-.38,0)/1.1
n=40
for s in(-1,1):
    vs=[];fs=[]
    for i in range(n+1):
        x=s*bw*i/n
        vs+=[(x,by-bd/2,z(x)),(x,by+bd/2,z(x)),(x,by-bd/2,.07),(x,by+bd/2,.07)]
    top=[];side=[]
    for i in range(n):
        a=4*i;top.append((a,a+4,a+5,a+1));side+=[(a,a+2,a+6,a+4),(a+1,a+5,a+7,a+3)]
    a=4*n;side.append((a,a+2,a+3,a+1))
    mesh(vs,top,paper,smooth=True);mesh(vs,side,edge)
    for k in range(9):
        y=by+bd/2-.3-k*.165;x0,x1=.2,bw-.18-(.5 if k in(3,8) else 0)
        xs=[s*(x0+(x1-x0)*i/20) for i in range(21)];v=[];f=[]
        if s<0: xs=[-(bw-.18)+(x1-x0)*i/20 for i in range(21)]
        for i,x in enumerate(xs):
            v+=[(x,y-.022,z(x)+.004),(x,y+.022,z(x)+.004)]
            if i:f.append((2*i-2,2*i,2*i+1,2*i-1))
        mesh(v,f,ink)
box((0,by,.035),(bw*2+.16,bd+.16,.06),lea,.025)
light('AREA',(0,ly-.25,1.7),(0,by,0),95,'#ffc677',1.1)
light('AREA',(-1.2,-3.2,5.2),(0,ly,2.2),60,'#fff1d6',1.2)
light('AREA',(-4,-6,5),(0,0,1.3),330,'#ffdcb0',2.5);light('AREA',(4.5,-1,4.5),(0,0,1.5),150,'#9fc0e8',2)
light('POINT',(0,ly+.6,1.5),(0,0,0),120,'#ffb35c',.4)
cam((0,-10.5,4.0),(0,-.2,1.13),99)
render(sys.argv[2] if len(sys.argv)>2 else 'lamp.png')
