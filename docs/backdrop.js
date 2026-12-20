// Refracted light over violet. A mesh follows the water surface, concentrating
// light where several rays converge. Broad swells vary the focus along each line.
// Static page grain remains available without WebGL.
const still=matchMedia('(prefers-reduced-motion: reduce)');
const generator=seed=>()=>(seed=seed*16807%2147483647)/2147483647;

const look={
 // Where the band's centre line meets the left and right edges, as shares of the height.
 from:.18,to:.84,
 // The band: its shaded, middle and lit colours, and its opacity at the centre of the band.
 shadow:[163,139,235],body:[206,192,250],light:[245,240,255],strength:.32,
 // The water: how many ripples, their shortest and longest wavelengths in pixels, and how strongly they gather the
 // light. Above about 1.5 the light folds over itself into sharp lines; lower gives a softer shimmer.
 // Many small ripples rather than a few big ones: no single ripple can fold the light alone, so the lines only form
 // where several meet, and curve the way they do in water instead of running straight.
 ripples:40,shortest:112,longest:490,focus:1.92,
 // Pixels a second each ripple travels on its own, which makes the light shift and shimmer, and pixels a second the
 // water and its swells drift from left to right, which carries the whole pattern across the band.
 flow:1.6,drift:5,
 // How far apart the colours bend, as a share of the bend.
 spread:.009,
 // Minimum focus width in CSS pixels, highlight intensity and halo mix.
 width:2.8,shine:.39,glow:.22,
 folds:.55,warp:1450,
 // Mesh spacing in pixels, and the light's resolution as a share of the window's.
 cell:6,detail:.5,
};

const random=generator(20261220),count=look.ripples;
// Each ripple: its wave vector (radians a pixel), angular speed, phase, and how far it bends the light.
const waves=new Float32Array(count*4),amps=new Float32Array(count);
let reach=0;
{
 const weights=Array.from({length:count},()=>.6+.4*random()),norm=Math.hypot(...weights);
 for(let i=0;i<count;i++){
  const length=look.shortest*(look.longest/look.shortest)**(i/(count-1))*(.92+.16*random());
  const k=2*Math.PI/length,angle=i*2.39996+.6*random(),speed=look.flow*Math.sqrt(length/200)*(.8+.4*random());
  waves.set([k*Math.cos(angle),k*Math.sin(angle),speed*k,2*Math.PI*random()],i*4);
  // focus is the share of the ripple's curvature that turns into bending, so it needs dividing by k twice.
  const focus=look.focus*weights[i]/norm;
  amps[i]=focus/(k*k);reach+=focus/k;
 }
}
// Four long swells that drift with the water and change shape only slowly.
const swells=new Float32Array(16);
for(let i=0;i<4;i++){
 const length=520+180*i+80*random(),k=2*Math.PI/length,angle=1.1+i*2.2+.5*random();
 swells.set([k*Math.cos(angle),k*Math.sin(angle),(1.5+1.5*random())*k,2*Math.PI*random()],i*4);
}

