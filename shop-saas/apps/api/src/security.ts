import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { createTransport } from "nodemailer";

const derive = promisify(scrypt);

export function text(value: unknown, max = 120) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new BadRequestException("输入内容无效");
  }
  return value.trim();
}

export function email(value: unknown) {
  const address = text(value, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    throw new BadRequestException("邮箱格式无效");
  }
  return address;
}

export function token() {
  return randomBytes(32).toString("base64url");
}

export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function password(value: unknown, minimum = 1) {
  if (typeof value !== "string" || value.length < minimum || Buffer.byteLength(value) > 256) {
    throw new BadRequestException("密码长度无效");
  }
  return value;
}

export async function hashPassword(value: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = await derive(value, salt, 64) as Buffer;
  return salt + ":" + hash.toString("hex");
}

export async function matchesPassword(value: string, stored?: string) {
  const [salt, hash] = (stored ?? "").split(":");
  const valid = /^[a-f0-9]{32}$/.test(salt) && /^[a-f0-9]{128}$/.test(hash ?? "");
  const expected = valid ? Buffer.from(hash, "hex") : Buffer.alloc(64);
  const actual = await derive(value, valid ? salt : "missing-account", 64) as Buffer;
  return timingSafeEqual(actual, expected) && valid;
}

export async function sendLink(to: string, path: string, subject: string, params: Record<string, string>) {
  const { SMTP_URL, MAIL_FROM, WEB_ORIGIN } = process.env;
  if (!SMTP_URL || !MAIL_FROM || !WEB_ORIGIN) {
    throw new ServiceUnavailableException("邮件服务尚未配置");
  }
  const url = new URL(path, WEB_ORIGIN);
  url.hash = new URLSearchParams(params).toString();
  try {
    await createTransport(SMTP_URL).sendMail({
      from: MAIL_FROM, to, subject, text: url.toString(),
    });
  } catch {
    throw new ServiceUnavailableException("邮件发送失败，请稍后重试");
  }
}
