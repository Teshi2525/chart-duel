"""The samurai. Run with "win" to draw the one on the winning screen, who has
just cut across the screen and glows green."""
import sys
from kit import *
WIN="win" in sys.argv
LEFT=440 if WIN else 0  # extra room on the left for the sword held out
W,H=1300+LEFT,1400
E="#120304"
def q(a,b,t): return (a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t)
def plates(tl,tr,br,bl,rows,n,bow=10,red=("#c42a1c","#8c110c","#3d0305"),lace="#f0c978",edge="#1a0505"):
    """Rows of lacquered plates tied with cord."""
    i=uid("p"); o=[f'<linearGradient id="{i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{red[2]}"/><stop offset=".28" stop-color="{red[1]}"/><stop offset=".62" stop-color="{red[0]}"/><stop offset=".74" stop-color="#ef6a48"/><stop offset=".82" stop-color="{red[1]}"/><stop offset="1" stop-color="{red[2]}"/></linearGradient>']
    for r in range(rows):
        t0,t1=r/rows,(r+1.16)/rows; a,b=q(tl,bl,t0),q(tr,br,t0); c,d=q(tr,br,t1),q(tl,bl,t1); w=.018*r
        nx,ny=(b[1]-a[1]),-(b[0]-a[0]); L=math.hypot(nx,ny); nx/=L; ny/=L
        def edgept(p,s,t): z=q(p,s,t); k=math.sin(math.pi*t)*bow; return (z[0]-nx*k,z[1]-ny*k)
        top=[edgept(a,b,k/16) for k in range(17)]; bot=[edgept(d,c,k/16) for k in range(17)]
        o.append(f'<path d="{path(top+bot[::-1])}" fill="url(#{i})" stroke="{edge}" stroke-width="3.4" stroke-linejoin="round"/>')
        for k in range(n):
            t=(k+.5)/n; p0=edgept(a,b,t); p1=edgept(d,c,t); s0,s1=q(p0,p1,.1),q(p0,p1,.5)
            o.append(f'<path d="M{s0[0]:.1f} {s0[1]:.1f}L{s1[0]:.1f} {s1[1]:.1f}" stroke="{edge}" stroke-width="6.4"/><path d="M{s0[0]:.1f} {s0[1]:.1f}L{s1[0]:.1f} {s1[1]:.1f}" stroke="{lace}" stroke-width="3.1"/>')
    return "".join(o)
def cloth(pts,base="#1d0708",dark="#070102",light="#5e1513",off=(-9,-12),blur=9,extra=""): return shade(blob(pts,14),base,dark,light,edge=E,edgew=3.6,off=off,blur=blur,extra=extra)
def ln(p,c="#4a0f10",w=3,o=.8): return f'<path d="{line(p)}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" opacity="{o}"/>'
g=[]; C=620
# war cloak, torn and blowing to the right
cl=[(520,350),(760,350),(900,450),(1040,500),(1190,470),(1270,520),(1180,590),(1262,650),(1130,690),(1230,790),(1080,790),(1160,930),(1010,900),(1030,1060),(900,980),(850,1120),(760,1000),(560,980),(470,700)]
g.append(shade(blob(cl,10),"#5a0c0e","#1c0305","#b3241b",edge=E,edgew=4,off=(-12,-22),blur=18))
for p in ([(760,420),(900,560),(1060,600),(1200,560)],[(780,520),(900,680),(1040,720),(1160,690)],[(770,620),(880,800),(1000,850),(1080,820)],[(740,700),(820,880),(880,960)]): g.append(ln(p,"#230406",9,.75)); g.append(ln([(a,b-9) for a,b in p],"#d0402c",3,.5))
# scabbard at the hip, behind
g.append(f'<path d="{ribbon([(720,690),(850,760),(990,850),(1120,960)],[34,32,29,24],18)}" fill="#140405" stroke="{E}" stroke-width="3"/><path d="{line([(728,684),(858,753),(996,842),(1118,948)])}" fill="none" stroke="#a83226" stroke-width="4" opacity=".8"/>')
# legs: wide trousers, shin guards, straw sandals
for s in (-1,1):
    X=lambda v:C+s*v
    g.append(cloth([(X(10),790),(X(150),780),(X(210),900),(X(238),1040),(X(196),1120),(X(110),1130),(X(60),1050),(X(20),920)],off=(-12,-10)))
    for p in ([(X(70),850),(X(110),960),(X(120),1090)],[(X(130),830),(X(176),950),(X(186),1080)],[(X(40),880),(X(74),990),(X(86),1080)]): g.append(ln(p,"#8f1d18",3.4,.55))
    g.append(plates((X(108 if s>0 else 206),1100),(X(206 if s>0 else 108),1100),(X(196 if s>0 else 124),1278),(X(124 if s>0 else 196),1278),3,4,8,lace="#d9a95a"))
    ft=blob([(X(112),1262),(X(206),1262),(X(250),1318),(X(262),1346),(X(190),1356),(X(108),1348)],10)
    g.append(shade(ft,"#3a1712","#0e0303","#a06038",edge=E,edgew=3.4)); g.append(ln([(X(130),1290),(X(180),1300),(X(214),1282)],"#d9a95a",6,.9)); g.append(ln([(X(140),1324),(X(200),1322),(X(240),1318)],"#d9a95a",5,.8))
