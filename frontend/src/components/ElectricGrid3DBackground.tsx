import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Pre-allocated module-scope math objects (Zero GC in animation loop)
const _ndcMouse = new THREE.Vector2(0, 0);
const _targetWorld = new THREE.Vector3(0, 0.5, 0);
const _currentCursorWorld = new THREE.Vector3(0, 0.5, 0);
const _planeNormal = new THREE.Vector3(0, 1, 0);
const _intersectPlane = new THREE.Plane(_planeNormal, 1.2); // Flat ground plane at y = -1.2
const _raycaster = new THREE.Raycaster();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

const GROUND_Y = -1.2;

interface ElectricGrid3DBackgroundProps {
  /** Multiplier for electrical packet velocity & smart-meter surge intensity (0.5 - 2.5) */
  loadIntensity?: number;
  /** Whether electric cursor lightning arcs are active */
  cursorArcsEnabled?: boolean;
  /** Camera preset angle */
  cameraView?: 'horizon' | 'aerial' | 'substation';
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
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

function createProceduralGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#F7F5FE';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural distribution sub-grid
  ctx.strokeStyle = 'rgba(139, 92, 246, 0.10)';
  ctx.lineWidth = 1;
  const step = 64;
  for (let i = 0; i <= 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Primary Feeder Boundary Lines
  ctx.strokeStyle = 'rgba(94, 42, 229, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, 512, 512);

  // Corner Voltage Node Crosshairs
  ctx.fillStyle = 'rgba(94, 42, 229, 0.35)';
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.arc(512, 0, 4.5, 0, Math.PI * 2);
  ctx.arc(0, 512, 4.5, 0, Math.PI * 2);
  ctx.arc(512, 512, 4.5, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(22, 16);
  texture.anisotropy = maxAnisotropy;
  return texture;
}

/**
 * Procedural asphalt road texture with crisp white dashed lane dividers & purple smart-grid curb edge strips.
 */
function createRoadTexture(maxAnisotropy: number, repeatLength: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Deep architectural slate-indigo road surface
  ctx.fillStyle = '#2A2444';
  ctx.fillRect(0, 0, 256, 512);

  // Sidewalk/curb shoulders on left and right edges
  ctx.fillStyle = '#CEC5F0';
  ctx.fillRect(0, 0, 22, 512);
  ctx.fillRect(234, 0, 22, 512);

  // Glowing smart-grid outer lane lines
  ctx.fillStyle = '#8B5CF6';
  ctx.fillRect(26, 0, 5, 512);
  ctx.fillRect(225, 0, 5, 512);

  // Dashed center white/lavender divider line
  ctx.fillStyle = '#F5F3FF';
  for (let y = 24; y < 512; y += 96) {
    ctx.fillRect(123, y, 10, 52);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, repeatLength);
  texture.anisotropy = maxAnisotropy;
  return texture;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(49, 16, 159, 0.28)');
  grad.addColorStop(0.55, 'rgba(94, 42, 229, 0.11)');
  grad.addColorStop(1, 'rgba(250, 249, 254, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the Smart-Grid Mini-City Road Network (Main Central Boulevard + 2 Cross Avenues + Intersections + Streetlights)
 */
function buildCityRoadNetwork(
  maxAnisotropy: number,
  isSoftwareGl: boolean
): {
  group: THREE.Group;
  textures: THREE.Texture[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
} {
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Central North-South Main Boulevard (x = 0, running full Z depth)
  const mainRoadTex = createRoadTexture(maxAnisotropy, 9);
  textures.push(mainRoadTex);
  const mainRoadMat = new THREE.MeshStandardMaterial({
    map: mainRoadTex,
    roughness: 0.72,
    metalness: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  materials.push(mainRoadMat);

  const mainRoadGeo = new THREE.PlaneGeometry(3.8, 48);
  mainRoadGeo.rotateX(-Math.PI / 2);
  geometries.push(mainRoadGeo);
  const mainRoadMesh = new THREE.Mesh(mainRoadGeo, mainRoadMat);
  mainRoadMesh.position.set(0, 0.015, -1);
  mainRoadMesh.receiveShadow = !isSoftwareGl;
  group.add(mainRoadMesh);

  // 2. Two East-West Residential Avenues (North Avenue z = -5.5, South Avenue z = 3.5)
  const crossRoadTex = createRoadTexture(maxAnisotropy, 13);
  textures.push(crossRoadTex);
  const crossRoadMat = new THREE.MeshStandardMaterial({
    map: crossRoadTex,
    roughness: 0.72,
    metalness: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  materials.push(crossRoadMat);

  const crossRoadGeo = new THREE.PlaneGeometry(3.2, 66);
  crossRoadGeo.rotateX(-Math.PI / 2);
  crossRoadGeo.rotateY(Math.PI / 2);
  geometries.push(crossRoadGeo);

  const northAveMesh = new THREE.Mesh(crossRoadGeo, crossRoadMat);
  northAveMesh.position.set(0, 0.02, -5.5);
  northAveMesh.receiveShadow = !isSoftwareGl;
  group.add(northAveMesh);

  const southAveMesh = new THREE.Mesh(crossRoadGeo, crossRoadMat);
  southAveMesh.position.set(0, 0.02, 3.5);
  southAveMesh.receiveShadow = !isSoftwareGl;
  group.add(southAveMesh);

  // 3. Intersection Plazas at (0, -5.5) and (0, 3.5) with Smart-Grid Crosswalk Boxes
  const intersectionGeo = new THREE.BoxGeometry(4.0, 0.04, 3.4);
  geometries.push(intersectionGeo);
  const intersectionMat = new THREE.MeshStandardMaterial({
    color: 0x332b54,
    roughness: 0.65,
    metalness: 0.15,
  });
  materials.push(intersectionMat);

  for (const iz of [-5.5, 3.5]) {
    const interMesh = new THREE.Mesh(intersectionGeo, intersectionMat);
    interMesh.position.set(0, 0.022, iz);
    group.add(interMesh);
  }

  // 4. Smart Streetlights along the Central Main Boulevard
  const poleGeo = new THREE.CylinderGeometry(0.035, 0.045, 1.35, 8);
  const lampHeadGeo = new THREE.BoxGeometry(0.32, 0.07, 0.12);
  geometries.push(poleGeo, lampHeadGeo);

  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x4c1d95,
    roughness: 0.35,
    metalness: 0.8,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  materials.push(poleMat, lampMat);

  const streetLightZCoords = [-14.0, -9.5, -1.0, 7.5, 12.0];
  for (const lz of streetLightZCoords) {
    for (const side of [-1, 1]) {
      const lx = side * 2.05;
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(lx, 0.68, lz);
      group.add(pole);

      const head = new THREE.Mesh(lampHeadGeo, lampMat);
      head.position.set(lx - side * 0.12, 1.35, lz);
      group.add(head);
    }
  }

  return { group, textures, geometries, materials };
}

/**
 * Builds a composite 8-part procedural High-Voltage Smart-Grid Transformer Substation (`THREE.Group`)
 * Pivoted at bottom-center (y = 0) so it sits flush on the static city ground plane.
 */
function buildCompositeSubstationPylon(
  isSoftwareGl: boolean,
  shadowTexture: THREE.Texture
): THREE.Group {
  const group = new THREE.Group();

  const concretePlinthMat = new THREE.MeshStandardMaterial({
    color: 0xd8cff5,
    roughness: 0.85,
    metalness: 0.1,
  });

  const brushedSteelMat = new THREE.MeshPhysicalMaterial({
    color: 0xb7a8ff,
    roughness: 0.22,
    metalness: 0.88,
    clearcoat: 0.6,
  });

  const copperCoilMat = new THREE.MeshStandardMaterial({
    color: 0x5e2ae5,
    roughness: 0.35,
    metalness: 0.78,
    emissive: new THREE.Color(0x31109f),
    emissiveIntensity: 0.35,
  });

  const ceramicGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x8b5cf6,
    roughness: 0.12,
    metalness: 0.05,
    transmission: isSoftwareGl ? 0 : 0.88,
    transparent: true,
    opacity: isSoftwareGl ? 0.65 : 1.0,
    ior: 1.52,
    thickness: 0.8,
  });

  const beaconCoreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0x7c3aed),
    emissiveIntensity: 1.8,
    roughness: 0.15,
    metalness: 0.2,
  });

  // 0. Soft radial contact shadow plane at y = 0.02
  const shadowGeo = new THREE.PlaneGeometry(3.6, 3.6);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    depthWrite: false,
    opacity: 0.8,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.02;
  group.add(shadowMesh);

  // 1. Primary Silhouette: Beveled Hexagonal Plinth Base (ExtrudeGeometry)
  const hexShape = new THREE.Shape();
  const radius = 0.85;
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) hexShape.moveTo(x, y);
    else hexShape.lineTo(x, y);
  }
  hexShape.closePath();

  const plinthGeo = new THREE.ExtrudeGeometry(hexShape, {
    depth: 0.36,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  plinthGeo.rotateX(-Math.PI / 2);
  const plinthMesh = new THREE.Mesh(plinthGeo, concretePlinthMat);
  plinthMesh.position.y = 0.02;
  plinthMesh.castShadow = !isSoftwareGl;
  plinthMesh.receiveShadow = !isSoftwareGl;
  group.add(plinthMesh);

  // 2. Transformer Core Mast Column
  const mastGeo = new THREE.CylinderGeometry(0.28, 0.38, 2.35, 16);
  const mastMesh = new THREE.Mesh(mastGeo, brushedSteelMat);
  mastMesh.position.y = 1.38;
  mastMesh.castShadow = !isSoftwareGl;
  group.add(mastMesh);

  // 3. Secondary Read: Ribbed Ceramic High-Voltage Insulator Stack (LatheGeometry)
  const lathePoints: THREE.Vector2[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const y = t * 1.4;
    const rib = Math.sin(t * Math.PI * 8) * 0.12;
    const r = 0.32 + rib * (1 - t * 0.3);
    lathePoints.push(new THREE.Vector2(r, y));
  }
  const insulatorGeo = new THREE.LatheGeometry(lathePoints, 24);
  const insulatorMesh = new THREE.Mesh(insulatorGeo, ceramicGlassMat);
  insulatorMesh.position.y = 0.65;
  insulatorMesh.renderOrder = 2;
  group.add(insulatorMesh);

  // 4 & 5. Dual Cooling Radiator Fins (Left & Right)
  const finGeo = new THREE.BoxGeometry(0.14, 1.15, 0.85);
  const leftFin = new THREE.Mesh(finGeo, brushedSteelMat);
  leftFin.position.set(-0.54, 1.05, 0);
  group.add(leftFin);

  const rightFin = new THREE.Mesh(finGeo, brushedSteelMat);
  rightFin.position.set(0.54, 1.05, 0);
  group.add(rightFin);

  // 6. Upper Cross-Arm Conductor Busbar
  const crossArmGeo = new THREE.BoxGeometry(2.15, 0.12, 0.18);
  const crossArm = new THREE.Mesh(crossArmGeo, brushedSteelMat);
  crossArm.position.y = 2.45;
  group.add(crossArm);

  // 7. Accent Detail: Helical Induction Torus Ring
  const ringGeo = new THREE.TorusGeometry(0.46, 0.045, 12, 32);
  ringGeo.rotateX(Math.PI / 2);
  const lowerRing = new THREE.Mesh(ringGeo, copperCoilMat);
  lowerRing.position.y = 2.15;
  group.add(lowerRing);

  // 8. Apex Corona Discharge Sphere & Insulator PinCaps
  const beaconGeo = new THREE.OctahedronGeometry(0.24, 2);
  const beaconMesh = new THREE.Mesh(beaconGeo, beaconCoreMat);
  beaconMesh.position.y = 2.85;
  beaconMesh.name = 'coronaBeacon';
  group.add(beaconMesh);

  const pinGeo = new THREE.CylinderGeometry(0.06, 0.09, 0.28, 12);
  const leftPin = new THREE.Mesh(pinGeo, copperCoilMat);
  leftPin.position.set(-0.92, 2.62, 0);
  group.add(leftPin);

  const rightPin = new THREE.Mesh(pinGeo, copperCoilMat);
  rightPin.position.set(0.92, 2.62, 0);
  group.add(rightPin);

  return group;
}

const HOUSE_COLOR_PALETTES = [
  {
    // Warm Terracotta Brick & Deep Indigo Slate Roof
    wall: 0xea580c,
    roof: 0x2e1065,
    foundation: 0x7c2d12,
    door: 0xfacc15,
    chimney: 0x9a3412,
  },
  {
    // Royal Cobalt Blue & Charcoal Slate Roof
    wall: 0x2563eb,
    roof: 0x1e1b4b,
    foundation: 0x1e3a8a,
    door: 0xf59e0b,
    chimney: 0x312e81,
  },
  {
    // Emerald Teal Townhouse & Deep Forest Roof
    wall: 0x0d9488,
    roof: 0x134e4a,
    foundation: 0x115e59,
    door: 0xfbbf24,
    chimney: 0x0f766e,
  },
  {
    // Golden Amber Sandstone & Deep Violet Roof
    wall: 0xd97706,
    roof: 0x4c1d95,
    foundation: 0x78350f,
    door: 0x38bdf8,
    chimney: 0x92400e,
  },
  {
    // Crimson Berry Brick & Midnight Purple Roof
    wall: 0xe11d48,
    roof: 0x3b0764,
    foundation: 0x881337,
    door: 0xfde047,
    chimney: 0x9f1239,
  },
  {
    // Vivid Amethyst Smart Home & Dark Indigo Roof
    wall: 0x7c3aed,
    roof: 0x1e1b4b,
    foundation: 0x4c1d95,
    door: 0x34d399,
    chimney: 0x5b21b6,
  },
];

/**
 * Builds a composite 8-part procedural London Residential Smart-Meter Household (`THREE.Group`)
 * Pivoted at bottom-center (y = 0) with vibrant colored architectural walls, pitched gable roof,
 * driveway walkway pad, front entrance door, chimney, solar smart-panel, warm glowing windows,
 * and Smart Meter receiver mast.
 */
function buildCompositeSmartHousehold(
  isSoftwareGl: boolean,
  shadowTexture: THREE.Texture,
  paletteIndex: number
): {
  group: THREE.Group;
  windowMat: THREE.MeshStandardMaterial;
  meterLedMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const palette = HOUSE_COLOR_PALETTES[paletteIndex % HOUSE_COLOR_PALETTES.length];

  // 0. Contact shadow plane at y = 0.02
  const shadowGeo = new THREE.PlaneGeometry(3.0, 2.8);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.02;
  group.add(shadowMesh);

  // Materials with >= 0.25 roughness variation and rich architectural contrast
  const foundationMat = new THREE.MeshStandardMaterial({
    color: palette.foundation,
    roughness: 0.88,
    metalness: 0.1,
  });

  const wallBrickMat = new THREE.MeshStandardMaterial({
    color: palette.wall,
    roughness: 0.62,
    metalness: 0.08,
  });

  const roofSlateMat = new THREE.MeshPhysicalMaterial({
    color: palette.roof,
    roughness: 0.35,
    metalness: 0.35,
    clearcoat: 0.45,
  });

  const chimneyMat = new THREE.MeshStandardMaterial({
    color: palette.chimney,
    roughness: 0.78,
    metalness: 0.08,
  });

  const doorMat = new THREE.MeshStandardMaterial({
    color: palette.door,
    roughness: 0.4,
    metalness: 0.2,
  });

  const drivewayMat = new THREE.MeshStandardMaterial({
    color: 0xd8cff5,
    roughness: 0.8,
    metalness: 0.05,
  });

  const solarPanelMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.14,
    metalness: 0.85,
    clearcoat: 0.95,
  });

  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 1.35,
    roughness: 0.15,
    metalness: 0.1,
  });

