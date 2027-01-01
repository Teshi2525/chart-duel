from kit import *
W,H=1800,900
E="#0c1a28"; g=[]
def poly(p,f,s=E,w=2.6,o=1): return f'<path d="{path(p)}" fill="{f}" stroke="{s}" stroke-width="{w}" stroke-linejoin="round" opacity="{o}"/>'
defs='''<linearGradient id="hull" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf3e6"/><stop offset=".34" stop-color="#d9d3d0"/><stop offset=".72" stop-color="#7d8a9c"/><stop offset="1" stop-color="#31455c"/></linearGradient>
<linearGradient id="deck" x1="0" y1="0" x2="1" y2=".4"><stop offset="0" stop-color="#fff4e0"/><stop offset=".45" stop-color="#e3dbd6"/><stop offset="1" stop-color="#8f9aaa"/></linearGradient>
<linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14202e"/><stop offset=".55" stop-color="#5c3f2a"/><stop offset="1" stop-color="#ffc061"/></linearGradient>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8a5a1c"/><stop offset=".5" stop-color="#ffe0a0"/><stop offset="1" stop-color="#a8732c"/></linearGradient>
<filter id="gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter><filter id="gs"><feGaussianBlur stdDeviation="3"/></filter>
<linearGradient id="uw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#59e0e6" stop-opacity=".75"/><stop offset="1" stop-color="#59e0e6" stop-opacity="0"/></linearGradient>'''
# light in the water
g.append('<ellipse cx="960" cy="712" rx="760" ry="62" fill="url(#uw)" filter="url(#gl)"/>')
# upper decks, back to front
def house(x0,x1,y0,y1,rake,tail,panes,glow=1):
    """One deck: glass all along, raked at the bow end, under a long flat roof."""
    o=[poly([(x0+rake,y0),(x1,y0),(x1+tail,y1),(x0,y1)],"url(#deck)")]
    gy0,gy1=y0+(y1-y0)*.2,y0+(y1-y0)*.76; k=lambda yy:(yy-y0)/(y1-y0)
    a0,a1=x0+rake*(1-k(gy0))+20,x0+rake*(1-k(gy1))+20; e0,e1=x1+tail*k(gy0)-60,x1+tail*k(gy1)-60
    o.append(poly([(a0,gy0),(e0,gy0),(e1,gy1),(a1,gy1)],"url(#glass)",w=2.2))
    for i in range(1,panes):
        t=i/panes; xa,xb=a0+(e0-a0)*t,a1+(e1-a1)*t; o.append(f'<path d="M{xa:.0f} {gy0:.0f}L{xb:.0f} {gy1:.0f}" stroke="#e9e0d6" stroke-width="5"/>')
    o.append(f'<path d="M{a1:.0f} {gy1-2:.0f}L{e1:.0f} {gy1-2:.0f}" stroke="#fff0c0" stroke-width="5" opacity=".85" filter="url(#gs)"/>')
    return "".join(o)
def roof(x0,x1,y0,h): return poly([(x0,y0+h*.6),(x0+46,y0),(x1,y0),(x1+26,y0+h*.5),(x1,y0+h),(x0+30,y0+h)],"url(#deck)")+f'<path d="M{x0+34} {y0+h+2}H{x1-6}" stroke="#ffce7c" stroke-width="5" opacity=".9" filter="url(#gs)"/>'
def rail(x0,x1,y0,h=26,step=34): return f'<path d="M{x0} {y0}V{y0-h}H{x1}V{y0}M{x0} {y0-h*.5}H{x1}'+"".join(f'M{x} {y0}V{y0-h}' for x in range(int(x0),int(x1),step))+'" fill="none" stroke="#f3e8d8" stroke-width="2.6" opacity=".85"/>'
def person(x,y,h,dress=False,arm=0,c="#111c28"):
    s=h/100; b=f'<circle cx="0" cy="-90" r="9"/><path d="M-10 -78Q0 -84 10 -78L12 -44L{"18 -14L-18 -14" if dress else "9 0H2L0 -36L-2 0H-9"}L-12 -44Z"/>'+(f'<path d="M-5 -6V0M5 -6V0" stroke="{c}" stroke-width="5"/>' if dress else "")
    b+=f'<path d="M9 -74L{22} {-62 if arm==0 else -96}{"L20 -48" if arm==0 else "L30 -112"}" stroke="{c}" stroke-width="6.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    return f'<g transform="translate({x} {y}) scale({s})" fill="{c}">{b}</g>'