# arm on the viewer's right, hand resting on the scabbard
g.append(cloth([(770,410),(880,450),(930,560),(930,660),(868,712),(800,700),(770,620),(750,520)]))
for p in ([(800,520),(850,560),(905,560)],[(806,610),(850,640),(910,630)]): g.append(ln(p,"#8f1d18",3.4,.6))
g.append(plates((842,560),(928,590),(842,742),(780,700),4,3,6))
g.append(shade(blob([(770,690),(820,676),(852,706),(850,752),(800,772),(760,744)],10),"#2a0a0a","#0c0202","#8a2a20",edge=E,edgew=3.4)); 
for k in range(4): g.append(ln([(776+k*17,752-k*4),(786+k*17,728-k*4),(780+k*17,706-k*3)],"#0c0202",3.4,.9))
# sword arm on the viewer's left
if WIN:
    g.append(cloth([(480,396),(390,410),(300,468),(214,548),(196,612),(250,662),(336,640),(430,590),(500,520)]))
    for p in ([(430,470),(370,500),(330,560)],[(400,560),(340,590),(300,630)]): g.append(ln(p,"#8f1d18",3.4,.6))
    g.append(plates((316,470),(372,590),(262,664),(192,560),4,3,6))
else:
    g.append(cloth([(470,410),(360,450),(300,560),(262,690),(300,752),(372,740),(420,640),(480,540)]))
    for p in ([(440,500),(390,540),(330,540)],[(410,600),(360,640),(300,630)]): g.append(ln(p,"#8f1d18",3.4,.6))
    g.append(plates((312,566),(398,610),(338,752),(252,716),4,3,6))
# katana, pointing down and out
ax,ay=262,790
hilt=[(326,706),(290,752),(248,806),(224,838)]
blade=[(222,838),(160,944),(104,1060),(58,1206)]
if WIN:
    hilt=[(286,566),(222,594),(156,622),(110,642)]
    blade=[(108,643),(-50,702),(-212,752),(-380,790)]
bl=ribbon(blade,[31,30,28,22,3] if WIN else [28,27,25,20,3],26,cap=False); bi=uid("k")
def blade_off(o): 
    c=spline(blade,26); t=np.gradient(c,axis=0); t/=np.hypot(t[:,0],t[:,1])[:,None]; return c+np.stack([-t[:,1],t[:,0]],1)*o
