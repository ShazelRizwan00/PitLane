import { Component, createElement, useEffect, useMemo, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { CAR_MODEL_CREDIT, carPathFor, type CarId, type CarLod } from './modelMode';
import { injectCarCinemaShader, type CarShaderUniforms } from './carShaderFx';
import { createThermalCfdMaterial } from './ThermalMaterial';
import { createXRayHullMaterial } from './XRayMaterial';

export const CAR_LENGTH_METRES = 5.6;
export const CAR_FLOOR_CLEARANCE = 0.012;

export type CarFxMode = 'studio' | 'xray' | 'thermal';

export const EMISSIVE_TARGETS: { match: string; color: string; intensity: number }[] = [
  { match: 'rear_light_2', color: '#ff2414', intensity: 6 },
  { match: 'rear_light', color: '#ff2414', intensity: 5.8 },
  { match: 'rev_lights', color: '#ff2414', intensity: 2.6 },
  { match: 'indicator_lights', color: '#ffb454', intensity: 1.6 },
  { match: 'discs', color: '#ff5a12', intensity: 2.4 },
  { match: 'kers_blue', color: '#1ec8ff', intensity: 3.4 },
  { match: 'kers_green', color: '#22ff88', intensity: 3.4 },
  { match: 'tag_drs_on', color: '#ffd000', intensity: 2.8 },
  { match: 'clearled', color: '#ff1e32', intensity: 4.0 },
];

/**
 * Solid materials that Blender/AC exporters mistakenly mark `alphaMode: BLEND`
 * (often because Assetto Corsa stores specular gloss in the PNG alpha channel).
 * Note: `rb_paint` (RB16B `rb_decal_20005`, 84.2% transparent) is intentionally
 * NOT in this list — it is a transparent decal overlay handled below.
 */
const OPAQUE_OVERRIDE_PREFIXES = [
  'redbull_paint',
  'redbull_carbon',
  'generics',
  'redbull_detail',
  'chrome',
  'redbull_wheel_hub',
  'ext_disc',
  'discs',
  'material #',
  'black',
  'toro_rosso_steeringwheel',
  'toro_rosso_carbon',
  'redbull_steeringwheel',
  'lcd',
  'gp21_cinture',
  'gp21_lcd',
  'rear_light',
  'sidewall',
];

/** True transparent decal/number overlays sitting flush over base paint. */
const ALPHA_DECAL_PREFIXES = [
  'rb_paint',
  'redbull_decals',
  'redbull_number',
  'rb_number',
  'driver_number',
  'sw_decals',
  'mesh_1754',
  'clearled',
];

/** Solid bodywork materials eligible for direct Fresnel rim & laser cut-line injection. */
const CINEMA_BODYWORK_PREFIXES = [
  'redbull_paint',
  'redbull_carbon',
  'full_body_baked',
  'generics',
  'redbull_detail',
  'toro_rosso_carbon',
];

const INTERNAL_XRAY_PREFIXES = [
  'discs',
  'ext_disc',
  'rear_light_2',
  'rear_light',
  'rev_lights',
  'indicator_lights',
  'kers_blue',
  'kers_green',
  'kers_brown',
  'tag_drs_on',
  'clearled',
  'redbull_steeringwheel',
  'toro_rosso_steeringwheel',
  'gp21_lcd',
  'lcd',
  'gp21_cinture',
  'redbull_wheel_hub',
  'chrome',
  'sidewall',
  'material #',
];

function isPrefixMatch(name: string, prefixes: string[]): boolean {
  const lower = name.toLowerCase();
  return prefixes.some((prefix) => lower.startsWith(prefix));
}

function sharpenTextures(material: THREE.MeshStandardMaterial, anisotropy: number): void {
  const slots = [
    material.map,
    material.normalMap,
    material.roughnessMap,
    material.metalnessMap,
    material.emissiveMap,
  ];
  for (const tex of slots) {
    if (!tex) continue;
    tex.anisotropy = Math.max(tex.anisotropy || 1, anisotropy);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
  }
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
}

export interface PreparedCar {
  object: THREE.Group;
  materials: CarMaterialHandles;
  xraySlots: MeshMaterialSlot[];
  isBakedSingleMaterial: boolean;
  dispose: () => void;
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
 * Normalise any PitLane F1 car GLB (RB16B, RB19, RB22, W17).
 *
 * - Preserves full 4K decals, normal maps, and metallic-roughness maps
 * - Fixes RB16B's `rb_paint` alpha overlay and global `metalness: 1.0` export
 * - Optionally injects non-destructive Fresnel rim + laser cut-line shader FX
 *   on solid bodywork materials via `cinemaUniforms`
 * - Supports zero-allocation toggling across `studio`, `xray`, and `thermal` CFD modes
 */
export function prepareCar(
  scene: THREE.Object3D,
  options: {
    lod: 'desktop' | 'mobile';
    modelTitle?: string;
    frontFacing?: 'auto' | 'plusZ' | 'minusZ';
    anisotropy?: number;
    cinemaUniforms?: CarShaderUniforms;
  }
): PreparedCar {
  const source = scene.clone(true);
  const anisotropy = options.anisotropy ?? 8;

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
      if (typeof standard.envMapIntensity === 'number') standard.envMapIntensity = 1.1;

      const name = cloned.name.toLowerCase();

      // 1) Transparent PNG decal sheets & number overlays (including RB16B `rb_paint`)
      if (isPrefixMatch(name, ALPHA_DECAL_PREFIXES)) {
        standard.transparent = true;
        standard.alphaTest = 0.08;
        standard.depthWrite = false;
        standard.polygonOffset = true;
        standard.polygonOffsetFactor = -1;
        standard.polygonOffsetUnits = -1;
        standard.roughness = 0.36;
        standard.metalness = 0.06;
        standard.envMapIntensity = 1.05;
      } else if (name.startsWith('glass')) {
        standard.transparent = true;
        standard.opacity = 0.32;
        standard.roughness = 0.08;
        standard.metalness = 0.15;
        standard.depthWrite = false;
      } else if (name.startsWith('full_body_baked')) {
        // RB19 single baked PBR material — preserve authored metallicRoughnessMap & normalMap
        standard.transparent = false;
        standard.depthWrite = true;
        standard.alphaTest = 0;
        standard.envMapIntensity = 1.15;
      } else {
        // 2) Force solid opaque rendering on bodywork/wheels/carbon/tires
        if (isPrefixMatch(name, OPAQUE_OVERRIDE_PREFIXES)) {
          standard.transparent = false;
          standard.alphaTest = 0;
          standard.depthWrite = true;
          standard.opacity = 1;
        }

        // Fix Assetto Corsa / Blender `metalness: 1.0` exports with realistic F1 PBR values
        if (name.startsWith('redbull_paint')) {
          standard.roughness = 0.36;
          standard.metalness = 0.2;
          standard.envMapIntensity = 1.15;
        } else if (name.startsWith('redbull_carbon') || name.startsWith('toro_rosso_carbon')) {
          standard.roughness = 0.48;
          standard.metalness = 0.18;
          standard.envMapIntensity = 1.02;
        } else if (name.startsWith('generics') || name.startsWith('redbull_detail')) {
          standard.roughness = 0.5;
          standard.metalness = 0.28;
          standard.envMapIntensity = 1.05;
        } else if (name.startsWith('redbull_mirror')) {
          standard.roughness = 0.08;
          standard.metalness = 0.96;
          standard.envMapIntensity = 1.45;
        } else if (name.startsWith('chrome')) {
          standard.roughness = 0.16;
          standard.metalness = 0.92;
          standard.envMapIntensity = 1.35;
        } else if (name.startsWith('redbull_wheel_hub')) {
          standard.roughness = 0.3;
          standard.metalness = 0.62;
          standard.envMapIntensity = 1.2;
        } else if (name.startsWith('material #') || name.startsWith('sidewall')) {
          standard.roughness = 0.72;
          standard.metalness = 0.04;
          standard.envMapIntensity = 0.85;
        } else if (name.startsWith('gp21_cinture')) {
          standard.roughness = 0.78;
          standard.metalness = 0.04;
        } else if (
          name.startsWith('toro_rosso_steeringwheel') ||
          name.startsWith('redbull_steeringwheel')
        ) {
          standard.roughness = 0.46;
          standard.metalness = 0.18;
        } else if (name.startsWith('ext_disc') || name.startsWith('discs')) {
          standard.roughness = 0.46;
          standard.metalness = 0.55;
        } else if (name.startsWith('black')) {
          standard.roughness = 0.62;
          standard.metalness = 0.1;
        } else if (name.startsWith('rear_light')) {
          standard.roughness = 0.28;
          standard.metalness = 0.15;
        }
      }

      // Inject cinema Fresnel rim + laser cut-line shader on solid bodywork only
      if (options.cinemaUniforms && isPrefixMatch(name, CINEMA_BODYWORK_PREFIXES)) {
        injectCarCinemaShader(standard, options.cinemaUniforms);
      }

      const target = EMISSIVE_TARGETS.find((entry) => name.startsWith(entry.match));
      if (target) {
        standard.emissive = new THREE.Color(target.color);
        standard.emissiveIntensity = target.intensity;
      }

      // Max anisotropic filtering keeps decals & carbon crisp at grazing showroom angles
      sharpenTextures(standard, anisotropy);

      if (name.startsWith('discs')) handles.discs.push(standard);
      else if (name.startsWith('rear_light_2') || name.startsWith('rear_light')) {
        handles.rearLights.push(standard);
      } else if (name.startsWith('rev_lights')) handles.revLights.push(standard);
      else if (name.startsWith('kers_blue') || name.startsWith('kers_green')) {
        handles.kersLights.push(standard);
      } else if (name.startsWith('redbull_paint') || name.startsWith('mercedes_paint')) {
        handles.paint.push(standard);
      }

      cloned.needsUpdate = true;
      clonedMaterials.set(raw, cloned);
      return cloned;
    };

    if (Array.isArray(mesh.material)) {
      const mapped = mesh.material.map(mapMaterial);
      mesh.material = mapped;
      xraySlots.push({ mesh, original: mapped });
    } else if (mesh.material) {
      const mapped = mapMaterial(mesh.material);
      mesh.material = mapped;
      xraySlots.push({ mesh, original: mapped });
    }
  });

  const hasAnyInternalXray = xraySlots.some((slot) => {
    if (Array.isArray(slot.original)) {
      return slot.original.some((m) => isPrefixMatch(m.name, INTERNAL_XRAY_PREFIXES));
    }
    return isPrefixMatch(slot.original.name, INTERNAL_XRAY_PREFIXES);
  });

  const holder = new THREE.Group();
  holder.add(source);

  const computeTightBox = (target: THREE.Object3D, maxSamples: number): THREE.Box3 => {
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    target.updateMatrixWorld(true);
    target.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const pos = mesh.geometry.getAttribute('position');
      if (!pos) return;
      const count = pos.count;
      if (count === 0) return;
      const step = maxSamples > 0 ? Math.max(1, Math.floor(count / maxSamples)) : 1;
      const mat = mesh.matrixWorld;
      for (let i = 0; i < count; i += step) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mat);
        box.expandByPoint(v);
      }
      if (step > 1) {
        v.fromBufferAttribute(pos, count - 1).applyMatrix4(mat);
        box.expandByPoint(v);
      }
    });
    return box;
  };

  const initialSize = computeTightBox(holder, 8000).getSize(new THREE.Vector3());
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

  const rotated = computeTightBox(holder, 8000);
  const length = rotated.max.z - rotated.min.z || 1;
  holder.scale.setScalar(CAR_LENGTH_METRES / length);
  holder.updateMatrixWorld(true);

  const fitted = computeTightBox(holder, 16000);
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
      const box = computeTightBox(mesh, 4000);
      const boxCenter = box.getCenter(new THREE.Vector3());
      if (Math.sign(boxCenter.z) !== sign || Math.abs(boxCenter.z) < length * 0.26) return;
      widest = Math.max(widest, box.max.x - box.min.x);
    });
    return widest;
  };

  const frontAtPlusZ =
    options.frontFacing === 'plusZ'
      ? true
      : options.frontFacing === 'minusZ'
        ? false
        : spanAtEnd(1) >= spanAtEnd(-1) - 0.08;

  const root = new THREE.Group();
  root.add(holder);
  root.rotation.y = frontAtPlusZ ? 0 : Math.PI;
  root.updateMatrixWorld(true);

  const finalSize = computeTightBox(root, 16000).getSize(new THREE.Vector3());

  const dispose = () => {
    for (const mat of clonedMaterials.values()) {
      mat.dispose();
    }
    clonedMaterials.clear();
  };

  return {
    object: root,
    materials: handles,
    xraySlots,
    isBakedSingleMaterial: !hasAnyInternalXray,
    dispose,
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
      model: options.modelTitle ?? CAR_MODEL_CREDIT.title,
      frontAtPlusZ,
    },
  };
}