  const meterLedMat = new THREE.MeshStandardMaterial({
    color: 0xecfdf5,
    emissive: new THREE.Color(0x10b981),
    emissiveIntensity: 2.0,
    roughness: 0.15,
    metalness: 0.3,
  });

  // 1. Primary Silhouette: Foundation Plinth & Front Driveway Path
  const baseGeo = new THREE.BoxGeometry(1.72, 0.2, 1.46);
  const baseMesh = new THREE.Mesh(baseGeo, foundationMat);
  baseMesh.position.y = 0.1;
  baseMesh.castShadow = !isSoftwareGl;
  baseMesh.receiveShadow = !isSoftwareGl;
  group.add(baseMesh);

  const pathGeo = new THREE.BoxGeometry(0.52, 0.04, 0.72);
  const pathMesh = new THREE.Mesh(pathGeo, drivewayMat);
  pathMesh.position.set(0, 0.02, 1.0);
  group.add(pathMesh);

  // 2. Main Colored Architectural House Body
  const bodyGeo = new THREE.BoxGeometry(1.56, 1.02, 1.3);
  const bodyMesh = new THREE.Mesh(bodyGeo, wallBrickMat);
  bodyMesh.position.y = 0.71;
  bodyMesh.castShadow = !isSoftwareGl;
  bodyMesh.receiveShadow = !isSoftwareGl;
  group.add(bodyMesh);