blood=ribbon([tuple(p) for p in blade_off(1)[26:]],[8,22,19,25,22,19,4],6,puff=.5,puffs=7,cap=False)
drops="".join(f'<path d="{ribbon([(px,py),(px,py+l*.6),(px,py+l)],[3,4,w])}" fill="#b50d10"/>' for px,py,l,w in ([] if WIN else [(122,1030,66,11),(92,1100,104,13),(66,1184,60,10),(58,1206,120,14),(156,958,38,9)]))
g.append(f'''<defs><clipPath id="{bi}"><path d="{bl}"/></clipPath><linearGradient id="st" x1="0" y1="0" x2="1" y2=".55"><stop offset="0" stop-color="#fdf3ea"/><stop offset=".4" stop-color="#a99a9c"/><stop offset=".6" stop-color="#f3e6de"/><stop offset="1" stop-color="#54454c"/></linearGradient></defs>
<path d="{bl}" fill="url(#st)" stroke="{E}" stroke-width="3.2"/><g clip-path="url(#{bi})"><path d="{path(blade_off(4),False)}" stroke="#3a2c33" stroke-width="2" fill="none" opacity=".7"/><path d="{blood}" fill="#a80a0e"/><path d="{path(blade_off(-4)[40:],False)}" stroke="#ff6a55" stroke-width="2.6" fill="none" opacity=".75"/></g>{drops}''')
g.append(f'<path d="{ribbon(hilt,[27,24,24,27])}" fill="#15080a" stroke="{E}" stroke-width="3"/><path d="{line(hilt)}" fill="none" stroke="#d9a95a" stroke-width="17" stroke-dasharray="7 9" opacity=".95"/><path d="{line(hilt)}" fill="none" stroke="#15080a" stroke-width="5"/>')
g.append(f'<g transform="{"translate(110 642) rotate(70)" if WIN else "translate(224 838) rotate(36)"}"><ellipse rx="40" ry="11" fill="#c8923f" stroke="{E}" stroke-width="3.4"/><ellipse rx="27" ry="5" cy="-2" fill="#ffe0a0" opacity=".7"/></g>')
hx,hy=(-84,-154) if WIN else (0,0)
g.append(shade(blob([(x+hx,y+hy) for x,y in [(322,726),(292,706),(254,726),(238,768),(262,800),(300,792),(330,762)]],10),"#2a0a0a","#0c0202","#8a2a20",edge=E,edgew=3.4))
for k in range(4): g.append(ln([(246+k*17+hx,784-k*15+hy),(268+k*17+hx,776-k*15+hy),(276+k*15+hx,756-k*13+hy)],"#0c0202",3.6,.9))
# skirt of hanging plates
for i,(a,b,c,d) in enumerate([(438,520,500,366),(744,806,880,740)]): g.append(plates((a if i==0 else 720,628),(b if i==0 else 802,628),(c if i==0 else 874,846),(d if i==0 else 742,846),5,5,8))
g.append(plates((512,636),(612,640),(606,880),(470,872),5,6,8)); g.append(plates((628,640),(728,636),(770,872),(634,880),5,6,8))
# body armour
g.append(plates((462,392),(778,392),(752,640),(488,640),6,13,18))
ch=blob([(470,376),(520,352),(620,392),(720,352),(770,376),(764,450),(700,476),(620,484),(540,476),(476,450)],12)
g.append(shade(ch,"#b21b13","#4f0507","#ff7a58",edge=E,edgew=4,off=(-10,-12),blur=10))
g.append(f'<g fill="none" stroke="#e6b45f" stroke-width="4.4"><circle cx="620" cy="432" r="27"/><path d="M620 405v54M597 418l46 28M643 418l-46 28"/></g><path d="{line([(486,386),(530,366),(620,404),(710,366),(754,386)])}" fill="none" stroke="#e6b45f" stroke-width="5"/>')
# sash
def flat(p,c="#17090a",e="#d9a04a"): return f'<path d="{path(spline(p,10,True))}" fill="{c}" stroke="{E}" stroke-width="3.6"/>'
g.append(flat([(478,606),(620,624),(762,606),(768,650),(620,670),(472,650)])); 
for k,(y0,o) in enumerate([(619,.9),(633,.45),(647,.9)]): g.append(ln([(478,y0-6),(620,y0+12),(762,y0-6)],"#c8923f",3 if k!=1 else 2,o))
for p in ([(600,650),(622,650),(600,740),(574,842),(536,832),(572,730)],[(620,650),(646,650),(678,734),(716,806),(680,826),(644,742)]): g.append(flat(p)); 
g.append(ln([(610,664),(588,740),(556,832)],"#c8923f",2.6,.8)); g.append(ln([(634,664),(662,738),(698,812)],"#c8923f",2.6,.8))
g.append(flat([(594,622),(646,622),(654,656),(620,672),(586,656)],"#241011")); g.append(ln([(600,632),(620,640),(640,632)],"#c8923f",3,.9))
# shoulder guards
g.append(plates((366,372),(492,352),(458,590),(296,606),7,7,16)); g.append(plates((748,352),(874,372),(944,606),(782,590),7,7,16))
for a,b in (((360,366),(496,346)),((744,346),(880,366))): g.append(f'<path d="M{a[0]} {a[1]}Q{(a[0]+b[0])/2} {min(a[1],b[1])-22} {b[0]} {b[1]}" stroke="{E}" stroke-width="17" fill="none" stroke-linecap="round"/><path d="M{a[0]} {a[1]}Q{(a[0]+b[0])/2} {min(a[1],b[1])-22} {b[0]} {b[1]}" stroke="#e6b45f" stroke-width="8" fill="none" stroke-linecap="round"/>')
# neck guard of the helmet
for r in range(4,-1,-1):
    w=118+r*21; yy=238+r*25
    pth=blob([(C-w,yy+30),(C-w+6,yy-6),(C-78,yy-46),(C+78,yy-46),(C+w-6,yy-6),(C+w,yy+30),(C+w*.62,yy+18),(C,yy+4),(C-w*.62,yy+18)],10)
    g.append(shade(pth,"#b41c14","#4a0507","#ff7a58",edge=E,edgew=3.6,off=(-4,-9),blur=7))
    for k in range(-7,8):
        if abs(k)<3: continue
        kx=C+k*w/7.7; g.append(f'<path d="M{kx:.0f} {yy+6-abs(k)*.2:.0f}v13" stroke="{E}" stroke-width="6"/><path d="M{kx:.0f} {yy+6-abs(k)*.2:.0f}v13" stroke="#f0c978" stroke-width="2.8"/>')
