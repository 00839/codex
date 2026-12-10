// Legacy queue jobs have no verifiable platform grant or isolated browser lease.
import { UnrecoverableError, Worker } from "bullmq";

const redis = new URL(process.env.REDIS_URL ?? "redis://localhost:6379");
if (!["redis:", "rediss:"].includes(redis.protocol)) throw new Error("Invalid Redis URL");

new Worker("shop-browser-sync", async () => {
  throw new UnrecoverableError("Browser sync requires an approved connector and a verified platform grant");
}, {
  connection: {
    host: redis.hostname,
    port: Number(redis.port || 6379),
    username: decodeURIComponent(redis.username) || undefined,
    password: decodeURIComponent(redis.password) || undefined,
    db: Number(redis.pathname.slice(1) || 0),
    tls: redis.protocol === "rediss:" ? {} : undefined,
    maxRetriesPerRequest: null,
  },
});
