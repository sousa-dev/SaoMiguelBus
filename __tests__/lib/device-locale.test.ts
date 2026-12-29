import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import {
  LAST_RESORT_LOCALE,
  normalizeLocaleCode,
  pickInitialLocale,
} from '@/lib/device-locale';

// The catalogs the app ships (config/island.ts → staticIslandConfig.locales).
const SUPPORTED = ['pt', 'en', 'de', 'es', 'fr', 'it', 'uk', 'zh'];

describe('pickInitialLocale', () => {
  it("uses the device's first language when the app ships it", () => {
    assert.equal(pickInitialLocale(['de', 'en', 'pt'], SUPPORTED), 'de');
    assert.equal(pickInitialLocale(['fr'], SUPPORTED), 'fr');
  });

  it('keeps a Portuguese phone in Portuguese', () => {
    assert.equal(pickInitialLocale(['pt'], SUPPORTED), 'pt');
    assert.equal(pickInitialLocale(['pt', 'en'], SUPPORTED), 'pt');
  });

  it('falls through to the next supported language on the device list', () => {
    // Dutch phone whose second language is German: German, not English.
    assert.equal(pickInitialLocale(['nl', 'de', 'en'], SUPPORTED), 'de');
    // Polish phone whose second language is Portuguese keeps Portuguese.
    assert.equal(pickInitialLocale(['pl', 'pt'], SUPPORTED), 'pt');
    // Several unsupported entries before the first supported one.
    assert.equal(pickInitialLocale(['nl', 'pl', 'sv', 'it'], SUPPORTED), 'it');
  });

  it('falls back to English, not Portuguese, when nothing is supported', () => {
    assert.equal(LAST_RESORT_LOCALE, 'en');
    assert.equal(pickInitialLocale(['nl'], SUPPORTED), 'en');
    assert.equal(pickInitialLocale(['nl', 'pl', 'sv'], SUPPORTED), 'en');
    assert.equal(pickInitialLocale([], SUPPORTED), 'en');
  });

  it('treats region variants as their base language', () => {
    assert.equal(pickInitialLocale(['pt-BR'], SUPPORTED), 'pt');
    assert.equal(pickInitialLocale(['en-GB'], SUPPORTED), 'en');
    assert.equal(pickInitialLocale(['zh-Hans-CN'], SUPPORTED), 'zh');
    assert.equal(pickInitialLocale(['de_AT'], SUPPORTED), 'de');
    assert.equal(pickInitialLocale(['nl-NL', 'es-419'], SUPPORTED), 'es');
    // The same normaliser the rest of the app uses.
    assert.equal(normalizeLocaleCode('pt-BR'), 'pt');
    assert.equal(normalizeLocaleCode('en-GB'), 'en');
    assert.equal(normalizeLocaleCode('EN'), 'en');
  });

  it('skips missing entries instead of treating them as a language', () => {
    // expo-localization types `languageCode` as `string | null`.
    assert.equal(pickInitialLocale([null, undefined, '', 'fr'], SUPPORTED), 'fr');
    assert.equal(pickInitialLocale([null], SUPPORTED), 'en');
  });

  it('normalises the supported list too', () => {
    assert.equal(pickInitialLocale(['pt'], ['pt-PT', 'en-GB']), 'pt');
  });
});

/**
 * Source-text checks, like the ad guards: `lib/i18n.ts` imports the native
 * localization module at load, so it cannot be imported here.
 */
describe('i18n start-up wiring', () => {
  const i18nSource = readFileSync(join(process.cwd(), 'lib/i18n.ts'), 'utf8');
  const layoutSource = readFileSync(join(process.cwd(), 'app/_layout.tsx'), 'utf8');

  it('boots from the whole device language list through pickInitialLocale', () => {
    assert.match(i18nSource, /Localization\.getLocales\(\)\.map\(/);
    assert.match(i18nSource, /lng: initialLng/);
    assert.match(i18nSource, /const initialLng = pickInitialLocale\(/);
    assert.ok(
      !i18nSource.includes('staticIslandConfig.defaultLocale'),
      'an unsupported device language must not fall back to the island default (pt)',
    );
  });

  it('resolves missing keys in English first, then Portuguese', () => {
    assert.match(i18nSource, /FALLBACK_LOCALES = \['en', 'pt'\]/);
    assert.match(i18nSource, /fallbackLng: FALLBACK_LOCALES/);
  });

  it('still lets a language saved in Settings override the device choice', () => {
    // The saved locale is applied after i18n has booted, so it wins.
    assert.match(
      layoutSource,
      /loadSavedLocale\(\)\.then\(\(saved\) => \{[\s\S]*?i18n\.changeLanguage\(code\)/,
    );
  });
});
