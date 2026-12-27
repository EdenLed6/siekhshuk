import {visualKind} from '../dist/visual-library.mjs';
export function isPhotoArchive(path) {
  return /^\/(?:assets\/(?:products|produce)\/|data\/[\w.-]*photo[\w.-]*\.json$)/i.test(path);
}

// Dist also contains internal project notes and the generated Worker bundle.
// Only files used by customers belong in either public static file server.
export function isPublicAsset(path) {
  if (isPhotoArchive(path) || /^\/(?:assets|data)(?:\/places)?\/off(?:[./_-]|$)/i.test(path)) return false;
  if (path.includes('\\') || path.split('/').some(part=>part.startsWith('.'))) return false;
  if(/^\/assets\/visuals\//i.test(path)){
    const match=/^\/assets\/visuals\/([a-z0-9-]+)\.webp$/.exec(path);
    return path==='/assets/visuals/credits.txt'||!!(match&&visualKind(match[1]));
  }
  return /^\/(?:en\/)?(?:(?:privacy|terms|accessibility|photo-credits)\/)?index\.html$/.test(path)
    || /^\/(?:en\/)?(?:privacy|terms|accessibility|photo-credits)\/[\w.-]+\.css$/.test(path)
    || /^\/[\w.-]+\.(?:m?js|css|webmanifest)$/.test(path)
    || /^\/data\/(?:places\/)?[\w.-]+\.json$/.test(path)
    || path==='/data/places/NOTICE.txt'
    || /^\/assets\/.+\.(?:jpg|png|webp|woff2|svg|css|m?js|json|txt)$/.test(path);
}