# face: shadow, lit eyes, iron mask
g.append(f'<path d="{blob([(530,216),(620,196),(710,216),(716,286),(690,352),(620,390),(550,352),(524,286)],12)}" fill="#070102" stroke="{E}" stroke-width="4"/>')
mask=blob([(534,290),(574,300),(606,276),(634,276),(666,300),(706,290),(698,336),(664,376),(620,398),(576,376),(542,336)],12)
g.append(shade(mask,"#52181a","#150405","#c04a36",edge=E,edgew=3.6,off=(-6,-8),blur=6))
g.append(f'<path d="{blob([(572,340),(620,330),(668,340),(658,368),(620,376),(582,368)],10)}" fill="#0a0203"/><path d="M586 344l7 13 8-15 8 15 9-16 9 16 8-15 8 15 7-13" fill="none" stroke="#f0dcbc" stroke-width="4.4" stroke-linejoin="round"/>')
g.append(ln([(606,286),(598,312),(620,322),(642,312),(634,286)],"#150405",4,1)); 
for s in (-1,1):
    g.append(f'<path d="M{C+s*20} {270}L{C+s*74} {250}L{C+s*66} {268}Z" fill="{"#eafff0" if WIN else "#ffd9a0"}"/><path d="M{C+s*20} {270}L{C+s*74} {250}L{C+s*66} {268}Z" fill="none" stroke="{"#37ff8a" if WIN else "#ff4a2a"}" stroke-width="{7 if WIN else 4}" opacity=".7"/>')
    g.append(ln([(C+s*12,326),(C+s*50,322),(C+s*92,344)],"#e9dcc8",7,.95)); g.append(ln([(C+s*16,332),(C+s*52,334),(C+s*84,362)],"#e9dcc8",5,.85))
