import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const posts = defineCollection({
  loader: glob({ base: './src/content/posts', pattern: '**/*.{md,mdx}' }),
  schema: z.object({
    title: z.string(),
    description: z.string().default(''),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    category: z.string().default('etc'),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
    heroImage: z.string().optional(),
    /** Tistory에서 이관된 글의 원본 정보 (리다이렉트/출처 표기용) */
    tistoryId: z.union([z.string(), z.number()]).optional(),
    originalUrl: z.string().optional(),
  }),
});

export const collections = { posts };
