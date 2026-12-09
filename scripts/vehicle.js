/**
 * MPD vehicle context: the customer's selected vehicle, remembered across pages and visits
 * (localStorage), plus the demo VRM lookup and fitment checks.
 *
 * DEMO NOTE: data comes from /data/vehicles.json and /data/fitment.json. In production the
 * lookups below are the integration points for a VRM/VIN provider and the fitment service
 * (Autocat / TecDoc), behind the same function signatures.
 */

export const VEHICLE_KEY = 'mpd-vehicle';
export const VEHICLE_EVENT = 'mpd:vehicle-changed';

const cache = {};

async function loadJson(path) {
  if (!cache[path]) {
    const base = window.hlx?.codeBasePath || '';
    // 'no-cache': always check with the server for a newer copy (a quick 304 when unchanged),
    // instead of reusing the browser's copy for up to max-age (2h), so fitment edits show at once
    cache[path] = fetch(`${base}${path}`, { cache: 'no-cache' })
      .then((resp) => {
        if (!resp.ok) throw new Error(`${path} ${resp.status}`);
        return resp.json();
      })
      .catch((e) => {
        // eslint-disable-next-line no-console
        console.warn('MPD vehicle data unavailable:', e.message);
        delete cache[path];
        return null;
      });
  }
  return cache[path];
}

export const loadFitment = () => loadJson('/data/fitment.json');
export const loadCategories = () => loadJson('/data/categories.json');

export async function loadVehicles() {
  const json = await loadJson('/data/vehicles.json');
  return Array.isArray(json?.data) ? json.data : [];
}

/** "hg15 csf" -> "HG15CSF" */
export function normaliseReg(value = '') {
  return String(value).replace(/[^a-z0-9]/gi, '').toUpperCase();
}

/** "HG15CSF" -> "HG15 CSF" (current-style plates); anything else is returned as is. */
export function formatReg(reg = '') {
  const clean = normaliseReg(reg);
  return /^[A-Z]{2}\d{2}[A-Z]{3}$/.test(clean) ? `${clean.slice(0, 4)} ${clean.slice(4)}` : clean;
}

export function vehicleLabel(vehicle) {
  if (!vehicle) return '';
  return [vehicle.make, vehicle.model, vehicle.submodel, vehicle.engine, vehicle.fuel, vehicle.year]
    .filter(Boolean).join(' ');
}

function toVehicle(row, reg) {
  return {
    id: row.id,
    reg: normaliseReg(reg || row.reg || ''),
    make: row.make,
    model: row.model,
    submodel: row.submodel || '',
    engine: row.engine || '',
    year: row.year || '',
    fuel: row.fuel || '',
  };
}

/** Demo VRM lookup. Returns a vehicle, or null if the registration is unknown. */
export async function lookupReg(reg) {
  const wanted = normaliseReg(reg);
  if (!wanted) return null;
  const row = (await loadVehicles()).find((r) => normaliseReg(r.reg) === wanted);
  return row ? toVehicle(row, wanted) : null;
}

/** Look a vehicle up by id (used by the manual make/model/engine selector). */
export async function lookupId(id) {
  const row = (await loadVehicles()).find((r) => r.id === id);
  return row ? toVehicle(row, '') : null;
}

export function getVehicle() {
  try {
    const raw = window.localStorage.getItem(VEHICLE_KEY);
    const vehicle = raw ? JSON.parse(raw) : null;
    return vehicle?.id ? vehicle : null;
  } catch (e) {
    return null;
  }
}

function announce() {
  window.dispatchEvent(new CustomEvent(VEHICLE_EVENT, { detail: getVehicle() }));
}

export function setVehicle(vehicle) {
  try {
    window.localStorage.setItem(VEHICLE_KEY, JSON.stringify(vehicle));
  } catch (e) {
    // storage blocked: the vehicle lasts for this page only
  }
  announce();
}

export function clearVehicle() {
  try {
    window.localStorage.removeItem(VEHICLE_KEY);
  } catch (e) {
    // ignore
  }
  announce();
}

// another tab changed the vehicle
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === VEHICLE_KEY) announce();
  });
}

const upper = (value) => String(value ?? '').trim().toUpperCase();

// Tolerates a nested list (e.g. [["a","b"]] from pasting a JSON array inside the brackets).
const flatSkus = (list) => [list ?? []].flat(Infinity).map(upper).filter(Boolean);

export function vehicleSkus(vehicle, fitment) {
  return flatSkus(fitment?.vehicles?.[vehicle?.id]?.skus);
}

/**
 * Does this part fit the vehicle?
 *   'fits'       the SKU is mapped to this vehicle
 *   'no-fit'     the SKU is mapped to other vehicles, but not this one
 *   'unknown'    no fitment data for the SKU (universal part, or data not loaded yet)
 *   'no-vehicle' no vehicle selected
 */
export function fitmentStatus(sku, vehicle, fitment) {
  if (!vehicle) return 'no-vehicle';
  const wanted = upper(sku);
  if (!wanted || !fitment?.vehicles) return 'unknown';
  if (vehicleSkus(vehicle, fitment).includes(wanted)) return 'fits';
  const mappedElsewhere = Object.values(fitment.vehicles)
    .some((entry) => flatSkus(entry.skus).includes(wanted));
  return mappedElsewhere ? 'no-fit' : 'unknown';
}

/** "/products/some-name/LL22" -> "LL22" */
export function skuFromPath(path = '') {
  const parts = String(path).split(/[?#]/)[0].split('/').filter(Boolean);
  return parts.length ? decodeURIComponent(parts[parts.length - 1]) : '';
}