# helmet bowl, ribs, brim
bowl=blob([(C-116,222),(C-106,140),(C-60,84),(C,66),(C+60,84),(C+106,140),(C+116,222),(C,204)],14)
g.append(shade(bowl,"#a81811","#3d0406","#ff7a58",edge=E,edgew=4,off=(-16,-16),blur=14))
for k in range(-4,5): g.append(f'<path d="M{C+k*7} 72Q{C+k*25} 120 {C+k*27} {212-abs(k)*-1.5:.0f}" fill="none" stroke="#2a0304" stroke-width="3.4"/><path d="M{C+k*7-2} 74Q{C+k*25-3} 120 {C+k*27-3} 208" fill="none" stroke="#ff9a78" stroke-width="1.4" opacity=".55"/>')
g.append(f'<ellipse cx="{C}" cy="70" rx="24" ry="10" fill="#d9a04a" stroke="{E}" stroke-width="3.4"/>')
brim=blob([(C-134,226),(C-70,188),(C,178),(C+70,188),(C+134,226),(C+88,244),(C,226),(C-88,244)],12)
g.append(shade(brim,"#1f0a0b","#070102","#7a3226",edge="#d9a04a",edgew=4.6,off=(-4,-7),blur=6))
# the golden crescent
moon=path([*(spline([(C-22,176),(C-118,120),(C-172,20),(C-166,-70)],20)),*(spline([(C-166,-70),(C-136,16),(C-82,92),(C,122),(C+82,92),(C+136,16),(C+166,-70)],20)),*(spline([(C+166,-70),(C+172,20),(C+118,120),(C+22,176)],20))])
g.append(shade(moon,"#e0a847","#7a4414","#fff0b8",edge=E,edgew=4,off=(-5,-9),blur=6)); g.append(f'<circle cx="{C}" cy="158" r="21" fill="#8c1410" stroke="#d9a04a" stroke-width="5"/>')
# splashes of blood on the armour
import importlib.util
q2=random.Random(3)
sp="".join(f'<circle cx="{q2.gauss(540,90):.0f}" cy="{q2.gauss(560,150):.0f}" r="{q2.random()**2*10+1.5:.1f}"/>' for _ in range(46))
g.append(f'<g fill="#5e0206" opacity=".9">{sp}</g>')
# the feet sink into the dark
fade='<linearGradient id="fd" x1="0" y1="0" x2="0" y2="1"><stop offset=".78" stop-color="#fff"/><stop offset=".97" stop-color="#fff" stop-opacity=".12"/></linearGradient><mask id="fm" maskUnits="userSpaceOnUse" x="0" y="-100" width="1300" height="1500"><rect y="-100" width="1300" height="1500" fill="url(#fd)"/></mask>'
name="samurai-win" if WIN else "samurai"
im=render(svg(W,H,f'<g transform="translate({LEFT} 84) scale(.96)">{"".join(g)}</g>',fade),W,H,name,1.25)
if WIN: im=relight(relight(im,"#4dff94",(12,-10),1,.1,"#03140c",3,.45),"#4dff94",(-12,-6),1,0,"#03140c",3,0)
else: im=relight(im,"#ff9a55",(12,-10),.95,.12,"#14030a",3,.55)
a=np.asarray(im).astype(float)/255; k=im.width/W
m=Image.new("L",im.size,0); from PIL import ImageDraw as _D; d=_D.Draw(m); q=[((x*.96+LEFT)*k,(y*.96+84)*k) for x,y in ([(-60,640),(-60,760),(-440,860),(-440,700)] if WIN else [(235,930),(190,1010),(160,1180),(110,1420),(0,1420),(0,1130),(60,1030),(130,930)])]; d.polygon(q,fill=255)  # BLOOD
m=gaussian_filter(np.asarray(m).astype(float)/255,4); r,gg,b=a[...,0],a[...,1],a[...,2]; warm=smooth(.12,.34,r-b)*m; lum=(r*.5+gg*.4+b*.1)
red=np.stack([np.clip(.34+lum*.75,0,1),lum*.10+.01,lum*.08+.02],-1); a[...,:3]=a[...,:3]*(1-warm[...,None])+red*warm[...,None]
im=Image.fromarray((np.clip(a,0,1)*255+.5).astype(np.uint8)); im.save(f"{name}-final.png" if WIN else "samurai-final.png")
