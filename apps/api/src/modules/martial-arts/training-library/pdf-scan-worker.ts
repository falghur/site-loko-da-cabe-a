import { DatabaseService } from "../../../core/database/database.service.js";
import { PrivatePdfScanQueue } from "./pdf-scan-queue.js";
import { ClamAvPrivatePdfScanner } from "./private-pdf-scanner.js";

const database = new DatabaseService();
const queue = new PrivatePdfScanQueue(database, new ClamAvPrivatePdfScanner());
let running = true;
process.once("SIGTERM", () => { running = false; });
process.once("SIGINT", () => { running = false; });

await queue.onModuleInit();
console.info("Verificador privado de PDFs iniciado; concorrência máxima: 1 job.");
try {
  while (running) {
    let worked = false;
    try { worked = await queue.processOne(); }
    catch { console.error("Falha segura no ciclo do verificador de PDFs."); }
    if (!worked && running) await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
} finally {
  await database.onApplicationShutdown();
  console.info("Verificador privado de PDFs encerrado.");
}
