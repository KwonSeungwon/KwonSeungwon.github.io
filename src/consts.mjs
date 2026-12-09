/**
 * 사이트 전역 설정.
 * GitHub Pages 배포 시:
 *  - user/organization 사이트(<username>.github.io) → base: '/'
 *  - project 사이트(<username>.github.io/<repo>)   → base: '/<repo>'
 */
export const SITE = {
  title: 'Share the knowledge',
  description: '백엔드 개발자의 기록. 서버, 데이터베이스, 그리고 매일의 삽질.',
  author: '권승원',
  copyright: 'Kwonseungwon',
  // TODO: 본인 GitHub Pages 주소로 변경
  url: 'https://kwonseungwon.github.io',
  base: '/',
  locale: 'ko-KR',
  postsPerPage: 12,
  nav: [
    { label: '글', href: '/posts' },
    { label: '카테고리', href: '/categories' },
    { label: '태그', href: '/tags' },
    { label: '소개', href: '/about' },
  ],
  social: {
    github: 'https://github.com/KwonSeungwon',
    email: '',
  },

  /**
   * 댓글 (giscus — GitHub Discussions 기반)
   *
   * 켜는 순서
   *  1. 블로그 저장소를 public 으로 만든다 (private 이면 방문자가 댓글을 못 단다)
   *  2. 저장소 Settings → General → Features → Discussions 체크
   *  3. https://github.com/apps/giscus 설치 (해당 저장소에 권한 부여)
   *  4. https://giscus.app 에서 저장소를 입력하면 repoId / categoryId 를 알려준다
   *  5. 아래 값을 채우고 enabled: true
   *
   * category 는 Discussions 에서 'Announcements' 같은
   * '누구나 새 글을 열 수 없는' 카테고리를 쓰는 걸 권장한다(스팸 방지).
   */
  giscus: {
    enabled: false,
    repo: 'KwonSeungwon/KwonSeungwon.github.io',
    repoId: '',
    category: 'Announcements',
    categoryId: '',
    mapping: 'pathname',   // pathname | url | title | og:title
    reactionsEnabled: true,
    inputPosition: 'top',  // top | bottom
    lang: 'ko',
    // 라이트/다크에 각각 쓸 giscus 테마
    themeLight: 'light',
    themeDark: 'dark_dimmed',
  },
};
