/**
 * Shapes the `billing` / `paywall_result` analytics event: how a presented
 * paywall ended, from which entry point, and — for a purchase — what was bought.
 *
 * Kept free of the RevenueCat SDK types so it runs under the node test runner;
 * `usePaywall` passes the SDK objects in, which satisfy these structurally.
 */

/** Mirrors the SDK's `PAYWALL_RESULT` string values. */
export type PaywallResultValue =
  | 'NOT_PRESENTED'
  | 'ERROR'
  | 'CANCELLED'
  | 'PURCHASED'
  | 'RESTORED';

export type PaywallResultPackage = {
  identifier: string;
  product: { identifier: string; price: number; currencyCode: string };
};

export type PaywallResultEventInput = {
  result: PaywallResultValue | string | null;
  mode: 'explicit' | 'if_needed';
  source?: string;
  variant: string;
  offeringId: string;
  /** Milliseconds the paywall was on screen. */
  openMs: number;
  /** Product behind the active entitlement, read after a purchase. */
  purchasedProductId?: string | null;
  /** Packages of the offering that was presented, to look the price up. */
  packages?: PaywallResultPackage[];
};

export type PaywallResultEvent = Record<string, string | number>;

/** Google Play reports subscriptions as `productId:basePlanId`; entitlements carry only `productId`. */
function sameProduct(packageProductId: string, purchasedProductId: string): boolean {
  return (
    packageProductId === purchasedProductId ||
    packageProductId.split(':')[0] === purchasedProductId.split(':')[0]
  );
}

/**
 * Returns the event properties, or `null` when no paywall was on screen
 * (`NOT_PRESENTED`, or the SDK call failed before presenting).
 */
export function buildPaywallResultEvent(input: PaywallResultEventInput): PaywallResultEvent | null {
  if (input.result == null || input.result === 'NOT_PRESENTED') {
    return null;
  }

  const event: PaywallResultEvent = {
    result: String(input.result).toLowerCase(),
    mode: input.mode,
    variant: input.variant,
    offering_id: input.offeringId,
    seconds_open: Math.max(0, Math.round(input.openMs / 1000)),
  };
  if (input.source) {
    event.source = input.source;
  }

  if (input.result === 'PURCHASED' && input.purchasedProductId) {
    event.product_id = input.purchasedProductId;
    const bought = input.packages?.find((pkg) =>
      sameProduct(pkg.product.identifier, input.purchasedProductId as string),
    );
    if (bought) {
      event.package_id = bought.identifier;
      event.price = bought.product.price;
      event.currency = bought.product.currencyCode;
    }
  }

  return event;
}
