import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Crosshair,
  Layers,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import type { Machine3DPreset, RotaryEquipmentRecord } from '../types/rotary';

export type HotspotKey =
  | 'driven-de'
  | 'driven-nde'
  | 'driver-de'
  | 'driver-nde'
  | 'rotor-impeller'
  | 'seal-coupling'
  | 'motor-frame';

interface HotspotDetail {
  id: HotspotKey;
  shortLabel: string;
  title: string;
  specPrimary: string;
  specSecondary: string;
  maintenanceNote: string;
}

interface ExplodablePart {
  object: THREE.Object3D;
  home: THREE.Vector3;
  explodeOffset: THREE.Vector3;
}

interface Rotary3DStudioViewportProps {
  record?: RotaryEquipmentRecord | null;
  presetOverride?: Machine3DPreset;
  titleOverride?: string;
  heightClass?: string;
  initialExploded?: boolean;
}

function displayOrDash(val?: string | null): string {
  if (!val) return '—';
  const t = val.trim();
  if (!t || /^[-_.]+$/.test(t)) return '—';
  return t;
}

export function Rotary3DStudioViewport({
  record,
  presetOverride,
  titleOverride,
  heightClass = 'h-[420px] sm:h-[480px] lg:h-[520px]',
  initialExploded = false,
}: Rotary3DStudioViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [isRotating, setIsRotating] = useState(true);
  const [isExploded, setIsExploded] = useState(initialExploded);
  const [cameraPreset, setCameraPreset] = useState<'iso' | 'drive' | 'bearing'>('iso');
  const [resetSignal, setResetSignal] = useState(0);
  const [activeHotspot, setActiveHotspot] = useState<HotspotKey | null>(null);
  const [hoveredHotspot, setHoveredHotspot] = useState<HotspotKey | null>(null);
  const [hudExpanded, setHudExpanded] = useState(true);

  const isRotatingRef = useRef(isRotating);
  isRotatingRef.current = isRotating;
  const isExplodedRef = useRef(isExploded);
  isExplodedRef.current = isExploded;
  const activeHotspotRef = useRef(activeHotspot);
  activeHotspotRef.current = activeHotspot;

  const activePreset: Machine3DPreset =
    presetOverride ?? record?.preset3d ?? 'centrifugal-pump';

  const rpmValue = record?.rpmNumeric ?? 1480;
  // Scale angular velocity visually proportional to equipment RPM (clamped smoothly for human inspection)
  const angularSpeed = useMemo(() => {
    const normalized = Math.max(300, Math.min(6000, rpmValue)) / 1480;
    return 1.25 * Math.pow(normalized, 0.72);
  }, [rpmValue]);
  const angularSpeedRef = useRef(angularSpeed);
  angularSpeedRef.current = angularSpeed;

  const hotspotCatalog = useMemo<Record<HotspotKey, HotspotDetail>>(() => {
    return {
      'driven-de': {
        id: 'driven-de',
        shortLabel: 'Driven DE',
        title: 'Driven Equipment — Drive End (DE) Bearing',
        specPrimary: displayOrDash(record?.drnBrgDe),
        specSecondary: record ? `Equipment: ${record.eqptNo}` : 'Radial / Load-End Bearing',
        maintenanceNote:
          'Verify oil ring immersion / grease condition, bearing housing vibration (mm/s RMS), and skin temperature <= 80°C.',
      },
      'driven-nde': {
        id: 'driven-nde',
        shortLabel: 'Driven NDE',
        title: 'Driven Equipment — Non-Drive End (NDE) Bearing',
        specPrimary: displayOrDash(record?.drnBrgNde),
        specSecondary: record ? `Model: ${displayOrDash(record.model)}` : 'Thrust / Locating Bearing',
        maintenanceNote:
          'Axial thrust locating assembly. Check end-play clearance, oil mist/slinger lubrication, and back-to-back angular contact orientation.',
      },
      'seal-coupling': {
        id: 'seal-coupling',
        shortLabel: 'Seal / Coupling',
        title: 'Mechanical Seal Cartridge & Spacer Coupling',
        specPrimary:
          activePreset === 'pd-pump'
            ? 'Gland Packing / Lip Seal Assembly'
            : activePreset === 'compressor-blower'
              ? 'Dry Gas / Oil Film Seal & Gear Coupling'
              : 'API 682 Cartridge Seal & Spacer Coupling',
        specSecondary: record ? `Service: ${displayOrDash(record.service)}` : 'Torque Transmission & Containment',
        maintenanceNote:
          'Verify API 682 flush circulation, spacer coupling disc-pack condition, and dial-indicator shaft alignment <= 0.05 mm.',
      },
      'rotor-impeller': {
        id: 'rotor-impeller',
        shortLabel: 'Rotor / Impeller',
        title:
          activePreset === 'fin-fan-air-cooler'
            ? 'Axial Fan Hub & Blades'
            : activePreset === 'agitator-mixer'
              ? 'Agitator Shaft & Impeller'
              : activePreset === 'gearbox-reducer'
                ? 'Helical Pinion & Bull Gear'
                : 'Impeller / Rotor Hydraulic Core',
        specPrimary: displayOrDash(record?.model),
        specSecondary: record ? `OEM: ${displayOrDash(record.make)}` : 'Dynamic Balanced Rotor',
        maintenanceNote:
          'Check dynamic balance, wear-ring clearance, cavitation pitting, or blade pitch uniformity during turnaround PM.',
      },
      'driver-de': {
        id: 'driver-de',
        shortLabel: 'Driver DE',
        title: 'Driver Motor / Turbine — Drive End (DE) Bearing',
        specPrimary: displayOrDash(record?.driverBrgDe),
        specSecondary: record ? `Motor Mfg: ${displayOrDash(record.motorMfg)}` : 'Drive End Support',
        maintenanceNote:
          'Inspect DE bearing grease relief port, insulated bearing sleeve (if VFD/HV > 3.3kV), and shaft grounding brush.',
      },
      'driver-nde': {
        id: 'driver-nde',
        shortLabel: 'Driver NDE',
        title: 'Driver Motor / Turbine — Non-Drive End (NDE) Bearing',
        specPrimary: displayOrDash(record?.driverBrgNde),
        specSecondary: record ? `Frame: ${displayOrDash(record.frame)}` : 'Outboard Support',
        maintenanceNote:
          'Check cooling cowl airflow, NDE bearing acoustic noise, and motor DE/NDE bearing greasing schedule.',
      },
      'motor-frame': {
        id: 'motor-frame',
        shortLabel: 'Motor / Drive',
        title:
          activePreset === 'steam-turbine'
            ? 'Steam Turbine Casing & Governor'
            : 'Driver Motor Frame & Electrical Rating',
        specPrimary: record
          ? `${displayOrDash(record.motorMfg)} · ${displayOrDash(record.frame)}`
          : 'Flameproof TEFC Drive',
        specSecondary: record
          ? `${displayOrDash(record.kwHp)} kW(HP) · ${displayOrDash(record.volts)} V · ${displayOrDash(record.speed)}`
          : '415V / 3.3kV / 6.6kV Industrial Drive',
        maintenanceNote:
          'Verify winding RTDs, terminal box flameproof integrity (Ex d), baseplate hold-down bolts, and phase current balance.',
      },
    };
  }, [record, activePreset]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 460;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /swiftshader|llvmpipe|software/i.test(rendererStr);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070e18);
    scene.fog = new THREE.FogExp2(0x070e18, 0.032);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(4.8, 2.75, 5.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.1;
    controls.maxDistance = 12.5;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(0, 0.55, 0);

    // Subtle dark engineering floor & grid
    const grid = new THREE.GridHelper(16, 32, 0x1e3a5f, 0x102036);
    grid.position.y = -0.52;
    scene.add(grid);

    const floorGeo = new THREE.PlaneGeometry(18, 18);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x091320,
      roughness: 0.88,
      metalness: 0.15,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.53;
    floor.receiveShadow = true;
    scene.add(floor);

    // Three-point engineering studio lighting
    const hemi = new THREE.HemisphereLight(0xcbe2ff, 0x0b1628, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(5.5, 8.5, 5.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.05);
    rimLight.position.set(-5.5, 3.2, -4.5);
    scene.add(rimLight);

    const redAccentLight = new THREE.PointLight(0xd51920, 0.75, 11);
    redAccentLight.position.set(-1.5, 1.8, 3.2);
    scene.add(redAccentLight);

    // Shared industrial PBR materials
    const skidMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.52,
      metalness: 0.75,
    });
    const casingBlueMat = new THREE.MeshStandardMaterial({
      color: 0x0f4c81,
      roughness: 0.34,
      metalness: 0.68,
    });
    const casingSplitMat = new THREE.MeshStandardMaterial({
      color: 0x155e9c,
      roughness: 0.32,
      metalness: 0.72,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xcfd8e3,
      roughness: 0.2,
      metalness: 0.92,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd99b26,
      roughness: 0.28,
      metalness: 0.88,
    });
    const motorMat = new THREE.MeshStandardMaterial({
      color: 0x26466d,
      roughness: 0.42,
      metalness: 0.58,
    });
    const hpclRedMat = new THREE.MeshStandardMaterial({
      color: 0xd51920,
      roughness: 0.35,
      metalness: 0.45,
    });
    const bearingRingMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.18,
      metalness: 0.95,
    });

    const machineRoot = new THREE.Group();
    scene.add(machineRoot);

    const explodables: ExplodablePart[] = [];
    const rotatingXShafts: THREE.Object3D[] = [];
    const rotatingYShafts: THREE.Object3D[] = [];
    const hotspotMeshes: THREE.Mesh[] = [];
    const hotspotOriginalEmissive = new Map<THREE.Mesh, THREE.Color>();

    const registerExplode = (object: THREE.Object3D, offset: THREE.Vector3) => {
      explodables.push({
        object,
        home: object.position.clone(),
        explodeOffset: offset,
      });
    };

    const tagHotspot = (obj: THREE.Object3D, id: HotspotKey) => {
      obj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.userData.hotspotId = id;
          hotspotMeshes.push(mesh);
          const mat = mesh.material as THREE.MeshStandardMaterial;
          if (mat && mat.emissive) {
            // Clone material per hotspot group so highlight doesn't bleed across unpicked parts
            const cloned = mat.clone();
            mesh.material = cloned;
            hotspotOriginalEmissive.set(mesh, cloned.emissive.clone());
          }
        }
      });
    };

    // Helper: realistic roller/ball bearing housing pod
    const createBearingPod = (
      radius: number,
      widthLen: number,
      hotspotId: HotspotKey,
      axis: 'x' | 'y' = 'x',
    ) => {
      const pod = new THREE.Group();
      const housingGeo = new THREE.CylinderGeometry(radius, radius, widthLen, 24);
      const housing = new THREE.Mesh(housingGeo, casingSplitMat.clone());
      housing.castShadow = true;
      if (axis === 'x') housing.rotation.z = Math.PI / 2;
      pod.add(housing);

      const raceGeo = new THREE.TorusGeometry(radius * 0.72, radius * 0.14, 12, 24);
      const race = new THREE.Mesh(raceGeo, bearingRingMat.clone());
      if (axis === 'x') race.rotation.y = Math.PI / 2;
      else race.rotation.x = Math.PI / 2;
      race.position[axis === 'x' ? 'x' : 'y'] = widthLen * 0.42;
      pod.add(race);

      // Oil sight glass / lube nipple indicator
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, radius * 0.4, 12),
        brassMat.clone(),
      );
      cap.position.set(0, radius * 0.95, 0);
      pod.add(cap);

      tagHotspot(pod, hotspotId);
      return pod;
    };

    // Helper: TEFC Industrial Electric Motor
    const createElectricMotor = (
      bodyRadius: number,
      bodyLen: number,
      posX: number,
      posY: number,
    ) => {
      const motorGroup = new THREE.Group();
      motorGroup.position.set(posX, posY, 0);

      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(bodyRadius, bodyRadius, bodyLen, 28),
        motorMat.clone(),
      );
      body.rotation.z = Math.PI / 2;
      body.castShadow = true;
      motorGroup.add(body);

      // Cooling ribs
      for (let i = -3; i <= 3; i++) {
        const fin = new THREE.Mesh(
          new THREE.CylinderGeometry(bodyRadius * 1.07, bodyRadius * 1.07, 0.04, 24),
          motorMat.clone(),
        );
        fin.rotation.z = Math.PI / 2;
        fin.position.x = i * (bodyLen * 0.1);
        motorGroup.add(fin);
      }

      // Terminal box on top
      const tbox = new THREE.Mesh(
        new THREE.BoxGeometry(bodyRadius * 0.65, bodyRadius * 0.48, bodyRadius * 0.65),
        hpclRedMat.clone(),
      );
      tbox.position.set(-bodyLen * 0.1, bodyRadius * 1.05, 0);
      tbox.castShadow = true;
      motorGroup.add(tbox);

      // Mounting feet
      const footGeo = new THREE.BoxGeometry(bodyLen * 0.78, 0.12, bodyRadius * 1.5);
      const foot = new THREE.Mesh(footGeo, skidMat);
      foot.position.y = -bodyRadius * 0.96;
      motorGroup.add(foot);

      tagHotspot(motorGroup, 'motor-frame');
      registerExplode(motorGroup, new THREE.Vector3(0.55, 0.12, 0));

      // Driver DE & NDE bearing caps
      const drvDe = createBearingPod(bodyRadius * 0.56, 0.22, 'driver-de', 'x');
      drvDe.position.set(-bodyLen * 0.55, 0, 0);
      motorGroup.add(drvDe);

      const drvNde = createBearingPod(bodyRadius * 0.54, 0.24, 'driver-nde', 'x');
      drvNde.position.set(bodyLen * 0.56, 0, 0);
      motorGroup.add(drvNde);

      // NDE fan cowl
      const cowl = new THREE.Mesh(
        new THREE.CylinderGeometry(bodyRadius * 0.94, bodyRadius * 0.88, 0.28, 24),
        skidMat,
      );
      cowl.rotation.z = Math.PI / 2;
      cowl.position.set(bodyLen * 0.62, 0, 0);
      motorGroup.add(cowl);

      return motorGroup;
    };

    // Common heavy fabricated steel skid baseplate
    const baseSkid = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.24, 2.0), skidMat);
    baseSkid.position.set(0, -0.36, 0);
    baseSkid.receiveShadow = true;
    baseSkid.castShadow = true;
    machineRoot.add(baseSkid);

    // Subtle HPCL Red safety stripe along skid edge
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.82, 0.04, 2.02), hpclRedMat);
    stripe.position.set(0, -0.26, 0);
    machineRoot.add(stripe);

    if (activePreset === 'centrifugal-pump' || activePreset === 'pd-pump') {
      const centerY = 0.65;

      // Pump Volute / Positive Displacement Chamber
      const pumpGroup = new THREE.Group();
      pumpGroup.position.set(-1.35, centerY, 0);

      const volute = new THREE.Mesh(
        activePreset === 'pd-pump'
          ? new THREE.BoxGeometry(0.95, 0.95, 0.85)
          : new THREE.CylinderGeometry(0.68, 0.68, 0.52, 28),
        casingBlueMat.clone(),
      );
      if (activePreset === 'centrifugal-pump') volute.rotation.z = Math.PI / 2;
      volute.castShadow = true;
      pumpGroup.add(volute);

      // Suction Nozzle (Front/End) + Discharge Nozzle (Top)
      const suction = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.6, 20),
        casingSplitMat.clone(),
      );
      suction.rotation.z = Math.PI / 2;
      suction.position.set(-0.48, 0, 0);
      pumpGroup.add(suction);

      const suctionFlange = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.36, 0.07, 24),
        steelMat,
      );
      suctionFlange.rotation.z = Math.PI / 2;
      suctionFlange.position.set(-0.76, 0, 0);
      pumpGroup.add(suctionFlange);

      const discharge = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.2, 0.62, 20),
        casingSplitMat.clone(),
      );
      discharge.position.set(0, 0.68, 0);
      pumpGroup.add(discharge);

      const dischargeFlange = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.07, 24),
        steelMat,
      );
      dischargeFlange.position.set(0, 0.98, 0);
      pumpGroup.add(dischargeFlange);

      // Internal Impeller Rotor
      const impellerGroup = new THREE.Group();
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 0.14, 24),
        steelMat.clone(),
      );
      hub.rotation.z = Math.PI / 2;
      impellerGroup.add(hub);
      for (let b = 0; b < 6; b++) {
        const vane = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.42, 0.05),
          brassMat.clone(),
        );
        const angle = (b / 6) * Math.PI * 2;
        vane.position.set(0, Math.cos(angle) * 0.24, Math.sin(angle) * 0.24);
        vane.rotation.x = angle;
        impellerGroup.add(vane);
      }
      impellerGroup.position.set(-1.35, centerY, 0);
      tagHotspot(impellerGroup, 'rotor-impeller');
      registerExplode(impellerGroup, new THREE.Vector3(-0.75, 0.45, 0));
      machineRoot.add(impellerGroup);
      rotatingXShafts.push(impellerGroup);

      tagHotspot(pumpGroup, 'rotor-impeller');
      registerExplode(pumpGroup, new THREE.Vector3(-0.85, 0, 0));
      machineRoot.add(pumpGroup);

      // Pedestal Support
      const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.62, 0.72), skidMat);
      pedestal.position.set(-0.78, 0.06, 0);
      machineRoot.add(pedestal);

      // Mechanical Seal Cartridge + Coupling Guard Zone
      const sealPod = new THREE.Group();
      sealPod.position.set(-0.75, centerY, 0);
      const sealGland = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 0.22, 20),
        hpclRedMat.clone(),
      );
      sealGland.rotation.z = Math.PI / 2;
      sealPod.add(sealGland);
      const flushPort = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 0.25, 10),
        brassMat.clone(),
      );
      flushPort.position.set(0, 0.26, 0.12);
      sealPod.add(flushPort);
      tagHotspot(sealPod, 'seal-coupling');
      registerExplode(sealPod, new THREE.Vector3(-0.32, 0.38, 0));
      machineRoot.add(sealPod);

      // Driven DE & NDE Bearing Housings
      const drnDe = createBearingPod(0.25, 0.28, 'driven-de', 'x');
      drnDe.position.set(-0.35, centerY, 0);
      registerExplode(drnDe, new THREE.Vector3(-0.15, 0.2, 0));
      machineRoot.add(drnDe);

      const drnNde = createBearingPod(0.25, 0.28, 'driven-nde', 'x');
      drnNde.position.set(-1.02, centerY, 0);
      registerExplode(drnNde, new THREE.Vector3(-0.5, 0.2, 0));
      machineRoot.add(drnNde);

      // Rotating Main Shaft + Spacer Coupling
      const shaftAssembly = new THREE.Group();
      shaftAssembly.position.set(-0.35, centerY, 0);
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.085, 2.35, 20),
        steelMat,
      );
      shaft.rotation.z = Math.PI / 2;
      shaftAssembly.add(shaft);

      const couplingGroup = new THREE.Group();
      couplingGroup.position.set(0.45, 0, 0);
      const hub1 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 20), steelMat);
      hub1.rotation.z = Math.PI / 2;
      hub1.position.x = -0.14;
      const hub2 = hub1.clone();
      hub2.position.x = 0.14;
      const spacer = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 16), brassMat);
      spacer.rotation.z = Math.PI / 2;
      couplingGroup.add(hub1, hub2, spacer);
      tagHotspot(couplingGroup, 'seal-coupling');
      shaftAssembly.add(couplingGroup);
      machineRoot.add(shaftAssembly);
      rotatingXShafts.push(shaftAssembly);

      // Electric Motor Driver
      const motor = createElectricMotor(0.58, 1.45, 1.18, centerY);
      machineRoot.add(motor);
    } else if (activePreset === 'compressor-blower' || activePreset === 'steam-turbine') {
      const centerY = 0.72;
      // Split barrel / multistage casing
      const lowerCasing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.76, 0.76, 1.55, 28, 1, false, 0, Math.PI),
        casingBlueMat.clone(),
      );
      lowerCasing.rotation.z = Math.PI / 2;
      lowerCasing.rotation.x = Math.PI / 2;
      lowerCasing.position.set(-1.15, centerY, 0);
      lowerCasing.castShadow = true;
      machineRoot.add(lowerCasing);

      const upperCasing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.78, 0.78, 1.55, 28, 1, false, 0, Math.PI),
        casingSplitMat.clone(),
      );
      upperCasing.rotation.z = Math.PI / 2;
      upperCasing.rotation.x = -Math.PI / 2;
      upperCasing.position.set(-1.15, centerY + 0.02, 0);
      upperCasing.castShadow = true;
      registerExplode(upperCasing, new THREE.Vector3(0, 0.95, 0));
      tagHotspot(upperCasing, 'rotor-impeller');
      machineRoot.add(upperCasing);

      // Suction & Discharge nozzles
      const nozzle1 = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.55, 20), steelMat);
      nozzle1.position.set(-1.55, centerY + 0.78, 0);
      registerExplode(nozzle1, new THREE.Vector3(0, 1.05, 0));
      machineRoot.add(nozzle1);

      const nozzle2 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.55, 20), steelMat);
      nozzle2.position.set(-0.75, centerY + 0.78, 0);
      registerExplode(nozzle2, new THREE.Vector3(0, 1.05, 0));
      machineRoot.add(nozzle2);

      // Multi-stage bladed rotor inside
      const rotorGroup = new THREE.Group();
      rotorGroup.position.set(-0.35, centerY, 0);
      const rotorShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.7, 20), steelMat);
      rotorShaft.rotation.z = Math.PI / 2;
      rotorGroup.add(rotorShaft);

      for (let stg = 0; stg < 4; stg++) {
        const disc = new THREE.Mesh(
          new THREE.CylinderGeometry(0.56 - stg * 0.04, 0.56 - stg * 0.04, 0.12, 24),
          brassMat.clone(),
        );
        disc.rotation.z = Math.PI / 2;
        disc.position.x = -1.2 + stg * 0.28;
        rotorGroup.add(disc);
      }
      tagHotspot(rotorGroup, 'rotor-impeller');
      machineRoot.add(rotorGroup);
      rotatingXShafts.push(rotorGroup);

      // Journal/Bearing Pods
      const drnDe = createBearingPod(0.28, 0.3, 'driven-de', 'x');
      drnDe.position.set(-0.22, centerY, 0);
      registerExplode(drnDe, new THREE.Vector3(0.05, 0.25, 0));
      machineRoot.add(drnDe);

      const drnNde = createBearingPod(0.28, 0.3, 'driven-nde', 'x');
      drnNde.position.set(-2.02, centerY, 0);
      registerExplode(drnNde, new THREE.Vector3(-0.35, 0.25, 0));
      machineRoot.add(drnNde);

      // Dry gas seal / carbon packing box
      const sealBox = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.22, 20), hpclRedMat.clone());
      sealBox.rotation.z = Math.PI / 2;
      sealBox.position.set(0.18, centerY, 0);
      tagHotspot(sealBox, 'seal-coupling');
      registerExplode(sealBox, new THREE.Vector3(0.15, 0.35, 0));
      machineRoot.add(sealBox);

      const motor = createElectricMotor(0.64, 1.55, 1.25, centerY);
      machineRoot.add(motor);
    } else if (activePreset === 'fin-fan-air-cooler') {
      // Plenum + Finned Tube Bundle
      const bundle = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.38, 1.8), casingBlueMat.clone());
      bundle.position.set(0, 1.45, 0);
      bundle.castShadow = true;
      registerExplode(bundle, new THREE.Vector3(0, 0.65, 0));
      machineRoot.add(bundle);

      // Fan Ring Shroud
      const shroud = new THREE.Mesh(
        new THREE.CylinderGeometry(1.12, 1.12, 0.32, 32, 1, true),
        casingSplitMat.clone(),
      );
      shroud.material.side = THREE.DoubleSide;
      shroud.position.set(0, 1.02, 0);
      registerExplode(shroud, new THREE.Vector3(0, 0.3, 0));
      machineRoot.add(shroud);

      // Vertical Axial Fan Hub & 6 Blades
      const fanRotor = new THREE.Group();
      fanRotor.position.set(0, 0.98, 0);
      const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.2, 24), steelMat);
      fanRotor.add(fanHub);
      for (let b = 0; b < 6; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.04, 0.18), brassMat.clone());
        const ang = (b / 6) * Math.PI * 2;
        blade.position.set(Math.cos(ang) * 0.56, 0, Math.sin(ang) * 0.56);
        blade.rotation.y = -ang;
        blade.rotation.x = 0.28;
        fanRotor.add(blade);
      }
      tagHotspot(fanRotor, 'rotor-impeller');
      registerExplode(fanRotor, new THREE.Vector3(0, 0.2, 0));
      machineRoot.add(fanRotor);
      rotatingYShafts.push(fanRotor);

      // Vertical Pillow-Block Bearings
      const drnDe = createBearingPod(0.22, 0.26, 'driven-de', 'y');
      drnDe.position.set(0, 0.68, 0);
      machineRoot.add(drnDe);

      const drnNde = createBearingPod(0.22, 0.26, 'driven-nde', 'y');
      drnNde.position.set(0, 0.24, 0);
      machineRoot.add(drnNde);

      // Right-angle Gearbox / Belt Drive + Horizontal Motor
      const gearbox = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.56, 0.72), hpclRedMat.clone());
      gearbox.position.set(0, 0.18, 0);
      tagHotspot(gearbox, 'seal-coupling');
      machineRoot.add(gearbox);

      const motor = createElectricMotor(0.45, 1.15, 1.45, 0.24);
      machineRoot.add(motor);
    } else if (activePreset === 'agitator-mixer') {
      // Tank Top Mounting Pedestal & Vertical Agitator
      const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.12, 28), steelMat);
      flange.position.set(0, 0.35, 0);
      machineRoot.add(flange);

      const gearbox = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.62, 0.78), casingBlueMat.clone());
      gearbox.position.set(0, 0.85, 0);
      tagHotspot(gearbox, 'seal-coupling');
      registerExplode(gearbox, new THREE.Vector3(0, 0.3, 0));
      machineRoot.add(gearbox);

      const drnDe = createBearingPod(0.24, 0.24, 'driven-de', 'y');
      drnDe.position.set(0, 0.52, 0);
      machineRoot.add(drnDe);
      const drnNde = createBearingPod(0.22, 0.24, 'driven-nde', 'y');
      drnNde.position.set(0, 1.22, 0);
      machineRoot.add(drnNde);

      // Vertical Agitator Shaft + Pitched Blade Turbine
      const agiRotor = new THREE.Group();
      agiRotor.position.set(0, 0.45, 0);
      const vShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.45, 18), steelMat);
      vShaft.position.y = -0.3;
      agiRotor.add(vShaft);
      for (let b = 0; b < 4; b++) {
        const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.04), brassMat.clone());
        const ang = (b / 4) * Math.PI * 2;
        paddle.position.set(Math.cos(ang) * 0.38, -0.78, Math.sin(ang) * 0.38);
        paddle.rotation.y = -ang;
        paddle.rotation.x = 0.55;
        agiRotor.add(paddle);
      }
      tagHotspot(agiRotor, 'rotor-impeller');
      machineRoot.add(agiRotor);
      rotatingYShafts.push(agiRotor);

      // Vertical Motor above gearbox
      const vMotor = createElectricMotor(0.42, 0.95, 0, 1.78);
      vMotor.rotation.z = Math.PI / 2;
      machineRoot.add(vMotor);
    } else if (activePreset === 'gearbox-reducer') {
      const centerY = 0.68;
      // Split Gearbox Housing
      const gbLower = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.7, 1.3), casingBlueMat.clone());
      gbLower.position.set(0, 0.35, 0);
      machineRoot.add(gbLower);
      const gbUpper = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.58, 1.3), casingSplitMat.clone());
      gbUpper.position.set(0, 0.98, 0);
      registerExplode(gbUpper, new THREE.Vector3(0, 0.72, 0));
      machineRoot.add(gbUpper);

      const bullGear = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.34, 28), brassMat.clone());
      bullGear.rotation.z = Math.PI / 2;
      bullGear.position.set(-0.25, centerY, 0.12);
      tagHotspot(bullGear, 'rotor-impeller');
      machineRoot.add(bullGear);
      rotatingXShafts.push(bullGear);

      const pinion = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.36, 20), steelMat.clone());
      pinion.rotation.z = Math.PI / 2;
      pinion.position.set(0.35, centerY, -0.2);
      machineRoot.add(pinion);
      rotatingXShafts.push(pinion);

      const drnDe = createBearingPod(0.24, 0.25, 'driven-de', 'x');
      drnDe.position.set(0.95, centerY, -0.2);
      machineRoot.add(drnDe);
      const drnNde = createBearingPod(0.26, 0.25, 'driven-nde', 'x');
      drnNde.position.set(-0.98, centerY, 0.12);
      machineRoot.add(drnNde);

      const coupling = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.25, 20), hpclRedMat.clone());
      coupling.rotation.z = Math.PI / 2;
      coupling.position.set(1.28, centerY, -0.2);
      tagHotspot(coupling, 'seal-coupling');
      machineRoot.add(coupling);
    } else {
      // soot-blower-damper
      const centerY = 0.75;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.28, 0.45), casingBlueMat.clone());
      beam.position.set(-0.2, centerY + 0.35, 0);
      machineRoot.add(beam);

      const lance = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.8, 18), steelMat.clone());
      lance.rotation.z = Math.PI / 2;
      lance.position.set(-0.4, centerY, 0);
      tagHotspot(lance, 'rotor-impeller');
      registerExplode(lance, new THREE.Vector3(-0.95, 0, 0));
      machineRoot.add(lance);
      rotatingXShafts.push(lance);

      const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.56, 0.65), hpclRedMat.clone());
      carriage.position.set(0.85, centerY, 0);
      tagHotspot(carriage, 'seal-coupling');
      machineRoot.add(carriage);

      const drnDe = createBearingPod(0.18, 0.22, 'driven-de', 'x');
      drnDe.position.set(0.35, centerY, 0);
      machineRoot.add(drnDe);

      const motor = createElectricMotor(0.32, 0.72, 1.65, centerY);
      machineRoot.add(motor);
    }

    // Raycaster for direct 3D part inspection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hotspotMeshes, false);
      if (hits.length > 0) {
        const id = hits[0].object.userData.hotspotId as HotspotKey;
        renderer.domElement.style.cursor = 'pointer';
        setHoveredHotspot(id);
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredHotspot(null);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (moved > 6) return; // drag orbit, not click
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hotspotMeshes, false);
      if (hits.length > 0) {
        const id = hits[0].object.userData.hotspotId as HotspotKey;
        setActiveHotspot((prev) => (prev === id ? null : id));
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Camera presets transition
    const desiredCamPos = new THREE.Vector3(4.8, 2.75, 5.4);
    const desiredTarget = new THREE.Vector3(0, 0.55, 0);
    if (cameraPreset === 'drive') {
      desiredCamPos.set(3.2, 1.55, 3.6);
      desiredTarget.set(0.45, 0.6, 0);
    } else if (cameraPreset === 'bearing') {
      desiredCamPos.set(-1.1, 1.65, 2.7);
      desiredTarget.set(-0.7, 0.65, 0);
    }
    camera.position.copy(desiredCamPos);
    controls.target.copy(desiredTarget);
    controls.update();

    let explodeFactor = isExplodedRef.current ? 1 : 0;
    let lastTime = performance.now();
    let rafId = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      // Damped explosion factor
      const targetExplode = isExplodedRef.current ? 1 : 0;
      explodeFactor = THREE.MathUtils.damp(explodeFactor, targetExplode, 6, dt);
      for (const part of explodables) {
        part.object.position.lerpVectors(
          part.home,
          part.home.clone().add(part.explodeOffset),
          explodeFactor,
        );
      }

      // Continuous shaft / rotor RPM motion
      if (isRotatingRef.current) {
        const deltaAngle = angularSpeedRef.current * dt * 2.2;
        for (const s of rotatingXShafts) s.rotation.x += deltaAngle;
        for (const s of rotatingYShafts) s.rotation.y += deltaAngle;
      }

      // Highlight selected / hovered hotspot subtly via emissive glow
      const selected = activeHotspotRef.current;
      for (const mesh of hotspotMeshes) {
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const orig = hotspotOriginalEmissive.get(mesh);
        if (!mat || !orig) continue;
        const id = mesh.userData.hotspotId as HotspotKey;
        if (id === selected) {
          mat.emissive.setHex(0x0ea5e9);
          mat.emissiveIntensity = 0.55;
        } else {
          mat.emissive.copy(orig);
          mat.emissiveIntensity = 0;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (
        isSoftwareGl &&
        typeof WebGL2RenderingContext !== 'undefined' &&
        gl instanceof WebGL2RenderingContext
      ) {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          gl.flush();
          gl.deleteSync(sync);
        }
      }
    };

    rafId = requestAnimationFrame(animate);

    const observer = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    observer.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      pmrem.dispose();
      envTexture.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material?.dispose();
          }
        }
      });
      renderer.dispose();
    };
  }, [activePreset, cameraPreset, resetSignal]);

  const activeDetail = activeHotspot ? hotspotCatalog[activeHotspot] : null;
  const hotspotButtons: HotspotKey[] = [
    'driven-de',
    'driven-nde',
    'seal-coupling',
    'rotor-impeller',
    'driver-de',
    'driver-nde',
    'motor-frame',
  ];

  return (
    <div
      className={`relative w-full ${heightClass} bg-[#070e18] border border-[#1E293B] rounded-lg overflow-hidden select-none`}
    >
      {/* Pure Empty WebGL Mount Container */}
      <div
        ref={mountRef}
        className="w-full h-full"
        aria-label="Interactive 3D rotary equipment assembly viewport"
      />

      {/* Minimal Top-Left Technical Watermark (no backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1 bg-[#0B1422]/95 border border-[#1E293B] rounded px-3 py-2 max-w-[320px]">
        <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-[#38BDF8] tabular-nums">
          <span>{record ? record.eqptNo : titleOverride || 'ROTARY 3D ASSEMBLY'}</span>
          <span>·</span>
          <span>{record?.rpmNumeric ? `${record.rpmNumeric} RPM` : '3D MODEL'}</span>
        </div>
        <p className="text-xs font-medium text-[#E2E8F0] truncate">
          {record
            ? `${record.service} (${displayOrDash(record.make)})`
            : 'Click any bearing, seal, impeller, or motor assembly'}
        </p>
      </div>

      {/* Hover Tooltip Banner */}
      {hoveredHotspot && !activeDetail && (
        <div className="pointer-events-none absolute top-3 right-3 bg-[#0B1422]/95 border border-[#38BDF8]/60 rounded px-3 py-1.5 text-xs font-mono text-[#E2E8F0]">
          Inspect: {hotspotCatalog[hoveredHotspot].shortLabel}
        </div>
      )}

      {/* Selected Hotspot Engineering Inspector Card (only when a hotspot is clicked) */}
      {activeDetail && (
        <div className="absolute top-3 right-3 w-[310px] max-w-[calc(100%-24px)] bg-[#0F172A]/95 border border-[#38BDF8]/70 rounded-lg p-3.5 shadow-2xl space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-mono uppercase tracking-wider text-[#38BDF8]">
                Selected Component
              </p>
              <h4 className="text-sm font-semibold text-white leading-snug">
                {activeDetail.title}
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setActiveHotspot(null)}
              aria-label="Close component inspector"
              className="p-1 text-[#94A3B8] hover:text-white rounded cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="bg-[#09111D] border border-[#1E293B] rounded p-2.5 space-y-1">
            <p className="text-xs font-mono font-bold text-white tabular-nums">
              {activeDetail.specPrimary}
            </p>
            <p className="text-[11px] font-mono text-[#94A3B8]">
              {activeDetail.specSecondary}
            </p>
          </div>
          <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
            {activeDetail.maintenanceNote}
          </p>
        </div>
      )}

      {/* Compact Collapsible Bottom Control HUD */}
      <div className="absolute bottom-3 left-3 right-3 flex flex-col gap-2">
        {hudExpanded && (
          <div className="flex flex-wrap items-center gap-1.5 bg-[#0B1422]/95 border border-[#1E293B] rounded-md px-2.5 py-1.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#94A3B8] mr-1 inline-flex items-center gap-1">
              <Crosshair className="w-3 h-3 text-[#38BDF8]" />
              Hotspots:
            </span>
            {hotspotButtons.map((key) => {
              const active = activeHotspot === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    setActiveHotspot((prev) => (prev === key ? null : key))
                  }
                  className={`px-2 py-1 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#38BDF8] text-[#070E18] font-semibold'
                      : 'bg-[#111C2E] text-[#CBD5E1] hover:text-white border border-[#1E293B]'
                  }`}
                >
                  {hotspotCatalog[key].shortLabel}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0B1422]/95 border border-[#1E293B] rounded-md px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsRotating((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                isRotating
                  ? 'bg-[#D51920] text-white'
                  : 'bg-[#162235] text-[#CBD5E1] hover:text-white border border-[#1E293B]'
              }`}
            >
              {isRotating ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
              <span>{isRotating ? 'Pause RPM' : 'Spin Shaft'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsExploded((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                isExploded
                  ? 'bg-[#38BDF8] text-[#070E18]'
                  : 'bg-[#162235] text-[#CBD5E1] hover:text-white border border-[#1E293B]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{isExploded ? 'Collapse View' : 'Explode View'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCameraPreset('iso');
                setResetSignal((n) => n + 1);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#CBD5E1] hover:text-white bg-[#162235] border border-[#1E293B] rounded transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {(['iso', 'drive', 'bearing'] as const).map((view) => (
              <button
                key={view}
                type="button"
                onClick={() => {
                  setCameraPreset(view);
                  setResetSignal((n) => n + 1);
                }}
                className={`px-2 py-1 text-[11px] font-mono uppercase rounded transition-colors cursor-pointer ${
                  cameraPreset === view
                    ? 'bg-[#1E3A5F] text-white border border-[#38BDF8]/50'
                    : 'text-[#94A3B8] hover:text-white bg-[#111C2E] border border-[#1E293B]'
                }`}
              >
                {view === 'iso' ? 'Iso' : view === 'drive' ? 'Drive End' : 'Bearings'}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setHudExpanded((v) => !v)}
              className="px-2 py-1 text-[11px] font-mono text-[#94A3B8] hover:text-white bg-[#111C2E] border border-[#1E293B] rounded cursor-pointer"
            >
              {hudExpanded ? 'Hide Parts' : 'Parts'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
