/**
 * Vehicle search widget: UK registration lookup plus manual
 * Make / Model / Sub Model / Engine / Year / Fuel cascading selects.
 *
 * Authoring: a single cell holding a link (e.g. /widgets/vehicle-search.html).
 * Query params on the link configure the block:
 *   heading     Panel heading (default "Search By Car")
 *   data        URL of a JSON sheet (EDS spreadsheet) with columns
 *               make, model, submodel, engine, year, fuel
 *   regaction   Page shown after a successful reg lookup (default /vehicle), as ?reg=
 *   findaction  Page shown after a successful manual lookup (default /vehicle)
 *   showsaved   Set to false to always show the forms, even when a vehicle is already saved
 * With no `data` param the demo vehicles in /data/vehicles.json feed the selectors. Use
 * data=none for the plain make list. A successful lookup saves the vehicle (see
 * scripts/vehicle.js), so it is remembered across pages and visits.
 * Any optional extra text cells are ignored. Unknown params are kept as data attributes.
 */

import {
  VEHICLE_EVENT,
  clearVehicle,
  formatReg,
  getVehicle,
  lookupId,
  lookupReg,
  setVehicle,
  vehicleLabel,
} from '../../scripts/vehicle.js';

const CAR_ICON = '<svg class="widget-vehicle-search-icon" viewBox="0 0 512 512" aria-hidden="true" focusable="false"><path fill="currentColor" d="M135.2 117.4 109.1 192h293.8l-26.1-74.6C372.3 104.6 360.2 96 346.6 96H165.4c-13.6 0-25.7 8.6-30.2 21.4zM39.6 196.8 74.8 96.3C88.3 57.8 124.6 32 165.4 32h181.2c40.8 0 77.1 25.8 90.6 64.3l35.2 100.5c23.2 9.6 39.6 32.5 39.6 59.2v192c0 17.7-14.3 32-32 32h-32c-17.7 0-32-14.3-32-32v-48H96v48c0 17.7-14.3 32-32 32H32c-17.7 0-32-14.3-32-32V256c0-26.7 16.4-49.6 39.6-59.2zM128 288a32 32 0 1 0-64 0 32 32 0 1 0 64 0zm288 32a32 32 0 1 0 0-64 32 32 0 1 0 0 64z"/></svg>';

const DEFAULT_MAKES = [
  'Abarth', 'Aixam', 'Alfa Romeo', 'Alpine', 'Asia Motors', 'Aston Martin', 'Audi', 'Bentley',
  'BMW', 'Bristol', 'BYD', 'Cadillac', 'Caterham', 'Chery', 'Chevrolet', 'Chrysler', 'Citroen',
  'Cupra', 'Dacia', 'Daewoo', 'Daihatsu', 'DFSK', 'Dodge', 'DS', 'Farizon', 'Ferrari', 'Fiat',
  'Fisker', 'Ford', 'FSO', 'Geely', 'Genesis', 'Great Wall', 'GWM', 'Honda', 'Hummer', 'Hyundai',
  'Ineos', 'Infiniti', 'Isuzu', 'Iveco', 'Jaecoo', 'Jaguar/Daimler', 'Jeep', 'Jensen', 'KGM',
  'Kia', 'Lada', 'Lamborghini', 'Lancia', 'Land Rover', 'LDV', 'Leapmotor', 'LEVC', 'Lexus',
  'Ligier', 'Lotus', 'LTI', 'Mahindra', 'MAN', 'Marcos', 'Maserati', 'Maxus', 'Maybach', 'Mazda',
  'McLaren', 'MCW', 'Mercedes Benz', 'MG', 'Microcar', 'Mini', 'Mitsubishi', 'Morgan', 'Nissan',
  'Noble', 'Omoda', 'Opel', 'Ora', 'Perodua', 'Peugeot', 'Piaggio', 'Polestar', 'Porsche',
  'Proton', 'Reliant', 'Renault', 'Rolls Royce', 'Rover', 'Saab', 'Santana', 'Sao', 'Seat',
  'Skoda', 'Smart', 'Ssangyong', 'Subaru', 'Suzuki', 'Talbot', 'Tata', 'Tesla', 'Think',
  'Toyota', 'Triumph', 'TVR', 'UMM', 'Vauxhall', 'Volkswagen', 'Volvo', 'Westfield', 'Xpeng',
  'Yugo',
];

const FIELDS = [
  { key: 'make', label: 'Select Make' },
  { key: 'model', label: 'Model' },
  { key: 'submodel', label: 'Sub Model' },
  { key: 'engine', label: 'Engine' },
  { key: 'year', label: 'Year' },
  { key: 'fuel', label: 'Fuel' },
];

