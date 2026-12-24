
export type ConsoleLogoTone = "strong" | "mint";

export interface ConsoleLogoSpan {
  text: string;
  fg: ConsoleLogoTone;
}

export interface ConsoleLogoRow {
  spans: ConsoleLogoSpan[];
}

export interface ConsoleLogo {
  width: number;
  height: number;
  rows: ConsoleLogoRow[];
}

const LINES = [
  "               _____              ______      ___________",
  "__________________(_)________________  /_________  /__  /",
  "__  ___/__  __ \\_  /__  __ \\_  ___/_  __ \\  _ \\_  /__  /",
  "_(__  )__  /_/ /  / _  / / /(__  )_  / / /  __/  / _  /",
  "/____/ _  .___//_/  /_/ /_//____/ /_/ /_/\\___//_/  /_/",
  "       /_/",
] as const;

export const CONSOLE_LOGO_SPLIT = 28;

export function buildConsoleLogo(): ConsoleLogo {
  const width = Math.max(...LINES.map((line) => line.length));
  const rows: ConsoleLogoRow[] = LINES.map((line) => {
    const spans: ConsoleLogoSpan[] = [];
    const tail = line.slice(CONSOLE_LOGO_SPLIT).trimEnd();
    const head = tail.length > 0
      ? line.slice(0, CONSOLE_LOGO_SPLIT)
      : line.trimEnd();
    if (head.length > 0) spans.push({ text: head, fg: "strong" });
    if (tail.length > 0) spans.push({ text: tail, fg: "mint" });
    return { spans };
  });

  return { width, height: rows.length, rows };
}
