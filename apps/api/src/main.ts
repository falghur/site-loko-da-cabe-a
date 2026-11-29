import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import multipart from "@fastify/multipart";
import { AppModule } from "./app.module.js";

try {
  const app = await NestFactory.create(AppModule, new FastifyAdapter({ bodyLimit: 8_192, requestTimeout: 120_000 }), { abortOnError: false });
  await app.getHttpAdapter().getInstance().register(multipart);
  app.enableShutdownHooks();
  await app.listen(3000, "0.0.0.0");
} catch {
  console.error("Falha ao iniciar a API. Verifique a configuração local.");
  process.exitCode = 1;
}
