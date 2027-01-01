from kit import *
W,H=1300,1000
base,dark,light="#cdc5cf","#4a4375","#fff0dc"
def limb(p,w,**k):
    kk=dict(off=(-17,-21),blur=10); d=ribbon(p,w,puff=k.pop("puff",.1),puffs=k.pop("puffs",3)); kk.update(k)
    return shade(d,base,dark,light,edge="#2b2547",edgew=3.4,**kk),d
def rim(d,c="#ffb48a",dx=7,dy=8,w=9,o=.75):
    i=uid("r"); return f'<clipPath id="{i}"><path d="{d}"/></clipPath><path d="{d}" clip-path="url(#{i})" fill="none" stroke="{c}" stroke-width="{w}" opacity="{o}" transform="translate(0 0)" stroke-dasharray="none" style="mix-blend-mode:screen" mask="url(#lowright)"/>'
def fold(p,w=3,o=.5): return f'<path d="{line(p)}" fill="none" stroke="#4a4370" stroke-width="{w}" stroke-linecap="round" opacity="{o}"/>'
def ring(p,w,c="#e0673c",o=1): return f'<path d="{line(p)}" fill="none" stroke="#2b2547" stroke-width="{w+6}"/><path d="{line(p)}" fill="none" stroke="{c}" stroke-width="{w}" opacity="{o}"/>'
def boot(x,y,a,flip=1):
    b=blob([(-34,-40),(20,-46),(46,-20),(96,6),(128,34),(118,58),(40,62),(-34,58),(-46,10)],10)
    sole=blob([(-46,46),(40,50),(124,42),(132,58),(118,74),(36,78),(-44,74)],10)
    return f'<g transform="translate({x} {y}) rotate({a}) scale(1 {flip})">{shade(sole,"#6a6390","#332c55","#9c93bd",edge="#2b2547",edgew=3.4)}{shade(b,base,dark,light,edge="#2b2547",edgew=3.4,off=(-8,-12*flip))}{fold([(-20,-10),(10,0),(36,-8)])}{fold([(20,20),(60,20),(96,14)])}</g>'
def glove(x,y,a,pts):
    return f'<g transform="translate({x} {y}) rotate({a})">'+"".join(shade(ribbon(p,w),"#cfc8cf","#544c7c","#fff3e2",off=(-4,-5),blur=4,edge="#2b2547",edgew=3.2) for p,w in pts)+'</g>'
g=[]
# hose drifting behind
g.append(f'<path d="{line([(470,560),(380,690),(480,790),(660,800),(780,880),(960,900)])}" fill="none" stroke="#2b2547" stroke-width="25" stroke-linecap="round"/><path d="{line([(470,560),(380,690),(480,790),(660,800),(780,880),(960,900)])}" fill="none" stroke="#8c83ad" stroke-width="17" stroke-linecap="round"/><path d="{line([(470,560),(380,690),(480,790),(660,800),(780,880),(960,900)])}" fill="none" stroke="#5b527f" stroke-width="17" stroke-dasharray="4 9"/>')
# far arm, folded behind the helmet
a,_=limb([(470,420),(330,500),(218,440),(232,320),(300,250)],[104,112,98,92,80],puffs=5); g.append(a)
# backpack
pack=blob([(398,392),(500,360),(560,420),(560,600),(520,690),(420,690),(366,620),(360,470)],14)
g.append(shade(pack,"#a79fc0","#40386a","#e6dce6",edge="#2b2547",edgew=3.6)); g.append(fold([(392,560),(430,600),(500,610)],4))
# far leg, stretched out
b1=boot(1120,742,18); g.append(b1)
a,_=limb([(690,610),(860,650),(1000,690),(1112,728)],[150,138,112,98],puffs=5); g.append(a)
g.append(ring([(1066,664),(1076,714),(1052,760)],15))
# torso
torso=blob([(440,372),(560,352),(660,430),(742,540),(736,650),(650,690),(560,660),(480,590),(424,480)],16)
g.append(shade(torso,base,dark,light,edge="#2b2547",edgew=3.6,off=(-20,-24),blur=14))
for f in ([(520,640),(560,600),(570,560)],[(610,668),(640,620),(640,580)],[(690,600),(660,560),(650,530)]): g.append(fold(f,3.4))
g.append(f'<path d="{line([(604,676),(690,612),(744,560)])}" fill="none" stroke="#2b2547" stroke-width="24"/><path d="{line([(604,676),(690,612),(744,560)])}" fill="none" stroke="#8c83ad" stroke-width="17"/>')
# chest controls
g.append(f'<g transform="translate(588 470) rotate(38)"><rect x="-58" y="-40" width="112" height="82" rx="13" fill="#3d3563" stroke="#2b2547" stroke-width="3.4"/><rect x="-50" y="-34" width="98" height="68" rx="9" fill="#b9b0c9"/><rect x="-41" y="-25" width="44" height="27" rx="4" fill="#171433"/><path d="M-36 -8l8-9 8 5 9-11 6 4" stroke="#7df0c0" stroke-width="2.6" fill="none"/><circle cx="20" cy="-14" r="8" fill="#e0673c"/><circle cx="38" cy="-14" r="5" fill="#f3c46a"/><path d="M-38 16h46M20 8v16M34 8v16" stroke="#5b527f" stroke-width="6" stroke-linecap="round"/></g>')
# near leg, knee up
b2=boot(962,770,-4); g.append(b2)
a,d=limb([(672,622),(770,520),(858,410),(930,520),(950,640),(958,742)],[158,150,136,122,108,94],puffs=7); g.append(a)
for f in ([(804,402),(842,432),(884,430)],[(880,470),(916,468),(946,446)],[(700,560),(730,590),(770,600)],[(930,590),(960,596),(990,586)]): g.append(fold(f,3.4))
g.append(ring([(900,690),(950,706),(1006,696)],15))
# helmet
hx,hy=430,262
g.append(f'<path d="{line([(372,386),(450,420),(540,386)])}" fill="none" stroke="#2b2547" stroke-width="50" stroke-linecap="round"/><path d="{line([(372,386),(450,420),(540,386)])}" fill="none" stroke="#9990b6" stroke-width="42" stroke-linecap="round"/><path d="{line([(376,378),(450,410),(534,378)])}" fill="none" stroke="#e7dfe4" stroke-width="10" stroke-linecap="round"/>')
hel=blob([(hx-148,hy+6),(hx-110,hy-104),(hx,hy-150),(hx+110,hy-106),(hx+150,hy+4),(hx+114,hy+104),(hx,hy+142),(hx-114,hy+106)],14)
g.append(shade(hel,base,dark,light,edge="#2b2547",edgew=4,off=(-22,-24),blur=16))
g.append(f'<circle cx="{hx+138}" cy="{hy+20}" r="27" fill="#8c83ad" stroke="#2b2547" stroke-width="3.6"/><circle cx="{hx+136}" cy="{hy+17}" r="15" fill="#d9d1de"/>')
vis=blob([(hx-122,hy+2),(hx-92,hy-76),(hx-6,hy-102),(hx+78,hy-78),(hx+108,hy+4),(hx+76,hy+76),(hx-8,hy+96),(hx-92,hy+74)],14)
ci=uid("v")
candles=""; r=random.Random(7); p=42
for i in range(11):
    o=p; p=max(6,min(92,p+r.uniform(-16,20))); xx=hx-78+i*15; top,bot=max(o,p),min(o,p); up=p>=o
    candles+=f'<path d="M{xx} {hy+44-top-7}V{hy+44-bot+7}" stroke="{"#ffd9a8" if up else "#b06a9c"}" stroke-width="1.8"/><rect x="{xx-4}" y="{hy+44-top:.1f}" width="8" height="{max(3,top-bot):.1f}" fill="{"#ffd9a8" if up else "#b06a9c"}"/>'
