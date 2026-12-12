/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the PitLane API. Defaults to the Vite `/api` proxy. */
  readonly VITE_API_BASE_URL?: string;
  /** `procedural` (default), `glb`, or `auto` to prefer /models/f1.glb when present. */
  readonly VITE_CAR_MODEL?: 'procedural' | 'glb' | 'auto';
  /** Season shown when no explicit season is in the URL. */
  readonly VITE_SEASON?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
