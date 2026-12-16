'use client';

import { OrbitControls } from '@react-three/drei';
import { Canvas, type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { easeInOut, pick, type Shape, slerp, toXYZ, uvToLonLat } from './geo';
import { type Paint, paintTexture } from './texture';

/** Ask the camera to fly to a point. A new `id` starts a new flight. */
export interface Flight {
  id: number;
  lat: number;
  lon: number;
  /** Camera distance from the centre (globe radius 1). */
  distance: number;
}

export interface GlobeSceneProps {
  shapes: readonly Shape[];
  paint: Paint;
  /** Where to drop the pin: the selected country's capital or centre. */
  pin: { lat: number; lon: number } | null;
  flight: Flight | null;
  spinning: boolean;
  reduced: boolean;
  onHover: (shape: Shape | null, x: number, y: number) => void;
  onPick: (shape: Shape) => void;
  /** The user grabbed the globe: stop tours and spinning. */
  onGrab: () => void;
}

const START: [number, number] = [22, 55];
const DISTANCE = 3.75;

const glowShader = {
  vertexShader: /* glsl */ `
    varying vec3 vNormal;
    void main() {
      vNormal = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uPower;
    uniform float uBase;
    varying vec3 vNormal;
    void main() {
      float i = pow(max(0.0, uBase - dot(vNormal, vec3(0.0, 0.0, 1.0))), uPower);
      gl_FragColor = vec4(uColor * i, i);
    }`,
};

function Earth({
  shapes,
  paint,
  onHover,
  onPick,
}: Pick<GlobeSceneProps, 'shapes' | 'paint' | 'onHover' | 'onPick'>) {
  const gl = useThree((s) => s.gl);
  const { canvas, texture } = useMemo(() => {
    const small = typeof window !== 'undefined' && window.innerWidth < 768;
    const c = document.createElement('canvas');
    c.width = small ? 2048 : 4096;
    c.height = c.width / 2;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return { canvas: c, texture: t };
  }, []);

  useEffect(() => {
    texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
  }, [gl, texture]);

  useEffect(() => {
    paintTexture(canvas, shapes, paint);
    texture.needsUpdate = true;
  }, [canvas, texture, shapes, paint]);

  useEffect(() => () => texture.dispose(), [texture]);

  const at = (e: ThreeEvent<PointerEvent | MouseEvent>) => {
    if (!e.uv) return null;
    const [lon, lat] = uvToLonLat(e.uv.x, e.uv.y);
    return pick(shapes, lon, lat);
  };

  return (
    <mesh
      onPointerMove={(e) => {
        e.stopPropagation();
        onHover(at(e), e.nativeEvent.clientX, e.nativeEvent.clientY);
      }}
      onPointerOut={() => onHover(null, 0, 0)}
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta > 6) return; // a drag, not a click
        const s = at(e);
        if (s?.iso3) onPick(s);
      }}
    >
      <sphereGeometry args={[1, 128, 96]} />
      <meshStandardMaterial
        map={texture}
        emissiveMap={texture}
        emissive="#ffffff"
        emissiveIntensity={0.42}
        roughness={0.85}
        metalness={0}
      />
    </mesh>
  );
}

function Atmosphere() {
  const outer = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#5fd3a2') },
      uPower: { value: 3.2 },
      uBase: { value: 0.7 },
    }),
    [],
  );
  const rim = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#9ff0cf') },
      uPower: { value: 4.0 },
      uBase: { value: 1.0 },
    }),
    [],
  );
  return (
    <>
      <mesh scale={1.17}>
        <sphereGeometry args={[1, 64, 48]} />
        <shaderMaterial
          {...glowShader}
          uniforms={outer}
          blending={THREE.AdditiveBlending}
          side={THREE.BackSide}
          transparent
          depthWrite={false}
        />
      </mesh>
      <mesh scale={1.003}>
        <sphereGeometry args={[1, 64, 48]} />
        <shaderMaterial
          {...glowShader}
          uniforms={rim}
          blending={THREE.AdditiveBlending}
          transparent
          depthWrite={false}
        />
      </mesh>
    </>
  );
}

