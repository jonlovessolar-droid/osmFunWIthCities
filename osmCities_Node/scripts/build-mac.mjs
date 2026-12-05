#!/usr/bin/env node
/**
 * Build a standalone macOS executable for osmCities using Node.js SEA.
 *
 * Output: dist/osmcities
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";
import { inject } from "postject";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const DIST_DIR = path.join(ROOT_DIR, "dist");
const BUNDLE_PATH = path.join(DIST_DIR, "osmcities.cjs");
const BLOB_PATH = path.join(DIST_DIR, "sea-prep.blob");
const BINARY_PATH = path.join(DIST_DIR, "osmcities");
const SEA_CONFIG_PATH = path.join(ROOT_DIR, "sea-config.json");

const SENTINEL_FUSE = "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2";

async function main() {
  if (process.platform !== "darwin") {
    throw new Error(`This build script targets macOS (darwin), detected: ${process.platform}`);
  }

  await fs.mkdir(DIST_DIR, { recursive: true });

  console.log("1/5 Bundling src/index.js to CommonJS with esbuild...");
  await build({
    entryPoints: [path.join(ROOT_DIR, "src", "index.js")],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: `node${process.versions.node.split(".")[0]}`,
    minify: true,
    outfile: BUNDLE_PATH,
    logLevel: "warning",
    logOverride: { "empty-import-meta": "silent" },
  });

  console.log("2/5 Generating Node.js SEA blob with embedded public/ assets...");
  execFileSync(process.execPath, ["--experimental-sea-config", SEA_CONFIG_PATH], {
    cwd: ROOT_DIR,
    stdio: "inherit",
  });

  console.log("3/5 Preparing Node runtime and removing existing macOS signature...");
  const targetArch = process.arch === "arm64" ? "arm64" : "x86_64";
  const archs = execFileSync("lipo", ["-archs", process.execPath], { encoding: "utf8" })
    .trim()
    .split(/\s+/);
  if (archs.length > 1 && archs.includes(targetArch)) {
    execFileSync("lipo", [process.execPath, "-thin", targetArch, "-output", BINARY_PATH], {
      stdio: "inherit",
    });
  } else {
    await fs.copyFile(process.execPath, BINARY_PATH);
  }
  await fs.chmod(BINARY_PATH, 0o755);
  execFileSync("codesign", ["--remove-signature", BINARY_PATH], { stdio: "inherit" });

  console.log("4/5 Injecting SEA blob into binary with postject...");
  const blob = await fs.readFile(BLOB_PATH);
  await inject(BINARY_PATH, "NODE_SEA_BLOB", blob, {
    sentinelFuse: SENTINEL_FUSE,
    machoSegmentName: "NODE_SEA",
  });

  console.log("5/5 Applying ad-hoc macOS code signature...");
  execFileSync("codesign", ["--sign", "-", BINARY_PATH], { stdio: "inherit" });

  // Clean up intermediate artifacts
  await fs.rm(BUNDLE_PATH, { force: true });
  await fs.rm(BLOB_PATH, { force: true });

  const stat = await fs.stat(BINARY_PATH);
  const sizeMb = (stat.size / (1024 * 1024)).toFixed(1);
  console.log(`\nBuilt standalone macOS binary: ${BINARY_PATH} (${sizeMb} MB, ${process.arch})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
