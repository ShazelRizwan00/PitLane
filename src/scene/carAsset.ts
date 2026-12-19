import { Component, createElement, useEffect, useMemo, type ReactNode } from 'react';
import { useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { CAR_MODEL_CREDIT } from './modelMode';
import { createXRayHullMaterial } from './XRayMaterial';

export const CAR_LENGTH_METRES = 5.6;
export const CAR_FLOOR_CLEARANCE = 0.012;

export const EMISSIVE_TARGETS: { match: string; color: string; intensity: number }[] = [
  { match: 'rear_light_2', color: '#ff2414', intensity: 6 },
  { match: 'rev_lights', color: '#ff2414', intensity: 2.6 },
  { match: 'indicator_lights', color: '#ffb454', intensity: 1.6 },
  { match: 'discs', color: '#ff5a12', intensity: 2.4 },
  { match: 'kers_blue', color: '#1ec8ff', intensity: 3.4 },
  { match: 'clearled', color: '#ff1e32', intensity: 4.0 },
];

const ALPHA_DECAL_PREFIXES = ['redbull_decals', 'redbull_number', 'sw_decals', 'clearled'];
const INTERNAL_XRAY_PREFIXES = [
  'discs',
  'rear_light_2',
  'rev_lights',
  'indicator_lights',
  'kers_blue',
  'clearled',
  'redbull_steeringwheel',
  'gp21_lcd',
  'gp21_cinture',
  'redbull_wheel_hub',
  'chrome',
  'sidewall',
];

function isPrefixMatch(name: string, prefixes: string[]): boolean {
  const lower = name.toLowerCase();
  return prefixes.some((prefix) => lower.startsWith(prefix));
}

export interface CarMaterialHandles {
  discs: THREE.MeshStandardMaterial[];
  rearLights: THREE.MeshStandardMaterial[];
  revLights: THREE.MeshStandardMaterial[];
  kersLights: THREE.MeshStandardMaterial[];
  paint: THREE.MeshStandardMaterial[];
}

interface MeshMaterialSlot {
  mesh: THREE.Mesh;
  original: THREE.Material | THREE.Material[];
  xrayReplacement: THREE.Material | THREE.Material[];
}

export interface PreparedCar {
  object: THREE.Group;
  materials: CarMaterialHandles;
  xraySlots: MeshMaterialSlot[];
  info: {
    source: 'glb';
    size: { x: number; y: number; z: number };
    meshes: number;
    triangles: number;
    lod: 'desktop' | 'mobile';
    model: string;
    frontAtPlusZ: boolean;
  };
}

export class SceneErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * Normalise an arbitrary car GLB for any PitLane 3D stage.
 *
 * Fixes RB22 decal alpha transparency, preserves doubleSided geometry,
 * corrects matte-satin navy paint roughness, and records original/X-Ray
 * material slots for zero-cost selective X-Ray toggling.
 */
export function prepareCar(
  scene: THREE.Object3D,
  options: { lod: 'desktop' | 'mobile' }
): PreparedCar {
  const source = scene.clone(true);

  let meshes = 0;
  let triangles = 0;
  const clonedMaterials = new Map<THREE.Material, THREE.Material>();
  const handles: CarMaterialHandles = {
    discs: [],
    rearLights: [],
    revLights: [],
    kersLights: [],
    paint: [],
  };
  const xraySlots: MeshMaterialSlot[] = [];

  source.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes += 1;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const geometry = mesh.geometry as THREE.BufferGeometry;
    const position = geometry.getAttribute('position');
    triangles += geometry.index ? geometry.index.count / 3 : (position?.count ?? 0) / 3;

    const mapMaterial = (raw: THREE.Material): THREE.Material => {
      const existing = clonedMaterials.get(raw);
      if (existing) return existing;

      const cloned = raw.clone();
      // Preserve doubleSided from the authored GLB — forcing FrontSide clips aero elements
      cloned.side = raw.side;
      const standard = cloned as THREE.MeshStandardMaterial;
      if (typeof standard.envMapIntensity === 'number') standard.envMapIntensity = 1.15;

      const name = cloned.name.toLowerCase();

      // Fix transparent PNG decal sheets exported with alphaMode: OPAQUE
      if (isPrefixMatch(name, ALPHA_DECAL_PREFIXES)) {
        standard.transparent = true;
        standard.alphaTest = 0.14;
        standard.depthWrite = false;
        standard.polygonOffset = true;
        standard.polygonOffsetFactor = -1;
        standard.polygonOffsetUnits = -1;
        standard.roughness = 0.45;
        standard.metalness = 0.05;
      } else if (name.startsWith('glass')) {
        standard.transparent = true;
        standard.opacity = 0.34;
        standard.roughness = 0.08;
        standard.metalness = 0.15;
        standard.depthWrite = false;
      } else if (name.startsWith('redbull_paint')) {
        // Author exported roughness: 0 (mirror chrome); tune to authentic satin-matte navy
        standard.roughness = 0.34;
        standard.metalness = 0.32;
        standard.envMapIntensity = 1.15;
      } else if (name.startsWith('redbull_carbon')) {
        standard.roughness = 0.48;
        standard.metalness = 0.2;
      }

      const target = EMISSIVE_TARGETS.find((entry) => name.startsWith(entry.match));
      if (target) {
        standard.emissive = new THREE.Color(target.color);
        standard.emissiveIntensity = target.intensity;
      }

      if (name.startsWith('discs')) handles.discs.push(standard);
      else if (name.startsWith('rear_light_2')) handles.rearLights.push(standard);
      else if (name.startsWith('rev_lights')) handles.revLights.push(standard);
      else if (name.startsWith('kers_blue')) handles.kersLights.push(standard);
      else if (name.startsWith('redbull_paint') || name.startsWith('mercedes_paint')) {
        handles.paint.push(standard);
      }

      cloned.needsUpdate = true;
      clonedMaterials.set(raw, cloned);
      return cloned;
    };

    if (Array.isArray(mesh.material)) {
      const mapped = mesh.material.map(mapMaterial);
      mesh.material = mapped;
      xraySlots.push({
        mesh,
        original: mapped,
        xrayReplacement: mapped,
      });
    } else if (mesh.material) {
      const mapped = mapMaterial(mesh.material);
      mesh.material = mapped;
      xraySlots.push({
        mesh,
        original: mapped,
        xrayReplacement: mapped,
      });
    }
  });

  const holder = new THREE.Group();
  holder.add(source);

  const initialSize = new THREE.Box3().setFromObject(holder).getSize(new THREE.Vector3());
  const lengthAxis =
    initialSize.y >= initialSize.z && initialSize.y >= initialSize.x
      ? 'y'
      : initialSize.x >= initialSize.z
        ? 'x'
        : 'z';

  if (lengthAxis === 'y') {
    holder.rotation.x = -Math.PI / 2;
  } else if (lengthAxis === 'x') {
    holder.rotation.y = Math.PI / 2;
  }
  holder.updateMatrixWorld(true);

  const rotated = new THREE.Box3().setFromObject(holder);
  const length = rotated.max.z - rotated.min.z || 1;
  holder.scale.setScalar(CAR_LENGTH_METRES / length);
  holder.updateMatrixWorld(true);

  const fitted = new THREE.Box3().setFromObject(holder);
  const centre = fitted.getCenter(new THREE.Vector3());
  holder.position.x -= centre.x;
  holder.position.z -= centre.z;
  holder.position.y -= fitted.min.y - CAR_FLOOR_CLEARANCE;
  holder.updateMatrixWorld(true);

  const spanAtEnd = (sign: 1 | -1): number => {
    let widest = 0;
    holder.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const box = new THREE.Box3().setFromObject(mesh);
      const boxCenter = box.getCenter(new THREE.Vector3());
      if (Math.sign(boxCenter.z) !== sign || Math.abs(boxCenter.z) < length * 0.26) return;
      widest = Math.max(widest, box.max.x - box.min.x);
    });
    return widest;
  };

  const frontAtPlusZ = spanAtEnd(1) >= spanAtEnd(-1) - 0.08;

  const root = new THREE.Group();
  root.add(holder);
  root.rotation.y = frontAtPlusZ ? 0 : Math.PI;
  root.updateMatrixWorld(true);

  const finalSize = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  return {
    object: root,
    materials: handles,
    xraySlots,
    info: {
      source: 'glb',
      size: {
        x: Math.round(finalSize.x * 100) / 100,
        y: Math.round(finalSize.y * 100) / 100,
        z: Math.round(finalSize.z * 100) / 100,
      },
      meshes,
      triangles: Math.round(triangles),
      lod: options.lod,
      model: CAR_MODEL_CREDIT.title,
      frontAtPlusZ,
    },
  };
}

