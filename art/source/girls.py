from kit import *
W,H=1700,1400
L="#2c1b3d"   # line color
def B(d,f,w=4.5,s=L,o=1,x=""): return f'<path d="{d}" fill="{f}" stroke="{s}" stroke-width="{w}" stroke-linejoin="round" stroke-linecap="round" opacity="{o}" {x}/>'
def S(d,w=4,c=L,o=1): return f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" opacity="{o}"/>'
def lock(pts,w,f,hi=None,sh=None,line=4):
    """A strand of hair that swells in the middle and ends in a point."""
    d=ribbon(pts,w,16,cap=False); o=B(d,f,line)
    if sh: o+=f'<path d="{ribbon([(x+w[1]*.16,y) for x,y in pts],[a*.42 for a in w],16,cap=False)}" fill="{sh}" opacity=".55"/>'
    if hi: o+=f'<path d="{ribbon([(x-w[1]*.2,y) for x,y in pts],[a*.16 for a in w],16,cap=False)}" fill="{hi}" opacity=".8"/>'
    return o
FACE="M-93 -62C-99 -6 -95 40 -74 78C-54 110 -24 136 -2 142C20 137 52 110 73 78C94 40 98 -6 92 -62C88 -132 -88 -132 -93 -62Z"
def eye(x,y,s,iris,deep,light,flip=1,look=(0,0),lid=0):
    c=uid("e"); g=uid("g"); lx,ly=look
    return f'''<g transform="translate({x} {y}) scale({s*flip} {s})"><defs><clipPath id="{c}"><path d="M-27 2C-24 -24 -4 -33 12 -30C26 -26 31 -8 29 6C26 24 10 30 -4 28C-18 26 -26 16 -27 2Z"/></clipPath><linearGradient id="{g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{deep}"/><stop offset=".5" stop-color="{iris}"/><stop offset="1" stop-color="{light}"/></linearGradient></defs>
<path d="M-27 2C-24 -24 -4 -33 12 -30C26 -26 31 -8 29 6C26 24 10 30 -4 28C-18 26 -26 16 -27 2Z" fill="#fffaf6"/><g clip-path="url(#{c})"><rect x="-40" y="-40" width="80" height="24" fill="#b9a3cf" opacity=".75"/><ellipse cx="{2+lx*flip}" cy="{1+ly}" rx="19" ry="28" fill="url(#{g})" stroke="{deep}" stroke-width="3.4"/><ellipse cx="{2+lx*flip}" cy="{0+ly}" rx="8" ry="13" fill="{deep}"/><path d="M{-12+lx*flip} {16+ly}Q{2+lx*flip} {29+ly} {16+lx*flip} {16+ly}Q{2+lx*flip} {22+ly} {-12+lx*flip} {16+ly}Z" fill="#fff" opacity=".5"/></g>
<ellipse cx="{(-5*flip)+lx*flip}" cy="{-12+ly}" rx="6.6" ry="8.6" fill="#fff"/><circle cx="{(10*flip)+lx*flip}" cy="{13+ly}" r="3.8" fill="#fff"/>
<path d="M-31 6C-29 -22 -8 -38 14 -35C27 -33 36 -20 44 -25C40 -11 35 -7 30 -6C25 -20 12 -27 -2 -24C-16 -21 -25 -10 -31 6Z" fill="{L}"/><path d="M28 -12L42 -6L29 -4Z" fill="{L}"/><path d="M-20 -40Q2 -52 26 -43" stroke="#a8607a" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M-14 29Q4 34 20 25" stroke="{L}" stroke-width="3.2" fill="none" stroke-linecap="round"/></g>'''
def face(skin,shade_,iris,deep,light,brow,mouth,look=(0,0),bangs=""):
    c=uid("f")
    o=f'<defs><clipPath id="{c}"><path d="{FACE}"/></clipPath><filter id="{c}b"><feGaussianBlur stdDeviation="9"/></filter></defs>'
    o+=B("M-32 92C-30 130 -34 168 -52 200L52 200C34 168 30 130 32 92Z",skin)+f'<path d="M-32 108C-10 146 20 146 33 108L36 150C14 170 -20 168 -35 140Z" fill="{shade_}"/>'
    o+=B(FACE,skin)+f'<g clip-path="url(#{c})"><path d="{bangs}" fill="{shade_}" opacity=".9" transform="translate(7 20)"/><path d="M60 -60C86 0 76 70 34 122L110 130V-60Z" fill="{shade_}" opacity=".5"/><ellipse cx="-56" cy="66" rx="24" ry="13" fill="#ff7f93" opacity=".55" filter="url(#{c}b)"/><ellipse cx="56" cy="66" rx="24" ry="13" fill="#ff7f93" opacity=".55" filter="url(#{c}b)"/></g>'
    o+=eye(-43,24,.8,iris,deep,light,-1,look)+eye(43,24,.8,iris,deep,light,1,look)
    o+=S("M-66 -30Q-44 -42 -22 -33",5,brow)+S("M66 -30Q44 -42 22 -33",5,brow)+S("M1 66Q5 71 0 74",3.4,"#b5627a")
    return o+mouth