# mast, domes, flag
g.append(f'<path d="M1010 150L1040 40H1060L1086 150" fill="#c9c4c4" stroke="{E}" stroke-width="3"/><path d="M1000 84H1100M1012 60H1090" stroke="#efe6da" stroke-width="7" stroke-linecap="round"/><circle cx="1150" cy="128" r="25" fill="url(#deck)" stroke="{E}" stroke-width="2.6"/><circle cx="960" cy="134" r="18" fill="url(#deck)" stroke="{E}" stroke-width="2.6"/><path d="M1050 40V2" stroke="#efe6da" stroke-width="4"/><circle cx="1050" cy="3" r="5" fill="#ff5b4a"/>')
g.append(house(800,1230,166,246,94,20,7)); g.append(roof(858,1290,150,20))
g.append(rail(1262,1420,246)); g.append(person(1300,246,74,True,1)); g.append(person(1346,246,80)); g.append(person(1392,246,76,True))
g.append(house(640,1400,262,352,104,26,12)); g.append(roof(700,1500,246,22))
g.append(rail(1440,1580,352)); g.append(person(1478,352,80,False,1)); g.append(person(1530,352,74,True))
g.append(house(480,1530,374,470,112,30,17)); g.append(roof(548,1640,352,24))
# hull
hull=spline([(66,420),(300,438),(700,464),(1200,474),(1690,470)],14)
low=[(1716,520),(1700,640),(1640,690),(900,700),(420,696),(300,660),(190,560)]
d=path(list(hull)+list(spline(low,12))+[(66,420)])
g.append(f'<path d="{d}" fill="url(#hull)" stroke="{E}" stroke-width="3.4" stroke-linejoin="round"/>')
g.append(f'<path d="{line([(150,500),(420,520),(900,536),(1704,530)])}" fill="none" stroke="url(#gold)" stroke-width="7"/><path d="{line([(250,640),(420,672),(900,682),(1670,668)])}" fill="none" stroke="#10283c" stroke-width="17" opacity=".7"/>')
for i in range(9): g.append(f'<rect x="{760+i*88}" y="566" width="58" height="20" rx="10" fill="#ffc86e" stroke="{E}" stroke-width="3"/>')
g.append(f'<text x="300" y="586" font-family="Didot,Bodoni 72,Georgia,serif" font-size="46" letter-spacing="9" fill="#1a2c3e">LONG GAMMA</text>')
g.append(rail(110,470,430,30,40)); g.append(f'<path d="M1690 470l58 30v24l-50 6z" fill="url(#deck)" stroke="{E}" stroke-width="3"/>')
# lamps strung from the mast to the stern
q=spline([(1090,110),(1300,210),(1480,290),(1640,350)],14); g.append(f'<path d="{path(q,False)}" stroke="#3a3f4a" stroke-width="2" fill="none"/>'+"".join(f'<circle cx="{a:.0f}" cy="{b+5:.0f}" r="5" fill="#ffe3a0"/><circle cx="{a:.0f}" cy="{b+5:.0f}" r="15" fill="#ffc35c" opacity=".3"/>' for a,b in q[::3]))
def bundle(x,y,w=46,h=17,a=0): return f'<g transform="translate({x} {y}) rotate({a})"><path d="M0 0L10 -9H{w+10}L{w} 0Z" fill="#b9dcb0" stroke="#123a26" stroke-width="2"/><rect width="{w}" height="{h}" fill="#7fb98b" stroke="#123a26" stroke-width="2"/><path d="M{w} 0l10 -9v{h}l-10 9z" fill="#4f8a62" stroke="#123a26" stroke-width="2"/><path d="M2 5H{w-2}M2 10H{w-2}" stroke="#4f8a62" stroke-width="1.4"/><path d="M{w*.38:.0f} 0h{w*.24:.0f}v{h}h-{w*.24:.0f}zM{w*.38:.0f} 0l10 -9h{w*.24:.0f}l-10 9z" fill="#f4e3b0" stroke="#8a6a2c" stroke-width="1"/></g>'
rr=random.Random(4)
for rw,n in enumerate([6,5,4,2,1]):
    for k in range(n): g.append(bundle(322+rw*24+k*49+rr.uniform(-3,3),432-16-rw*17-k*-1.2,46,17,rr.uniform(-2,2)))
