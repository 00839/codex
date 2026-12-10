export function extractProfile({ heading, title, text }) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 100);
  const count = '(\\d[\\d,，]*(?:\\.\\d+)?(?:\\s*[万亿])?\\+?)';
  const fanLabel = new RegExp('^粉丝(?:数)?\\s*[:：]?\\s*' + count + '(?=\\s*(?:$|获赞|关注))');
  const numberOnly = new RegExp('^' + count + '$');
  let followers = null;
  let region = null;

  for (const [index, line] of lines.entries()) {
    if (!followers) {
      followers = line.match(fanLabel)?.[1] ?? null;
      if (!followers && /^粉丝(?:数)?[:：]?$/.test(line)) {
        followers = lines[index + 1]?.match(numberOnly)?.[1] ?? null;
      }
    }
    if (!region) {
      const regionMatch = line.match(/^(?:所在地|地区)\s*[:：]\s*([^|｜]{1,80})$/);
      const separateLabel = /^(?:所在地|地区)[:：]?$/.test(line);
      const value = regionMatch?.[1]?.trim() ?? (separateLabel ? lines[index + 1] : null);
      if (value && /^[\p{L}·・\s-]{1,40}$/u.test(value) && !/^(?:粉丝|关注|获赞|作品|抖音号|IP属地)/i.test(value)) region = value;
    }
  }

  const fromTitle = title.match(/^(.+?)(?:\s*[-_|｜]\s*|\s+)抖音$/)?.[1]?.trim();
  const nickname = fromTitle || heading?.trim();
  if (!nickname || nickname.length > 100 || /^(?:抖音|访问验证|安全验证|用户不存在|登录|登录抖音|推荐|搜索)$/.test(nickname)) return null;
  if (!followers && !region && !lines.some(line => /^抖音号\s*[:：]/.test(line))) return null;
  return { nickname, region, followers };
}
