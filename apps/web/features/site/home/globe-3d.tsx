'use client';

import { Line, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { DAY, loadGlobeShapes, paintTexture } from '@/features/globe/texture';
import { cx } from '@/features/site/ui';

export interface GlobePoint {
  lat: number;
  lon: number;
  /** -1..1 → coral..leaf */
  tone: number;
  /** 0..1 → dot size */
  weight: number;
}

const DEG = Math.PI / 180;

function toVec(lat: number, lon: number, r = 1): THREE.Vector3 {
  const phi = (90 - lat) * DEG;
  const theta = (lon + 180) * DEG;
  return new THREE.Vector3(
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  );
}

const LEAF = new THREE.Color('#16884a');
const LEAF_BRIGHT = new THREE.Color('#2dbd5f');
const CORAL = new THREE.Color('#e0362b');
const SAGE = new THREE.Color('#6e8b77');

function colorFor(t: number): THREE.Color {
  if (t > 0) return SAGE.clone().lerp(t > 0.6 ? LEAF_BRIGHT : LEAF, Math.min(1, t * 1.4));
  return SAGE.clone().lerp(CORAL, Math.min(1, -t * 1.4));
}

const HUBS: [number, number][] = [
  [40.71, -74.0], // New York
  [51.5, -0.12], // London
  [19.07, 72.88], // Mumbai
  [35.68, 139.69], // Tokyo
  [1.35, 103.82], // Singapore
  [50.11, 8.68], // Frankfurt
  [-23.55, -46.63], // São Paulo
  [31.23, 121.47], // Shanghai
  [25.2, 55.27], // Dubai
  [-33.87, 151.21], // Sydney
];
const ROUTES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 4],
  [4, 3],
  [0, 6],
  [5, 8],
  [8, 2],
  [7, 3],
  [3, 9],
  [1, 5],
];

function Arc({ a, b, i }: { a: [number, number]; b: [number, number]; i: number }) {
  const points = useMemo(() => {
    const va = toVec(a[0], a[1], 1.005);
    const vb = toVec(b[0], b[1], 1.005);
    const mid = va.clone().add(vb).multiplyScalar(0.5);
    const lift = 1 + va.distanceTo(vb) * 0.42;
    mid.normalize().multiplyScalar(lift);
    return new THREE.QuadraticBezierCurve3(va, mid, vb).getPoints(48);
  }, [a, b]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ref = useRef<any>(null);
  useFrame((_, dt) => {
    const m = ref.current?.material;
    if (m) m.dashOffset -= dt * 0.25;
  });
  return (
    <Line
      ref={ref}
      points={points}
      color={i % 3 === 0 ? '#c97a1f' : '#16884a'}
      lineWidth={1.4}
      dashed
      dashSize={0.06}
      gapSize={0.04}
      transparent
      opacity={0.75}
    />
  );
}

function Dots({ points }: { points: GlobePoint[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 0, 1);
    points.forEach((p, i) => {
      const pos = toVec(p.lat, p.lon, 1.008);
      q.setFromUnitVectors(up, pos.clone().normalize());
      const s = 0.011 + p.weight * 0.026;
      m.compose(pos, q, new THREE.Vector3(s, s, s));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, colorFor(p.tone));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [points]);
  if (points.length === 0) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, points.length]}>
      <circleGeometry args={[1, 20]} />
      <meshBasicMaterial toneMapped={false} side={THREE.DoubleSide} />
    </instancedMesh>
  );
}

function Graticule() {
  const lines = useMemo(() => {
    const out: THREE.Vector3[][] = [];
    for (let lat = -60; lat <= 60; lat += 30) {
      const pts: THREE.Vector3[] = [];
      for (let lon = -180; lon <= 180; lon += 6) pts.push(toVec(lat, lon, 1.001));
      out.push(pts);
    }
    for (let lon = -180; lon < 180; lon += 30) {
      const pts: THREE.Vector3[] = [];
      for (let lat = -90; lat <= 90; lat += 6) pts.push(toVec(lat, lon, 1.001));
      out.push(pts);
    }
    return out;
  }, []);
  return (
    <>
      {lines.map((pts, i) => (
        <Line key={i} points={pts} color="#9fc9ad" lineWidth={0.6} transparent opacity={0.45} />
      ))}
    </>
  );
}