  // 3. Secondary Read: Extruded Pitched Gable Roof with Bevel (ExtrudeGeometry)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-0.94, 0);
  roofShape.lineTo(0.94, 0);
  roofShape.lineTo(0, 0.68);
  roofShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: 1.42,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  roofGeo.translate(0, 0, -0.71);
  const roofMesh = new THREE.Mesh(roofGeo, roofSlateMat);
  roofMesh.position.y = 1.22;
  roofMesh.castShadow = !isSoftwareGl;
  group.add(roofMesh);

  // 4. Rooftop Smart Solar Array Panel & Brick Chimney Stack
  const chimneyGeo = new THREE.BoxGeometry(0.24, 0.48, 0.24);
  const chimneyMesh = new THREE.Mesh(chimneyGeo, chimneyMat);
  chimneyMesh.position.set(-0.44, 1.62, -0.28);
  group.add(chimneyMesh);

  const solarGeo = new THREE.BoxGeometry(0.64, 0.05, 0.88);
  const solarMesh = new THREE.Mesh(solarGeo, solarPanelMat);
  solarMesh.position.set(0.4, 1.54, 0);
  solarMesh.rotation.z = -Math.atan2(0.68, 0.94);
  group.add(solarMesh);

  // 5. Front Entrance Door
  const doorGeo = new THREE.BoxGeometry(0.28, 0.52, 0.06);
  const doorMesh = new THREE.Mesh(doorGeo, doorMat);
  doorMesh.position.set(0, 0.46, 0.65);
  group.add(doorMesh);

