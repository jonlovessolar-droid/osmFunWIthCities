/**
 * Helpers for Node.js Single Executable Application (SEA) runtime detection
 * and embedded static asset loading.
 */

import sea from "node:sea";

export function isSeaRuntime() {
  try {
    return typeof sea?.isSea === "function" && sea.isSea();
  } catch {
    return false;
  }
}

export function getSeaAssetBuffer(key) {
  if (!isSeaRuntime()) return null;
  try {
    const raw = sea.getRawAsset(key);
    return Buffer.from(raw);
  } catch {
    return null;
  }
}
