import { createHash } from "node:crypto";
import type { AssetKind } from "./contracts.js";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const privateBucket = "brintellio-private-assets";

const supportedTypes: Readonly<Record<AssetKind, ReadonlySet<string>>> = {
  document: new Set(["application/pdf", "text/plain"]),
  image: new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]),
  audio: new Set(["audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4"]),
};

const extensions: Readonly<Record<string, string>> = {
  "application/pdf": "pdf",
  "text/plain": "txt",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
};

export function safeFilename(input: string, mimeType: string): string {
  if (!extensions[mimeType]) throw new Error("UNSUPPORTED_MEDIA_TYPE");
  const leaf = input.normalize("NFKC").split(/[\\/]/).at(-1) ?? "";
  const withoutControls = leaf.replace(/[\u0000-\u001f\u007f]/g, "");
  const stem = withoutControls.replace(/\.[^.]*$/, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^\.+|_+$/g, "")
    .slice(0, 100) || "upload";
  return `${stem}.${extensions[mimeType]}`;
}

export function isSupportedDeclaration(kind: AssetKind, mimeType: string): boolean {
  return supportedTypes[kind].has(mimeType);
}

export function detectFileMimeType(bytes: Uint8Array): string | null {
  if (starts(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "image/webp";
  if (["GIF87a", "GIF89a"].includes(ascii(bytes, 0, 6))) return "image/gif";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WAVE") return "audio/wav";
  if (ascii(bytes, 0, 4) === "OggS") return "audio/ogg";
  if (ascii(bytes, 0, 3) === "ID3" || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)) return "audio/mpeg";
  if (ascii(bytes, 4, 4) === "ftyp" && ["M4A ", "M4B ", "M4P "].includes(ascii(bytes, 8, 4))) return "audio/mp4";
  if (bytes.length > 0 && !bytes.subarray(0, Math.min(bytes.length, 8_192)).includes(0)) {
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, Math.min(bytes.length, 8_192)));
      return "text/plain";
    } catch { return null; }
  }
  return null;
}

export function validateFileContent(bytes: Uint8Array, declaredMimeType: string, kind: AssetKind): string {
  const detected = detectFileMimeType(bytes);
  if (!detected || detected !== declaredMimeType || !isSupportedDeclaration(kind, detected)) throw new Error("FILE_SIGNATURE_MISMATCH");
  return detected;
}

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function starts(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}
