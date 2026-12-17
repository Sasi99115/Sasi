import { useEffect, useRef } from 'react';
import type {
  EquipmentDemoType,
  MwpVideoChapter,
  SealPlanDiagramId,
} from '../data/mwpContent';

interface AnimatedEngineeringCanvasProps {
  mode: 'seal-plan' | 'equipment-demo';
  diagramId: SealPlanDiagramId | EquipmentDemoType;
  codeLabel: string;
  titleLabel: string;
  posterImage: string;
  currentTime: number;
  isPlaying: boolean;
  captionsOn: boolean;
  activeChapter?: MwpVideoChapter;
  captionText?: string;
}

function drawFlowDots(
  ctx: CanvasRenderingContext2D,
  points: [number, number][],
  phase: number,
  color: string,
  dotCount = 4,
) {
  if (points.length < 2) return;
  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const dx = points[i + 1][0] - points[i][0];
    const dy = points[i + 1][1] - points[i][1];
    const len = Math.hypot(dx, dy);
    segLengths.push(len);
    totalLen += len;
  }
  if (totalLen === 0) return;

  for (let d = 0; d < dotCount; d += 1) {
    const dist = (((phase + d / dotCount) % 1) + 1) % 1 * totalLen;
    let acc = 0;
    for (let s = 0; s < segLengths.length; s += 1) {
      if (acc + segLengths[s] >= dist || s === segLengths.length - 1) {
        const localT = (dist - acc) / Math.max(segLengths[s], 0.001);
        const x =
          points[s][0] + (points[s + 1][0] - points[s][0]) * localT;
        const y =
          points[s][1] + (points[s + 1][1] - points[s][1]) * localT;

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#002247';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        break;
      }
      acc += segLengths[s];
    }
  }
}

function drawPipe(
  ctx: CanvasRenderingContext2D,
  points: [number, number][],
  strokeStyle: string,
  lineWidth = 6,
) {
  if (points.length < 2) return;
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i][0], points[i][1]);
  }
  ctx.stroke();
  ctx.restore();
}

