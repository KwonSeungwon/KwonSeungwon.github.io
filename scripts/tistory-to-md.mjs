#!/usr/bin/env node
/**
 * Tistory 백업 XML → Astro 마크다운 변환기
 *
 * 사용법
 *   node scripts/tistory-to-md.mjs <backup.xml> [옵션]
 *
 * 옵션
 *   --out <dir>       마크다운 출력 경로 (기본: src/content/posts)
 *   --images <dir>    이미지 저장 경로   (기본: public/images)
 *   --download        본문 이미지를 실제로 내려받아 로컬 경로로 치환
 *   --slug <mode>     id | title | hybrid  (기본: title)
 *   --include-private 비공개/보호 글도 draft: true 로 함께 변환
 *   --limit <n>       앞에서 n개만 변환 (테스트용)
 *   --inspect         변환하지 않고 XML 구조만 출력 (스키마 확인용)
 *
 * 예시
 *   node scripts/tistory-to-md.mjs ~/Downloads/blog.xml --inspect
 *   node scripts/tistory-to-md.mjs ~/Downloads/blog.xml --download
 */

import fs from 'node:fs';
import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';

/* ------------------------------- 인자 파싱 ------------------------------- */
const VALUE_FLAGS = new Set(['out', 'images', 'slug', 'limit']);
const BOOL_FLAGS = new Set(['download', 'include-private', 'inspect', 'help']);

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

const xmlPath = positional[0];
if (!xmlPath || opts.help) {
  console.error('사용법: node scripts/tistory-to-md.mjs <backup.xml> [--inspect] [--download] [--out dir] [--images dir] [--slug id|title|hybrid] [--limit n] [--include-private]');
  process.exit(xmlPath ? 0 : 1);
}
if (!fs.existsSync(xmlPath)) {
  console.error(`파일을 찾을 수 없습니다: ${xmlPath}`);
  process.exit(1);
}

const OUT_DIR = opts.out ?? 'src/content/posts';
const IMG_DIR = opts.images ?? 'public/images';
const SLUG_MODE = opts.slug ?? 'title';
const DOWNLOAD = !!opts.download;
const INCLUDE_PRIVATE = !!opts['include-private'];
const LIMIT = Number(opts.limit) || 0;
const INSPECT = !!opts.inspect;

/* ------------------------------- XML 파싱 -------------------------------- */
const raw = fs.readFileSync(xmlPath, 'utf8');
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  cdataPropName: '__cdata',
  trimValues: false,
  parseTagValue: false,
  isArray: (name) => ['post', 'tag', 'attachment', 'comment', 'category'].includes(name),
});
const doc = parser.parse(raw);

/** CDATA / 중첩 객체를 문자열로 평탄화 */
const text = (v) => {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map(text).filter(Boolean).join(', ');
  if (typeof v === 'object') return text(v.__cdata ?? v['#text'] ?? '');
  return String(v);
};

/** 어떤 깊이에 있든 post 노드 배열을 찾아낸다 */
function findPosts(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 6) return [];
  if (Array.isArray(node.post)) return node.post;
  for (const key of Object.keys(node)) {
    const found = findPosts(node[key], depth + 1);
    if (found.length) return found;
  }
  return [];
}

const posts = findPosts(doc);
if (!posts.length) {
  console.error('XML에서 <post> 노드를 찾지 못했습니다. --inspect 로 구조를 확인해 주세요.');
  console.error('최상위 키:', Object.keys(doc).join(', '));
  process.exit(1);
}

if (INSPECT) {
  console.log(`총 ${posts.length}개의 <post> 발견\n`);
  const keys = new Set();
  posts.forEach((p) => Object.keys(p).forEach((k) => keys.add(k)));
  console.log('post 하위 필드:', [...keys].join(', '), '\n');
  const s = posts[0];
  console.log('--- 첫 번째 글 샘플 ---');
  for (const k of Object.keys(s)) {
    const v = text(s[k]).replace(/\s+/g, ' ').slice(0, 160);
    console.log(`  ${k}: ${v}${v.length >= 160 ? '…' : ''}`);
  }
  process.exit(0);
}

