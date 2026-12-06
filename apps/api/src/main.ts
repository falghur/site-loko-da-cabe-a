import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import multipart from "@fastify/multipart";
import { AppModule } from "./app.module.js";

try {
  // Import batches send only mapped rows (never the workbook), capped at 50 rows per request.
  const app = await NestFactory.create(AppModule, new FastifyAdapter({ bodyLimit: 256 * 1024, requestTimeout: 120_000 }), { abortOnError: false, rawBody: true });
  await app.getHttpAdapter().getInstance().register(multipart);
  app.enableShutdownHooks();
  await app.listen(3000, "0.0.0.0");
} catch (error) {
  const failure = error instanceof Error ? error : new Error("Erro inesperado");
  const code = "code" in failure && typeof failure.code === "string" ? failure.code : undefined;
  const detail = failure.message.replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[conexão PostgreSQL]").replace(/(password\s*[=:]\s*)\S+/gi, "$1[redigida]");
  const cause = failure.cause instanceof Error ? failure.cause : undefined;
  const causeCode = cause && "code" in cause && typeof cause.code === "string" ? cause.code : undefined;
  const causeDetail = cause?.message.replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[conexão PostgreSQL]").replace(/(password\s*[=:]\s*)\S+/gi, "$1[redigida]");
  console.error("Falha ao iniciar a API. Verifique a configuração local.", {
    type: failure.name, ...(code ? { code } : {}), detail, ...(causeCode ? { causeCode } : {}), ...(causeDetail ? { causeDetail } : {}),
  });
  process.exitCode = 1;
}
