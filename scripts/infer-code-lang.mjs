#!/usr/bin/env node
/**
 * 언어 표기가 없는 ``` 코드 블록에 언어를 추론해 붙인다.
 * 티스토리 에디터가 language 클래스를 남기지 않아 하이라이팅이 안 되는 문제를 보완한다.
 *
 *   node scripts/infer-code-lang.mjs [--posts src/content/posts] [--dry]
 */
import fs from 'node:fs';
import path from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 && process.argv[i+1] && !process.argv[i+1].startsWith('--') ? process.argv[i+1] : d; };
const POSTS_DIR = arg('posts', 'src/content/posts');
const DRY = process.argv.includes('--dry');

/** 점수가 가장 높은 언어를 고른다. 확신이 없으면 빈 문자열(표기 없음). */
function detect(code) {
  const c = code.trim();
  if (!c) return '';
  const score = {};
  const add = (lang, n = 1) => (score[lang] = (score[lang] ?? 0) + n);
  const has = (re) => re.test(c);

  // SQL
  if (has(/^\s*(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+(TABLE|INDEX)|ALTER\s+TABLE|EXPLAIN)\b/im)) add('sql', 4);
  if (has(/\b(FROM|WHERE|GROUP\s+BY|ORDER\s+BY|INNER\s+JOIN|LEFT\s+JOIN|UNION(\s+ALL)?)\b/i)) add('sql', 2);
  if (has(/^\s*--\s/m)) add('sql', 1);

  // Java
  if (has(/\b(public|private|protected)\s+(static\s+)?(final\s+)?[\w<>\[\]]+\s+\w+\s*\(/)) add('java', 3);
  if (has(/\bSystem\.out\.print/)) add('java', 3);
  if (has(/^\s*(import\s+(java|javax|org\.springframework)|package\s+[\w.]+;)/m)) add('java', 4);
  if (has(/@(Override|Service|Controller|RestController|Repository|Component|Autowired|Transactional|Entity|Test)\b/)) add('java', 3);
  if (has(/\b(String|List|Map|ArrayList|HashMap|Optional)\s*<?/)) add('java', 1);

  // Kotlin
  if (has(/\b(fun\s+\w+\s*\(|val\s+\w+\s*[:=]|var\s+\w+\s*:\s*\w)/)) add('kotlin', 2);
  if (has(/\bdata\s+class\s+\w+/)) add('kotlin', 3);

  // JavaScript / TypeScript
  if (has(/\b(function\s+\w*\s*\(|=>\s*[{(]|console\.(log|error))/)) add('javascript', 3);
  if (has(/\b(const|let)\s+\w+\s*=/)) add('javascript', 2);
  if (has(/\b(document\.|window\.|querySelector|addEventListener)/)) add('javascript', 3);
  if (has(/\$\(['"#.]/)) add('javascript', 3); // jQuery
  if (has(/\b(export\s+default|import\s+.+\s+from\s+['"])/)) add('javascript', 2);
  if (has(/:\s*(string|number|boolean)\b|\binterface\s+\w+\s*\{/)) add('typescript', 3);

  // Vue / HTML
  if (has(/<template>|v-(if|for|model|bind|on)[=:]|@click=/)) add('vue', 4);
  if (has(/<\/?(html|body|head|div|span|table|form|script|link|meta)\b/i)) add('html', 3);

  // XML
  if (has(/<\?xml|<(dependency|project|bean|beans|configuration|persistence)\b/)) add('xml', 4);

  // JSON
  if (has(/^\s*[{[][\s\S]*[}\]]\s*$/) && has(/"[\w-]+"\s*:/)) add('json', 4);

  // Shell
  if (has(/^\s*(\$|#)\s+\S/m)) add('bash', 3);
  if (has(/\b(sudo|apt-get|yum\s+install|docker(\s+-\w+)*\s+(run|ps|build|compose)|npm\s+(i|install|run)|yarn\s+\w|git\s+(clone|commit|push)|chmod|mkdir|curl\s+-)/)) add('bash', 3);

  // YAML / properties
  if (has(/^\s*[\w.-]+:\s*(\||>|$)/m) && !has(/[{};]/)) add('yaml', 2);
  if (has(/^\s*[\w.]+\s*=\s*\S+$/m) && has(/^\s*(spring|server|logging|jdbc)\./m)) add('properties', 3);

  // Python
  if (has(/^\s*def\s+\w+\s*\(.*\)\s*:/m) || has(/^\s*(from\s+\w+\s+)?import\s+\w+$/m) && has(/^\s{4}/m)) add('python', 3);

  // 스택트레이스 / 로그
  if (has(/^\s*(at\s+[\w.$]+\([\w.]+:\d+\)|Caused by:|Exception in thread)/m)) add('text', 5);

  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  if (!best || best[1] < 3) return '';
  return best[0] === 'text' ? '' : best[0];
}

const files = fs.readdirSync(POSTS_DIR).filter((f) => /\.mdx?$/.test(f));
const tally = {};
let touched = 0;
let blocks = 0;

for (const file of files) {
  const full = path.join(POSTS_DIR, file);
  const src = fs.readFileSync(full, 'utf8');
  let changed = false;

  const out = src.replace(/```[ \t]*\n([\s\S]*?)```/g, (m, code) => {
    blocks++;
    const lang = detect(code);
    if (!lang) return m;
    tally[lang] = (tally[lang] ?? 0) + 1;
    changed = true;
    return '```' + lang + '\n' + code + '```';
  });

  if (changed) {
    touched++;
    if (!DRY) fs.writeFileSync(full, out, 'utf8');
  }
}

console.log(`언어 없는 코드블록 ${blocks}개 검사 → ${Object.values(tally).reduce((a, b) => a + b, 0)}개에 언어 부여 (${touched}개 파일)`);
console.log(Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${k}: ${v}`).join('\n') || '  (없음)');
if (DRY) console.log('\n--dry 모드: 파일을 수정하지 않았습니다.');
