"""Small painting kit: splines, puffy limbs, soft shading, noise and rendering."""
import numpy as np, subprocess, os, time, math, random
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
HERE=os.path.dirname(os.path.abspath(__file__))
CH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
_n=[0]
def uid(p="u"):
    _n[0]+=1; return f"{p}{_n[0]}"
def spline(pts,n=18,closed=False):
    p=np.array(pts,float); out=[]
    k=len(p)
    rng=range(k) if closed else range(k-1)
    for i in rng:
        a=p[(i-1)%k] if closed or i>0 else 2*p[0]-p[1]
        b=p[i]; c=p[(i+1)%k]
        d=p[(i+2)%k] if closed or i+2<k else 2*p[-1]-p[-2]
        for j in range(n):
            t=j/n
            out.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
    if not closed: out.append(p[-1])
    return np.array(out)
def path(pts,close=True): return "M"+"L".join(f"{x:.1f} {y:.1f}" for x,y in pts)+("Z" if close else "")
def blob(pts,n=18): return path(spline(pts,n,True))
def line(pts,n=18): return path(spline(pts,n),False)
def ribbon(pts,widths,n=18,puff=0,puffs=0,cap=True):
    """A limb: a spline with a width along it. puff adds soft bulges."""
    c=spline(pts,n); m=len(c)
    w=np.interp(np.linspace(0,1,m),np.linspace(0,1,len(widths)),widths)/2
    if puff: w=w*(1+puff*np.abs(np.sin(np.linspace(0,math.pi*puffs,m)))-puff/2)
    t=np.gradient(c,axis=0); t/=np.maximum(1e-6,np.hypot(t[:,0],t[:,1]))[:,None]
    nrm=np.stack([-t[:,1],t[:,0]],1)
    L=c+nrm*w[:,None]; R=c-nrm*w[:,None]
    def capp(center,tan,r,sgn):
        a0=math.atan2(tan[1],tan[0]); return [center+r*np.array([math.cos(a0+sgn*math.pi/2-sgn*a),math.sin(a0+sgn*math.pi/2-sgn*a)]) for a in np.linspace(0,math.pi,10)[1:-1]]
    pts=list(L)
    if cap: pts+=capp(c[-1],t[-1],w[-1],1)
    pts+=list(R[::-1])
    if cap: pts+=capp(c[0],-t[0],w[0],1)
    return path(pts)
def shade(d,base,dark,light,off=(-14,-16),blur=9,edge=None,edgew=0,extra="",hi=.9):
    """Fills a shape with soft light coming from the side that off points to."""
    i=uid("c"); f=uid("b")
    dx,dy=off
    return f'''<g><defs><clipPath id="{i}"><path d="{d}"/></clipPath><filter id="{f}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="{blur}"/></filter></defs>
<g clip-path="url(#{i})"><path d="{d}" fill="{dark}"/><path d="{d}" fill="{base}" transform="translate({dx} {dy})" filter="url(#{f})"/><path d="{d}" fill="{light}" opacity="{hi}" transform="translate({dx*2.6} {dy*2.6})" filter="url(#{f})"/>{extra}</g>{f'<path d="{d}" fill="none" stroke="{edge}" stroke-width="{edgew}" stroke-linejoin="round"/>' if edge else ''}</g>'''
def svg(w,h,body,defs=""): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}"><defs>{defs}</defs>{body}</svg>'
def render(markup,w,h,name,scale=1):
    src=f"{HERE}/{name}.svg"; out=f"{HERE}/{name}.png"; page=f"{HERE}/{name}.html"
    open(src,"w").write(markup)
    open(page,"w").write(f'<!doctype html><style>*{{margin:0}}html,body{{background:transparent;overflow:hidden}}svg{{display:block}}</style>{markup}')
    if os.path.exists(out): os.remove(out)
    p=subprocess.Popen([CH,"--headless=new",f"--user-data-dir={HERE}/prof-{name}","--no-first-run","--hide-scrollbars",f"--force-device-scale-factor={scale}","--default-background-color=00000000",f"--window-size={w},{h}","--timeout=4000",f"--screenshot={out}","file://"+page],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    for _ in range(120):
        if p.poll() is not None: break
        if os.path.exists(out) and os.path.getsize(out)>0: time.sleep(.5); break
        time.sleep(.25)
    p.kill()
    return Image.open(out).convert("RGBA")
def noise(w,h,beta=2.2,seed=1,stretch=(1,1)):
    """Cloudy noise from 0 to 1. A bigger beta is smoother."""
    r=np.random.default_rng(seed); fx=np.fft.fftfreq(w)*w*stretch[0]; fy=np.fft.fftfreq(h)*w*stretch[1]*(1)
    f=np.hypot(fx[None,:],fy[:,None]*(w/w)); f[0,0]=1
    s=np.fft.fft2(r.standard_normal((h,w)))*f**(-beta/2); s[0,0]=0
    n=np.real(np.fft.ifft2(s)); lo,hi=np.percentile(n,[.5,99.5]); return np.clip((n-lo)/(hi-lo),0,1)
def warp(img,dx,dy,amount):
    h,w=img.shape[:2]; y,x=np.mgrid[0:h,0:w]
    return map_coordinates(img,[y+(dy-.5)*amount,x+(dx-.5)*amount],order=1,mode="reflect")
def hexc(s): return np.array([int(s[i:i+2],16) for i in (1,3,5)])/255
def ramp(v,stops):
    """stops: [(position, '#rrggbb')]"""
    xs=[s[0] for s in stops]; cs=np.array([hexc(s[1]) for s in stops])
    return np.stack([np.interp(v,xs,cs[:,i]) for i in range(3)],-1)
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def grain(rgb,amount=.018,seed=5): return np.clip(rgb+np.random.default_rng(seed).normal(0,amount,rgb.shape[:2])[...,None],0,1)
def toimg(rgb): return Image.fromarray((np.clip(rgb,0,1)*255+.5).astype(np.uint8))
def over(base,top,xy=(0,0),scale=1):
    t=top if scale==1 else top.resize((round(top.width*scale),round(top.height*scale)),Image.LANCZOS)
    b=base.convert("RGBA"); b.alpha_composite(t,xy) if xy[0]>=0 and xy[1]>=0 else b.paste(t,xy,t); return b
def relight(im,rim="#ff8a50",d=(10,-8),amount=.9,dark=.35,tint="#1a0408",soft=3,low=.5):
    """Darkens a figure towards the bottom and lights the edge that faces d."""
    a=np.asarray(im).astype(float)/255; al=a[...,3]; rgb=a[...,:3]; h,w=al.shape
    s=np.roll(np.roll(al,-d[1],0),-d[0],1); e=gaussian_filter(np.clip(al-s,0,1),soft)*al
    fall=np.linspace(0,1,h)[:,None]**1.3
    k=(dark+low*fall)[...,None]; rgb=rgb*(1-k)+hexc(tint)*k*.6+rgb*k*.12
    rgb=1-(1-rgb)*(1-hexc(rim)*np.clip(e*1.7,0,1)[...,None]*amount)
    return Image.fromarray((np.clip(np.dstack([rgb,al]),0,1)*255+.5).astype(np.uint8),"RGBA")