  // 6. Accent Detail: Warm Glowing Residential Windows (Front & Side)
  const frontWinGeo = new THREE.BoxGeometry(0.34, 0.32, 0.06);
  const winLeft = new THREE.Mesh(frontWinGeo, windowMat);
  winLeft.position.set(-0.44, 0.76, 0.65);
  group.add(winLeft);

  const winRight = new THREE.Mesh(frontWinGeo, windowMat);
  winRight.position.set(0.44, 0.76, 0.65);
  group.add(winRight);

  const sideWinGeo = new THREE.BoxGeometry(0.06, 0.32, 0.42);
  const sideWinLeft = new THREE.Mesh(sideWinGeo, windowMat);
  sideWinLeft.position.set(-0.78, 0.76, 0);
  group.add(sideWinLeft);

  const sideWinRight = new THREE.Mesh(sideWinGeo, windowMat);
  sideWinRight.position.set(0.78, 0.76, 0);
  group.add(sideWinRight);

  // 7. External Smart-Meter Receiver Mast & Insulator Pole (Where Transformer Feeder Cable Connects)
  const poleGeo = new THREE.CylinderGeometry(0.04, 0.05, 0.72, 10);
  const poleMesh = new THREE.Mesh(poleGeo, solarPanelMat);
  poleMesh.position.set(0.7, 1.58, 0.38);
  group.add(poleMesh);

  const meterTerminalGeo = new THREE.OctahedronGeometry(0.14, 1);
  const meterTerminal = new THREE.Mesh(meterTerminalGeo, meterLedMat);
  meterTerminal.position.set(0.7, 1.96, 0.38);
  meterTerminal.name = 'smartMeterTerminal';
  group.add(meterTerminal);

  group.scale.setScalar(1.15);

  return { group, windowMat, meterLedMat };
}

