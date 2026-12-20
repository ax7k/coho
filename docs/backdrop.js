// Decorative backdrop: streams of soft violet jelly that drift from the upper left down to the lower right.
// Each stream is a run of clumps, a few blobs each, some with a bubble in them, and loose drops between.
// They merge, stretch and part as they flow. A fine grain sits on top. It reads nothing from the audio.
// Blobs keep one size on every screen: a wider window shows more streams, not bigger ones.
// The shape is worked out on a coarse grid and stretched to the window, so it stays cheap on any machine.
const still=matchMedia('(prefers-reduced-motion: reduce)');
const generator=seed=>()=>(seed=seed*16807%2147483647)/2147483647;

// Every stream runs down to the right at this angle.
const ANGLE=24*Math.PI/180,EX=Math.cos(ANGLE),EY=Math.sin(ANGLE);

// scale: size of everything in the layer. gap: distance between neighbouring streams.
// first: where one stream crosses the left edge, in pixels from the top. tones: two colours. strength: opacity.
const page={scale:1,gap:520,first:150,tones:[[208,194,252],[194,178,250]],strength:.8};
const studio={scale:.62,gap:330,first:36,tones:[[150,122,255],[124,146,255]],strength:.24};

// One stream. kind 0 is a round blob, kind 1 a bubble: a ring of jelly around a clear middle.
// `lane` is how far a piece sits from the stream's centre line and `sway` how far it wanders from there.
function stream(k,look,reach){
 const rnd=generator(48271+(k+64)*7919),S=look.scale,pieces=[];
 const piece=(s,v,more)=>pieces.push({s,v,phase:rnd()*6.283,rate:.1+.2*rnd(),ox:0,oy:0,vx:0,vy:0,...more});
 // Clumps: two to six blobs of different sizes, close enough to join. A clump moves as one and its blobs sway
 // on their own, so its necks stretch and thicken. Clumps differ a little in speed, so they meet and part.
 for(let s=rnd()*200*S;s<reach;){
  const v=(10+4*rnd())*S,count=3+Math.floor(rnd()*5),lane=(rnd()-.5)*70*S,step=(54+18*rnd())*S;
  for(let i=0;i<count;i++)piece(s+i*step,v,{kind:0,lane:lane+(rnd()-.5)*64*S,sway:(6+12*rnd())*S,r:(50+62*rnd())*S});
  // About half the clumps carry a bubble.
  if(rnd()<.55)piece(s+(.2+.6*rnd())*(count-1)*step,v,{kind:1,lane:lane+(rnd()-.5)*36*S,sway:(4+8*rnd())*S,r:(46+28*rnd())*S,w:(24+6*rnd())*S});
  s+=count*step+(100+200*rnd())*S;
 }
 // Loose drops along both sides, and now and then a ring on its own.
 for(let i=0,count=Math.round(reach/(190*S));i<count;i++)
  piece((i+rnd())*reach/count,(8+12*rnd())*S,{kind:0,lane:(rnd()<.5?-1:1)*(60+130*rnd())*S,sway:(14+26*rnd())*S,r:(28+30*rnd())*S});
 for(let i=0,count=Math.round(reach/(900*S));i<count;i++)
  piece((i+rnd())*reach/count,(8+10*rnd())*S,{kind:1,lane:(rnd()<.5?-1:1)*(100+100*rnd())*S,sway:(10+20*rnd())*S,r:(34+14*rnd())*S,w:(18+4*rnd())*S});
 return {k,across:look.first*EX+k*look.gap,pieces};
}

