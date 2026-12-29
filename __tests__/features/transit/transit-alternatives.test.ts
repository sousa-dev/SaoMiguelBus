import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import {
  alternativesPersona,
  isVisitor,
  resolveTransitAlternatives,
  type TransitAlternativesInput,
} from '@/features/transit/lib/transit-alternatives';

/** A visitor, online, tours on, on an empty state that offers no directions itself. */
const BASE: TransitAlternativesInput = {
  userType: 'tourist',
  language: 'en',
  isOnline: true,
  toursEnabled: true,
  directionsAlreadyOffered: false,
};

describe('isVisitor', () => {
  it('is true for the tourist persona, whatever the language', () => {
    assert.equal(isVisitor('tourist', 'pt'), true);
    assert.equal(isVisitor('tourist', 'en'), true);
  });

  it('is true for any non-Portuguese app language, whatever the persona', () => {
    assert.equal(isVisitor(null, 'en'), true);
    assert.equal(isVisitor('resident', 'de'), true);
    assert.equal(isVisitor('newcomer', 'zh'), true);
    assert.equal(isVisitor(null, 'en-GB'), true);
  });

  it('is false for a Portuguese-language rider who is not a tourist', () => {
    assert.equal(isVisitor('resident', 'pt'), false);
    assert.equal(isVisitor('newcomer', 'pt'), false);
    assert.equal(isVisitor(null, 'pt'), false);
    // Region variants are still Portuguese.
    assert.equal(isVisitor('resident', 'pt-PT'), false);
    assert.equal(isVisitor(null, 'pt-BR'), false);
  });

  it('does not guess from a missing language', () => {
    assert.equal(isVisitor(null, undefined), false);
    assert.equal(isVisitor('resident', ''), false);
    assert.equal(isVisitor('tourist', undefined), true);
  });
});

describe('resolveTransitAlternatives', () => {
  it('returns nothing for a Portuguese-language local user', () => {
    for (const userType of ['resident', 'newcomer', null] as const) {
      assert.deepEqual(resolveTransitAlternatives({ ...BASE, userType, language: 'pt' }), []);
    }
  });

  it('offers directions then tours to a visitor', () => {
    assert.deepEqual(resolveTransitAlternatives(BASE), ['directions', 'tours']);
    assert.deepEqual(resolveTransitAlternatives({ ...BASE, userType: 'tourist', language: 'pt' }), [
      'directions',
      'tours',
    ]);
    assert.deepEqual(resolveTransitAlternatives({ ...BASE, userType: 'resident', language: 'fr' }), [
      'directions',
      'tours',
    ]);
  });

  it('does not repeat directions when the empty state already offers them', () => {
    assert.deepEqual(resolveTransitAlternatives({ ...BASE, directionsAlreadyOffered: true }), [
      'tours',
    ]);
  });

  it('drops tours when the module is off for the island', () => {
    assert.deepEqual(resolveTransitAlternatives({ ...BASE, toursEnabled: false }), ['directions']);
  });

  it('returns nothing when there is nothing left to offer', () => {
    assert.deepEqual(
      resolveTransitAlternatives({ ...BASE, toursEnabled: false, directionsAlreadyOffered: true }),
      [],
    );
  });

  it('offers nothing offline — both screens need the network', () => {
    assert.deepEqual(resolveTransitAlternatives({ ...BASE, isOnline: false }), []);
  });
});

describe('alternativesPersona', () => {
  it('reports the stored persona, or unknown when none was chosen', () => {
    assert.equal(alternativesPersona('tourist'), 'tourist');
    assert.equal(alternativesPersona('resident'), 'resident');
    assert.equal(alternativesPersona('newcomer'), 'newcomer');
    assert.equal(alternativesPersona(null), 'unknown');
  });
});

/** Source-text checks, like the ad guards: there is no renderer in this setup. */
function read(relPath: string): string {
  return readFileSync(join(process.cwd(), relPath), 'utf8');
}

describe('TransitAlternativesCard', () => {
  const card = read('features/transit/components/TransitAlternativesCard.tsx');
  const screen = read('app/(tabs)/transit/index.tsx');

  it('logs one impression per mount, keyed on the search, and a click per row', () => {
    assert.match(
      card,
      /useEffect\(\(\) => \{[\s\S]*?track\('transit', 'alternatives_card_impression', \{ origin, destination, persona \}\);[\s\S]*?\}, \[visible, origin, destination, persona\]\);/,
      'the impression must sit in an effect, never in the render body',
    );
    assert.match(
      card,
      /track\('transit', 'alternatives_card_click', \{ target, origin, destination \}\);/,
    );
  });

  it('adds no outside link, phone number or clipping', () => {
    assert.ok(!/https?:\/\//.test(card), 'the card must only open in-app screens');
    assert.ok(!/Linking|WebBrowser|tel:/.test(card));
    assert.ok(!/overflow:\s*'hidden'/.test(card));
  });

  it('is rendered once, in the empty state, above the native ad that stays put', () => {
    assert.equal(screen.split('<TransitAlternativesCard').length - 1, 1);
    const cardAt = screen.indexOf('<TransitAlternativesCard');
    const adAt = screen.indexOf(
      '{showEmptyResults ? <AdBanner on="home" slot="inline-end" format="native" /> : null}',
    );
    assert.ok(adAt > -1, 'the no-results native ad must be left exactly as it was');
    assert.ok(cardAt > -1 && cardAt < adAt);
    assert.match(screen, /\{showEmptyResults \? \(\s*<TransitAlternativesCard/);
    // The plain "no connection" state has its own directions button; the two
    // offer variants do not.
    assert.match(screen, /directionsAlreadyOffered=\{!suggestions && !canOfferTransfers && !canOfferWholeDay\}/);
    assert.match(screen, /onDirections=\{openDirections\}/);
  });
});

describe('alternatives card copy', () => {
  const KEYS = [
    'transitAlternativesTitle',
    'transitAlternativesBody',
    'transitAlternativesDirections',
    'transitAlternativesTours',
  ];
  const localesDir = join(process.cwd(), 'locales');
  const catalogs = readdirSync(localesDir).filter((file) => file.endsWith('.json'));

  it('is translated in every catalog, with no price, link or phone number', () => {
    assert.equal(catalogs.length, 8);
    const english = JSON.parse(readFileSync(join(localesDir, 'en.json'), 'utf8')) as Record<
      string,
      string
    >;
    for (const file of catalogs) {
      const catalog = JSON.parse(readFileSync(join(localesDir, file), 'utf8')) as Record<
        string,
        string
      >;
      for (const key of KEYS) {
        const value = catalog[key];
        assert.ok(value && value.trim().length > 0, `${file} is missing ${key}`);
        assert.ok(!/[€$£]|\d|https?:|www\./.test(value), `${file} ${key} must stay factual: ${value}`);
        if (file !== 'en.json') {
          assert.notEqual(value, english[key], `${file} ${key} is still the English text`);
        }
      }
    }
  });
});
