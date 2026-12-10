import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { Request, Response, NextFunction } from "express";
import { AppModule } from "./app.module";
import { localOwnerEmail } from "./local-workspace";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const webUrl = new URL(process.env.WEB_ORIGIN ?? "http://localhost:3000");
  const origin = webUrl.origin;
  const port = Number(process.env.PORT ?? 4000);
  const loopback = ["localhost", "127.0.0.1"];
  if (localOwnerEmail && !loopback.includes(webUrl.hostname)) {
    throw new Error("Local workspace mode requires a loopback web origin");
  }
  const allowedOrigins = new Set(localOwnerEmail
    ? loopback.map(host => webUrl.protocol + "//" + host + (webUrl.port ? ":" + webUrl.port : ""))
    : [origin]);
  const localHosts = new Set([
    ...[...allowedOrigins].map(value => new URL(value).host),
    ...loopback.map(host => host + ":" + port),
  ]);
  app.enableCors({ origin, credentials: true });
  app.enableShutdownHooks();
  app.setGlobalPrefix("api");

  const attempts = new Map<string, number>();
  const cleanup = setInterval(() => attempts.clear(), 60_000);
  cleanup.unref();
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    if (localOwnerEmail) {
      const host = req.get("host") ?? "";
      const forwarded = req.get("x-forwarded-host");
      if (!localHosts.has(host) || (forwarded && !localHosts.has(forwarded)) ||
          (req.headers.origin && !allowedOrigins.has(req.headers.origin)) || req.get("sec-fetch-site") === "cross-site") {
        res.status(403).json({ message: "本机工作台仅接受本机页面请求" });
        return;
      }
      if (req.method === "POST" && /^\/api\/auth(?:\/|$)/i.test(req.path)) {
        res.status(404).json({ message: "本机工作台直接进入，无需登录" });
        return;
      }
    }
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) &&
        (!allowedOrigins.has(req.headers.origin ?? "") || !req.is("application/json"))) {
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
  if (localOwnerEmail) await app.listen(port, "127.0.0.1");
  else await app.listen(port);
}

void bootstrap();