g.append(f'''<defs><clipPath id="{ci}"><path d="{vis}"/></clipPath><linearGradient id="vg" x1=".1" y1="0" x2=".9" y2="1"><stop offset="0" stop-color="#16122e"/><stop offset=".5" stop-color="#2d1f4e"/><stop offset=".78" stop-color="#8a4563"/><stop offset="1" stop-color="#f0a47c"/></linearGradient><filter id="s6"><feGaussianBlur stdDeviation="6"/></filter></defs>
<g clip-path="url(#{ci})"><path d="{vis}" fill="url(#vg)"/><g opacity=".8" transform="rotate(-7 {hx} {hy})">{candles}</g>
<path d="{blob([(hx-112,hy-6),(hx-80,hy-72),(hx-10,hy-94),(hx-30,hy-76),(hx-74,hy-48),(hx-96,hy+2)],12)}" fill="#fff" opacity=".62"/><ellipse cx="{hx+76}" cy="{hy+60}" rx="46" ry="16" transform="rotate(-42 {hx+76} {hy+60})" fill="#ffdcb0" opacity=".55" filter="url(#s6)"/></g>
<path d="{vis}" fill="none" stroke="#2b2547" stroke-width="12"/><path d="{vis}" fill="none" stroke="#c9a06a" stroke-width="5.5"/>''')
# near arm resting on the knee
a,_=limb([(560,452),(640,560),(760,520),(866,400)],[118,116,98,82],puffs=5); g.append(a)
for f in ([(600,560),(630,540),(640,510)],[(660,610),(676,580),(672,556)]): g.append(fold(f,3.4))
g.append(ring([(800,420),(832,436),(852,470)],15))
# patch: the site's own yin-yang
g.append('<g transform="translate(590 530) rotate(-20)"><circle r="25" fill="#f4ecdc" stroke="#2b2547" stroke-width="3.4"/><path d="M0 -22a22 22 0 0 1 0 44a11 11 0 0 1 0 -22a11 11 0 0 0 0 -22z" fill="#16122e"/><circle cy="-11" r="3.6" fill="#16122e"/><circle cy="11" r="3.6" fill="#f4ecdc"/></g>')
# hand with the cigarette
g.append(glove(884,384,0,[([(-14,18),(26,2),(54,-4)],[74,70,58])]))
g.append('<g transform="translate(962 330) rotate(-24)"><path d="M-20 0H86" stroke="#2b2547" stroke-width="19" stroke-linecap="butt"/><path d="M-18 0H10" stroke="#d98a4c" stroke-width="13"/><path d="M10 0H76" stroke="#fdf6ea" stroke-width="13"/><path d="M76 0H90" stroke="#ff7a3c" stroke-width="13"/><path d="M84 0H91" stroke="#ffe0a0" stroke-width="9"/></g>')
g.append(glove(884,384,0,[([(44,-34),(78,-52),(98,-38)],[32,30,26]),([(50,-10),(88,-24),(108,-8)],[32,30,26]),([(40,22),(76,16),(90,30)],[32,30,26]),([(-6,-12),(10,-46),(40,-58)],[34,32,27])]))
body="".join(g)
im=render(svg(W,H,body),W,H,"astronaut",1.4)
im.save("astronaut-final.png")
