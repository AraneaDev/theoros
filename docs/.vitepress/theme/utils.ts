/**
 * Convert a full-size screenshot path to its thumbnail path.
 * e.g. /screenshots/dashboard-dark.png → /screenshots/thumbs/dashboard-dark.webp
 */
export function toThumb(src: string): string {
  return src.replace(/\/screenshots\/(.+)\.png$/, '/screenshots/thumbs/$1.webp')
}
