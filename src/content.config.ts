import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const notes = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/engineering-notes' }),
  schema: z.object({
    title: z.string().trim().min(1), subtitle: z.string(), description: z.string().trim().min(1),
    seoTitle: z.string().trim().min(1).optional(),
    seoDescription: z.string().trim().min(1).optional(),
    noteNumber: z.number().int().positive().optional(),
    publicationDate: z.coerce.date(), updatedDate: z.coerce.date().optional(),
    category: z.string(), tags: z.array(z.string()), readingTime: z.string(), draft: z.boolean().default(false),
    coverImage: z.string().optional(), coverAlt: z.string().optional(), coverCaption: z.string().optional(),
    coverAnimation: z.object({
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      playbackSrc: z.string().optional(),
    }).optional(),
    socialImage: z.string().optional(),
    socialImageDimensions: z.object({
      width: z.number().int().positive(),
      height: z.number().int().positive(),
    }).optional(),
    listingImage: z.string().optional(), listingDescription: z.string().optional(),
    coverDisplay: z.boolean().default(true),
    socialTitle: z.string().optional(), socialDescription: z.string().optional(),
    video: z.object({
      name: z.string(),
      description: z.string(),
      contentUrl: z.string(),
      thumbnailUrl: z.string(),
      duration: z.string(),
      uploadDate: z.string().date(),
    }).optional(),
  }),
});
export const collections = { notes };
