import { ui, defaultLang, type Lang } from './ui';

export function galleryPath(lang: Lang) {
  return `/sprites-gallery/${lang}/`;
}

export function getLangFromUrl(url: URL): Lang {
  const pathname = url.pathname.replace('/sprites-gallery', '');
  const firstSegment = pathname.split('/').filter(Boolean)[0];
  if (firstSegment && firstSegment in ui) {
    return firstSegment as Lang;
  }
  return defaultLang;
}
