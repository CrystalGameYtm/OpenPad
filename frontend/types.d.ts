/* Types for the Web UI (checked by `npm run check:types`, never shipped). Shapes of what the daemon sends. */

declare function tx(key: string, params?: Record<string, unknown>): string;
declare const I18N: { state: { lang: string }; init(): Promise<void> };

/* dom.js patches replaceChildren to flatten arrays and skip null/false. */
interface ParentNode {
  replaceChildren(...nodes: unknown[]): void;
}

interface DeviceMode { id: string; label: string; current?: boolean; gyro?: boolean; note?: string }
interface OutputChoice { id: string; label: string; note: string; warn?: string }
interface HideState { requested?: boolean; mode?: string; nodes?: unknown[]; failed?: string[] }
interface XinputBackend { saved: string; active: string; denied?: string[] }

interface Device {
  id: string;
  open: boolean;
  sniff_only?: boolean;
  vid: string;
  pid: string;
  backend: string;
  layout?: string;
  inputs?: [bit: number, name: string][];
  default_targets?: Record<string, string | null>;
  protocol?: { summary: string; items: [string, string][] };
  modes?: DeviceMode[];
  options?: { output_kind: string; output_choices: OutputChoice[]; hide: boolean };
  hide_state?: HideState;
  name?: string;
  error?: string;
  has_gyro?: boolean;
  rumble?: boolean;
}

type ButtonMap = Record<string, string[] | 'NONE'>;
type Curve =
  | { type: 'linear' }
  | { type: 'power'; exponent: number }
  | { type: 'smooth'; strength: number }
  | { type: 'expo'; k: number }
  | { type: string; [param: string]: unknown };

interface StickConfig {
  inner_deadzone: number;
  outer_deadzone: number;
  sensitivity?: number;
  shape?: string;
  invert_x?: boolean;
  invert_y?: boolean;
  swap_xy?: boolean;
  curve?: Curve;
}

interface TriggerStage { at: number; targets: string[] }
interface TriggerConfig {
  mode: string;
  invert?: boolean;
  threshold?: number;
  inner_deadzone?: number;
  outer_deadzone?: number;
  sensitivity?: number;
  curve?: Curve;
  stages?: Record<string, TriggerStage>;
  button_value?: number;
}

interface GyroConfig {
  enabled?: boolean;
  activation?: string | null;
  target?: string;
  mouse_sens?: number;
  deadzone_dps?: number;
  full_dps?: number;
  smoothing?: number;
  invert_yaw?: boolean;
  invert_pitch?: boolean;
  curve?: Curve;
  bias?: number[];
}

interface MacroStep { tap?: string[]; down?: string[]; up?: string[]; wait?: number; hold?: number }
interface Macro { mode: string; steps?: MacroStep[] }

interface Profile {
  name?: string;
  button_map?: ButtonMap;
  turbo?: Record<string, number>;
  macros?: Record<string, Macro>;
  sticks?: { left: StickConfig; right: StickConfig };
  triggers?: { left: TriggerConfig; right: TriggerConfig };
  gyro?: GyroConfig;
  swap_sticks?: boolean;
  swap_triggers?: boolean;
  [other: string]: any;
}

interface ProfileEntry { name: string; source: string }

/* The WebSocket "state" event: pressed targets, output axes, raw input. */
interface LiveState { out?: string[]; ax?: number[]; raw?: number[]; src?: string; gyro?: number[]; [other: string]: any }

interface DeviceStats {
  count: number;
  mean_us?: number;
  p50_us?: number;
  p99_us?: number;
  p999_us?: number;
  max_us?: number;
  dropped?: number;
  rate_hz?: number;
  gap_ms?: number;
  gap_max_ms?: number;
  gaps20?: number;
  gaps50?: number;
  gaps100?: number;
}

interface SniffState {
  phase: string;
  progress?: number;
  length?: number;
  reports?: number;
  hex?: string;
  recent_changed?: number[];
  learning?: string;
  hints?: string[];
  candidates?: { byte: number; bit: number; mask: string; presses: number; down: boolean }[];
  layout_snippet?: Record<string, unknown>;
}

interface SystemInfo {
  posix: boolean;
  platform: string;
  backend: string;
  config_dir: string;
  devices_dir: string;
  hidden_nodes?: string[];
  keyboard?: { enabled: boolean; toggle: string[] };
  xinput_backend?: XinputBackend;
  stale_system_files?: string[];
}

interface PadShape { n: string; x?: number; y?: number; w?: number; h?: number; cx?: number; cy?: number; r?: number }
interface Picker { bind(element: Element, target: string): Element }
