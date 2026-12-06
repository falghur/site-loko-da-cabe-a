import { Worker } from "node:worker_threads";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { readdir, stat } from "node:fs/promises";
import { Socket, createConnection } from "node:net";

export type PdfScanFailureCode = "malformed_pdf" | "unsupported_pdf_content" | "encrypted_pdf" |
  "malware_detected" | "scanner_unavailable" | "scanner_timeout" | "signature_database_stale" |
  "storage_missing" | "scan_internal";

export class PdfScanFailure extends Error {
  constructor(readonly code: PdfScanFailureCode) { super("PDF scan failed safely."); }
}

export interface PrivatePdfScanner {
  inspectAndScan(file: Buffer): Promise<"approved" | "rejected">;
}

const structureWorker = `
const { parentPort, workerData } = require("node:worker_threads");
(async () => {
  try {
    const { PDFDocument, PDFDict, PDFArray, PDFRawStream } = await import(workerData.pdfLibUrl);
    const bytes = new Uint8Array(workerData.bytes);
    const head = Buffer.from(bytes.subarray(0, Math.min(bytes.length, 1024))).toString("latin1");
    const tail = Buffer.from(bytes.subarray(Math.max(0, bytes.length - 1024))).toString("latin1");
    if (!/%PDF-(?:1\\.[0-7]|2\\.0)(?:\\s|$)/.test(head) || !/%%EOF[\\x00\\t\\n\\f\\r ]*$/.test(tail)) {
      parentPort.postMessage({ ok: false, code: "malformed_pdf" }); return;
    }
    const document = await PDFDocument.load(bytes, { throwOnInvalidObject: true, updateMetadata: false });
    if (document.getPageCount() < 1) { parentPort.postMessage({ ok: false, code: "malformed_pdf" }); return; }
    const active = new Set(["JavaScript","JS","EmbeddedFiles","EmbeddedFile","EF","OpenAction","AA","Launch",
      "RichMedia","RichMediaContent","RichMediaSettings","XFA","AcroForm","SubmitForm","ImportData","GoToR",
      "Rendition","Sound","Movie","3D","AF","FileAttachment"]);
    const visited = new Set();
    let objects = 0;
    const inspect = (value, depth = 0) => {
      if (!value || typeof value !== "object" || visited.has(value)) return;
      if (depth > 128 || ++objects > 100000) throw new Error("LIMIT");
      visited.add(value);
      if (value instanceof PDFDict) {
        for (const key of value.keys()) {
          if (active.has(key.decodeText())) throw new Error("UNSUPPORTED");
          inspect(value.get(key), depth + 1);
        }
      } else if (value instanceof PDFArray) {
        for (let index = 0; index < value.size(); index++) inspect(value.get(index), depth + 1);
      } else if (value instanceof PDFRawStream) inspect(value.dict, depth + 1);
    };
    inspect(document.catalog);
    for (const [, value] of document.context.enumerateIndirectObjects()) inspect(value);
    parentPort.postMessage({ ok: true });
  } catch (error) {
    const code = error instanceof Error && error.message === "UNSUPPORTED" ? "unsupported_pdf_content"
      : error instanceof Error && /encrypt/i.test(error.message) ? "encrypted_pdf" : "malformed_pdf";
    parentPort.postMessage({ ok: false, code });
  }
})();`;

export async function validatePrivatePdfStructure(file: Buffer, timeoutMs = 5_000): Promise<void> {
  const require = createRequire(import.meta.url);
  const pdfLibUrl = pathToFileURL(require.resolve("pdf-lib")).href;
  const bytes = Uint8Array.from(file);
  const worker = new Worker(structureWorker, {
    eval: true,
    workerData: { bytes, pdfLibUrl },
    resourceLimits: { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 },
  });
  try {
    const result = await new Promise<{ ok: boolean; code?: PdfScanFailureCode }>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new PdfScanFailure("scanner_timeout")), timeoutMs);
      worker.once("message", (message: { ok: boolean; code?: PdfScanFailureCode }) => { clearTimeout(timeout); resolve(message); });
      worker.once("error", (error) => { clearTimeout(timeout); reject(error); });
      worker.once("exit", (code) => {
        if (code !== 0) { clearTimeout(timeout); reject(new Error("PDF parser worker exited unexpectedly.")); }
      });
    });
    if (!result.ok) throw new PdfScanFailure(result.code ?? "malformed_pdf");
  } catch (error) {
    if (error instanceof PdfScanFailure) throw error;
    throw new PdfScanFailure("malformed_pdf");
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}

