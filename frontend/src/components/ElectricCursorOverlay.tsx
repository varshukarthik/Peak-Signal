import React, { useEffect, useRef } from 'react';

interface SparkBolt {
  points: Array<{ x: number; y: number }>;
  alpha: number;
  decay: number;
  color: string;
  width: number;
}

interface TrailNode {
  x: number;
  y: number;
  age: number;
}

interface IonSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  radius: number;
  color: string;
}

function generateLightningPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  displace: number,
  depth: number
): Array<{ x: number; y: number }> {
  if (depth <= 0) {
    return [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ];
  }
  const midX = (x1 + x2) * 0.5 + (Math.random() - 0.5) * displace;
  const midY = (y1 + y2) * 0.5 + (Math.random() - 0.5) * displace;
  const left = generateLightningPath(x1, y1, midX, midY, displace * 0.55, depth - 1);
  const right = generateLightningPath(midX, midY, x2, y2, displace * 0.55, depth - 1);
  return [...left.slice(0, -1), ...right];
}

export const ElectricCursorOverlay: React.FC<{ enabled?: boolean }> = ({
  enabled = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const enabledRef = useRef(enabled);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const bolts: SparkBolt[] = [];
    const trail: TrailNode[] = [];
    const ions: IonSpark[] = [];

    let cursorX = width * 0.5;
    let cursorY = height * 0.35;
    let prevX = cursorX;
    let prevY = cursorY;
    let pointerActive = false;

    const palette = ['#5E2AE5', '#7C3AED', '#9B6BFF', '#31109F'];

    const spawnArcBolt = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      spread = 28,
      widthPx = 1.8
    ) => {
      if (bolts.length > 36) bolts.shift();
      bolts.push({
        points: generateLightningPath(x1, y1, x2, y2, spread, 3),
        alpha: 0.95,
        decay: 0.06 + Math.random() * 0.04,
        color: palette[Math.floor(Math.random() * palette.length)],
        width: widthPx,
      });
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!enabledRef.current) return;
      pointerActive = true;
      cursorX = e.clientX;
      cursorY = e.clientY;

      const dx = cursorX - prevX;
      const dy = cursorY - prevY;
      const dist = Math.hypot(dx, dy);

      trail.push({ x: cursorX, y: cursorY, age: 0 });
      if (trail.length > 18) trail.shift();

      if (dist > 6) {
        // Primary trailing electric arc along cursor velocity vector
        spawnArcBolt(prevX, prevY, cursorX, cursorY, Math.min(36, dist * 0.65), 2.0);

        // Secondary corona micro-arc branching off cursor tip
        if (Math.random() < 0.65) {
          const angle = Math.random() * Math.PI * 2;
          const reach = 18 + Math.random() * 28;
          spawnArcBolt(
            cursorX,
            cursorY,
            cursorX + Math.cos(angle) * reach,
            cursorY + Math.sin(angle) * reach,
            16,
            1.2
          );
        }

        // Ionized spark particles
        for (let i = 0; i < 2; i++) {
          if (ions.length > 50) ions.shift();
          const ang = Math.random() * Math.PI * 2;
          const spd = 0.8 + Math.random() * 2.6;
          ions.push({
            x: cursorX,
            y: cursorY,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            alpha: 0.9,
            radius: 1.4 + Math.random() * 1.8,
            color: palette[Math.floor(Math.random() * palette.length)],
          });
        }

        prevX = cursorX;
        prevY = cursorY;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!enabledRef.current) return;
      pointerActive = true;
      const cx = e.clientX;
      const cy = e.clientY;
      // Radial 7-branch electrical discharge burst on click
      const branches = 7;
      for (let i = 0; i < branches; i++) {
        const angle = (i / branches) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
        const radius = 38 + Math.random() * 44;
        spawnArcBolt(
          cx,
          cy,
          cx + Math.cos(angle) * radius,
          cy + Math.sin(angle) * radius,
          26,
          2.2
        );
      }

      for (let i = 0; i < 12; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.5 + Math.random() * 4.2;
        ions.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          alpha: 1.0,
          radius: 1.8 + Math.random() * 2.0,
          color: palette[Math.floor(Math.random() * palette.length)],
        });
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });

    let rafId = 0;
    let tickCount = 0;

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      if (enabledRef.current && pointerActive) {
        tickCount++;

        // Idle corona crackle around stationary cursor every few frames
        if (tickCount % 7 === 0) {
          const angle = Math.random() * Math.PI * 2;
          const r = 14 + Math.random() * 18;
          spawnArcBolt(
            cursorX,
            cursorY,
            cursorX + Math.cos(angle) * r,
            cursorY + Math.sin(angle) * r,
            12,
            1.1
          );
        }

        // Draw subtle plasma aura around cursor tip
        const aura = ctx.createRadialGradient(cursorX, cursorY, 2, cursorX, cursorY, 24);
        aura.addColorStop(0, 'rgba(94, 42, 229, 0.25)');
        aura.addColorStop(0.5, 'rgba(139, 92, 246, 0.10)');
        aura.addColorStop(1, 'rgba(250, 249, 254, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(cursorX, cursorY, 24, 0, Math.PI * 2);
        ctx.fill();

        // Draw jittering electric spline along recent cursor trail
        if (trail.length > 2) {
          ctx.save();
          ctx.beginPath();
          for (let i = 0; i < trail.length; i++) {
            const node = trail[i];
            node.age += 1;
            const jitterX = (Math.random() - 0.5) * 4.5;
            const jitterY = (Math.random() - 0.5) * 4.5;
            if (i === 0) ctx.moveTo(node.x + jitterX, node.y + jitterY);
            else ctx.lineTo(node.x + jitterX, node.y + jitterY);
          }
          ctx.strokeStyle = 'rgba(124, 58, 237, 0.38)';
          ctx.lineWidth = 1.6;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
          ctx.restore();

          while (trail.length > 0 && trail[0].age > 14) {
            trail.shift();
          }
        }

        // Draw branching lightning bolts
        for (let i = bolts.length - 1; i >= 0; i--) {
          const b = bolts[i];
          b.alpha -= b.decay;
          if (b.alpha <= 0) {
            bolts.splice(i, 1);
            continue;
          }

          ctx.save();
          ctx.globalAlpha = Math.max(0, b.alpha);
          ctx.strokeStyle = b.color;
          ctx.lineWidth = b.width;
          ctx.shadowColor = '#7C3AED';
          ctx.shadowBlur = 8;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          ctx.beginPath();
          for (let p = 0; p < b.points.length; p++) {
            const pt = b.points[p];
            if (p === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          ctx.stroke();

          // High-voltage white-violet inner filament core
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(0.6, b.width * 0.4);
          ctx.stroke();
          ctx.restore();
        }

        // Draw ionized spark particles
        for (let i = ions.length - 1; i >= 0; i--) {
          const sp = ions[i];
          sp.x += sp.vx;
          sp.y += sp.vy;
          sp.vx *= 0.94;
          sp.vy *= 0.94;
          sp.alpha -= 0.045;
          if (sp.alpha <= 0) {
            ions.splice(i, 1);
            continue;
          }

          ctx.save();
          ctx.globalAlpha = Math.max(0, sp.alpha);
          ctx.fillStyle = sp.color;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-50"
      aria-hidden="true"
    />
  );
};
