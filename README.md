# Share the knowledge

Astro 기반 개인 블로그. 기존 티스토리(`www-swpro-com.tistory.com`)에서 이관.

## 빠른 시작

```bash
npm install
npm run dev        # http://localhost:4321
npm run build      # dist/ 생성
npm run preview    # 빌드 결과 미리보기
```

## 처음 한 번만 할 설정

### 1. `src/consts.mjs` 수정

```js
export const SITE = {
  url: 'https://<username>.github.io',  // 본인 GitHub Pages 주소
  base: '/',                            // 프로젝트 저장소면 '/<repo>'
  author: 'winy.vic',
  social: { github: '...', email: '...' },
};
```

> **주의** `<username>.github.io` 저장소면 `base: '/'`,
> 그 외 저장소(예: `blog`)면 `base: '/blog'` 로 둬야 CSS·이미지 경로가 깨지지 않습니다.

`public/robots.txt` 의 Sitemap 주소도 같이 바꿔주세요.

### 2. GitHub 저장소 만들고 push

```bash
git remote add origin https://github.com/<username>/<repo>.git
git branch -M main
git push -u origin main
```

### 3. Pages 활성화

저장소 **Settings → Pages → Source** 를 `GitHub Actions` 로 변경.
이후 `main` 에 push 할 때마다 `.github/workflows/deploy.yml` 이 자동 배포합니다.

## 글 쓰기

`src/content/posts/` 에 `.md` 또는 `.mdx` 파일을 추가합니다. 파일명이 곧 URL slug 입니다.

```markdown
---
title: "글 제목"
description: "목록과 검색 결과에 노출될 한 줄 요약"
pubDate: 2026-08-22
category: "Java"
tags: ["JVM", "메모리"]
draft: false          # true면 프로덕션 빌드에서 제외
---

본문...
```

| 필드 | 필수 | 설명 |
|---|---|---|
| `title` | O | 글 제목 |
| `pubDate` | O | 발행일 (`YYYY-MM-DD`) |
| `description` | | 요약. 없으면 빈 값 |
| `category` | | 기본값 `etc` |
| `tags` | | 문자열 배열 |
| `updatedDate` | | 수정일 |
| `draft` | | `true`면 비공개 |
| `originalUrl` | | 티스토리 원문 링크(이관 글 출처 표기) |

## 티스토리 글 이관

### 1. 백업 XML 내려받기

티스토리 → **블로그 관리 → 블로그 → 데이터 관리 → 백업** 에서 XML을 내려받습니다.

### 2. 구조 먼저 확인 (권장)

```bash
node scripts/tistory-to-md.mjs ~/Downloads/blog.xml --inspect
```

백업 파일의 필드 구성을 출력만 하고 끝납니다. 예상과 다르면 알려주세요.

### 3. 변환

```bash
# 테스트: 앞 5개만
node scripts/tistory-to-md.mjs ~/Downloads/blog.xml --limit 5

# 전체 + 이미지까지 내려받기
node scripts/tistory-to-md.mjs ~/Downloads/blog.xml --download
```

| 옵션 | 설명 |
|---|---|
| `--out <dir>` | 마크다운 출력 경로 (기본 `src/content/posts`) |
| `--images <dir>` | 이미지 저장 경로 (기본 `public/images`) |
| `--download` | 본문 이미지를 내려받아 로컬 경로로 치환 |
| `--slug id\|title\|hybrid` | URL slug 생성 방식 (기본 `title`) |
| `--include-private` | 비공개 글도 `draft: true` 로 변환 |
| `--limit <n>` | 앞에서 n개만 |
| `--inspect` | 변환 없이 XML 구조만 출력 |

변환이 끝나면 `redirects.json` 이 생깁니다. 기존 티스토리 URL(`/412`) → 새 경로(`/posts/...`) 매핑이라, 나중에 도메인을 옮길 때 리다이렉트 설정에 씁니다.

## 이관 파이프라인 (실제로 쓴 순서)

티스토리 백업 XML 없이, 공개된 블로그를 브라우저로 순회해 수집한 JSON 으로 이관했습니다.

```bash
npm run import:json -- swpro-posts-v2.json --clean   # JSON → 마크다운 72편
npm run infer:lang                                   # 코드블록 언어 자동 추론
npm run polish                                       # 한글 강조 복구 + 흩어진 도식 묶기
npm run build
```

### `import-json.mjs`

| 옵션 | 설명 |
|---|---|
| `--out <dir>` | 출력 경로 (기본 `src/content/posts`) |
| `--slug id\|title\|hybrid` | URL slug 생성 방식 (기본 `title`) |
| `--clean` | 기존 마크다운을 지우고 새로 씀 |

카테고리는 `CATEGORY_MAP` 에서 정규화합니다 (`SPRING FRAMEWORK` → `Spring`, `카테고리 없음` → `기타` 등). 규칙을 바꾸려면 이 상수만 고치면 됩니다.

### `infer-code-lang.mjs`

티스토리 에디터가 `language-*` 클래스를 남기지 않아 하이라이팅이 안 되는 코드블록에 언어를 추론해 붙입니다. 확신이 없으면(점수 3점 미만) 표기하지 않습니다. `--dry` 로 미리 확인.

### `polish-markdown.mjs`

두 가지를 고칩니다.

1. **한글 조사 앞 강조 깨짐** — CommonMark 규칙상 `**볼드**이라고` 는 닫는 `**` 뒤에 한글이 붙어 강조로 인식되지 않습니다. 해당 경우만 `<strong>` 태그로 치환합니다.
2. **흩어진 도식** — 티스토리 에디터의 박스 도식은 `<div>` 여러 개라 문단으로 분해됩니다. 연속된 짧은 줄 뭉치(5줄 이상 + 도식 문자 2개 이상)를 코드 펜스로 묶습니다.

`--dry`, `--no-diagram`, `--no-emphasis` 옵션으로 범위를 조절할 수 있습니다.

### `localize-images.mjs`

본문 이미지는 아직 티스토리 CDN(`blog.kakaocdn.net`)을 가리킵니다. 티스토리를 닫으실 계획이면 반드시 한 번 돌리세요.

```bash
npm run images:localize
```

실패한 이미지는 원본 URL 을 그대로 두므로 여러 번 돌려도 안전합니다.

## 구조

```
src/
├─ consts.mjs            사이트 전역 설정
├─ content.config.ts     글 스키마(frontmatter 검증)
├─ content/posts/        글 원본(.md)
├─ styles/global.css     디자인 시스템 (토큰 → 컴포넌트 순)
├─ components/
├─ layouts/
└─ pages/
   ├─ index.astro        홈 (최근 글)
   ├─ posts/             전체 글 + 글 상세
   ├─ categories/
   ├─ tags/
   ├─ about.astro
   ├─ 404.astro
   └─ rss.xml.js
scripts/tistory-to-md.mjs  티스토리 백업 변환기
```

## 디자인 커스터마이징

색·폰트·간격은 전부 `src/styles/global.css` 상단의 CSS 변수에 모여 있습니다.

```css
:root {
  --accent: #0f6b5c;   /* 강조색 */
  --measure: 44rem;    /* 본문 폭 */
  --text-base: 1.0625rem;
}
```

다크 모드는 `:root[data-theme='dark']` 블록과 `prefers-color-scheme` 미디어 쿼리 두 곳에 동일하게 정의되어 있습니다. 색을 바꿀 땐 두 곳 모두 수정하세요.