/* ----------------------------- HTML → MD 변환 ---------------------------- */
const td = new TurndownService({
  headingStyle: 'atx',
  hr: '---',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  fence: '```',
  emDelimiter: '*',
  strongDelimiter: '**',
  linkStyle: 'inlined',
});
td.use(gfm);

// Tistory 코드 블록: <pre class="..."><code class="language-xxx">
td.addRule('tistoryCode', {
  filter: (node) => node.nodeName === 'PRE',
  replacement: (_content, node) => {
    const codeEl = node.querySelector?.('code') ?? node;
    const cls = `${node.getAttribute?.('class') ?? ''} ${codeEl.getAttribute?.('class') ?? ''}`;
    const m = cls.match(/(?:language|lang|hljs)[-\s]([a-z0-9+#]+)/i);
    const lang = m ? m[1].toLowerCase() : '';
    const body = (codeEl.textContent ?? '').replace(/\n+$/, '');
    return `\n\n\`\`\`${lang}\n${body}\n\`\`\`\n\n`;
  },
});

// Tistory 이미지 블록: <figure><img><figcaption>
td.addRule('figure', {
  filter: (node) => node.nodeName === 'FIGURE',
  replacement: (_content, node) => {
    const img = node.querySelector?.('img');
    if (!img) return _content;
    const src = img.getAttribute('data-origin-src') || img.getAttribute('src') || '';
    const alt = img.getAttribute('alt') || '';
    const cap = node.querySelector?.('figcaption')?.textContent?.trim() ?? '';
    return `\n\n![${alt || cap}](${src})${cap ? `\n*${cap}*` : ''}\n\n`;
  },
});

// 빈 문단 정리
td.addRule('emptyP', {
  filter: (node) => node.nodeName === 'P' && !node.textContent.trim() && !node.querySelector?.('img'),
  replacement: () => '',
});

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

function makeSlug(post, id, title) {
  const t = slugify(title);
  if (SLUG_MODE === 'id') return String(id || t || 'post');
  if (SLUG_MODE === 'hybrid') return /^[a-z0-9-]+$/.test(t) && t ? t : `${id}-${t}`.replace(/-$/, '');
  return t || String(id || 'post');
}

function toDate(value) {
  const s = text(value).trim();
  if (!s) return new Date();
  if (/^\d{9,11}$/.test(s)) return new Date(Number(s) * 1000); // unix seconds
  if (/^\d{12,14}$/.test(s)) return new Date(Number(s));        // unix millis
  const d = new Date(s.replace(' ', 'T'));
  return isNaN(d) ? new Date() : d;
}

const ymd = (d) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(d); // YYYY-MM-DD

function yamlString(s) {
  return `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ').trim()}"`;
}

/** 본문 앞부분에서 요약을 뽑는다 */
function excerpt(md, len = 110) {
  const plain = md
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > len ? `${plain.slice(0, len).trim()}…` : plain;
}

/* ------------------------------ 이미지 처리 ------------------------------- */
const imageJobs = new Map(); // remoteUrl -> localPath

function registerImage(src, slug, index) {
  if (!src || src.startsWith('data:')) return src;
  if (imageJobs.has(src)) return imageJobs.get(src);
  const clean = src.split('?')[0];
  const ext = (clean.match(/\.(png|jpe?g|gif|webp|svg|avif)$/i)?.[1] ?? 'png').toLowerCase();
  const local = `/images/${slug}/${String(index).padStart(2, '0')}.${ext}`;
  imageJobs.set(src, local);
  return local;
}

async function downloadAll() {
  if (!DOWNLOAD || imageJobs.size === 0) return;
  console.log(`\n이미지 ${imageJobs.size}개 다운로드 중…`);
  let ok = 0;
  let fail = 0;
  for (const [remote, local] of imageJobs) {
    const dest = path.join(IMG_DIR, local.replace(/^\/images\//, ''));
    if (fs.existsSync(dest)) { ok++; continue; }
    try {
      const url = remote.startsWith('//') ? `https:${remote}` : remote;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://tistory.com/' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
      ok++;
    } catch (e) {
      fail++;
      console.warn(`  ! 실패: ${remote} (${e.message})`);
    }
  }
  console.log(`이미지 완료: 성공 ${ok} / 실패 ${fail}`);
}

/* -------------------------------- 메인 ----------------------------------- */
fs.mkdirSync(OUT_DIR, { recursive: true });

const usedSlugs = new Set();
const redirects = {};
let written = 0;
let skipped = 0;

const list = LIMIT ? posts.slice(0, LIMIT) : posts;

for (const post of list) {
  const id = text(post.id ?? post.postId ?? post['@id']).trim();
  const title = text(post.title).trim() || `제목 없음 ${id}`;

  // 공개 여부: 티스토리는 보통 visibility 0=비공개, 1=보호, 2/20=공개
  const visibilityRaw = text(post.visibility ?? post.public ?? '').trim();
  const isPublic = visibilityRaw === '' || Number(visibilityRaw) >= 2 || visibilityRaw === 'public';
  if (!isPublic && !INCLUDE_PRIVATE) { skipped++; continue; }

  const html = text(post.content ?? post.body ?? post.description);
  const pubDate = toDate(post.published ?? post.date ?? post.created ?? post.pubDate);
  const modDate = post.modified ? toDate(post.modified) : null;

  const category = (text(post.category).trim() || 'etc').split('/').pop().trim() || 'etc';

  const tags = []
    .concat(post.tag ?? post.tags ?? [])
    .flatMap((t) => text(t).split(','))
    .map((t) => t.trim())
    .filter(Boolean);

  let slug = makeSlug(post, id, title);
  let n = 2;
  while (usedSlugs.has(slug)) slug = `${makeSlug(post, id, title)}-${n++}`;
  usedSlugs.add(slug);

  let md = td.turndown(html || '');

  // 이미지 경로 치환
  let imgIndex = 1;
  md = md.replace(/!\[([^\]]*)\]\(([^)\s]+)([^)]*)\)/g, (_m, alt, src, rest) => {
    const next = DOWNLOAD ? registerImage(src, slug, imgIndex++) : src;
    return `![${alt}](${next}${rest})`;
  });

  // 티스토리 레거시 매크로 정리
  md = md
    .replace(/\[##_[^_]*_##\]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const fm = [
    '---',
    `title: ${yamlString(title)}`,
    `description: ${yamlString(excerpt(md))}`,
    `pubDate: ${ymd(pubDate)}`,
    modDate ? `updatedDate: ${ymd(modDate)}` : null,
    `category: ${yamlString(category)}`,
    `tags: [${tags.map(yamlString).join(', ')}]`,
    !isPublic ? 'draft: true' : null,
    id ? `tistoryId: ${yamlString(id)}` : null,
    id ? `originalUrl: ${yamlString(`https://www-swpro-com.tistory.com/${id}`)}` : null,
    '---',
    '',
    '',
  ].filter((line) => line !== null).join('\n');

  fs.writeFileSync(path.join(OUT_DIR, `${slug}.md`), `${fm}${md}\n`, 'utf8');
  if (id) redirects[`/${id}`] = `/posts/${slug}`;
  written++;
}

await downloadAll();

fs.writeFileSync(path.resolve('redirects.json'), JSON.stringify(redirects, null, 2), 'utf8');

console.log(`\n변환 완료: ${written}편 작성, ${skipped}편 건너뜀(비공개)`);
console.log(`출력 위치: ${OUT_DIR}`);
console.log(`리다이렉트 맵: redirects.json (기존 티스토리 URL → 새 경로)`);
