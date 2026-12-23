import { once } from "node:events";
import { createConnection, type Socket } from "node:net";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { DocumentExtractor, DocumentOcr, ExtractedPage, MalwareScanner } from "./document-processing.js";

const MAX_OCR_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_EXTRACTED_CHARACTERS = 1_000_000;
const MAX_PAGES = 200;
const ocrResponse = z.object({ pages: z.array(z.object({ pageNumber: z.number().int().positive().max(MAX_PAGES), text: z.string() }).strict()).min(1).max(MAX_PAGES) }).strict();

export class ClamAvScanner implements MalwareScanner {
  readonly version = "clamav-instream-v1";

  constructor(private readonly host: string, private readonly port = 3310, private readonly timeoutMs = 30_000) {}

  async assertAvailable(signal?: AbortSignal): Promise<void> {
    const result = await this.scan(new TextEncoder().encode("brintellio-document-processing-healthcheck"), "healthcheck.txt", signal);
    if (result !== "clean") throw new Error("DOCUMENT_SCANNER_NOT_READY");
  }

  async scan(bytes: Uint8Array, _filename: string, signal?: AbortSignal): Promise<"clean" | "infected" | "unavailable"> {
    if (!bytes.byteLength || signal?.aborted) return "unavailable";
    const socket = createConnection({ host: this.host, port: this.port });
    socket.setTimeout(this.timeoutMs);
    return new Promise((resolve) => {
      let done = false;
      let response = "";
      const finish = (result: "clean" | "infected" | "unavailable") => {
        if (done) return;
        done = true;
        signal?.removeEventListener("abort", onAbort);
        socket.destroy();
        resolve(result);
      };
      const onAbort = () => finish("unavailable");
      const parseResponse = () => {
        const line = response.replace(/\0.*$/s, "").trim();
        if (/\bFOUND$/i.test(line)) finish("infected");
        else if (/\bOK$/i.test(line)) finish("clean");
        else finish("unavailable");
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      socket.on("timeout", () => finish("unavailable"));
      socket.on("error", () => finish("unavailable"));
      socket.on("data", (chunk: Buffer) => {
        response += chunk.toString("utf8");
        if (response.length > 4_096) finish("unavailable");
        else if (response.includes("\0")) parseResponse();
      });
      socket.on("end", parseResponse);
      socket.once("connect", () => {
        void (async () => {
          try {
            await writeBounded(socket, Buffer.from("zINSTREAM\0"));
            const chunkSize = 64 * 1024;
            for (let offset = 0; offset < bytes.byteLength; offset += chunkSize) {
              if (signal?.aborted) return finish("unavailable");
              const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.byteLength));
              const header = Buffer.allocUnsafe(4);
              header.writeUInt32BE(chunk.byteLength, 0);
              await writeBounded(socket, header);
              await writeBounded(socket, chunk);
            }
            socket.end(Buffer.alloc(4));
          } catch {
            finish("unavailable");
          }
        })();
      });
    });
  }
}

async function writeBounded(socket: Socket, chunk: Uint8Array): Promise<void> {
  if (!socket.write(chunk)) await once(socket, "drain");
}

export class Utf8TextDocumentExtractor implements DocumentExtractor {
  readonly version = "utf8-text-v1";

  async extract(bytes: Uint8Array, mimeType: string, maxPages: number, signal?: AbortSignal): Promise<readonly ExtractedPage[]> {
    if (mimeType !== "text/plain" || maxPages < 1 || signal?.aborted) throw new Error("TEXT_EXTRACTION_UNAVAILABLE");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!text.trim() || text.length > MAX_EXTRACTED_CHARACTERS) throw new Error("TEXT_EXTRACTION_LIMIT");
    return [{ pageNumber: 1, text }];
  }
}

export class PdfJsDocumentExtractor implements DocumentExtractor {
  readonly version = "pdfjs-5.4.624-text-v1";

