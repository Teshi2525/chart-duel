from kit import *
W,H=1600,1560
E="#2a1720"; g=[]
def wood(pts,b="#9a5b36",d="#43212a",l="#e6a763",n=12,**k): return shade(blob(pts,n),b,d,l,edge=E,edgew=5,off=(-12,-16),blur=12,**k)
def ln(p,c=E,w=3,o=.8): return f'<path d="{line(p)}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" opacity="{o}"/>'
def skull(x,y,s,ink="#2a1720",bone="#fff6e2"):
    """Our own flag: a skull over two crossed candlesticks, one rising and one falling."""
    return f'''<g transform="translate({x} {y}) scale({s})"><g stroke="{ink}" stroke-width="5" stroke-linejoin="round"><g transform="rotate(48)"><path d="M0 -128V128" stroke-width="9"/><rect x="-17" y="-96" width="34" height="192" fill="#2fa58a"/></g><g transform="rotate(-48)"><path d="M0 -128V128" stroke-width="9"/><rect x="-17" y="-96" width="34" height="192" fill="#e2533b"/></g>
<path d="M-62 -18C-66 -84 -34 -108 0 -108S66 -84 62 -18C62 6 46 16 38 22L36 52Q0 66 -36 52L-38 22C-46 16 -62 6 -62 -18Z" fill="{bone}" stroke-width="6"/></g><path d="M-44 -24C-44 -46 -10 -46 -9 -22C-9 0 -42 4 -44 -24ZM44 -24C44 -46 10 -46 9 -22C9 0 42 4 44 -24Z" fill="{ink}"/><path d="M0 2L-9 19H9Z" fill="{ink}"/><path d="M-22 34V54M-7 36V58M8 36V58M23 34V54" stroke="{ink}" stroke-width="5" stroke-linecap="round"/><path d="M30 -104L46 -74L36 -66" stroke="{ink}" stroke-width="4" fill="none"/></g>'''
def sail(x,y,w,h,b,emblem=0,stripe=None):
    """A square sail full of wind, which comes from the right."""
    top=[(x-w/2,y+6),(x+w/2,y-8)]
    L=[(x-w/2,y+6),(x-w/2-b*.9,y+h*.35),(x-w/2-b,y+h*.7),(x-w*.56,y+h)]; R=[(x+w*.5+14,y+h-8),(x+w/2-b*.35,y+h*.66),(x+w/2-b*.3,y+h*.3),(x+w/2,y-8)]
    bot=[(x-w*.56,y+h),(x-w*.2,y+h-h*.14),(x+w*.16,y+h-h*.15),(x+w*.5+14,y+h-8)]
    d=path(list(spline(L,12))+list(spline(bot,12))+list(spline(R,12))); ex=""
    if stripe:
        for k in range(1,8,2):
            t0,t1=k/8,(k+1)/8; P=lambda t,q:(x-w/2+w*t-b*(1-t*.65)*math.sin(q*2.6)*1.0,y+h*q)
            ex+=f'<path d="{path([P(t0,q/10) for q in range(12)]+[P(t1,q/10) for q in range(11,-1,-1)])}" fill="{stripe}" opacity=".82"/>'
    for k in range(1,6): t=k/6; ex+=f'<path d="{line([(x-w/2+w*t,y),(x-w/2+w*t-b*.8*(1-t*.6),y+h*.5),(x-w*.56+(w*1.06)*t,y+h)])}" stroke="#9a7a66" stroke-width="2.4" fill="none" opacity=".5"/>'
    for k in (.33,.66): ex+=f'<path d="{line([(x-w/2-b*.8,y+h*k),(x,y+h*k-10),(x+w/2-b*.3,y+h*k-6)])}" stroke="#9a7a66" stroke-width="2.4" fill="none" opacity=".45"/>'
    o=shade(d,"#f3e1c0","#8d6c76","#fffaf0",edge=E,edgew=5,off=(-22,-14),blur=22,extra=ex+(skull(x-b*.42,y+h*.5,emblem) if emblem else ""))
    return o+f'<path d="M{x-w/2-22} {y+6}L{x+w/2+22} {y-9}" stroke="{E}" stroke-width="21" stroke-linecap="round"/><path d="M{x-w/2-20} {y+4}L{x+w/2+20} {y-11}" stroke="#a8683c" stroke-width="12" stroke-linecap="round"/>'
