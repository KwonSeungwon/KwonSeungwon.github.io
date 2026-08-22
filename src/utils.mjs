import { SITE } from './consts.mjs';

const BASE = import.meta.env.BASE_URL ?? '/';

/** base 경로를 붙인 내부 링크를 만든다. url('/posts') → '/repo/posts' */
export function url(path = '/') {
  const base = BASE.endsWith('/') ? BASE.slice(0, -1) : BASE;
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${base}${p}` || '/';
}

/** 2026. 8. 22. 형태 */
export function formatDate(date) {
  return new Intl.DateTimeFormat(SITE.locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Seoul',
  }).format(new Date(date));
}

export function isoDate(date) {
  return new Date(date).toISOString();
}

/** 한글은 분당 500자, 코드/영문 감안해 보수적으로 계산 */
export function readingTime(body = '') {
  const plain = body.replace(/```[\s\S]*?```/g, ' ').replace(/<[^>]+>/g, ' ');
  const chars = plain.replace(/\s/g, '').length;
  return Math.max(1, Math.round(chars / 500));
}

/** URL-safe slug. 한글은 그대로 두되 공백/특수문자만 정리한다. */
export function slugify(input = '') {
  return String(input)
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]+/gu, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '');
}

/** draft 제외 + 최신순 정렬 */
export function publishedSorted(entries) {
  return entries
    .filter((e) => import.meta.env.DEV || !e.data.draft)
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}
