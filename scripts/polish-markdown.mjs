#!/usr/bin/env node
/**
 * 티스토리에서 옮겨온 마크다운의 두 가지 잔재를 정리한다.
 *
 * 1) 한글 조사 앞 강조 깨짐
 *    CommonMark 규칙상 `**볼드**이라고` 는 닫는 `**` 뒤에 한글이 붙어 강조로 인식되지 않는다.
 *    이런 경우만 골라 <strong>/<em> 태그로 바꾼다.
 *
 * 2) HTML 로 그려진 도식이 짧은 문단으로 흩어진 것
 *    티스토리 에디터의 박스 도식은 <div> 여러 개라 문단으로 분해된다.
 *    연속된 짧은 줄 뭉치를 감지해 코드 펜스로 묶는다.
 *
 *   node scripts/polish-markdown.mjs [--posts src/content/posts] [--dry] [--no-diagram] [--no-emphasis]
 */
import fs from 'node:fs';
import path from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 && process.argv[i+1] && !process.argv[i+1].startsWith('--') ? process.argv[i+1] : d; };
const POSTS_DIR = arg('posts', 'src/content/posts');
const DRY = process.argv.includes('--dry');
const DO_DIAGRAM = !process.argv.includes('--no-diagram');
const DO_EMPHASIS = !process.argv.includes('--no-emphasis');

/* 코드 펜스 밖의 구간에만 변환을 적용한다 */
function outsideFences(text, fn) {
  return text
    .split(/(^```[\s\S]*?^```$)/m)
    .map((chunk) => (chunk.startsWith('```') ? chunk : fn(chunk)))
    .join('');
}

/* --- 1) 강조 깨짐 --------------------------------------------------------- */
const WORD_AFTER = '[\\p{L}\\p{N}]';
function fixEmphasis(text) {
  let n = 0;
  const out = outsideFences(text, (chunk) =>
    chunk
      .replace(new RegExp(`\\*\\*([^*\\n]+?)\\*\\*(?=${WORD_AFTER})`, 'gu'), (_m, inner) => { n++; return `<strong>${inner}</strong>`; })
      .replace(new RegExp(`(?<![*\\w])\\*([^*\\n]+?)\\*(?=${WORD_AFTER})`, 'gu'), (_m, inner) => { n++; return `<em>${inner}</em>`; }),
  );
  return { text: out, count: n };
}

/* --- 2) 흩어진 도식 ------------------------------------------------------- */
const DIAGRAM_CHARS = /[│┌└├┐┘─╌↓↑→←⇒▼▲|]/;
const MAX_LINE = 46;
const MIN_RUN = 5;

const isDiagramLine = (b) => {
  if (!b || b.length > MAX_LINE) return false;
  if (/^(#|>|-\s|\d+\.\s|\||!\[|\[|```)/.test(b)) return false;
  if (/^<(strong|em)>/.test(b)) return false;
  if (/[.?!]$/.test(b) || /다\.$/.test(b) || /:$/.test(b)) return false;
  if (b.includes('\n')) return false;
  return true;
};

function fixDiagrams(text) {
  const parts = text.split(/(^```[\s\S]*?^```$)/m);
  let wrapped = 0;

  const processed = parts.map((chunk) => {
    if (chunk.startsWith('```')) return chunk;
    const blocks = chunk.split(/\n{2,}/);
    const out = [];
    let i = 0;
    while (i < blocks.length) {
      if (!isDiagramLine(blocks[i].trim())) { out.push(blocks[i]); i++; continue; }
      let j = i;
      while (j < blocks.length && isDiagramLine(blocks[j].trim())) j++;
      const run = blocks.slice(i, j).map((b) => b.trim());
      const signals = run.filter((b) => DIAGRAM_CHARS.test(b)).length;
      if (run.length >= MIN_RUN && signals >= 2) {
        out.push('```text\n' + run.join('\n') + '\n```');
        wrapped++;
      } else {
        out.push(...blocks.slice(i, j));
      }
      i = j;
    }
    return out.join('\n\n');
  });

  return { text: processed.join(''), count: wrapped };
}

/* -------------------------------- 실행 ----------------------------------- */
const files = fs.readdirSync(POSTS_DIR).filter((f) => /\.mdx?$/.test(f));
let emphasisTotal = 0;
let diagramTotal = 0;
const touched = [];

for (const file of files) {
  const full = path.join(POSTS_DIR, file);
  const src = fs.readFileSync(full, 'utf8');
  const fmEnd = src.indexOf('\n---', 4) + 4;
  const head = src.slice(0, fmEnd);
  let body = src.slice(fmEnd);
  let changed = false;

  if (DO_EMPHASIS) {
    const r = fixEmphasis(body);
    if (r.count) { body = r.text; emphasisTotal += r.count; changed = true; }
  }
  if (DO_DIAGRAM) {
    const r = fixDiagrams(body);
    if (r.count) { body = r.text; diagramTotal += r.count; changed = true; touched.push(`${file} (도식 ${r.count})`); }
  }

  if (changed && !DRY) fs.writeFileSync(full, head + body, 'utf8');
}

console.log(`강조 복구: ${emphasisTotal}건`);
console.log(`도식 코드블록화: ${diagramTotal}건`);
if (touched.length) console.log(touched.map((t) => '  ' + t).join('\n'));
if (DRY) console.log('\n--dry 모드: 파일을 수정하지 않았습니다.');
