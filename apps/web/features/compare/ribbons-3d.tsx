'use client';

/**
 * History as ribbons in 3D: time runs left to right, the value rises, and each country or
 * asset is its own ribbon in depth. Drag to turn it, scroll to zoom, hover for a reading.
 * A third axis of real data (series × time × value) is what earns this view its 3D (docs/16).
 *
 * Loaded with next/dynamic (no SSR); renders on demand, so an idle scene costs no frames.
 */

import { Html, Line, OrbitControls } from '@react-three/drei';
import { Canvas, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';

export interface RibbonSeries {
  name: string;
  color: string;
  points: { label: string; value: number }[];
}

const W = 10; // time axis length
const H = 3.6; // value axis height
const GAP = 1.5; // spacing between ribbons

interface Hover {
  series: number;
  index: number;
}

export default function Ribbons3D({
  series,
  format,
  height = 420,
}: {
  series: RibbonSeries[];
  format: (v: number) => string;
  height?: number;
}) {
  const [hover, setHover] = useState<Hover | null>(null);
  const { min, max } = useMemo(() => {
    const all = series.flatMap((s) => s.points.map((p) => p.value));
    const lo = Math.min(0, ...all);
    const hi = Math.max(...all);
    return { min: lo, max: hi > lo ? hi : lo + 1 };
  }, [series]);
  // Stable while the data is, so ribbon geometry is not rebuilt on every hover.
  const y = useCallback((v: number) => ((v - min) / (max - min)) * H, [min, max]);
  const depth = (series.length - 1) * GAP;
  const zero = y(0);

  return (
    <div style={{ height }} className="relative">
      <Canvas
        frameloop="demand"
        dpr={[1, 1.75]}
        camera={{ position: [W * 0.55, H * 1.6, depth + 9.5], fov: 38 }}
        gl={{ antialias: true, alpha: true }}
        onPointerMissed={() => setHover(null)}
      >
        <ambientLight intensity={0.9} />
        <directionalLight position={[4, 8, 6]} intensity={0.8} />
        <group position={[-W / 2, -H / 2, -depth / 2]}>
          <Floor depth={depth} zeroY={zero} />
          {series.map((s, si) => (
            <Ribbon
              key={s.name}
              s={s}
              z={si * GAP}
              y={y}
              zeroY={zero}
              hovered={hover?.series === si ? hover.index : null}
              onHover={(index) => setHover(index === null ? null : { series: si, index })}
            />
          ))}
          {/* Axis labels */}
          <Html position={[0, -0.35, depth + 0.6]} center className="ribbon-label">
            {series[0]?.points[0]?.label}
          </Html>
          <Html position={[W, -0.35, depth + 0.6]} center className="ribbon-label">
            {series[0]?.points.at(-1)?.label}
          </Html>
          <Html position={[-0.3, H, -0.2]} center className="ribbon-label">
            {format(max)}
          </Html>
          {min < 0 && (
            <Html position={[-0.3, zero, -0.2]} center className="ribbon-label">
              {format(0)}
            </Html>
          )}
          {hover && series[hover.series]?.points[hover.index] && (
            <Html
              position={[
                (hover.index / Math.max(1, series[hover.series]!.points.length - 1)) * W,
                y(series[hover.series]!.points[hover.index]!.value) + 0.35,
                hover.series * GAP,
              ]}
              center
              zIndexRange={[20, 10]}
            >
              <div className="pointer-events-none rounded-[10px] bg-site-ink px-2.5 py-1.5 text-[12px] whitespace-nowrap text-white shadow-soft-md">
                <span className="block font-semibold">{series[hover.series]!.name}</span>
                {series[hover.series]!.points[hover.index]!.label}:{' '}
                {format(series[hover.series]!.points[hover.index]!.value)}
              </div>
            </Html>
          )}
        </group>
        <OrbitControls
          makeDefault
          enablePan={false}
          enableDamping
          minDistance={8}
          maxDistance={28}
          minPolarAngle={0.25}
          maxPolarAngle={Math.PI / 2.05}
        />
      </Canvas>
    </div>
  );
}

function Floor({ depth, zeroY }: { depth: number; zeroY: number }) {
  const lines = useMemo(() => {
    const out: [number, number, number][][] = [];
    for (let i = 0; i <= 10; i++) {
      const x = (i / 10) * W;
      out.push([
        [x, 0, -0.6],
        [x, 0, depth + 0.6],
      ]);
    }
    return out;
  }, [depth]);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, -0.001, depth / 2]}>
        <planeGeometry args={[W + 0.8, depth + 1.6]} />
        <meshBasicMaterial color="#eaf3f8" transparent opacity={0.7} />
      </mesh>
      {lines.map((pts, i) => (
        <Line key={i} points={pts} color="#c8d6dd" lineWidth={0.6} />
      ))}
      {zeroY > 0 && (
        <Line
          points={[
            [0, zeroY, -0.6],
            [W, zeroY, -0.6],
          ]}
          color="#939c97"
          lineWidth={0.8}
          dashed
          dashSize={0.15}
          gapSize={0.12}
        />
      )}
    </group>
  );
}

function Ribbon({
  s,
  z,
  y,
  zeroY,
  hovered,
  onHover,
}: {
  s: RibbonSeries;
  z: number;
  y: (v: number) => number;
  zeroY: number;
  hovered: number | null;
  onHover: (index: number | null) => void;
}) {
  const n = s.points.length;
  const { geometry, top } = useMemo(() => {
    const pos: number[] = [];
    const idx: number[] = [];
    const topPts: [number, number, number][] = [];
    s.points.forEach((p, i) => {
      const x = (i / Math.max(1, n - 1)) * W;
      const v = y(p.value);
      pos.push(x, zeroY, z, x, v, z);
      topPts.push([x, v, z]);
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return { geometry: g, top: topPts };
  }, [s.points, n, y, z, zeroY]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const move = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const local = e.object.worldToLocal(e.point.clone());
    onHover(Math.max(0, Math.min(n - 1, Math.round((local.x / W) * (n - 1)))));
  };
  const point = hovered !== null ? top[hovered] : null;

  return (
    <group>
      <mesh geometry={geometry} onPointerMove={move} onPointerOut={() => onHover(null)}>
        <meshStandardMaterial
          color={s.color}
          transparent
          opacity={0.28}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {top.length > 1 && <Line points={top} color={s.color} lineWidth={2.4} />}
      <Html position={[W + 0.35, top.at(-1)?.[1] ?? 0, z]} className="ribbon-label ribbon-name">
        <span style={{ color: s.color }}>{s.name}</span>
      </Html>
      {point && (
        <mesh position={point}>
          <sphereGeometry args={[0.09, 16, 16]} />
          <meshBasicMaterial color={s.color} />
        </mesh>
      )}
    </group>
  );
}