const layers=[];
function measure(layer){
 const {canvas,look}=layer,w=canvas.clientWidth,h=canvas.clientHeight;
 if(!w||!h)return layer.cols=0;
 // About seven CSS pixels to a cell, fewer on very large windows.
 const S=look.scale,cell=Math.max(7*Math.min(1,S*1.2),Math.sqrt(w*h/70000));
 const cols=Math.ceil(w/cell),rows=Math.ceil(h/cell);
 canvas.width=cols;canvas.height=rows;
 // Pieces wrap around a length a little longer than the window's diagonal run, so they enter and leave unseen.
 const margin=340*S,reach=w*EX+h*EY+2*margin,streams=[];
 for(let k=Math.ceil((-w*EY-240*S-look.first*EX)/look.gap);k<=(h*EX+240*S-look.first*EX)/look.gap;k++)streams.push(stream(k,look,reach));
 // The colour of each cell never changes. Only its opacity is redrawn.
 const image=layer.c.createImageData(cols,rows),tint=generator(20261220),[a,b]=look.tones;
 const table=Float32Array.from({length:64*64},tint);
 for(let r=0,j=0;r<rows;r++)for(let col=0;col<cols;col++,j+=4){
  const x=col*cell/(260*S),y=r*cell/(260*S),xi=Math.floor(x),yi=Math.floor(y);
  let fx=x-xi,fy=y-yi;
  fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
  const p=table[(yi&63)*64+(xi&63)],q=table[(yi&63)*64+(xi+1&63)],u=table[(yi+1&63)*64+(xi&63)],v=table[(yi+1&63)*64+(xi+1&63)];
  const mix=p+(q-p)*fx+(u-p)*fy+(p-q-u+v)*fx*fy;
  for(let n=0;n<3;n++)image.data[j+n]=a[n]+(b[n]-a[n])*mix;
 }
 const n=cols*rows;
 Object.assign(layer,{cols,rows,cell,reach,start:-margin,streams,image,field:new Float32Array(n),rings:new Float32Array(n),clear:new Float32Array(n)});
}

let pointer={x:0,y:0,at:-1e9};
// A field value of EDGE is the surface of the jelly.
const EDGE=.3;
function render(layer,t,dt){
 const {canvas,cols,rows,cell,reach,start,streams,image,field,rings,clear,look,c}=layer;
 if(!cols)return;
 const S=look.scale,box=layer.fixed?{left:0,top:0}:canvas.getBoundingClientRect();
 const px=pointer.x-box.left,py=pointer.y-box.top,near=performance.now()-pointer.at<1500,range=190*S;
 field.fill(0);rings.fill(0);clear.fill(1);
 for(const {k,across,pieces} of streams)for(const b of pieces){
  let s=(b.s+b.v*t)%reach;
  if(s<0)s+=reach;
  s+=start;
  // The stream's centre line wanders, and each piece sways about its own lane.
  const d=across+46*S*Math.sin(s/(380*S)+k*1.7+t*.05)+20*S*Math.sin(s/(170*S)-t*.07+k)+b.lane+b.sway*Math.sin(t*b.rate+b.phase);
  const x=s*EX-d*EY,y=s*EY+d*EX;
  // Pieces near the pointer are nudged away and wobble back on a soft spring.
  let tx=0,ty=0;
  if(near){
   const ux=x-px,uy=y-py,dist=Math.hypot(ux,uy);
   if(dist<range&&dist>1){const f=(1-dist/range)**2*46*S/dist;tx=ux*f;ty=uy*f}
  }
  b.vx+=((tx-b.ox)*70-b.vx*9)*dt;b.vy+=((ty-b.oy)*70-b.vy*9)*dt;
  b.ox+=b.vx*dt;b.oy+=b.vy*dt;
  const breathe=1+.06*Math.sin(t*.45+b.phase*2),cx=(x+b.ox)/cell,cy=(y+b.oy)/cell;
  const r=b.r*breathe/cell,outer=b.kind?r+b.w/cell:r;
  const top=Math.max(0,Math.ceil(cy-outer)),bottom=Math.min(rows-1,Math.floor(cy+outer));
  const left=Math.max(0,Math.ceil(cx-outer)),right=Math.min(cols-1,Math.floor(cx+outer));
  if(b.kind){
   // A bubble adds a ring and clears whatever jelly lies inside it.
   const w=b.w/cell,hollow=r-.6*w;
   for(let row=top;row<=bottom;row++){
    const dy=row-cy,line=row*cols;
    for(let col=left;col<=right;col++){
     const dx=col-cx,from=Math.sqrt(dx*dx+dy*dy);
     const f=1-((from-r)/w)**2;
     if(f>0)rings[line+col]+=f*f*f;
     if(from<hollow){const e=from/hollow,open=e<.45?0:(e-.45)/.55;clear[line+col]*=open*open*(3-2*open)}
    }
   }
  }else{
   // A blob is full at its centre and fades to nothing at its radius.
   for(let row=top;row<=bottom;row++){
    const dy=(row-cy)/r,line=row*cols;
    for(let col=left;col<=right;col++){
     const dx=(col-cx)/r,f=1-dx*dx-dy*dy;
     if(f>0)field[line+col]+=f*f*f;
    }
   }
  }
 }
 // Where blobs pile up the field is levelled off, so the inside of a clump is flat and only its surface has relief.
 const n=cols*rows;
 for(let i=0;i<n;i++){const f=field[i]+rings[i];field[i]=(f>1?1:f)*clear[i]}
 // Turn the field into a distance from the surface, so every edge is equally soft whatever the blob's size.
 const data=image.data,strength=look.strength*255,slack=(.0035/S)**2;
 const haze=Math.max(12*S,1.8*cell),body=60*S,sheen=22*S;
 for(let row=0,i=0;row<rows;row++)for(let col=0;col<cols;col++,i++){
  const f=field[i];
  let depth=0;
  if(f>.02){
   const gx=(field[col<cols-1?i+1:i]-field[col?i-1:i])/(2*cell),gy=(field[row<rows-1?i+cols:i]-field[row?i-cols:i])/(2*cell);
   const slope=Math.sqrt(gx*gx+gy*gy+slack),dist=(f-EDGE)/slope;
   // Deepest at the surface: a short haze outside, a slow lightening towards the middle of a large body.
   if(dist<0){const out=dist/haze;depth=out<-3?0:Math.exp(-out*out)}
   else{const into=dist/body;depth=.78+.22*Math.exp(-into*into)}
   if(depth>.004){
    // Light from the upper left: surfaces facing it are a little paler, those facing away a little deeper.
    const rim=dist/sheen;
    depth*=1-.08*(gx*.6+gy*.8)/slope*Math.exp(-rim*rim);
    if(depth>1)depth=1;
   }
  }
  data[i*4+3]=depth*strength;
 }
 c.putImageData(image,0,0);
}