function applyCarFxMode(
  prepared: PreparedCar,
  mode: CarFxMode,
  xrayHullMat: THREE.ShaderMaterial,
  thermalMat: THREE.ShaderMaterial
): void {
  for (const slot of prepared.xraySlots) {
    if (mode === 'studio') {
      slot.mesh.material = slot.original;
      continue;
    }

    const replacement = mode === 'xray' ? xrayHullMat : thermalMat;
    if (Array.isArray(slot.original)) {
      slot.mesh.material = slot.original.map((mat) =>
        isPrefixMatch(mat.name, INTERNAL_XRAY_PREFIXES) ? mat : replacement
      );
    } else {
      slot.mesh.material = isPrefixMatch(slot.original.name, INTERNAL_XRAY_PREFIXES)
        ? slot.original
        : replacement;
    }
  }

  for (const mat of prepared.materials.discs) {
    mat.emissiveIntensity = mode === 'xray' ? 5.6 : mode === 'thermal' ? 7.8 : 2.4;
  }
  for (const mat of prepared.materials.kersLights) {
    mat.emissiveIntensity = mode === 'xray' ? 5.2 : mode === 'thermal' ? 6.4 : 3.4;
  }
}

export function preloadCar(carId: CarId, lod: CarLod): void {
  try {
    useGLTF.preload(carPathFor(carId, lod));
  } catch {
    // Ignore transient preload errors; error boundary handles active load failures.
  }
}