const atmosphereShader = {
  vertexShader: `
    varying vec3 vNormal;
    void main() {
      vNormal = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    varying vec3 vNormal;
    void main() {
      float i = pow(0.72 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.0);
      gl_FragColor = vec4(0.35, 0.78, 0.55, 1.0) * i;
    }`,
};

const NO_FILLS = {};

/**
 * Land and borders painted onto the sphere, so the globe reads as Earth even before the
 * country data (the dots) arrives. Until the shapes load, the sphere is plain sea.
 */
function useLandTexture(): THREE.CanvasTexture {
  const gl = useThree((s) => s.gl);
  const texture = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 1024;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = DAY.sea[1];
      ctx.fillRect(0, 0, c.width, c.height);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => {
    texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    let live = true;
    loadGlobeShapes()
      .then((shapes) => {
        if (!live) return;
        paintTexture(texture.image as HTMLCanvasElement, shapes, {
          fills: NO_FILLS,
          selected: null,
          focus: null,
          palette: DAY,
        });
        texture.needsUpdate = true;
      })
      .catch(() => {
        /* the plain sea stays; the dots still show */
      });
    return () => {
      live = false;
    };
  }, [gl, texture]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

function Globe({
  points,
  reduced,
  held,
}: {
  points: GlobePoint[];
  reduced: boolean;
  held: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const land = useLandTexture();
  useFrame((_, dt) => {
    // The spin pauses while the globe is held, so a drag turns it exactly as far as the hand moves.
    if (group.current && !reduced && !held) group.current.rotation.y += dt * 0.06;
  });
  return (
    <group rotation={[0.38, -1.9, 0]}>
      <group ref={group}>
        <mesh>
          <sphereGeometry args={[1, 96, 96]} />
          <meshPhysicalMaterial
            map={land}
            color="#ffffff"
            roughness={0.55}
            metalness={0}
            clearcoat={0.45}
            clearcoatRoughness={0.3}
            sheen={0.15}
            sheenColor="#bdd5c4"
          />
        </mesh>
        <Graticule />
        <Dots points={points} />
        {ROUTES.map(([a, b], i) => (
          <Arc key={i} a={HUBS[a]!} b={HUBS[b]!} i={i} />
        ))}
      </group>
      <mesh scale={1.16}>
        <sphereGeometry args={[1, 64, 64]} />
        <shaderMaterial
          {...atmosphereShader}
          blending={THREE.AdditiveBlending}
          side={THREE.BackSide}
          transparent
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

/**
 * Keeps the whole sphere and its glow inside the canvas: on a wide canvas the camera sits at
 * 3.1, and on a narrow one it backs off until the glow (radius 1.16, plus a margin) fits the width.
 */
function FitCamera() {
  const camera = useThree((s) => s.camera);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const halfTan = Math.tan((cam.fov * DEG) / 2);
    const z = Math.max(3.1, 1.22 / (halfTan * aspect));
    cam.position.setLength(z);
    cam.updateProjectionMatrix();
  }, [camera, aspect]);
  return null;
}

/** Interactive globe. Pauses rendering when scrolled out of view. */
export default function Globe3D({ points }: { points: GlobePoint[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), {
      rootMargin: '80px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={wrap}
      className={cx('h-full w-full', held ? 'cursor-grabbing' : 'cursor-grab')}
      title="Drag to turn the globe"
    >
      <Canvas
        dpr={[1, 1.75]}
        frameloop={visible ? 'always' : 'never'}
        camera={{ position: [0, 0, 3.1], fov: 38 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
        aria-hidden
      >
        <ambientLight intensity={1.2} />
        <directionalLight position={[-3, 4, 5]} intensity={1.6} />
        <directionalLight position={[4, -2, -3]} intensity={0.5} color="#a9dcf2" />
        <FitCamera />
        <Globe points={points} reduced={reduced} held={held} />
        <OrbitControls
          enableZoom={false}
          enablePan={false}
          enableDamping
          dampingFactor={0.08}
          rotateSpeed={0.6}
          minPolarAngle={Math.PI * 0.18}
          maxPolarAngle={Math.PI * 0.82}
          onStart={() => setHeld(true)}
          onEnd={() => setHeld(false)}
        />
      </Canvas>
    </div>
  );
}
