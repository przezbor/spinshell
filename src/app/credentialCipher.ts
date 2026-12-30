// verschluesselung optional gespeicherter zugangsdaten: windows per dpapi ans konto
// gebunden, sonst aes-256-gcm mit zufaelligem schluessel in credentials.key (0600)
// neben settings.json; schuetzt vor versehentlichem klartext, nicht vor anderem code
// desselben kontos. klartext verlaesst diese grenze nie zu datei/log; fehler -> null.

import { dlopen, ptr, toArrayBuffer } from "bun:ffi";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const DPAPI_PREFIX = "dpapi:";
const AES_PREFIX = "aes-256-gcm:";
const AES_KEY_BYTES = 32;
const AES_IV_BYTES = 12;
const AES_TAG_BYTES = 16;
const CRYPTPROTECT_UI_FORBIDDEN = 0x1;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: true });

export interface CredentialCipher {
  readonly scheme: string;
  encrypt(plaintext: string): string | null;
  decrypt(payload: string): string | null;
}

type DpapiFunction = (
  pDataIn: number,
  pDataDescr: number,
  pOptionalEntropy: number,
  pvReserved: number,
  pPromptStruct: number,
  dwFlags: number,
  pDataOut: number,
) => number;

interface DpapiApi {
  protect(data: Uint8Array): Uint8Array | null;
  unprotect(data: Uint8Array): Uint8Array | null;
}

let dpapiApi: DpapiApi | null | undefined;

function loadDpapi(): DpapiApi | null {
  if (process.platform !== "win32") return null;
  if (dpapiApi !== undefined) return dpapiApi;
  try {
    const crypt32 = dlopen("crypt32.dll", {
      CryptProtectData: {
        args: ["ptr", "ptr", "ptr", "ptr", "ptr", "u32", "ptr"],
        returns: "i32",
      },
      CryptUnprotectData: {
        args: ["ptr", "ptr", "ptr", "ptr", "ptr", "u32", "ptr"],
        returns: "i32",
      },
    });
    const kernel32 = dlopen("kernel32.dll", {
      LocalFree: { args: ["ptr"], returns: "ptr" },
    });
    const protectFn = crypt32.symbols.CryptProtectData as DpapiFunction;
    const unprotectFn = crypt32.symbols.CryptUnprotectData as DpapiFunction;
    const localFree = kernel32.symbols
      .LocalFree as unknown as (value: number) => unknown;

    const call = (
      fn: DpapiFunction,
      flags: number,
      data: Uint8Array,
    ): Uint8Array | null => {
      if (data.length === 0) return null;
      let inputKeep: Uint8Array | null = null;
      let outputPtr = 0;
      try {
        const inputStruct = new Uint8Array(16);
        const inputView = new DataView(inputStruct.buffer);
        inputKeep = new Uint8Array(data);
        inputView.setUint32(0, inputKeep.length, true);
        inputView.setBigUint64(8, BigInt(ptr(inputKeep)), true);

        const outputStruct = new Uint8Array(16);
        const outputView = new DataView(outputStruct.buffer);

        const ok = fn(
          ptr(inputStruct),
          0,
          0,
          0,
          0,
          flags,
          ptr(outputStruct),
        );
        if (ok === 0) return null;

        const length = outputView.getUint32(0, true);
        outputPtr = Number(outputView.getBigUint64(8, true));
        if (length === 0 || outputPtr === 0) return null;
        return new Uint8Array(
          toArrayBuffer(outputPtr, 0, length),
        ).slice();
      } catch {
        return null;
      } finally {
        if (outputPtr !== 0) {
          try {
            localFree(outputPtr);
          } catch {
          }
        }
        void inputKeep;
      }
    };

    dpapiApi = {
      protect: (data) => call(protectFn, CRYPTPROTECT_UI_FORBIDDEN, data),
      unprotect: (data) => call(unprotectFn, 0, data),
    };
  } catch {
    dpapiApi = null;
  }
  return dpapiApi;
}

