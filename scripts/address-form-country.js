/**
 * Keep the country when an account address form is saved in a single-country store.
 *
 * Gap (storefront-account AddressForm): with one allowed country (MPD allows United Kingdom
 * only), the drop-in renders the Country picker `disabled`. On save it reads the form with
 * `new FormData(form)`, which skips disabled controls, so `countryCode` is missing and the
 * address is sent with `country_code: ""`. Commerce rejects that with
 * "invalid input value at `$input.country_code`: found JSON string for GraphQL type
 * `CountryCodeEnum`" (e.g. adding a company or customer address on /customer/address).
 *
 * Just before the drop-in reads the form (capture-phase submit/click, which runs before the
 * form's own handlers), this adds a hidden `countryCode` input carrying the locked picker's
 * value. It does nothing when the picker is enabled, and removes the hidden copy then.
 * Checkout is not affected (it takes the country from the drop-in's state), but its address
 * forms are handled the same way for safety.
 */
const FORM_SELECTOR = 'form.account-address-form, .account-address-form form';
const COUNTRY_NAME = 'countryCode';
const HIDDEN_CLASS = 'address-form-country-copy';

function syncCountry(form) {
  const picker = form.querySelector(`select[name="${COUNTRY_NAME}"]`);
  let copy = form.querySelector(`input.${HIDDEN_CLASS}`);
  if (!picker || !picker.disabled || !picker.value) {
    copy?.remove();
    return;
  }
  if (!copy) {
    copy = document.createElement('input');
    copy.type = 'hidden';
    copy.name = COUNTRY_NAME;
    copy.className = HIDDEN_CLASS;
    form.append(copy);
  }
  copy.value = picker.value;
}

function formFor(target) {
  const el = target instanceof Element ? target : null;
  if (!el) return null;
  return el.closest('form')?.matches(FORM_SELECTOR) ? el.closest('form') : null;
}

let installed = false;

export default function keepLockedCountryOnSave() {
  if (installed) return;
  installed = true;
  document.addEventListener('submit', (e) => {
    const form = formFor(e.target);
    if (form) syncCountry(form);
  }, true);
  // Some forms save from a button's click handler rather than a submit event.
  document.addEventListener('click', (e) => {
    const button = e.target instanceof Element ? e.target.closest('button') : null;
    const form = button ? formFor(button) : null;
    if (form) syncCountry(form);
  }, true);
}
