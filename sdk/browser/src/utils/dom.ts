// Escape special characters in CSS selector identifiers
export function escapeCSS(str: string): string {
  return str.replace(/[!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~]/g, '\\$&');
}

export function getSelector(el: HTMLElement): string {
  if (el.id) return `#${escapeCSS(el.id)}`;
  let selector = el.tagName.toLowerCase();
  if (el.className && typeof el.className === 'string') {
    const classes = el.className.split(' ').filter(c => c.trim()).map(c => escapeCSS(c));
    if (classes.length > 0) {
      selector += '.' + classes.join('.');
    }
  }
  return selector;
}