function add(parent,look,fixed){
 const canvas=document.createElement('canvas');
 canvas.className='backdrop';canvas.setAttribute('aria-hidden','true');
 if(fixed)parent.prepend(canvas);else parent.append(canvas);
 const layer={canvas,look,fixed,c:canvas.getContext('2d')};
 layers.push(layer);
 new ResizeObserver(()=>{measure(layer);render(layer,clock,0)}).observe(canvas);
}
// Fine grain over the page colour, drawn once per window size.
function grain(){
 const canvas=document.createElement('canvas'),tile=document.createElement('canvas'),random=generator(7);
 canvas.className='grain';canvas.setAttribute('aria-hidden','true');
 document.body.prepend(canvas);
 tile.width=tile.height=160;
 const ink=tile.getContext('2d'),speckle=ink.createImageData(160,160);
 for(let i=0;i<speckle.data.length;i+=4){
  // Dark specks carry the brand violet so the page colour stays clean.
  const v=random(),dark=v<.5;
  speckle.data[i]=dark?70:255;speckle.data[i+1]=dark?48:255;speckle.data[i+2]=dark?150:255;
  speckle.data[i+3]=Math.abs(v-.5)*2*(dark?20:34);
 }
 ink.putImageData(speckle,0,0);
 const c=canvas.getContext('2d');
 new ResizeObserver(()=>{
  const scale=Math.min(devicePixelRatio||1,2);
  canvas.width=Math.round(canvas.clientWidth*scale);canvas.height=Math.round(canvas.clientHeight*scale);
  c.fillStyle=c.createPattern(tile,'repeat');c.fillRect(0,0,canvas.width,canvas.height);
 }).observe(canvas);
}

let clock=40,last=0,pace=1,playing=false;
function frame(now){
 if(still.matches)return;
 requestAnimationFrame(frame);
 // Fifteen frames a second is plenty for the drift. It runs at thirty while the pointer is stirring it.
 if(now-last<(now-pointer.at<2500?31:64))return;
 const dt=Math.min(.1,(now-last)/1000);
 last=now;
 // It flows a little faster while something plays or records.
 const busy=playing||document.documentElement.dataset.phase==='recording';
 pace+=((busy?2.4:1)-pace)*Math.min(1,dt*1.5);
 clock+=dt*pace;
 for(const layer of layers)render(layer,clock,dt);
}

grain();
add(document.body,page,true);
const panel=document.getElementById('studio');
if(panel)add(panel,studio,false);

const listen=()=>{playing=[...document.querySelectorAll('audio')].some(audio=>!audio.paused)};
for(const event of ['play','pause','ended','emptied'])document.addEventListener(event,listen,true);
addEventListener('pointermove',e=>{
 if(e.pointerType==='mouse')pointer={x:e.clientX,y:e.clientY,at:performance.now()};
},{passive:true});
still.addEventListener('change',()=>requestAnimationFrame(frame));
requestAnimationFrame(frame);
