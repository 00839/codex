import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { Request, Response, NextFunction } from "express";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const origin = new URL(process.env.WEB_ORIGIN ?? "http://localhost:3000").origin;
  app.enableCors({ origin, credentials: true });
  app.enableShutdownHooks();
  app.setGlobalPrefix("api");

  const attempts = new Map<string, number>();
  const cleanup = setInterval(() => attempts.clear(), 60_000);
  cleanup.unref();
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) &&
        (req.headers.origin !== origin || !req.is("application/json"))) {
      res.status(403).json({ message: "请求来源或内容类型不允许" });
      return;
    }
    if (req.method === "POST" && req.path.startsWith("/api/auth/") && req.path !== "/api/auth/logout") {
      const key = req.ip ?? "unknown";
      const count = attempts.get(key) ?? 0;
      if (count >= 15 || (attempts.size >= 10_000 && !attempts.has(key))) {
        res.status(429).json({ message: "请求过于频繁，请稍后重试" });
        return;
      }
      attempts.set(key, count + 1);
    }
    next();
  });
  await app.listen(Number(process.env.PORT ?? 4000));
}

void bootstrap();
