from kit import *; from clouds import *; from PIL import ImageDraw
W,H=2400,1500
y,x=np.mgrid[0:H,0:W]
sky=ramp(np.clip(y/1150,0,1),[(0,"#1b1a52"),(.3,"#4a3a92"),(.55,"#a65bb0"),(.75,"#f08bab"),(.9,"#ffc09c"),(1,"#ffe0b0")])
r=np.random.default_rng(3); st=np.zeros((H,W,3))
for i in range(700):
    sx,sy=int(r.integers(2,W-2)),int(r.integers(2,620)); st[sy:sy+2,sx:sx+2]+=r.random()**2*(1-sy/640)
sky=1-(1-sky)*(1-np.clip(st+gaussian_filter(st,(4,4,0))*9,0,1))
im=toimg(sky).convert("RGBA")
c=[cumulus(520,980,1100,560,5,"#ffe9e0","#ff9fb8","#6a4aa0",110),cumulus(1760,960,1300,700,9,"#fff0e4","#ffa3b6","#6346a0",140),cumulus(1150,1040,800,260,13,"#ffe6d0","#ff9aa8","#8a58a8",60),cumulus(2350,1060,800,330,17,"#ffe6d0","#ff9aa8","#7a50a6",60),cumulus(30,1060,700,300,23,"#ffe6d0","#ff9aa8","#7a50a6",60)]
moon='<radialGradient id="mg"><stop offset=".3" stop-color="#ffdcd8" stop-opacity=".5"/><stop offset="1" stop-color="#ffdcd8" stop-opacity="0"/></radialGradient><circle cx="980" cy="250" r="80" fill="#fff2dc"/><circle cx="980" cy="250" r="230" fill="url(#mg)"/><circle cx="955" cy="232" r="15" fill="#f3d2cf" opacity=".7"/><circle cx="1004" cy="276" r="22" fill="#f3d2cf" opacity=".6"/>'
im.alpha_composite(render(svg(W,H,moon+"".join(c),PUFF),W,H,"anime-clouds"))
def city(seed,h0,h1,wmin,wmax,body,wins,dens,base):
    r=random.Random(seed); L=Image.new("RGBA",(W,H),(0,0,0,0)); d=ImageDraw.Draw(L); X=-20
    while X<W+20:
        w=r.randint(wmin,wmax); h=r.randint(h0,h1); t=base-h; d.rectangle([X,t,X+w,H],fill=body)
        if r.random()<.5: d.rectangle([X+w*.2,t-26,X+w*.6,t],fill=body)
        if r.random()<.4: d.line([X+w*.75,t-90,X+w*.75,t],fill=body,width=5); d.ellipse([X+w*.75-5,t-96,X+w*.75+5,t-86],fill=(255,90,110,255))
        sx,sy=r.choice([(15,20),(18,24),(22,20)])
        for wy in range(t+14,H,sy):
            for wx in range(X+9,X+w-12,sx):
                if r.random()<dens: d.rectangle([wx,wy,wx+sx-8,wy+sy-11],fill=r.choice(wins))
        if r.random()<.26 and w>110:
            col=r.choice([(255,106,168,255),(102,224,232,255),(255,208,106,255)]); sh=r.randint(70,130); d.rectangle([X+10,t+20,X+44,t+20+sh],fill=(30,20,60,255),outline=col,width=5)
            for k in range(3): d.rectangle([X+19,t+32+k*sh//3.4,X+35,t+32+k*sh//3.4+12],fill=col)
        X+=w+r.randint(0,6)
    return L
im.alpha_composite(city(3,120,340,80,170,(132,82,160,255),[(255,206,170,150)],.14,1170))
im.alpha_composite(city(8,80,330,100,210,(76,50,124,255),[(255,214,150,230),(255,170,190,200)],.24,1260))
im.alpha_composite(city(14,40,230,130,270,(38,28,78,255),[(255,220,150,255),(140,230,240,230),(255,160,196,240)],.24,1330))
a=np.asarray(im.convert("RGB")).astype(float)/255
gl=gaussian_filter(np.clip(a-.7,0,1)*(y>900)[...,None],(18,18,0)); a=1-(1-a)*(1-gl*1.1)
im=toimg(grain(a,.008)).convert("RGBA")
g=[]
# wheel, wires
cx,cy,R=420,1000,215
g.append(f'<g stroke="#33245f" fill="none"><circle cx="{cx}" cy="{cy}" r="{R}" stroke-width="10"/><circle cx="{cx}" cy="{cy}" r="{R-26}" stroke-width="4"/>'+"".join(f'<path d="M{cx} {cy}L{cx+R*math.cos(k*.3927):.0f} {cy+R*math.sin(k*.3927):.0f}" stroke-width="4"/>' for k in range(16))+f'<path d="M{cx} {cy}L{cx-120} {cy+330}M{cx} {cy}L{cx+120} {cy+330}" stroke-width="15"/></g>'+"".join(f'<circle cx="{cx+R*math.cos(k*.3927):.0f}" cy="{cy+R*math.sin(k*.3927)+14:.0f}" r="17" fill="{["#ff6aa8","#66e0e8","#ffd06a"][k%3]}" stroke="#33245f" stroke-width="4"/>' for k in range(16)))
for a0,b0,s in [(330,250,120),(370,310,110),(420,392,90)]: g.append(f'<path d="M-10 {a0}Q900 {a0+s+150} 2410 {b0}" stroke="#231a4c" stroke-width="5" fill="none"/>')
im.alpha_composite(render(svg(W,H,"".join(g)),W,H,"anime-fx")); im.save("anime-back.png")
