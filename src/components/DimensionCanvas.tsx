import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { AnimationIntensity, DimensionSceneAPI, DimensionSector } from '../types/dimension';

const MILKY_WAY_TEXTURE_URL = '/src/assets/images/milky_way_astrophotography_1796479280777.jpg';

interface DimensionCanvasProps {
  isDark: boolean;
  skipIntroInitial: boolean;
  animationIntensity: AnimationIntensity;
  prefersReducedMotion: boolean;
  blastOverlayRef: React.RefObject<HTMLDivElement | null>;
  onIntroComplete: () => void;
  onIntroStart: () => void;
  onSceneReady: (api: DimensionSceneAPI | null) => void;
}

// Pre-allocated math helpers for zero-GC physics & render ticks
const _coreColor = new THREE.Color();
const _armGoldColor = new THREE.Color();
const _armBlueColor = new THREE.Color();
const _mixColor = new THREE.Color();
const _tempColor = new THREE.Color();
const _originVec = new THREE.Vector3();
const _diffVec = new THREE.Vector3();
const _forceVec = new THREE.Vector3();
const _tangentVec = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndcPointer = new THREE.Vector2();
const _impulseOrigin = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createExtrudedShape(
  points: [number, number][],
  holes: [number, number][][] | null,
  depth: number,
  bevelThickness = 0.08,
  bevelSize = 0.06,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  if (holes) {
    holes.forEach((hPts) => {
      const hole = new THREE.Path();
      hole.moveTo(hPts[0][0], hPts[0][1]);
      for (let j = 1; j < hPts.length; j++) {
        hole.lineTo(hPts[j][0], hPts[j][1]);
      }
      hole.closePath();
      shape.holes.push(hole);
    });
  }

  return new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 3,
  });
}

function easeInQuad(t: number): number {
  return t * t;
}

interface ScatterPartUserData {
  craftPos: THREE.Vector3;
  craftRot: THREE.Euler;
  orbitTarget: THREE.Vector3;
  scatterRot: THREE.Euler;
  mass: number;
  velocity: THREE.Vector3;
  angularVel: THREE.Vector3;
  orbitRadius: number;
  orbitDirection: number;
  phase: number;
}

interface DigitUserData {
  craftPos: THREE.Vector3;
  craftRot: THREE.Euler;
  targetPos: THREE.Vector3;
  targetRot: THREE.Euler;
  mass: number;
  velocity: THREE.Vector3;
  angularVel: THREE.Vector3;
  phase: number;
}