function encodeBase64(bytes: Uint8Array): string {
  return Buffer.from(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
  ).toString("base64");
}

function decodeBase64(text: string): Buffer | null {
  if (text.length === 0) return null;
  const decoded = Buffer.from(text, "base64");
  // buffer.from ignoriert ungueltige zeichen; nur kanonisches base64 akzeptieren.
  if (decoded.toString("base64") !== text) return null;
  return decoded;
}

function createDpapiCipher(api: DpapiApi): CredentialCipher {
  return {
    scheme: "dpapi",
    encrypt(plaintext: string): string | null {
      const encrypted = api.protect(textEncoder.encode(plaintext));
      return encrypted === null ? null : DPAPI_PREFIX + encodeBase64(encrypted);
    },
    decrypt(payload: string): string | null {
      if (!payload.startsWith(DPAPI_PREFIX)) return null;
      const data = decodeBase64(payload.slice(DPAPI_PREFIX.length));
      if (!data) return null;
      const decrypted = api.unprotect(new Uint8Array(data));
      if (!decrypted) return null;
      try {
        return textDecoder.decode(decrypted);
      } catch {
        return null;
      }
    },
  };
}

function readAesKey(keyPath: string): Buffer | null {
  try {
    const key = readFileSync(keyPath);
    return key.length === AES_KEY_BYTES ? key : null;
  } catch {
    return null;
  }
}

function loadOrCreateAesKey(keyPath: string): Buffer | null {
  const existing = readAesKey(keyPath);
  if (existing) return existing;
  try {
    mkdirSync(dirname(keyPath), { recursive: true });
    const key = randomBytes(AES_KEY_BYTES);
    writeFileSync(keyPath, key, { mode: 0o600, flag: "wx" });
    return key;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      return readAesKey(keyPath);
    }
    return null;
  }
}

function createAesGcmCipher(keyPath: string): CredentialCipher {
  return {
    scheme: "aes-256-gcm",
    encrypt(plaintext: string): string | null {
      try {
        const key = loadOrCreateAesKey(keyPath);
        if (!key) return null;
        const iv = randomBytes(AES_IV_BYTES);
        const cipher = createCipheriv("aes-256-gcm", key, iv);
        const ciphertext = Buffer.concat([
          cipher.update(plaintext, "utf8"),
          cipher.final(),
        ]);
        const tag = cipher.getAuthTag();
        return (
          AES_PREFIX + encodeBase64(Buffer.concat([iv, tag, ciphertext]))
        );
      } catch {
        return null;
      }
    },
    decrypt(payload: string): string | null {
      if (!payload.startsWith(AES_PREFIX)) return null;
      try {
        const key = readAesKey(keyPath);
        if (!key) return null;
        const data = decodeBase64(payload.slice(AES_PREFIX.length));
        if (!data || data.length < AES_IV_BYTES + AES_TAG_BYTES) return null;
        const iv = data.subarray(0, AES_IV_BYTES);
        const tag = data.subarray(
          AES_IV_BYTES,
          AES_IV_BYTES + AES_TAG_BYTES,
        );
        const ciphertext = data.subarray(AES_IV_BYTES + AES_TAG_BYTES);
        const decipher = createDecipheriv("aes-256-gcm", key, iv);
        decipher.setAuthTag(tag);
        const plaintext = Buffer.concat([
          decipher.update(ciphertext),
          decipher.final(),
        ]).toString("utf8");
        return plaintext;
      } catch {
        return null;
      }
    },
  };
}

export function credentialKeyPathForSettings(settingsPath: string): string {
  return join(dirname(settingsPath), "credentials.key");
}

export function createPlatformCredentialCipher(
  keyPath: string,
): CredentialCipher {
  const api = loadDpapi();
  if (api) return createDpapiCipher(api);
  return createAesGcmCipher(keyPath);
}
