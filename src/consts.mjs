/**
 * 사이트 전역 설정.
 * GitHub Pages 배포 시:
 *  - user/organization 사이트(<username>.github.io) → base: '/'
 *  - project 사이트(<username>.github.io/<repo>)   → base: '/<repo>'
 */
export const SITE = {
  title: 'Share the knowledge',
  description: '백엔드 개발자의 기록. 서버, 데이터베이스, 그리고 매일의 삽질.',
  author: 'winy.vic',
  // TODO: 본인 GitHub Pages 주소로 변경
  url: 'https://username.github.io',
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
    github: 'https://github.com/username',
    email: 'you@example.com',
  },
};