export function AnimatedEngineeringCanvas({
  mode,
  diagramId,
  codeLabel,
  titleLabel,
  posterImage,
  currentTime,
  isPlaying,
  captionsOn,
  activeChapter,
  captionText,
}: AnimatedEngineeringCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animPhaseRef = useRef(0);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = posterImage;
    imgRef.current = img;
  }, [posterImage]);

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      if (isPlaying) {
        animPhaseRef.current = (animPhaseRef.current + dt * 0.45) % 1000;
      } else {
        animPhaseRef.current = currentTime * 0.35;
      }

      const phase = animPhaseRef.current;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;

      // 1. Deep Blue Technical Base + Subtle Blueprint Grid
      ctx.fillStyle = '#001833';
      ctx.fillRect(0, 0, w, h);

      // Left Cutaway Visual Card (Animated slow ken-burns / parallax)
      const img = imgRef.current;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(26, 78, 360, 276, 8);
      ctx.clip();
      if (img && img.complete && img.naturalWidth > 0) {
        const zoom = 1.03 + Math.sin(phase * 1.4) * 0.025;
        const panX = Math.cos(phase * 1.1) * 6;
        const scale = Math.max(360 / img.naturalWidth, 276 / img.naturalHeight) * zoom;
        const drawW = img.naturalWidth * scale;
        const drawH = img.naturalHeight * scale;
        ctx.drawImage(
          img,
          26 + (360 - drawW) / 2 + panX,
          78 + (276 - drawH) / 2,
          drawW,
          drawH,
        );
      } else {
        ctx.fillStyle = '#002B5B';
        ctx.fillRect(26, 78, 360, 276);
      }
      const imgShade = ctx.createLinearGradient(26, 78, 26, 354);
      imgShade.addColorStop(0, 'rgba(0,34,71,0.15)');
      imgShade.addColorStop(1, 'rgba(0,34,71,0.55)');
      ctx.fillStyle = imgShade;
      ctx.fillRect(26, 78, 360, 276);
      ctx.restore();

      ctx.strokeStyle = '#1A4B84';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(26, 78, 360, 276, 8);
      ctx.stroke();

      // Right Animated Schematic Viewport Box
      const sx = 408;
      const sy = 78;
      const sw = 526;
      const sh = 276;
      ctx.fillStyle = '#002247';
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, 8);
      ctx.fill();
      ctx.strokeStyle = '#1A4B84';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Blueprint grid inside right animated stage
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      for (let gx = sx + 28; gx < sx + sw; gx += 28) {
        ctx.beginPath();
        ctx.moveTo(gx, sy);
        ctx.lineTo(gx, sy + sh);
        ctx.stroke();
      }
      for (let gy = sy + 28; gy < sy + sh; gy += 28) {
        ctx.beginPath();
        ctx.moveTo(sx, gy);
        ctx.lineTo(sx + sw, gy);
        ctx.stroke();
      }
      ctx.restore();

      // Top Header Banner
      ctx.fillStyle = '#003B73';
      ctx.fillRect(26, 20, w - 52, 42);
      ctx.strokeStyle = '#D51920';
      ctx.lineWidth = 2;
      ctx.strokeRect(26, 20, w - 52, 42);

      ctx.fillStyle = '#D51920';
      ctx.fillRect(36, 29, 114, 24);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.fillText(codeLabel.slice(0, 12), 45, 45);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(titleLabel.slice(0, 62), 164, 46);

      // 2. Render Animated Schematic Based on Mode
      if (mode === 'seal-plan') {
        drawSealPlanSchematic(
          ctx,
          diagramId as SealPlanDiagramId,
          sx,
          sy,
          sw,
          sh,
          phase,
        );
      } else {
        drawEquipmentDemoSchematic(
          ctx,
          diagramId as EquipmentDemoType,
          sx,
          sy,
          sw,
          sh,
          phase,
        );
      }

      // 3. Captions Overlay Footer
      if (captionsOn && (activeChapter || captionText)) {
        ctx.fillStyle = 'rgba(0, 24, 51, 0.96)';
        ctx.fillRect(26, h - 166, w - 52, 140);
        ctx.strokeStyle = '#1A4B84';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(26, h - 166, w - 52, 140);

        ctx.fillStyle = '#D51920';
        ctx.fillRect(26, h - 166, w - 52, 4);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(activeChapter?.label || 'Synchronized Narration', 46, h - 134);

        ctx.fillStyle = '#E6EEF8';
        ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
        const displayLine = captionText || activeChapter?.instruction || '';
        const words = displayLine.split(' ');
        let line = '';
        let y = h - 102;
        const maxWidth = w - 92;
        for (let n = 0; n < words.length; n += 1) {
          const testLine = `${line}${words[n]} `;
          if (ctx.measureText(testLine).width > maxWidth && n > 0) {
            ctx.fillText(line.trim(), 46, y);
            line = `${words[n]} `;
            y += 24;
          } else {
            line = testLine;
          }
        }
        ctx.fillText(line.trim(), 46, y);
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(performance.now());
    return () => cancelAnimationFrame(rafId);
  }, [
    mode,
    diagramId,
    codeLabel,
    titleLabel,
    currentTime,
    isPlaying,
    captionsOn,
    activeChapter,
    captionText,
  ]);

  return (
    <canvas
      ref={canvasRef}
      width={960}
      height={540}
      className="w-full h-full object-cover bg-[#001833]"
    />
  );
}

