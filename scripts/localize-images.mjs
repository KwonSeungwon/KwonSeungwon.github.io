#!/usr/bin/env node
/**
 * 본문에 남아있는 티스토리 CDN 이미지를 내려받아 로컬 경로로 치환한다.
 *
 *   node scripts/localize-images.mjs [--posts src/content/posts] [--images public/images] [--concurrency 4]
 *
 * 실패한 이미지는 원래 URL을 그대로 두므로, 여러 번 돌려도 안전하다.
 */

import fs from 'node:fs';
import path from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

const POSTS_DIR = arg('posts', 'src/content/posts');
const IMG_DIR = arg('images', 'public/images');
const CONCURRENCY = Number(arg('concurrency', 4));

const files = fs.readdirSync(POSTS_DIR).filter((f) => f.endsWith('.md') || f.endsWith('.mdx'));

let ok = 0;
let fail = 0;

async function download(url, dest) {
  if (fs.existsSync(dest)) return true;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://tistory.com/' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  return true;
}

for (const file of files) {
  const full = path.join(POSTS_DIR, file);
  let md = fs.readFileSync(full, 'utf8');
  const slug = file.replace(/\.mdx?$/, '');
  const matches = [...md.matchAll(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g)];
  if (!matches.length) continue;

  let index = 1;
  const queue = [];
  for (const m of matches) {
    const [, alt, url] = m;
    const ext = (url.split('?')[0].match(/\.(png|jpe?g|gif|webp|svg|avif)$/i)?.[1] ?? 'png').toLowerCase();
    const rel = `/images/${slug}/${String(index++).padStart(2, '0')}.${ext}`;
    const dest = path.join(IMG_DIR, rel.replace(/^\/images\//, ''));
    queue.push({ url, rel, dest, alt, original: m[0] });
  }

  for (let i = 0; i < queue.length; i += CONCURRENCY) {
    const chunk = queue.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async (job) => {
        try {
          await download(job.url, job.dest);
          md = md.replace(job.original, `![${job.alt}](${job.rel})`);
          ok++;
        } catch (e) {
          fail++;
          console.warn(`  ! ${job.url} — ${e.message}`);
        }
      }),
    );
  }

  fs.writeFileSync(full, md, 'utf8');
}

console.log(`이미지 완료: 성공 ${ok} / 실패 ${fail}`);
console.log(fail ? '실패한 이미지는 원본 URL 그대로 두었습니다. 다시 실행하면 재시도합니다.' : '');