export function GlbCar({
  path,
  lod,
  modelTitle,
  frontFacing,
  xray = false,
  fxMode,
  xrayAccentColor = '#ff1e32',
  cinemaUniforms,
  publishDiagnostics = false,
  onPrepared,
}: {
  path: string;
  lod: 'desktop' | 'mobile';
  modelTitle?: string;
  frontFacing?: 'auto' | 'plusZ' | 'minusZ';
  xray?: boolean;
  fxMode?: CarFxMode;
  xrayAccentColor?: string;
  cinemaUniforms?: CarShaderUniforms;
  publishDiagnostics?: boolean;
  onPrepared?: (prepared: PreparedCar, path: string) => void;
}) {
  const gltf = useGLTF(path);
  const { gl, invalidate } = useThree();
  const maxAnisotropy = useMemo(() => gl.capabilities.getMaxAnisotropy(), [gl]);
  const activeMode: CarFxMode = fxMode ?? (xray ? 'xray' : 'studio');

  const prepared = useMemo(
    () =>
      prepareCar(gltf.scene, {
        lod,
        modelTitle,
        frontFacing,
        anisotropy: maxAnisotropy,
        cinemaUniforms,
      }),
    [gltf.scene, lod, modelTitle, frontFacing, maxAnisotropy, cinemaUniforms]
  );

  const xrayHullMat = useMemo(
    () =>
      createXRayHullMaterial({
        edgeColor: '#1ec8ff',
        accentColor: xrayAccentColor,
        density: prepared.isBakedSingleMaterial ? 1.25 : 1.0,
      }),
    [prepared.isBakedSingleMaterial]
  );

  const thermalMat = useMemo(() => createThermalCfdMaterial(xrayAccentColor), []);

  useEffect(() => {
    (xrayHullMat.uniforms.uAccentColor!.value as THREE.Color).set(xrayAccentColor);
    (thermalMat.uniforms.uAccentColor!.value as THREE.Color).set(xrayAccentColor);
    invalidate();
  }, [xrayAccentColor, xrayHullMat, thermalMat, invalidate]);

  useEffect(() => {
    return () => {
      xrayHullMat.dispose();
      thermalMat.dispose();
    };
  }, [xrayHullMat, thermalMat]);

  useEffect(() => {
    return () => {
      prepared.dispose();
    };
  }, [prepared]);

  useEffect(() => {
    applyCarFxMode(prepared, activeMode, xrayHullMat, thermalMat);
    invalidate();
  }, [prepared, activeMode, xrayHullMat, thermalMat, invalidate]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (activeMode === 'xray') {
      xrayHullMat.uniforms.uTime!.value = t;
    } else if (activeMode === 'thermal') {
      thermalMat.uniforms.uTime!.value = t;
    }
  });

  useEffect(() => {
    if (publishDiagnostics) {
      (window as unknown as { __PITLANE_CAR_INFO__?: unknown }).__PITLANE_CAR_INFO__ = prepared.info;
    }
    onPrepared?.(prepared, path);
  }, [prepared, path, publishDiagnostics, onPrepared]);

  return createElement('primitive', { object: prepared.object });
}