def mast(x,t,b,w=26): return f'<path d="M{x} {b}V{t}" stroke="{E}" stroke-width="{w+9}"/><path d="M{x} {b}V{t}" stroke="#8a5232" stroke-width="{w}"/><path d="M{x-w*.28} {b}V{t}" stroke="#e6a763" stroke-width="{w*.22}" opacity=".8"/>'
def flag(x,y,w,h,c,s=0): 
    d=path(list(spline([(x,y),(x-w*.35,y-h*.12),(x-w*.7,y+h*.08),(x-w,y-h*.06)],10))+list(spline([(x-w*.94,y+h*.94),(x-w*.66,y+h*1.06),(x-w*.34,y+h*.88),(x,y+h)],10)))
    return shade(d,c,"#150a14","#7a5a78" if c!="#d9452f" else "#ff8a60",edge=E,edgew=4.4,off=(-6,-8),blur=8,extra=skull(x-w*.5,y+h*.47,s) if s else "")
# rigging behind
M=[(470,300,1060),(800,110,1120),(1130,330,1040)]
for x,t,b in M: g.append(mast(x,t,b))
for a,b in [((470,320),(70,905)),((800,140),(470,420)),((1130,350),(800,300)),((800,130),(1130,560)),((1130,360),(1440,900)),((470,310),(250,1040))]: g.append(f'<path d="M{a[0]} {a[1]}L{b[0]} {b[1]}" stroke="{E}" stroke-width="4"/>')
# bowsprit and jibs
g.append(f'<path d="M330 1040L40 880" stroke="{E}" stroke-width="34" stroke-linecap="round"/><path d="M330 1036L42 877" stroke="#9a5b36" stroke-width="22" stroke-linecap="round"/>')
for p in ([(452,390),(380,560),(300,760),(96,892),(250,820),(400,850),(446,640)],[(452,620),(390,760),(330,900),(236,962),(340,930),(430,950),(450,800)]):
    g.append(shade(path(list(spline(p[:4],12))+list(spline(p[3:6],12))+list(spline([p[5],p[6],p[0]],12))),"#f0dcba","#8d6c76","#fffaf0",edge=E,edgew=5,off=(-16,-12),blur=14))
# sails
g.append(sail(1130,380,250,190,44)); g.append(sail(1130,600,330,270,58,0))
g.append(sail(800,190,270,170,50)); g.append(sail(800,388,400,250,74,0)); g.append(sail(800,668,500,330,92,1.12))
g.append(sail(470,370,240,170,44)); g.append(sail(470,570,330,300,64))
# crow's nest and flags
g.append(wood([(752,172),(848,172),(836,222),(764,222)],n=5)); g.append(ln([(752,186),(848,186)],"#e6b45f",6,1))
g.append(f'<path d="M800 110V20" stroke="{E}" stroke-width="9"/>'); g.append(flag(798,24,170,98,"#2a1b33",.36))
g.append(flag(1128,290,110,54,"#d9452f")); g.append(f'<path d="M1130 340V282M470 310V250" stroke="{E}" stroke-width="8"/>'); g.append(flag(468,254,110,54,"#d9452f"))
# hull
castle=[(1040,1060),(1046,930),(1200,904),(1440,866),(1462,890),(1440,1090),(1240,1120)]
g.append(wood(castle,"#a8623a",n=4)); 
g.append(ln([(1040,930),(1240,896),(1456,862)],"#e6b45f",15,1)); g.append(ln([(1044,1004),(1240,982),(1446,950)],"#e6b45f",7,1))
for i in range(4):
    wx,wy=1100+i*86,956-i*13; g.append(f'<path d="M{wx} {wy+34}V{wy}Q{wx+25} {wy-26} {wx+50} {wy-8}V{wy+26}Z" transform="translate(0 46)" fill="#ffd27a" stroke="{E}" stroke-width="5"/><path d="M{wx+25} {wy+32}V{wy+76}M{wx} {wy+58}L{wx+50} {wy+50}" stroke="{E}" stroke-width="3.4"/>')
