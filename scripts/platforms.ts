
export interface PlatformSpec {
  bunTarget: string;
  exeName: string;
}

// windows-arm64 fehlt bewusst: dafuer gibt es kein natives opentui-paket.
export const PLATFORMS = {
  "windows-x64": { bunTarget: "bun-windows-x64", exeName: "spinshell.exe" },
  "linux-x64": { bunTarget: "bun-linux-x64", exeName: "spinshell" },
  "linux-arm64": { bunTarget: "bun-linux-arm64", exeName: "spinshell" },
} as const satisfies Record<string, PlatformSpec>;

export type PlatformName = keyof typeof PLATFORMS;

export const ALL_PLATFORMS = Object.keys(PLATFORMS) as PlatformName[];

export function isPlatformName(value: string): value is PlatformName {
  return value in PLATFORMS;
}

export function currentPlatform(): PlatformName {
  if (process.platform === "win32" && process.arch === "x64") {
    return "windows-x64";
  }
  if (process.platform === "linux" && process.arch === "x64") {
    return "linux-x64";
  }
  if (process.platform === "linux" && process.arch === "arm64") {
    return "linux-arm64";
  }
  throw new Error(
    `Nicht unterstützte Plattform: ${process.platform}/${process.arch}`,
  );
}
