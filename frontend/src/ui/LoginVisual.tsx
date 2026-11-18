import { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import type { Group } from 'three';

function Sculpture() {
  const group = useRef<Group>(null);
  useFrame((state) => {
    if (!group.current) return;
    group.current.rotation.y = state.clock.elapsedTime * 0.11;
    group.current.rotation.x = -0.28 + Math.sin(state.clock.elapsedTime * 0.28) * 0.035;
  });
  return <group ref={group} rotation={[-0.28, 0.35, 0]}>
    <mesh rotation={[0.5, 0.28, 0]}><torusGeometry args={[1.35, 0.045, 12, 120]} /><meshStandardMaterial color="#ac8de1" metalness={0.75} roughness={0.27} /></mesh>
    <mesh rotation={[1.15, -0.4, 0.18]}><torusGeometry args={[1.01, 0.028, 10, 100]} /><meshStandardMaterial color="#7ed3cb" metalness={0.55} roughness={0.35} /></mesh>
    <mesh rotation={[0.12, 0.4, 0.2]}><icosahedronGeometry args={[0.54, 1]} /><meshStandardMaterial color="#5e477b" metalness={0.6} roughness={0.3} flatShading /></mesh>
    <mesh position={[1.38, 0.62, 0.42]}><sphereGeometry args={[0.075, 12, 12]} /><meshStandardMaterial color="#f0b8a4" emissive="#ad6f65" emissiveIntensity={0.2} /></mesh>
  </group>;
}

export default function LoginVisual() {
  return <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 4.7], fov: 42 }} gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }} aria-hidden="true">
    <ambientLight intensity={1.5} /><directionalLight position={[3, 4, 4]} intensity={2.2} color="#e5d9fa" /><pointLight position={[-3, -2, 2]} intensity={1.6} color="#79c9c2" />
    <Sculpture />
  </Canvas>;
}