let instance = 0;

function readConfig(block) {
  const config = {};
  const link = block.querySelector('a[href]');
  if (link) {
    try {
      const url = new URL(link.href, window.location.href);
      url.searchParams.forEach((value, key) => {
        config[key.toLowerCase()] = value;
        block.dataset[key] = value;
      });
    } catch (e) {
      // ignore malformed links
    }
  }
  const heading = block.querySelector('h1, h2, h3, h4, h5, h6');
  if (!config.heading && heading) config.heading = heading.textContent.trim();
  return config;
}

async function loadRows(dataUrl) {
  if (!dataUrl) return null;
  try {
    const resp = await fetch(dataUrl);
    if (!resp.ok) return null;
    const json = await resp.json();
    const rows = Array.isArray(json) ? json : json.data;
    if (!Array.isArray(rows)) return null;
    return rows.map((row) => Object.fromEntries(
      Object.entries(row).map(([k, v]) => [k.toLowerCase().replace(/[\s_-]/g, ''), String(v ?? '').trim()]),
    ));
  } catch (e) {
    return null;
  }
}

function fillSelect(select, label, values) {
  select.replaceChildren(new Option(label, ''));
  [...new Set(values)].filter(Boolean).forEach((value) => select.append(new Option(value, value)));
  select.disabled = select.options.length < 2;
}

function buildRegForm(id, config) {
  const form = document.createElement('form');
  form.className = 'widget-vehicle-search-reg';
  form.innerHTML = `
    <label for="${id}-reg">Please enter your reg below</label>
    <div class="widget-vehicle-search-plate">
      <span class="widget-vehicle-search-flag" aria-hidden="true">UK</span>
      <input id="${id}-reg" name="reg" type="text" autocomplete="off" spellcheck="false"
        maxlength="10" placeholder="Your Reg" required>
      <button type="submit" class="button secondary">Go</button>
    </div>`;
  const regError = document.createElement('p');
  regError.className = 'widget-vehicle-search-error';
  regError.setAttribute('role', 'alert');
  regError.hidden = true;
  form.append(regError);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = form.querySelector('input');
    const button = form.querySelector('button');
    const reg = input.value.replace(/\s+/g, '').toUpperCase();
    if (!reg) return;
    regError.hidden = true;
    button.disabled = true;
    const vehicle = await lookupReg(reg);
    button.disabled = false;
    if (!vehicle) {
      regError.textContent = `We couldn't find "${reg}". Please check it, or enter your vehicle details below.`;
      regError.hidden = false;
      return;
    }
    setVehicle(vehicle);
    const target = new URL(config.regaction || '/vehicle', window.location.href);
    target.searchParams.set('reg', vehicle.reg);
    window.location.href = target.href;
  });
  return form;
}