for x0,y0,a0 in [(150,420,-8),(176,424,12),(120,418,4),(640,447,5)]: g.append(f'<rect x="{x0}" y="{y0}" width="34" height="14" rx="2" transform="rotate({a0} {x0} {y0})" fill="#8cc598" stroke="#123a26" stroke-width="1.8"/>')
# the banker on the bow: suit, slicked hair, arms wide, bottle and a fistful of cash
g.append(f'''<g transform="translate(250 432) scale(.86)">
<g transform="translate(0 -52)"><g fill="none" stroke="#0d1826" stroke-width="21" stroke-linecap="round" stroke-linejoin="round"><path d="M-16 -140L-60 -168L-94 -214"/><path d="M16 -140L62 -166L98 -206"/></g>
<g fill="none" stroke="#f6eee2" stroke-width="13"><path d="M-90 -208L-96 -217M94 -201L100 -210"/></g>
<path d="M-14 -56L-20 46M13 -56L22 46" stroke="#0a121d" stroke-width="21" stroke-linecap="round"/><path d="M-36 53h22M14 53h25" stroke="#05090f" stroke-width="11" stroke-linecap="round"/>
<path d="M-30 -148Q0 -162 30 -148L27 -96L31 -46L0 -40L-31 -46L-27 -96Z" fill="#12202f" stroke="#050a12" stroke-width="2.4"/>
<path d="M-11 -152L0 -104L11 -152Z" fill="#f8f1e6"/><path d="M-4 -148H4L6 -116L0 -106L-6 -116Z" fill="#b3202a"/>
<path d="M-12 -153L-19 -128L-2 -98M12 -153L19 -128L2 -98" fill="none" stroke="#3b536d" stroke-width="3.4"/><path d="M-27 -60L0 -54L27 -60" stroke="#3b536d" stroke-width="2" fill="none" opacity=".6"/>
<path d="M-7 -166H7V-150H-7Z" fill="#b87c58"/><path d="M-15 -184Q-16 -206 0 -208Q16 -206 15 -184Q12 -164 0 -162Q-12 -164 -15 -184Z" fill="#d79a70"/>
<path d="M-17 -184Q-20 -214 2 -216Q21 -214 17 -186Q14 -200 4 -203Q-10 -203 -14 -196Z" fill="#1c120c"/><path d="M-12 -190H-2M2 -190H12" stroke="#0a0a0a" stroke-width="6.5"/><path d="M-6 -173Q1 -167 8 -174" stroke="#fff" stroke-width="3.2" fill="none"/>
<circle cx="-97" cy="-220" r="9" fill="#d79a70"/><circle cx="101" cy="-213" r="9" fill="#d79a70"/>
<g transform="translate(-100 -226) rotate(-24)"><path d="M-7 8V-22Q-7 -30 -3 -34V-52H3V-34Q7 -30 7 -22V8Z" fill="#1d4a33" stroke="#08150f" stroke-width="2"/><path d="M-3.600 -40H3.600V-54H-3.600Z" fill="#e6b85c"/><rect x="-6" y="-16" width="12" height="14" fill="#f3e3b8"/></g>
<g transform="translate(106 -224)">{"".join(f'<rect x="-6" y="-44" width="21" height="44" rx="2" transform="rotate({a})" fill="{c}" stroke="#123a26" stroke-width="1.8"/>' for a,c in [(-46,"#5f9c70"),(-28,"#7fb98b"),(-9,"#69a87a"),(11,"#8cc598"),(31,"#5f9c70")])}</g></g></g>''')
im=render(svg(W,H,f'<g transform="translate(20 110)">{"".join(g)}</g>',defs),W,H,"yacht",1.1); im=relight(im,"#ffc070",(-7,-6),.8,.05,"#06121f",3,.2); 
a=np.asarray(im).astype(float)/255; k=im.height/H; wl=int((110+700)*k); hh,ww=a.shape[:2]
yy,xx=np.mgrid[0:hh,0:ww]; wv=noise(ww,hh,1.9,3,(10,1)); src=wl-(yy-wl)*2.6-(wv-.5)*26; sx=xx+(wv-.5)*70*np.clip((yy-wl)/60,0,1.6)
ref=np.stack([map_coordinates(a[...,i],[np.clip(src,0,hh-1),np.clip(sx,0,ww-1)],order=1) for i in range(4)],-1); ref[...,3]*=np.clip(1-(yy-wl)/(hh-wl)*1.05,0,1)*.62*(yy>wl-2); ref[...,:3]*=.72
out=a.copy(); m=ref[...,3]*(1-a[...,3]); al=a[...,3]+m; out[...,:3]=(a[...,:3]*a[...,3:]+ref[...,:3]*m[...,None])/np.maximum(al,1e-4)[...,None]; out[...,3]=al
im=Image.fromarray((np.clip(out,0,1)*255+.5).astype(np.uint8),"RGBA"); im.save("yacht-final.png")
# a banknote of our own design, and bundles of them in the foreground
bill=svg(300,132,'''<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#dcebcf"/><stop offset=".5" stop-color="#a9cfa4"/><stop offset="1" stop-color="#cfe3bd"/></linearGradient></defs><rect x="3" y="3" width="294" height="126" rx="5" fill="url(#b)" stroke="#1d4a33" stroke-width="3"/><rect x="14" y="14" width="272" height="104" rx="3" fill="none" stroke="#2f6a49" stroke-width="2.4"/><rect x="20" y="20" width="260" height="92" fill="none" stroke="#2f6a49" stroke-width="1" stroke-dasharray="3 3"/><circle cx="150" cy="66" r="38" fill="#cfe6c2" stroke="#2f6a49" stroke-width="3"/><path d="M150 32a34 34 0 0 1 0 68a17 17 0 0 1 0 -34a17 17 0 0 0 0 -34z" fill="#2f6a49"/><circle cx="150" cy="49" r="5" fill="#2f6a49"/><circle cx="150" cy="83" r="5" fill="#cfe6c2"/><g font-family="Didot,Georgia,serif" font-weight="700" font-size="34" fill="#1d4a33"><text x="28" y="52">100</text><text x="272" y="108" text-anchor="end">100</text></g><path d="M34 76h60M34 86h48M206 40h60M218 50h48" stroke="#2f6a49" stroke-width="3" opacity=".7"/>''')
render(bill,300,132,"bill",1).save("bill-final.png")
