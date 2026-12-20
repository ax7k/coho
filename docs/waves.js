// Decorative backdrop. A few slow strands, each built by adding sine waves the way a synth builds a tone.
// It reads nothing from the audio. It only moves a little more while something plays or records.
const still=matchMedia('(prefers-reduced-motion: reduce)');
const TAU=Math.PI*2;

// y: where the strand sits, as a share of the height. amp: swing in px. len: wavelength in px.
// beat: length in px of the slow swell that thins and thickens the strand.
const behindPage=[
 {y:.24,amp:34,len:600,beat:1500,speed:.22,phase:0,color:'109,72,234',alpha:.2,width:1.5},
 {y:.24,amp:27,len:430,beat:1150,speed:-.17,phase:2.1,color:'151,120,255',alpha:.24,width:1.2},
 {y:.24,amp:21,len:310,beat:880,speed:.27,phase:4.2,color:'30,184,146',alpha:.26,width:1.4},
 {y:.8,amp:30,len:680,beat:1700,speed:-.2,phase:1.3,color:'109,72,234',alpha:.17,width:1.5},
 {y:.8,amp:23,len:470,beat:1250,speed:.16,phase:3.6,color:'151,120,255',alpha:.2,width:1.2},
 {y:.8,amp:18,len:340,beat:960,speed:-.25,phase:5.4,color:'30,184,146',alpha:.22,width:1.4},
];
const insideStudio=[
 {y:.5,amp:30,len:520,beat:1300,speed:.24,phase:.6,color:'255,255,255',alpha:.15,width:1.4},
 {y:.5,amp:23,len:360,beat:980,speed:-.19,phase:2.9,color:'201,187,255',alpha:.22,width:1.2},
 {y:.5,amp:17,len:260,beat:760,speed:.3,phase:4.8,color:'127,249,207',alpha:.22,width:1.3},
];

// Where a strand is visible across the width: [position, strength] pairs.
// Behind the page it runs edge to edge. In the studio it rises on the right, clear of the text.
const edgeToEdge=[[0,0],[.07,1],[.93,1],[1,0]];
const fromTheRight=[[0,0],[.36,0],[.66,1],[.92,1],[1,0]];

const layers=[];
function add(parent,strands,fade,first,follows){
 const canvas=document.createElement('canvas');
 canvas.className='waves';canvas.setAttribute('aria-hidden','true');
 if(first)parent.prepend(canvas);else parent.append(canvas);
 layers.push({canvas,strands,fade,follows,c:canvas.getContext('2d')});
 new ResizeObserver(()=>{if(still.matches)paint()}).observe(canvas);
}

let clock=0,last=0,energy=1,reach=0,pointer={x:0,y:0,at:-1e9},playing=false;

function draw({canvas,strands,fade,follows,c},lift){
 const w=canvas.clientWidth,h=canvas.clientHeight;
 if(!w||!h)return;
 const scale=Math.min(devicePixelRatio||1,2);
 const W=Math.round(w*scale),H=Math.round(h*scale);
 if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
 c.setTransform(scale,0,0,scale,0,0);
 c.clearRect(0,0,w,h);
 c.lineJoin='round';
 // Narrow screens get shorter, shallower waves so a full swell still fits.
 const fit=Math.max(.55,Math.min(1.15,w/1200));
 for(const s of strands){
  const ink=c.createLinearGradient(0,0,w,0);
  for(const [at,strength] of fade)ink.addColorStop(at,`rgba(${s.color},${s.alpha*strength})`);
  c.strokeStyle=ink;c.lineWidth=s.width;
  const base=s.y*h,t=clock*s.speed;
  const close=follows?reach*Math.exp(-(((base-pointer.y)/260)**2)):0;
  c.beginPath();
  for(let x=-8;x<=w+8;x+=6){
   const u=x/(s.len*fit)*TAU;
   const tone=Math.sin(u+s.phase+t)+.42*Math.sin(u*2.03+s.phase*1.7-t*1.3)+.2*Math.sin(u*3.4+t*.7);
   const swell=.34+.66*Math.sin(x/(s.beat*fit)*Math.PI+s.phase+t*.35)**2;
   // The strands rise a little under the pointer.
   const near=close>.01?1+.4*close*Math.exp(-(((x-pointer.x)/230)**2)):1;
   const y=base+s.amp*fit*lift*near*swell*tone/1.45;
   if(x<0)c.moveTo(x,y);else c.lineTo(x,y);
  }
  c.stroke();
 }
}
function paint(){
 const lift=1+(energy-1)*.22;
 for(const layer of layers)draw(layer,lift);
}
function frame(now){
 if(still.matches)return;
 requestAnimationFrame(frame);
 if(now-last<31)return;
 const dt=Math.min(.1,(now-last)/1000);
 last=now;
 const busy=playing||document.documentElement.dataset.phase==='recording';
 energy+=((busy?2.3:1)-energy)*Math.min(1,dt*2.2);
 reach+=((now-pointer.at<1600?1:0)-reach)*Math.min(1,dt*3);
 clock+=dt*energy;
 paint();
}
function start(){
 paint();
 if(!still.matches)requestAnimationFrame(frame);
}

add(document.body,behindPage,edgeToEdge,true,true);
const studio=document.getElementById('studio');
if(studio)add(studio,insideStudio,fromTheRight,false,false);

const listen=()=>{playing=[...document.querySelectorAll('audio')].some(audio=>!audio.paused)};
for(const event of ['play','pause','ended','emptied'])document.addEventListener(event,listen,true);
addEventListener('pointermove',e=>{
 if(e.pointerType==='mouse')pointer={x:e.clientX,y:e.clientY,at:performance.now()};
},{passive:true});
still.addEventListener('change',start);
start();