function buildManualForm(id, config, rows) {
  const form = document.createElement('form');
  form.className = 'widget-vehicle-search-manual';
  form.noValidate = true;

  const legend = document.createElement('p');
  legend.className = 'widget-vehicle-search-label';
  legend.textContent = 'Manually enter your vehicle details';
  form.append(legend);

  const grid = document.createElement('div');
  grid.className = 'widget-vehicle-search-fields';
  const selects = FIELDS.map(({ key, label }) => {
    const select = document.createElement('select');
    select.name = key;
    select.id = `${id}-${key}`;
    select.setAttribute('aria-label', label);
    select.className = `widget-vehicle-search-${key}`;
    fillSelect(select, label, []);
    grid.append(select);
    return select;
  });

  const error = document.createElement('p');
  error.className = 'widget-vehicle-search-error';
  error.setAttribute('role', 'alert');
  error.hidden = true;
  error.textContent = 'Complete form before continuing';

  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'button secondary';
  submit.textContent = 'Find my car';
  const actions = document.createElement('div');
  actions.className = 'widget-vehicle-search-actions';
  actions.append(submit);
  grid.append(actions);
  form.append(grid, error);

  const matching = (depth) => (rows || []).filter((row) => selects
    .slice(0, depth)
    .every((s, i) => row[FIELDS[i].key] === s.value));

  const populateFrom = (index) => {
    // Fill the next select; if the data has no values for it (column unused), it stays
    // disabled and the one after it is filled instead.
    let fillNext = Boolean(rows);
    for (let i = index; i < selects.length; i += 1) {
      const values = fillNext ? matching(i).map((row) => row[FIELDS[i].key]) : [];
      fillSelect(selects[i], FIELDS[i].label, values);
      fillNext = fillNext && selects[i].disabled;
    }
  };

  if (rows) populateFrom(0);
  else fillSelect(selects[0], FIELDS[0].label, DEFAULT_MAKES);

  selects.forEach((select, i) => {
    select.addEventListener('change', () => {
      error.hidden = true;
      if (i + 1 < selects.length) populateFrom(i + 1);
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const required = selects.filter((s) => !s.disabled);
    if (!required.length || required.some((s) => !s.value)) {
      error.hidden = false;
      return;
    }
    // Saved-vehicle path: match the selection to a row that carries a vehicle id.
    const chosen = Object.fromEntries(selects.map((s) => [s.name, s.value]));
    const row = (rows || []).find((r) => r.id && FIELDS.every(({ key }) => (r[key] || '') === (chosen[key] || '')));
    const vehicle = row ? await lookupId(row.id) : null;
    if (vehicle) {
      setVehicle(vehicle);
      window.location.href = new URL(config.findaction || '/vehicle', window.location.href).href;
      return;
    }
    const target = new URL(config.findaction || '/vehicle', window.location.href);
    selects.forEach((s) => { if (s.value) target.searchParams.set(s.name, s.value); });
    window.location.href = target.href;
  });

  return form;
}

function buildSavedPanel(config) {
  const box = document.createElement('div');
  box.className = 'widget-vehicle-search-saved';
  box.hidden = true;

  const label = document.createElement('p');
  label.className = 'widget-vehicle-search-label';
  label.textContent = 'Your vehicle';

  const plate = document.createElement('span');
  plate.className = 'widget-vehicle-search-saved-reg';
  const name = document.createElement('span');
  name.className = 'widget-vehicle-search-saved-name';
  const identity = document.createElement('p');
  identity.className = 'widget-vehicle-search-saved-id';
  identity.append(plate, name);

  const shop = document.createElement('a');
  shop.className = 'button primary';
  shop.textContent = 'Shop parts for this vehicle';
  shop.href = config.regaction || '/vehicle';

  const change = document.createElement('button');
  change.type = 'button';
  change.className = 'button secondary';
  change.textContent = 'Change vehicle';
  change.addEventListener('click', () => box.onChange?.(true));

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'button secondary';
  remove.textContent = 'Remove';
  remove.addEventListener('click', () => clearVehicle());

  const actions = document.createElement('div');
  actions.className = 'widget-vehicle-search-saved-actions';
  actions.append(shop, change, remove);
  box.append(label, identity, actions);

  box.update = (vehicle) => {
    plate.textContent = formatReg(vehicle?.reg || '');
    plate.hidden = !vehicle?.reg;
    name.textContent = vehicle ? vehicleLabel(vehicle) : '';
  };
  return box;
}

export default async function decorate(block) {
  instance += 1;
  const id = `vehicle-search-${instance}`;
  const config = readConfig(block);
  // demo vehicles feed the selectors unless the author passes data=none (or their own sheet)
  if (!config.data) config.data = '/data/vehicles.json';
  const rows = config.data === 'none' ? null : await loadRows(config.data);

  const panel = document.createElement('div');
  panel.className = 'widget-vehicle-search-card';

  const heading = document.createElement('h2');
  heading.className = 'widget-vehicle-search-heading';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'widget-vehicle-search-toggle';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', `${id}-body`);
  const title = document.createElement('span');
  title.className = 'widget-vehicle-search-title';
  title.textContent = config.heading || 'Search By Car';
  toggle.innerHTML = CAR_ICON;
  toggle.append(title);
  heading.append(toggle);

  const body = document.createElement('div');
  body.className = 'widget-vehicle-search-body';
  body.id = `${id}-body`;
  const forms = document.createElement('div');
  forms.className = 'widget-vehicle-search-forms';
  forms.append(buildRegForm(id, config), buildManualForm(id, config, rows));

  // A saved vehicle replaces the forms until the customer chooses to change it.
  const saved = buildSavedPanel(config);
  const renderState = (editing = false) => {
    const vehicle = config.showsaved === 'false' ? null : getVehicle();
    saved.hidden = !vehicle || editing;
    forms.hidden = Boolean(vehicle) && !editing;
    if (vehicle) saved.update(vehicle);
  };
  saved.onChange = renderState;
  body.append(saved, forms);
  renderState();
  window.addEventListener(VEHICLE_EVENT, () => renderState());

  // Mobile: the panel collapses to its heading bar (as on the source); desktop always shows it.
  toggle.addEventListener('click', () => {
    const expanded = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!expanded));
    panel.classList.toggle('is-open', !expanded);
  });
  const desktop = window.matchMedia('(min-width: 900px)');
  const syncToggle = () => { toggle.disabled = desktop.matches; };
  desktop.addEventListener('change', syncToggle);
  syncToggle();

  panel.append(heading, body);
  block.replaceChildren(panel);
}
