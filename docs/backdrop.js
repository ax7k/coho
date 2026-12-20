// Decorative backdrop: one band of frosted, rippled glass that starts high on the left and runs down to the right.
// Inside it, soft violet folds catch the light and thin bright lines trace the ripples, the way light moves on
// shallow water. The rest of the page stays plain. A fine grain sits on top. It reads nothing from the audio.
// Ripples keep one size on every screen: a wider window shows more of them, not bigger ones.
// The surface is worked out on a coarse grid and stretched to the window, so it stays cheap on any machine.
const still=matchMedia('(prefers-reduced-motion: reduce)');
const generator=seed=>()=>(seed=seed*16807%2147483647)/2147483647;

// Smooth noise: a small table of random values, blended between neighbours.
const table=Float32Array.from({length:64*64},generator(20261220));
function noise(x,y){
 const xi=Math.floor(x),yi=Math.floor(y);
 let fx=x-xi,fy=y-yi;
 fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
 const x0=xi&63,x1=xi+1&63,y0=(yi&63)*64,y1=(yi+1&63)*64;
 const a=table[y0+x0],b=table[y0+x1],c=table[y1+x0],d=table[y1+x1];
 return a+(b-a)*fx+(c-a)*fy+(a-b-c+d)*fx*fy;
}

// from/to: where the band's centre line meets the left and right edges, as shares of the height.
// shadow, body and light are the fold colours. strength: the band's opacity at its centre.
// flow: pixels a second the ripples travel along the band.
const look={from:.18,to:.84,shadow:[176,158,245],body:[210,198,251],light:[244,241,255],strength:.72,flow:14};

const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
canvas.className='backdrop';canvas.setAttribute('aria-hidden','true');
// For each cell inside the band: its index, how far along and across the band it sits, and its opacity.
let cols=0,rows=0,cell,image,height,cells,along,off,fade;
function measure(){
 const w=canvas.clientWidth,h=canvas.clientHeight;
 if(!w||!h)return cols=0;
 // About eight CSS pixels to a cell, fewer on very large windows.
 cell=Math.max(8,Math.sqrt(w*h/45000));
 cols=Math.ceil(w/cell);rows=Math.ceil(h/cell);
 canvas.width=cols;canvas.height=rows;
 const ay=look.from*h;
 let ex=w,ey=(look.to-look.from)*h;
 const length=Math.hypot(ex,ey);
 ex/=length;ey/=length;
 // Half the band's width. It scales a little with the window but stays within limits.
 const half=Math.min(250,Math.max(90,.2*Math.min(w,h)));
 image=c.createImageData(cols,rows);
 height=new Float32Array(cols*rows).fill(-1);
 const inside=[],s=[],d=[],a=[];
 for(let row=0,i=0;row<rows;row++)for(let col=0;col<cols;col++,i++){
  const dx=(col+.5)*cell,dy=(row+.5)*cell-ay,run=dx*ex+dy*ey;
  // The band's edges wander a little so they are not ruled lines.
  const side=dy*ex-dx*ey-half*(.16*Math.sin(run/260+1.3)+.08*Math.sin(run/97)),across=Math.abs(side)/half;
  if(across>=1)continue;
  // It fades out over the outer half of its width.
  let edge=across<.5?1:1-(across-.5)/.5;
  edge=edge*edge*(3-2*edge);
  inside.push(i);s.push(run);d.push(side);a.push(edge*look.strength*255);
 }
 cells=Int32Array.from(inside);along=Float32Array.from(s);off=Float32Array.from(d);fade=Float32Array.from(a);
}

function render(t){
 if(!cols)return;
 const {shadow,body,light}=look,data=image.data,travel=look.flow*t,count=cells.length;
 // First the height of the surface at every cell inside the band.
 for(let n=0;n<count;n++){
  // Position in the ripple pattern, which slides along the band. Two slow noises push it around so folds bend.
  const u=(along[n]-travel)/360,v=off[n]/230;
  const bendU=noise(u*.6+11,v*.6+5+t*.03)-.5,bendV=noise(u*.6+23,v*.6+17-t*.03)-.5;
  height[cells[n]]=noise(u+.8*bendU,v+.8*bendV);
 }
 // Then colour: folds shaded by which way they face, and bright lines along the height's contour lines.
 for(let n=0;n<count;n++){
  const i=cells[n],h=height[i],col=i%cols;
  const east=col<cols-1&&height[i+1]>=0?height[i+1]:h,west=col&&height[i-1]>=0?height[i-1]:h;
  const south=i+cols<height.length&&height[i+cols]>=0?height[i+cols]:h,north=i>=cols&&height[i-cols]>=0?height[i-cols]:h;
  const gx=(east-west)/(2*cell),gy=(south-north)/(2*cell),slope=Math.max(.0012,Math.sqrt(gx*gx+gy*gy));
  // Light from the upper left. High ground is paler too, which gives the broad soft highlights.
  let facing=-(gx*.6+gy*.8)*250+(h-.5)*1.2;
  facing=facing>1?1:facing<-1?-1:facing;
  const tone=facing>0?light:shadow,amount=facing>0?facing:-facing;
  let r=body[0]+(tone[0]-body[0])*amount,g=body[1]+(tone[1]-body[1])*amount,b=body[2]+(tone[2]-body[2])*amount;
  // A bright line wherever the height crosses a set level: a thin core inside a wide soft glow, as wide in
  // pixels on a gentle fold as on a steep one. A slow noise lets each line fade in and out along its length.
  const level=h*2.4,away=Math.abs(level-Math.round(level))/2.4/slope;
  if(away<50){
   let lit=(noise((along[n]-travel)/300+31,off[n]/300+41+t*.02)-.38)/.3;
   lit=lit<0?0:lit>1?1:lit;
   let line=(.85*Math.exp(-away*away/20)+.45*Math.exp(-away*away/420))*lit*lit*(3-2*lit);
   if(line>1)line=1;
   r+=(255-r)*line;g+=(255-g)*line;b+=(255-b)*line;
  }
  data[i*4]=r;data[i*4+1]=g;data[i*4+2]=b;data[i*4+3]=fade[n];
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
 // Fifteen frames a second is plenty for something this slow.
 if(now-last<64)return;
 const dt=Math.min(.1,(now-last)/1000),phase=document.documentElement.dataset.phase;
 last=now;
 // It holds still while the model is loading, listening or transcribing, so the model has the machine to itself.
 if(phase&&phase!=='idle')return;
 // The ripples move a little faster while something plays.
 pace+=((playing?2.2:1)-pace)*Math.min(1,dt*1.5);
 clock+=dt*pace;
 render(clock);
}

grain();
document.body.prepend(canvas);
new ResizeObserver(()=>{measure();render(clock)}).observe(canvas);

const listen=()=>{playing=[...document.querySelectorAll('audio')].some(audio=>!audio.paused)};
for(const event of ['play','pause','ended','emptied'])document.addEventListener(event,listen,true);
still.addEventListener('change',()=>requestAnimationFrame(frame));
requestAnimationFrame(frame);