def radial(pts): return pts
g=[]
# ===== the taller woman, at the back right: long dark hair, blazer, headphones round her neck
HA,HAd,HAh="#3a2f74","#211a4a","#8f86e0"
b=[]
back=blob([(-120,-70),(-88,-160),(0,-196),(92,-158),(124,-60),(132,80),(160,240),(182,420),(150,600),(60,640),(-70,636),(-160,600),(-186,420),(-158,230),(-130,90)],14)
b.append(B(back,HAd,5))
for p,w in [([(-120,40),(-150,220),(-170,400),(-210,560)],[30,62,54,2]),([(124,30),(150,210),(172,400),(226,540)],[30,64,56,2]),([(-96,120),(-126,320),(-128,500),(-160,650)],[40,60,50,2]),([(104,120),(128,320),(136,500),(170,660)],[40,60,50,2])]: b.append(lock(p,w,HA,HAh,HAd))
# neck, turtleneck, blazer
b.append(B(blob([(-64,168),(0,184),(64,168),(112,214),(124,420),(124,700),(-124,700),(-124,420),(-112,214)],12),"#f6e6ea",5))
b.append(B("M-50 150C-20 168 20 168 50 150L62 214C24 236 -24 236 -62 214Z","#fff3f0")); b.append(S("M-44 176Q0 196 46 176M-50 194Q0 216 52 194",3,"#d3a9bd"))
blz=lambda s: shade(path(list(spline([(s*60,204),(s*136,214),(s*200,240),(s*236,300),(s*254,440),(s*282,760)],12))+[(s*40,760)]+list(spline([(s*30,560),(s*42,380),(s*60,204)],12))),"#34406f","#1c2048","#6d7ac2",off=(-12,-12),blur=12,edge=L,edgew=5)
b.append(blz(-1)+blz(1)); b.append(B("M-62 204L-122 250L-104 318L-134 330L-34 560L-40 380Z","#45528c")); b.append(B("M62 204L122 250L104 318L134 330L34 560L40 380Z","#3a457a"))
b.append(S("M-158 400Q-150 560 -164 720",5)+S("M158 400Q150 560 164 720",5)+S("M-214 360Q-196 430 -218 520",3.6,"#1c2048")+S("M214 360Q196 430 218 520",3.6,"#1c2048")+S("M-150 236Q-196 262 -206 330",3.4,"#8a97dd",.8))
# headphones round the neck
b.append(S("M-88 236C-60 280 60 280 88 236",25)+S("M-88 236C-60 280 60 280 88 236",15,"#ff8fb0"))
for s in (-1,1): b.append(f'<ellipse cx="{s*94}" cy="244" rx="27" ry="40" transform="rotate({s*-24} {s*94} 244)" fill="#ffc0cf" stroke="{L}" stroke-width="5"/><ellipse cx="{s*100}" cy="246" rx="15" ry="26" transform="rotate({s*-24} {s*100} 246)" fill="#ff6f9c" stroke="{L}" stroke-width="4"/>')
bang=[([(-8,-168),(-62,-120),(-84,-50),(-88,24)],[10,52,42,2]),([(-4,-170),(-36,-110),(-46,-50),(-38,2)],[10,48,36,2]),([(0,-170),(0,-110),(4,-52),(-8,0)],[10,44,34,2]),([(4,-170),(40,-112),(44,-50),(30,4)],[10,48,36,2]),([(10,-168),(66,-118),(88,-46),(86,30)],[10,52,42,2])]
bp="".join(ribbon(p,w,16,cap=False) for p,w in bang)
smile=S("M-20 98Q2 110 24 96",4)+f'<path d="M-12 102Q2 112 16 101Q2 106 -12 102Z" fill="#d8527a"/>'+S("M-4 116Q3 119 10 116",2.6,"#c98092")
head=face("#ffe3d6","#e9aebb","#7a6be0","#2b1e66","#c9b8ff","#2a2158",smile,(-4,2),bp)
head+=B("M-104 -40C-120 -150 -60 -196 0 -196S120 -150 104 -40C96 -96 62 -142 0 -146C-62 -142 -96 -96 -104 -40Z",HA,5)
head+="".join(lock(p,w,HA,None,HAd) for p,w in bang)
head+=f'<path d="M-84 -112Q-60 -138 -34 -142L-40 -122L-26 -138L-8 -146L-10 -126L8 -146L30 -142L30 -124L46 -138Q70 -130 86 -108Q62 -124 46 -124L36 -112L26 -128L10 -128L2 -112L-10 -128L-26 -124L-38 -110L-46 -126Q-64 -124 -84 -112Z" fill="{HAh}" opacity=".85"/>'
head+=lock([(-96,-60),(-112,40),(-104,140),(-122,250)],[24,40,34,2],HA,HAh,HAd)+lock([(96,-60),(114,40),(106,140),(128,256)],[24,40,34,2],HA,None,HAd)
head+="".join(f'<circle cx="{s*88}" cy="98" r="7" fill="#ffd98a" stroke="{L}" stroke-width="3"/>' for s in (-1,1))
b.append(f'<g transform="rotate(5 0 140)">{head}</g>')
g.append(f'<g transform="translate(1085 430) scale(1.34)">{"".join(b)}</g>')
# ===== the other woman, front left: pink bob, bomber jacket, phone with a chart
P,Pd,Ph="#ff9dbd","#c8568f","#ffe0ea"
b=[]
b.append(B(blob([(-124,-60),(-92,-156),(0,-190),(94,-154),(128,-54),(142,60),(132,150),(70,176),(-70,176),(-134,150),(-142,58)],14),Pd,5))
b.append(B(blob([(-60,170),(0,186),(60,170),(118,214),(130,420),(130,720),(-130,720),(-130,420),(-118,214)],12),"#fdf4f2",5))
b.append(S("M-52 200Q0 262 54 200",5)+S("M-50 212Q0 274 52 212",3,"#d3a9bd"))
b.append(S("M-40 190Q0 250 42 190",3.4,"#d8a23c")+'<path d="M1 228l8 11-8 11-8-11z" fill="#ffd98a" stroke="#2c1b3d" stroke-width="3"/>')
jk=lambda s: shade(path(list(spline([(s*68,190),(s*144,208),(s*218,240),(s*262,320),(s*286,470),(s*306,770)],12))+[(s*64,770)]+list(spline([(s*80,520),(s*96,330),(s*68,190)],12))),"#2f9a9a","#16506e","#8fe6d8",off=(-14,-14),blur=12,edge=L,edgew=5)
b.append(jk(-1)+jk(1))
for s in (-1,1):
    b.append(S(f"M{s*70} 194C{s*100} 250 {s*98} 300 {s*96} 332",28)+S(f"M{s*70} 194C{s*100} 250 {s*98} 300 {s*96} 332",19,"#f7c65c")+S(f"M{s*96} 336Q{s*84} 500 {s*68} 728",9)+S(f"M{s*96} 336Q{s*84} 500 {s*68} 728",4,"#ffe7b0"))
    b.append(S(f"M{s*184} 390Q{s*172} 560 {s*186} 770",5)+S(f"M{s*236} 360Q{s*214} 440 {s*240} 540M{s*226} 300Q{s*206} 330 {s*204} 370",4,"#144a66"))