function applyXRayMode(
  prepared: PreparedCar,
  enabled: boolean,
  xrayHullMat: THREE.ShaderMaterial
): void {
  for (const slot of prepared.xraySlots) {
    if (!enabled) {
      slot.mesh.material = slot.original;
      continue;
    }
    if (Array.isArray(slot.original)) {
      slot.mesh.material = slot.original.map((mat) =>
        isPrefixMatch(mat.name, INTERNAL_XRAY_PREFIXES) ? mat : xrayHullMat
      );
    } else {
      slot.mesh.material = isPrefixMatch(slot.original.name, INTERNAL_XRAY_PREFIXES)
        ? slot.original
        : xrayHullMat;
    }
  }

  for (const mat of prepared.materials.discs) {
    mat.emissiveIntensity = enabled ? 5.6 : 2.4;
  }
  for (const mat of prepared.materials.kersLights) {
    mat.emissiveIntensity = enabled ? 5.2 : 3.4;
  }
}

export function GlbCar({
  path,
  lod,
  xray = false,
  publishDiagnostics = false,
  onPrepared,
}: {
  path: string;
  lod: 'desktop' | 'mobile';
  xray?: boolean;
  publishDiagnostics?: boolean;
  onPrepared?: (prepared: PreparedCar) => void;
}) {
  const gltf = useGLTF(path);
  const invalidate = useThree((state) => state.invalidate);
  const prepared = useMemo(() => prepareCar(gltf.scene, { lod }), [gltf.scene, lod]);
  const xrayHullMat = useMemo(() => createXRayHullMaterial(), []);

  useEffect(() => {
    return () => xrayHullMat.dispose();
  }, [xrayHullMat]);

  useEffect(() => {
    applyXRayMode(prepared, xray, xrayHullMat);
    invalidate();
  }, [prepared, xray, xrayHullMat, invalidate]);

  useEffect(() => {
    if (publishDiagnostics) {
      (window as unknown as { __PITLANE_CAR_INFO__?: unknown }).__PITLANE_CAR_INFO__ = prepared.info;
    }
    onPrepared?.(prepared);
  }, [prepared, publishDiagnostics, onPrepared]);

  return createElement('primitive', { object: prepared.object });
}