deck=[(150,1030),(330,1078),(700,1112),(1040,1086),(1300,1040),(1448,1010)]
low=[(1446,1060),(1400,1240),(1300,1370),(1000,1420),(620,1420),(380,1380),(240,1250)]
hd=path(list(spline(deck,14))+list(spline(low,14)))
pl="".join(f'<path d="{path([(px,py+k*44+ (k*k)*1.2) for px,py in spline(deck,14)],False)}" stroke="#43212a" stroke-width="4" fill="none" opacity=".75"/><path d="{path([(px,py+k*44+(k*k)*1.2+5) for px,py in spline(deck,14)],False)}" stroke="#f0b878" stroke-width="2.4" fill="none" opacity=".35"/>' for k in range(1,8))
q=random.Random(2); pl+="".join(f'<path d="M{q.uniform(200,1420):.0f} {q.uniform(1090,1400):.0f}v34" stroke="#43212a" stroke-width="3" opacity=".6"/>' for _ in range(60))
pl+=f'<path d="{path([(px,py+30) for px,py in spline(deck,14)],False)}" stroke="#d9452f" stroke-width="34" fill="none"/>'
g.append(shade(hd,"#97552f","#3a1c26","#e6a763",edge=E,edgew=6,off=(-10,-30),blur=26,extra=pl))
g.append(f'<path d="{path(spline(deck,14),False)}" stroke="{E}" stroke-width="27" fill="none" stroke-linecap="round"/><path d="{path([(a,b-2) for a,b in spline(deck,14)],False)}" stroke="#e6b45f" stroke-width="16" fill="none" stroke-linecap="round"/><path d="{path([(a,b+52) for a,b in spline(deck,14)],False)}" stroke="#e6b45f" stroke-width="6" fill="none"/>')
for i in range(8):
    px=420+i*116; py=float(np.interp(px,[p[0] for p in deck],[p[1] for p in deck]))+98
    g.append(f'<path d="M{px-30} {py-26}L{px+32} {py-32}L{px+28} {py-58}L{px-26} {py-52}Z" fill="#d9452f" stroke="{E}" stroke-width="4.4"/><rect x="{px-27}" y="{py-26}" width="56" height="50" fill="#1b0e18" stroke="#e6b45f" stroke-width="5"/><ellipse cx="{px-10}" cy="{py+2}" rx="26" ry="15" fill="#54505e" stroke="{E}" stroke-width="4"/><ellipse cx="{px-26}" cy="{py+2}" rx="9" ry="14" fill="#16121c" stroke="#8d8a9a" stroke-width="3"/>')
