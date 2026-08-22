---
title: "Astro 블로그를 GitHub Pages에 배포하기"
description: "Actions 워크플로 한 개로 push 할 때마다 자동 배포되게 만드는 최소 설정."
pubDate: 2026-08-20
category: "인프라"
tags: ["github-actions", "astro", "배포"]
---

정적 사이트는 빌드 결과물만 어딘가에 올려두면 끝이다. GitHub Pages + Actions 조합이면 저장소에 push 하는 것만으로 배포가 된다.

## 저장소 종류에 따라 base 가 달라진다

이게 가장 많이 걸리는 부분이다.

- `<username>.github.io` 저장소 → 사이트 주소는 `https://<username>.github.io`, `base`는 `'/'`
- 그 외 저장소(예: `blog`) → 사이트 주소는 `https://<username>.github.io/blog`, `base`는 `'/blog'`

`base`가 틀리면 CSS와 이미지가 전부 404가 난다. `src/consts.mjs` 에서 한 번만 맞춰두면 된다.

```js
export const SITE = {
  url: 'https://username.github.io',
  base: '/',   // 프로젝트 저장소라면 '/저장소이름'
};
```

## 저장소 설정

Settings → Pages → **Source** 를 `GitHub Actions` 로 바꾼다. `Deploy from a branch` 가 아니다.

## 배포 확인

push 후 Actions 탭에서 워크플로가 초록불이 되면 1~2분 안에 반영된다. 캐시 때문에 안 바뀐 것처럼 보일 때가 있으니 강력 새로고침으로 확인하자.