bang=[([(-20,-164),(-74,-112),(-96,-40),(-100,36)],[12,54,44,2]),([(-14,-166),(-54,-104),(-64,-44),(-52,6)],[12,50,38,2]),([(-6,-166),(-18,-104),(-16,-44),(-30,4)],[12,50,38,2]),([(0,-166),(20,-106),(24,-46),(10,8)],[12,48,36,2]),([(8,-164),(56,-108),(62,-46),(50,4)],[12,50,38,2]),([(14,-162),(78,-112),(98,-40),(98,40)],[12,54,44,2])]
bp="".join(ribbon(p,w,16,cap=False) for p,w in bang)
grin=f'<path d="M-24 92Q2 102 28 90Q24 122 2 124Q-20 122 -24 92Z" fill="#a8324e" stroke="{L}" stroke-width="4" stroke-linejoin="round"/><path d="M-19 95Q2 103 23 94L21 102Q2 109 -17 103Z" fill="#fff"/><path d="M-12 117Q2 108 16 116Q8 124 2 123Q-6 123 -12 117Z" fill="#ff8a9c"/>'
head=face("#ffe8dc","#f2b3b8","#22b5b0","#0c4760","#a8fff0","#b04a80",grin,(4,3),bp)
head+=B("M-106 -36C-124 -148 -62 -190 0 -190S124 -148 106 -36C98 -92 64 -138 0 -142C-64 -138 -98 -92 -106 -36Z",P,5)
head+="".join(lock(p,w,P,None,Pd) for p,w in bang)
head+=f'<path d="M-86 -106Q-62 -132 -36 -136L-42 -116L-28 -132L-10 -140L-12 -120L6 -140L28 -136L28 -118L44 -132Q70 -124 88 -102Q64 -118 46 -118L36 -106L26 -122L10 -122L2 -106L-10 -122L-26 -118L-38 -104L-46 -120Q-66 -118 -86 -106Z" fill="{Ph}" opacity=".95"/>'
head+=lock([(-98,-60),(-122,30),(-118,110),(-84,182)],[24,52,46,2],P,Ph,Pd)+lock([(98,-60),(124,30),(120,110),(88,184)],[24,52,46,2],P,None,Pd)
# hair clip: a small green candle
head+=f'<g transform="translate(76 -66) rotate(24)"><path d="M0 -26V26" stroke="{L}" stroke-width="5"/><rect x="-9" y="-17" width="18" height="34" rx="2" fill="#7df0a8" stroke="{L}" stroke-width="4"/></g>'
b.append(f'<g transform="rotate(-7 0 140)">{head}</g>')
# forearm and hand with the phone
b.append(shade(ribbon([(300,800),(262,660),(214,560),(180,486)],[150,136,112,84],16),"#2f9a9a","#16506e","#8fe6d8",off=(-10,-12),blur=10,edge=L,edgew=5))
b.append(S("M138 486L212 458",30)+S("M138 486L212 458",21,"#f7c65c"))
b.append(f'<g transform="translate(150 400) rotate(-14)"><rect x="-46" y="-92" width="92" height="172" rx="15" fill="#1b1233" stroke="{L}" stroke-width="5"/><rect x="-37" y="-80" width="74" height="148" rx="7" fill="#2b1d55"/>'+"".join(f'<path d="M{-28+i*11} {yy-hh/2-7}v{hh+14}" stroke="{c}" stroke-width="2"/><rect x="{-31+i*11}" y="{yy-hh/2}" width="7" height="{hh}" fill="{c}"/>' for i,(yy,hh,c) in enumerate([(34,22,"#ff7fa6"),(28,18,"#7df0a8"),(10,26,"#7df0a8"),(14,16,"#ff7fa6"),(-8,30,"#7df0a8"),(-34,34,"#7df0a8")]))+'</g>')
b.append(B(blob([(104,470),(110,420),(134,404),(196,402),(214,430),(206,474),(160,496)],10),"#ffe8dc",5)); b.append(S("M196 404Q176 410 164 408M206 426Q184 432 168 430M206 448Q186 454 170 452",4)+S("M108 426Q104 388 116 368",17)+S("M108 426Q104 388 116 368",9,"#ffe8dc"))
g.append(f'<g transform="translate(610 540) scale(1.34)">{"".join(b)}</g>')
im=render(svg(W,H,"".join(g)),W,H,"girls",1.15); im=relight(im,"#ffc2a0",(-8,-6),.75,.0,"#2a1a5a",3,.3); im.save("girls-final.png")