export function DimensionCanvas({
  isDark,
  skipIntroInitial,
  animationIntensity,
  prefersReducedMotion,
  blastOverlayRef,
  onIntroComplete,
  onIntroStart,
  onSceneReady,
}: DimensionCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const callbacksRef = useRef({ onIntroComplete, onIntroStart, onSceneReady });
  callbacksRef.current = { onIntroComplete, onIntroStart, onSceneReady };

  const initialPropsRef = useRef({
    isDark,
    skipIntroInitial,
    animationIntensity,
    prefersReducedMotion,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      callbacksRef.current.onSceneReady(null);
      callbacksRef.current.onIntroComplete();
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);

    const scene = new THREE.Scene();
    const darkBg = new THREE.Color(0x040407);
    const lightBg = new THREE.Color(0xfff8f3);

    let currentIsDark = initialPropsRef.current.isDark;
    let currentIntensity: AnimationIntensity = initialPropsRef.current.animationIntensity;
    let galaxyRotSpeed = 0.025;
    let driftMultiplier = 1.0;

    scene.background = (currentIsDark ? darkBg : lightBg).clone();
    scene.fog = new THREE.FogExp2(currentIsDark ? 0x040407 : 0xfff8f3, 0.012);

    const getResponsiveMetrics = () => {
      const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
      const monolithScale =
        aspect < 1.15 ? THREE.MathUtils.clamp(aspect * 0.96, 0.46, 1.0) : 1.0;
      const monolithBaseY = aspect < 0.85 ? 1.95 : aspect < 1.15 ? 1.75 : 1.68;
      const galaxyScale = aspect < 0.9 ? 0.72 : 1.0;
      const cameraFinalZ = aspect < 0.85 ? 13.4 : 12.2;
      return { aspect, monolithScale, monolithBaseY, galaxyScale, cameraFinalZ };
    };

    let metrics = getResponsiveMetrics();

    const camera = new THREE.PerspectiveCamera(50, metrics.aspect, 0.1, 260);
    camera.position.set(0, 2.0, 15.8);

    // Camera inertial spring state for physical weight
    const camVel = new THREE.Vector3();
    const camLookAt = new THREE.Vector3(0, 0.5, -2);
    const camLookVel = new THREE.Vector3();

    // Procedural Studio Environment Map
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Three-Point Cosmic Lighting Rig
    const hemiLight = new THREE.HemisphereLight(
      0xfff8f3,
      currentIsDark ? 0x16130f : 0xc8baa6,
      currentIsDark ? 0.95 : 0.78,
    );
    scene.add(hemiLight);

    const galaxyCoreLight = new THREE.PointLight(0xfff5e0, 4.0, 90);
    galaxyCoreLight.position.set(0, 2.2, -18);
    scene.add(galaxyCoreLight);

    const icyRimLight = new THREE.PointLight(0xb6c7ed, 2.6, 56);
    icyRimLight.position.set(-10, 7, 5);
    scene.add(icyRimLight);

    const warmFillLight = new THREE.PointLight(0xe5c188, 2.4, 52);
    warmFillLight.position.set(10, -3, 7);
    scene.add(warmFillLight);

    // 1. Deep-Space Multi-Spectral Starfield
    const maxStarCount = 2400;
    const starPos = new Float32Array(maxStarCount * 3);
    const starColDark = new Float32Array(maxStarCount * 3);
    const starColLight = new Float32Array(maxStarCount * 3);
    const cWhite = new THREE.Color(0xfff8f3);
    const cGold = new THREE.Color(0xe5c188);
    const cBlue = new THREE.Color(0xb6c7ed);
    const cBronzeInk = new THREE.Color(0x755a2a);
    const cSlateInk = new THREE.Color(0x4e5e80);

    for (let sIdx = 0; sIdx < maxStarCount; sIdx++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);
      const dist = 42 + Math.random() * 95;
      starPos[sIdx * 3] = dist * Math.sin(phi) * Math.cos(theta);
      starPos[sIdx * 3 + 1] = dist * Math.sin(phi) * Math.sin(theta);
      starPos[sIdx * 3 + 2] = dist * Math.cos(phi) - 18;

      const pick = Math.random();
      const colDark = pick < 0.62 ? cWhite : pick < 0.82 ? cBlue : cGold;
      starColDark[sIdx * 3] = colDark.r;
      starColDark[sIdx * 3 + 1] = colDark.g;
      starColDark[sIdx * 3 + 2] = colDark.b;

      const colLight = pick < 0.55 ? cBronzeInk : cSlateInk;
      starColLight[sIdx * 3] = colLight.r;
      starColLight[sIdx * 3 + 1] = colLight.g;
      starColLight[sIdx * 3 + 2] = colLight.b;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(currentIsDark ? starColDark.slice() : starColLight.slice(), 3),
    );
    starGeo.setDrawRange(0, currentIntensity === 'low' ? 900 : maxStarCount);

    const starMat = new THREE.PointsMaterial({
      size: 0.22,
      vertexColors: true,
      transparent: true,
      opacity: currentIsDark ? 0.9 : 0.58,
    });
    const starField = new THREE.Points(starGeo, starMat);
    scene.add(starField);

    // 2. Original Milky Way Astrophotography Backdrop
    const galaxyGroup = new THREE.Group();
    galaxyGroup.position.set(0, 2.1, -26);
    galaxyGroup.scale.setScalar(metrics.galaxyScale);
    scene.add(galaxyGroup);

    const textureLoader = new THREE.TextureLoader();
    const milkyWayPhotoTex = textureLoader.load(MILKY_WAY_TEXTURE_URL);
    milkyWayPhotoTex.colorSpace = THREE.SRGBColorSpace;
    milkyWayPhotoTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const galaxyBackdropGeo = new THREE.PlaneGeometry(54, 30.375);
    const galaxyBackdropMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: milkyWayPhotoTex },
        uIsDark: { value: currentIsDark ? 1.0 : 0.0 },
        uTint: { value: new THREE.Color(0xffffff) },
        uLightCore: { value: new THREE.Color(0x8b6322) },
        uLightArm: { value: new THREE.Color(0x2d3e63) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uIsDark;
        uniform vec3 uTint;
        uniform vec3 uLightCore;
        uniform vec3 uLightArm;
        varying vec2 vUv;

        void main() {
          vec4 tex = texture2D(uMap, vUv);
          vec2 centered = (vUv - 0.5) * 2.0;
          float dist = length(centered * vec2(0.95, 1.08));
          float edgeMask = 1.0 - smoothstep(0.45, 0.98, dist);
          float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));

          if (uIsDark > 0.5) {
            float darkAlpha = smoothstep(0.03, 0.24, luma) * edgeMask;
            vec3 darkColor = tex.rgb * uTint * 1.12;
            gl_FragColor = vec4(darkColor, darkAlpha * 0.96);
          } else {
            float warmBalance = clamp((tex.r - tex.b) * 2.4 + 0.5, 0.0, 1.0);
            vec3 celestialTint = mix(uLightArm, uLightCore, warmBalance);
            vec3 richColor = mix(celestialTint, tex.rgb * 0.65, 0.28) * uTint;
            float structuredLuma = pow(clamp(luma, 0.0, 1.0), 0.85);
            float lightAlpha = smoothstep(0.05, 0.68, structuredLuma) * edgeMask * 0.62;
            gl_FragColor = vec4(richColor, lightAlpha);
          }
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    const galaxyBackdropMesh = new THREE.Mesh(galaxyBackdropGeo, galaxyBackdropMat);
    galaxyBackdropMesh.position.set(0, 0, -1.5);
    galaxyBackdropMesh.rotation.z = -0.05;
    galaxyGroup.add(galaxyBackdropMesh);

    const maxGalCount = 1400;
    const galPos = new Float32Array(maxGalCount * 3);
    const galCol = new Float32Array(maxGalCount * 3);
    const galRadii = new Float32Array(maxGalCount);
    const arms = 4;

    _coreColor.setHex(0xfffdf7);
    _armGoldColor.setHex(0xe5c188);
    _armBlueColor.setHex(0x9bb8f0);

    for (let gIdx = 0; gIdx < maxGalCount; gIdx++) {
      const r = 1.6 + Math.pow(Math.random(), 1.4) * 14.5;
      galRadii[gIdx] = r;
      const armAngle = ((gIdx % arms) / arms) * Math.PI * 2;
      const spinAngle = r * 0.48;
      const spread = (Math.random() - 0.5) * (0.7 + r * 0.12);
      const vertSpread = (Math.random() - 0.5) * (1.0 / (1 + r * 0.2));

      galPos[gIdx * 3] = Math.cos(armAngle + spinAngle) * r + spread;
      galPos[gIdx * 3 + 1] = vertSpread;
      galPos[gIdx * 3 + 2] = Math.sin(armAngle + spinAngle) * r + spread;

      _mixColor.copy(_coreColor);
      _mixColor.lerp(r < 7.5 ? _armGoldColor : _armBlueColor, Math.min((r - 1.6) / 10, 1));
      galCol[gIdx * 3] = _mixColor.r;
      galCol[gIdx * 3 + 1] = _mixColor.g;
      galCol[gIdx * 3 + 2] = _mixColor.b;
    }

    const galGeo = new THREE.BufferGeometry();
    galGeo.setAttribute('position', new THREE.BufferAttribute(galPos, 3));
    galGeo.setAttribute('color', new THREE.BufferAttribute(galCol, 3));
    galGeo.setDrawRange(0, currentIntensity === 'low' ? 500 : maxGalCount);

    const galMat = new THREE.PointsMaterial({
      size: 0.13,
      vertexColors: true,
      transparent: true,
      opacity: currentIsDark ? 0.52 : 0.36,
      blending: currentIsDark ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    });
    const milkyWayDust = new THREE.Points(galGeo, galMat);
    milkyWayDust.rotation.x = 0.56;
    milkyWayDust.rotation.z = -0.32;
    galaxyGroup.add(milkyWayDust);

    // 3. Heavy Forged Spacecraft -> 404 Monolith Assembly (with Mass, Velocity & Angular Momentum)
    const monolithGroup = new THREE.Group();
    monolithGroup.position.set(0, metrics.monolithBaseY, 0.6);
    monolithGroup.scale.setScalar(metrics.monolithScale);
    scene.add(monolithGroup);

    const metalMat = new THREE.MeshStandardMaterial({
      color: currentIsDark ? 0xe0dcd4 : 0x241e18,
      metalness: currentIsDark ? 0.9 : 0.78,
      roughness: currentIsDark ? 0.18 : 0.24,
      emissive: currentIsDark ? 0x1a150e : 0x000000,
      emissiveIntensity: 0.32,
      envMapIntensity: currentIsDark ? 1.05 : 0.65,
    });

    const hullDarkMat = new THREE.MeshStandardMaterial({
      color: currentIsDark ? 0x25221f : 0x3c352d,
      metalness: 0.72,
      roughness: 0.3,
      envMapIntensity: currentIsDark ? 0.9 : 0.65,
    });

    const trimGoldMat = new THREE.MeshStandardMaterial({
      color: currentIsDark ? 0xc5a46d : 0x8a6424,
      metalness: currentIsDark ? 0.94 : 0.85,
      roughness: currentIsDark ? 0.16 : 0.22,
      envMapIntensity: currentIsDark ? 1.1 : 0.8,
    });

    const fourShapePts: [number, number][] = [
      [0.35, -1.3],
      [0.85, -1.3],
      [0.85, -0.55],
      [1.2, -0.55],
      [1.2, -0.15],
      [0.85, -0.15],
      [0.85, 1.3],
      [0.3, 1.3],
      [-1.05, -0.15],
      [-1.05, -0.55],
      [0.35, -0.55],
    ];
    const fourHolePts: [number, number][] = [
      [0.35, -0.15],
      [-0.45, -0.15],
      [0.35, 0.72],
    ];
    const fourGeo = createExtrudedShape(fourShapePts, [fourHolePts], 0.48);
    fourGeo.center();

    const zeroGeo = new THREE.TorusGeometry(1.08, 0.24, 24, 64);
    const viewportGlassGeo = new THREE.CircleGeometry(0.95, 48);

    const digitLeft = new THREE.Mesh(fourGeo, metalMat);
    digitLeft.userData = {
      craftPos: new THREE.Vector3(-1.42, -0.06, 0.3),
      craftRot: new THREE.Euler(-Math.PI * 0.48, 0.08, 0.12),
      targetPos: new THREE.Vector3(-3.3, 0, 0),
      targetRot: new THREE.Euler(0, 0, 0),
      mass: 4.4,
      velocity: new THREE.Vector3(),
      angularVel: new THREE.Vector3(),
      phase: 0.0,
    } satisfies DigitUserData;

    const digitCenter = new THREE.Group();
    const viewportRing = new THREE.Mesh(zeroGeo, metalMat);
    viewportRing.scale.set(0.86, 1.18, 1);

    const viewportGlassMat = new THREE.MeshStandardMaterial({
      color: currentIsDark ? 0xb6c7ed : 0x4e5e80,
      metalness: 0.2,
      roughness: 0.06,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const viewportGlass = new THREE.Mesh(viewportGlassGeo, viewportGlassMat);
    viewportGlass.scale.set(0.86, 1.18, 1);
    digitCenter.add(viewportRing, viewportGlass);
    digitCenter.userData = {
      craftPos: new THREE.Vector3(0, 0.24, -0.12),
      craftRot: new THREE.Euler(-Math.PI * 0.45, 0, 0),
      targetPos: new THREE.Vector3(0, 0, 0.2),
      targetRot: new THREE.Euler(0, 0, 0),
      mass: 5.2,
      velocity: new THREE.Vector3(),
      angularVel: new THREE.Vector3(),
      phase: 2.1,
    } satisfies DigitUserData;

    const digitRight = new THREE.Mesh(fourGeo, metalMat);
    digitRight.userData = {
      craftPos: new THREE.Vector3(1.42, -0.06, 0.3),
      craftRot: new THREE.Euler(-Math.PI * 0.48, -0.08, -0.12),
      targetPos: new THREE.Vector3(3.3, 0, 0),
      targetRot: new THREE.Euler(0, 0, 0),
      mass: 4.4,
      velocity: new THREE.Vector3(),
      angularVel: new THREE.Vector3(),
      phase: 4.2,
    } satisfies DigitUserData;

    const digits: THREE.Object3D[] = [digitLeft, digitCenter, digitRight];
    digits.forEach((d) => {
      const ud = d.userData as DigitUserData;
      d.position.copy(ud.craftPos);
      d.rotation.copy(ud.craftRot);
      monolithGroup.add(d);
    });

    // 4. Precision Aerospace Hull Assembly with Individual Masses & Orbital Inertia
    const fragmentsGroup = new THREE.Group();
    fragmentsGroup.scale.setScalar(metrics.monolithScale);
    scene.add(fragmentsGroup);

    const glassMat = new THREE.MeshStandardMaterial({
      color: currentIsDark ? 0xd9e4f8 : 0x4e5e80,
      metalness: 0.25,
      roughness: 0.06,
      transparent: true,
      opacity: 0.48,
    });

    const thrusterGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffe4a8,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const thrusterCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const scatterParts: THREE.Mesh[] = [];

    function registerScatterPart(
      mesh: THREE.Mesh,
      craftPos: THREE.Vector3,
      craftRot: THREE.Euler,
      orbitTarget: THREE.Vector3,
      mass: number,
    ) {
      const scatterRot = new THREE.Euler(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
      );
      mesh.position.copy(craftPos);
      mesh.rotation.copy(craftRot);
      mesh.userData = {
        craftPos,
        craftRot,
        orbitTarget,
        scatterRot,
        mass,
        velocity: new THREE.Vector3(),
        angularVel: new THREE.Vector3(),
        orbitRadius: Math.hypot(orbitTarget.x, orbitTarget.z),
        orbitDirection: Math.random() > 0.5 ? 1 : -1,
        phase: Math.random() * Math.PI * 2,
      } satisfies ScatterPartUserData;
      fragmentsGroup.add(mesh);
      scatterParts.push(mesh);
    }

    function radialScatterPos(angle: number, radiusMin = 6.4, radiusMax = 13.5): THREE.Vector3 {
      const radius = radiusMin + Math.random() * (radiusMax - radiusMin);
      const y = (Math.random() - 0.5) * 7.8;
      const z = (Math.random() - 0.5) * 10 - 1.2;
      return new THREE.Vector3(Math.cos(angle) * radius, y, z);
    }

    // 4a. Heavy Sculpted Forward Prow (mass: 3.2)
    const prowProfile = [
      new THREE.Vector2(0.0, 1.55),
      new THREE.Vector2(0.14, 1.2),
      new THREE.Vector2(0.32, 0.55),
      new THREE.Vector2(0.46, -0.25),
      new THREE.Vector2(0.52, -1.0),
      new THREE.Vector2(0.0, -1.0),
    ];
    const prowGeo = new THREE.LatheGeometry(prowProfile, 24);
    prowGeo.scale(1.22, 1.0, 0.62);
    const prowMesh = new THREE.Mesh(prowGeo, metalMat);
    registerScatterPart(
      prowMesh,
      new THREE.Vector3(0, -0.02, -2.55),
      new THREE.Euler(-Math.PI / 2, 0, 0),
      radialScatterPos(0.4, 7.2, 11.8),
      3.2,
    );

    // 4b. Lightweight Canopy Fairing (mass: 0.7)
    const canopyGeo = new THREE.CapsuleGeometry(0.28, 0.95, 8, 16);
    const canopyMesh = new THREE.Mesh(canopyGeo, glassMat);
    canopyMesh.scale.set(1.05, 1.0, 0.55);
    registerScatterPart(
      canopyMesh,
      new THREE.Vector3(0, 0.24, -1.65),
      new THREE.Euler(Math.PI / 2 - 0.14, 0, 0),
      radialScatterPos(1.3, 6.8, 12.2),
      0.7,
    );

    // 4c. Heavy Central Fuselage Hull (mass: 4.0)
    const fuselageHullGeo = createExtrudedShape(
      [
        [-0.64, -0.22],
        [0.64, -0.22],
        [0.82, 0.04],
        [0.44, 0.24],
        [-0.44, 0.24],
        [-0.82, 0.04],
      ],
      null,
      3.15,
      0.04,
      0.04,
    );
    fuselageHullGeo.center();
    const fuselageMesh = new THREE.Mesh(fuselageHullGeo, hullDarkMat);
    registerScatterPart(
      fuselageMesh,
      new THREE.Vector3(0, -0.08, 0.18),
      new THREE.Euler(0, 0, 0),
      radialScatterPos(2.6, 7.4, 12.8),
      4.0,
    );

    // 4d. Dorsal Spine Ridge (mass: 1.8)
    const spineRidgeGeo = new THREE.BoxGeometry(0.28, 0.16, 2.75);
    const spineRidgeMesh = new THREE.Mesh(spineRidgeGeo, trimGoldMat);
    registerScatterPart(
      spineRidgeMesh,
      new THREE.Vector3(0, 0.18, 0.35),
      new THREE.Euler(0, 0, 0),
      radialScatterPos(3.5, 6.8, 12.0),
      1.8,
    );

    // 4e. Intake Cowlings (mass: 2.1)
    const intakeGeo = createExtrudedShape(
      [
        [-0.28, -0.18],
        [0.28, -0.18],
        [0.22, 0.18],
        [-0.22, 0.18],
      ],
      null,
      1.65,
      0.03,
      0.03,
    );
    intakeGeo.center();

    registerScatterPart(
      new THREE.Mesh(intakeGeo, metalMat),
      new THREE.Vector3(-0.92, -0.06, -0.2),
      new THREE.Euler(0, -0.08, 0),
      radialScatterPos(2.8, 6.5, 11.8),
      2.1,
    );
    registerScatterPart(
      new THREE.Mesh(intakeGeo, metalMat),
      new THREE.Vector3(0.92, -0.06, -0.2),
      new THREE.Euler(0, 0.08, 0),
      radialScatterPos(0.1, 6.5, 11.8),
      2.1,
    );

    // 4f. Swept Vertical Tail Stabilizers (mass: 1.2)
    const tailFinGeo = createExtrudedShape(
      [
        [0, 0],
        [1.15, 0],
        [1.45, 0.85],
        [0.82, 0.85],
      ],
      null,
      0.07,
      0.02,
      0.02,
    );
    tailFinGeo.center();

    registerScatterPart(
      new THREE.Mesh(tailFinGeo, trimGoldMat),
      new THREE.Vector3(-0.78, 0.38, 1.32),
      new THREE.Euler(0, Math.PI / 2, 0.28),
      radialScatterPos(2.2, 6.2, 12.5),
      1.2,
    );
    registerScatterPart(
      new THREE.Mesh(tailFinGeo, trimGoldMat),
      new THREE.Vector3(0.78, 0.38, 1.32),
      new THREE.Euler(0, Math.PI / 2, -0.28),
      radialScatterPos(5.4, 6.2, 12.5),
      1.2,
    );

    // 4g. Heavy Engine Nacelles & Rocket Nozzles (mass: 2.8 & 1.6)
    const nacelleGeo = new THREE.CylinderGeometry(0.26, 0.32, 1.85, 20);
    const nozzleProfile = [
      new THREE.Vector2(0.24, 0.3),
      new THREE.Vector2(0.18, 0.12),
      new THREE.Vector2(0.28, -0.28),
      new THREE.Vector2(0.23, -0.28),
      new THREE.Vector2(0.14, 0.12),
    ];
    const nozzleGeo = new THREE.LatheGeometry(nozzleProfile, 20);

    registerScatterPart(
      new THREE.Mesh(nacelleGeo, hullDarkMat),
      new THREE.Vector3(-0.66, -0.08, 1.32),
      new THREE.Euler(Math.PI / 2, 0, 0),
      radialScatterPos(3.1, 6.8, 12.5),
      2.8,
    );
    registerScatterPart(
      new THREE.Mesh(nacelleGeo, hullDarkMat),
      new THREE.Vector3(0.66, -0.08, 1.32),
      new THREE.Euler(Math.PI / 2, 0, 0),
      radialScatterPos(5.9, 6.8, 12.5),
      2.8,
    );

    registerScatterPart(
      new THREE.Mesh(nozzleGeo, trimGoldMat),
      new THREE.Vector3(-0.66, -0.08, 2.32),
      new THREE.Euler(Math.PI / 2, 0, 0),
      radialScatterPos(3.9, 6.5, 13.0),
      1.6,
    );
    registerScatterPart(
      new THREE.Mesh(nozzleGeo, trimGoldMat),
      new THREE.Vector3(0.66, -0.08, 2.32),
      new THREE.Euler(Math.PI / 2, 0, 0),
      radialScatterPos(5.1, 6.5, 13.0),
      1.6,
    );

    // 4h. Wingtip Winglets & Hull Armor Plates (varying masses 0.45 - 1.4)
    const wingletGeo = new THREE.BoxGeometry(0.1, 0.45, 0.95);
    registerScatterPart(
      new THREE.Mesh(wingletGeo, trimGoldMat),
      new THREE.Vector3(-2.55, 0.1, 0.65),
      new THREE.Euler(-0.18, 0.12, 0.35),
      radialScatterPos(3.3, 6.2, 13.5),
      0.9,
    );
    registerScatterPart(
      new THREE.Mesh(wingletGeo, trimGoldMat),
      new THREE.Vector3(2.55, 0.1, 0.65),
      new THREE.Euler(-0.18, -0.12, -0.35),
      radialScatterPos(0.3, 6.2, 13.5),
      0.9,
    );

    const armorPlateGeo = new THREE.BoxGeometry(0.76, 0.08, 1.05);
    const shardGeo = new THREE.OctahedronGeometry(0.28, 0);
    const plateCount = 14;
    for (let i = 0; i < plateCount; i++) {
      const isShard = i % 3 === 0;
      const mesh = new THREE.Mesh(
        isShard ? shardGeo : armorPlateGeo,
        isShard ? glassMat : i % 2 === 0 ? metalMat : hullDarkMat,
      );
      const side = i % 2 === 0 ? -1 : 1;
      const tier = Math.floor(i / 2);
      const cPos = new THREE.Vector3(
        side * (0.55 + (tier % 3) * 0.38),
        i % 3 === 0 ? 0.18 : -0.18,
        -0.9 + (tier % 4) * 0.65,
      );
      const cRot = new THREE.Euler(0.04, side * 0.14, side * 0.06);
      const sc = isShard ? 0.75 + Math.random() * 0.45 : 0.72 + (i % 3) * 0.12;
      mesh.scale.set(sc, sc, sc);
      mesh.visible = currentIntensity !== 'low' || i < 8;
      registerScatterPart(
        mesh,
        cPos,
        cRot,
        radialScatterPos((i / plateCount) * Math.PI * 2 + 0.3, 6.0, 14.2),
        isShard ? 0.45 + Math.random() * 0.25 : 1.05 + (i % 3) * 0.25,
      );
    }

    // 4i. Dual-Layer Ion Thruster Plasma Plumes
    const outerPlumeGeo = new THREE.ConeGeometry(0.24, 1.9, 16);
    const innerPlumeGeo = new THREE.ConeGeometry(0.11, 1.25, 12);

    const leftPlumeOuter = new THREE.Mesh(outerPlumeGeo, thrusterGlowMat);
    leftPlumeOuter.position.set(-0.66, -0.08, 3.28);
    leftPlumeOuter.rotation.set(Math.PI / 2, 0, 0);
    const leftPlumeInner = new THREE.Mesh(innerPlumeGeo, thrusterCoreMat);
    leftPlumeInner.position.set(-0.66, -0.08, 2.95);
    leftPlumeInner.rotation.set(Math.PI / 2, 0, 0);

    const rightPlumeOuter = new THREE.Mesh(outerPlumeGeo, thrusterGlowMat);
    rightPlumeOuter.position.set(0.66, -0.08, 3.28);
    rightPlumeOuter.rotation.set(Math.PI / 2, 0, 0);
    const rightPlumeInner = new THREE.Mesh(innerPlumeGeo, thrusterCoreMat);
    rightPlumeInner.position.set(0.66, -0.08, 2.95);
    rightPlumeInner.rotation.set(Math.PI / 2, 0, 0);

    const thrusterGroup = new THREE.Group();
    thrusterGroup.scale.setScalar(metrics.monolithScale);
    thrusterGroup.add(leftPlumeOuter, leftPlumeInner, rightPlumeOuter, rightPlumeInner);
    scene.add(thrusterGroup);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Choreography & Real-Time Physics State
    let introStart = performance.now();
    let lastFrameTime = introStart;
    const introDuration = 6800;
    let introDone = Boolean(
      initialPropsRef.current.skipIntroInitial || initialPropsRef.current.prefersReducedMotion,
    );
    let blastTriggered = introDone;
    let mouseX = 0;
    let mouseY = 0;
    let targetMouseX = 0;
    let targetMouseY = 0;
    let pointerVelX = 0;
    let pointerVelY = 0;
    let portalBoost = 0;
    let warping = false;
    let disposed = false;
    let frameId = 0;

    // Group-level inertial velocity for monolith gravity sway
    const monolithVel = new THREE.Vector3();
    const monolithRotVel = new THREE.Vector3();

    const craftFlightStart = new THREE.Vector3(0, 0.45, 7.6);
    const craftFlightImpact = new THREE.Vector3(0, 1.35, -2.2);

    function triggerBlastPhysics() {
      blastTriggered = true;

      // Impart real explosive radial impulse & angular momentum scaled inversely by each object's mass
      digits.forEach((d, idx) => {
        const ud = d.userData as DigitUserData;
        const dirX = idx === 0 ? -1 : idx === 2 ? 1 : 0;
        // Heavy digits get a strong outward surge + upward buoyancy + angular kick before spring-gravity catches them
        ud.velocity.set(
          (dirX * 14.5 + (Math.random() - 0.5) * 2.0) / ud.mass,
          (4.5 + (idx === 1 ? 2.8 : -1.2)) / ud.mass,
          (4.2 - idx * 0.5) / ud.mass,
        );
        ud.angularVel.set(
          (2.8 + Math.random() * 1.6) / ud.mass,
          (dirX * 3.6 + (Math.random() - 0.5) * 1.4) / ud.mass,
          (-dirX * 2.4) / ud.mass,
        );
      });

      scatterParts.forEach((m) => {
        const ud = m.userData as ScatterPartUserData;
        // Eject radially along vector from craft center toward orbit target, inversely proportional to mass
        _diffVec.subVectors(ud.orbitTarget, ud.craftPos).normalize();
        const blastEnergy = 26.0 + Math.random() * 10.0;
        const speed = blastEnergy / Math.sqrt(ud.mass);
        ud.velocity.copy(_diffVec).multiplyScalar(speed);
        ud.velocity.y += (Math.random() - 0.35) * (4.5 / ud.mass);

        // Heavy parts tumble slowly; lighter shards spin briskly
        const spinScale = 3.2 / ud.mass;
        ud.angularVel.set(
          (Math.random() - 0.5) * spinScale,
          (Math.random() - 0.5) * spinScale,
          (Math.random() - 0.5) * spinScale,
        );
      });

      // Recoil kick on the camera & monolith assembly
      camVel.set(0, 1.4, 3.2);
    }

    function applyGravitationalPulse(worldPoint: THREE.Vector3, strength = 1.0) {
      // Nudge nearby debris and rock the heavy 404 monolith with real mass-scaled impulse
      digits.forEach((d) => {
        const ud = d.userData as DigitUserData;
        d.getWorldPosition(_originVec);
        _diffVec.subVectors(_originVec, worldPoint);
        const dist = Math.max(_diffVec.length(), 1.4);
        _diffVec.normalize();
        const impulse = (14.0 * strength) / (ud.mass * (0.6 + dist * 0.25));
        ud.velocity.addScaledVector(_diffVec, impulse);
        ud.angularVel.x += (Math.random() - 0.5) * (1.8 / ud.mass) * strength;
        ud.angularVel.y += _diffVec.x * (2.2 / ud.mass) * strength;
      });

      scatterParts.forEach((m) => {
        if (!m.visible) return;
        const ud = m.userData as ScatterPartUserData;
        _diffVec.subVectors(m.position, worldPoint);
        const dist = Math.max(_diffVec.length(), 1.2);
        if (dist > 14) return;
        _diffVec.normalize();
        const impulse = (18.0 * strength) / (ud.mass * (0.5 + dist * 0.2));
        ud.velocity.addScaledVector(_diffVec, impulse);
        ud.angularVel.x += (Math.random() - 0.5) * (2.5 / ud.mass);
        ud.angularVel.y += (Math.random() - 0.5) * (2.5 / ud.mass);
      });

      monolithRotVel.x += (Math.random() - 0.5) * 0.28 * strength;
      monolithRotVel.y += (Math.random() - 0.5) * 0.36 * strength;
    }

    function setFinalState() {
      introDone = true;
      blastTriggered = true;
      warping = false;
      metrics = getResponsiveMetrics();
      if (blastOverlayRef.current) {
        blastOverlayRef.current.style.opacity = '0';
      }
      thrusterGroup.visible = false;
      camera.fov = 50;
      camera.updateProjectionMatrix();
      camera.position.set(0, 0.2, metrics.cameraFinalZ);
      camVel.set(0, 0, 0);
      camLookAt.set(0, 0.5, -2);
      camLookVel.set(0, 0, 0);
      monolithGroup.position.set(0, metrics.monolithBaseY, 0.6);
      monolithGroup.rotation.set(0, 0, 0);
      monolithGroup.scale.setScalar(metrics.monolithScale);
      monolithVel.set(0, 0, 0);
      monolithRotVel.set(0, 0, 0);
      fragmentsGroup.position.set(0, 0, 0);
      fragmentsGroup.rotation.set(0, 0, 0);
      fragmentsGroup.scale.setScalar(metrics.monolithScale);
      viewportGlassMat.opacity = 0.08;

      digits.forEach((d) => {
        const ud = d.userData as DigitUserData;
        d.position.copy(ud.targetPos);
        d.rotation.copy(ud.targetRot);
        ud.velocity.set(0, 0, 0);
        ud.angularVel.set(0, 0, 0);
      });
      scatterParts.forEach((m) => {
        const ud = m.userData as ScatterPartUserData;
        m.position.copy(ud.orbitTarget);
        m.rotation.copy(ud.scatterRot);
        ud.velocity.set(0, 0, 0);
        ud.angularVel.set(
          (Math.random() - 0.5) * (0.28 / ud.mass),
          (Math.random() - 0.5) * (0.28 / ud.mass),
          (Math.random() - 0.5) * (0.18 / ud.mass),
        );
      });
      callbacksRef.current.onIntroComplete();
    }

    if (introDone) {
      setFinalState();
    } else {
      monolithGroup.position.copy(craftFlightStart);
      fragmentsGroup.position.copy(craftFlightStart);
      thrusterGroup.position.copy(craftFlightStart);
    }

    const updatePointer = (clientX: number, clientY: number) => {
      const nextX = (clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      const nextY = (clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
      pointerVelX = THREE.MathUtils.clamp(nextX - targetMouseX, -0.35, 0.35);
      pointerVelY = THREE.MathUtils.clamp(nextY - targetMouseY, -0.35, 0.35);
      targetMouseX = nextX;
      targetMouseY = nextY;
    };

    const handlePointerMove = (e: PointerEvent) => {
      updatePointer(e.clientX, e.clientY);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        updatePointer(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    const handleStagePointerDown = (e: PointerEvent) => {
      if (!introDone || warping) return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl && targetEl.closest('a, button, aside, header, footer')) return;
      _ndcPointer.set(
        (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1,
        -(e.clientY / Math.max(window.innerHeight, 1)) * 2 + 1,
      );
      _raycaster.setFromCamera(_ndcPointer, camera);
      // Project click onto the monolith plane (z ≈ 0.6)
      const distToPlane = (0.6 - _raycaster.ray.origin.z) / (_raycaster.ray.direction.z || -1);
      _impulseOrigin.copy(_raycaster.ray.origin).addScaledVector(_raycaster.ray.direction, Math.max(distToPlane, 4));
      applyGravitationalPulse(_impulseOrigin, 1.15);
    };

    const handleResize = () => {
      metrics = getResponsiveMetrics();
      camera.aspect = metrics.aspect;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(window.innerWidth, window.innerHeight);

      monolithGroup.scale.setScalar(metrics.monolithScale);
      fragmentsGroup.scale.setScalar(metrics.monolithScale);
      thrusterGroup.scale.setScalar(metrics.monolithScale);
      galaxyGroup.scale.setScalar(metrics.galaxyScale);
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    };

    const handleContextRestored = () => {
      lastFrameTime = performance.now();
      scheduleNextFrame();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handleStagePointerDown, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('resize', handleResize);
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function scheduleNextFrame() {
      if (disposed) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    function stepPhysics(dt: number, tSec: number, gravityBoost: number) {
      // 1. Heavy 4-0-4 Monolith Digits: Spring-Gravity Anchor + Inertial Momentum + Damping
      // High mass (4.4 - 5.2) creates noticeable overshoot, deliberate acceleration, and weighted settling
      const anchorK = 16.5;
      const anchorDamp = 4.6;
      const rotK = 15.0;
      const rotDamp = 4.4;

      digits.forEach((d) => {
        const ud = d.userData as DigitUserData;

        // Subtle low-gravity orbital float around anchor (heavier center 0 sways slightly less)
        const gravBreathY = Math.sin(tSec * 0.72 + ud.phase) * (0.16 / Math.sqrt(ud.mass)) * driftMultiplier;
        const gravBreathZ = Math.cos(tSec * 0.55 + ud.phase) * (0.08 / Math.sqrt(ud.mass)) * driftMultiplier;

        // F = -k * (x - target) - c * v
        const targetX = ud.targetPos.x + mouseX * 0.04;
        const targetY = ud.targetPos.y + gravBreathY;
        const targetZ = ud.targetPos.z + gravBreathZ;

        _forceVec.set(
          (targetX - d.position.x) * anchorK - ud.velocity.x * anchorDamp,
          (targetY - d.position.y) * anchorK - ud.velocity.y * anchorDamp,
          (targetZ - d.position.z) * anchorK - ud.velocity.z * anchorDamp,
        );

        // a = F / m (scaled so heavy objects respond with real inertia)
        const invMass = 1.0 / (ud.mass * 0.35);
        ud.velocity.addScaledVector(_forceVec, invMass * dt);
        d.position.addScaledVector(ud.velocity, dt);

        // Rotational spring-damper toward upright 404 orientation + cursor inertial tilt
        const desiredRotX = ud.targetRot.x - mouseY * 0.06;
        const desiredRotY = ud.targetRot.y + mouseX * 0.11;
        const desiredRotZ = ud.targetRot.z - pointerVelX * 0.25;

        const rxErr = desiredRotX - d.rotation.x;
        const ryErr = desiredRotY - d.rotation.y;
        const rzErr = desiredRotZ - d.rotation.z;

        ud.angularVel.x += (rxErr * rotK - ud.angularVel.x * rotDamp) * invMass * dt;
        ud.angularVel.y += (ryErr * rotK - ud.angularVel.y * rotDamp) * invMass * dt;
        ud.angularVel.z += (rzErr * rotK - ud.angularVel.z * rotDamp) * invMass * dt;

        d.rotation.x += ud.angularVel.x * dt;
        d.rotation.y += ud.angularVel.y * dt;
        d.rotation.z += ud.angularVel.z * dt;
      });

      // 2. Wreckage & Hull Debris: Central Gravity Well + Tangential Orbital Momentum + Inertial Drag
      const centralGravity = (1.6 + gravityBoost * 2.8) * driftMultiplier;
      const radialSpring = 1.15;
      const linearDrag = 1.35;
      const angularDrag = 0.22;

      scatterParts.forEach((m) => {
        if (!m.visible) return;
        const ud = m.userData as ScatterPartUserData;

        // Pull gently toward central gravity well (0, 0.8, -1.0) while maintaining orbital radius
        _diffVec.set(0, 0.8, -1.0).sub(m.position);
        const dist = Math.max(_diffVec.length(), 1.5);
        _diffVec.normalize();

        // Gravity attraction toward galactic center + restoring force toward orbital shell
        const shellOffset = dist - ud.orbitRadius;
        _forceVec.copy(_diffVec).multiplyScalar(centralGravity / (dist * 0.35) + shellOffset * radialSpring);

        // Tangential orbital current around Y axis so debris circles majestically in zero-G
        _tangentVec.set(-m.position.z, 0, m.position.x).normalize();
        const orbitalDrive = (0.65 + gravityBoost * 1.1) * ud.orbitDirection * driftMultiplier;
        _forceVec.addScaledVector(_tangentVec, orbitalDrive);

        // Vertical micro-gravity restoring drift
        _forceVec.y += (ud.orbitTarget.y + Math.sin(tSec * 0.45 + ud.phase) * 0.4 - m.position.y) * 0.85;

        // Pointer wake repulsion / gravitational drag when cursor sweeps fast
        _forceVec.x += pointerVelX * (2.2 / ud.mass);
        _forceVec.y -= pointerVelY * (2.2 / ud.mass);

        // Damping & Euler integration scaled by 1 / mass
        _forceVec.addScaledVector(ud.velocity, -linearDrag);
        ud.velocity.addScaledVector(_forceVec, (dt / Math.max(ud.mass, 0.4)) * 1.8);
        m.position.addScaledVector(ud.velocity, dt);

        // Angular momentum decays gradually to a slow, weighty zero-gravity tumble
        const dampFactor = Math.exp(-angularDrag * dt);
        ud.angularVel.multiplyScalar(dampFactor);
        // Maintain subtle minimum orbital spin inversely proportional to mass
        const minSpin = (0.06 / ud.mass) * driftMultiplier;
        if (ud.angularVel.length() < minSpin) {
          ud.angularVel.normalize().multiplyScalar(minSpin);
        }

        m.rotation.x += ud.angularVel.x * dt;
        m.rotation.y += ud.angularVel.y * dt;
        m.rotation.z += ud.angularVel.z * dt;
      });
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(Math.max((now - lastFrameTime) * 0.001, 0.001), 0.05);
      lastFrameTime = now;

      const elapsed = now - introStart;
      const tSec = now * 0.001;

      mouseX += (targetMouseX - mouseX) * Math.min(dt * 4.5, 1);
      mouseY += (targetMouseY - mouseY) * Math.min(dt * 4.5, 1);
      pointerVelX *= Math.exp(-8 * dt);
      pointerVelY *= Math.exp(-8 * dt);

      if (!introDone) {
        const p = Math.min(elapsed / introDuration, 1);

        if (p < 0.44) {
          // Phase 1: Heavy spacecraft accelerating with thrust momentum toward the Milky Way core
          const flight = easeInQuad(p / 0.44);
          const bankZ = Math.sin(flight * Math.PI) * 0.09 - mouseX * 0.16;
          const pitchX = 0.05 - mouseY * 0.08;

          monolithGroup.position.lerpVectors(craftFlightStart, craftFlightImpact, flight);
          // Subtle engine thrust vibration proportional to acceleration
          const engineRumble = Math.sin(tSec * 42) * 0.012 * (0.3 + flight);
          monolithGroup.position.y += engineRumble;
          monolithGroup.rotation.set(pitchX, mouseX * 0.06, bankZ);

          fragmentsGroup.position.copy(monolithGroup.position);
          fragmentsGroup.rotation.copy(monolithGroup.rotation);

          thrusterGroup.visible = true;
          thrusterGroup.position.copy(monolithGroup.position);
          thrusterGroup.rotation.copy(monolithGroup.rotation);
          const pulse = 0.88 + Math.sin(tSec * 32) * 0.18 + flight * 0.28;
          leftPlumeOuter.scale.set(1, pulse, 1);
          rightPlumeOuter.scale.set(1, pulse, 1);
          leftPlumeInner.scale.set(1, pulse * 1.06, 1);
          rightPlumeInner.scale.set(1, pulse * 1.06, 1);
          thrusterGlowMat.opacity = 0.78 + flight * 0.22;
          thrusterCoreMat.opacity = 0.94;

          camera.position.set(
            mouseX * 0.7,
            2.15 - flight * 0.95,
            15.8 - flight * 4.6,
          );
          camera.lookAt(
            monolithGroup.position.x * 0.4,
            monolithGroup.position.y + 0.3,
            monolithGroup.position.z - 8,
          );

          galaxyCoreLight.intensity = 3.8 + flight * 5.2;
          if (blastOverlayRef.current) blastOverlayRef.current.style.opacity = '0';
        } else {
          // Phase 2 & 3: Impact Blast -> Real Velocity & Momentum Scatter -> Heavy Gravitational Settling into 404
          if (!blastTriggered) {
            triggerBlastPhysics();
          }

          const blastPhase = (p - 0.44) / 0.56;
          let flashOpacity = 0;
          if (blastPhase < 0.12) {
            flashOpacity = blastPhase / 0.12;
          } else {
            flashOpacity = Math.pow(1 - Math.min((blastPhase - 0.12) / 0.72, 1), 1.8);
          }
          if (blastOverlayRef.current) {
            blastOverlayRef.current.style.opacity = flashOpacity.toFixed(3);
          }

          thrusterGroup.visible = blastPhase < 0.1;
          thrusterGlowMat.opacity = Math.max(0, 1 - blastPhase / 0.1);
          thrusterCoreMat.opacity = Math.max(0, 1 - blastPhase / 0.1);

          // Smoothly bring container anchors to final scene origin while individual pieces carry blast momentum
          const settleT = 1 - Math.exp(-3.4 * dt);
          monolithGroup.position.x = THREE.MathUtils.lerp(monolithGroup.position.x, 0, settleT);
          monolithGroup.position.y = THREE.MathUtils.lerp(monolithGroup.position.y, metrics.monolithBaseY, settleT);
          monolithGroup.position.z = THREE.MathUtils.lerp(monolithGroup.position.z, 0.6, settleT);
          monolithGroup.rotation.x = THREE.MathUtils.lerp(monolithGroup.rotation.x, 0, settleT);
          monolithGroup.rotation.y = THREE.MathUtils.lerp(monolithGroup.rotation.y, 0, settleT);
          monolithGroup.rotation.z = THREE.MathUtils.lerp(monolithGroup.rotation.z, 0, settleT);

          fragmentsGroup.position.lerp(_originVec.set(0, 0, 0), settleT);
          fragmentsGroup.rotation.x = THREE.MathUtils.lerp(fragmentsGroup.rotation.x, 0, settleT);
          fragmentsGroup.rotation.y = THREE.MathUtils.lerp(fragmentsGroup.rotation.y, 0, settleT);
          fragmentsGroup.rotation.z = THREE.MathUtils.lerp(fragmentsGroup.rotation.z, 0, settleT);

          stepPhysics(dt, tSec, 0.4);

          // Inertial camera recoil & damping
          const targetCamX = mouseX * 0.85;
          const targetCamY = 0.25;
          const targetCamZ = metrics.cameraFinalZ;
          camVel.x += ((targetCamX - camera.position.x) * 8.0 - camVel.x * 4.5) * dt;
          camVel.y += ((targetCamY - camera.position.y) * 8.0 - camVel.y * 4.5) * dt;
          camVel.z += ((targetCamZ - camera.position.z) * 8.0 - camVel.z * 4.5) * dt;
          camera.position.addScaledVector(camVel, dt);
          camera.lookAt(0, 0.5, -2);

          galaxyCoreLight.intensity = 13 * Math.exp(-3.2 * blastPhase) + 4.0;
          viewportGlassMat.opacity = Math.max(0.08, viewportGlassMat.opacity - dt * 0.25);
        }

        if (p >= 1) {
          introDone = true;
          thrusterGroup.visible = false;
          if (blastOverlayRef.current) blastOverlayRef.current.style.opacity = '0';
          callbacksRef.current.onIntroComplete();
        }
      } else if (!warping) {
        // Spring-damped camera gimbal for weighted perspective shift
        const camSpring = 9.5;
        const camDamp = 5.2;
        const targetCamX = mouseX * 1.25;
        const targetCamY = 0.2 - mouseY * 0.7;
        const targetCamZ = metrics.cameraFinalZ;

        camVel.x += ((targetCamX - camera.position.x) * camSpring - camVel.x * camDamp) * dt;
        camVel.y += ((targetCamY - camera.position.y) * camSpring - camVel.y * camDamp) * dt;
        camVel.z += ((targetCamZ - camera.position.z) * camSpring - camVel.z * camDamp) * dt;
        camera.position.addScaledVector(camVel, dt);

        // Weighted look-at lag
        const lookX = mouseX * 0.18;
        const lookY = 0.5 - mouseY * 0.1;
        camLookVel.x += ((lookX - camLookAt.x) * 10 - camLookVel.x * 5.5) * dt;
        camLookVel.y += ((lookY - camLookAt.y) * 10 - camLookVel.y * 5.5) * dt;
        camLookAt.addScaledVector(camLookVel, dt);
        camera.lookAt(camLookAt);

        // Weighted monolith assembly spring-damper response
        monolithGroup.position.y = THREE.MathUtils.lerp(
          monolithGroup.position.y,
          metrics.monolithBaseY,
          1 - Math.exp(-4 * dt),
        );
        monolithRotVel.x += (-monolithGroup.rotation.x * 12 - monolithRotVel.x * 4.5) * dt;
        monolithRotVel.y += (-monolithGroup.rotation.y * 12 - monolithRotVel.y * 4.5) * dt;
        monolithGroup.rotation.x += monolithRotVel.x * dt;
        monolithGroup.rotation.y += monolithRotVel.y * dt;

        stepPhysics(dt, tSec, portalBoost);

        galaxyCoreLight.intensity = 4.0 + Math.sin(tSec * 1.6) * 0.35 + portalBoost * 2.5;
      } else {
        camera.position.z -= 28 * dt;
        camera.fov = Math.min(camera.fov + 54 * dt, 95);
        camera.updateProjectionMatrix();
        camera.lookAt(0, 0.5, -2);
      }

      milkyWayDust.rotation.y = tSec * galaxyRotSpeed;
      galaxyBackdropMesh.rotation.z = -0.05 + Math.sin(tSec * 0.04) * 0.012;
      galaxyGroup.position.x = mouseX * 0.7;
      galaxyGroup.position.y = 2.1 - mouseY * 0.4;
      starField.rotation.y = tSec * 0.008 + mouseX * 0.02;

      renderer.render(scene, camera);
      scheduleNextFrame();
    }

    frameId = requestAnimationFrame(tick);

    const sceneAPI: DimensionSceneAPI = {
      setTheme(dark: boolean) {
        currentIsDark = dark;
        const bg = dark ? darkBg : lightBg;
        scene.background = bg.clone();
        if (scene.fog) scene.fog.color.copy(bg);

        hemiLight.groundColor.setHex(dark ? 0x16130f : 0xc8baa6);
        hemiLight.intensity = dark ? 0.95 : 0.78;

        metalMat.color.setHex(dark ? 0xe0dcd4 : 0x241e18);
        metalMat.metalness = dark ? 0.9 : 0.78;
        metalMat.roughness = dark ? 0.18 : 0.24;
        metalMat.emissive.setHex(dark ? 0x1a150e : 0x000000);
        metalMat.envMapIntensity = dark ? 1.05 : 0.65;

        hullDarkMat.color.setHex(dark ? 0x25221f : 0x3c352d);
        hullDarkMat.envMapIntensity = dark ? 0.9 : 0.65;

        trimGoldMat.color.setHex(dark ? 0xc5a46d : 0x8a6424);
        trimGoldMat.metalness = dark ? 0.94 : 0.85;
        trimGoldMat.roughness = dark ? 0.16 : 0.22;
        trimGoldMat.envMapIntensity = dark ? 1.1 : 0.8;

        glassMat.color.setHex(dark ? 0xd9e4f8 : 0x4e5e80);
        viewportGlassMat.color.setHex(dark ? 0xb6c7ed : 0x4e5e80);

        const starColorAttr = starGeo.getAttribute('color') as THREE.BufferAttribute;
        starColorAttr.set(dark ? starColDark : starColLight);
        starColorAttr.needsUpdate = true;
        starMat.opacity = dark ? 0.9 : 0.58;

        galMat.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
        galMat.opacity = dark ? 0.52 : 0.36;
        galMat.needsUpdate = true;

        galaxyBackdropMat.uniforms.uIsDark.value = dark ? 1.0 : 0.0;
      },
      skipIntro: setFinalState,
      replayIntro() {
        callbacksRef.current.onIntroStart();
        warping = false;
        blastTriggered = false;
        metrics = getResponsiveMetrics();
        introStart = performance.now();
        lastFrameTime = introStart;
        introDone = false;
        camera.position.set(0, 2.0, 15.8);
        camera.fov = 50;
        camera.updateProjectionMatrix();
        camVel.set(0, 0, 0);
        camLookAt.set(0, 0.5, -2);
        camLookVel.set(0, 0, 0);
        viewportGlassMat.opacity = 0.36;
        thrusterGroup.visible = true;
        if (blastOverlayRef.current) blastOverlayRef.current.style.opacity = '0';

        monolithGroup.position.copy(craftFlightStart);
        monolithGroup.rotation.set(0, 0, 0);
        monolithGroup.scale.setScalar(metrics.monolithScale);
        monolithVel.set(0, 0, 0);
        monolithRotVel.set(0, 0, 0);

        fragmentsGroup.position.copy(craftFlightStart);
        fragmentsGroup.rotation.set(0, 0, 0);
        fragmentsGroup.scale.setScalar(metrics.monolithScale);

        digits.forEach((d) => {
          const ud = d.userData as DigitUserData;
          d.position.copy(ud.craftPos);
          d.rotation.copy(ud.craftRot);
          ud.velocity.set(0, 0, 0);
          ud.angularVel.set(0, 0, 0);
        });
        scatterParts.forEach((m) => {
          const ud = m.userData as ScatterPartUserData;
          m.position.copy(ud.craftPos);
          m.rotation.copy(ud.craftRot);
          ud.velocity.set(0, 0, 0);
          ud.angularVel.set(0, 0, 0);
        });
      },
      setPortalBoost(val: number) {
        portalBoost = val;
      },
      triggerWarp() {
        warping = true;
      },
      resetWarp() {
        warping = false;
        metrics = getResponsiveMetrics();
        camera.position.set(0, 0.2, metrics.cameraFinalZ);
        camera.fov = 50;
        camera.updateProjectionMatrix();
        camVel.set(0, 0, 0);
      },
      applySector(sector: DimensionSector) {
        galaxyRotSpeed = sector.rotationSpeed;
        galaxyCoreLight.color.setHex(sector.coreColorHex);
        icyRimLight.color.setHex(sector.rimLightHex);

        _tempColor.setHex(0xffffff).lerp(_coreColor.setHex(sector.armPrimaryHex), 0.24);
        galaxyBackdropMat.uniforms.uTint.value.copy(_tempColor);
        galaxyBackdropMat.uniforms.uLightCore.value.setHex(sector.armPrimaryHex);
        galaxyBackdropMat.uniforms.uLightArm.value.setHex(sector.armSecondaryHex);

        _coreColor.setHex(sector.coreColorHex);
        _armGoldColor.setHex(sector.armPrimaryHex);
        _armBlueColor.setHex(sector.armSecondaryHex);

        const colAttr = galGeo.getAttribute('color') as THREE.BufferAttribute;
        for (let i = 0; i < maxGalCount; i++) {
          const r = galRadii[i];
          _tempColor.copy(_coreColor);
          _tempColor.lerp(r < 7.5 ? _armGoldColor : _armBlueColor, Math.min((r - 1.6) / 10, 1));
          colAttr.setXYZ(i, _tempColor.r, _tempColor.g, _tempColor.b);
        }
        colAttr.needsUpdate = true;

        // Switching cosmic sector creates a subtle gravitational ripple across floating objects
        applyGravitationalPulse(_originVec.set(0, 1.2, 0), 0.75);
      },
      setAnimationIntensity(intensity: AnimationIntensity) {
        currentIntensity = intensity;
        driftMultiplier = intensity === 'high' ? 1.0 : intensity === 'medium' ? 0.6 : 0.25;
        starGeo.setDrawRange(0, intensity === 'low' ? 900 : intensity === 'medium' ? 1600 : maxStarCount);
        galGeo.setDrawRange(0, intensity === 'low' ? 500 : intensity === 'medium' ? 950 : maxGalCount);
        scatterParts.forEach((m, idx) => {
          m.visible = intensity === 'high' ? true : intensity === 'medium' ? idx < 20 : idx < 12;
        });
      },
    };

    callbacksRef.current.onSceneReady(sceneAPI);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handleStagePointerDown);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);

      starGeo.dispose();
      starMat.dispose();
      galGeo.dispose();
      galMat.dispose();
      galaxyBackdropGeo.dispose();
      galaxyBackdropMat.dispose();
      milkyWayPhotoTex.dispose();
      fourGeo.dispose();
      zeroGeo.dispose();
      viewportGlassGeo.dispose();
      metalMat.dispose();
      viewportGlassMat.dispose();
      prowGeo.dispose();
      canopyGeo.dispose();
      fuselageHullGeo.dispose();
      spineRidgeGeo.dispose();
      intakeGeo.dispose();
      tailFinGeo.dispose();
      nacelleGeo.dispose();
      nozzleGeo.dispose();
      wingletGeo.dispose();
      armorPlateGeo.dispose();
      shardGeo.dispose();
      outerPlumeGeo.dispose();
      innerPlumeGeo.dispose();
      glassMat.dispose();
      hullDarkMat.dispose();
      trimGoldMat.dispose();
      thrusterGlowMat.dispose();
      thrusterCoreMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      callbacksRef.current.onSceneReady(null);
    };
  }, [blastOverlayRef]);

  return (
    <div id="dimension-stage" className="fixed inset-0 z-0" aria-hidden="true">
      <canvas ref={canvasRef} id="dimension-canvas" className="w-full h-full block" />
      {webglUnavailable && (
        <div id="webgl-fallback" className="absolute inset-0 flex items-center justify-center">
          <div className="w-64 h-64 sm:w-80 sm:h-80 rounded-full border border-champagne-gold/30 flex items-center justify-center">
            <span className="font-display text-display-lg text-light-primary dark:text-dark-primary">
              404
            </span>
          </div>
        </div>
      )}
      <div className="cinema-vignette absolute inset-0 pointer-events-none" />
    </div>
  );
}
