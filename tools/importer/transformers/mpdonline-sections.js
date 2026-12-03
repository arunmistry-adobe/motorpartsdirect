/* eslint-disable */
/* global WebImporter */

/**
 * Section transformer for mpdonline.co.uk.
 * beforeTransform: insert <hr> section breaks (and markers for styled sections)
 * while the original section elements still exist.
 * afterTransform: add Section Metadata blocks for styled sections.
 */
const MARKER = 'data-excat-section-id';

function findSection(root, section) {
  const selectors = Array.isArray(section.selector) ? section.selector : [section.selector];
  for (const sel of selectors) {
    if (!sel) continue;
    try {
      const el = root.querySelector(sel);
      if (el) return el;
    } catch (e) {
      // unsupported selector in this DOM engine; try next
    }
  }
  return null;
}

export default function transform(hookName, element, payload) {
  const sections = payload && payload.template && payload.template.sections;
  if (!sections || sections.length < 2) return;
  const document = element.ownerDocument || payload.document;

  if (hookName === 'beforeTransform') {
    for (let i = sections.length - 1; i >= 0; i -= 1) {
      const section = sections[i];
      const el = findSection(element, section);
      if (!el || !el.parentNode) continue;
      if (i > 0 || section.style) {
        const hr = document.createElement('hr');
        if (section.style) hr.setAttribute(MARKER, section.id);
        if (i === 0) hr.setAttribute('data-excat-first', 'true');
        el.parentNode.insertBefore(hr, el);
      }
    }
  }

  if (hookName === 'afterTransform') {
    for (let i = sections.length - 1; i >= 0; i -= 1) {
      const section = sections[i];
      const marker = element.querySelector(`hr[${MARKER}="${section.id}"]`);
      if (section.style) {
        const meta = WebImporter.Blocks.createBlock(document, {
          name: 'Section Metadata',
          cells: { style: section.style },
        });
        // Section metadata goes at the end of the section: before the next section break.
        let anchor = null;
        if (marker) {
          let next = marker.nextElementSibling;
          while (next && next.tagName !== 'HR') next = next.nextElementSibling;
          anchor = next;
          if (anchor) {
            anchor.parentNode.insertBefore(meta, anchor);
          } else {
            marker.parentNode.appendChild(meta);
          }
        } else {
          const el = findSection(element, section);
          if (el) el.after(meta);
        }
      }
      if (marker) {
        if (marker.hasAttribute('data-excat-first')) {
          marker.remove();
        } else {
          marker.removeAttribute(MARKER);
        }
      }
    }
  }
}
