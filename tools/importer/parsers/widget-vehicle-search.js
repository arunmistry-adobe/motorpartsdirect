/* eslint-disable */
/* global WebImporter */

/**
 * Parser for widget-vehicle-search (base: widget).
 * Source: .vrm-inner (Search By Car panel: reg-plate form + cascading make/model selects).
 * Target: one row, one cell holding a link to /widgets/vehicle-search.html whose
 * query params configure the block (heading, data, regaction, findaction).
 */
export default function parse(element, { document }) {
  const headingEl = element.querySelector('.panel-heading .panel-title, h2.panel-title, h2, h3');
  const heading = (headingEl ? headingEl.textContent : '').replace(/\s+/g, ' ').trim() || 'Search By Car';

  const params = new URLSearchParams();
  params.set('heading', heading);

  const href = `/widgets/vehicle-search.html?${params.toString().replace(/\+/g, '%20')}`;
  const link = document.createElement('a');
  link.href = href;
  link.textContent = href;

  const p = document.createElement('p');
  p.append(link);

  const cells = [[p]];
  const block = WebImporter.Blocks.createBlock(document, { name: 'widget-vehicle-search', cells });
  element.replaceWith(block);
}
