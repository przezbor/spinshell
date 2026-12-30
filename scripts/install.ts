#!/usr/bin/env bun

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { PLATFORMS, currentPlatform } from "./platforms";

const argv = process.argv.slice(2);
let uninstall = false;
const extra: string[] = [];
for (const arg of argv) {
  if (arg === "--uninstall") {
    uninstall = true;
    continue;
  }
  if (arg.startsWith("--dir=")) {
    extra.push(arg);
    continue;
  }
  console.error(`Unknown argument: ${arg}`);
  process.exit(2);
}

const platform = currentPlatform();
const binary = resolve("dist", platform, PLATFORMS[platform].exeName);
if (!existsSync(binary)) {
  console.error(`Binary not found: ${binary}\nBuild it first: bun run build`);
  process.exit(1);
}

const result = Bun.spawnSync({
  cmd: [binary, uninstall ? "--uninstall" : "--install", ...extra],
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
});
process.exit(result.exitCode);
