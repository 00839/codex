import { BadRequestException } from '@nestjs/common';

export const searchKind = 'EMPLOYEE_DOUYIN_SEARCH';
export const profileKind = 'EMPLOYEE_DOUYIN_PROFILE';
export const contactKind = 'EMPLOYEE_WECHAT_CONTACT';
export const browserKinds = [searchKind, profileKind];
export const employeeKinds = [...browserKinds, contactKind];
export const devicePlatforms = ['employee-cloud', 'employee-windows'];

export function field(value: unknown, max: number, pattern?: RegExp) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max ||
      (pattern && !pattern.test(value.trim()))) throw new BadRequestException('Invalid employee task field');
  return value.trim();
}

export const profileId = (value: unknown) => field(value, 128, /^[a-zA-Z0-9_-]+$/);
export const keyword = (value: unknown) => field(value, 40, /^[\p{L}\p{N} -]+$/u);

export function schedule(value: unknown) {
  if (value === undefined || value === '') return new Date();
  const input = field(value, 24);
  const date = new Date(input);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== input) {
    throw new BadRequestException('Use an ISO UTC scheduled time');
  }
  return date;
}

export function candidates(value: unknown) {
  if (!Array.isArray(value) || value.length > 20) throw new BadRequestException('Invalid candidates');
  return [...new Set(value.map(profileId))];
}

export function profile(value: unknown) {
  const input = value as { nickname?: unknown; followers?: unknown } | undefined;
  const nickname = field(input?.nickname, 100);
  const followers = input?.followers == null ? null : field(input.followers, 30, /^\d[\d,，]*(?:\.\d+)?(?:\s*[万亿])?\+?$/);
  const number = followers === null ? 0 : Number.parseFloat(followers.replace(/[,，]/g, ''));
  const multiplier = followers?.includes('亿') ? 1e8 : followers?.includes('万') ? 1e4 : 1;
  const score = Math.min(100, Math.round(Math.log10(1 + number * multiplier) * 15));
  return { nickname, followers, score };
}
