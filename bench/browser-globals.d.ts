import type { ScaleConfig } from "./core/types.js";

declare global {
  interface Window {
    __koiBench?: (scales?: ScaleConfig[]) => unknown;
    __koiBenchRetainedBuild?: (rows: number) => void;
    __koiBenchRetainedRelease?: () => void;
  }
}

export {};
