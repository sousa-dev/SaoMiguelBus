/**
 * "Other ways to get there": what a visitor is offered when a bus search finds
 * nothing. Pure decisions only — the card that renders them is
 * `features/transit/components/TransitAlternativesCard.tsx`.
 *
 * Every target is a screen that already exists in this app. Nothing here may
 * introduce an outside link, a partner, a phone number or a price.
 */

import { normalizeLocaleCode } from '@/lib/device-locale';
import type { UserType } from '@/lib/types';

/** The language locals use the app in; any other language reads as a visitor. */
const LOCAL_LANGUAGE = 'pt';

export type TransitAlternativeTarget = 'directions' | 'tours';

/**
 * A visitor is someone who said so (persona `tourist`) OR anyone using the app
 * in a language other than Portuguese. The second half catches the many
 * visitors who skipped personalization, at the cost of also counting a
 * resident who prefers English.
 */
export function isVisitor(userType: UserType | null, language: string | null | undefined): boolean {
  if (userType === 'tourist') {
    return true;
  }
  if (!language) {
    return false;
  }
  return normalizeLocaleCode(language) !== LOCAL_LANGUAGE;
}

export type TransitAlternativesInput = {
  userType: UserType | null;
  /** Active app language (`i18n.language`). */
  language: string | null | undefined;
  isOnline: boolean;
  /** The Tours tab is enabled for this island (module key `events`). */
  toursEnabled: boolean;
  /**
   * The empty state above the card already carries its own "get directions"
   * button — true for the plain "no connection" state, false for the
   * "allow transfers" / "search the whole day" variants.
   */
  directionsAlreadyOffered: boolean;
};

/**
 * The rows to show, most direct answer first. Empty means "render no card":
 * for a local rider, and for a visitor with nothing left to offer.
 *
 * Both targets need the network (directions are fetched live, the tours list
 * comes from the API), so an offline rider is offered neither.
 */
export function resolveTransitAlternatives(input: TransitAlternativesInput): TransitAlternativeTarget[] {
  if (!isVisitor(input.userType, input.language) || !input.isOnline) {
    return [];
  }
  const targets: TransitAlternativeTarget[] = [];
  if (!input.directionsAlreadyOffered) {
    targets.push('directions');
  }
  if (input.toursEnabled) {
    targets.push('tours');
  }
  return targets;
}

/** Analytics value for the stored persona; `unknown` when personalization was skipped. */
export function alternativesPersona(userType: UserType | null): UserType | 'unknown' {
  return userType ?? 'unknown';
}
