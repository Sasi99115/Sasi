import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Droplets, Layers, Pause, Play, RotateCcw, Scissors } from 'lucide-react';
import type { ModelPreset } from '../data/mwpContent';

interface Rotary3DCanvasProps {
  equipmentCode?: string;
  modelPreset?: ModelPreset;
  compact?: boolean;
}

const PRESET_TITLES: Record<ModelPreset, string> = {
  'pump-train': 'API 610 CENTRIFUGAL PUMP TRAIN',
  'seal-plan': 'API 682 SEAL & FLUSH POT 3D',
  'compressor-rcfa': 'API 617 COMPRESSOR & THRUST RCFA',
  'sop-alignment': 'LASER SHAFT ALIGNMENT RIG',
  'soot-blower': 'RETRACTABLE & ROTARY SOOT BLOWER',
  'ht-lt-motor': 'HT (6.6kV/3.3kV) & LT (415V) MOTOR PM RIG',
  'afc-fan': 'AIR FIN COOLER (AFC) FAN BAY',
};

export function Rotary3DCanvas({
  equipmentCode = 'HPCL ROTARY TRAIN',
  modelPreset = 'pump-train',
  compact = false,
}: Rotary3DCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [spinning, setSpinning] = useState(true);
  const [exploded, setExploded] = useState(false);
  const [cutaway, setCutaway] = useState(false);
  const [flushFlow, setFlushFlow] = useState(true);
  const [contextLost, setContextLost] = useState(false);

  const spinningRef = useRef(spinning);
  const explodedRef = useRef(exploded);
  const cutawayRef = useRef(cutaway);
  const flushFlowRef = useRef(flushFlow);
  const presetRef = useRef<ModelPreset>(modelPreset);
  const resetCamRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    spinningRef.current = spinning;
  }, [spinning]);

  useEffect(() => {
    explodedRef.current = exploded;
  }, [exploded]);

  useEffect(() => {
    cutawayRef.current = cutaway;
  }, [cutaway]);

  useEffect(() => {
    flushFlowRef.current = flushFlow;
  }, [flushFlow]);

  useEffect(() => {
    presetRef.current = modelPreset;
  }, [modelPreset]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    if (prefersReduced) {
      spinningRef.current = false;
      setSpinning(false);
    }

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 360;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#001833');
    scene.fog = new THREE.Fog('#001833', 10, 24);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
    const defaultCamPos = new THREE.Vector3(4.5, 2.55, 5.1);
    const defaultTarget = new THREE.Vector3(0, 0.78, 0);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultTarget);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.6;
    controls.maxDistance = 11;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.update();

    resetCamRef.current = () => {
      camera.position.copy(defaultCamPos);
      controls.target.copy(defaultTarget);
      controls.update();
    };

    const hemiLight = new THREE.HemisphereLight('#ffffff', '#002247', 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#ffffff', 2.15);
    keyLight.position.set(5, 7, 5);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -4;
      keyLight.shadow.camera.right = 4;
      keyLight.shadow.camera.top = 4;
      keyLight.shadow.camera.bottom = -4;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#ffffff', 1.15);
    rimLight.position.set(-5, 3, -4);
    scene.add(rimLight);

    // Strict HPCL Red, Blue & White PBR Palette
    const matBlueHousing = new THREE.MeshStandardMaterial({
      color: '#003B73',
      metalness: 0.45,
      roughness: 0.36,
    });
    const matDarkBase = new THREE.MeshStandardMaterial({
      color: '#002247',
      metalness: 0.55,
      roughness: 0.52,
    });
    const matMidBlue = new THREE.MeshStandardMaterial({
      color: '#1A4B84',
      metalness: 0.4,
      roughness: 0.35,
    });
    const matRedAccent = new THREE.MeshStandardMaterial({
      color: '#D51920',
      metalness: 0.25,
      roughness: 0.3,
    });
    const matRedLaser = new THREE.MeshStandardMaterial({
      color: '#D51920',
      emissive: '#D51920',
      emissiveIntensity: 1.4,
      metalness: 0.1,
      roughness: 0.2,
    });
    const matWhiteSteel = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      metalness: 0.86,
      roughness: 0.16,
    });
    const matSightGlass = new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      metalness: 0.05,
      roughness: 0.08,
      transparent: true,
      opacity: 0.34,
    });

    // Cloned outer-casing materials so rotors, impellers, bearings & seals remain opaque during Cutaway X-Ray
    const matCasingCutaway = matBlueHousing.clone();
    const matMidCutaway = matMidBlue.clone();
    const matShroudCutaway = matBlueHousing.clone();
    matShroudCutaway.side = THREE.DoubleSide;
    const matWhiteCutaway = matWhiteSteel.clone();
    const cutawayMats = [
      matCasingCutaway,
      matMidCutaway,
      matShroudCutaway,
      matWhiteCutaway,
    ];

    // Studio floor + grid
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#001833',
      metalness: 0.15,
      roughness: 0.85,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 48), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = !isSoftwareGl;
    scene.add(floor);

    const grid = new THREE.GridHelper(12, 24, '#003B73', '#002B5B');
    grid.position.y = 0.01;
    scene.add(grid);

    // =========================================================================
    // PRESET 1: API 610 CENTRIFUGAL PUMP TRAIN
    // =========================================================================
    const pumpGroup = new THREE.Group();
    scene.add(pumpGroup);

    const pumpSkid = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.22, 1.8),
      matDarkBase,
    );
    pumpSkid.position.set(0, 0.11, 0);
    pumpSkid.castShadow = !isSoftwareGl;
    pumpSkid.receiveShadow = !isSoftwareGl;
    pumpGroup.add(pumpSkid);

    const motorGroup = new THREE.Group();
    motorGroup.position.set(-1.15, 0.86, 0);
    pumpGroup.add(motorGroup);

    const motorBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.56, 1.35, 28),
      matCasingCutaway,
    );
    motorBody.rotation.z = Math.PI / 2;
    motorBody.castShadow = !isSoftwareGl;
    motorGroup.add(motorBody);

    for (let i = -3; i <= 3; i += 1) {
      const fin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.61, 0.61, 0.04, 28),
        matCasingCutaway,
      );
      fin.rotation.z = Math.PI / 2;
      fin.position.x = i * 0.16;
      motorGroup.add(fin);
    }

    const motorMount = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.42, 1.15),
      matDarkBase,
    );
    motorMount.position.set(0, -0.44, 0);
    motorGroup.add(motorMount);

    const pumpShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 2.5, 24),
      matWhiteSteel,
    );
    pumpShaft.rotation.z = Math.PI / 2;
    pumpShaft.position.set(0.15, 0.86, 0);
    pumpShaft.castShadow = !isSoftwareGl;
    pumpGroup.add(pumpShaft);

    const couplingGroup = new THREE.Group();
    couplingGroup.position.set(0, 0.86, 0);
    pumpGroup.add(couplingGroup);

    const hubL = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.14, 24),
      matWhiteSteel,
    );
    hubL.rotation.z = Math.PI / 2;
    hubL.position.x = -0.2;
    couplingGroup.add(hubL);

    const spacer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.28, 24),
      matRedAccent,
    );
    spacer.rotation.z = Math.PI / 2;
    couplingGroup.add(spacer);

    const hubR = hubL.clone();
    hubR.position.x = 0.2;
    couplingGroup.add(hubR);

    const pumpSealGroup = new THREE.Group();
    pumpSealGroup.position.set(0.62, 0.86, 0);
    pumpGroup.add(pumpSealGroup);

    const pumpSealGland = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.16, 24),
      matRedAccent,
    );
    pumpSealGland.rotation.z = Math.PI / 2;
    pumpSealGroup.add(pumpSealGland);

    const pumpSealSleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.17, 0.34, 24),
      matWhiteSteel,
    );
    pumpSealSleeve.rotation.z = Math.PI / 2;
    pumpSealGroup.add(pumpSealSleeve);

    const bearingHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.32, 0.5, 24),
      matCasingCutaway,
    );
    bearingHousing.rotation.z = Math.PI / 2;
    bearingHousing.position.set(0.45, 0.86, 0);
    pumpGroup.add(bearingHousing);

    const bearingFoot = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.45, 0.55),
      matDarkBase,
    );
    bearingFoot.position.set(0.45, 0.44, 0);
    pumpGroup.add(bearingFoot);

    const impellerGroup = new THREE.Group();
    impellerGroup.position.set(1.12, 0.86, 0);
    pumpGroup.add(impellerGroup);

    const impellerHub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.42, 0.18, 28),
      matWhiteSteel,
    );
    impellerHub.rotation.z = Math.PI / 2;
    impellerGroup.add(impellerHub);

    for (let v = 0; v < 6; v += 1) {
      const vane = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.38, 0.05),
        matRedAccent,
      );
      const angle = (v / 6) * Math.PI * 2;
      vane.position.set(0.02, Math.cos(angle) * 0.25, Math.sin(angle) * 0.25);
      vane.rotation.x = angle;
      impellerGroup.add(vane);
    }

    const voluteGroup = new THREE.Group();
    voluteGroup.position.set(1.22, 0.86, 0);
    pumpGroup.add(voluteGroup);

    const voluteRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.17, 18, 36),
      matCasingCutaway,
    );
    voluteRing.rotation.y = Math.PI / 2;
    voluteRing.castShadow = !isSoftwareGl;
    voluteGroup.add(voluteRing);

    const dischargeNozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.65, 20),
      matCasingCutaway,
    );
    dischargeNozzle.position.set(0, 0.65, 0);
    voluteGroup.add(dischargeNozzle);

    const dischargeFlange = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.07, 20),
      matWhiteSteel,
    );
    dischargeFlange.position.set(0, 0.98, 0);
    voluteGroup.add(dischargeFlange);

    const suctionFlange = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.07, 20),
      matRedAccent,
    );
    suctionFlange.rotation.z = Math.PI / 2;
    suctionFlange.position.set(0.32, 0, 0);
    voluteGroup.add(suctionFlange);

    // =========================================================================
    // PRESET 2: API 682 MECHANICAL SEAL & FLUSH/BARRIER POT (3D ANIMATED FLOW)
    // =========================================================================
    const sealPlanGroup = new THREE.Group();
    scene.add(sealPlanGroup);

    const sealSkid = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.2, 1.9),
      matDarkBase,
    );
    sealSkid.position.set(0, 0.1, 0);
    sealSkid.receiveShadow = !isSoftwareGl;
    sealPlanGroup.add(sealSkid);

    // Left: Seal Chamber + Cartridge Mechanical Seal Section
    const sealChamber = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.68, 0.85, 32),
      matCasingCutaway,
    );
    sealChamber.rotation.z = Math.PI / 2;
    sealChamber.position.set(-1.0, 0.92, 0);
    sealChamber.castShadow = !isSoftwareGl;
    sealPlanGroup.add(sealChamber);

    const sealChamberBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.6, 0.85),
      matDarkBase,
    );
    sealChamberBase.position.set(-1.0, 0.4, 0);
    sealPlanGroup.add(sealChamberBase);

    const sealMainShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 2.35, 28),
      matWhiteSteel,
    );
    sealMainShaft.rotation.z = Math.PI / 2;
    sealMainShaft.position.set(-0.92, 0.92, 0);
    sealPlanGroup.add(sealMainShaft);

    const sealCartridge = new THREE.Group();
    sealCartridge.position.set(-0.28, 0.92, 0);
    sealPlanGroup.add(sealCartridge);

    const rotatingFaceRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.14, 28),
      matRedAccent,
    );
    rotatingFaceRing.rotation.z = Math.PI / 2;
    rotatingFaceRing.position.x = -0.14;
    sealCartridge.add(rotatingFaceRing);

    const stationaryFaceRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.12, 28),
      matWhiteSteel,
    );
    stationaryFaceRing.rotation.z = Math.PI / 2;
    stationaryFaceRing.position.x = 0.01;
    sealCartridge.add(stationaryFaceRing);

    const glandFlange = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.56, 0.18, 28),
      matMidCutaway,
    );
    glandFlange.rotation.z = Math.PI / 2;
    glandFlange.position.x = 0.18;
    sealCartridge.add(glandFlange);

    // Gland stud bolts
    for (let b = 0; b < 4; b += 1) {
      const ang = (b / 4) * Math.PI * 2 + Math.PI / 4;
      const stud = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 0.28, 12),
        matRedAccent,
      );
      stud.rotation.z = Math.PI / 2;
      stud.position.set(0.2, Math.cos(ang) * 0.44, Math.sin(ang) * 0.44);
      sealCartridge.add(stud);
    }

    // Right: Plan 53A Pressurized Barrier Pot + Sight Glass + Internal Helical Coil
    const barrierPotGroup = new THREE.Group();
    barrierPotGroup.position.set(1.15, 0.2, 0);
    sealPlanGroup.add(barrierPotGroup);

    const potStand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.12, 0.72, 16),
      matDarkBase,
    );
    potStand.position.set(0, 0.36, 0);
    barrierPotGroup.add(potStand);

    const potLowerShell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.48, 0.75, 32),
      matCasingCutaway,
    );
    potLowerShell.position.set(0, 1.0, 0);
    potLowerShell.castShadow = !isSoftwareGl;
    barrierPotGroup.add(potLowerShell);

    // Cutaway / Sight level ring showing red barrier liquid inside white glass collar
    const potSightCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.49, 0.49, 0.35, 32, 1, true),
      matSightGlass,
    );
    potSightCollar.position.set(0, 1.54, 0);
    barrierPotGroup.add(potSightCollar);

    const potInnerFluid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 0.32, 24),
      matRedAccent,
    );
    potInnerFluid.position.set(0, 1.48, 0);
    barrierPotGroup.add(potInnerFluid);

    // Internal helical cooling coil
    const coilPoints: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i += 1) {
      const t = (i / 40) * Math.PI * 6;
      coilPoints.push(
        new THREE.Vector3(Math.cos(t) * 0.28, 0.78 + (i / 40) * 0.52, Math.sin(t) * 0.28),
      );
    }
    const coilCurve = new THREE.CatmullRomCurve3(coilPoints);
    const coilMesh = new THREE.Mesh(
      new THREE.TubeGeometry(coilCurve, 48, 0.028, 10, false),
      matWhiteSteel,
    );
    barrierPotGroup.add(coilMesh);

    const potTopCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.48, 0.24, 32),
      matCasingCutaway,
    );
    potTopCap.position.set(0, 1.82, 0);
    barrierPotGroup.add(potTopCap);

    // Top N2 pressure gauge
    const gaugeBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.08, 20),
      matWhiteSteel,
    );
    gaugeBody.rotation.x = Math.PI / 2;
    gaugeBody.position.set(0, 2.12, 0);
    barrierPotGroup.add(gaugeBody);

    const gaugeRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.14, 0.025, 10, 24),
      matRedAccent,
    );
    gaugeRim.position.set(0, 2.12, 0.03);
    barrierPotGroup.add(gaugeRim);

    const gaugeStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.2, 12),
      matWhiteSteel,
    );
    gaugeStem.position.set(0, 1.98, 0);
    barrierPotGroup.add(gaugeStem);

    // Flush Supply & Return Tubing Curves connecting Seal Gland <-> Barrier Pot
    const supplyCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.72, 1.0, 0),
      new THREE.Vector3(0.32, 0.72, 0.24),
      new THREE.Vector3(-0.08, 0.78, 0.2),
      new THREE.Vector3(-0.18, 0.92, 0.12),
    ]);
    const returnCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.14, 1.24, -0.08),
      new THREE.Vector3(0.08, 1.62, -0.14),
      new THREE.Vector3(0.48, 1.72, -0.06),
      new THREE.Vector3(0.72, 1.62, 0),
    ]);

    const supplyPipe = new THREE.Mesh(
      new THREE.TubeGeometry(supplyCurve, 32, 0.038, 12, false),
      matWhiteSteel,
    );
    sealPlanGroup.add(supplyPipe);

    const returnPipe = new THREE.Mesh(
      new THREE.TubeGeometry(returnCurve, 32, 0.038, 12, false),
      matMidBlue,
    );
    sealPlanGroup.add(returnPipe);

    // Animated tracer flow spheres circulating along supply & return barrier loop
    const flowTracers: { mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; offset: number }[] = [];
    for (let i = 0; i < 4; i += 1) {
      const m1 = new THREE.Mesh(
        new THREE.SphereGeometry(0.062, 12, 12),
        matRedAccent,
      );
      sealPlanGroup.add(m1);
      flowTracers.push({ mesh: m1, curve: supplyCurve, offset: i / 4 });

      const m2 = new THREE.Mesh(
        new THREE.SphereGeometry(0.062, 12, 12),
        matWhiteSteel,
      );
      sealPlanGroup.add(m2);
      flowTracers.push({ mesh: m2, curve: returnCurve, offset: i / 4 });
    }

    // =========================================================================
    // PRESET 3: API 617 MULTI-STAGE COMPRESSOR & RCFA DIAGNOSTICS
    // =========================================================================
    const compressorGroup = new THREE.Group();
    scene.add(compressorGroup);

    const compSkid = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 0.22, 1.9),
      matDarkBase,
    );
    compSkid.position.set(0, 0.11, 0);
    compSkid.receiveShadow = !isSoftwareGl;
    compressorGroup.add(compSkid);

    const compLowerCasing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.76, 2.2, 32, 1, false, 0, Math.PI),
      matCasingCutaway,
    );
    compLowerCasing.rotation.z = Math.PI / 2;
    compLowerCasing.rotation.x = Math.PI / 2;
    compLowerCasing.position.set(0, 0.96, 0);
    compLowerCasing.castShadow = !isSoftwareGl;
    compressorGroup.add(compLowerCasing);

    const compUpperCasing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.76, 2.2, 32, 1, false, 0, Math.PI),
      matMidCutaway,
    );
    compUpperCasing.rotation.z = Math.PI / 2;
    compUpperCasing.rotation.x = -Math.PI / 2;
    compUpperCasing.position.set(0, 0.96, 0);
    compressorGroup.add(compUpperCasing);

    // Pedestal legs
    for (const px of [-1.45, 1.45]) {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.68, 0.8),
        matDarkBase,
      );
      leg.position.set(px, 0.54, 0);
      compressorGroup.add(leg);
    }

    // Compressor Rotor + 3 Impeller Stages + Balance Drum + Thrust Collar
    const compRotorGroup = new THREE.Group();
    compRotorGroup.position.set(0, 0.96, 0);
    compressorGroup.add(compRotorGroup);

    const compShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 3.6, 24),
      matWhiteSteel,
    );
    compShaft.rotation.z = Math.PI / 2;
    compRotorGroup.add(compShaft);

    for (const sx of [-0.62, -0.14, 0.34]) {
      const stageWheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.46, 0.16, 28),
        matWhiteSteel,
      );
      stageWheel.rotation.z = Math.PI / 2;
      stageWheel.position.x = sx;
      compRotorGroup.add(stageWheel);

      const stageRim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.48, 0.48, 0.04, 28),
        matRedAccent,
      );
      stageRim.rotation.z = Math.PI / 2;
      stageRim.position.x = sx;
      compRotorGroup.add(stageRim);
    }

    // Balance Drum Labyrinth + Tilting-Pad Thrust Collar
    const balanceDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.34, 24),
      matRedAccent,
    );
    balanceDrum.rotation.z = Math.PI / 2;
    balanceDrum.position.x = 0.8;
    compRotorGroup.add(balanceDrum);

    const thrustCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.12, 24),
      matWhiteSteel,
    );
    thrustCollar.rotation.z = Math.PI / 2;
    thrustCollar.position.x = 1.45;
    compRotorGroup.add(thrustCollar);

    // API 670 Eddy-Current Proximity Probes mounted on bearing housings
    const probeLeft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.48, 12),
      matRedAccent,
    );
    probeLeft.position.set(-1.45, 1.32, 0.18);
    probeLeft.rotation.x = -0.35;
    compressorGroup.add(probeLeft);

    const probeRight = probeLeft.clone();
    probeRight.position.set(1.45, 1.32, 0.18);
    compressorGroup.add(probeRight);

    // Diagnostic pulsation ring around Thrust Collar
    const diagRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.03, 12, 32),
      matRedLaser,
    );
    diagRing.rotation.y = Math.PI / 2;
    diagRing.position.set(1.45, 0.96, 0);
    compressorGroup.add(diagRing);

    // =========================================================================
    // PRESET 4: PRECISION LASER SHAFT ALIGNMENT RIG
    // =========================================================================
    const alignGroup = new THREE.Group();
    scene.add(alignGroup);

    const alignSkid = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.22, 1.8),
      matDarkBase,
    );
    alignSkid.position.set(0, 0.11, 0);
    alignSkid.receiveShadow = !isSoftwareGl;
    alignGroup.add(alignSkid);

    // Stainless shim stacks under motor feet (red/white stepped precision shims)
    for (const sx of [-1.55, -0.75]) {
      for (const sz of [-0.45, 0.45]) {
        const shim = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.08, 0.24),
          matRedAccent,
        );
        shim.position.set(sx, 0.26, sz);
        alignGroup.add(shim);
      }
    }

    const alignMotor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 1.25, 28),
      matCasingCutaway,
    );
    alignMotor.rotation.z = Math.PI / 2;
    alignMotor.position.set(-1.15, 0.88, 0);
    alignMotor.castShadow = !isSoftwareGl;
    alignGroup.add(alignMotor);

    const alignPumpPedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 1.15, 28),
      matMidCutaway,
    );
    alignPumpPedestal.rotation.z = Math.PI / 2;
    alignPumpPedestal.position.set(1.2, 0.88, 0);
    alignPumpPedestal.castShadow = !isSoftwareGl;
    alignGroup.add(alignPumpPedestal);

    const alignRotorGroup = new THREE.Group();
    alignRotorGroup.position.set(0, 0.88, 0);
    alignGroup.add(alignRotorGroup);

    const alignShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 2.2, 24),
      matWhiteSteel,
    );
    alignShaft.rotation.z = Math.PI / 2;
    alignRotorGroup.add(alignShaft);

    const alignCoupling = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.26, 0.3, 24),
      matWhiteSteel,
    );
    alignCoupling.rotation.z = Math.PI / 2;
    alignCoupling.position.x = 0.02;
    alignRotorGroup.add(alignCoupling);

    // Dual Laser Emitter & Detector Heads on shaft brackets
    const laserHeadsGroup = new THREE.Group();
    alignRotorGroup.add(laserHeadsGroup);

    const leftHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.26, 0.2),
      matRedAccent,
    );
    leftHead.position.set(-0.34, 0.44, 0);
    laserHeadsGroup.add(leftHead);

    const leftBracket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.36, 12),
      matWhiteSteel,
    );
    leftBracket.position.set(-0.34, 0.22, 0);
    laserHeadsGroup.add(leftBracket);

    const rightHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.26, 0.2),
      matBlueHousing,
    );
    rightHead.position.set(0.38, 0.44, 0);
    laserHeadsGroup.add(rightHead);

    const rightBracket = leftBracket.clone();
    rightBracket.position.set(0.38, 0.22, 0);
    laserHeadsGroup.add(rightBracket);

    // Glowing Red Laser Beam across coupling gap
    const laserBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.72, 12),
      matRedLaser,
    );
    laserBeam.rotation.z = Math.PI / 2;
    laserBeam.position.set(0.02, 0.46, 0);
    laserHeadsGroup.add(laserBeam);

    // =========================================================================
    // PRESET 5: LONG RETRACTABLE & ROTARY SOOT BLOWER (BHEL LRS-1E / RIZZI)
    // =========================================================================
    const sootBlowerGroup = new THREE.Group();
    scene.add(sootBlowerGroup);

    // Structural C-channel beam track & mounting stanchions
    const sbBaseBeam = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.24, 0.85),
      matDarkBase,
    );
    sbBaseBeam.position.set(0, 0.12, 0);
    sbBaseBeam.receiveShadow = !isSoftwareGl;
    sootBlowerGroup.add(sbBaseBeam);

    for (const bx of [-1.95, 0.2, 1.95]) {
      const stanchion = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.72, 0.62),
        matDarkBase,
      );
      stanchion.position.set(bx, 0.56, 0);
      sootBlowerGroup.add(stanchion);
    }

    const sbUpperRail = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.14, 0.42),
      matMidBlue,
    );
    sbUpperRail.position.set(0, 1.62, 0);
    sootBlowerGroup.add(sbUpperRail);

    // Boiler Wall Box & Poppet Steam Valve at Furnace Entry
    const sbWallBox = new THREE.Group();
    sbWallBox.position.set(1.65, 1.02, 0);
    sootBlowerGroup.add(sbWallBox);

    const sbWallPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 1.15, 1.15),
      matBlueHousing,
    );
    sbWallPlate.castShadow = !isSoftwareGl;
    sbWallBox.add(sbWallPlate);

    const sbSealSleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.46, 20),
      matWhiteSteel,
    );
    sbSealSleeve.rotation.z = Math.PI / 2;
    sbWallBox.add(sbSealSleeve);

    const sbPoppetBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 0.48, 20),
      matRedAccent,
    );
    sbPoppetBody.position.set(-2.95, 0.28, 0);
    sbWallBox.add(sbPoppetBody);

    const sbSteamRiser = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 0.68, 16),
      matWhiteSteel,
    );
    sbSteamRiser.position.set(-2.95, 0.68, 0);
    sbWallBox.add(sbSteamRiser);

    // Stationary Inner Feed Tube (chrome alloy)
    const sbFeedTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 2.4, 20),
      matWhiteSteel,
    );
    sbFeedTube.rotation.z = Math.PI / 2;
    sbFeedTube.position.set(-0.55, 1.02, 0);
    sootBlowerGroup.add(sbFeedTube);

    // Traveling Gearbox Carriage + Drive Motor + Lance Tube
    const sbCarriageGroup = new THREE.Group();
    sbCarriageGroup.position.set(-0.35, 1.02, 0);
    sootBlowerGroup.add(sbCarriageGroup);

    const sbGearboxBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.56, 0.64),
      matCasingCutaway,
    );
    sbGearboxBody.castShadow = !isSoftwareGl;
    sbCarriageGroup.add(sbGearboxBody);

    const sbDriveMotor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.17, 0.44, 18),
      matMidCutaway,
    );
    sbDriveMotor.rotation.x = Math.PI / 2;
    sbDriveMotor.position.set(0, 0.14, 0.46);
    sbCarriageGroup.add(sbDriveMotor);

    const sbPackingGland = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.18, 18),
      matRedAccent,
    );
    sbPackingGland.rotation.z = Math.PI / 2;
    sbPackingGland.position.set(0.4, 0, 0);
    sbCarriageGroup.add(sbPackingGland);

    const sbLanceGroup = new THREE.Group();
    sbLanceGroup.position.set(1.25, 0, 0);
    sbCarriageGroup.add(sbLanceGroup);

    const sbLanceTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.095, 2.35, 24),
      matWhiteSteel,
    );
    sbLanceTube.rotation.z = Math.PI / 2;
    sbLanceGroup.add(sbLanceTube);

    // Twin Opposed Helical Venturi Steam Nozzles at Lance Tip
    const sbNozzleBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.125, 0.125, 0.2, 20),
      matRedAccent,
    );
    sbNozzleBand.rotation.z = Math.PI / 2;
    sbNozzleBand.position.set(1.06, 0, 0);
    sbLanceGroup.add(sbNozzleBand);

    for (const dir of [1, -1]) {
      const nozzleJet = new THREE.Mesh(
        new THREE.ConeGeometry(0.08, 0.42, 16),
        matRedLaser,
      );
      nozzleJet.position.set(1.06, dir * 0.28, 0);
      nozzleJet.rotation.z = dir > 0 ? Math.PI : 0;
      sbLanceGroup.add(nozzleJet);
    }

    // =========================================================================
    // PRESET 6: HT (6.6kV/3.3kV) & LT (415V) INDUCTION MOTOR PM RIG
    // =========================================================================
    const motorPmGroup = new THREE.Group();
    scene.add(motorPmGroup);

    const motorSkid = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 0.22, 1.95),
      matDarkBase,
    );
    motorSkid.position.set(0, 0.11, 0);
    motorSkid.receiveShadow = !isSoftwareGl;
    motorPmGroup.add(motorSkid);

    // Heavy motor mounting feet & stator barrel
    for (const fx of [-0.72, 0.72]) {
      for (const fz of [-0.62, 0.62]) {
        const foot = new THREE.Mesh(
          new THREE.BoxGeometry(0.38, 0.34, 0.32),
          matDarkBase,
        );
        foot.position.set(fx, 0.39, fz);
        motorPmGroup.add(foot);
      }
    }

    const motorStatorCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.74, 0.74, 1.78, 32),
      matCasingCutaway,
    );
    motorStatorCore.rotation.z = Math.PI / 2;
    motorStatorCore.position.set(0, 1.08, 0);
    motorStatorCore.castShadow = !isSoftwareGl;
    motorPmGroup.add(motorStatorCore);

    // Axial stator cooling ribs around barrel
    for (let r = 0; r < 10; r += 1) {
      const angle = (r / 10) * Math.PI * 2;
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(1.62, 0.06, 0.08),
        matMidBlue,
      );
      rib.position.set(0, 1.08 + Math.cos(angle) * 0.76, Math.sin(angle) * 0.76);
      rib.rotation.x = angle;
      motorPmGroup.add(rib);
    }

    // Top HT / LT Terminal Box & Cable Glands (lifts upward on Exploded View)
    const motorTerminalGroup = new THREE.Group();
    motorTerminalGroup.position.set(0, 1.96, 0);
    motorPmGroup.add(motorTerminalGroup);

    const termBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.44, 0.56),
      matRedAccent,
    );
    termBox.castShadow = !isSoftwareGl;
    motorTerminalGroup.add(termBox);

    for (const gx of [-0.16, 0.16]) {
      const gland = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.065, 0.22, 16),
        matWhiteSteel,
      );
      gland.rotation.x = Math.PI / 2;
      gland.position.set(gx, 0, 0.36);
      motorTerminalGroup.add(gland);
    }

    // Drive-End (DE) Shield & Bearing Cartridge (NU / 6318)
    const motorDeShield = new THREE.Group();
    motorDeShield.position.set(1.0, 1.08, 0);
    motorPmGroup.add(motorDeShield);

    const dePlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.72, 0.22, 28),
      matWhiteCutaway,
    );
    dePlate.rotation.z = Math.PI / 2;
    motorDeShield.add(dePlate);

    const deBearingCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.24, 24),
      matMidBlue,
    );
    deBearingCap.rotation.z = Math.PI / 2;
    deBearingCap.position.x = 0.14;
    motorDeShield.add(deBearingCap);

    // Insulated Non-Drive-End (NDE) Shield + Ceramic Sleeve Ring (6215 C3 Insulated)
    const motorNdeShield = new THREE.Group();
    motorNdeShield.position.set(-1.0, 1.08, 0);
    motorPmGroup.add(motorNdeShield);

    const ndePlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.72, 0.22, 28),
      matWhiteCutaway,
    );
    ndePlate.rotation.z = Math.PI / 2;
    motorNdeShield.add(ndePlate);

    const ndeInsulatedRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.055, 14, 28),
      matRedLaser,
    );
    ndeInsulatedRing.rotation.y = Math.PI / 2;
    ndeInsulatedRing.position.x = -0.14;
    motorNdeShield.add(ndeInsulatedRing);

    // NDE Cooling Fan Cowl
    const motorFanCowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.66, 0.7, 0.48, 28),
      matCasingCutaway,
    );
    motorFanCowl.rotation.z = Math.PI / 2;
    motorFanCowl.position.set(-1.38, 1.08, 0);
    motorPmGroup.add(motorFanCowl);

    // Rotating Rotor Shaft + Cooling Fan + DE Keyed Half-Coupling
    const motorRotorGroup = new THREE.Group();
    motorRotorGroup.position.set(0, 1.08, 0);
    motorPmGroup.add(motorRotorGroup);

    const motorMainShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 3.15, 24),
      matWhiteSteel,
    );
    motorMainShaft.rotation.z = Math.PI / 2;
    motorMainShaft.position.x = 0.18;
    motorRotorGroup.add(motorMainShaft);

    const motorDeCoupling = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.24, 24),
      matRedAccent,
    );
    motorDeCoupling.rotation.z = Math.PI / 2;
    motorDeCoupling.position.x = 1.56;
    motorRotorGroup.add(motorDeCoupling);

    for (let b = 0; b < 6; b += 1) {
      const fanBlade = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.44, 0.04),
        matWhiteSteel,
      );
      const ang = (b / 6) * Math.PI * 2;
      fanBlade.position.set(-1.26, Math.cos(ang) * 0.28, Math.sin(ang) * 0.28);
      fanBlade.rotation.x = ang;
      motorRotorGroup.add(fanBlade);
    }

    // =========================================================================
    // PRESET 7: AIR FIN COOLER (AFC) FAN BAY (COFIMCO / MOORE / PAHARPUR)
    // =========================================================================
    const afcFanGroup = new THREE.Group();
    scene.add(afcFanGroup);

    // Structural bay base + finned tube bundle bank
    const afcSkid = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.2, 3.4),
      matDarkBase,
    );
    afcSkid.position.set(0, 0.1, 0);
    afcSkid.receiveShadow = !isSoftwareGl;
    afcFanGroup.add(afcSkid);

    for (const px of [-1.6, 1.6]) {
      for (const pz of [-1.4, 1.4]) {
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 1.25, 0.18),
          matDarkBase,
        );
        leg.position.set(px, 0.72, pz);
        afcFanGroup.add(leg);
      }
    }

    // Process Finned Tube Bundle Cross-Section (6 aluminum-finned tubes + header)
    for (let t = -2; t <= 2; t += 1) {
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.085, 3.1, 18),
        matWhiteSteel,
      );
      tube.rotation.z = Math.PI / 2;
      tube.position.set(0, 0.52, t * 0.48);
      afcFanGroup.add(tube);
    }

    const afcHeaderBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.36, 2.7),
      matMidBlue,
    );
    afcHeaderBox.position.set(1.55, 0.52, 0);
    afcFanGroup.add(afcHeaderBox);

    // Horizontal Induction Motor + V-Belt Pulley Drive Transmission
    const afcMotor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.85, 22),
      matCasingCutaway,
    );
    afcMotor.rotation.z = Math.PI / 2;
    afcMotor.position.set(-0.98, 0.92, 0);
    afcMotor.castShadow = !isSoftwareGl;
    afcFanGroup.add(afcMotor);

    const afcBeltGuard = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 0.24, 0.38),
      matRedAccent,
    );
    afcBeltGuard.position.set(-0.42, 0.92, 0);
    afcFanGroup.add(afcBeltGuard);

    // Vertical Driven Fan Pedestal & Bearing Cartridge (7316 BECBJ / NU 216 ECJ)
    const afcBearingPedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.26, 0.82, 22),
      matDarkBase,
    );
    afcBearingPedestal.position.set(0, 1.15, 0);
    afcFanGroup.add(afcBearingPedestal);

    // Cylindrical FRP Fan Shroud Ring
    const afcShroudRing = new THREE.Mesh(
      new THREE.CylinderGeometry(1.58, 1.58, 0.56, 36, 1, true),
      matShroudCutaway,
    );
    afcShroudRing.position.set(0, 1.56, 0);
    afcFanGroup.add(afcShroudRing);

    // Rotating 4-Blade FRP Fan Hub & Pitched Aerofoil Blades
    const afcRotorGroup = new THREE.Group();
    afcRotorGroup.position.set(0, 1.62, 0);
    afcFanGroup.add(afcRotorGroup);

    const afcHub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.22, 24),
      matWhiteSteel,
    );
    afcRotorGroup.add(afcHub);

    for (let b = 0; b < 4; b += 1) {
      const bladePivot = new THREE.Group();
      bladePivot.rotation.y = (b / 4) * Math.PI * 2;

      const shank = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 0.24, 12),
        matRedAccent,
      );
      shank.rotation.z = Math.PI / 2;
      shank.position.x = 0.32;
      bladePivot.add(shank);

      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(1.06, 0.045, 0.28),
        b % 2 === 0 ? matRedAccent : matWhiteSteel,
      );
      blade.position.x = 0.88;
      blade.rotation.x = 0.28; // Blade pitch angle (~16 deg)
      blade.castShadow = !isSoftwareGl;
      bladePivot.add(blade);

      afcRotorGroup.add(bladePivot);
    }

    // Map presets to top-level scene groups
    const presetGroups: Record<ModelPreset, THREE.Group> = {
      'pump-train': pumpGroup,
      'seal-plan': sealPlanGroup,
      'compressor-rcfa': compressorGroup,
      'sop-alignment': alignGroup,
      'soot-blower': sootBlowerGroup,
      'ht-lt-motor': motorPmGroup,
      'afc-fan': afcFanGroup,
    };

    const syncPresetVisibility = () => {
      const current = presetRef.current;
      (Object.keys(presetGroups) as ModelPreset[]).forEach((key) => {
        presetGroups[key].visible = key === current;
      });
    };
    syncPresetVisibility();

    // Animated Process & Seal Flush Stream Particle Cloud (110 Particles)
    const FLUSH_PARTICLE_COUNT = 110;
    const flushPositions = new Float32Array(FLUSH_PARTICLE_COUNT * 3);
    for (let i = 0; i < FLUSH_PARTICLE_COUNT; i += 1) {
      const t = i / FLUSH_PARTICLE_COUNT;
      flushPositions[i * 3] = -1.6 + t * 3.2;
      flushPositions[i * 3 + 1] = 0.88 + Math.sin(t * Math.PI * 4) * 0.24;
      flushPositions[i * 3 + 2] = Math.cos(t * Math.PI * 6) * 0.18;
    }
    const flushGeo = new THREE.BufferGeometry();
    flushGeo.setAttribute('position', new THREE.BufferAttribute(flushPositions, 3));
    const flushMat = new THREE.PointsMaterial({
      color: '#38BDF8',
      size: 0.055,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const flushPoints = new THREE.Points(flushGeo, flushMat);
    scene.add(flushPoints);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      handleContextRestored,
    );

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 360;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let flowPhase = 0;
    let lastCutawayApplied = !cutawayRef.current;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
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
    };

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      syncPresetVisibility();

      const targetExplode = explodedRef.current ? 1 : 0;
      const activePreset = presetRef.current;

      // Toggle outer casing X-ray cutaway transparency on demand
      const isCut = cutawayRef.current;
      if (isCut !== lastCutawayApplied) {
        lastCutawayApplied = isCut;
        cutawayMats.forEach((m) => {
          m.transparent = isCut;
          m.opacity = isCut ? 0.28 : 1;
          m.depthWrite = !isCut;
          m.needsUpdate = true;
        });
      }

      const showFlush =
        flushFlowRef.current &&
        (activePreset === 'pump-train' ||
          activePreset === 'seal-plan' ||
          activePreset === 'compressor-rcfa');
      flushPoints.visible = showFlush;

      if (spinningRef.current) {
        const spinSpeed = 3.1 * delta;
        flowPhase = (flowPhase + delta * 0.35) % 1;

        if (showFlush) {
          const posAttr = flushGeo.getAttribute('position') as THREE.BufferAttribute;
          const arr = posAttr.array as Float32Array;
          for (let i = 0; i < FLUSH_PARTICLE_COUNT; i += 1) {
            let x = arr[i * 3] + delta * 1.45;
            if (x > 1.75) x = -1.65;
            arr[i * 3] = x;
            const phase = (x + 1.65) / 3.4;
            arr[i * 3 + 1] =
              0.92 + Math.sin(phase * Math.PI * 5 + flowPhase * Math.PI * 4) * 0.26;
            arr[i * 3 + 2] =
              Math.cos(phase * Math.PI * 4 + flowPhase * Math.PI * 2) * 0.22;
          }
          posAttr.needsUpdate = true;
        }

        if (activePreset === 'pump-train') {
          pumpShaft.rotation.x += spinSpeed;
          couplingGroup.rotation.x += spinSpeed;
          pumpSealGroup.rotation.x += spinSpeed;
          impellerGroup.rotation.x += spinSpeed;
        } else if (activePreset === 'seal-plan') {
          sealMainShaft.rotation.x += spinSpeed;
          rotatingFaceRing.rotation.x += spinSpeed;
          flowTracers.forEach((tr) => {
            const t = (flowPhase + tr.offset) % 1;
            const pos = tr.curve.getPointAt(t);
            tr.mesh.position.copy(pos);
          });
        } else if (activePreset === 'compressor-rcfa') {
          compRotorGroup.rotation.x += spinSpeed * 1.35;
          const pulse = 1 + Math.sin(flowPhase * Math.PI * 4) * 0.08;
          diagRing.scale.set(pulse, pulse, pulse);
        } else if (activePreset === 'sop-alignment') {
          alignRotorGroup.rotation.x = Math.sin(flowPhase * Math.PI * 2) * 0.85;
        } else if (activePreset === 'soot-blower') {
          sbLanceGroup.rotation.x += spinSpeed * 1.1;
          sbCarriageGroup.position.x =
            -0.35 + Math.sin(flowPhase * Math.PI * 2) * 0.42;
        } else if (activePreset === 'ht-lt-motor') {
          motorRotorGroup.rotation.x += spinSpeed * 1.65;
        } else if (activePreset === 'afc-fan') {
          afcRotorGroup.rotation.y += spinSpeed * 1.2;
        }
      }

      // Smooth Exploded-View Disassembly per Active Preset
      if (activePreset === 'pump-train') {
        voluteGroup.position.x = THREE.MathUtils.damp(
          voluteGroup.position.x,
          1.22 + targetExplode * 0.72,
          6,
          delta,
        );
        impellerGroup.position.x = THREE.MathUtils.damp(
          impellerGroup.position.x,
          1.12 + targetExplode * 0.34,
          6,
          delta,
        );
        pumpSealGroup.position.x = THREE.MathUtils.damp(
          pumpSealGroup.position.x,
          0.62 + targetExplode * 0.14,
          6,
          delta,
        );
        pumpSealGroup.position.y = THREE.MathUtils.damp(
          pumpSealGroup.position.y,
          0.86 + targetExplode * 0.28,
          6,
          delta,
        );
      } else if (activePreset === 'seal-plan') {
        sealCartridge.position.x = THREE.MathUtils.damp(
          sealCartridge.position.x,
          -0.28 + targetExplode * 0.36,
          6,
          delta,
        );
        glandFlange.position.x = THREE.MathUtils.damp(
          glandFlange.position.x,
          0.18 + targetExplode * 0.24,
          6,
          delta,
        );
        barrierPotGroup.position.x = THREE.MathUtils.damp(
          barrierPotGroup.position.x,
          1.15 + targetExplode * 0.36,
          6,
          delta,
        );
      } else if (activePreset === 'compressor-rcfa') {
        compUpperCasing.position.y = THREE.MathUtils.damp(
          compUpperCasing.position.y,
          0.96 + targetExplode * 0.85,
          6,
          delta,
        );
        compRotorGroup.position.y = THREE.MathUtils.damp(
          compRotorGroup.position.y,
          0.96 + targetExplode * 0.32,
          6,
          delta,
        );
      } else if (activePreset === 'sop-alignment') {
        alignCoupling.position.y = THREE.MathUtils.damp(
          alignCoupling.position.y,
          targetExplode * 0.35,
          6,
          delta,
        );
        laserHeadsGroup.position.y = THREE.MathUtils.damp(
          laserHeadsGroup.position.y,
          targetExplode * 0.48,
          6,
          delta,
        );
      } else if (activePreset === 'soot-blower') {
        sbWallBox.position.x = THREE.MathUtils.damp(
          sbWallBox.position.x,
          1.65 + targetExplode * 0.55,
          6,
          delta,
        );
        sbCarriageGroup.position.y = THREE.MathUtils.damp(
          sbCarriageGroup.position.y,
          1.02 + targetExplode * 0.42,
          6,
          delta,
        );
      } else if (activePreset === 'ht-lt-motor') {
        motorTerminalGroup.position.y = THREE.MathUtils.damp(
          motorTerminalGroup.position.y,
          1.96 + targetExplode * 0.52,
          6,
          delta,
        );
        motorDeShield.position.x = THREE.MathUtils.damp(
          motorDeShield.position.x,
          1.0 + targetExplode * 0.55,
          6,
          delta,
        );
        motorNdeShield.position.x = THREE.MathUtils.damp(
          motorNdeShield.position.x,
          -1.0 - targetExplode * 0.4,
          6,
          delta,
        );
        motorFanCowl.position.x = THREE.MathUtils.damp(
          motorFanCowl.position.x,
          -1.38 - targetExplode * 0.78,
          6,
          delta,
        );
      } else if (activePreset === 'afc-fan') {
        afcRotorGroup.position.y = THREE.MathUtils.damp(
          afcRotorGroup.position.y,
          1.62 + targetExplode * 0.65,
          6,
          delta,
        );
        afcShroudRing.position.y = THREE.MathUtils.damp(
          afcShroudRing.position.y,
          1.56 + targetExplode * 0.35,
          6,
          delta,
        );
        afcBeltGuard.position.y = THREE.MathUtils.damp(
          afcBeltGuard.position.y,
          0.92 - targetExplode * 0.28,
          6,
          delta,
        );
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener(
        'webglcontextlost',
        handleContextLost,
      );
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        handleContextRestored,
      );
      controls.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material.dispose();
          }
        } else if ((obj as THREE.Points).isPoints) {
          const pts = obj as THREE.Points;
          pts.geometry.dispose();
          if (Array.isArray(pts.material)) {
            pts.material.forEach((m) => m.dispose());
          } else {
            pts.material.dispose();
          }
        }
      });
      cutawayMats.forEach((m) => m.dispose());
      matSightGlass.dispose();
      floorMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full min-h-[280px] bg-[#001833] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full" />

      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#002247] text-white text-xs font-mono p-4 text-center">
          3D WebGL context paused — restoring hardware view...
        </div>
      )}

      {/* Minimal Top-Left Spec Label (No backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded bg-[#003B73]/92 border border-[#D9232E] text-[11px] font-mono font-semibold text-white">
        {equipmentCode} · {PRESET_TITLES[modelPreset]}
      </div>

      {/* Compact Bottom Control Dock */}
      <div
        className={`absolute left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center max-w-[95%] gap-1.5 sm:gap-2 px-3 py-1.5 rounded-md bg-[#002855]/95 border border-white/25 ${
          compact ? 'bottom-2.5' : 'bottom-3.5'
        }`}
      >
        <button
          type="button"
          onClick={() => setSpinning((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-[#D9232E] hover:bg-[#B8141E] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {spinning ? (
            <>
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pause 3D</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Animate 3D</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => setExploded((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            exploded
              ? 'bg-white text-[#003B73]'
              : 'bg-[#003B73] text-white hover:bg-[#004E98]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{exploded ? 'Assemble' : 'Exploded View'}</span>
        </button>

        <button
          type="button"
          onClick={() => setCutaway((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            cutaway
              ? 'bg-[#38BDF8] text-[#002247]'
              : 'bg-[#003B73] text-white hover:bg-[#004E98]'
          }`}
        >
          <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{cutaway ? 'Solid Casing' : 'Cutaway'}</span>
        </button>

        <button
          type="button"
          onClick={() => setFlushFlow((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            flushFlow
              ? 'bg-[#1F8A70] text-white'
              : 'bg-[#003B73] text-[#CBD5E1] hover:bg-[#004E98]'
          }`}
        >
          <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Flush Flow</span>
        </button>

        <button
          type="button"
          onClick={() => resetCamRef.current?.()}
          aria-label="Reset 3D camera"
          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-[#003B73] hover:bg-[#004E98] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Reset View</span>
        </button>
      </div>
    </div>
  );
}
