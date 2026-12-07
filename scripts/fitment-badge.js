/**
 * Product page fitment badge: "Fits your vehicle" / "Doesn't fit your vehicle", or a reg box
 * when no vehicle has been chosen yet.
 *
 * Loaded from scripts.js on product pages. It listens for the PDP's `pdp/data` event (same
 * source the product-details block uses) so it follows variant changes, and falls back to the
 * SKU in the URL.
 */

import { loadCSS } from './aem.js';
import { events } from '@dropins/tools/event-bus.js';
import {
  VEHICLE_EVENT,
  fitmentStatus,
  formatReg,
  getVehicle,
  loadFitment,
  lookupReg,
  setVehicle,
  skuFromPath,
  vehicleLabel,
} from './vehicle.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function buildRegCheck() {
  const form = el('form', 'fitment-check');
  const label = el('label', 'fitment-check-label', 'Check this part fits your vehicle');
  const input = el('input');
  input.type = 'text';
  input.name = 'reg';
  input.placeholder = 'Your reg';
  input.autocomplete = 'off';
  input.maxLength = 10;
  input.required = true;
  input.id = 'fitment-check-reg';
  label.htmlFor = input.id;
  const button = el('button', 'button secondary', 'Check');
  button.type = 'submit';
  const error = el('p', 'fitment-check-error');
  error.setAttribute('role', 'alert');
  error.hidden = true;
  const row = el('div', 'fitment-check-row');
  row.append(input, button);
  form.append(label, row, error);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.hidden = true;
    button.disabled = true;
    const vehicle = await lookupReg(input.value);
    button.disabled = false;
    if (!vehicle) {
      error.textContent = `We couldn't find "${input.value.trim().toUpperCase()}".`;
      error.hidden = false;
      return;
    }
    setVehicle(vehicle); // the VEHICLE_EVENT listener re-renders the badge
  });
  return form;
}

function buildMessage(status, vehicle) {
  const name = vehicleLabel(vehicle);
  const plate = vehicle.reg ? `${formatReg(vehicle.reg)} · ` : '';
  const box = el('div', `fitment-badge fitment-badge--${status}`);
  const messages = {
    fits: ['✔ Fits your vehicle', `${plate}${name}`],
    'no-fit': ['✖ Doesn\'t fit your vehicle', `${plate}${name}`],
    unknown: ['Fitment not confirmed for your vehicle', `${plate}${name}. Check the compatibility table or ask your local branch.`],
  };
  const [title, detail] = messages[status];
  box.append(el('p', 'fitment-badge-title', title), el('p', 'fitment-badge-detail', detail));
  const change = el('a', 'fitment-badge-change', 'Change vehicle');
  change.href = '/vehicle';
  box.append(change);
  return box;
}

export default function initFitmentBadge() {
  loadCSS(`${window.hlx?.codeBasePath || ''}/styles/fitment.css`);

  const holder = el('div', 'fitment-holder');
  holder.setAttribute('aria-live', 'polite');
  let sku = skuFromPath(window.location.pathname);
  let fitment = null;

  const render = () => {
    const vehicle = getVehicle();
    holder.replaceChildren();
    if (!vehicle) {
      holder.append(buildRegCheck());
      return;
    }
    holder.append(buildMessage(fitmentStatus(sku, vehicle, fitment), vehicle));
  };

  const mount = () => {
    if (holder.isConnected) return true;
    const anchor = document.querySelector('.product-details__header');
    if (!anchor?.parentElement) return false;
    anchor.after(holder);
    return true;
  };

  const onData = (data) => {
    if (data?.sku) sku = data.sku;
    if (mount()) render();
  };

  loadFitment().then((data) => {
    fitment = data;
    onData(events.lastPayload('pdp/data'));
  });
  events.on('pdp/data', onData, { eager: true });
  window.addEventListener(VEHICLE_EVENT, render);

  // the header is rendered by the drop-in, so wait for it if it isn't there yet
  if (!mount()) {
    const observer = new MutationObserver(() => {
      if (mount()) {
        render();
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
}
