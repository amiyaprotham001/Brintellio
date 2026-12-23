import { createServer } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClamAvScanner, HttpDocumentOcr, PdfJsDocumentExtractor, Utf8TextDocumentExtractor } from "../../src/storage/document-adapters.js";

const servers: ReturnType<typeof createServer>[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

describe("document security adapters", () => {
  it("scans the entire bounded byte stream with ClamAV and fails closed on unavailable service", async () => {
    const server = createServer((socket) => {
      let input = Buffer.alloc(0);
      socket.on("data", (chunk) => {
        input = Buffer.concat([input, chunk]);
        if (input.length < 10 || input.subarray(0, 10).toString() !== "zINSTREAM\0") return;
        let cursor = 10;
        while (input.length >= cursor + 4) {
          const length = input.readUInt32BE(cursor);
          if (length === 0) {
            socket.end(Buffer.from("stream: OK\0"));
            return;
          }
          if (input.length < cursor + 4 + length) return;
          cursor += 4 + length;
        }
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("TEST_SERVER_ADDRESS_MISSING");
    const scanner = new ClamAvScanner("127.0.0.1", address.port, 2_000);
    await expect(scanner.scan(new Uint8Array([1, 2, 3, 4]), "evidence.pdf")).resolves.toBe("clean");
    await expect(scanner.assertAvailable()).resolves.toBeUndefined();
    await expect(new ClamAvScanner("127.0.0.1", address.port + 1, 100).scan(new Uint8Array([1]), "evidence.pdf")).resolves.toBe("unavailable");
    await expect(new ClamAvScanner("127.0.0.1", address.port + 1, 100).assertAvailable()).rejects.toThrow("DOCUMENT_SCANNER_NOT_READY");
  });

  it("extracts real PDF page text with PDF.js and enforces page and text bounds", async () => {
    const extractor = new PdfJsDocumentExtractor();
    const pages = await extractor.extract(minimalPdf("Hello private RAG"), "application/pdf", 1);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ pageNumber: 1 });
    expect(pages[0]?.text).toContain("Hello private RAG");
    await expect(extractor.extract(new Uint8Array([1, 2, 3]), "application/pdf", 1)).rejects.toThrow();
  });

  it("decodes plain text strictly as UTF-8", async () => {
    const extractor = new Utf8TextDocumentExtractor();
    await expect(extractor.extract(new TextEncoder().encode("Confidential notes"), "text/plain", 1))
      .resolves.toEqual([{ pageNumber: 1, text: "Confidential notes" }]);
    await expect(extractor.extract(new Uint8Array([0xff]), "text/plain", 1)).rejects.toThrow();
  });

  it("sends scanned PDFs only to the configured OCR endpoint and bounds/parses the response", async () => {
    const fetcher = vi.fn<typeof fetch>(async (_input, init) => {
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer private-ocr-test-key");
      expect(new Headers(init?.headers).get("content-type")).toBe("application/pdf");
      expect(init?.redirect).toBe("error");
      return Response.json({ pages: [{ pageNumber: 1, text: "Recognized private text." }] });
    });
    const ocr = new HttpDocumentOcr("https://ocr.internal.example/recognize", "private-ocr-test-key", "ocr-test-v1", fetcher);
    await expect(ocr.recognizePdf(new Uint8Array([1, 2, 3]), 1)).resolves.toEqual([{ pageNumber: 1, text: "Recognized private text." }]);
    expect(fetcher).toHaveBeenCalledOnce();

    const malformed = new HttpDocumentOcr("https://ocr.internal.example/recognize", "private-ocr-test-key", "ocr-test-v1", async () => Response.json({ pages: [{ pageNumber: 1, text: "x" }, { pageNumber: 1, text: "duplicate" }] }));
    await expect(malformed.recognizePdf(new Uint8Array([1]), 2)).rejects.toThrow("DOCUMENT_OCR_RESPONSE_INVALID");
  });
});

function minimalPdf(text: string): Uint8Array {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}
