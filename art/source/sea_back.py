from kit import *; from clouds import *
W,H=2400,1500; HZ=960
y,x=np.mgrid[0:H,0:W]
sky=ramp(np.clip(y/HZ,0,1),[(0,"#0d5f9e"),(.4,"#2f9bc6"),(.72,"#86d0d4"),(.9,"#fbe0ae"),(1,"#ffd08a")])
sun=np.exp(-np.hypot((x-700)/620,(y-HZ+150)/360)**1.4*1.6); sky=1-(1-sky)*(1-hexc("#ffdf9c")*sun[...,None]*.75)
im=toimg(sky).convert("RGBA")
c=[cumulus(420,820,900,430,3,"#fff8ea","#ffdcb4","#7fb0cf",80),cumulus(1950,800,1250,640,7,"#fffaf0","#ffd9ae","#6aa3c8",120),cumulus(1180,880,820,250,11,"#fff4e0","#ffd2a0","#8cb9cc",60),cumulus(60,920,620,240,15,"#fff4e0","#ffd2a0","#8cb9cc",50),cumulus(2350,930,700,220,19,"#fff4e0","#ffcf9c","#86b4cb",50)]
# island: a tall rock with a waterfall, palms, and a far lighthouse
def rock(pts,base,dark,light): return shade(blob(pts,10),base,dark,light,off=(-16,-12),blur=12)
isl=rock([(250,990),(290,860),(262,760),(330,690),(360,560),(450,520),(540,560),(566,660),(640,720),(650,850),(720,990)],"#6f8f7c","#2a5560","#d9c99a")
isl+=shade(blob([(310,700),(350,560),(430,500),(520,520),(580,600),(560,660),(500,640),(440,680),(380,660)],10),"#3f8f63","#1b5350","#a8cf78",off=(-10,-14),blur=9)
isl+=f'<path d="{ribbon([(470,640),(478,760),(470,880),(474,985)],[16,20,24,42],cap=False)}" fill="#eafaf6" opacity=".93"/><ellipse cx="474" cy="978" rx="66" ry="16" fill="#fff" opacity=".7"/>'
isl+=rock([(700,990),(740,910),(800,880),(850,930),(900,990)],"#6f8f7c","#2a5560","#d9c99a")+rock([(40,990),(70,900),(120,860),(170,920),(200,990)],"#7c9a8a","#356270","#e0d0a4")
def palm(px,py,h,l):
    o=f'<path d="{ribbon([(px,py),(px+l*.3,py-h*.5),(px+l,py-h)],[11,8,6])}" fill="#5a4636"/>'
    for a in (-160,-125,-90,-50,-15,20,200): ca,sa=math.cos(math.radians(a)),math.sin(math.radians(a)); o+=f'<path d="{ribbon([(px+l,py-h),(px+l+ca*h*.32,py-h+sa*h*.3-6),(px+l+ca*h*.56,py-h+sa*h*.2+h*.14)],[4,15,2])}" fill="#2c7a55"/>'
    return o
isl+=palm(770,900,120,-20)+palm(810,900,150,30)+palm(620,740,100,26)+palm(300,720,90,-18)
# a sea serpent far off, looping in and out of the water
ser="".join(f'<path d="{ribbon([(px-w,1002),(px-w*.55,1002-h*.8),(px,1002-h),(px+w*.55,1002-h*.8),(px+w,1002)],[t*.8,t,t*1.1,t,t*.8],cap=False)}" fill="#2f7f86"/><path d="{ribbon([(px-w*.9,996),(px-w*.5,1002-h*.86),(px,1002-h-t*.34),(px+w*.5,1002-h*.86)],[2,t*.22,t*.26,3],cap=False)}" fill="#a8ddc6"/>' for px,w,h,t in [(1130,62,70,34),(1260,48,48,27),(1360,34,30,20)])
ser+=f'<path d="{ribbon([(1000,1002),(1010,900),(980,830),(924,822),(880,846)],[36,36,34,40,16])}" fill="#2f7f86"/><path d="{ribbon([(1022,996),(1030,900),(1000,816),(940,800)],[2,9,10,3])}" fill="#a8ddc6"/><circle cx="930" cy="818" r="6" fill="#fff1b8"/><path d="M975 806l22 -34l4 34zM1000 828l30 -24l-8 34zM1016 866l32 -12l-14 30z" fill="#e8a24c"/>'
fx=render(svg(W,H,"".join(c)+isl+ser,PUFF),W,H,"sea-fx"); im.alpha_composite(fx)
a=np.asarray(im.convert("RGB")).astype(float)/255
depth=np.clip((y-HZ-20)/(H-HZ-20),0,1); wn=noise(W,H,1.9,5,(6,1)); wn2=noise(W,H,2.6,6,(3.5,1))
rows=np.sin(np.clip(y-HZ,0,None)**.72*1.25+(wn2-.5)*26); crest=smooth(.35,1,rows*.6+(wn-.5)*1.5)
sea=ramp(depth,[(0,"#8fdcd0"),(.12,"#35a9b4"),(.45,"#0f7595"),(1,"#083f68")]); sea=sea*(.8+.4*(wn2[...,None]-.5)+.18*rows[...,None])
ry=np.clip(HZ-(y-HZ)*1.2-(wn-.5)*130,0,HZ-1); ref=np.stack([map_coordinates(a[...,i],[ry,x],order=1) for i in range(3)],-1); k=(.5*(1-depth)**1.6)[...,None]; sea=sea*(1-k)+ref*k
sea=1-(1-sea)*(1-hexc("#fff3d8")*(crest*(.16+.62*depth))[...,None]); glint=np.exp(-((x-700)/(150+420*depth))**2)*smooth(.6,.85,wn); sea=1-(1-sea)*(1-hexc("#ffe2a0")*glint[...,None]*.7)
mk=smooth(HZ+20,HZ+24,y+(wn-.5)*6)[...,None]; a=a*(1-mk)+sea*mk
toimg(grain(a,.01)).save("sea-back.png")
# the near waves, a separate strip that rocks in front of the ship
S=420; yy,xx=np.mgrid[0:S,0:W]; al=np.zeros((S,W)); col=np.zeros((S,W,3))
for i,(b,amp,c1,c2) in enumerate([(70,34,"#1d8ba0","#0b5a80"),(170,44,"#137493","#08466e"),(280,50,"#0d5d82","#062f54")]):
    top=b+amp*(.55*np.sin(xx/ (150+40*i)+i*2.1)+.3*np.sin(xx/(61+9*i)+i)+.15*np.sin(xx/23.+i*3)); dd=yy-top; mk=smooth(-1,1,dd)
    c=ramp(np.clip(dd/190,0,1),[(0,c1),(1,c2)]); foam=np.exp(-np.clip(dd,0,None)/7.)*.95+smooth(.62,.8,noise(W,S,1.8,50+i,(4,1)))*np.exp(-np.clip(dd,0,None)/48)*.75
    c=1-(1-c)*(1-hexc("#fffaf0")*np.clip(foam,0,1)[...,None]); col=col*(1-mk[...,None])+c*mk[...,None]; al=np.maximum(al,mk)
Image.fromarray((np.dstack([np.clip(col,0,1),al])*255+.5).astype(np.uint8),"RGBA").save("sea-front.png")