export const ElectricGrid3DBackground: React.FC<ElectricGrid3DBackgroundProps> = ({
  loadIntensity = 1.0,
  cursorArcsEnabled = true,
  cameraView = 'horizon',
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef({ loadIntensity, cursorArcsEnabled, cameraView });

  useEffect(() => {
    propsRef.current = { loadIntensity, cursorArcsEnabled, cameraView };
  }, [loadIntensity, cursorArcsEnabled, cameraView]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    // 1. Scene & Atmospheric Horizon Fog matching #FAF9FE
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xfaf9fe);
    scene.fog = new THREE.FogExp2(0xfaf9fe, 0.014);

    // 2. Perspective Camera elevated to showcase the entire Smart-Grid Mini City & Road Network
    const camera = new THREE.PerspectiveCamera(
      45,
      window.innerWidth / window.innerHeight,
      0.1,
      150
    );
    camera.position.set(0, 12.2, 23.5);
    camera.lookAt(0, -0.5, -1.5);

    // 3. WebGLRenderer with ACESFilmicToneMapping & Software-WebGL Guard
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.appendChild(renderer.domElement);

    // 4. Studio Environment Map via RoomEnvironment + PMREMGenerator
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // 5. Three-Point Warm/Cool Studio Lighting Rig + Cursor PointLight
    const hemiLight = new THREE.HemisphereLight(0xf3eeff, 0xdcd2ff, 1.38);
    hemiLight.position.set(0, 25, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.65);
    keyLight.position.set(16, 24, 14);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 65;
    const d = 26;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7c3aed, 1.1);
    rimLight.position.set(-18, 12, -20);
    scene.add(rimLight);

    const cursorLight = new THREE.PointLight(0x5e2ae5, 4.5, 14, 1.6);
    cursorLight.position.set(0, 1.5, 0);
    scene.add(cursorLight);

    // 6. Flat Static Architectural Smart-Grid City Floor
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const gridTexture = createProceduralGridTexture(maxAniso);
    const shadowTexture = createContactShadowTexture();

    const terrainWidth = 72;
    const terrainDepth = 52;
    const terrainGeo = new THREE.PlaneGeometry(terrainWidth, terrainDepth, 1, 1);
    terrainGeo.rotateX(-Math.PI / 2);

    const terrainMat = new THREE.MeshStandardMaterial({
      map: gridTexture,
      color: 0xffffff,
      roughness: 0.68,
      metalness: 0.08,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.position.y = GROUND_Y;
    terrainMesh.receiveShadow = !isSoftwareGl;
    scene.add(terrainMesh);

    // 7. Central Main Boulevard & East-West Cross Avenues Road Network
    const roadNetwork = buildCityRoadNetwork(maxAniso, isSoftwareGl);
    roadNetwork.group.position.y = GROUND_Y;
    scene.add(roadNetwork.group);

    // 8. Six Neighborhood High-Voltage Transformer Substations (1 Dedicated Transformer per City Block!)
    const pylonCoords = [
      // Block 0: North-West District Transformer
      { x: -12.0, z: -12.5 },
      // Block 1: North-East District Transformer
      { x: 12.0, z: -12.5 },
      // Block 2: Mid-West District Transformer
      { x: -18.5, z: -1.0 },
      // Block 3: Mid-East District Transformer
      { x: 18.5, z: -1.0 },
      // Block 4: South-West District Transformer
      { x: -12.0, z: 9.8 },
      // Block 5: South-East District Transformer
      { x: 12.0, z: 9.8 },
    ];

    const pylons: THREE.Group[] = [];
    for (const pt of pylonCoords) {
      const pylon = buildCompositeSubstationPylon(isSoftwareGl, shadowTexture);
      pylon.position.set(pt.x, GROUND_Y, pt.z);
      scene.add(pylon);
      pylons.push(pylon);
    }

    // 9. Structured Mini-City Residential Blocks (24 Colorful Smart-Meter Houses Facing the Roads)
    // rotY = 0 faces +Z (South), rotY = Math.PI faces -Z (North),
    // rotY = Math.PI / 2 faces +X (East, towards central road), rotY = -Math.PI / 2 faces -X (West, towards central road)
    const householdSpecs = [
      // --- BLOCK 0: North-West District (Supplied by Transformer 0 at -12.0, -12.5) ---
      // Row of 4 houses facing South (+Z) onto North Avenue (z = -5.5)
      { x: -16.8, z: -8.6, rotY: 0, transformerIdx: 0, paletteIdx: 0 },
      { x: -13.0, z: -8.6, rotY: 0, transformerIdx: 0, paletteIdx: 1 },
      { x: -9.2, z: -8.6, rotY: 0, transformerIdx: 0, paletteIdx: 2 },
      { x: -5.4, z: -8.6, rotY: 0, transformerIdx: 0, paletteIdx: 3 },

      // --- BLOCK 1: North-East District (Supplied by Transformer 1 at 12.0, -12.5) ---
      // Row of 4 houses facing South (+Z) onto North Avenue (z = -5.5)
      { x: 5.4, z: -8.6, rotY: 0, transformerIdx: 1, paletteIdx: 4 },
      { x: 9.2, z: -8.6, rotY: 0, transformerIdx: 1, paletteIdx: 5 },
      { x: 13.0, z: -8.6, rotY: 0, transformerIdx: 1, paletteIdx: 0 },
      { x: 16.8, z: -8.6, rotY: 0, transformerIdx: 1, paletteIdx: 2 },

      // --- BLOCK 2: Mid-West District (Supplied by Transformer 2 at -18.5, -1.0) ---
      // Upper sub-row facing North (-Z) onto North Avenue (z = -5.5)
      { x: -14.2, z: -2.4, rotY: Math.PI, transformerIdx: 2, paletteIdx: 5 },
      { x: -9.8, z: -2.4, rotY: Math.PI, transformerIdx: 2, paletteIdx: 3 },
      // Lower sub-row facing South (+Z) onto South Avenue (z = 3.5)
      { x: -14.2, z: 0.4, rotY: 0, transformerIdx: 2, paletteIdx: 1 },
      { x: -9.8, z: 0.4, rotY: 0, transformerIdx: 2, paletteIdx: 4 },
      // Boulevard Townhouses facing East (+X) onto the Central Main Road (x = 0)
      { x: -5.2, z: -2.3, rotY: Math.PI / 2, transformerIdx: 2, paletteIdx: 0 },
      { x: -5.2, z: 0.3, rotY: Math.PI / 2, transformerIdx: 2, paletteIdx: 2 },

      // --- BLOCK 3: Mid-East District (Supplied by Transformer 3 at 18.5, -1.0) ---
      // Boulevard Townhouses facing West (-X) onto the Central Main Road (x = 0)
      { x: 5.2, z: -2.3, rotY: -Math.PI / 2, transformerIdx: 3, paletteIdx: 3 },
      { x: 5.2, z: 0.3, rotY: -Math.PI / 2, transformerIdx: 3, paletteIdx: 1 },
      // Upper sub-row facing North (-Z) onto North Avenue (z = -5.5)
      { x: 9.8, z: -2.4, rotY: Math.PI, transformerIdx: 3, paletteIdx: 4 },
      { x: 14.2, z: -2.4, rotY: Math.PI, transformerIdx: 3, paletteIdx: 0 },
      // Lower sub-row facing South (+Z) onto South Avenue (z = 3.5)
      { x: 9.8, z: 0.4, rotY: 0, transformerIdx: 3, paletteIdx: 5 },
      { x: 14.2, z: 0.4, rotY: 0, transformerIdx: 3, paletteIdx: 2 },

      // --- BLOCK 4: South-West District (Supplied by Transformer 4 at -12.0, 9.8) ---
      // Row of 4 houses facing North (-Z) onto South Avenue (z = 3.5)
      { x: -16.8, z: 6.6, rotY: Math.PI, transformerIdx: 4, paletteIdx: 2 },
      { x: -13.0, z: 6.6, rotY: Math.PI, transformerIdx: 4, paletteIdx: 4 },
      { x: -9.2, z: 6.6, rotY: Math.PI, transformerIdx: 4, paletteIdx: 0 },
      { x: -5.4, z: 6.6, rotY: Math.PI, transformerIdx: 4, paletteIdx: 5 },

      // --- BLOCK 5: South-East District (Supplied by Transformer 5 at 12.0, 9.8) ---
      // Row of 4 houses facing North (-Z) onto South Avenue (z = 3.5)
      { x: 5.4, z: 6.6, rotY: Math.PI, transformerIdx: 5, paletteIdx: 1 },
      { x: 9.2, z: 6.6, rotY: Math.PI, transformerIdx: 5, paletteIdx: 3 },
      { x: 13.0, z: 6.6, rotY: Math.PI, transformerIdx: 5, paletteIdx: 4 },
      { x: 16.8, z: 6.6, rotY: Math.PI, transformerIdx: 5, paletteIdx: 0 },
    ];

    const households: Array<{
      group: THREE.Group;
      windowMat: THREE.MeshStandardMaterial;
      meterLedMat: THREE.MeshStandardMaterial;
      terminalWorldPos: THREE.Vector3;
      transformerIdx: number;
    }> = [];

    for (const hSpec of householdSpecs) {
      const built = buildCompositeSmartHousehold(
        isSoftwareGl,
        shadowTexture,
        hSpec.paletteIdx
      );
      built.group.position.set(hSpec.x, GROUND_Y, hSpec.z);
      built.group.rotation.y = hSpec.rotY;
      scene.add(built.group);

      // Compute world coordinate of the rooftop smart-meter terminal mast
      built.group.updateMatrixWorld(true);
      const terminalObj = built.group.getObjectByName('smartMeterTerminal');
      const terminalWorldPos = new THREE.Vector3();
      if (terminalObj) {
        terminalObj.getWorldPosition(terminalWorldPos);
      } else {
        terminalWorldPos.set(hSpec.x, GROUND_Y + 2.2, hSpec.z);
      }

      households.push({
        ...built,
        terminalWorldPos,
        transformerIdx: hSpec.transformerIdx,
      });
    }

    // 10. High-Voltage City Power Ring Cables (Connecting the 6 District Transformers) +
    //     Neighborhood Feeder Supply Cables (Each District Transformer -> Its Block of Houses)
    const backboneMat = new THREE.MeshStandardMaterial({
      color: 0x5e2ae5,
      roughness: 0.3,
      metalness: 0.8,
      transparent: true,
      opacity: 0.65,
    });

    const feederSupplyMat = new THREE.MeshStandardMaterial({
      color: 0x7c3aed,
      roughness: 0.35,
      metalness: 0.7,
      transparent: true,
      opacity: 0.62,
    });

    const backboneCurves: THREE.CatmullRomCurve3[] = [];
    const householdSupplyCurves: THREE.CatmullRomCurve3[] = [];
    const cableGeos: THREE.BufferGeometry[] = [];

    // High-voltage perimeter ring connecting the 6 district transformers:
    // 0 (NW) -> 1 (NE) -> 3 (ME) -> 5 (SE) -> 4 (SW) -> 2 (MW) -> 0 (NW)
    const ringPairs: Array<[number, number]> = [
      [0, 1],
      [1, 3],
      [3, 5],
      [5, 4],
      [4, 2],
      [2, 0],
    ];

    for (const [idxA, idxB] of ringPairs) {
      const pA = pylons[idxA].position;
      const pB = pylons[idxB].position;
      const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);

      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(pA.x, pA.y + 2.6, pA.z),
        new THREE.Vector3(mid.x, mid.y + 2.25, mid.z),
        new THREE.Vector3(pB.x, pB.y + 2.6, pB.z),
      ]);
      backboneCurves.push(curve);

      const tubeGeo = new THREE.TubeGeometry(curve, 20, 0.032, 6, false);
      cableGeos.push(tubeGeo);
      scene.add(new THREE.Mesh(tubeGeo, backboneMat));
    }

    // Connect each District Transformer down to every Residential Household in its City Block
    for (const house of households) {
      const parentPylon = pylons[house.transformerIdx].position;
      const startPt = new THREE.Vector3(
        parentPylon.x,
        parentPylon.y + 2.45,
        parentPylon.z
      );
      const endPt = house.terminalWorldPos.clone();
      const midPt = new THREE.Vector3().addVectors(startPt, endPt).multiplyScalar(0.5);
      midPt.y += 0.25; // Elevated overhead arc above rooftops

      const supplyCurve = new THREE.CatmullRomCurve3([startPt, midPt, endPt]);
      householdSupplyCurves.push(supplyCurve);

      const supplyGeo = new THREE.TubeGeometry(supplyCurve, 16, 0.022, 6, false);
      cableGeos.push(supplyGeo);
      scene.add(new THREE.Mesh(supplyGeo, feederSupplyMat));
    }

    // 11. InstancedMesh (>20 items):
    //     - 36 Ground Grid Distribution Relays
    //     - 18 High-Voltage City Ring Energy Packets
    //     - 28 Transformer-to-Household Electricity Supply Packets (1 per house)
    const groundNodeCount = 36;
    const backbonePacketCount = 18;
    const supplyPacketCount = households.length;
    const totalInstances = groundNodeCount + backbonePacketCount + supplyPacketCount;

    const nodeGeo = new THREE.OctahedronGeometry(0.14, 1);
    const nodeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0x5e2ae5),
      emissiveIntensity: 1.3,
      roughness: 0.2,
      metalness: 0.7,
    });

    const instancedNodes = new THREE.InstancedMesh(nodeGeo, nodeMat, totalInstances);
    instancedNodes.frustumCulled = false;

    const groundNodes: Array<{ x: number; y: number; z: number; scale: number }> = [];
    for (let i = 0; i < groundNodeCount; i++) {
      const col = (i % 9) - 4;
      const row = Math.floor(i / 9) - 1.5;
      const x = col * 4.6;
      const z = row * 5.2 - 1.0;
      const y = GROUND_Y + 0.14;
      const scale = 0.72 + (i % 4) * 0.07;
      groundNodes.push({ x, y, z, scale });

      _dummy.position.set(x, y, z);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      instancedNodes.setMatrixAt(i, _dummy.matrix);

      _color.setHex(i % 2 === 0 ? 0x8b5cf6 : 0x5e2ae5);
      instancedNodes.setColorAt(i, _color);
    }

    for (let i = groundNodeCount; i < totalInstances; i++) {
      _color.setHex(0xf59e0b);
      instancedNodes.setColorAt(i, _color);
    }
    instancedNodes.instanceMatrix.needsUpdate = true;
    if (instancedNodes.instanceColor) instancedNodes.instanceColor.needsUpdate = true;
    scene.add(instancedNodes);

    // Pointer tracking
    const onPointerMove = (e: PointerEvent) => {
      _ndcMouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      _ndcMouse.y = -(e.clientY / window.innerHeight) * 2 + 1;

      _raycaster.setFromCamera(_ndcMouse, camera);
      const hit = _raycaster.ray.intersectPlane(_intersectPlane, _targetWorld);
      if (hit) {
        _targetWorld.x = THREE.MathUtils.clamp(_targetWorld.x, -22, 22);
        _targetWorld.z = THREE.MathUtils.clamp(_targetWorld.z, -16, 12);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Software WebGL fence-synced pacing helper
    let frameId = 0;
    let isDisposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      if (isDisposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (isDisposed) return;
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

    const camTargetPos = new THREE.Vector3(0, 12.2, 23.5);
    const camLookTarget = new THREE.Vector3(0, -0.5, -1.5);
    const currentLook = new THREE.Vector3(0, -0.5, -1.5);

    function tick() {
      if (isDisposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();
      const { loadIntensity: intensity, cameraView: view } = propsRef.current;

      // Exponentially damp cursor 3D world position for local proximity glow only (no tether line to transformer)
      const dampFactor = 1 - Math.exp(-8 * delta);
      _currentCursorWorld.lerp(_targetWorld, dampFactor);
      cursorLight.position.set(
        _currentCursorWorld.x,
        GROUND_Y + 2.2,
        _currentCursorWorld.z
      );

      // Smoothly damp camera position based on active preset + subtle mouse parallax
      if (view === 'aerial') {
        camTargetPos.set(_ndcMouse.x * 2.2, 22.5, 14.5 + _ndcMouse.y * 1.6);
        camLookTarget.set(0, -1.0, -2.0);
      } else if (view === 'substation') {
        camTargetPos.set(-6.5 + _ndcMouse.x * 1.5, 5.8 - _ndcMouse.y * 0.6, 11.5);
        camLookTarget.set(-8.5, 0.4, -3.5);
      } else {
        camTargetPos.set(_ndcMouse.x * 2.4, 12.0 - _ndcMouse.y * 1.1, 23.2);
        camLookTarget.set(_ndcMouse.x * 0.8, -0.5, -1.8);
      }

      camera.position.lerp(camTargetPos, 1 - Math.exp(-4.5 * delta));
      currentLook.lerp(camLookTarget, 1 - Math.exp(-5.0 * delta));
      camera.lookAt(currentLook);

      // Rotate Transformer Substation apex corona beacons across all 6 city blocks
      for (let i = 0; i < pylons.length; i++) {
        const beacon = pylons[i].getObjectByName('coronaBeacon');
        if (beacon) {
          beacon.rotation.y = elapsed * 1.5 * intensity + i;
        }
      }

      // Responsive Household Smart-Meter & Warm Window Glow when Electricity Arrives or Cursor Hovers Nearby
      for (let hIdx = 0; hIdx < households.length; hIdx++) {
        const house = households[hIdx];
        const dx = house.group.position.x - _currentCursorWorld.x;
        const dz = house.group.position.z - _currentCursorWorld.z;
        const dist = Math.hypot(dx, dz);
        const proximityBoost = dist < 5.0 ? (1 - dist / 5.0) * 1.4 : 0;

        const pulse = 0.85 + Math.sin(elapsed * 3.2 * intensity + hIdx * 0.9) * 0.25;
        house.windowMat.emissiveIntensity = (1.1 + pulse * 0.5) * intensity + proximityBoost;
        house.meterLedMat.emissiveIntensity = (1.6 + pulse * 0.8) * intensity + proximityBoost * 1.5;
      }

      // Update Static Ground Distribution Nodes
      for (let i = 0; i < groundNodeCount; i++) {
        const g = groundNodes[i];
        const dx = g.x - _currentCursorWorld.x;
        const dz = g.z - _currentCursorWorld.z;
        const dist = Math.hypot(dx, dz);
        const excite = dist < 4.5 ? 1 + (1 - dist / 4.5) * 0.8 : 1.0;

        _dummy.position.set(g.x, g.y, g.z);
        _dummy.rotation.y = elapsed * 0.6 + i;
        _dummy.scale.setScalar(g.scale * excite);
        _dummy.updateMatrix();
        instancedNodes.setMatrixAt(i, _dummy.matrix);
      }

      // Update High-Voltage City Ring Packets (Transformer <-> Transformer)
      for (let bIdx = 0; bIdx < backbonePacketCount; bIdx++) {
        const curve = backboneCurves[bIdx % backboneCurves.length];
        const t = (elapsed * 0.32 * intensity + bIdx / backbonePacketCount) % 1.0;
        curve.getPointAt(t, _dummy.position);
        _dummy.rotation.set(elapsed * 2, elapsed * 2.5, 0);
        _dummy.scale.setScalar(0.88);
        _dummy.updateMatrix();
        instancedNodes.setMatrixAt(groundNodeCount + bIdx, _dummy.matrix);
      }

      // Update Transformer-to-Household Electricity Supply Packets (Flowing from each District Transformer to its Block of Houses!)
      const supplyOffset = groundNodeCount + backbonePacketCount;
      for (let sIdx = 0; sIdx < supplyPacketCount; sIdx++) {
        const curve = householdSupplyCurves[sIdx % householdSupplyCurves.length];
        const t = (elapsed * 0.48 * intensity + sIdx * 0.17) % 1.0;
        curve.getPointAt(t, _dummy.position);
        _dummy.rotation.set(elapsed * 3, elapsed * 2, 0);
        _dummy.scale.setScalar(0.76);
        _dummy.updateMatrix();
        instancedNodes.setMatrixAt(supplyOffset + sIdx, _dummy.matrix);
      }

      instancedNodes.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      isDisposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);

      terrainGeo.dispose();
      terrainMat.dispose();
      gridTexture.dispose();
      shadowTexture.dispose();
      roadNetwork.textures.forEach((t) => t.dispose());
      roadNetwork.geometries.forEach((g) => g.dispose());
      roadNetwork.materials.forEach((m) => m.dispose());
      nodeGeo.dispose();
      nodeMat.dispose();
      backboneMat.dispose();
      feederSupplyMat.dispose();
      cableGeos.forEach((g) => g.dispose());
      envTarget.dispose();
      renderer.dispose();

      if (renderer.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden="true"
    />
  );
};
