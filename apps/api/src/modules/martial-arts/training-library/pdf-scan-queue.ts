import { Inject, Injectable } from "@nestjs/common";
import { join } from "node:path";
import { sql } from "@platform/database";
import { DatabaseService } from "../../../core/database/database.service.js";
import { LocalStorage } from "../../../core/storage/storage.js";
import { PdfScanFailure, type PrivatePdfScanner } from "./private-pdf-scanner.js";

const MAX_PDF_BYTES = 20 * 1024 * 1024;
const LEASE_SECONDS = 180;
const CLEANUP_LEASE_SECONDS = 60;
const MAX_ATTEMPTS = 3;

type PdfJob = { organizationId: string; materialId: string; assetId: string; storageKey: string; byteSize: number; token: string };

@Injectable()
export class PrivatePdfScanQueue {
  private readonly root = process.env.MEDIA_STORAGE_ROOT ?? "/var/lib/platform/media";
  private readonly storage = new LocalStorage(join(this.root, "martial-arts-training"));
  private get db() { return this.database.connections.martialArts.db; }

  constructor(@Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject("PrivatePdfScanner") private readonly scanner: PrivatePdfScanner) {}

  async onModuleInit() {
    await this.storage.verifyRoot();
  }

  async processOne(): Promise<boolean> {
    if (await this.processOneCleanup()) return true;
    const job = await this.claim();
    if (!job) return false;
    try {
      if (job.byteSize < 1 || job.byteSize > MAX_PDF_BYTES || !await this.storage.exists(job.storageKey)) {
        throw new PdfScanFailure("storage_missing");
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of await this.storage.read(job.storageKey)) {
        const data = Buffer.from(chunk);
        size += data.length;
        if (size > MAX_PDF_BYTES) throw new PdfScanFailure("storage_missing");
        chunks.push(data);
      }
      if (size !== job.byteSize) throw new PdfScanFailure("storage_missing");
      const file = Buffer.concat(chunks, size);
      const verdict = await this.scanner.inspectAndScan(file);
      await this.complete(job, verdict === "approved" ? "approved" : "rejected",
        verdict === "approved" ? null : "malware_detected");
    } catch (error) {
      const code = error instanceof PdfScanFailure ? error.code : "scan_internal";
      const rejected = ["malformed_pdf", "unsupported_pdf_content", "encrypted_pdf", "malware_detected"].includes(code);
      await this.complete(job, rejected ? "rejected" : "scan_failure", code);
    }
    return true;
  }

  private async processOneCleanup(): Promise<boolean> {
    const job = await this.db.transaction(async (tx) => {
      const { rows: [row] } = await tx.execute<{ organizationId: string; materialId: string; assetId: string;
        storageKey: string; token: string }>(sql`WITH candidate AS (
          SELECT organization_id,id FROM platform.training_material_assets
          WHERE asset_type='pdf' AND removed_at IS NOT NULL AND pdf_cleanup_pending=true
            AND (pdf_cleanup_lease_until IS NULL OR pdf_cleanup_lease_until<=now())
          ORDER BY created_at,organization_id,id FOR UPDATE SKIP LOCKED LIMIT 1
        ) UPDATE platform.training_material_assets asset SET
          pdf_cleanup_lease_until=now()+(${CLEANUP_LEASE_SECONDS} * interval '1 second'),
          pdf_cleanup_job_token=gen_random_uuid()
        FROM candidate WHERE asset.organization_id=candidate.organization_id AND asset.id=candidate.id
        RETURNING asset.organization_id AS "organizationId",asset.material_id AS "materialId",asset.id AS "assetId",
          asset.storage_key AS "storageKey",asset.pdf_cleanup_job_token AS token`);
      return row ?? null;
    });
    if (!job) return false;
    try {
      if (await this.storage.exists(job.storageKey)) await this.storage.delete(job.storageKey);
      await this.db.execute(sql`UPDATE platform.training_material_assets SET pdf_cleanup_pending=false,
        pdf_cleanup_lease_until=NULL,pdf_cleanup_job_token=NULL
        WHERE organization_id=${job.organizationId} AND material_id=${job.materialId} AND id=${job.assetId}
          AND asset_type='pdf' AND removed_at IS NOT NULL AND pdf_cleanup_pending=true AND pdf_cleanup_job_token=${job.token}`);
    } catch {
      // Keep the cleanup lease; the expired lease makes this operation retryable.
    }
    return true;
  }

  private async claim(): Promise<PdfJob | null> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`UPDATE platform.training_material_assets SET pdf_scan_state='scan_failure',
        pdf_scan_error_code='scan_internal',pdf_scan_finished_at=now(),pdf_scan_lease_until=NULL,pdf_scan_job_token=NULL
        WHERE asset_type='pdf' AND removed_at IS NULL AND pdf_scan_state='scanning'
          AND pdf_scan_lease_until <= now() AND pdf_scan_attempts >= ${MAX_ATTEMPTS}`);
      const { rows: [job] } = await tx.execute<{ organizationId: string; materialId: string; assetId: string; storageKey: string; byteSize: string | number; token: string }>(sql`WITH candidate AS (
        SELECT organization_id,id FROM platform.training_material_assets
        WHERE asset_type='pdf' AND removed_at IS NULL AND pdf_scan_attempts < ${MAX_ATTEMPTS}
          AND (pdf_scan_state='pending_scan' OR (pdf_scan_state='scanning' AND pdf_scan_lease_until <= now()))
        ORDER BY created_at,organization_id,id FOR UPDATE SKIP LOCKED LIMIT 1
      ) UPDATE platform.training_material_assets asset SET pdf_scan_state='scanning',
        pdf_scan_attempts=asset.pdf_scan_attempts+1,pdf_scan_started_at=now(),pdf_scan_finished_at=NULL,
        pdf_scan_lease_until=now()+(${LEASE_SECONDS} * interval '1 second'),pdf_scan_job_token=gen_random_uuid(),
        pdf_scan_error_code=NULL
      FROM candidate WHERE asset.organization_id=candidate.organization_id AND asset.id=candidate.id
      RETURNING asset.organization_id AS "organizationId",asset.material_id AS "materialId",asset.id AS "assetId",
        asset.storage_key AS "storageKey",asset.byte_size AS "byteSize",asset.pdf_scan_job_token AS token`);
      return job ? { ...job, byteSize: Number(job.byteSize) } : null;
    });
  }

  private async complete(job: PdfJob, state: "approved" | "rejected" | "scan_failure", errorCode: string | null) {
    await this.db.execute(sql`UPDATE platform.training_material_assets SET pdf_scan_state=${state},
      pdf_scan_error_code=${errorCode},pdf_scan_finished_at=now(),pdf_scan_lease_until=NULL,pdf_scan_job_token=NULL
      WHERE organization_id=${job.organizationId} AND material_id=${job.materialId} AND id=${job.assetId}
        AND asset_type='pdf' AND removed_at IS NULL AND pdf_scan_state='scanning' AND pdf_scan_job_token=${job.token}`);
  }
}
