import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  POST_INTERSTITIAL_PAYWALL_PROBABILITY,
  shouldOpenPaywallAfterInterstitial,
} from '@/features/ads/lib/post-interstitial-paywall';

const base = {
  isPremium: false,
  isAdFreeActive: false,
  showedRealAd: true,
  randomValue: 0,
};

describe('shouldOpenPaywallAfterInterstitial', () => {
  // The automatic paywall is switched off: purchases come from riders who tap
  // a premium feature, not from a paywall that opens by itself after an ad.
  it('is switched off', () => {
    assert.equal(POST_INTERSTITIAL_PAYWALL_PROBABILITY, 0);
  });

  it('never opens, whatever the roll', () => {
    const rolls = 1000;
    for (let i = 0; i < rolls; i += 1) {
      assert.equal(
        shouldOpenPaywallAfterInterstitial({ ...base, randomValue: i / rolls }),
        false,
      );
    }
  });

  it('never opens for premium users', () => {
    assert.equal(
      shouldOpenPaywallAfterInterstitial({ ...base, isPremium: true, randomValue: 0 }),
      false,
    );
  });

  it('never opens during a rewarded ad-free window', () => {
    assert.equal(
      shouldOpenPaywallAfterInterstitial({ ...base, isAdFreeActive: true, randomValue: 0 }),
      false,
    );
  });

  // The upsell modal is itself the waterfall's fallback ad. Rolling a paywall on
  // top of it would recreate the two-modals-in-a-row complaint we are fixing.
  it('never opens when the upsell modal was the ad', () => {
    assert.equal(
      shouldOpenPaywallAfterInterstitial({ ...base, showedRealAd: false, randomValue: 0 }),
      false,
    );
  });
});
