// Fixed / picker driver: a constant value. The simplest driver and the
// fallback when a property isn't being modulated. See ARCHITECTURE.md §8.

import type { Driver } from "./driver.js";
import { driverRegistry } from "./driver.js";

export const fixed = <T>(value: T): Driver<T> => ({
  kind: "fixed",
  evaluate: () => value,
});

driverRegistry.register({ kind: "fixed", label: "Fixed value" });
