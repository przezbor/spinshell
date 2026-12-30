import { reveal } from "../obfuscation";

const AWAY_TOKEN_REGEX = new RegExp(
  reveal("f15IXkYXAAVLVlJaFgAXAAUFF2Rhf2IUFhYAfw=="),
  "gi",
);
const AWAY_MESSAGE_FORMAT = reveal("UkxY");

type AwayUnit = "d" | "h" | "m" | "s";

function normalizeFormat(format: string | undefined): string | null {
  if (typeof format !== "string" || format.length === 0) return null;
  return format;
}

export function replaceAwayPlaceholders(
  text: string,
  awayStartedAt: number | null,
  nowMs: number,
  awayMessageProvider?: () => string | null | undefined,
): string {
  if (text.length === 0) return text;
  const durationMs =
    awayStartedAt !== null && nowMs > awayStartedAt
      ? nowMs - awayStartedAt
      : 0;
  let resolvedAwayMessage: string | null = null;
  let awayMessageLoaded = false;

  return text.replace(AWAY_TOKEN_REGEX, (_match, formatGroup: unknown) => {
    const format = normalizeFormat(
      typeof formatGroup === "string" ? formatGroup : undefined,
    );
    if (format !== null && format.toLowerCase() === AWAY_MESSAGE_FORMAT) {
      if (!awayMessageLoaded) {
        awayMessageLoaded = true;
        resolvedAwayMessage = resolveAwayMessage(
          awayMessageProvider?.() ?? "",
          durationMs,
        );
      }
      return resolvedAwayMessage ?? "";
    }
    return formatDuration(durationMs, format);
  });
}

function resolveAwayMessage(awayMessage: string, durationMs: number): string {
  if (awayMessage.length === 0) return "";
  // formatplatzhalter in der nachricht aufloesen, aber nie in den
  // msg-platzhalter rekursieren (dort wird leer eingesetzt).
  return awayMessage.replace(AWAY_TOKEN_REGEX, (_match, formatGroup: unknown) => {
    const format = normalizeFormat(
      typeof formatGroup === "string" ? formatGroup : undefined,
    );
    if (format !== null && format.toLowerCase() === AWAY_MESSAGE_FORMAT) {
      return "";
    }
    return formatDuration(durationMs, format);
  });
}

function formatDuration(durationMs: number, format: string | null): string {
  const duration = durationMs < 0 ? 0 : durationMs;
  if (format === null) return formatDefault(duration);

  const unit = singleUnit(format);
  if (unit !== null) return formatTotalUnit(duration, unit);

  const includeDays = /[dD]/.test(format);
  const totalHours = Math.floor(duration / 3_600_000);

  let result = "";
  let index = 0;
  while (index < format.length) {
    const current = format.charAt(index);
    const lower = current.toLowerCase();
    if (lower === "d" || lower === "h" || lower === "m" || lower === "s") {
      let count = 1;
      while (
        index + count < format.length &&
        format.charAt(index + count).toLowerCase() === lower
      ) {
        count++;
      }
      let value: number;
      switch (lower) {
        case "d":
          value = Math.trunc(duration / 86_400_000);
          break;
        case "h":
          value = includeDays
            ? Math.floor((duration / 3_600_000) % 24)
            : totalHours;
          break;
        case "m":
          value = Math.floor((duration / 60_000) % 60);
          break;
        default:
          value = Math.floor((duration / 1000) % 60);
          break;
      }
      const text = String(value);
      result += count === 1 ? text : text.padStart(count, "0");
      index += count;
    } else {
      result += current;
      index++;
    }
  }
  return result;
}

function formatDefault(durationMs: number): string {
  const totalHours = Math.floor(durationMs / 3_600_000);
  const minutes = Math.floor((durationMs / 60_000) % 60);
  const seconds = Math.floor((durationMs / 1000) % 60);
  return `${String(totalHours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function singleUnit(format: string): AwayUnit | null {
  if (format.length === 0) return null;
  const lower = format.toLowerCase();
  const first = lower.charAt(0);
  if (first !== "d" && first !== "h" && first !== "m" && first !== "s") {
    return null;
  }
  for (let i = 1; i < lower.length; i++) {
    if (lower.charAt(i) !== first) return null;
  }
  return first;
}

function formatTotalUnit(durationMs: number, unit: AwayUnit): string {
  let value: number;
  switch (unit) {
    case "d":
      value = durationMs / 86_400_000;
      break;
    case "h":
      value = durationMs / 3_600_000;
      break;
    case "m":
      value = durationMs / 60_000;
      break;
    default:
      value = durationMs / 1000;
      break;
  }
  return formatInvariant8(value);
}

function formatInvariant8(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  let fixed = value.toFixed(8);
  fixed = fixed.replace(/(\.\d*?)0+$/, "$1");
  if (fixed.endsWith(".")) fixed = fixed.slice(0, -1);
  if (fixed === "-0") return "0";
  return fixed;
}