const lightVertex=`#version 300 es
precision highp float;
layout(location=0) in vec2 grid;
uniform vec4 area;
uniform vec4 waves[${count}];
uniform float amps[${count}];
uniform vec2 view,drift;
uniform float time,bend;
out vec2 before,after;
void main(){
 vec2 p=area.xy+grid*area.zw,moved=p-drift*time,d=vec2(0);
 for(int i=0;i<${count};i++){vec4 w=waves[i];d+=amps[i]*w.xy*cos(dot(w.xy,moved)-w.z*time+w.w);}
 before=p;after=p+bend*d;
 vec2 clip=after/view*2.-1.;
 gl_Position=vec4(clip.x,-clip.y,0,1);
}`;
// Each triangle of the mesh adds its light: its area on the surface over its area where it lands.
const lightFragment=`#version 300 es
precision highp float;
in vec2 before,after;
uniform float gain;
out vec4 color;
void main(){
 vec2 a=dFdx(before),b=dFdy(before),c=dFdx(after),e=dFdy(after);
 float was=abs(a.x*b.y-a.y*b.x),now=abs(c.x*e.y-c.y*e.x);
 color=vec4(gain*(now>was/40.?was/now:40.));
}`;
const showVertex=`#version 300 es
void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0,1);}`;
const showFragment=`#version 300 es
precision highp float;
uniform sampler2D light;
uniform vec2 view,size,drift;
uniform vec4 band,swells[4];
uniform vec3 shadow,body,bright;
uniform float pixel,time,unit,strength,shine,glow,folds,warp,width,soften;
out vec4 color;
void main(){
 vec2 p=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y)/pixel;
 // The band, with edges that wander a little so they are not ruled lines. It fades gradually across its width.
 float dy=p.y-band.x,run=p.x*band.y+dy*band.z;
 float across=abs(dy*band.y-p.x*band.z-band.w*(.16*sin(run/260.+1.3)+.08*sin(run/97.)))/band.w;
 if(across>=1.){color=vec4(0);return;}
 // Let the band dissolve behind the copy and catch more light in the margins.
 float rim=smoothstep(.16,.52,abs(p.x/view.x-.5));
 float edge=(1.-smoothstep(.0,1.,across)) * mix(.38,1.0,rim);
 // The swells: their slope, lit from the upper left, shades the band, and bends the light seen through it.
 vec3 s=vec3(0);
 vec2 moved=p-drift*time;
 for(int i=0;i<4;i++){vec4 w=swells[i];float a=dot(w.xy,moved)-w.z*time+w.w;s+=vec3(w.xy*cos(a),sin(a));}
 float facing=clamp((dot(s.xy,vec2(-.6,-.8))*60.+s.z*.18)*folds,-1.,1.);
 vec3 tone=mix(body,facing>0.?bright:shadow,abs(facing));
 vec2 q=p+s.xy*warp;
 vec2 uv=vec2(q.x/view.x,1.-q.y/view.y);
 // Use the same moving swells for focus and position. Only the broadest
 // crests get a wide highlight, with a continuous taper on either side.
 float swell=smoothstep(-1.5,2.8,s.z+sin(dot(moved,vec2(.018,-.012))));
 float radius=width*(1.+1.9*swell*swell);
 float lod=max(0.,soften+log2(radius/width));
 vec3 core=textureLod(light,uv,lod).rgb;
 for(int i=0;i<6;i++){float a=float(i)*1.0472+.5;core+=textureLod(light,uv+vec2(cos(a),sin(a))*.4*radius/view,lod).rgb;}
 core/=7.;
 vec3 halo=textureLod(light,uv,lod+2.2).rgb;
 vec3 l=unit*mix(core,halo,glow);
 vec3 highlight=1.-exp(-max(l-1.32,vec3(0.))*shine);
 vec3 c=mix(tone*(.91+.09*min(l,vec3(1.))),vec3(1.),highlight);
 float alpha=edge*strength;
 color=vec4(c*alpha,alpha);
}`;

const canvas=document.createElement('canvas');
canvas.className='backdrop';canvas.setAttribute('aria-hidden','true');
const gl=canvas.getContext('webgl2',{antialias:false,depth:false,stencil:false,powerPreference:'low-power'});

let ready=false,pixel=1,size=[0,0],view=[0,0],bandShape=[0,1,0,1],drift=[0,0],area=[0,0,1,1],meshCols=0,meshRows=0,indices=0;
let lightProgram,showProgram,lightUniforms,showUniforms,mesh,meshVertices,meshIndices,empty,target,unit=1;

function compile(type,source){
 const shader=gl.createShader(type);
 gl.shaderSource(shader,source);gl.compileShader(shader);
 if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
 return shader;
}
function link(vertex,fragment,names){
 const program=gl.createProgram();
 gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
 return [program,Object.fromEntries(names.map(name=>[name,gl.getUniformLocation(program,name)]))];
}

