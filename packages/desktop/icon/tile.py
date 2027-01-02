import sys
from PIL import Image,ImageDraw,ImageFilter,ImageChops
# The render, cut to the Mac icon shape (824 of 1024, rounded), with a thin light edge at the top and a soft shadow.
src,out=sys.argv[1:3];S=1024;K=2
im=Image.open(src).convert('RGB').resize((824,824),Image.LANCZOS)
def rr(sz,box,r):
    m=Image.new('L',(sz*K,sz*K),0);ImageDraw.Draw(m).rounded_rectangle([b*K for b in box],r*K,fill=255);return m.resize((sz,sz),Image.LANCZOS)
m=rr(824,(0,0,823.5,823.5),186);inn=rr(824,(4,4,819.5,819.5),182)
edge=ImageChops.subtract(m,inn);g=Image.linear_gradient('L').resize((824,824));g=g.point(lambda v:int(110-90*v/255));edge=ImageChops.multiply(edge,g)
im.paste((255,240,215),(0,0),edge)
c=Image.new('RGBA',(S,S),(0,0,0,0));sh=Image.new('L',(S,S),0);sh.paste(m.point(lambda v:int(v*.32)),(100,110));sh=sh.filter(ImageFilter.GaussianBlur(14))
c=Image.composite(Image.new('RGBA',(S,S),(0,0,0,255)),c,Image.new('L',(S,S),0));c.putalpha(sh);t=Image.new('RGBA',(S,S),(0,0,0,0));t.paste(im,(100,100),m);c=Image.alpha_composite(c,t);c.save(out)
