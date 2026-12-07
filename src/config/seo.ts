import { siteConfig } from './site';

export const siteUrl = (path: string) => new URL(path, siteConfig.domain).href;

export const publisher = {
  '@type': 'Organization',
  '@id': siteUrl('/#organization'),
  name: siteConfig.title,
  url: siteUrl('/'),
};

export const noteAuthor = {
  '@type': 'Person',
  '@id': siteUrl('/about/#ramin-tavakoli'),
  name: 'Ramin Tavakoli',
  url: siteUrl('/about/#ramin-tavakoli'),
};

export const website = {
  '@type': 'WebSite',
  '@id': siteUrl('/#website'),
  name: siteConfig.title,
  url: siteUrl('/'),
  publisher: { '@id': publisher['@id'] },
};

export function breadcrumbs(items: { name: string; url: string }[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map(({ name, url }, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name,
      item: siteUrl(url),
    })),
  };
}