function setup(){
 [lightProgram,lightUniforms]=link(lightVertex,lightFragment,['area','waves','amps','view','drift','time','bend','gain']);
 [showProgram,showUniforms]=link(showVertex,showFragment,['light','view','size','drift','band','swells','shadow','body','bright','pixel','time','unit','strength','shine','glow','folds','warp','width','soften']);
 gl.useProgram(lightProgram);
 gl.uniform4fv(lightUniforms.waves,waves);gl.uniform1fv(lightUniforms.amps,amps);
 gl.useProgram(showProgram);
 const shade=name=>look[name].map(v=>v/255);
 gl.uniform4fv(showUniforms.swells,swells);
 gl.uniform3fv(showUniforms.shadow,shade('shadow'));gl.uniform3fv(showUniforms.body,shade('body'));gl.uniform3fv(showUniforms.bright,shade('light'));
 for(const name of ['strength','shine','glow','folds','warp','width'])gl.uniform1f(showUniforms[name],look[name]);
 // The light is stored at detail times the window's size, so a texel is 1/detail pixels across.
 gl.uniform1f(showUniforms.soften,Math.log2(look.width*look.detail/2));
 gl.uniform1i(showUniforms.light,0);
 mesh=gl.createVertexArray();meshVertices=gl.createBuffer();meshIndices=gl.createBuffer();
 gl.bindVertexArray(mesh);
 gl.bindBuffer(gl.ARRAY_BUFFER,meshVertices);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,meshIndices);
 gl.bindVertexArray(null);
 empty=gl.createVertexArray();
 target=null;meshCols=meshRows=0;
}

// The light is kept in half floats where the card allows it, so bright folds do not clip; otherwise in bytes, scaled
// down. Folds are often finer than a pixel, so it is drawn with four samples a pixel where it can be, then resolved.
function makeTarget(w,h){
 if(target){
  gl.deleteTexture(target.texture);gl.deleteFramebuffer(target.frame);
  if(target.buffer){gl.deleteFramebuffer(target.draw);gl.deleteRenderbuffer(target.buffer)}
  target=null;
 }
 const formats=[[gl.RGBA8,gl.UNSIGNED_BYTE,8]];
 if(gl.getExtension('EXT_color_buffer_float'))formats.unshift([gl.RGBA16F,gl.HALF_FLOAT,1]);
 for(const [format,type,scale] of formats){
  const texture=gl.createTexture(),frame=gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D,0,format,w,h,0,gl.RGBA,type,null);
  gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){gl.deleteTexture(texture);gl.deleteFramebuffer(frame);continue}
  let draw=frame,buffer=null;
  const samples=[...(gl.getInternalformatParameter(gl.RENDERBUFFER,format,gl.SAMPLES)||[])].find(n=>n<=4);
  if(samples>1){
   buffer=gl.createRenderbuffer();draw=gl.createFramebuffer();
   gl.bindRenderbuffer(gl.RENDERBUFFER,buffer);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,samples,format,w,h);
   gl.bindFramebuffer(gl.FRAMEBUFFER,draw);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,buffer);
   if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){gl.deleteFramebuffer(draw);gl.deleteRenderbuffer(buffer);draw=frame;buffer=null}
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  unit=scale;target={texture,frame,draw,buffer,w,h};
  return;
 }
}

function measure(){
 const w=canvas.clientWidth,h=canvas.clientHeight;
 if(!gl||gl.isContextLost()||!w||!h)return ready=false;
 // One canvas pixel to a CSS pixel, fewer on very large windows.
 pixel=Math.min(1,Math.sqrt(2.6e6/(w*h)));
 size=[Math.round(w*pixel),Math.round(h*pixel)];view=[w,h];
 canvas.width=size[0];canvas.height=size[1];
 const ay=look.from*h;
 let ex=w,ey=(look.to-look.from)*h;
 const length=Math.hypot(ex,ey);
 ex/=length;ey/=length;
 // Half the band's width. It scales a little with the window but stays within limits.
 bandShape=[ay,ex,ey,Math.min(640,Math.max(235,.52*Math.min(w,h)))];
 drift=[look.drift,0];
 const tw=Math.max(1,Math.round(w*look.detail)),th=Math.max(1,Math.round(h*look.detail));
 if(!target||target.w!==tw||target.h!==th)makeTarget(tw,th);
 if(!target)return ready=false;
 // The mesh reaches past the window by as far as the light can be bent, so no gap opens at the edges.
 const margin=reach*(1+look.spread)+2*look.cell,cols=Math.ceil((w+2*margin)/look.cell),rows=Math.ceil((h+2*margin)/look.cell);
 area=[-margin,-margin,cols*look.cell,rows*look.cell];
 if(cols!==meshCols||rows!==meshRows){
  meshCols=cols;meshRows=rows;
  const points=new Float32Array((cols+1)*(rows+1)*2),order=new Uint32Array(cols*rows*6);
  for(let y=0,n=0;y<=rows;y++)for(let x=0;x<=cols;x++){points[n++]=x/cols;points[n++]=y/rows}
  for(let y=0,n=0;y<rows;y++)for(let x=0;x<cols;x++){
   const a=y*(cols+1)+x,b=a+1,c=a+cols+1,d=c+1;
   order.set([a,b,c,b,d,c],n);n+=6;
  }
  gl.bindVertexArray(mesh);
  gl.bindBuffer(gl.ARRAY_BUFFER,meshVertices);gl.bufferData(gl.ARRAY_BUFFER,points,gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,meshIndices);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,order,gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  indices=order.length;
 }
 return ready=true;
}

