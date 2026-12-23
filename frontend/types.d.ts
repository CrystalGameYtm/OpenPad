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
}

type ButtonMap = Record<string, string[] | 'NONE'>;
interface StickConfig { inner_deadzone: number; outer_deadzone: number }

interface PadShape { n: string; x?: number; y?: number; w?: number; h?: number; cx?: number; cy?: number; r?: number }
interface Picker { bind(element: Element, target: string): Element }
