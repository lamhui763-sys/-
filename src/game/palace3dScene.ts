// Three.js Procedural 3D Pilot Engine for 太和朝堂 (throne) & 乾清寢宮 (bedchamber)
// Zero external asset dependencies (all PBR textures generated procedurally via HTML5 Canvas).
// Strictly follows software WebGL detection, RoomEnvironment IBL, warm/cool lighting, and clean disposal.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  clampPalaceRoomPoint,
  type PalaceRoomId,
} from './palaceLayout';

export type CameraPreset3D = 'front' | 'left' | 'right' | 'back' | 'top';

export interface Palace3DController {
  setCameraPreset: (preset: CameraPreset3D) => void;
  adjustZoom: (delta: number) => void;
  setMoveInput: (dx: number, dz: number) => void;
  dispose: () => void;
}

export interface Palace3DMountOptions {
  container: HTMLElement;
  roomId: 'throne' | 'bedchamber';
  onPositionChange?: (pctX: number, pctY: number, isSeatedOnThrone: boolean) => void;
  onBlocked?: (label: string) => void;
}

// Pre-allocated math helpers outside the animation loop (zero per-frame GC)
const _tmpVec = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function detectSoftwareGl(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  return tex;
}

// Composite articulated 3D human figure (grounded at y=0, 6-9 parts, zero frozen statues!)
interface LivingFigure3D {
  group: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  baseX: number;
  baseZ: number;
  patrolX: number;
  patrolZ: number;
  speed: number;
  phase: number;
}

function buildFigure3D(
  role: 'emperor' | 'guard' | 'minister' | 'maid',
  isSoftwareGl: boolean
): LivingFigure3D {
  const group = new THREE.Group();

  const robeColor =
    role === 'emperor'
      ? 0xeab308
      : role === 'guard'
        ? 0x991b1b
        : role === 'minister'
          ? 0x1e4e5f
          : 0xec4899;
  const trimColor = role === 'emperor' ? 0xfef08a : role === 'guard' ? 0xf59e0b : role === 'minister' ? 0xfde68a : 0xfbcfe8;

  const robeMat = new THREE.MeshStandardMaterial({
    color: robeColor,
    roughness: role === 'emperor' ? 0.35 : 0.62,
    metalness: role === 'emperor' ? 0.32 : role === 'guard' ? 0.25 : 0.05,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    roughness: 0.25,
    metalness: role === 'emperor' || role === 'guard' ? 0.72 : 0.15,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c7a5, roughness: 0.65, metalness: 0 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x261a14, roughness: 0.85, metalness: 0 });

  // Legs (pivoted at hip y = 0.68)
  const makeLeg = (sideX: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(sideX, 0.68, 0);
    const legMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.56, 10), bootMat);
    legMesh.position.y = -0.28;
    legMesh.castShadow = !isSoftwareGl;
    pivot.add(legMesh);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.1, 0.26), bootMat);
    shoe.position.set(0, -0.63, 0.04);
    pivot.add(shoe);
    return pivot;
  };
  const leftLeg = makeLeg(-0.14);
  const rightLeg = makeLeg(0.14);
  group.add(leftLeg, rightLeg);

  // Robe skirt + torso
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 0.88, 12), robeMat);
  skirt.position.y = 0.62;
  skirt.castShadow = !isSoftwareGl;
  group.add(skirt);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.3), robeMat);
  torso.position.y = 1.24;
  torso.castShadow = !isSoftwareGl;
  group.add(torso);

  // Imperial jade belt / guard armor collar
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.11, 12), trimMat);
  belt.position.y = 0.96;
  group.add(belt);

  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.09, 0.34), trimMat);
  collar.position.y = 1.54;
  group.add(collar);

  // Arms (pivoted at shoulders y = 1.48)
  const makeArm = (sideX: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(sideX, 1.48, 0);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.48, 10), robeMat);
    sleeve.position.y = -0.22;
    pivot.add(sleeve);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), skinMat);
    hand.position.y = -0.5;
    pivot.add(hand);
    return pivot;
  };
  const leftArm = makeArm(-0.34);
  const rightArm = makeArm(0.34);
  group.add(leftArm, rightArm);

  // Guard spear in right hand
  if (role === 'guard') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.35, 8), bootMat);
    shaft.position.set(0.04, 0.3, 0.08);
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.34, 4), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.18 }));
    blade.position.set(0.04, 1.55, 0.08);
    rightArm.add(shaft, blade);
  }

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), skinMat);
  head.position.y = 1.82;
  head.castShadow = !isSoftwareGl;
  group.add(head);

  // Headgear tailored by role
  if (role === 'emperor') {
    const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.14, 12), new THREE.MeshStandardMaterial({ color: 0x1a130b, roughness: 0.5 }));
    crownBase.position.y = 2.02;
    const crownBoard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.52), trimMat);
    crownBoard.position.y = 2.13;
    const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.18, metalness: 0.35 }));
    jewel.position.set(0, 2.06, 0.21);
    group.add(crownBase, crownBoard, jewel);

    // Subtle grounded golden halo ring under Emperor
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.58, 28),
      new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    group.add(ring);
  } else if (role === 'guard') {
    const helmet = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.24, 12), trimMat);
    helmet.position.y = 2.04;
    const plume = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.18, 8), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 }));
    plume.position.y = 2.22;
    group.add(helmet, plume);
  } else if (role === 'minister') {
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.16, 12), bootMat);
    hat.position.y = 2.02;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.06), bootMat);
    wing.position.set(0, 2.02, -0.05);
    group.add(hat, wing);
  } else {
    // Palace maid twin hair buns
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), bootMat);
    hair.position.y = 1.84;
    const bunL = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), bootMat);
    bunL.position.set(-0.2, 2.0, -0.04);
    const bunR = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), bootMat);
    bunR.position.set(0.2, 2.0, -0.04);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.18, 6), trimMat);
    pin.rotation.z = Math.PI / 3;
    pin.position.set(0.18, 2.05, 0.02);
    group.add(hair, bunL, bunR, pin);
  }

  return {
    group,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    baseX: 0,
    baseZ: 0,
    patrolX: 0,
    patrolZ: 0,
    speed: 1,
    phase: 0,
  };
}

