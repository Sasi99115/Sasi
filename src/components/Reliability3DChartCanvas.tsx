import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Box, Layers, RotateCcw } from 'lucide-react';

export interface Reliability3DBarItem {
  id: string;
  label: string;
  subLabel: string;
  primaryValue: number;
  secondaryValue: number;
  count: number;
  colorHex: string;
}

interface Reliability3DChartCanvasProps {
  title: string;
  items: Reliability3DBarItem[];
  primaryMetricLabel: string;
  secondaryMetricLabel: string;
  unitSuffix?: string;
  selectedId?: string | null;
  onSelectItem?: (item: Reliability3DBarItem) => void;
}

export default function Reliability3DChartCanvas({
  title,
  items,
  primaryMetricLabel,
  secondaryMetricLabel,
  unitSuffix = 'h',
  selectedId,
  onSelectItem,
}: Reliability3DChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const resetCamRef = useRef<(() => void) | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [hoveredItem, setHoveredItem] = useState<Reliability3DBarItem | null>(null);
  const [showSecondary, setShowSecondary] = useState(true);

  const visibleItems = useMemo(() => items.slice(0, 12), [items]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setWebglError(null);
    let disposed = false;

    const width = Math.max(container.clientWidth || 640, 320);
    const height = Math.max(container.clientHeight || 360, 280);

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError('3D WebGL viewport unavailable in this browser session. Displaying structured telemetry summary below.');
      return;
    }

    const gl = renderer.getContext();
    let isSoftwareGl = false;
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const gpuName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      isSoftwareGl = /SwiftShader|llvmpipe|Software|Mesa/i.test(gpuName);
    } catch {
      isSoftwareGl = false;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor('#080F1A', 1);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#080F1A');
    scene.fog = new THREE.Fog('#080F1A', 22, 54);

    let envRenderTarget: THREE.WebGLRenderTarget | null = null;
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRenderTarget.texture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      // Fallback lighting handles shading cleanly if PMREM fails
    }

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);
    const defaultCamPos = new THREE.Vector3(0, 7.2, 13.5);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.4, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 6;
    controls.maxDistance = 28;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.update();

    resetCamRef.current = () => {
      camera.position.copy(defaultCamPos);
      controls.target.set(0, 1.4, 0);
      controls.update();
      requestRender();
    };

    // Three-point engineering lighting
    const hemi = new THREE.HemisphereLight('#BFDBFE', '#0F172A', 0.65);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFF7ED', 2.0);
    keyLight.position.set(10, 16, 12);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 40;
      keyLight.shadow.camera.left = -12;
      keyLight.shadow.camera.right = 12;
      keyLight.shadow.camera.top = 12;
      keyLight.shadow.camera.bottom = -12;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#38BDF8', 0.9);
    rimLight.position.set(-10, 8, -10);
    scene.add(rimLight);

    // Track geometries & materials for strict cleanup
    const disposables: Array<{ dispose: () => void }> = [];
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      disposables.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      disposables.push(m);
      return m;
    };

    // Base Deck Plate + Precision Grid
    const floorGeo = trackGeo(new THREE.BoxGeometry(22, 0.25, 10));
    const floorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#0F172A',
        roughness: 0.72,
        metalness: 0.3,
      }),
    );
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, -0.13, 0);
    floor.receiveShadow = !isSoftwareGl;
    scene.add(floor);

    const grid = new THREE.GridHelper(22, 22, '#1E3A8A', '#1E293B');
    grid.position.y = 0.01;
    scene.add(grid);

    // Interactive bars
    const interactiveMeshes: THREE.Mesh[] = [];
    const meshToItem = new Map<THREE.Object3D, Reliability3DBarItem>();

    const count = Math.max(visibleItems.length, 1);
    const maxVal = Math.max(
      1,
      ...visibleItems.flatMap((it) => [it.primaryValue, showSecondary ? it.secondaryValue : 0]),
    );
    const spacing = Math.min(1.65, 16 / count);
    const startX = -((count - 1) * spacing) / 2;

    const plinthGeo = trackGeo(new THREE.BoxGeometry(spacing * 0.76, 0.14, 2.3));
    const plinthMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1E293B',
        roughness: 0.45,
        metalness: 0.65,
      }),
    );

    visibleItems.forEach((item, idx) => {
      const x = startX + idx * spacing;

      // Pedestal
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.position.set(x, 0.07, 0);
      scene.add(plinth);

      // Primary column (MTTR or Failure metric)
      const h1 = Math.max(0.22, (item.primaryValue / maxVal) * 5.2);
      const isSelected = selectedId && selectedId === item.id;
      const barGeo1 = trackGeo(new THREE.BoxGeometry(spacing * 0.34, h1, 0.68));
      const barMat1 = trackMat(
        new THREE.MeshStandardMaterial({
          color: isSelected ? '#F59E0B' : item.colorHex || '#38BDF8',
          roughness: 0.25,
          metalness: 0.55,
          emissive: isSelected ? new THREE.Color('#92400E') : new THREE.Color('#000000'),
        }),
      );
      const bar1 = new THREE.Mesh(barGeo1, barMat1);
      bar1.position.set(showSecondary ? x - spacing * 0.17 : x, 0.14 + h1 / 2, -0.32);
      bar1.castShadow = !isSoftwareGl;
      bar1.receiveShadow = !isSoftwareGl;
      scene.add(bar1);
      interactiveMeshes.push(bar1);
      meshToItem.set(bar1, item);

      // Metallic bevel cap
      const capGeo = trackGeo(new THREE.BoxGeometry(spacing * 0.36, 0.08, 0.72));
      const capMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#E2E8F0',
          roughness: 0.2,
          metalness: 0.88,
        }),
      );
      const cap1 = new THREE.Mesh(capGeo, capMat);
      cap1.position.set(bar1.position.x, 0.14 + h1 + 0.04, bar1.position.z);
      scene.add(cap1);

      // Secondary column (Downtime or Method B metric)
      if (showSecondary) {
        const h2 = Math.max(0.18, (item.secondaryValue / maxVal) * 5.2);
        const barGeo2 = trackGeo(new THREE.BoxGeometry(spacing * 0.3, h2, 0.56));
        const barMat2 = trackMat(
          new THREE.MeshStandardMaterial({
            color: '#D9232E',
            roughness: 0.32,
            metalness: 0.45,
          }),
        );
        const bar2 = new THREE.Mesh(barGeo2, barMat2);
        bar2.position.set(x + spacing * 0.18, 0.14 + h2 / 2, 0.42);
        bar2.castShadow = !isSoftwareGl;
        scene.add(bar2);
        interactiveMeshes.push(bar2);
        meshToItem.set(bar2, item);
      }
    });

    // Coalesced rendering loop
    let rafId = 0;
    let renderRequested = false;

    const renderNow = () => {
      if (disposed || !renderer) return;
      renderRequested = false;
      controls.update();
      renderer.render(scene, camera);
    };

    const requestRender = () => {
      if (disposed || renderRequested) return;
      renderRequested = true;
      rafId = window.requestAnimationFrame(renderNow);
    };

    controls.addEventListener('change', requestRender);

    // Throttled pointer raycast
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let lastMoveTime = 0;

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer!.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastMoveTime < 32) return;
      lastMoveTime = now;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length > 0) {
        const matched = meshToItem.get(hits[0].object) || null;
        setHoveredItem(matched);
        renderer!.domElement.style.cursor = 'pointer';
      } else {
        setHoveredItem(null);
        renderer!.domElement.style.cursor = 'grab';
      }
    };

    const handleClick = (ev: MouseEvent) => {
      const rect = renderer!.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length > 0) {
        const matched = meshToItem.get(hits[0].object);
        if (matched && onSelectItem) {
          onSelectItem(matched);
        }
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('click', handleClick);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context lost. Switch view or reset viewport to restore.');
    };
    const handleContextRestored = () => {
      setWebglError(null);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const ro = new ResizeObserver(() => {
      if (!container || !renderer || disposed) return;
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 260);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    // Initial render
    requestRender();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      renderer?.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer?.domElement.removeEventListener('click', handleClick);
      renderer?.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer?.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      disposables.forEach((d) => d.dispose());
      envRenderTarget?.dispose();
      renderer?.dispose();
    };
  }, [visibleItems, showSecondary, selectedId, onSelectItem]);

  return (
    <div className="portal-card">
      <div className="card-hdr-blue px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-white">
        <div className="flex items-center gap-2">
          <Box className="w-4 h-4 shrink-0" />
          <h3 className="text-xs sm:text-sm font-bold tracking-wide uppercase">
            3D Reliability Stage — {title}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSecondary((prev) => !prev)}
            className="px-2.5 py-1 text-[11px] font-semibold bg-white/15 hover:bg-white/25 text-white rounded flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            {showSecondary ? 'Dual Bars On' : 'Primary Bar Only'}
          </button>
          <button
            type="button"
            onClick={() => resetCamRef.current?.()}
            className="px-2.5 py-1 text-[11px] font-semibold bg-white/15 hover:bg-white/25 text-white rounded flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Camera
          </button>
        </div>
      </div>

      {/* Strictly dark 3D viewport stage */}
      <div className="relative bg-[#080F1A] border-b border-[#CBD5E1]">
        {webglError ? (
          <div className="p-6 text-slate-200 text-xs space-y-3 min-h-[280px]">
            <p className="font-semibold text-amber-300">{webglError}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {visibleItems.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => onSelectItem?.(it)}
                  className="text-left p-2.5 rounded bg-[#0F172A] border border-slate-700 hover:border-sky-400 cursor-pointer"
                >
                  <div className="font-mono font-bold text-white text-xs">{it.label}</div>
                  <div className="text-[11px] text-slate-400 truncate">{it.subLabel}</div>
                  <div className="mt-1 font-mono text-[11px] text-sky-300 tabular-nums">
                    {primaryMetricLabel}: {it.primaryValue.toFixed(2)} {unitSuffix}
                    {showSecondary ? ` | ${secondaryMetricLabel}: ${it.secondaryValue.toFixed(2)} ${unitSuffix}` : ''}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="h-[320px] flex flex-col items-center justify-center text-slate-300 text-xs px-4 text-center">
            <p className="font-semibold">No reliability events match the active filter.</p>
            <p className="text-slate-400 mt-1">
              Log corrective breakdown events in the Breakdown Register tab to render 3D telemetry columns.
            </p>
          </div>
        ) : (
          <div ref={containerRef} className="w-full h-[330px]" />
        )}

        {/* Solid-surface floating readout (no backdrop-filter over WebGL) */}
        {hoveredItem && (
          <div className="absolute top-3 left-3 bg-[#0F172A] border border-slate-600 rounded px-3 py-2 text-xs text-slate-100 pointer-events-none shadow-lg max-w-xs">
            <div className="font-mono font-bold text-sky-300">{hoveredItem.label}</div>
            <div className="text-[11px] text-slate-300 truncate">{hoveredItem.subLabel}</div>
            <div className="mt-1 grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums">
              <span>
                {primaryMetricLabel}: <strong>{hoveredItem.primaryValue.toFixed(2)}{unitSuffix}</strong>
              </span>
              {showSecondary && (
                <span className="text-rose-300">
                  {secondaryMetricLabel}: <strong>{hoveredItem.secondaryValue.toFixed(2)}{unitSuffix}</strong>
                </span>
              )}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
              Events included: {hoveredItem.count} (Click column to inspect)
            </div>
          </div>
        )}
      </div>

      {/* Clean legend & interactive bar selector strip */}
      <div className="px-4 py-2.5 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-3 h-3 rounded bg-[#38BDF8] inline-block border border-slate-400" />
            {primaryMetricLabel} ({unitSuffix})
          </span>
          {showSecondary && (
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <span className="w-3 h-3 rounded bg-[#D9232E] inline-block border border-slate-400" />
              {secondaryMetricLabel} ({unitSuffix})
            </span>
          )}
          <span className="text-[11px] text-slate-500">
            Drag to orbit · Scroll to zoom · Click bar to inspect record
          </span>
        </div>
        {visibleItems.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {visibleItems.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectItem?.(item)}
                className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedId === item.id
                    ? 'bg-[#003B73] text-white border-[#003B73]'
                    : 'bg-white text-slate-700 border-[#CBD5E1] hover:border-[#003B73]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