# figurehead: a golden koi leaping from the bow
koi=ribbon([(330,1130),(236,1086),(160,1010),(96,960),(30,956)],[40,104,122,104,44],16)
g.append(f'<path d="{ribbon([(150,920),(190,850),(260,820)],[74,50,6],cap=False)}" fill="#d9452f" stroke="{E}" stroke-width="5"/><path d="{ribbon([(150,1060),(150,1130),(100,1180)],[56,46,8],cap=False)}" fill="#d9452f" stroke="{E}" stroke-width="5"/>')
sc="".join(f'<path d="M{120+i*34+ (j%2)*17} {930+i*26+j*26-40}a17 17 0 0 0 30 18" fill="none" stroke="#8a4a18" stroke-width="3.4" opacity=".8"/>' for i in range(6) for j in range(5))
g.append(shade(koi,"#eda63c","#8a3f1c","#fff0b0",edge=E,edgew=6,off=(-10,-16),blur=12,extra=sc)); g.append(f'<circle cx="76" cy="944" r="17" fill="#fffaf0" stroke="{E}" stroke-width="5"/><circle cx="70" cy="946" r="8" fill="{E}"/>'); g.append(ln([(22,972),(52,982),(84,976)],E,5,1)); g.append(ln([(30,984),(6,1024),(22,1058)],"#eda63c",7,1))
# the captain on the koi's back, coat flying, pointing ahead
g.append(f'''<g transform="translate(214 1004) scale(1.5)"><g stroke="{E}" stroke-width="3" stroke-linejoin="round"><path d="M-6 -86C30 -84 66 -70 96 -82C84 -62 92 -48 104 -40C74 -34 40 -30 12 -14L-8 -30Z" fill="#b3202a"/><path d="M-10 -40L-16 0H-4L2 -28L10 2H22L12 -42Z" fill="#33263c"/><path d="M-18 0h18M8 2h18" stroke-width="7"/><path d="M-15 -84Q0 -92 14 -84L12 -38H-13Z" fill="#fff2da"/><path d="M-13 -48H12V-38H-13Z" fill="#e6b45f"/><path d="M14 -84L20 -40L8 -38L6 -84ZM-15 -84L-22 -42L-10 -38L-6 -84Z" fill="#b3202a"/>
<path d="M-12 -80L-44 -90L-74 -98" fill="none" stroke-width="15" stroke-linecap="round"/><path d="M-12 -80L-44 -90L-68 -97" fill="none" stroke="#b3202a" stroke-width="9.5" stroke-linecap="round"/><circle cx="-76" cy="-99" r="6" fill="#c98a5e"/><path d="M-80 -101L-92 -105" stroke="#c98a5e" stroke-width="4.6" stroke-linecap="round"/>
<path d="M-14 -102Q-16 -118 0 -118Q15 -118 14 -102Q12 -90 0 -88Q-12 -90 -14 -102Z" fill="#c98a5e"/><path d="M8 -114Q24 -112 34 -98Q26 -98 24 -92Q16 -96 10 -94Z" fill="#3b2230"/><path d="M-30 -112Q-16 -122 -14 -132Q0 -142 16 -132Q18 -122 34 -116Q10 -108 -30 -112Z" fill="#2c2238"/><path d="M-26 -112Q0 -108 30 -115" stroke="#e6b45f" stroke-width="3" fill="none"/><path d="M10 -132Q28 -150 40 -138Q28 -136 18 -126Z" fill="#2fa58a"/></g><path d="M-10 -101H-3" stroke="{E}" stroke-width="3"/><path d="M-10 -95Q-6 -92 -2 -95" stroke="{E}" stroke-width="2" fill="none"/></g>''')
# crew along the rail
for cx,cy,c,h in [(600,1092,"#2fa58a","#2b2238"),(690,1098,"#e6b45f","#6b3a22"),(930,1086,"#5a73b8","#d8c6b0"),(1290,892,"#8a5ab0","#1f1626"),(1370,878,"#e2744c","#43212a")]:
    g.append(f'<g transform="translate({cx} {cy}) scale(1.1)" stroke="{E}" stroke-width="3.4"><path d="M-17 0V-38Q0 -50 17 -38V0Z" fill="{c}"/><circle cy="-58" r="14" fill="#d79a70"/><path d="M-16 -58Q-18 -78 0 -77Q18 -78 16 -58Q8 -68 -16 -58Z" fill="{h}"/></g>')
g.append(f'<path d="{path([(a,b-2) for a,b in spline(deck,14)][14:70],False)}" stroke="#e6b45f" stroke-width="16" fill="none"/>')
im=render(svg(W,H,f'<g transform="translate(20 30)">{"".join(g)}</g>'),W,H,"ship",1.1); im=relight(im,"#ffe0a0",(-8,-7),.6,.0,"#123a56",3,.28); im.save("ship-final.png")