function Stars({ reduced }: { reduced: boolean }) {
  const ref = useRef<THREE.Points>(null);
  const geometry = useMemo(() => {
    // Deterministic, so server and client agree and the sky does not jump between renders.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const n = 1600;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1;
      const t = rnd() * Math.PI * 2;
      const r = 24 + rnd() * 26;
      const s = Math.sqrt(1 - u * u);
      pos.set([r * s * Math.cos(t), r * u, r * s * Math.sin(t)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame((_, dt) => {
    if (ref.current && !reduced) ref.current.rotation.y += dt * 0.004;
  });
  return (
    <points ref={ref} geometry={geometry}>
      <pointsMaterial
        color="#e8fff4"
        size={0.09}
        sizeAttenuation
        transparent
        opacity={0.7}
        depthWrite={false}
      />
    </points>
  );
}

function Pin({ lat, lon, reduced }: { lat: number; lon: number; reduced: boolean }) {
  const ring = useRef<THREE.Mesh>(null);
  const { position, quaternion } = useMemo(() => {
    const p = new THREE.Vector3(...toXYZ(lat, lon, 1.004));
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      p.clone().normalize(),
    );
    return { position: p, quaternion: q };
  }, [lat, lon]);
  useFrame(({ clock }) => {
    const m = ring.current;
    if (!m) return;
    const t = reduced ? 0.5 : (clock.elapsedTime % 1.8) / 1.8;
    const s = 0.02 + t * 0.07;
    m.scale.set(s, s, s);
    (m.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t);
  });
  return (
    <group position={position} quaternion={quaternion}>
      <mesh>
        <circleGeometry args={[0.012, 24]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </mesh>
      <mesh ref={ring}>
        <ringGeometry args={[0.8, 1, 48]} />
        <meshBasicMaterial
          color="#b6ffd9"
          transparent
          depthWrite={false}
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 0, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.0025, 0.0025, 0.12, 8]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Flies the camera along a great circle and keeps a light over the viewer's shoulder. */
function Rig({
  flight,
  spinning,
  reduced,
  onGrab,
}: Pick<GlobeSceneProps, 'flight' | 'spinning' | 'reduced' | 'onGrab'>) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  // Distances are tuned for a landscape view; on a tall, narrow screen pull back so the whole
  // globe still fits across the width.
  const aspect = size.height > 0 ? size.width / size.height : 1;
  const k = aspect < 1 ? Math.min(1.9, 1 / aspect ** 0.75) : 1;
  const controls = useRef<OrbitControlsImpl>(null);
  const light = useRef<THREE.DirectionalLight>(null);
  const trip = useRef<{
    from: [number, number, number];
    to: [number, number, number];
    d0: number;
    d1: number;
    t: number;
  } | null>(null);

  useEffect(() => {
    camera.position.set(...toXYZ(START[0], START[1], DISTANCE * k));
    camera.lookAt(0, 0, 0);
    // Only on mount: later resizes keep the user's view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);

  useEffect(() => {
    if (!flight) return;
    const d0 = camera.position.length();
    const from = camera.position.clone().normalize().toArray() as [number, number, number];
    const to = toXYZ(flight.lat, flight.lon, 1);
    trip.current = { from, to, d0, d1: flight.distance * k, t: reduced ? 1 : 0 };
    // Only `flight.id` starts a trip; the other fields come with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flight?.id]);

  useFrame((_, dt) => {
    const tr = trip.current;
    if (tr) {
      tr.t = Math.min(1, tr.t + dt / 1.5);
      const k = easeInOut(tr.t);
      const dir = slerp(tr.from, tr.to, k);
      const d = tr.d0 + (tr.d1 - tr.d0) * k;
      camera.position.set(dir[0] * d, dir[1] * d, dir[2] * d);
      camera.lookAt(0, 0, 0);
      if (tr.t >= 1) trip.current = null;
    }
    controls.current?.update();
    if (light.current) {
      light.current.position.copy(camera.position).multiplyScalar(2);
      light.current.position.y += 1.6;
    }
  });

  return (
    <>
      <ambientLight intensity={0.55} />
      <directionalLight ref={light} intensity={1.5} color="#fff8ec" />
      <OrbitControls
        ref={controls}
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.5}
        zoomSpeed={0.6}
        minDistance={1.7 * k}
        maxDistance={5 * k}
        autoRotate={spinning && !reduced}
        autoRotateSpeed={0.32}
        onStart={() => {
          trip.current = null;
          onGrab();
        }}
      />
    </>
  );
}

/** The globe. Pauses rendering while scrolled out of view. */
export default function GlobeScene(props: GlobeSceneProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), {
      rootMargin: '120px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={wrap} className="h-full w-full">
      <Canvas
        dpr={[1, 2]}
        frameloop={visible ? 'always' : 'never'}
        camera={{ fov: 40, near: 0.1, far: 120 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        onPointerMissed={() => props.onHover(null, 0, 0)}
        fallback={
          <p className="grid h-full place-items-center px-6 text-center text-[15px] text-white/75">
            This browser cannot draw the 3D globe. The flat world map on the Countries page has the
            same figures.
          </p>
        }
        aria-hidden
      >
        <Stars reduced={props.reduced} />
        <Earth
          shapes={props.shapes}
          paint={props.paint}
          onHover={props.onHover}
          onPick={props.onPick}
        />
        <Atmosphere />
        {props.pin && <Pin lat={props.pin.lat} lon={props.pin.lon} reduced={props.reduced} />}
        <Rig
          flight={props.flight}
          spinning={props.spinning}
          reduced={props.reduced}
          onGrab={props.onGrab}
        />
      </Canvas>
    </div>
  );
}
