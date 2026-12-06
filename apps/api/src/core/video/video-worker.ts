import { DatabaseService } from "../database/database.service.js";
import { ImageProcessing } from "../media/image-processing.js";
import { VideoLibrary, type VideoBusiness } from "./video.service.js";

const businesses: VideoBusiness[] = ["automotive", "martial-arts"];
const database = new DatabaseService();
const videos = new VideoLibrary(database, new ImageProcessing());
let running = true;
let nextCleanup = 0;
process.once("SIGTERM", () => { running = false; });
process.once("SIGINT", () => { running = false; });

await videos.onModuleInit();
console.info("Processador de vídeo iniciado; concorrência máxima: 1 job.");
try {
  while (running) {
    let worked = false;
    if (Date.now() >= nextCleanup) {
      await videos.cleanupRemovedFiles("automotive");
      await videos.cleanupRemovedFiles("martial-arts");
      nextCleanup = Date.now() + 60_000;
    }
    for (const business of businesses) {
      try {
        const job = await videos.processClaim(business);
        if (!job) continue;
        worked = true;
        await videos.processJob(business, job);
        console.info(`Vídeo processado; domínio=${business}, job=${job.mediaId}, tentativa=${job.attempts}.`);
      } catch (error) {
        console.error(`Falha no ciclo do processador; domínio=${business}: ${error instanceof Error ? error.message : "erro desconhecido"}.`);
      }
    }
    if (!worked && running) await new Promise((resolve) => setTimeout(resolve, 1500));
  }
} finally {
  await database.onApplicationShutdown();
  console.info("Processador de vídeo encerrado.");
}