  async extract(bytes: Uint8Array, mimeType: string, maxPages: number, signal?: AbortSignal): Promise<readonly ExtractedPage[]> {
    if (mimeType !== "application/pdf" || maxPages < 1 || signal?.aborted) throw new Error("PDF_EXTRACTION_UNAVAILABLE");
    const loadingTask = getDocument({
      data: new Uint8Array(bytes),
      isEvalSupported: false,
      enableXfa: false,
      stopAtErrors: true,
      useSystemFonts: false,
      disableFontFace: true,
      maxImageSize: 16_000_000,
      canvasMaxAreaInBytes: 16_000_000,
      verbosity: 0,
    });
    let document: Awaited<typeof loadingTask.promise> | undefined;
    try {
      document = await loadingTask.promise;
      if (document.numPages < 1 || document.numPages > Math.min(maxPages, MAX_PAGES)) throw new Error("PDF_PAGE_LIMIT");
      const pages: ExtractedPage[] = [];
      let totalCharacters = 0;
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
        if (signal?.aborted) throw new Error("PDF_EXTRACTION_CANCELLED");
        const page = await document.getPage(pageNumber);
        const content = await page.getTextContent({ includeMarkedContent: false, disableNormalization: false });
        const text = content.items.map((item) => {
          if (!("str" in item) || typeof item.str !== "string") return "";
          return `${item.str}${"hasEOL" in item && item.hasEOL ? "\n" : " "}`;
        }).join("").trim();
        totalCharacters += text.length;
        if (totalCharacters > MAX_EXTRACTED_CHARACTERS) throw new Error("PDF_TEXT_LIMIT");
        pages.push({ pageNumber, text });
        page.cleanup();
      }
      return pages;
    } finally {
      if (document) await document.destroy().catch(() => {});
      else await loadingTask.destroy().catch(() => {});
    }
  }
}

export class HttpDocumentOcr implements DocumentOcr {
  readonly version: string;

  constructor(private readonly endpoint: string, private readonly apiKey: string, version: string, private readonly fetcher: typeof fetch = fetch) {
    this.version = version;
  }

  async recognizePdf(bytes: Uint8Array, maxPages: number, signal?: AbortSignal): Promise<readonly ExtractedPage[]> {
    const timeout = AbortSignal.timeout(120_000);
    const combinedSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const response = await this.fetcher(this.endpoint, {
      method: "POST",
      headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/pdf", accept: "application/json" },
      body: new Uint8Array(bytes),
      redirect: "error",
      cache: "no-store",
      signal: combinedSignal,
    });
    if (!response.ok) throw new Error("DOCUMENT_OCR_REQUEST_FAILED");
    const contentLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > MAX_OCR_RESPONSE_BYTES) throw new Error("DOCUMENT_OCR_RESPONSE_TOO_LARGE");
    const text = await readBoundedResponse(response, MAX_OCR_RESPONSE_BYTES);
    const parsed = ocrResponse.safeParse(JSON.parse(text));
    if (!parsed.success || parsed.data.pages.length > Math.min(maxPages, MAX_PAGES)
      || parsed.data.pages.reduce((sum, page) => sum + page.text.length, 0) > MAX_EXTRACTED_CHARACTERS
      || new Set(parsed.data.pages.map((page) => page.pageNumber)).size !== parsed.data.pages.length) {
      throw new Error("DOCUMENT_OCR_RESPONSE_INVALID");
    }
    return parsed.data.pages;
  }
}

async function readBoundedResponse(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) throw new Error("DOCUMENT_OCR_RESPONSE_INVALID");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new Error("DOCUMENT_OCR_RESPONSE_TOO_LARGE");
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function createDocumentExtractors(): ReadonlyMap<string, DocumentExtractor> {
  return new Map<string, DocumentExtractor>([
    ["text/plain", new Utf8TextDocumentExtractor()],
    ["application/pdf", new PdfJsDocumentExtractor()],
  ]);
}

export function createDocumentOcr(config: AppConfig, fetcher: typeof fetch = fetch): DocumentOcr | undefined {
  return config.DOCUMENT_OCR_URL && config.DOCUMENT_OCR_API_KEY
    ? new HttpDocumentOcr(config.DOCUMENT_OCR_URL, config.DOCUMENT_OCR_API_KEY, config.DOCUMENT_OCR_VERSION, fetcher)
    : undefined;
}