function addLantern(scene: THREE.Scene, x: number, y: number, z: number, addLight: boolean) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 0.85, 6),
    new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.9 })
  );
  cord.position.y = 0.72;
  const capMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.82, roughness: 0.25 });
  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.09, 10), capMat);
  topCap.position.y = 0.28;
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 14, 12),
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xff8c2b,
      emissiveIntensity: 1.05,
      roughness: 0.45,
    })
  );
  body.scale.set(1, 0.88, 1);
  const botCap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.14, 0.08, 10), capMat);
  botCap.position.y = -0.26;
  const tassel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.09, 0.35, 8),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65 })
  );
  tassel.position.y = -0.46;
  g.add(cord, topCap, body, botCap, tassel);
  scene.add(g);

  if (addLight) {
    const pt = new THREE.PointLight(0xffb454, 14, 14, 1.5);
    pt.position.set(x, y - 0.1, z);
    scene.add(pt);
  }
}

export function mountPalace3DScene(opts: Palace3DMountOptions): Palace3DController {
  const { container, roomId, onPositionChange, onBlocked } = opts;
  const isSoftwareGl = detectSoftwareGl();

  const width = Math.max(240, container.clientWidth || window.innerWidth);
  const height = Math.max(240, container.clientHeight || window.innerHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(width, height);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const bgColor = roomId === 'throne' ? 0x241610 : 0x281a14;
  scene.background = new THREE.Color(bgColor);
  scene.fog = new THREE.FogExp2(bgColor, 0.022);

  // Studio PBR Environment reflection (mandatory for crisp gold/brass/lacquer!)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 80);

  // Warm / cool 3-point lighting rig
  const hemi = new THREE.HemisphereLight(0xcbe0ff, 0x6b4528, 0.72);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffe0ad, 2.15);
  keyLight.position.set(5, 11, 8);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -12;
  keyLight.shadow.camera.right = 12;
  keyLight.shadow.camera.top = 12;
  keyLight.shadow.camera.bottom = -12;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xffcb8a, 0.75);
  rimLight.position.set(-7, 6, -8);
  scene.add(rimLight);

  // Room world dimensions in meters (mapped directly to 0..100 normalized layout!)
  const roomW = roomId === 'throne' ? 18 : 13.5;
  const roomD = roomId === 'throne' ? 15 : 11;
  const wallH = roomId === 'throne' ? 6.6 : 4.8;

  const pctToX = (pct: number) => ((pct - 50) / 100) * roomW;
  const pctToZ = (pct: number) => ((pct - 50) / 100) * roomD;
  const xToPct = (x: number) => (x / roomW) * 100 + 50;
  const zToPct = (z: number) => (z / roomD) * 100 + 50;

  // Procedural floor texture
  const floorTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      if (roomId === 'throne') {
        ctx.fillStyle = '#dec99f';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(110,80,40,0.22)';
        ctx.lineWidth = 4;
        for (let i = 0; i <= 4; i++) {
          ctx.beginPath(); ctx.moveTo((w / 4) * i, 0); ctx.lineTo((w / 4) * i, h); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, (h / 4) * i); ctx.lineTo(w, (h / 4) * i); ctx.stroke();
        }
        // Subtle warm marble veining
        ctx.strokeStyle = 'rgba(255,248,225,0.24)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 14; i++) {
          ctx.beginPath();
          ctx.moveTo(Math.random() * w, Math.random() * h);
          ctx.quadraticCurveTo(Math.random() * w, Math.random() * h, Math.random() * w, Math.random() * h);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = '#8b5e38';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 32) {
          ctx.fillStyle = y % 64 === 0 ? 'rgba(60,34,16,0.16)' : 'rgba(220,175,120,0.12)';
          ctx.fillRect(0, y, w, 30);
          ctx.strokeStyle = 'rgba(40,22,10,0.32)';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        }
      }
    },
    maxAniso,
    roomId === 'throne' ? 4 : 3,
    roomId === 'throne' ? 4 : 3
  );

  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(roomW, roomD),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: roomId === 'throne' ? 0.42 : 0.68, metalness: 0.05 })
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  // Outer walls with low cutaway south wall so front/orbit camera never gets blocked!
  const wallTex = makeCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = roomId === 'throne' ? '#6a1c19' : '#632924';
      ctx.fillRect(0, 0, w, h);
      // Lower dado wainscot
      ctx.fillStyle = '#3b1e14';
      ctx.fillRect(0, h * 0.72, w, h * 0.28);
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(0, h * 0.72); ctx.lineTo(w, h * 0.72); ctx.stroke();
      // Lattice window trim panels
      ctx.strokeStyle = 'rgba(245, 200, 100, 0.32)';
      ctx.lineWidth = 3;
      for (let x = 32; x < w; x += 128) {
        ctx.strokeRect(x, 28, 96, h * 0.56);
        ctx.beginPath();
        ctx.moveTo(x + 48, 28); ctx.lineTo(x + 48, 28 + h * 0.56);
        ctx.moveTo(x, 28 + h * 0.28); ctx.lineTo(x + 96, 28 + h * 0.28);
        ctx.stroke();
      }
    },
    maxAniso,
    2,
    1
  );
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.72, metalness: 0.08 });
  const northWall = new THREE.Mesh(new THREE.BoxGeometry(roomW + 0.5, wallH, 0.45), wallMat);
  northWall.position.set(0, wallH / 2, -roomD / 2);
  northWall.receiveShadow = true;
  const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.45, wallH, roomD + 0.5), wallMat);
  westWall.position.set(-roomW / 2, wallH / 2, 0);
  const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.45, wallH, roomD + 0.5), wallMat);
  eastWall.position.set(roomW / 2, wallH / 2, 0);
  // Subtle low south balustrade instead of full wall so south viewing stays open
  const southRail = new THREE.Mesh(
    new THREE.BoxGeometry(roomW + 0.5, 0.72, 0.35),
    new THREE.MeshStandardMaterial({ color: 0x5c241b, roughness: 0.7 })
  );
  southRail.position.set(0, 0.36, roomD / 2);
  scene.add(northWall, westWall, eastWall, southRail);

  // Coffered overhead roof beam strip along north/sides (keeps view unobstructed from above!)
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x4b1d13, roughness: 0.65, metalness: 0.12 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6b43c, metalness: 0.88, roughness: 0.2 });
  const northBeam = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.45, 0.7), beamMat);
  northBeam.position.set(0, wallH - 0.15, -roomD / 2 + 0.35);
  scene.add(northBeam);

  // Living non-player NPC figures list
  const livingNpcs: LivingFigure3D[] = [];

  if (roomId === 'throne') {
    // Crimson imperial carpet runner
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, roomD * 0.78),
      new THREE.MeshStandardMaterial({ color: 0x8f1a1a, roughness: 0.86, polygonOffset: true, polygonOffsetFactor: -1 })
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.015, 0.6);
    rug.receiveShadow = true;
    scene.add(rug);

    // Gold border trim strips along carpet
    for (const sx of [-1.85, 1.85]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.14, roomD * 0.78), goldMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(sx, 0.02, 0.6);
      scene.add(strip);
    }

    // Stepped white marble dais
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xede3cf, roughness: 0.38, metalness: 0.04 });
    const dais1 = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.32, 4.4), marbleMat);
    dais1.position.set(0, 0.16, -4.1);
    dais1.receiveShadow = true;
    const dais2 = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.28, 3.2), marbleMat);
    dais2.position.set(0, 0.46, -4.45);
    dais2.receiveShadow = true;
    scene.add(dais1, dais2);

    // Nine-Dragon Carved Golden Screen behind the empty throne
    const screenTex = makeCanvasTexture(
      512,
      256,
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#925d11');
        g.addColorStop(0.5, '#d99e28');
        g.addColorStop(1, '#78480c');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 8;
        ctx.strokeRect(10, 10, w - 20, h - 20);
        // Subtle stylized imperial cloud & dragon emblem
        ctx.fillStyle = 'rgba(254,240,138,0.28)';
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, 72, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 58px "Noto Serif TC", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fef08a';
        ctx.fillText('正大光明', w / 2, h / 2);
      },
      maxAniso
    );
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(6.4, 3.4, 0.22),
      new THREE.MeshStandardMaterial({ map: screenTex, roughness: 0.34, metalness: 0.52 })
    );
    screen.position.set(0, 2.25, -5.95);
    screen.castShadow = !isSoftwareGl;
    scene.add(screen);

    // EMPTY Golden Dragon Throne (multi-part composite group, NO seated statue!)
    const throneGroup = new THREE.Group();
    throneGroup.position.set(0, 0.6, -4.55);
    const throneBase = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.55, 1.35), goldMat);
    throneBase.position.y = 0.275;
    const cushion = new THREE.Mesh(
      new THREE.BoxGeometry(1.65, 0.14, 1.0),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.72 })
    );
    cushion.position.set(0, 0.62, 0.06);
    const backRest = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.65, 0.22), goldMat);
    backRest.position.set(0, 1.3, -0.56);
    const backArch = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.22, 16, 1, false, 0, Math.PI), goldMat);
    backArch.rotation.z = Math.PI / 2;
    backArch.rotation.y = Math.PI / 2;
    backArch.position.set(0, 2.08, -0.56);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.56, 1.15), goldMat);
    armL.position.set(-0.95, 0.82, 0.05);
    const armR = armL.clone();
    armR.position.x = 0.95;
    throneGroup.add(throneBase, cushion, backRest, backArch, armL, armR);
    scene.add(throneGroup);

    // 4 Grand Vermilion Lacquer Pillars with gold dragon collars & marble drum bases
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.36, metalness: 0.08 });
    const pillarCoords = [
      [-5.1, -3.2],
      [5.1, -3.2],
      [-5.1, 2.2],
      [5.1, 2.2],
    ];
    for (const [px, pz] of pillarCoords) {
      const pg = new THREE.Group();
      pg.position.set(px, 0, pz);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.66, 0.36, 16), marbleMat);
      base.position.y = 0.18;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, wallH - 0.36, 18), pillarMat);
      shaft.position.y = (wallH + 0.36) / 2;
      shaft.castShadow = !isSoftwareGl;
      const collar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.18, 16), goldMat);
      collar1.position.y = 1.6;
      const collar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.22, 16), goldMat);
      collar2.position.y = wallH - 0.6;
      pg.add(base, shaft, collar1, collar2);
      scene.add(pg);
    }

    // Twin Bronze Incense Braziers flanking the stairs
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x805526, metalness: 0.78, roughness: 0.34 });
    for (const bx of [-3.1, 3.1]) {
      const bg = new THREE.Group();
      bg.position.set(bx, 0, -2.1);
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, Math.PI * 0.4, Math.PI * 0.6), bronzeMat);
      bowl.position.y = 0.85;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.05, 8, 16), goldMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.96;
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.65, 10), bronzeMat);
      stand.position.y = 0.32;
      bg.add(bowl, rim, stand);
      scene.add(bg);
    }

    // Hanging Warm Palace Lanterns
    addLantern(scene, -3.2, 4.9, 0.2, true);
    addLantern(scene, 3.2, 4.9, 0.2, true);
    addLantern(scene, -6.2, 4.9, -4.0, false);
    addLantern(scene, 6.2, 4.9, -4.0, false);

    // Living 3D Guards & Court Ministers (gently breathing & pacing)
    const placements: Array<{ role: 'guard' | 'minister'; x: number; z: number; px: number; pz: number; ph: number }> = [
      { role: 'guard', x: -3.2, z: -0.4, px: 0, pz: 0.55, ph: 0.4 },
      { role: 'guard', x: 3.2, z: -0.4, px: 0, pz: -0.55, ph: 1.9 },
      { role: 'minister', x: -2.6, z: 2.2, px: 0.35, pz: 0.12, ph: 0.8 },
      { role: 'minister', x: 2.6, z: 2.2, px: -0.35, pz: 0.12, ph: 2.5 },
    ];
    for (const pl of placements) {
      const fig = buildFigure3D(pl.role, isSoftwareGl);
      fig.baseX = pl.x;
      fig.baseZ = pl.z;
      fig.patrolX = pl.px;
      fig.patrolZ = pl.pz;
      fig.speed = 0.85;
      fig.phase = pl.ph;
      fig.group.position.set(pl.x, 0, pl.z);
      fig.group.rotation.y = pl.x < 0 ? Math.PI * 0.45 : -Math.PI * 0.45;
      scene.add(fig.group);
      livingNpcs.push(fig);
    }
  } else {
    // 乾清寢宮 (Qianqing Bedchamber) 3D Interior
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 5.2),
      new THREE.MeshStandardMaterial({ color: 0x7a1d2d, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -1 })
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(-0.6, 0.015, 0.35);
    scene.add(rug);

    // Ornate Raised Canopy Dragon Bed (乾清龍榻)
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x452211, roughness: 0.45, metalness: 0.08 });
    const silkRed = new THREE.MeshStandardMaterial({ color: 0x9f1239, roughness: 0.65, metalness: 0.12 });
    const silkDrape = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      roughness: 0.6,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    const bedGroup = new THREE.Group();
    bedGroup.position.set(3.5, 0, -1.6);
    const bedPlat = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.52, 3.2), darkWood);
    bedPlat.position.y = 0.26;
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.28, 2.85), silkRed);
    mattress.position.y = 0.64;
    const quilt = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.16, 2.65),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.58 })
    );
    quilt.position.set(-0.35, 0.82, 0);
    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.2, 1.35),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 })
    );
    pillow.position.set(1.1, 0.86, 0);
    bedGroup.add(bedPlat, mattress, quilt, pillow);

    // 4 Carved bedposts + gilded canopy roof + draped curtains
    for (const px of [-1.75, 1.75]) {
      for (const pz of [-1.45, 1.45]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.95, 10), darkWood);
        post.position.set(px, 1.5, pz);
        bedGroup.add(post);
      }
    }
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.95, 0.24, 3.35), darkWood);
    canopy.position.y = 3.0;
    const canopyTrim = new THREE.Mesh(new THREE.BoxGeometry(4.02, 0.12, 3.42), goldMat);
    canopyTrim.position.y = 2.88;
    const drapeL = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.1), silkDrape);
    drapeL.position.set(-1.72, 1.8, -0.82);
    drapeL.rotation.y = Math.PI / 2;
    const drapeR = drapeL.clone();
    drapeR.position.z = 0.82;
    bedGroup.add(canopy, canopyTrim, drapeL, drapeR);
    scene.add(bedGroup);

    // Painted Landscape Folding Screen (山水屏風)
    const landscapeTex = makeCanvasTexture(
      512,
      256,
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#f3e7c9');
        g.addColorStop(1, '#d9c59b');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        // Ink wash mountains
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.moveTo(0, h); ctx.lineTo(120, 90); ctx.lineTo(240, 175); ctx.lineTo(360, 68); ctx.lineTo(w, 180); ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(30,64,56,0.55)';
        ctx.beginPath();
        ctx.moveTo(0, h); ctx.lineTo(80, 160); ctx.lineTo(210, 210); ctx.lineTo(330, 145); ctx.lineTo(w, 210); ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#6b4226';
        ctx.lineWidth = 8;
        for (let i = 0; i <= 4; i++) {
          ctx.beginPath(); ctx.moveTo((w / 4) * i, 0); ctx.lineTo((w / 4) * i, h); ctx.stroke();
        }
      },
      maxAniso
    );
    const foldScreen = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 2.35, 0.14),
      new THREE.MeshStandardMaterial({ map: landscapeTex, roughness: 0.65 })
    );
    foldScreen.position.set(-1.8, 1.18, -3.7);
    scene.add(foldScreen);

    // Mahogany Writing Desk with scroll & brush (紫檀書桌)
    const desk = new THREE.Group();
    desk.position.set(-3.9, 0, -1.0);
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 1.25), darkWood);
    deskTop.position.y = 0.88;
    const scroll = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.03, 0.6), new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 }));
    scroll.position.set(0, 0.96, 0);
    const inkstone = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.16), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35 }));
    inkstone.position.set(0.65, 0.97, -0.2);
    desk.add(deskTop, scroll, inkstone);
    for (const lx of [-1.05, 1.05]) {
      for (const lz of [-0.5, 0.5]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.88, 0.14), darkWood);
        leg.position.set(lx, 0.44, lz);
        desk.add(leg);
      }
    }
    scene.add(desk);

    // Carved Round Tea Table with Celadon Teapot & Cups + 2 stools
    const tea = new THREE.Group();
    tea.position.set(0.1, 0, 2.15);
    const tTop = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.86, 0.12, 20), darkWood);
    tTop.position.y = 0.68;
    const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.48, 0.68, 12), darkWood);
    tBase.position.y = 0.34;
    const teapot = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0x6ee7b7, roughness: 0.18, metalness: 0.12 })
    );
    teapot.position.y = 0.84;
    const cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.09, 10), new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.2 }));
    cup1.position.set(-0.28, 0.78, 0.12);
    const cup2 = cup1.clone();
    cup2.position.set(0.26, 0.78, -0.14);
    for (const sx of [-1.25, 1.25]) {
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.44, 12), darkWood);
      stool.position.set(sx, 0.22, 0);
      tea.add(stool);
    }
    tea.add(tTop, tBase, teapot, cup1, cup2);
    scene.add(tea);

    // Warm Hanging Lanterns
    addLantern(scene, -2.5, 3.8, -0.5, true);
    addLantern(scene, 2.4, 3.8, 0.8, true);

    // Living 3D Palace Maid & Guard inside Qianqing Bedchamber
    const maid = buildFigure3D('maid', isSoftwareGl);
    maid.baseX = -1.2;
    maid.baseZ = 0.8;
    maid.patrolX = 0.7;
    maid.patrolZ = 0.2;
    maid.speed = 0.75;
    maid.phase = 0.5;
    maid.group.position.set(maid.baseX, 0, maid.baseZ);
    scene.add(maid.group);
    livingNpcs.push(maid);

    const guard = buildFigure3D('guard', isSoftwareGl);
    guard.baseX = -5.0;
    guard.baseZ = 2.0;
    guard.patrolX = 0;
    guard.patrolZ = 0.6;
    guard.speed = 0.65;
    guard.phase = 1.7;
    guard.group.position.set(guard.baseX, 0, guard.baseZ);
    guard.group.rotation.y = Math.PI / 2;
    scene.add(guard.group);
    livingNpcs.push(guard);
  }

  // Click target golden ring
  const targetRing = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.44, 24),
    new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  targetRing.rotation.x = -Math.PI / 2;
  targetRing.position.y = 0.04;
  targetRing.visible = false;
  scene.add(targetRing);

  // Emperor player 3D character
  const emperor = buildFigure3D('emperor', isSoftwareGl);
  const startPctX = roomId === 'throne' ? 50 : 34;
  const startPctY = roomId === 'throne' ? 68 : 64;
  let posPctX = startPctX;
  let posPctY = startPctY;
  emperor.group.position.set(pctToX(posPctX), 0, pctToZ(posPctY));
  scene.add(emperor.group);

  // Orbit camera parameters (drag to look 360° around front/back/left/right!)
  let targetYaw = 0;
  let curYaw = 0;
  let targetPitch = roomId === 'throne' ? 0.46 : 0.42;
  let curPitch = targetPitch;
  let targetDist = roomId === 'throne' ? 11.4 : 8.2;
  let curDist = targetDist;

  // Player walk input & click-to-walk target
  let moveInputX = 0;
  let moveInputZ = 0;
  const keysPressed = new Set<string>();
  let walkTarget: { pctX: number; pctY: number } | null = null;
  let lastReportedAt = 0;
  let lastBlockAt = 0;

  // Pointer drag (orbit) vs short tap (walk on floor)
  let dragging = false;
  let dragMoved = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    dragMoved = false;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    renderer.domElement.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    if (Math.hypot(dx, dy) > 4) dragMoved = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    targetYaw -= dx * 0.0085;
    targetPitch = THREE.MathUtils.clamp(targetPitch + dy * 0.006, 0.14, 1.18);
  };
  const onPointerUp = (e: PointerEvent) => {
    if (dragging && !dragMoved) {
      // Short click/tap: raycast floor and walk there!
      const rect = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_ndc, camera);
      if (_raycaster.ray.intersectPlane(_floorPlane, _tmpVec)) {
        const txPct = xToPct(_tmpVec.x);
        const tyPct = zToPct(_tmpVec.z);
        const clamped = clampPalaceRoomPoint(roomId as PalaceRoomId, txPct, tyPct, posPctX, posPctY, 3);
        walkTarget = { pctX: clamped.x, pctY: clamped.y };
        targetRing.position.set(pctToX(clamped.x), 0.04, pctToZ(clamped.y));
        targetRing.visible = true;
      }
    }
    dragging = false;
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    targetDist = THREE.MathUtils.clamp(targetDist + e.deltaY * 0.008, 4.2, roomId === 'throne' ? 16.5 : 12.5);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    keysPressed.add(e.code);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keysPressed.delete(e.code);
  };
  const onResize = () => {
    const nw = Math.max(240, container.clientWidth || window.innerWidth);
    const nh = Math.max(240, container.clientHeight || window.innerHeight);
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
    renderer.setSize(nw, nh);
  };

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);

  // Pre-warm shaders once on GPU devices
  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  let frameId = 0;
  let disposed = false;
  const clock = new THREE.Clock();

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (st === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  const tick = () => {
    if (disposed) return;
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;

    // 1. Movement input relative to camera yaw (intuitive forward/back/left/right!)
    let inX = moveInputX;
    let inZ = moveInputZ;
    if (keysPressed.has('KeyA') || keysPressed.has('ArrowLeft')) inX -= 1;
    if (keysPressed.has('KeyD') || keysPressed.has('ArrowRight')) inX += 1;
    if (keysPressed.has('KeyW') || keysPressed.has('ArrowUp')) inZ -= 1;
    if (keysPressed.has('KeyS') || keysPressed.has('ArrowDown')) inZ += 1;

    let moving = false;
    let worldMoveX = 0;
    let worldMoveZ = 0;
    if (Math.abs(inX) > 0.05 || Math.abs(inZ) > 0.05) {
      walkTarget = null;
      targetRing.visible = false;
      const len = Math.hypot(inX, inZ);
      const nx = inX / len;
      const nz = inZ / len;
      const sinY = Math.sin(curYaw);
      const cosY = Math.cos(curYaw);
      worldMoveX = nx * cosY + nz * sinY;
      worldMoveZ = -nx * sinY + nz * cosY;
      moving = true;
    } else if (walkTarget) {
      const dx = pctToX(walkTarget.pctX) - emperor.group.position.x;
      const dz = pctToZ(walkTarget.pctY) - emperor.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.25) {
        worldMoveX = dx / dist;
        worldMoveZ = dz / dist;
        moving = true;
      } else {
        walkTarget = null;
        targetRing.visible = false;
      }
    }

    if (moving) {
      const speedMeters = 4.2;
      const candX = emperor.group.position.x + worldMoveX * speedMeters * dt;
      const candZ = emperor.group.position.z + worldMoveZ * speedMeters * dt;
      const clamped = clampPalaceRoomPoint(roomId as PalaceRoomId, xToPct(candX), zToPct(candZ), posPctX, posPctY, 3);
      if (clamped.blockedBy && t - lastBlockAt > 0.9) {
        lastBlockAt = t;
        onBlocked?.(clamped.blockedBy);
      }
      posPctX = clamped.x;
      posPctY = clamped.y;
      emperor.group.position.set(pctToX(posPctX), 0, pctToZ(posPctY));
      const targetAngle = Math.atan2(worldMoveX, worldMoveZ);
      let diff = targetAngle - emperor.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      emperor.group.rotation.y += diff * Math.min(1, dt * 10);
    }

    // Emperor limb swing + throne seating elevation!
    const onThrone =
      roomId === 'throne' &&
      Math.hypot(posPctX - 50, posPctY - 23) < 12;
    const baseY = onThrone ? 0.65 : 0;
    emperor.group.position.y = THREE.MathUtils.damp(emperor.group.position.y, baseY, 8, dt);
    const swing = moving ? Math.sin(t * 11) * 0.45 : Math.sin(t * 2.2) * 0.04;
    emperor.leftLeg.rotation.x = onThrone ? -1.1 : swing;
    emperor.rightLeg.rotation.x = onThrone ? -1.1 : -swing;
    emperor.leftArm.rotation.x = -swing * 0.7;
    emperor.rightArm.rotation.x = swing * 0.7;

    // Animate living NPCs (pacing & subtle breathing)
    for (const npc of livingNpcs) {
      const s = Math.sin(t * npc.speed + npc.phase);
      const nx = npc.baseX + npc.patrolX * s;
      const nz = npc.baseZ + npc.patrolZ * s;
      npc.group.position.set(nx, 0, nz);
      const npcSwing = Math.cos(t * npc.speed + npc.phase) * 0.24;
      npc.leftLeg.rotation.x = npcSwing;
      npc.rightLeg.rotation.x = -npcSwing;
      npc.leftArm.rotation.x = -npcSwing * 0.6;
      npc.rightArm.rotation.x = npcSwing * 0.6;
    }

    // Smooth camera orbit follow
    curYaw = THREE.MathUtils.damp(curYaw, targetYaw, 8, dt);
    curPitch = THREE.MathUtils.damp(curPitch, targetPitch, 8, dt);
    curDist = THREE.MathUtils.damp(curDist, targetDist, 8, dt);

    const lookX = emperor.group.position.x * 0.65;
    const lookY = 1.45;
    const lookZ = emperor.group.position.z * 0.65 - (roomId === 'throne' ? 1.1 : 0.3);

    const camX = lookX + Math.sin(curYaw) * Math.cos(curPitch) * curDist;
    const camY = Math.max(1.2, lookY + Math.sin(curPitch) * curDist);
    const camZ = lookZ + Math.cos(curYaw) * Math.cos(curPitch) * curDist;
    camera.position.set(camX, camY, camZ);
    camera.lookAt(lookX, lookY, lookZ);

    // Sync live normalized position back to the 殿 layered minimap
    if (onPositionChange && t - lastReportedAt > 0.12) {
      lastReportedAt = t;
      onPositionChange(posPctX, posPctY, onThrone);
    }

    renderer.render(scene, camera);

    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);
  };

  tick();

  return {
    setCameraPreset(preset: CameraPreset3D) {
      if (preset === 'front') {
        targetYaw = 0;
        targetPitch = 0.42;
        targetDist = roomId === 'throne' ? 11.4 : 8.2;
      } else if (preset === 'left') {
        targetYaw = Math.PI * 0.5;
        targetPitch = 0.36;
        targetDist = roomId === 'throne' ? 10.5 : 8.0;
      } else if (preset === 'right') {
        targetYaw = -Math.PI * 0.5;
        targetPitch = 0.36;
        targetDist = roomId === 'throne' ? 10.5 : 8.0;
      } else if (preset === 'back') {
        targetYaw = Math.PI;
        targetPitch = 0.42;
        targetDist = roomId === 'throne' ? 11.2 : 8.0;
      } else {
        targetYaw = 0;
        targetPitch = 1.1;
        targetDist = roomId === 'throne' ? 13.5 : 10.2;
      }
    },
    adjustZoom(delta: number) {
      targetDist = THREE.MathUtils.clamp(targetDist + delta, 4.2, roomId === 'throne' ? 16.5 : 12.5);
    },
    setMoveInput(dx: number, dz: number) {
      moveInputX = dx;
      moveInputZ = dz;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material?.dispose();
        }
      });
      floorTex.dispose();
      wallTex.dispose();
      envTex.dispose();
      renderer.dispose();
    },
  };
}
