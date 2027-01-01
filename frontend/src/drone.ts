import {
  ShaderMaterial, Points, Vector2, Float32BufferAttribute, AmbientLight, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DirectionalLight,
  DoubleSide, ExtrudeGeometry, Group, HemisphereLight, Mesh, MeshPhongMaterial,
  PerspectiveCamera, Scene, Shape, SphereGeometry, Vector3, WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { gsap } from "gsap";

// Bake stationary parts together by finish, leaving each rotor free to spin.
function batch(group: Group) {
  const batches = new Map<MeshPhongMaterial, BufferGeometry[]>();
  for (const mesh of [...group.children]) {
    if (!(mesh instanceof Mesh)) continue;
    mesh.updateMatrix();
    const part = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    part.applyMatrix4(mesh.matrix);
    if (!batches.has(mesh.material)) batches.set(mesh.material, []);
    batches.get(mesh.material)!.push(part);
    group.remove(mesh);
    if (part !== mesh.geometry) mesh.geometry.dispose();
  }
  for (const [finish, parts] of batches) {
    const merged = mergeGeometries(parts)!;
    group.add(new Mesh(merged, finish));
    parts.forEach(part => part.dispose());
  }
}

function quadcopter() {
  const body = new Group();
  const rotors: Group[] = [];
  const paint = (color: number, shininess = 24, specular = 0x363a42, emissive = 0) =>
    new MeshPhongMaterial({color, shininess, specular, emissive, side: DoubleSide});
  const shell = paint(0x454c57);
  const edge = paint(0x79818b, 46);
  const charcoal = paint(0x21262e, 32, 0x222933);
  const black = paint(0x0a0e14, 40, 0x12151d);
  const metal = paint(0x5a616b, 60, 0x9ba7b2);
  const glass = paint(0x060b18, 85, 0x578fe5);
  const blue = paint(0x146bff, 50, 0x88bbff, 0x005dff);
  const light = paint(0xc3deff, 50, 0xeeffff, 0x6699ff);
  function part(geometry: BufferGeometry, finish: MeshPhongMaterial, x: number, y: number, z: number, parent = body) {
    const mesh = new Mesh(geometry, finish);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, r: number, finish: MeshPhongMaterial) {
    return part(r ? new RoundedBoxGeometry(w,h,d,2,r) : new BoxGeometry(w,h,d), finish, x,y,z);
  }
  function disk(x: number, y: number, z: number, r: number, h: number, finish: MeshPhongMaterial, bottom = r) {
    return part(new CylinderGeometry(r,bottom,h,32),finish,x,y,z);
  }
  function beam(a: number[], b: number[], width: number, depth: number, finish: MeshPhongMaterial) {
    const start = new Vector3(...a), end = new Vector3(...b);
    const center = start.clone().lerp(end, .5);
    const bar = box(center.x,center.y,center.z,width,depth,start.distanceTo(end),.055,finish);
    bar.quaternion.setFromUnitVectors(new Vector3(0,0,1),end.sub(start).normalize());
  }

  // Chassis, removable battery and overlapping shell plates.
  box(0,-.09,0,1.35,.74,2.5,.29,charcoal);
  box(0,.12,-.11,1.47,.46,2.62,.21,shell);
  box(0,.29,-.2,1.26,.21,2.32,.105,black);
  box(0,.34,-.2,1.24,.2,2.31,.1,shell);
  box(0,.35,-.39,1.04,.24,1.56,.09,edge);
  box(0,.472,-.39,.99,.015,1.4,.007,shell);
  box(0,.43,.65,.34,.045,.12,.02,charcoal);
  for (let i=0;i<4;i++) box((i-1.5)*.064,.454,.65,.038,.01,.046,0,blue);
  for (const side of [-1,1]) {
    for (let i=0;i<10;i++)
      box(side*.733,.11,-.83+i*.078,.024,.184,.044,.012,black).rotation.x = -.32;
    box(side*.74,.09,.17,.026,.18,.3,.013,charcoal);
    box(side*.758,.12,.17,.022,.04,.22,0,metal);
    box(side*.57,-.15,-.36,.24,.47,1.38,.1,charcoal);
    box(side*.67,-.11,-.37,.08,.13,1.22,.025,black);
    for (const front of [-1,1]) {
      const x = side * (front > 0 ? 2.42 : 2.13), z = front * 1.68;
      const y = front > 0 ? .06 : .33;
      const rootZ = front*.73;
      disk(side*.71,-.04,rootZ,.25,.36,black);
      disk(side*.71,.13,rootZ,.26,.16,shell);
      disk(side*.71,.217,rootZ,.159,.02,charcoal);
      disk(side*.71,.23,rootZ,.055,.02,metal);
      beam([side*.69,-.095,rootZ],[x,y-.075,z],.395,.275,charcoal);
      beam([side*.77,.005,rootZ],[x,y+.012,z],.36,.192,shell);
      beam([side*.94,-.04,rootZ+front*.19],[x-side*.18,y-.105,z-front*.12],.42,.044,black);
      disk(x,y-.12,z,.27,.38,shell,.19);
      disk(x,y-.265,z,.205,.115,black,.16);
      disk(x,y+.11,z,.225,.15,black);
      disk(x,y+.202,z,.211,.1,metal);
      disk(x,y+.27,z,.222,.09,charcoal,.211);
      disk(x,y+.33,z,.135,.07,black);
      disk(x,y+.388,z,.1,.055,metal,.115);
      disk(x,y+.42,z,.063,.023,black);
      for (let i=0;i<10;i++) {
        const angle = Math.PI*i/5;
        disk(x+.166*Math.sin(angle),y+.317,z+.166*Math.cos(angle),.028,.01,black);
      }
      // Front landing struts and inset position lights.
      if (front > 0) {
        beam([x,y-.08,z],[x+side*.15,-.99,z+.17],.155,.21,charcoal);
        beam([x,y-.105,z+.06],[x+side*.145,-.86,z+.232],.166,.1,shell);
        box(x+side*.15,-.98,z+.17,.19,.106,.29,.04,black);
        box(x+side*.061,-.37,z+.195,.123,.145,.03,.015,blue).rotation.x=-.2;
      } else {
        beam([side*.48,-.27,-1.03],[side*.58,-.96,-1.33],.16,.18,charcoal);
        box(side*.58,-.98,-1.32,.21,.11,.29,.04,black);
      }
      box(x,y-.015,z+.256,.195,.054,.038,.017,blue);
      const rotor = new Group();
      rotor.position.set(x,y+.341,z);
      rotor.rotation.y = front*side*.33 + (front<0 ? .28 : .52);
      for (const sign of [-1,1]) {
        const blade = new Shape();
        blade.moveTo(0,-.05);
        blade.bezierCurveTo(.52,-.18,1.1,-.154,1.568,.066);
        blade.lineTo(1.585,.159);
        blade.bezierCurveTo(1.12,.06,.48,.18,0,.05);
        const foil = part(new ExtrudeGeometry(blade,{bevelEnabled:false,depth:.031}),black,0,.014,0,rotor);
        foil.rotation.set(-Math.PI/2+.115,0,sign<0 ? Math.PI : 0,"YXZ");
        const stripe = part(new BoxGeometry(.057,.04,.139),edge,sign*1.423,sign*.006,-sign*.067,rotor);
        stripe.rotation.y = .25;
      }
      batch(rotor);
      body.add(rotor);
      rotors.push(rotor);
    }
  }

  // Stereo sensors and a suspended multi-element camera lens.
  box(0,.061,1.13,1.26,.425,.474,.147,charcoal);
  box(0,.061,1.346,1.12,.31,.113,.056,black);
  function lens(x: number,y: number,z: number,radius: number) {
    const ring = (depth: number, r: number, finish: MeshPhongMaterial) => {
      disk(x,y,z+depth*radius,r*radius,.19*radius,finish).rotation.x = Math.PI/2;
    };
    ring(0,1,black);
    ring(.12,.93,metal);
    ring(.17,.875,charcoal);
    ring(.22,.71,black);
    ring(.24,.56,glass);
    ring(.26,.36,black);
    part(new SphereGeometry(radius*.29,16,10),glass,x,y,z+.32*radius).scale.z=.26;
    part(new SphereGeometry(radius*.105,12,8),blue,x-radius*.26,y+radius*.26,z+.36*radius).scale.z=.3;
    part(new SphereGeometry(radius*.041,8,8),light,x-radius*.3,y+radius*.31,z+.39*radius);
  }
  for (const s of [-1,1]) {
    lens(.373*s,.066,1.405,.138);
    box(.43*s,-.429,1.005,.102,.5,.4,.05,metal);
    disk(.423*s,-.55,1.06,.197,.166,black).rotation.z=Math.PI/2;
    disk(.501*s,-.55,1.06,.123,.043,metal).rotation.z=Math.PI/2;
  }
  box(0,.071,1.405,.17,.035,.014,0,blue);
  box(0,-.56,1.112,.761,.676,.762,.135,charcoal);
  box(0,-.56,1.443,.7,.63,.18,.09,black);
  lens(0,-.56,1.543,.304);
  batch(body);
  return {body, rotors};
}

// Sample the same airframe and propellers that the viewer rotates. Dust stays
// attached to each moving part, including when switching to the overhead view.
function hologram(body: Group) {
  const uniforms = {
    drift:{ value: 1 }, time:{ value: 0 }, density:{ value:1 },
    pointer:{ value: new Vector2(8,8) },
  };
  const material = new ShaderMaterial({
    transparent:true, depthWrite:false, uniforms,
    vertexShader: `
      attribute vec3 seed;
      uniform float time, drift, density;
      uniform vec2 pointer;
      varying float opacity;
      void main() {
        vec3 p = position;
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(p,1.);
        vec2 d = clip.xy / clip.w - pointer;
        float force = 1. - smoothstep(.03,.32,length(d));
        float haze = pow(abs(seed.z), 6.);
        float phase = time*.8 + seed.x*10.;
        p += (seed + vec3(sin(phase),cos(phase),sin(phase*.7))*.35)
          * (.018 + haze*.83 + drift*4.5 + force*.48);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
        gl_PointSize = density * (1.2 + abs(seed.y)*1.2);
        opacity = (.58 - haze*.33) * (.65 + .35*abs(seed.x));
      }`,
    fragmentShader: `
      varying float opacity;
      void main(){
        float r = length(gl_PointCoord-.5);
        gl_FragColor = vec4(.085,.08,.063,opacity*(1.-smoothstep(.29,.5,r)));
      }`,
  });
  const clouds: Points[] = [];
  const finishes = new Set<MeshPhongMaterial>();
  const point = new Vector3();
  body.traverse(parent=>{
    if (!(parent instanceof Group)) return;
    const parts = parent.children.filter(child=>child instanceof Mesh);
    const geometry = mergeGeometries(parts.map(m=>m.geometry));
    const sampler = new MeshSurfaceSampler(new Mesh(geometry,parts[0].material)).build();
    const count = parent===body ? 29000 : 2600;
    const coords = new Float32Array(count*3);
    for (let i=0;i<count;i++) { sampler.sample(point); point.toArray(coords,i*3); }
    const dots = new BufferGeometry();
    dots.setAttribute("position",new Float32BufferAttribute(coords,3));
    dots.setAttribute("seed",new Float32BufferAttribute(coords.map(()=>Math.random()*2-1),3));
    const cloud = new Points(dots,material);
    clouds.push(cloud);
    parent.add(cloud);
    geometry.dispose();
    for (const m of parts) finishes.add(m.material);
  });
  for (const finish of finishes) {
    finish.alphaHash = true;
    finish.color.setScalar(finish.color.g*.94);
    finish.emissive.setScalar(0);
    finish.specular.setScalar(.18);
  }
  return {
    uniforms,
    draw() {
      for (const finish of finishes) finish.opacity = .78*(1-uniforms.drift.value);
    },
    dispose(){
      for(const cloud of clouds) cloud.geometry.dispose();
      material.dispose();
    },
  };
}

export function mountScene(canvas: HTMLCanvasElement, ready: () => void, lost: () => void) {
  const context = canvas.getContext("webgl2",{alpha:true,antialias:true,powerPreference:"low-power"});
  if (!context) return;
  const renderer = new WebGLRenderer({ canvas, context, alpha:true, antialias:true });
  renderer.setClearColor(new Color(0),0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(27,1,.1,60);
  const {body, rotors} = quadcopter();
  const dust = hologram(body);
  const { drift, pointer } = dust.uniforms;
  const gather = gsap.to(drift,{value:0,duration:1.55,ease:"power3.out",paused:true});
  const key = new DirectionalLight(0xfffbf6,2.25);
  key.position.set(-4,8,4);
  const rim = new DirectionalLight(0xfff8e6,3.6);
  rim.position.set(4,2,-5);
  scene.add(body,key,rim,new HemisphereLight(0xfffef4,0xb8afa3,1.22),new AmbientLight(0xffffff,.25));

  let visible = false, paused = false, dragging = false, previousX = 0, last = 0;
  const pose = {yaw: -.51, pitch: .35, roll: -.21, altitude:0};
  const hover = gsap.to(pose,{altitude:.128,roll:-.15, duration:2.45, ease:"sine.inOut",yoyo:true,repeat:-1,paused:true});
  let planView=false;
  function render() {
    body.rotation.set(pose.pitch,pose.yaw,pose.roll,"ZXY");
    body.position.y=.05+pose.altitude;
    dust.draw();
    renderer.render(scene,camera);
  }
  function frame(time: number) {
    const elapsed = time-last;
    if (elapsed < 1/32) return;
    last=time;
    dust.uniforms.time.value=time;
    rotors.forEach((rotor,i) => { rotor.rotation.y += (i===1 || i===2 ? 1 : -1)*Math.min(elapsed,.05)*2.45 });
    render();
  }
  function sync() {
    const active = visible && !document.hidden && !paused;
    hover.paused(!active);
    gather.paused(!active);
    if (active) gsap.ticker.add(frame);
    else gsap.ticker.remove(frame);
  }
  function resize() {
    const {clientWidth:w, clientHeight:h} = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
    renderer.setSize(w,h,false);
    dust.uniforms.density.value=renderer.getPixelRatio()*Math.min(1,w/560);
    camera.aspect=w/h;
    camera.position.z = Math.max(planView?16.5:10.9, 20.15/camera.aspect);
    camera.updateProjectionMatrix();
    render();
  }
  const observer = new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()});
  const size = new ResizeObserver(resize);
  function rotate(radians: number) {
    gsap.killTweensOf(pose,"yaw,pitch");
    pose.yaw += radians;
    render();
  }
  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    dragging=true;
    previousX=e.clientX;
  }
  function move(e: PointerEvent) {
    if (!e.isPrimary) return;
    if (dragging) {
      rotate((e.clientX-previousX)*.012);
      previousX=e.clientX;
    } else if (!paused && !planView && e.pointerType==="mouse") {
      const box=canvas.getBoundingClientRect();
      pointer.value.set(2*(e.clientX-box.left)/box.width-1,1-2*(e.clientY-box.top)/box.height);
      gsap.to(pose,{pitch:.35+((e.clientY-box.top)/box.height-.5)*.23,duration:.48,overwrite:"auto"});
    }
  }
  function up(){ dragging=false }
  function leave() {
    pointer.value.set(8,8);
    if (!paused && !planView) gsap.to(pose,{pitch:.35,duration:.6,overwrite:"auto"});
  }
  function view(top:boolean){
    planView=top;
    gsap.killTweensOf(pose,"yaw,pitch");
    resize();
    gsap.to(pose,{pitch:top?Math.PI/2:.35,yaw:top?0:-.51,duration:paused?0:.65,ease:"power3.inOut",onUpdate:render});
  }
  function reset(){ view(false) }
  function restore(){ resize(); ready(); sync() }
  function onLost(e: Event){ e.preventDefault(); gsap.ticker.remove(frame); hover.pause(); lost() }
  resize();
  size.observe(canvas);
  observer.observe(canvas);
  canvas.addEventListener("pointerdown",down);
  canvas.addEventListener("pointermove",move);
  canvas.addEventListener("lostpointercapture",up);
  canvas.addEventListener("pointerleave",leave);
  canvas.addEventListener("webglcontextlost",onLost);
  canvas.addEventListener("webglcontextrestored",restore);
  document.addEventListener("visibilitychange",sync);
  ready();
  return {
    rotate, reset, top:()=>view(true),
    pause(value: boolean) {
      paused=value;
      if (paused) { gather.progress(1); gsap.killTweensOf(pose,"pitch"); leave(); render() }
      sync();
    },
    dispose() {
      gsap.killTweensOf(pose);
      gsap.ticker.remove(frame);
      observer.disconnect();
      size.disconnect();
      canvas.removeEventListener("pointerdown",down);
      canvas.removeEventListener("pointermove",move);
      canvas.removeEventListener("lostpointercapture",up);
      canvas.removeEventListener("pointerleave",leave);
      canvas.removeEventListener("webglcontextlost",onLost);
      canvas.removeEventListener("webglcontextrestored",restore);
      document.removeEventListener("visibilitychange",sync);
      body.traverse(mesh=>{
        if (mesh instanceof Mesh) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
      });
      dust.dispose();
      gather.kill();
      renderer.dispose();
    }
  };
}
