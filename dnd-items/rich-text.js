/* Only content markup is retained; scripts, handlers and source styles never run. */
(function (root) {
  'use strict';
  const allowed = new Set('P DIV SPAN BR HR STRONG B EM I U S DEL SUB SUP MARK SMALL H2 H3 H4 H5 H6 UL OL LI DL DT DD BLOCKQUOTE TABLE CAPTION THEAD TBODY TFOOT TR TH TD A'.split(' '));
  const blocked = new Set('SCRIPT STYLE IFRAME OBJECT EMBED SVG MATH FORM INPUT BUTTON SELECT TEXTAREA NOSCRIPT TEMPLATE'.split(' '));
  function sanitize(html, baseUrl, makeDocument) {
    const doc = makeDocument ? makeDocument('<html><body>' + html + '</body></html>') : new DOMParser().parseFromString(html, 'text/html');
    const result = doc.createElement('div');
    function copy(source, parent) {
      if (source.nodeType === 3) { parent.append(doc.createTextNode(source.textContent)); return; }
      if (source.nodeType !== 1 || blocked.has(source.tagName)) return;
      if (source.classList.contains('description-table')) { for (const child of source.childNodes) copy(child, parent); return; }
      if (source.tagName === 'IMG') { if (source.getAttribute('alt')) parent.append(doc.createTextNode(source.getAttribute('alt'))); return; }
      if (!allowed.has(source.tagName)) { for (const child of source.childNodes) copy(child, parent); return; }
      const node = doc.createElement(source.tagName.toLowerCase());
      if (source.tagName === 'A' && source.hasAttribute('href')) {
        try { const url = new URL(source.getAttribute('href'), baseUrl); if (/^https?:$/.test(url.protocol)) { node.setAttribute('href', url.href); node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener noreferrer'); } } catch {}
      }
      if (/^(TH|TD)$/.test(source.tagName)) {
        for (const attr of ['colspan', 'rowspan']) { const value = source.getAttribute(attr); if (/^[1-9]\d?$/.test(value || '')) node.setAttribute(attr, value); }
        const align = source.getAttribute('align') || source.style?.textAlign;
        if (/^(left|center|right)$/.test(align || '')) node.setAttribute('align', align);
        if (source.tagName === 'TH' && /^(row|col|rowgroup|colgroup)$/.test(source.getAttribute('scope') || '')) node.setAttribute('scope', source.getAttribute('scope'));
      }
      if (source.tagName === 'OL' && /^-?\d{1,4}$/.test(source.getAttribute('start') || '')) node.setAttribute('start', source.getAttribute('start'));
      let content = node;
      for (const [property, pattern, tag] of [['fontWeight', /^(bold|[7-9]00)$/, 'strong'], ['fontStyle', /^(italic|oblique)$/, 'em'], ['textDecoration', /underline/, 'u']]) {
        if (pattern.test(source.style?.[property] || '')) { const wrapper = doc.createElement(tag); content.append(wrapper); content = wrapper; }
      }
      for (const child of source.childNodes) copy(child, content);
      if (source.tagName === 'TABLE') { const scroll = doc.createElement('div'); scroll.className = 'description-table'; scroll.setAttribute('tabindex', '0'); scroll.setAttribute('role', 'region'); scroll.setAttribute('aria-label', 'Таблица'); scroll.append(node); parent.append(scroll); }
      else parent.append(node);
    }
    for (const child of doc.body.childNodes) copy(child, result);
    return result.innerHTML;
  }
  root.CatalogRichText = { sanitize };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.CatalogRichText;
})(typeof globalThis !== 'undefined' ? globalThis : window);
