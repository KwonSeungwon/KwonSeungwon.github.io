#!/usr/bin/env node
/**
 * 브라우저 수집 JSON → Astro 마크다운 변환기
 *
 * 입력 형식: { blog, exportedAt, count, posts: [{ id, title, desc, pub, category, tags, md }] }
 *
 * 사용법
 *   node scripts/import-json.mjs <export.json> [--out src/content/posts] [--slug title|id|hybrid] [--clean]
 */

import fs from 'node:fs';
import path from 'node:path';

const VALUE_FLAGS = new Set(['out', 'slug', 'blog']);
const BOOL_FLAGS = new Set(['clean', 'help']);

const argv = process.argv.slice(2);
const opts = {};
const positional = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--')) {
    const name = a.slice(2);
    if (VALUE_FLAGS.has(name)) opts[name] = argv[++i];
    else if (BOOL_FLAGS.has(name)) opts[name] = true;
    else console.warn(`알 수 없는 옵션: ${a}`);
  } else positional.push(a);
}

const jsonPath = positional[0];
if (!jsonPath || opts.help) {
  console.error('사용법: node scripts/import-json.mjs <export.json> [--out dir] [--slug title|id|hybrid] [--clean]');
  process.exit(jsonPath ? 0 : 1);
}

const OUT_DIR = opts.out ?? 'src/content/posts';
const SLUG_MODE = opts.slug ?? 'title';

const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const posts = Array.isArray(data) ? data : data.posts;
const BLOG = opts.blog ?? data.blog ?? 'www-swpro-com.tistory.com';
if (!Array.isArray(posts)) {
  console.error('posts 배열을 찾을 수 없습니다.');
  process.exit(1);
}

/* ------------------------------- 유틸 ------------------------------------ */
function slugify(input = '') {
  return String(input)
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]+/gu, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

function makeSlug(id, title) {
  const t = slugify(title);
  if (SLUG_MODE === 'id') return String(id);
  if (SLUG_MODE === 'hybrid') return /^[a-z0-9-]+$/.test(t) && t ? t : `${id}-${t}`.replace(/-$/, '');
  return t || String(id);
}

const ymd = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d)) return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(d);
};

const yamlString = (s) =>
  `"${String(s ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ').trim()}"`;

/** 티스토리 카테고리명을 블로그 카테고리로 정규화 */
const CATEGORY_MAP = {
  '카테고리 없음': '기타',
  OTHERS: '기타',
  'DAILY LIFE': '일상',
  'SPRING FRAMEWORK': 'Spring',
  JAVASCRIPT: 'JavaScript',
  JAVA: 'Java',
  SQL: 'SQL',
  DATABASE: 'Database',
  NETWORK: 'Network',
  LINUX: 'Linux',
  REPOSITORY: 'Repository',
};
const normCategory = (c) => {
  const raw = String(c || '').trim().split('/').pop().trim();
  return CATEGORY_MAP[raw] ?? CATEGORY_MAP[raw.toUpperCase()] ?? raw ?? '기타';
};

function excerpt(md, fallback = '', len = 110) {
  const plain = String(md)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[#>\-*|]+\s*/gm, ' ')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const src = plain || String(fallback).trim();
  return src.length > len ? `${src.slice(0, len).trim()}…` : src;
}

/** 본문 정리: 티스토리 잔재 제거 */
function tidy(md) {
  return String(md)
    .replace(/\[##_[^_]*_##\]/g, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* -------------------------------- 실행 ----------------------------------- */
fs.mkdirSync(OUT_DIR, { recursive: true });

if (opts.clean) {
  for (const f of fs.readdirSync(OUT_DIR)) {
    if (f.endsWith('.md') || f.endsWith('.mdx')) fs.unlinkSync(path.join(OUT_DIR, f));
  }
  console.log(`기존 마크다운 삭제: ${OUT_DIR}`);
}

const usedSlugs = new Set();
const redirects = {};
const remoteImages = new Set();
let written = 0;
let empty = 0;

for (const p of posts) {
  const md = tidy(p.md ?? '');
  if (!md) { empty++; continue; }

  let slug = makeSlug(p.id, p.title);
  let n = 2;
  const baseSlug = slug;
  while (usedSlugs.has(slug)) slug = `${baseSlug}-${n++}`;
  usedSlugs.add(slug);

  for (const m of md.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g)) remoteImages.add(m[1]);

  const tags = [...new Set((p.tags ?? []).map((t) => String(t).trim()).filter(Boolean))];

  const fm = [
    '---',
    `title: ${yamlString(p.title)}`,
    `description: ${yamlString(excerpt(md, p.desc))}`,
    `pubDate: ${ymd(p.pub)}`,
    `category: ${yamlString(normCategory(p.category))}`,
    `tags: [${tags.map(yamlString).join(', ')}]`,
    `tistoryId: ${yamlString(p.id)}`,
    `originalUrl: ${yamlString(`https://${BLOG}/${p.id}`)}`,
    '---',
    '',
    '',
  ].join('\n');

  fs.writeFileSync(path.join(OUT_DIR, `${slug}.md`), `${fm}${md}\n`, 'utf8');
  redirects[`/${p.id}`] = `/posts/${slug}`;
  written++;
}

fs.writeFileSync(path.resolve('redirects.json'), JSON.stringify(redirects, null, 2), 'utf8');
fs.writeFileSync(
  path.resolve('remote-images.txt'),
  [...remoteImages].join('\n'),
  'utf8',
);

console.log(`변환 완료: ${written}편 작성${empty ? `, ${empty}편 본문 없음(건너뜀)` : ''}`);
console.log(`출력 위치: ${OUT_DIR}`);
console.log(`리다이렉트 맵: redirects.json`);
console.log(`외부 이미지 ${remoteImages.size}개 → remote-images.txt (localize-images.mjs 로 내려받기 가능)`);
