from kit import *
def cumulus(cx,base,w,h,seed,hi,mid,lo,n=70):
    """A heap of puffs, lit from above, flat underneath."""
    r=random.Random(seed); ps=[]
    for i in range(n):
        t=r.uniform(-1,1); top=(1-abs(t)**1.7)*h*(.75+.25*math.sin(t*5+seed)); yy=r.random()**.75*top; rad=(.10+.14*r.random())*w*(.45+.55*(1-abs(t)))*(1-.35*yy/max(h,1)); ps.append((cx+t*w*.5,base-yy-rad*.25,rad))
    ps.sort(key=lambda p:p[1]); g=[]; i=uid("cg"); c=uid("cc")
    for x,y,rad in ps:
        k=min(1,max(0,(base-y)/h)); g.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{rad:.0f}" fill="url(#{i}{int(k*4.99)})"/>')
    mix=lambda a,b,t:"#"+"".join(f"{int(round((1-t)*int(a[j:j+2],16)+t*int(b[j:j+2],16))):02x}" for j in (1,3,5))
    defs="".join(f'<radialGradient id="{i}{k}" cx=".42" cy=".2" r=".85"><stop offset="0" stop-color="{mix(mid,hi,.45+k*.1375)}"/><stop offset=".45" stop-color="{mix(lo,hi,.25+k*.14)}"/><stop offset="1" stop-color="{mix(lo,mid,.15+k*.2)}"/></radialGradient>' for k in range(5))
    return f'<defs>{defs}<linearGradient id="{c}f" x1="0" y1="{base-h*.5}" x2="0" y2="{base+w*.05}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="{c}" maskUnits="userSpaceOnUse" x="{cx-w}" y="{base-h*2}" width="{w*2}" height="{h*3}"><rect x="{cx-w}" y="{base-h*2}" width="{w*2}" height="{h*3}" fill="url(#{c}f)"/></mask></defs><g mask="url(#{c})"><g filter="url(#puff)">{"".join(g)}</g></g>'
PUFF='<filter id="puff" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".016" numOctaves="4" seed="4"/><feDisplacementMap in="SourceGraphic" scale="46" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="1.1"/></filter>'
