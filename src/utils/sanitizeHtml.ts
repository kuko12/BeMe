const ALLOWED_TAGS = new Set([
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'S',
  'STRIKE',
  'UL',
  'OL',
  'LI',
  'P',
  'DIV',
  'BR',
  'H1',
  'H2',
  'H3',
  'BLOCKQUOTE',
  'SPAN',
  'FONT',
]);

const ALLOWED_TEXT_ALIGN = new Set(['left', 'center', 'right', 'justify']);

export function sanitizeNoteHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  if (typeof DOMParser === 'undefined') return rawHtml;

  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');

  const sanitizeNode = (node: Node): void => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        if (!ALLOWED_TAGS.has(el.tagName)) {
          const textFallback = doc.createTextNode(el.textContent ?? '');
          node.replaceChild(textFallback, el);
          continue;
        }

        // Preserve only safe alignment or font-size styling
        const align = el.style?.textAlign;
        const fontSize = el.style?.fontSize;
        const sizeAttr = el.tagName === 'FONT' ? el.getAttribute('size') : null;

        for (const attr of Array.from(el.attributes)) {
          el.removeAttribute(attr.name);
        }

        if (sizeAttr && /^[1-7]$/.test(sizeAttr)) {
          el.setAttribute('size', sizeAttr);
        }
        if (align && ALLOWED_TEXT_ALIGN.has(align)) {
          el.style.textAlign = align;
        }
        if (fontSize && /^\d{1,2}px$/.test(fontSize)) {
          el.style.fontSize = fontSize;
        }

        sanitizeNode(el);
      } else if (child.nodeType === Node.COMMENT_NODE) {
        node.removeChild(child);
      }
    }
  };

  sanitizeNode(doc.body);
  return doc.body.innerHTML;
}

export function stripHtmlToText(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') return html.replace(/<[^>]+>/g, '');
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  return (doc.body.textContent ?? '').trim();
}