function render(t){
 if(!ready||gl.isContextLost())return;
 // The light on the floor, once for each colour.
 gl.bindFramebuffer(gl.FRAMEBUFFER,target.draw);
 gl.viewport(0,0,target.w,target.h);
 gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
 gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
 gl.useProgram(lightProgram);
 gl.uniform4fv(lightUniforms.area,area);gl.uniform2fv(lightUniforms.view,view);gl.uniform2fv(lightUniforms.drift,drift);
 gl.uniform1f(lightUniforms.time,t);gl.uniform1f(lightUniforms.gain,1/unit);
 gl.bindVertexArray(mesh);
 for(let channel=0;channel<3;channel++){
  gl.colorMask(channel===0,channel===1,channel===2,false);
  gl.uniform1f(lightUniforms.bend,1+(channel-1)*look.spread);
  gl.drawElements(gl.TRIANGLES,indices,gl.UNSIGNED_INT,0);
 }
 gl.colorMask(true,true,true,true);gl.disable(gl.BLEND);
 if(target.buffer){
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,target.draw);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,target.frame);
  gl.blitFramebuffer(0,0,target.w,target.h,0,0,target.w,target.h,gl.COLOR_BUFFER_BIT,gl.NEAREST);
 }
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,target.texture);gl.generateMipmap(gl.TEXTURE_2D);
 // Then the band, seen through the band.
 gl.viewport(0,0,size[0],size[1]);
 gl.useProgram(showProgram);
 gl.uniform2fv(showUniforms.view,view);gl.uniform2fv(showUniforms.size,size);gl.uniform2fv(showUniforms.drift,drift);gl.uniform4fv(showUniforms.band,bandShape);
 gl.uniform1f(showUniforms.pixel,pixel);gl.uniform1f(showUniforms.time,t);gl.uniform1f(showUniforms.unit,unit);
 gl.bindVertexArray(empty);
 gl.drawArrays(gl.TRIANGLES,0,3);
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

let clock=40,last=0,pace=1,playing=false,running=false;
function kick(){if(!running&&ready&&!still.matches){running=true;requestAnimationFrame(frame)}}
function frame(now){
 if(still.matches||!ready)return running=false;
 requestAnimationFrame(frame);
 // Thirty frames a second is plenty for something this slow.
 if(now-last<32)return;
 const dt=Math.min(.1,(now-last)/1000),phase=document.documentElement.dataset.phase;
 last=now;
 // It holds still while the model is loading, listening or transcribing, so the model has the machine to itself.
 if(phase&&phase!=='idle')return;
 // The water moves a little faster while something plays.
 pace+=((playing?1.55:1)-pace)*Math.min(1,dt*1.5);
 clock+=dt*pace;
 render(clock);
}

grain();
if(gl){
 try{
  setup();
  document.body.prepend(canvas);
  const start=()=>{if(measure()){render(clock);kick()}};
  new ResizeObserver(start).observe(canvas);
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();ready=false});
  canvas.addEventListener('webglcontextrestored',()=>{setup();start()});
  const listen=()=>{playing=[...document.querySelectorAll('audio')].some(audio=>!audio.paused)};
  for(const event of ['play','pause','ended','emptied'])document.addEventListener(event,listen,true);
  still.addEventListener('change',kick);
 }catch(error){
  // A card that cannot build the shaders leaves the page plain.
  canvas.remove();console.warn('Backdrop off:',error.message);
 }
}
