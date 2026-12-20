// Decorative backdrop: a few trails of soft violet, like water run across a floor. Each trail is one connected
// shape, a thin rivulet that swells into rounded pools, and it drifts from the upper left down to the lower right
// with a slow jelly wobble. A fine grain sits on top. It reads nothing from the audio.
// Trails keep one size on every screen: a wider window shows more of them, not bigger ones.
// The shape is worked out on a coarse grid and stretched to the window, so it stays cheap on any machine.
const still=matchMedia('(prefers-reduced-motion: reduce)');
const generator=seed=>()=>(seed=seed*16807%2147483647)/2147483647;

// Every trail runs down to the right at this angle.
const ANGLE=24*Math.PI/180,EX=Math.cos(ANGLE),EY=Math.sin(ANGLE);

// gap: distance between neighbouring trails. first: where one trail crosses the left edge, in pixels from the top.
// tones: two colours. strength: opacity. flow: pixels a second along the trail.
const look={gap:700,first:150,tones:[[208,194,252],[194,178,250]],strength:.5,flow:11};

// One trail, built from round pieces that overlap into a single shape. Every piece moves at the same speed,
// so the trail never breaks up. Each sways a little on its own, which is what makes the outline wobble.
// `lane` is how far a piece sits from the trail's centre line and `sway` how far it wanders from there.
function trail(k,reach){
 const rnd=generator(48271+(k+64)*7919),pieces=[],bend=rnd()*6.283,pinch=rnd()*6.283;
 const piece=(s,lane,sway,r)=>pieces.push({s,lane,sway,r,phase:rnd()*6.283,rate:.1+.2*rnd(),ox:0,oy:0,vx:0,vy:0});
 // The rivulet: small pieces packed close so its sides are smooth, thicker in some stretches and thinner in others.
 for(let s=0;s<reach;s+=11){
  const thick=.5+.5*Math.sin(s/210+bend)*Math.sin(s/97+pinch);
  piece(s,0,2+2*rnd(),25+16*thick);
 }
 // Pools along it: a large round piece with two or three lobes pushed out of its side.
 for(let s=rnd()*300;s<reach;s+=380+320*rnd()){
  const lane=(rnd()-.5)*24,size=.8+.45*rnd();
  piece(s,lane,3+5*rnd(),(96+30*rnd())*size);
  for(let lobes=2+Math.floor(rnd()*2);lobes--;){
   const turn=rnd()*6.283,far=(52+34*rnd())*size;
   piece(s+Math.cos(turn)*far,lane+Math.sin(turn)*far,4+8*rnd(),(62+34*rnd())*size);
  }
 }
 // Now and then a small drop that has run off to one side.
 for(let s=rnd()*900;s<reach;s+=900+800*rnd())piece(s,(rnd()<.5?-1:1)*(80+50*rnd()),8+12*rnd(),28+12*rnd());
 return {k,across:look.first*EX+k*look.gap,pieces};
}

const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
canvas.className='backdrop';canvas.setAttribute('aria-hidden','true');
let cols=0,rows=0,cell,reach,start,trails,image,field;
function measure(){
 const w=canvas.clientWidth,h=canvas.clientHeight;
 if(!w||!h)return cols=0;
 // About seven CSS pixels to a cell, fewer on very large windows.
 cell=Math.max(7,Math.sqrt(w*h/70000));
 cols=Math.ceil(w/cell);rows=Math.ceil(h/cell);
 canvas.width=cols;canvas.height=rows;
 // Pieces wrap around a length a little longer than the window's diagonal run, so they enter and leave unseen.
 const margin=340;
 reach=w*EX+h*EY+2*margin;start=-margin;trails=[];
 for(let k=Math.ceil((-w*EY-240-look.first*EX)/look.gap);k<=(h*EX+240-look.first*EX)/look.gap;k++)trails.push(trail(k,reach));
 // The colour of each cell never changes. Only its opacity is redrawn.
 image=c.createImageData(cols,rows);
 const [a,b]=look.tones,table=Float32Array.from({length:64*64},generator(20261220));
 for(let r=0,j=0;r<rows;r++)for(let col=0;col<cols;col++,j+=4){
  const x=col*cell/260,y=r*cell/260,xi=Math.floor(x),yi=Math.floor(y);
  let fx=x-xi,fy=y-yi;
  fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
  const p=table[(yi&63)*64+(xi&63)],q=table[(yi&63)*64+(xi+1&63)],u=table[(yi+1&63)*64+(xi&63)],v=table[(yi+1&63)*64+(xi+1&63)];
  const mix=p+(q-p)*fx+(u-p)*fy+(p-q-u+v)*fx*fy;
  for(let n=0;n<3;n++)image.data[j+n]=a[n]+(b[n]-a[n])*mix;
 }
 field=new Float32Array(cols*rows);
}