function write(socket: Socket, data: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    if (socket.destroyed) return reject(new Error("socket closed"));
    if (socket.write(data)) resolve();
    else {
      socket.once("drain", resolve);
      socket.once("error", reject);
    }
  });
}

export class ClamAvPrivatePdfScanner implements PrivatePdfScanner {
  private readonly host = process.env.CLAMAV_HOST ?? "clamav";
  private readonly port = Number(process.env.CLAMAV_PORT ?? 3310);
  private readonly timeoutMs = Number(process.env.CLAMAV_SCAN_TIMEOUT_MS ?? 45_000);
  private readonly signatureDirectory = process.env.CLAMAV_DATABASE_PATH ?? "/var/lib/clamav";
  private readonly maximumSignatureAgeMs = 72 * 60 * 60 * 1000;

  async inspectAndScan(file: Buffer): Promise<"approved" | "rejected"> {
    await validatePrivatePdfStructure(file);
    return this.scanBytes(file);
  }

  async scanBytes(file: Buffer): Promise<"approved" | "rejected"> {
    if (!file.length || file.length > 20 * 1024 * 1024) throw new PdfScanFailure("storage_missing");
    await this.assertSignatureFreshness();
    const response = await this.command("zINSTREAM\0", file);
    if (/FOUND\0?$/.test(response)) return "rejected";
    if (/OK\0?$/.test(response)) return "approved";
    throw new PdfScanFailure("scanner_unavailable");
  }

  private async assertSignatureFreshness() {
    try {
      const names = await readdir(this.signatureDirectory);
      const signatureFiles = names.filter((name) => /^(main|daily|bytecode)\.(?:cvd|cld)$/.test(name));
      if (!signatureFiles.some((name) => name.startsWith("daily."))) throw new PdfScanFailure("signature_database_stale");
      const times = await Promise.all(signatureFiles.map(async (name) => (await stat(`${this.signatureDirectory}/${name}`)).mtimeMs));
      if (!times.length || Date.now() - Math.max(...times) > this.maximumSignatureAgeMs) throw new PdfScanFailure("signature_database_stale");
    } catch (error) {
      if (error instanceof PdfScanFailure) throw error;
      throw new PdfScanFailure("scanner_unavailable");
    }
  }

  private async command(command: string, file: Buffer): Promise<string> {
    if (!Number.isInteger(this.port) || this.port < 1 || this.port > 65535 || !Number.isFinite(this.timeoutMs) || this.timeoutMs < 100) {
      throw new PdfScanFailure("scanner_unavailable");
    }
    const socket = createConnection({ host: this.host, port: this.port });
    socket.setTimeout(this.timeoutMs);
    const response = await new Promise<string>((resolve, reject) => {
      let settled = false;
      const finish = (error?: Error, value = "") => {
        if (settled) return;
        settled = true;
        socket.destroy();
        error ? reject(error) : resolve(value);
      };
      socket.once("connect", async () => {
        try {
          await write(socket, Buffer.from(command, "binary"));
          if (file.length) {
            const chunkSize = 64 * 1024;
            for (let offset = 0; offset < file.length; offset += chunkSize) {
              const chunk = file.subarray(offset, Math.min(file.length, offset + chunkSize));
              const length = Buffer.allocUnsafe(4); length.writeUInt32BE(chunk.length);
              await write(socket, length); await write(socket, chunk);
            }
          }
          const end = Buffer.alloc(4); await write(socket, end);
        } catch { finish(new PdfScanFailure("scanner_unavailable")); }
      });
      socket.on("data", (chunk) => {
        const all = Buffer.concat([received, Buffer.from(chunk)]);
        received = all;
        const terminator = all.indexOf(0);
        if (terminator >= 0) finish(undefined, all.subarray(0, terminator).toString("utf8"));
        else if (all.length > 4096) finish(new PdfScanFailure("scanner_unavailable"));
      });
      let received = Buffer.alloc(0);
      socket.once("timeout", () => finish(new PdfScanFailure("scanner_timeout")));
      socket.once("error", () => finish(new PdfScanFailure("scanner_unavailable")));
      socket.once("close", () => { if (!settled) finish(new PdfScanFailure("scanner_unavailable")); });
    }).catch((error: unknown) => {
      if (error instanceof PdfScanFailure) throw error;
      throw new PdfScanFailure("scanner_unavailable");
    });
    return response;
  }
}
