// protokoll-literale (hosts/pfade) zentral als xor+base64 ablegen, damit sie im
// minifizierten binary nicht per strings/grep lesbar sind; rein kosmetische verschleierung
// (im netzverkehr stehen die endpunkte im klartext, kommentare fliegen beim minifizieren raus).

const MASK = 0x3f;

function reveal(encoded: string): string {
  const bytes = Uint8Array.from(
    atob(encoded),
    (char) => char.charCodeAt(0) ^ MASK,
  );
  return new TextDecoder().decode(bytes);
}

export const HOSTS = {
  spinWeb: reveal("SEhIEUxPVlERW1o="),
  spinChat: reveal("V1wRTE9WURFbWg=="),
  spinChat2: reveal("V1wNEUxPVlERW1o="),
  spinchatWeb: reveal("SEhIEUxPVlFcV15LEVxQUg=="),
  spinchatChat: reveal("V1wRTE9WUVxXXksRXFBS"),
} as const;

export const PATHS = {
  login: reveal("EF5PVhBTUFhWUQ=="),
  userinfo: reveal("EF5PVhBKTFpNVlFZUA=="),
  msginfo: reveal("EF5PVhBSTFhWUVlQ"),
  friends: reveal("EF5PVhBZTVZaUVtM"),
  setsession: reveal("EFNQWFZREExaS0xaTExWUFE="),
  logout: reveal("EFNQWFBKSw=="),
  block: reveal("EE1aU15LVlBRTBBdU1BcVA=="),
  conn: reveal("EFxQUVE="),
  send: reveal("EFZR"),
  smilies: reveal("EExLXktWXBBMUlZTVlpMEA=="),
  profile: reveal("EFdPEA=="),
  spinpoints: reveal("EExPVlFPUFZRS0wQ"),
  chatRoot: reveal("EFxXXksQ"),
  chatIndex: reveal("EFxXXksQVlFbWkc="),
} as const;
