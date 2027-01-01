from kit import *
W,H=2400,1500
y,x=np.mgrid[0:H,0:W]; u=x/W; v=y/H
n1=noise(W,H,3.3,5); n2=noise(W,H,3.0,6); n3=noise(W,H,2.0,7); wash=warp(n1,n2,n1,300)
rgb=ramp(np.clip(v*1.05+(wash-.5)*.45,0,1),[(0,"#0b0405"),(.3,"#240609"),(.6,"#5c0c10"),(.85,"#8e1a16"),(1,"#5a0d0f")])
cx,cy,R=1480,640,500
d=np.hypot(x-cx,y-cy)+(n3-.5)*10
sun=ramp(np.clip((y-cy+R)/(2*R)+(wash-.5)*.3,0,1),[(0,"#ff5a33"),(.5,"#e7301f"),(1,"#a5130f")])
glow=np.exp(-np.clip(d-R,0,None)/170); rgb=1-(1-rgb)*(1-hexc("#d8301c")*glow[...,None]*.55)
m=(smooth(R+2,R-3,d)*(1-.22*smooth(.6,.9,wash)))[...,None]; rgb=rgb*(1-m)+sun*m
def ridge(base,amp,seed,beta=2.1):
    r=np.random.default_rng(seed); f=np.fft.rfftfreq(W)*W; f[0]=1
    s=np.fft.irfft((r.standard_normal(len(f))+1j*r.standard_normal(len(f)))*f**(-beta/2-.5),W); s=(s-s.min())/(s.max()-s.min()); return base-amp*s
for base,amp,seed,col,mist in [(1020,330,3,"#6e1213",.75),(1150,300,14,"#430a0d",.7),(1290,260,31,"#22060a",.55)]:
    top=ridge(base,amp,seed)[None,:]; mk=smooth(-1.5,1.5,y-top); fade=np.exp(-np.clip(y-top,0,None)/190)
    c=hexc(col)[None,None]*(.75+.35*n3[...,None]); fog=hexc("#b03022")[None,None]
    layer=c*(1-(1-fade[...,None])*mist)+fog*(1-fade[...,None])*mist*.75*(.6+.6*n1[...,None]); rgb=rgb*(1-mk[...,None])+layer*mk[...,None]
ground=smooth(1290,1480,y+(n1-.5)*130); rgb=rgb*(1-ground[...,None]*.93)+hexc("#0c0304")*ground[...,None]*.93
rgb*=(1-.45*smooth(.55,1.1,np.hypot((u-.6)*1.15,(v-.48)*1.1)))[...,None]
base=toimg(grain(rgb,.02)).convert("RGBA")
# pampas grass, and blood thrown in an arc across the sun
r=random.Random(5); g=[]
for i in range(330):
    gx=r.uniform(-40,W+40); h=r.uniform(70,330)*(.55+.6*abs(gx/W-.52)*1.5); lean=r.uniform(20,150)
    g.append(f'<path d="M{gx:.0f} {H+10}Q{gx+lean*.1:.0f} {H-h*.6:.0f} {gx+lean:.0f} {H-h:.0f}" stroke="#090203" stroke-width="{r.uniform(2,6):.1f}" fill="none"/>')
    if r.random()<.35: g.append(f'<path d="M{gx+lean:.0f} {H-h:.0f}q{lean*.5:.0f} {-h*.08:.0f} {lean*.95:.0f} {h*.06:.0f}" stroke="#2a0608" stroke-width="{r.uniform(6,11):.1f}" stroke-linecap="round" fill="none"/>')
def splat(cx,cy,R,seed,fingers=16,sweep=None):
    q=random.Random(seed); pts=[]; out=[]
    fs=[(q.uniform(0,6.28) if sweep is None else q.gauss(sweep,.5),q.uniform(.25,1.7),q.uniform(.03,.08)) for _ in range(fingers)]
    for i in range(420):
        a=i/420*6.2832; rr=1+.08*math.sin(a*3+seed)+.05*math.sin(a*7)
        for fa,l,w in fs:
            o=abs(math.atan2(math.sin(a-fa),math.cos(a-fa)))/w
            if o<5: rr+=l/(1+o**3)
        pts.append((cx+math.cos(a)*R*rr,cy+math.sin(a)*R*rr))
    out.append(path(pts))
    for fa,l,w in fs:
        for k in range(q.randint(1,4)):
            dd=R*(1+l)*q.uniform(1.1,2.1); s=R*q.uniform(.03,.13); px,py=cx+math.cos(fa+q.gauss(0,.05))*dd,cy+math.sin(fa+q.gauss(0,.05))*dd
            out.append(f"M{px-s*1.5:.1f} {py:.1f}a{s*1.5:.1f} {s:.1f} {math.degrees(fa):.0f} 1 0 {s*3:.1f} 0a{s*1.5:.1f} {s:.1f} {math.degrees(fa):.0f} 1 0 {-s*3:.1f} 0z")
    return "".join(out)
b=[]
arc=spline([(820,1010),(1010,620),(1380,330),(1830,250),(2230,390)],60)
q=random.Random(8)
for i in range(74):
    t=q.random(); p=arc[int(t*(len(arc)-1))]; jitter=14+60*t; s=q.uniform(3,24)*(1-.45*t)
    b.append(splat(p[0]+q.gauss(0,jitter),p[1]+q.gauss(0,jitter),s,i,7,q.uniform(-1.2,.2)))
width=[3,26,44,50,38,20,2]
stroke="".join(ribbon([(px+o*.6,py+o) for px,py in [(820,1010),(1010,620),(1380,330),(1830,250),(2230,390)]],[w*k for w in width],60,cap=False) for o,k in [(0,.62),(24,.28),(-26,.22),(42,.12)])
blood=f'<g fill="#4a0205">{f"""<path d="{stroke}"/>"""}<path d="{"".join(b)}"/></g>'
lens="".join(f'<path d="{splat(px,py,s,sd,18)}"/>' for px,py,s,sd in [(190,210,62,2),(430,90,22,3),(90,470,24,4),(2290,1180,54,6),(2130,1330,20,7),(620,250,11,9)])
drips="".join(f'<path d="{ribbon([(px,py),(px+2,py+l*.5),(px,py+l)],[w,w*.5,w*1.5])}"/>' for px,py,l,w in [(168,250,250,13),(214,262,140,10),(440,104,120,8),(2270,1210,170,11),(96,486,110,8)])
fx='<filter id="wet" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur in="SourceAlpha" stdDeviation="5" result="a"/><feSpecularLighting in="a" surfaceScale="7" specularConstant=".8" specularExponent="46" lighting-color="#ff8d78" result="s"><feDistantLight azimuth="235" elevation="30"/></feSpecularLighting><feComposite in="s" in2="SourceAlpha" operator="in" result="s2"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="s2"/></feMerge></filter>'
top=render(svg(W,H,f'<g filter="url(#wet)">{blood}</g><g fill="#7d070b" filter="url(#wet)">{lens}{drips}</g>{"".join(g)}',fx),W,H,"samurai-fx")
base.alpha_composite(top); base.save("samurai-back.png")