function drawSealPlanSchematic(
  ctx: CanvasRenderingContext2D,
  plan: SealPlanDiagramId,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  phase: number,
) {
  const cy = sy + sh * 0.62;
  const sealX = sx + 150;

  // Pump Casing + Seal Chamber Housing
  ctx.fillStyle = '#003B73';
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.fillRect(sx + 38, cy - 64, 158, 128);
  ctx.strokeRect(sx + 38, cy - 64, 158, 128);

  // Rotating Steel Shaft
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(sx + 20, cy - 16, 224, 32);

  // Animated shaft rotation stripes
  ctx.save();
  ctx.beginPath();
  ctx.rect(sx + 20, cy - 16, 224, 32);
  ctx.clip();
  ctx.fillStyle = '#003B73';
  const offset = (phase * 60) % 28;
  for (let x = sx + 10; x < sx + 260; x += 28) {
    ctx.fillRect(x, cy - 16 + offset - 14, 10, 8);
  }
  ctx.restore();

  // Mechanical Seal Faces (Red rotating ring + White stationary seat)
  ctx.fillStyle = '#D51920';
  ctx.fillRect(sealX - 18, cy - 34, 14, 18);
  ctx.fillRect(sealX - 18, cy + 16, 14, 18);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(sealX - 4, cy - 34, 10, 18);
  ctx.fillRect(sealX - 4, cy + 16, 10, 18);

  if (plan === 'plan-52' || plan === 'plan-53a' || plan === 'plan-54' || plan === 'plan-74') {
    // Outboard Secondary Seal Faces
    ctx.fillStyle = '#D51920';
    ctx.fillRect(sealX + 26, cy - 34, 12, 18);
    ctx.fillRect(sealX + 26, cy + 16, 12, 18);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillText('SEAL CHAMBER', sx + 48, cy + 82);

  // Plan-Specific Animated Hydraulic Loops & Equipment
  if (plan === 'plan-11') {
    const path: [number, number][] = [
      [sx + 68, cy - 64],
      [sx + 68, sy + 52],
      [sx + 240, sy + 52],
      [sx + 240, cy - 38],
      [sealX + 10, cy - 38],
    ];
    drawPipe(ctx, path, '#1A4B84', 7);
    drawFlowDots(ctx, path, phase, '#D51920', 5);

    // Orifice symbol
    ctx.fillStyle = '#D51920';
    ctx.fillRect(sx + 148, sy + 40, 22, 24);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('ORIFICE ≥3mm', sx + 114, sy + 32);
    ctx.fillText('DISCHARGE TAP', sx + 40, sy + 32);
  } else if (plan === 'plan-21') {
    const path: [number, number][] = [
      [sx + 68, cy - 64],
      [sx + 68, sy + 46],
      [sx + 365, sy + 46],
      [sx + 365, cy - 38],
      [sealX + 10, cy - 38],
    ];
    drawPipe(ctx, path, '#1A4B84', 7);
    drawFlowDots(ctx, path, phase, '#D51920', 5);

    // Seal Cooler Box
    ctx.fillStyle = '#003B73';
    ctx.fillRect(sx + 295, sy + 24, 118, 56);
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeRect(sx + 295, sy + 24, 118, 56);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('SEAL COOLER', sx + 310, sy + 56);
    ctx.fillText('ORIFICE', sx + 148, sy + 34);
  } else if (plan === 'plan-23') {
    const outPath: [number, number][] = [
      [sealX + 8, cy - 42],
      [sealX + 8, sy + 48],
      [sx + 320, sy + 48],
    ];
    const retPath: [number, number][] = [
      [sx + 400, sy + 48],
      [sx + 465, sy + 48],
      [sx + 465, cy + 44],
      [sealX + 8, cy + 44],
    ];
    drawPipe(ctx, outPath, '#D51920', 6);
    drawPipe(ctx, retPath, '#FFFFFF', 6);
    drawFlowDots(ctx, outPath, phase, '#FFFFFF', 3);
    drawFlowDots(ctx, retPath, phase, '#D51920', 4);

    ctx.fillStyle = '#003B73';
    ctx.fillRect(sx + 305, sy + 22, 120, 52);
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeRect(sx + 305, sy + 22, 120, 52);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('OVERHEAD COOLER', sx + 312, sy + 52);
    ctx.fillText('PUMPING RING LOOP', sx + 260, cy + 68);
  } else if (plan === 'plan-32') {
    const extPath: [number, number][] = [
      [sx + 480, sy + 58],
      [sx + 250, sy + 58],
      [sx + 250, cy - 38],
      [sealX + 4, cy - 38],
    ];
    drawPipe(ctx, extPath, '#FFFFFF', 7);
    drawFlowDots(ctx, extPath, phase, '#D51920', 5);

    ctx.fillStyle = '#D51920';
    ctx.fillRect(sx + 392, sy + 38, 108, 40);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('CLEAN FLUSH', sx + 404, sy + 62);
    ctx.fillText('P > PROCESS (+1.5 BAR)', sx + 275, sy + 104);
  } else if (plan === 'plan-52' || plan === 'plan-53a') {
    // Buffer / Barrier Vessel on right
    const potX = sx + 360;
    const potY = sy + 56;
    ctx.fillStyle = '#003B73';
    ctx.fillRect(potX, potY, 96, 130);
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeRect(potX, potY, 96, 130);

    // Liquid level inside pot
    ctx.fillStyle = '#D51920';
    ctx.fillRect(potX + 4, potY + 58, 88, 68);

    const supplyPath: [number, number][] = [
      [potX, potY + 114],
      [sealX + 18, potY + 114],
      [sealX + 18, cy - 36],
    ];
    const returnPath: [number, number][] = [
      [sealX + 18, cy - 64],
      [sealX + 18, potY + 62],
      [potX, potY + 62],
    ];
    drawPipe(ctx, supplyPath, '#FFFFFF', 6);
    drawPipe(ctx, returnPath, '#D51920', 6);
    drawFlowDots(ctx, supplyPath, phase, '#D51920', 3);
    drawFlowDots(ctx, returnPath, phase, '#FFFFFF', 3);

    ctx.fillStyle = '#FFFFFF';
    if (plan === 'plan-52') {
      const ventPath: [number, number][] = [
        [potX + 48, potY],
        [potX + 48, sy + 18],
        [sx + 495, sy + 18],
      ];
      drawPipe(ctx, ventPath, '#D51920', 4);
      drawFlowDots(ctx, ventPath, phase, '#FFFFFF', 2);
      ctx.fillText('VENT TO FLARE', sx + 390, sy + 36);
      ctx.fillText('BUFFER POT', potX + 10, potY + 42);
    } else {
      ctx.fillText('N2 +2.0 BAR', potX + 8, potY + 28);
      ctx.fillText('BARRIER POT', potX + 8, potY + 46);
    }
  } else if (plan === 'plan-54') {
    const skidX = sx + 340;
    const skidY = sy + 64;
    ctx.fillStyle = '#003B73';
    ctx.fillRect(skidX, skidY, 150, 128);
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeRect(skidX, skidY, 150, 128);

    ctx.fillStyle = '#D51920';
    ctx.beginPath();
    ctx.arc(skidX + 44, skidY + 64, 22, 0, Math.PI * 2);
    ctx.fill();

    const feedPath: [number, number][] = [
      [skidX, skidY + 94],
      [sealX + 18, skidY + 94],
      [sealX + 18, cy - 36],
    ];
    const retPath: [number, number][] = [
      [sealX + 18, cy - 64],
      [sealX + 18, skidY + 34],
      [skidX, skidY + 34],
    ];
    drawPipe(ctx, feedPath, '#FFFFFF', 6);
    drawPipe(ctx, retPath, '#D51920', 6);
    drawFlowDots(ctx, feedPath, phase, '#D51920', 4);
    drawFlowDots(ctx, retPath, phase, '#FFFFFF', 4);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('MOTOR PUMP', skidX + 54, skidY + 42);
    ctx.fillText('BARRIER SKID', skidX + 34, skidY + 114);
  } else if (plan === 'plan-62') {
    const quenchPath: [number, number][] = [
      [sx + 460, sy + 50],
      [sealX + 38, sy + 50],
      [sealX + 38, cy - 38],
      [sealX + 38, cy + 72],
    ];
    drawPipe(ctx, quenchPath, '#FFFFFF', 6);
    drawFlowDots(ctx, quenchPath, phase, '#D51920', 5);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('STEAM / N2 QUENCH', sx + 280, sy + 38);
    ctx.fillText('DRAIN TO SEWER', sealX + 50, cy + 76);
  } else if (plan === 'plan-74') {
    const panelX = sx + 340;
    const panelY = sy + 50;
    ctx.fillStyle = '#003B73';
    ctx.fillRect(panelX, panelY, 152, 130);
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeRect(panelX, panelY, 152, 130);

    const gasPath: [number, number][] = [
      [panelX, panelY + 80],
      [sealX + 16, panelY + 80],
      [sealX + 16, cy - 34],
    ];
    drawPipe(ctx, gasPath, '#FFFFFF', 6);
    drawFlowDots(ctx, gasPath, phase, '#D51920', 5);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('DRY N2 PANEL', panelX + 26, panelY + 32);
    ctx.fillText('3µm COALESCER', panelX + 20, panelY + 58);
    ctx.fillText('GAS FILM 3-5 µm', sealX + 46, cy + 82);
  }
}

function drawEquipmentDemoSchematic(
  ctx: CanvasRenderingContext2D,
  eqType: EquipmentDemoType,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  phase: number,
) {
  const cx = sx + sw * 0.52;
  const cy = sy + sh * 0.52;

  if (eqType === 'centrifugal' || eqType === 'compressor') {
    // Rotating Impeller + Suction/Discharge Flow
    const suction: [number, number][] = [
      [sx + 40, cy],
      [cx - 58, cy],
    ];
    const discharge: [number, number][] = [
      [cx + 42, cy - 48],
      [cx + 42, sy + 24],
    ];
    drawPipe(ctx, suction, '#1A4B84', 10);
    drawPipe(ctx, discharge, '#D51920', 10);
    drawFlowDots(ctx, suction, phase, '#FFFFFF', 3);
    drawFlowDots(ctx, discharge, phase, '#FFFFFF', 3);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 62, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(phase * 3.2);
    for (let i = 0; i < 6; i += 1) {
      ctx.rotate(Math.PI / 3);
      ctx.strokeStyle = '#D51920';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.quadraticCurveTo(28, 18, 52, 8);
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText(
      eqType === 'centrifugal' ? 'VOLUTE IMPELLER · API 610' : 'MULTI-STAGE ROTOR · API 617',
      sx + 32,
      sy + sh - 18,
    );
  } else if (eqType === 'reciprocating') {
    // Animated Crankshaft + Connecting Rod + Piston Stroke + Valves
    const crankX = sx + 120;
    const crankY = cy + 10;
    const crankR = 32;
    const theta = phase * 3.5;
    const pinX = crankX + Math.cos(theta) * crankR;
    const pinY = crankY + Math.sin(theta) * crankR;
    const pistonX = crankX + 170 + Math.cos(theta) * crankR;

    // Cylinder Liner
    ctx.fillStyle = '#003B73';
    ctx.fillRect(sx + 250, crankY - 46, 200, 92);
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeRect(sx + 250, crankY - 46, 200, 92);

    // Piston
    ctx.fillStyle = '#D51920';
    ctx.fillRect(pistonX, crankY - 40, 38, 80);

    // Connecting rod & Crank circle
    drawPipe(ctx, [[pinX, pinY], [pistonX, crankY]], '#FFFFFF', 6);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(crankX, crankY, crankR, 0, Math.PI * 2);
    ctx.stroke();

    // Pulsing suction & discharge plate valves
    const dischargeOpen = Math.cos(theta) > 0;
    ctx.fillStyle = dischargeOpen ? '#D51920' : '#FFFFFF';
    ctx.fillRect(sx + 390, crankY - 64, 34, 14);
    ctx.fillStyle = !dischargeOpen ? '#D51920' : '#FFFFFF';
    ctx.fillRect(sx + 390, crankY + 50, 34, 14);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText('PISTON STROKE & PLATE VALVES · API 618', sx + 32, sy + sh - 18);
  } else if (eqType === 'turbine') {
    // Steam jet flow across spinning turbine blades
    const steamPipe: [number, number][] = [
      [sx + 40, cy - 35],
      [sx + 475, cy - 35],
    ];
    drawPipe(ctx, steamPipe, '#D51920', 12);
    drawFlowDots(ctx, steamPipe, phase, '#FFFFFF', 6);

    for (let s = 0; s < 3; s += 1) {
      const bx = sx + 175 + s * 78;
      const pulse = Math.sin(phase * 6 + s) * 6;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(bx, cy - 58 + pulse, 18, 116);
      ctx.fillStyle = '#D51920';
      ctx.fillRect(bx - 10, cy - 12, 38, 24);
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText('STEAM EXPANSION STAGES · API 612', sx + 32, sy + sh - 18);
  } else if (eqType === 'fin-fan') {
    // Rotating overhead fan blades + upward cooling airflow
    ctx.save();
    ctx.translate(cx, cy - 12);
    ctx.rotate(phase * 2.8);
    for (let b = 0; b < 4; b += 1) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = b % 2 === 0 ? '#D51920' : '#FFFFFF';
      ctx.fillRect(10, -8, 66, 16);
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    for (let ax = sx + 100; ax <= sx + 430; ax += 110) {
      drawFlowDots(ctx, [[ax, sy + sh - 36], [ax, sy + 28]], phase, '#FFFFFF', 3);
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText('BLADE PITCH & INDUCED AIRFLOW · API 661', sx + 32, sy + sh - 18);
  } else if (eqType === 'gearbox') {
    // Two meshing rotating gears
    const g1x = cx - 52;
    const g2x = cx + 52;
    const drawGear = (gx: number, r: number, dir: number, color: string) => {
      ctx.save();
      ctx.translate(gx, cy);
      ctx.rotate(phase * 2.2 * dir);
      ctx.strokeStyle = color;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      for (let t = 0; t < 8; t += 1) {
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = color;
        ctx.fillRect(r - 4, -5, 14, 10);
      }
      ctx.restore();
    };
    drawGear(g1x, 42, 1, '#FFFFFF');
    drawGear(g2x, 42, -1, '#D51920');

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText('DOUBLE-HELICAL GEAR MESH · API 613', sx + 32, sy + sh - 18);
  } else if (eqType === 'soot-blower') {
    // Boiler wall box + traveling carriage + reciprocating helical steam lance
    const wallX = sx + 345;
    const travelX = sx + 125 + Math.sin(phase * 2.1) * 44;

    // Beam rail & Boiler wall sleeve
    ctx.fillStyle = '#1A4B84';
    ctx.fillRect(sx + 40, cy + 44, 310, 14);
    ctx.fillStyle = '#003B73';
    ctx.fillRect(wallX, cy - 72, 22, 134);
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeRect(wallX, cy - 72, 22, 134);

    // Poppet steam valve + feed line
    drawPipe(ctx, [[sx + 58, cy - 62], [sx + 58, cy], [travelX, cy]], '#D51920', 8);

    // Traveling Gearbox Carriage
    ctx.fillStyle = '#003B73';
    ctx.fillRect(travelX - 28, cy - 26, 56, 52);
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeRect(travelX - 28, cy - 26, 56, 52);

    // Alloy Lance entering furnace zone + twin opposed steam jets
    const lanceEnd = travelX + 265;
    drawPipe(ctx, [[travelX + 28, cy], [lanceEnd, cy]], '#FFFFFF', 10);
    drawFlowDots(ctx, [[travelX + 28, cy], [lanceEnd, cy]], phase, '#D51920', 4);
    drawFlowDots(ctx, [[lanceEnd - 10, cy], [lanceEnd - 10, cy - 64]], phase, '#FFFFFF', 3);
    drawFlowDots(ctx, [[lanceEnd - 10, cy], [lanceEnd - 10, cy + 64]], phase, '#FFFFFF', 3);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText('FURNACE WALL', wallX - 24, cy - 82);
    ctx.fillText('HELICAL LANCE & POPPET STEAM · BHEL/RIZZI', sx + 32, sy + sh - 18);
  } else if (eqType === 'ht-lt-motor') {
    // Ribbed HT/LT Stator + Spinning Rotor + DE/Insulated-NDE Bearings + RTD/IR Gauge
    const bodyX = cx - 95;
    const bodyY = cy - 48;
    ctx.fillStyle = '#003B73';
    ctx.fillRect(bodyX, bodyY, 190, 96);
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeRect(bodyX, bodyY, 190, 96);

    // Cooling ribs
    for (let r = 1; r <= 4; r += 1) {
      drawPipe(ctx, [[bodyX + 16, bodyY + r * 18], [bodyX + 174, bodyY + r * 18]], '#1A4B84', 4);
    }

    // Spinning rotor shaft
    drawPipe(ctx, [[bodyX - 65, cy], [bodyX + 245, cy]], '#FFFFFF', 10);
    // DE bearing + NDE ceramic-insulated sleeve highlight
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(bodyX + 184, cy - 22, 16, 44);
    ctx.fillStyle = '#D51920';
    ctx.fillRect(bodyX - 10, cy - 22, 16, 44);

    // Top HT terminal box + pulsing Megger IR readout
    ctx.fillStyle = '#D51920';
    ctx.fillRect(cx - 26, bodyY - 34, 52, 34);
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeRect(cx - 26, bodyY - 34, 52, 34);

    const pulseW = 55 + Math.sin(phase * 3) * 14;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(sx + 48, cy + 68, pulseW, 8);
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText('INSULATED NDE', bodyX - 48, cy - 32);
    ctx.fillText('HT 6.6kV / LT 415V PM & INSULATED NDE', sx + 32, sy + sh - 18);
  } else if (eqType === 'afc-fan') {
    // Finned tube bundle cross-section + Belt drive + 4-blade rotating AFC fan
    for (let t = 0; t < 6; t += 1) {
      const tx = sx + 85 + t * 68;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(tx, cy + 56, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1A4B84';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Motor + V-belt loop
    ctx.fillStyle = '#003B73';
    ctx.fillRect(sx + 70, cy + 2, 66, 36);
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeRect(sx + 70, cy + 2, 66, 36);
    drawPipe(ctx, [[sx + 136, cy + 20], [cx, cy + 20]], '#D51920', 6);
    drawFlowDots(ctx, [[sx + 136, cy + 20], [cx, cy + 20]], phase, '#FFFFFF', 3);

    // Overhead 4-blade rotating fan inside shroud
    ctx.save();
    ctx.translate(cx, cy - 34);
    ctx.rotate(phase * 2.8);
    for (let b = 0; b < 4; b += 1) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = b % 2 === 0 ? '#D51920' : '#FFFFFF';
      ctx.fillRect(8, -7, 64, 14);
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    for (let ax = sx + 100; ax <= sx + 430; ax += 110) {
      drawFlowDots(ctx, [[ax, cy + 44], [ax, sy + 20]], phase, '#FFFFFF', 3);
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText('AFC BELT, PITCH ±0.2° & FAN SHAFT · API 661', sx + 32, sy + sh - 18);
  } else {
    // PD Screw / Lube Oil Console circulation loop
    const oilLoop: [number, number][] = [
      [sx + 75, cy + 52],
      [sx + 75, cy - 52],
      [sx + 440, cy - 52],
      [sx + 440, cy + 52],
      [sx + 75, cy + 52],
    ];
    drawPipe(ctx, oilLoop, '#1A4B84', 8);
    drawFlowDots(ctx, oilLoop, phase, '#D51920', 8);

    ctx.fillStyle = '#003B73';
    ctx.fillRect(sx + 180, cy - 76, 150, 48);
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeRect(sx + 180, cy - 76, 150, 48);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText(
      eqType === 'pd-screw' ? 'TWIN SCREW + PRV' : 'DUPLEX 10µm FILTER',
      sx + 198,
      cy - 48,
    );
    ctx.fillText(
      eqType === 'pd-screw' ? 'POSITIVE DISPLACEMENT · API 676' : 'LUBE OIL CONSOLE · API 614',
      sx + 32,
      sy + sh - 18,
    );
  }
}
