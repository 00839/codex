import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { IncomingMessage, ServerResponse } from "node:http";
import { AppModule } from "./module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.use((_request: IncomingMessage, response: ServerResponse, next: () => void) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });
  app.enableCors({ origin: process.env.APP_URL ?? "http://localhost:3000", credentials: true });
  app.setGlobalPrefix("api");
  await app.listen(Number(process.env.API_PORT ?? 4000));
}

void bootstrap();
