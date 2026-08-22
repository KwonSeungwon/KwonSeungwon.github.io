import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import { SITE } from '../consts.mjs';
import { publishedSorted } from '../utils.mjs';

export async function GET(context) {
  const posts = publishedSorted(await getCollection('posts'));
  return rss({
    title: SITE.title,
    description: SITE.description,
    site: context.site ?? SITE.url,
    trailingSlash: false,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.pubDate,
      categories: [post.data.category, ...post.data.tags],
      link: `/posts/${post.id}`,
    })),
    customData: `<language>ko-kr</language>`,
  });
}
