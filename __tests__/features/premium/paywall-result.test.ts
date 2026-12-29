import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildPaywallResultEvent } from '@/features/premium/lib/paywall-result';

const base = {
  mode: 'explicit' as const,
  source: 'track_start',
  variant: 'default',
  offeringId: 'default',
  openMs: 12_400,
};

const packages = [
  { identifier: '$rc_monthly', product: { identifier: 'premium_monthly', price: 1.99, currencyCode: 'EUR' } },
  { identifier: '$rc_annual', product: { identifier: 'premium_yearly:base', price: 19.99, currencyCode: 'EUR' } },
];

describe('buildPaywallResultEvent', () => {
  it('logs a cancel with its entry point and time on screen', () => {
    assert.deepEqual(buildPaywallResultEvent({ ...base, result: 'CANCELLED' }), {
      result: 'cancelled',
      mode: 'explicit',
      source: 'track_start',
      variant: 'default',
      offering_id: 'default',
      seconds_open: 12,
    });
  });

  it('adds product, package and price to a purchase', () => {
    const event = buildPaywallResultEvent({
      ...base,
      result: 'PURCHASED',
      purchasedProductId: 'premium_monthly',
      packages,
    });
    assert.equal(event?.result, 'purchased');
    assert.equal(event?.product_id, 'premium_monthly');
    assert.equal(event?.package_id, '$rc_monthly');
    assert.equal(event?.price, 1.99);
    assert.equal(event?.currency, 'EUR');
  });

  // Google Play: the package carries `productId:basePlanId`, the entitlement only `productId`.
  it('matches a Google Play base-plan product', () => {
    const event = buildPaywallResultEvent({
      ...base,
      result: 'PURCHASED',
      purchasedProductId: 'premium_yearly',
      packages,
    });
    assert.equal(event?.package_id, '$rc_annual');
    assert.equal(event?.price, 19.99);
  });

  it('still logs a purchase whose product is not in the offering', () => {
    const event = buildPaywallResultEvent({
      ...base,
      result: 'PURCHASED',
      purchasedProductId: 'legacy_product',
      packages,
    });
    assert.equal(event?.product_id, 'legacy_product');
    assert.equal(event?.price, undefined);
  });

  it('keeps price off anything that is not a purchase', () => {
    const event = buildPaywallResultEvent({
      ...base,
      result: 'RESTORED',
      purchasedProductId: 'premium_monthly',
      packages,
    });
    assert.equal(event?.result, 'restored');
    assert.equal(event?.product_id, undefined);
  });

  it('logs nothing when no paywall was on screen', () => {
    assert.equal(buildPaywallResultEvent({ ...base, result: 'NOT_PRESENTED' }), null);
    assert.equal(buildPaywallResultEvent({ ...base, result: null }), null);
  });

  it('omits an unknown source rather than sending an empty one', () => {
    const event = buildPaywallResultEvent({ ...base, source: undefined, result: 'ERROR' });
    assert.equal(event?.result, 'error');
    assert.equal('source' in (event ?? {}), false);
  });
});
