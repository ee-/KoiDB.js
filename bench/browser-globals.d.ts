import type { ScaleConfig } from "./core/types.js";

declare global {
  interface Window {
    __koiBench?: (scales?: ScaleConfig[]) => unknown;
  }
}

export {};
