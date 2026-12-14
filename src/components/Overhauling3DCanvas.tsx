import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OverhaulCategory } from '../data/overhaulingCatalog';

export type ViewDisplayMode = 'complete' | 'exploded' | 'cutaway';

interface Overhauling3DCanvasProps {
  category: OverhaulCategory;
  animationModeId: string;
  viewMode: ViewDisplayMode;
  stageOrder: number; // 0..11 (dismantling -> inspection -> reassembly -> testing)
  paused: boolean;
  speed: number;
  showLabels: boolean;
  selectedPartKey: string | null;
  onSelectPart?: (partKey: string | null) => void;
}

interface PartUserData {
  partKey: string;
  partLabel: string;
  basePos: [number, number, number];
  explodeOffset: [number, number, number];
  isCutawayShell?: boolean;
  dismantleGroup?: 'cover' | 'coupling' | 'seal' | 'bearing' | 'rotor' | 'core';
}

function isSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGLRenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      if (/swiftshader|llvmpipe|softpipe|mesa offscreen/i.test(renderer)) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

export const Overhauling3DCanvas: React.FC<Overhauling3DCanvasProps> = ({
  category,
  animationModeId,
  viewMode,
  stageOrder,
  paused,
  speed,
  showLabels,
  selectedPartKey,
  onSelectPart,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [fallbackMode, setFallbackMode] = useState<boolean>(false);
  const [hoveredPart, setHoveredPart] = useState<{ key: string; label: string } | null>(null);
  const [labelCoords, setLabelCoords] = useState<
    Array<{ key: string; label: string; x: number; y: number; visible: boolean }>
  >([]);

  const propsRef = useRef({
    viewMode,
    stageOrder,
    paused,
    speed,
    showLabels,
    selectedPartKey,
    animationModeId,
    onSelectPart,
  });
  propsRef.current = {
    viewMode,
    stageOrder,
    paused,
    speed,
    showLabels,
    selectedPartKey,
    animationModeId,
    onSelectPart,
  };

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    if (isSoftwareWebGL()) {
      setFallbackMode(true);
      return;
    }

    let width = Math.max(container.clientWidth, 320);
    let height = Math.max(container.clientHeight, 360);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setFallbackMode(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setFallbackMode(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#080F1A');

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(6.4, 3.8, 7.6);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 3.2;
    controls.maxDistance = 16;
    controls.target.set(0, 0.35, 0);

    const keyLight = new THREE.DirectionalLight('#ffffff', 1.6);
    keyLight.position.set(7, 10, 8);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#93c5fd', 0.8);
    fillLight.position.set(-7, 4, -6);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#f8fafc', 0.65);
    rimLight.position.set(0, -4, 6);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(14, 14, '#1e3a5f', '#0f2238');
    grid.position.y = -1.65;
    scene.add(grid);

    const assemblyGroup = new THREE.Group();
    scene.add(assemblyGroup);

    const disposableGeometries: THREE.BufferGeometry[] = [];
    const disposableMaterials: THREE.Material[] = [];
    const trackedParts: Array<{ obj: THREE.Object3D; meta: PartUserData }> = [];
    const cutawayShellMeshes: THREE.Mesh[] = [];

    const makeMat = (
      hex: string,
      opts?: { metalness?: number; roughness?: number; transparent?: boolean; opacity?: number },
    ) => {
      const m = new THREE.MeshStandardMaterial({
        color: hex,
        metalness: opts?.metalness ?? 0.68,
        roughness: opts?.roughness ?? 0.3,
        transparent: opts?.transparent ?? false,
        opacity: opts?.opacity ?? 1,
      });
      disposableMaterials.push(m);
      return m;
    };

    const addPart = (
      geom: THREE.BufferGeometry,
      mat: THREE.Material,
      meta: PartUserData,
      rot?: [number, number, number],
    ) => {
      disposableGeometries.push(geom);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(...meta.basePos);
      if (rot) mesh.rotation.set(...rot);
      mesh.userData = { partKey: meta.partKey, partLabel: meta.partLabel };
      assemblyGroup.add(mesh);
      trackedParts.push({ obj: mesh, meta });
      if (meta.isCutawayShell) cutawayShellMeshes.push(mesh);
      return mesh;
    };

    // Shared industrial PBR palette
    const mNavyCasing = makeMat('#1d4ed8', { metalness: 0.52, roughness: 0.36 });
    const mSteel = makeMat('#cbd5e1', { metalness: 0.88, roughness: 0.2 });
    const mDarkIron = makeMat('#334155', { metalness: 0.6, roughness: 0.45 });
    const mBronze = makeMat('#d97706', { metalness: 0.78, roughness: 0.28 });
    const mCrimsonSeal = makeMat('#dc2626', { metalness: 0.45, roughness: 0.35 });
    const mTealBearing = makeMat('#0d9488', { metalness: 0.72, roughness: 0.24 });
    const mCopper = makeMat('#c2410c', { metalness: 0.85, roughness: 0.25 });
    const mInsulation = makeMat('#fbbf24', { metalness: 0.15, roughness: 0.55 });

    // Base skid common across rotating equipment
    addPart(
      new THREE.BoxGeometry(7.2, 0.26, 2.5),
      mDarkIron,
      {
        partKey: 'baseplate',
        partLabel: 'Grouted Baseplate & Skid',
        basePos: [0, -1.5, 0],
        explodeOffset: [0, -0.4, 0],
        dismantleGroup: 'core',
      },
    );

    // Animated references
    let spinningShaftGroup: THREE.Group | null = null;
    let crankAngle = 0;
    let recipPiston: THREE.Mesh | null = null;
    let recipCrosshead: THREE.Mesh | null = null;
    let recipConRod: THREE.Mesh | null = null;
    let recipCrankWeb: THREE.Group | null = null;
    let suctionValveDisc: THREE.Mesh | null = null;
    let dischargeValveDisc: THREE.Mesh | null = null;
    const flowParticles: THREE.Mesh[] = [];

    const addShaftGroup = (len: number, radius = 0.14) => {
      const g = new THREE.Group();
      const shaftGeom = new THREE.CylinderGeometry(radius, radius, len, 28);
      disposableGeometries.push(shaftGeom);
      const shaft = new THREE.Mesh(shaftGeom, mSteel);
      shaft.rotation.z = Math.PI / 2;
      shaft.userData = { partKey: 'rotor', partLabel: 'Main Alloy Steel Shaft' };
      g.add(shaft);
      assemblyGroup.add(g);
      return g;
    };

    if (category.id === 'overhung-pumps') {
      // Volute casing (left)
      addPart(
        new THREE.CylinderGeometry(1.15, 1.15, 0.95, 32, 1, false),
        mNavyCasing,
        {
          partKey: 'casing',
          partLabel: 'OH2 Volute Casing',
          basePos: [-1.85, 0.1, 0],
          explodeOffset: [-1.15, 0, 0],
          isCutawayShell: true,
          dismantleGroup: 'core',
        },
        [0, 0, Math.PI / 2],
      );
      // Suction nozzle & discharge flange
      addPart(
        new THREE.CylinderGeometry(0.42, 0.42, 0.75, 24),
        mNavyCasing,
        {
          partKey: 'casing',
          partLabel: 'End Suction Nozzle',
          basePos: [-2.65, 0.1, 0],
          explodeOffset: [-1.45, 0, 0],
          dismantleGroup: 'core',
        },
        [0, 0, Math.PI / 2],
      );
      addPart(
        new THREE.CylinderGeometry(0.32, 0.32, 0.95, 24),
        mNavyCasing,
        {
          partKey: 'casing',
          partLabel: 'Top Discharge Nozzle',
          basePos: [-1.85, 1.32, 0],
          explodeOffset: [-1.15, 0.45, 0],
          dismantleGroup: 'core',
        },
      );
      // Cantilevered Impeller & Wear Ring
      const impMesh = addPart(
        new THREE.CylinderGeometry(0.86, 0.76, 0.36, 12),
        mBronze,
        {
          partKey: 'impeller',
          partLabel: 'Cantilevered Impeller & Wear Ring',
          basePos: [-1.8, 0.1, 0],
          explodeOffset: [-0.35, 0, 0],
          dismantleGroup: 'rotor',
        },
        [0, 0, Math.PI / 2],
      );
      // Cartridge Mechanical Seal
      addPart(
        new THREE.CylinderGeometry(0.44, 0.44, 0.56, 28),
        mCrimsonSeal,
        {
          partKey: 'seal',
          partLabel: 'Cartridge Mechanical Seal (API Plan 11)',
          basePos: [-0.95, 0.1, 0],
          explodeOffset: [0.15, 0.45, 0],
          dismantleGroup: 'seal',
        },
        [0, 0, Math.PI / 2],
      );
      // Bearing bracket + DE Radial + NDE Angular Contact Pair
      addPart(
        new THREE.CylinderGeometry(0.56, 0.62, 1.6, 24),
        mDarkIron,
        {
          partKey: 'bearing',
          partLabel: 'Bearing Housing (DE + NDE Thrust Pair)',
          basePos: [0.35, 0.1, 0],
          explodeOffset: [0.55, 0, 0],
          isCutawayShell: true,
          dismantleGroup: 'bearing',
        },
        [0, 0, Math.PI / 2],
      );
      addPart(
        new THREE.TorusGeometry(0.32, 0.1, 14, 28),
        mTealBearing,
        {
          partKey: 'bearing',
          partLabel: '73xx BECBJ Back-to-Back NDE Pair',
          basePos: [0.92, 0.1, 0],
          explodeOffset: [0.85, 0.35, 0],
          dismantleGroup: 'bearing',
        },
        [0, Math.PI / 2, 0],
      );
      // Spacer Coupling + Driver stub
      addPart(
        new THREE.CylinderGeometry(0.28, 0.28, 0.82, 24),
        mSteel,
        {
          partKey: 'coupling',
          partLabel: 'Back-Pull-Out Spacer Coupling',
          basePos: [1.75, 0.1, 0],
          explodeOffset: [1.15, 0.45, 0],
          dismantleGroup: 'coupling',
        },
        [0, 0, Math.PI / 2],
      );
      addPart(
        new THREE.CylinderGeometry(0.85, 0.85, 1.35, 24),
        mNavyCasing,
        {
          partKey: 'coupling',
          partLabel: 'Electric Motor Driver',
          basePos: [2.85, 0.1, 0],
          explodeOffset: [1.45, 0, 0],
          dismantleGroup: 'core',
        },
        [0, 0, Math.PI / 2],
      );
      spinningShaftGroup = addShaftGroup(4.5, 0.13);
      spinningShaftGroup.position.set(0.05, 0.1, 0);
      spinningShaftGroup.attach(impMesh);
    } else if (category.id === 'between-bearing-pumps') {
      // Axially Split Lower & Upper Casing
      addPart(
        new THREE.BoxGeometry(2.8, 0.9, 1.75),
        mNavyCasing,
        {
          partKey: 'casing',
          partLabel: 'BB Lower Split Casing',
          basePos: [0, -0.35, 0],
          explodeOffset: [0, -0.25, 0],
          dismantleGroup: 'core',
        },
      );
      addPart(
        new THREE.BoxGeometry(2.8, 0.9, 1.75),
        mNavyCasing,
        {
          partKey: 'casing',
          partLabel: 'BB Upper Half Cover (Vertical Lift)',
          basePos: [0, 0.56, 0],
          explodeOffset: [0, 1.45, 0],
          isCutawayShell: true,
          dismantleGroup: 'cover',
        },
      );
      // Multi-stage opposed impellers & balance drum
      spinningShaftGroup = addShaftGroup(6.2, 0.14);
      spinningShaftGroup.position.set(0, 0.1, 0);
      [-0.85, -0.28, 0.28, 0.85].forEach((xPos, idx) => {
        const m = addPart(
          new THREE.CylinderGeometry(0.56, 0.52, 0.24, 14),
          mBronze,
          {
            partKey: 'rotor',
            partLabel: `Stage ${idx + 1} Impeller`,
            basePos: [xPos, 0.1, 0],
            explodeOffset: [xPos * 0.25, 0.25, 0],
            dismantleGroup: 'rotor',
          },
          [0, 0, Math.PI / 2],
        );
        spinningShaftGroup!.attach(m);
      });
      // Dual DE & NDE Seal Chambers
      [-1.75, 1.75].forEach((xPos, i) => {
        addPart(
          new THREE.CylinderGeometry(0.36, 0.36, 0.44, 24),
          mCrimsonSeal,
          {
            partKey: 'seals',
            partLabel: i === 0 ? 'NDE Cartridge Seal' : 'DE Cartridge Seal',
            basePos: [xPos, 0.1, 0],
            explodeOffset: [xPos * 0.35, 0.35, 0],
            dismantleGroup: 'seal',
          },
          [0, 0, Math.PI / 2],
        );
      });
      // Dual Outboard & Inboard Bearing Housings
      [-2.5, 2.5].forEach((xPos, i) => {
        addPart(
          new THREE.BoxGeometry(0.85, 0.95, 0.95),
          mTealBearing,
          {
            partKey: 'bearings',
            partLabel: i === 0 ? 'Outboard Thrust Bearing Housing' : 'Inboard Radial Bearing Housing',
            basePos: [xPos, 0.1, 0],
            explodeOffset: [xPos * 0.4, 0, 0],
            isCutawayShell: true,
            dismantleGroup: 'bearing',
          },
        );
      });
    } else if (category.id === 'reciprocating-compressors') {
      // Cylinder + Liner + Water Jacket (Right side)
      addPart(
        new THREE.CylinderGeometry(1.12, 1.12, 2.25, 32),
        mNavyCasing,
        {
          partKey: 'cylinder',
          partLabel: 'Water-Cooled Cylinder Body & Liner',
          basePos: [1.85, 0.25, 0],
          explodeOffset: [0.9, 0.2, 0],
          isCutawayShell: true,
          dismantleGroup: 'core',
        },
        [0, 0, Math.PI / 2],
      );
      addPart(
        new THREE.CylinderGeometry(1.16, 1.16, 0.24, 32),
        mDarkIron,
        {
          partKey: 'cylinder',
          partLabel: 'Cylinder Head End Cover',
          basePos: [3.08, 0.25, 0],
          explodeOffset: [1.75, 0.2, 0],
          dismantleGroup: 'cover',
        },
        [0, 0, Math.PI / 2],
      );
      // Suction (top) & Discharge (bottom) Valve Assemblies
      addPart(
        new THREE.CylinderGeometry(0.36, 0.36, 0.56, 20),
        mBronze,
        {
          partKey: 'valve',
          partLabel: 'Suction Valve Cage (Top Pocket)',
          basePos: [2.25, 1.38, 0],
          explodeOffset: [0.9, 0.95, 0],
          dismantleGroup: 'cover',
        },
      );
      suctionValveDisc = addPart(
        new THREE.CylinderGeometry(0.3, 0.3, 0.08, 20),
        mTealBearing,
        {
          partKey: 'valve',
          partLabel: 'Suction Valve Plate & Springs',
          basePos: [2.25, 1.12, 0],
          explodeOffset: [0.9, 0.7, 0],
          dismantleGroup: 'cover',
        },
      );
      addPart(
        new THREE.CylinderGeometry(0.36, 0.36, 0.56, 20),
        mCrimsonSeal,
        {
          partKey: 'valve',
          partLabel: 'Discharge Valve Cage (Bottom Pocket)',
          basePos: [2.25, -0.88, 0],
          explodeOffset: [0.9, -0.75, 0],
          dismantleGroup: 'cover',
        },
      );
      dischargeValveDisc = addPart(
        new THREE.CylinderGeometry(0.3, 0.3, 0.08, 20),
        mInsulation,
        {
          partKey: 'valve',
          partLabel: 'Discharge Valve Plate & Guard',
          basePos: [2.25, -0.62, 0],
          explodeOffset: [0.9, -0.5, 0],
          dismantleGroup: 'cover',
        },
      );
      // Piston + Rider Rings + Piston Rod
      recipPiston = addPart(
        new THREE.CylinderGeometry(0.84, 0.84, 0.62, 28),
        mSteel,
        {
          partKey: 'piston',
          partLabel: 'Compressor Piston & Rider Bands',
          basePos: [1.85, 0.25, 0],
          explodeOffset: [0.45, 0.55, 0],
          dismantleGroup: 'rotor',
        },
        [0, 0, Math.PI / 2],
      );
      // Segmented Rod Packing Assembly + Distance Piece
      addPart(
        new THREE.CylinderGeometry(0.38, 0.38, 0.72, 24),
        mCrimsonSeal,
        {
          partKey: 'packing',
          partLabel: 'Segmented PTFE Rod Packing Cups',
          basePos: [0.45, 0.25, 0],
          explodeOffset: [0.15, 0.8, 0],
          dismantleGroup: 'seal',
        },
        [0, 0, Math.PI / 2],
      );
      // Crosshead + Connecting Rod + Crankcase
      addPart(
        new THREE.BoxGeometry(2.7, 1.7, 2.0),
        mDarkIron,
        {
          partKey: 'crankcase',
          partLabel: 'Crankcase Frame & Distance Piece',
          basePos: [-1.75, 0.05, 0],
          explodeOffset: [-0.95, 0, 0],
          isCutawayShell: true,
          dismantleGroup: 'core',
        },
      );
      recipCrosshead = addPart(
        new THREE.BoxGeometry(0.62, 0.52, 0.58),
        mBronze,
        {
          partKey: 'crankcase',
          partLabel: 'Crosshead & Guide Shoes',
          basePos: [-0.75, 0.25, 0],
          explodeOffset: [-0.25, 0.45, 0],
          dismantleGroup: 'rotor',
        },
      );
      recipConRod = addPart(
        new THREE.BoxGeometry(1.35, 0.18, 0.18),
        mSteel,
        {
          partKey: 'crankcase',
          partLabel: 'Forged Connecting Rod',
          basePos: [-1.65, 0.25, 0],
          explodeOffset: [-0.65, 0.3, 0],
          dismantleGroup: 'rotor',
        },
      );
      recipCrankWeb = new THREE.Group();
      recipCrankWeb.position.set(-2.35, 0.25, 0);
      const crankDiscGeom = new THREE.CylinderGeometry(0.65, 0.65, 0.26, 24);
      disposableGeometries.push(crankDiscGeom);
      const crankDisc = new THREE.Mesh(crankDiscGeom, mSteel);
      crankDisc.rotation.x = Math.PI / 2;
      crankDisc.userData = { partKey: 'crankcase', partLabel: 'Crankshaft Throw' };
      recipCrankWeb.add(crankDisc);
      assemblyGroup.add(recipCrankWeb);
    } else if (category.id === 'centrifugal-compressors') {
      // High-speed Barrel / Split Compressor Casing
      addPart(
        new THREE.CylinderGeometry(1.32, 1.32, 2.65, 32),
        mNavyCasing,
        {
          partKey: 'casing',
          partLabel: 'API 617 Barrel Casing & Diaphragms',
          basePos: [0.35, 0.15, 0],
          explodeOffset: [0.25, 0.8, 0],
          isCutawayShell: true,
          dismantleGroup: 'cover',
        },
        [0, 0, Math.PI / 2],
      );
      spinningShaftGroup = addShaftGroup(6.4, 0.15);
      spinningShaftGroup.position.set(0, 0.15, 0);
      [-0.55, 0.05, 0.65, 1.15].forEach((xPos, idx) => {
        const m = addPart(
          new THREE.CylinderGeometry(0.74 - idx * 0.05, 0.68 - idx * 0.04, 0.25, 18),
          idx === 3 ? mBronze : mSteel,
          {
            partKey: 'rotor',
            partLabel: idx === 3 ? 'Balance Piston Labyrinth Drum' : `Stage ${idx + 1} Shrouded Impeller`,
            basePos: [xPos, 0.15, 0],
            explodeOffset: [xPos * 0.3, 0.1, 0],
            dismantleGroup: 'rotor',
          },
          [0, 0, Math.PI / 2],
        );
        spinningShaftGroup!.attach(m);
      });
      // Dry Gas Seal Cartridges
      [-1.15, 1.75].forEach((xPos) => {
        addPart(
          new THREE.CylinderGeometry(0.42, 0.42, 0.46, 26),
          mCrimsonSeal,
          {
            partKey: 'dgs',
            partLabel: 'Non-Contact Dry Gas Seal Cartridge',
            basePos: [xPos, 0.15, 0],
            explodeOffset: [xPos * 0.3, 0.55, 0],
            dismantleGroup: 'seal',
          },
          [0, 0, Math.PI / 2],
        );
      });
      // Tilting-Pad Bearings
      [-1.75, 2.35].forEach((xPos) => {
        addPart(
          new THREE.BoxGeometry(0.65, 0.9, 0.9),
          mTealBearing,
          {
            partKey: 'bearings',
            partLabel: 'Tilting-Pad Journal / Thrust Bearing + Probes',
            basePos: [xPos, 0.15, 0],
            explodeOffset: [xPos * 0.35, 0, 0],
            dismantleGroup: 'bearing',
          },
        );
      });
      // Step-up Gearbox
      addPart(
        new THREE.BoxGeometry(1.3, 1.45, 1.65),
        mDarkIron,
        {
          partKey: 'gearbox',
          partLabel: 'Double-Helical Speed Increasing Gearbox',
          basePos: [-2.8, 0.1, 0],
          explodeOffset: [-1.1, 0, 0],
          dismantleGroup: 'core',
        },
      );
    } else {
      // HT MOTORS or LT MOTORS
      const isHT = category.id === 'ht-motors';
      addPart(
        new THREE.CylinderGeometry(1.28, 1.28, 2.85, 28),
        mNavyCasing,
        {
          partKey: isHT ? 'stator' : 'flamepath',
          partLabel: isHT ? 'HT CACA Stator Frame & Cooler' : 'Ex-d Flameproof Ribbed Stator Frame',
          basePos: [0, 0.15, 0],
          explodeOffset: [0, 0.9, 0],
          isCutawayShell: true,
          dismantleGroup: 'cover',
        },
        [0, 0, Math.PI / 2],
      );
      addPart(
        new THREE.CylinderGeometry(1.06, 1.06, 2.1, 28, 1, true),
        mCopper,
        {
          partKey: 'stator',
          partLabel: isHT ? 'HV Form-Wound Stator Winding + Pt100 RTDs' : '415 V Random-Wound Copper Winding',
          basePos: [0, 0.15, 0],
          explodeOffset: [0, 0.25, 0],
          dismantleGroup: 'core',
        },
        [0, 0, Math.PI / 2],
      );
      spinningShaftGroup = addShaftGroup(4.9, 0.16);
      spinningShaftGroup.position.set(0, 0.15, 0);
      const rotorCore = addPart(
        new THREE.CylinderGeometry(0.84, 0.84, 1.85, 26),
        mSteel,
        {
          partKey: 'rotor',
          partLabel: 'Squirrel-Cage Rotor Core (Air-Gap Check)',
          basePos: [0, 0.15, 0],
          explodeOffset: [0.65, 0, 0],
          dismantleGroup: 'rotor',
        },
        [0, 0, Math.PI / 2],
      );
      spinningShaftGroup.attach(rotorCore);

      // End shields & Bearings (with NDE Insulation ring for HT)
      addPart(
        new THREE.CylinderGeometry(0.45, 0.45, 0.48, 24),
        isHT ? mTealBearing : mBronze,
        {
          partKey: isHT ? 'sleeve' : 'bearings',
          partLabel: isHT ? 'DE Sleeve / Oil-Ring Bearing' : 'DE Bearing (63xx C3 / NU)',
          basePos: [1.62, 0.15, 0],
          explodeOffset: [1.2, 0.25, 0],
          dismantleGroup: 'bearing',
        },
        [0, 0, Math.PI / 2],
      );
      addPart(
        new THREE.CylinderGeometry(0.5, 0.5, 0.5, 24),
        isHT ? mInsulation : mTealBearing,
        {
          partKey: isHT ? 'nde_ins' : 'bearings',
          partLabel: isHT ? 'NDE Insulated Bearing Housing (Anti-Fluting)' : 'NDE Bearing + Preload Wave Washer',
          basePos: [-1.62, 0.15, 0],
          explodeOffset: [-1.2, 0.25, 0],
          dismantleGroup: 'bearing',
        },
        [0, 0, Math.PI / 2],
      );
      // Terminal Box
      addPart(
        new THREE.BoxGeometry(0.75, 0.72, 0.68),
        mDarkIron,
        {
          partKey: isHT ? 'tbox' : 'flamepath',
          partLabel: isHT ? 'Phase-Segregated HV Terminal Box' : 'Ex-d Terminal Box & Spigot Joint',
          basePos: [0.4, 1.48, 0.45],
          explodeOffset: [0.4, 1.25, 0.45],
          dismantleGroup: 'cover',
        },
      );
      // Cooling Fan (for LT or CACA)
      const fanMesh = addPart(
        new THREE.CylinderGeometry(0.88, 0.88, 0.22, 10),
        mBronze,
        {
          partKey: isHT ? 'rotor' : 'cooling',
          partLabel: 'Bi-Directional Cooling Fan',
          basePos: [-2.12, 0.15, 0],
          explodeOffset: [-1.65, 0, 0],
          dismantleGroup: 'coupling',
        },
        [0, 0, Math.PI / 2],
      );
      spinningShaftGroup.attach(fanMesh);
    }

    // Add animated process flow / coolant / gas particles
    const particleMat = makeMat('#38bdf8', { metalness: 0.2, roughness: 0.2 });
    const particleGeom = new THREE.SphereGeometry(0.06, 10, 10);
    disposableGeometries.push(particleGeom);
    for (let i = 0; i < 10; i++) {
      const p = new THREE.Mesh(particleGeom, particleMat);
      p.position.set(-2.4 + i * 0.5, 0.15, 0.55);
      assemblyGroup.add(p);
      flowParticles.push(p);
    }

    // Raycasting for part click/hover
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let lastRayTime = 0;

    const handlePointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastRayTime < 65) return;
      lastRayTime = now;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(assemblyGroup.children, true);
      const hit = hits.find((h) => h.object.userData?.partKey);
      if (hit) {
        setHoveredPart({
          key: String(hit.object.userData.partKey),
          label: String(hit.object.userData.partLabel || hit.object.userData.partKey),
        });
        renderer.domElement.style.cursor = 'pointer';
      } else {
        setHoveredPart(null);
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const handleClick = (ev: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(assemblyGroup.children, true);
      const hit = hits.find((h) => h.object.userData?.partKey);
      if (hit && propsRef.current.onSelectPart) {
        propsRef.current.onSelectPart(String(hit.object.userData.partKey));
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('click', handleClick);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      width = Math.max(container.clientWidth, 320);
      height = Math.max(container.clientHeight, 360);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let labelTick = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const {
        viewMode: vm,
        stageOrder: stage,
        paused: isPaused,
        speed: spd,
        showLabels: labelsOn,
        selectedPartKey: selKey,
        animationModeId: animMode,
      } = propsRef.current;

      // Exploded / Dismantling stage factor
      // Chapters 5-8 (stageOrder 4..7) progressively open up cover, coupling, seal, bearing
      const isStageOpen = stage >= 4 && stage <= 7;
      const stageFrac =
        vm === 'exploded'
          ? 1
          : isStageOpen
            ? 0.42 + ((stage - 4) / 3) * 0.45
            : 0;

      trackedParts.forEach(({ obj, meta }) => {
        const groupScale =
          vm === 'exploded'
            ? 1
            : isStageOpen
              ? meta.dismantleGroup === 'cover' || meta.dismantleGroup === 'coupling'
                ? stageFrac
                : meta.dismantleGroup === 'seal' && stage >= 5
                  ? stageFrac * 0.9
                  : meta.dismantleGroup === 'bearing' && stage >= 6
                    ? stageFrac * 0.85
                    : 0
              : 0;

        // Emphasize active reciprocating sub-mode parts subtly
        const targetX = meta.basePos[0] + meta.explodeOffset[0] * groupScale;
        const targetY = meta.basePos[1] + meta.explodeOffset[1] * groupScale;
        const targetZ = meta.basePos[2] + meta.explodeOffset[2] * groupScale;

        obj.position.x += (targetX - obj.position.x) * 0.12;
        obj.position.y += (targetY - obj.position.y) * 0.12;
        obj.position.z += (targetZ - obj.position.z) * 0.12;

        // Cutaway translucency
        const mesh = obj as THREE.Mesh;
        if (mesh.material instanceof THREE.MeshStandardMaterial) {
          if (meta.isCutawayShell && (vm === 'cutaway' || (category.id === 'reciprocating-compressors' && animMode !== 'crankcase'))) {
            mesh.material.transparent = true;
            mesh.material.opacity = vm === 'cutaway' ? 0.3 : 0.44;
          } else if (meta.isCutawayShell) {
            mesh.material.transparent = false;
            mesh.material.opacity = 1;
          }
          // Highlight selected part
          if (selKey && meta.partKey === selKey) {
            mesh.material.emissive.set('#1e3a8a');
            mesh.material.emissiveIntensity = 0.55;
          } else {
            mesh.material.emissive.set('#000000');
            mesh.material.emissiveIntensity = 0;
          }
        }
      });

      if (!isPaused) {
        const effSpeed = spd * (vm === 'exploded' ? 0.45 : 1);
        if (spinningShaftGroup) {
          spinningShaftGroup.rotation.x += dt * 3.4 * effSpeed;
        }
        if (category.id === 'reciprocating-compressors') {
          crankAngle += dt * 2.6 * effSpeed;
          const stroke = Math.sin(crankAngle) * 0.42;
          if (recipPiston) {
            recipPiston.position.x = 1.85 + stroke;
          }
          if (recipCrosshead) {
            recipCrosshead.position.x = -0.75 + stroke;
          }
          if (recipConRod) {
            recipConRod.position.x = -1.55 + stroke * 0.5;
            recipConRod.rotation.z = Math.cos(crankAngle) * 0.18;
          }
          if (recipCrankWeb) {
            recipCrankWeb.rotation.z = -crankAngle;
          }
          // Valve lift synced to intake vs compression stroke
          const vel = Math.cos(crankAngle);
          if (suctionValveDisc) {
            suctionValveDisc.position.y = vel < 0 ? 0.98 : 1.12;
          }
          if (dischargeValveDisc) {
            dischargeValveDisc.position.y = vel > 0.35 ? -0.78 : -0.62;
          }
        }
        // Flow pulse animation
        flowParticles.forEach((p, idx) => {
          const phase = ((now * 0.0012 * spd + idx * 0.1) % 1);
          p.position.x = -2.4 + phase * 4.8;
          p.position.y = 0.15 + Math.sin(phase * Math.PI * 2) * 0.18;
          p.visible = vm !== 'exploded';
        });
      }

      controls.update();
      renderer.render(scene, camera);

      // Update projected labels at ~12Hz to avoid React thrash
      labelTick += dt;
      if (labelsOn && labelTick > 0.08) {
        labelTick = 0;
        const projected = category.partHotspots.map((hp) => {
          const found = trackedParts.find((t) => t.meta.partKey === hp.key);
          const worldPos = new THREE.Vector3();
          if (found) {
            found.obj.getWorldPosition(worldPos);
          }
          worldPos.y += 0.55;
          const ndc = worldPos.project(camera);
          const x = ((ndc.x + 1) / 2) * width;
          const y = ((-ndc.y + 1) / 2) * height;
          const visible =
            ndc.z < 1 && x >= 50 && x <= width - 50 && y >= 28 && y <= height - 36;
          return { key: hp.key, label: hp.label, x, y, visible };
        });
        setLabelCoords(projected);
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('click', handleClick);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      controls.dispose();
      envTarget.dispose();
      disposableGeometries.forEach((g) => g.dispose());
      disposableMaterials.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [category, animationModeId]);

  if (fallbackMode) {
    return (
      <div className="relative h-[380px] w-full overflow-hidden rounded-lg border border-slate-700 bg-[#080F1A] p-4 text-slate-200">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-mono font-semibold text-sky-400">
            INTERACTIVE 2D/CAD SCHEMATIC VIEWPORT · {category.shortTitle.toUpperCase()}
          </span>
          <span className="text-slate-400">
            Mode: {viewMode.toUpperCase()} · Stage {stageOrder + 1}/12
          </span>
        </div>
        <svg viewBox="0 0 800 320" className="h-[290px] w-full">
          <defs>
            <pattern id="techGrid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#162840" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="800" height="320" fill="url(#techGrid)" />
          <rect x="70" y="245" width="660" height="22" rx="3" fill="#334155" stroke="#64748b" />
          <line x1="90" y1="150" x2="710" y2="150" stroke="#94a3b8" strokeWidth="10" strokeDasharray={viewMode === 'cutaway' ? '10 4' : undefined} />
          {category.partHotspots.map((hp, i) => {
            const cx = 150 + i * 125;
            const cy = 150 + (viewMode === 'exploded' ? (i % 2 === 0 ? -24 : 24) : 0);
            const active = selectedPartKey === hp.key;
            return (
              <g
                key={hp.key}
                className="cursor-pointer"
                onClick={() => onSelectPart?.(hp.key)}
              >
                <rect
                  x={cx - 42}
                  y={cy - 44}
                  width="84"
                  height="88"
                  rx="6"
                  fill={active ? '#1d4ed8' : '#0f2744'}
                  stroke={active ? '#f59e0b' : '#38bdf8'}
                  strokeWidth={active ? 3 : 1.5}
                  fillOpacity={viewMode === 'cutaway' ? 0.55 : 0.9}
                />
                <text x={cx} y={cy + 66} textAnchor="middle" fill="#e2e8f0" fontSize="11" fontFamily="monospace">
                  {hp.label.split(' ').slice(0, 2).join(' ')}
                </text>
              </g>
            );
          })}
        </svg>
        <p className="text-[11px] text-slate-400">
          Hardware WebGL unavailable — interactive schematic active. Click any component block to inspect clearance &amp; overhaul notes.
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-[380px] w-full overflow-hidden rounded-lg border border-slate-700 bg-[#080F1A]">
      <div ref={hostRef} className="h-full w-full" />

      {showLabels &&
        labelCoords
          .filter((l) => l.visible)
          .map((l) => (
            <button
              key={l.key}
              type="button"
              onClick={() => onSelectPart?.(l.key)}
              style={{ left: `${l.x}px`, top: `${l.y}px` }}
              className={`-translate-x-1/2 -translate-y-1/2 absolute rounded border px-2 py-0.5 text-[10px] font-semibold shadow transition ${
                selectedPartKey === l.key
                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                  : 'border-sky-400/70 bg-slate-900/90 text-sky-100 hover:bg-sky-800'
              }`}
            >
              {l.label.split('(')[0].trim()}
            </button>
          ))}

      <div className="pointer-events-none absolute left-3 top-3 rounded border border-slate-700 bg-slate-900/85 px-2.5 py-1 text-[11px] font-mono text-sky-300">
        {category.shortTitle.toUpperCase()} · {viewMode.toUpperCase()} · STAGE {stageOrder + 1}/12
        {category.id === 'reciprocating-compressors' && ` · ${animationModeId.toUpperCase()}`}
      </div>

      {hoveredPart && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded border border-amber-400/60 bg-slate-950/90 px-3 py-1.5 text-xs text-amber-200">
          Inspect Part: <span className="font-semibold text-white">{hoveredPart.label}</span> (click to highlight)
        </div>
      )}

      <div className="pointer-events-none absolute bottom-3 right-3 rounded bg-slate-950/75 px-2.5 py-1 text-[10px] text-slate-300">
        Drag to orbit · Scroll to zoom · Click component to inspect
      </div>
    </div>
  );
};
