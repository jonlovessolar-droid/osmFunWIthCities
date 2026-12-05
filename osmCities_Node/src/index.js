#!/usr/bin/env node
/**
 * CLI entry point for osmCities (Node.js).
 *
 * Usage:
 *   node src/index.js [--host 127.0.0.1] [--port 8050] [--no-browser]
 */

import { isSeaRuntime } from "./sea.js";
import { startServer } from "./server.js";

function parseArgs(argv) {
  const options = {
    host: "127.0.0.1",
    port: 8050,
    openBrowser: true,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--host" && argv[i + 1]) {
      options.host = argv[++i];
    } else if (arg === "--port" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        options.port = parsed;
      }
    } else if (arg === "--no-browser") {
      options.openBrowser = false;
    } else if (arg === "--help" || arg === "-h") {
      const cmd = isSeaRuntime() ? "osmcities" : "node src/index.js";
      console.log(`Usage: ${cmd} [--host 127.0.0.1] [--port 8050] [--no-browser]`);
      process.exit(0);
    }
  }

  return options;
}

const opts = parseArgs(process.argv.slice(2));
startServer(opts);
