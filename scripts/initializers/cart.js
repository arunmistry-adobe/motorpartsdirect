import { initializers } from '@dropins/tools/initializer.js';
import { initialize, setEndpoint } from '@dropins/storefront-cart/api.js';
import { getConfigValue } from '@dropins/tools/lib/aem/configs.js';
import { initializeDropin } from './index.js';
import { CORE_FETCH_GRAPHQL, fetchPlaceholders } from '../commerce.js';

// Instances without the Magento_SalesRuleFreeGiftGraphQl backend module must not
// enable this, so it's opt-in per site via the commerce-free-gifts-enabled config key.
function isFreeGiftsEnabled() {
  const value = getConfigValue('commerce-free-gifts-enabled');
  return value === true || (typeof value === 'string' && value.toLowerCase() === 'true');
}

/**
 * Workaround (storefront-cart 3.4.1): EstimateShipping first asks for the regions of a
 * hard-coded "US" before it switches to the store's default country. When the store does
 * not allow US (MPD allows United Kingdom only), Commerce answers `country` with a
 * graphql-no-such-entity error, and the cart's shared error handler treats any
 * no-such-entity error as a missing cart and clears the shopper's cart (the cart-id
 * cookie), so checkout then finds no cart. Answer that lookup as "no regions" instead.
 * Only responses whose sole errors are no-such-entity on `country` are changed.
 */
const isUnavailableCountryError = (error) => error?.extensions?.category === 'graphql-no-such-entity'
  && error?.path?.length === 1 && error.path[0] === 'country';

CORE_FETCH_GRAPHQL.addAfterHook((request, response) => {
  const { errors, data } = response ?? {};
  if (!errors?.length || data?.country !== null || !errors.every(isUnavailableCountryError)) {
    return response;
  }
  const { errors: _dropped, ...rest } = response;
  return { ...rest, data: { ...data, country: { available_regions: null } } };
});

await initializeDropin(async () => {
  // Set Fetch GraphQL (Core)
  setEndpoint(CORE_FETCH_GRAPHQL);

  // Fetch placeholders
  const labels = await fetchPlaceholders('placeholders/cart.json');

  const langDefinitions = {
    default: {
      ...labels,
    },
  };

  // Initialize cart
  return initializers.mountImmediately(initialize, {
    langDefinitions,
    features: {
      isFreeGiftsCartPriceRulesEnabled: isFreeGiftsEnabled(),
    },
  });
})();