let pointer={x:0,y:0,at:-1e9};
// A field value of EDGE is the surface of the water.
const EDGE=.3;
function render(t,dt){
 if(!cols)return;
 const near=performance.now()-pointer.at<1500,range=190,travel=look.flow*t;
 field.fill(0);
 for(const {k,across,pieces} of trails)for(const b of pieces){
  let s=(b.s+travel)%reach;
  if(s<0)s+=reach;
  s+=start;
  // The trail's centre line wanders, and each piece sways about its own lane.
  const d=across+64*Math.sin(s/165+k*1.7+t*.05)+24*Math.sin(s/74-t*.07+k)+b.lane+b.sway*Math.sin(t*b.rate+b.phase);
  const x=s*EX-d*EY,y=s*EY+d*EX;
  // Pieces near the pointer are nudged away and wobble back on a soft spring.
  let tx=0,ty=0;
  if(near){
   const ux=x-pointer.x,uy=y-pointer.y,dist=Math.hypot(ux,uy);
   if(dist<range&&dist>1){const f=(1-dist/range)**2*40/dist;tx=ux*f;ty=uy*f}
  }
  b.vx+=((tx-b.ox)*70-b.vx*9)*dt;b.vy+=((ty-b.oy)*70-b.vy*9)*dt;
  b.ox+=b.vx*dt;b.oy+=b.vy*dt;
  // Add the piece to the cells it reaches: full at its centre, nothing at its radius.
  const r=b.r*(1+.06*Math.sin(t*.45+b.phase*2))/cell,cx=(x+b.ox)/cell,cy=(y+b.oy)/cell;
  const top=Math.max(0,Math.ceil(cy-r)),bottom=Math.min(rows-1,Math.floor(cy+r));
  const left=Math.max(0,Math.ceil(cx-r)),right=Math.min(cols-1,Math.floor(cx+r));
  for(let row=top;row<=bottom;row++){
   const dy=(row-cy)/r,line=row*cols;
   for(let col=left;col<=right;col++){
    const dx=(col-cx)/r,f=1-dx*dx-dy*dy;
    if(f>0)field[line+col]+=f*f*f;
   }
  }
 }
 // Where pieces pile up the field is levelled off, so the inside of a pool is flat and only its edge has relief.
 // The field is then read as a distance from the edge, so every edge is equally soft whatever the piece's size.
 const data=image.data,strength=look.strength*255,slack=.0035**2,haze=Math.max(12,1.8*cell);
 for(let row=0,i=0;row<rows;row++)for(let col=0;col<cols;col++,i++){
  const f=field[i]>1?1:field[i];
  let depth=0;
  if(f>.02){
   const east=field[col<cols-1?i+1:i],west=field[col?i-1:i],south=field[row<rows-1?i+cols:i],north=field[row?i-cols:i];
   const gx=((east>1?1:east)-(west>1?1:west))/(2*cell),gy=((south>1?1:south)-(north>1?1:north))/(2*cell);
   const slope=Math.sqrt(gx*gx+gy*gy+slack),dist=(f-EDGE)/slope;
   // Deepest at the edge: a short haze outside, a little lighter towards the middle of a pool.
   if(dist<0){const out=dist/haze;depth=out<-3?0:Math.exp(-out*out)}
   else{const into=dist/60;depth=.78+.22*Math.exp(-into*into)}
   if(depth>.004){
    // Light from the upper left: edges facing it are a touch paler, those facing away a touch deeper.
    const rim=dist/22;
    depth*=1-.08*(gx*.6+gy*.8)/slope*Math.exp(-rim*rim);
    if(depth>1)depth=1;
   }
  }
  data[i*4+3]=depth*strength;
 }
 c.putImageData(image,0,0);
}

// Fine grain over the page colour, drawn once per window size.
function grain(){
 const sheet=document.createElement('canvas'),tile=document.createElement('canvas'),random=generator(7);
 sheet.className='grain';sheet.setAttribute('aria-hidden','true');
 document.body.prepend(sheet);
 tile.width=tile.height=160;
 const ink=tile.getContext('2d'),speckle=ink.createImageData(160,160);
 for(let i=0;i<speckle.data.length;i+=4){
  // Dark specks carry the brand violet so the page colour stays clean.
  const v=random(),dark=v<.5;
  speckle.data[i]=dark?70:255;speckle.data[i+1]=dark?48:255;speckle.data[i+2]=dark?150:255;
  speckle.data[i+3]=Math.abs(v-.5)*2*(dark?20:34);
 }
 ink.putImageData(speckle,0,0);
 const pen=sheet.getContext('2d');
 new ResizeObserver(()=>{
  const scale=Math.min(devicePixelRatio||1,2);
  sheet.width=Math.round(sheet.clientWidth*scale);sheet.height=Math.round(sheet.clientHeight*scale);
  pen.fillStyle=pen.createPattern(tile,'repeat');pen.fillRect(0,0,sheet.width,sheet.height);
 }).observe(sheet);
}

let clock=40,last=0,pace=1,playing=false;
function frame(now){
 if(still.matches)return;
 requestAnimationFrame(frame);
 // Fifteen frames a second is plenty for the drift. It runs at thirty while the pointer is stirring it.
 if(now-last<(now-pointer.at<2500?31:64))return;
 const dt=Math.min(.1,(now-last)/1000),phase=document.documentElement.dataset.phase;
 last=now;
 // It holds still while the model is loading, listening or transcribing, so the model has the machine to itself.
 if(phase&&phase!=='idle')return;
 // It flows a little faster while something plays.
 pace+=((playing?2.4:1)-pace)*Math.min(1,dt*1.5);
 clock+=dt*pace;
 render(clock,dt);
}

grain();
document.body.prepend(canvas);
new ResizeObserver(()=>{measure();render(clock,0)}).observe(canvas);

const listen=()=>{playing=[...document.querySelectorAll('audio')].some(audio=>!audio.paused)};
for(const event of ['play','pause','ended','emptied'])document.addEventListener(event,listen,true);
addEventListener('pointermove',e=>{
 if(e.pointerType==='mouse')pointer={x:e.clientX,y:e.clientY,at:performance.now()};
},{passive:true});
still.addEventListener('change',()=>requestAnimationFrame(frame));
requestAnimationFrame(frame);
