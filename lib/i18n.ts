import * as Localization from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import de from '@/locales/de.json';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import fr from '@/locales/fr.json';
import it from '@/locales/it.json';
import pt from '@/locales/pt.json';
import uk from '@/locales/uk.json';
import zh from '@/locales/zh.json';

import { staticIslandConfig } from '@/config/island';
import { normalizeLocaleCode, pickInitialLocale } from '@/lib/device-locale';
import { saveLocale } from '@/lib/locale-prefs';

// A key missing from the active catalog is looked up in English first, then in
// Portuguese. `pt` stays the source-of-truth catalog (see SDD 02 §7) and
// `__tests__/lib/locale-parity.test.ts` keeps every catalog on its exact key
// set, so neither fallback can end in a raw key on screen.
export const FALLBACK_LOCALES = ['en', 'pt'] as const;

// All shipped translation catalogs (shared across islands).
// Add a language: drop a `locales/<code>.json` keyed identically to `pt.json`,
// register it here + in LANGUAGE_NAMES + LANGUAGE_DEFAULT_REGION in locale-region.ts,
// then add the code to an island's `locales` list in config/island.ts.
export const resources = {
  pt: { translation: pt },
  en: { translation: en },
  de: { translation: de },
  es: { translation: es },
  fr: { translation: fr },
  it: { translation: it },
  uk: { translation: uk },
  zh: { translation: zh },
} as const;

// Native display names for the language picker (Settings → language).
export const LANGUAGE_NAMES: Record<string, string> = {
  pt: 'Português',
  en: 'English',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
  it: 'Italiano',
  uk: 'Українська',
  zh: '中文',
  nl: 'Nederlands',
  pl: 'Polski',
};

export { normalizeLocaleCode };

export function isSupportedLocale(code: string): boolean {
  return normalizeLocaleCode(code) in resources;
}

export function getLanguageDisplayName(code: string): string {
  const base = normalizeLocaleCode(code);
  return LANGUAGE_NAMES[base] ?? LANGUAGE_NAMES[code] ?? code;
}

/** Locales offered in Settings: island list ∩ shipped catalogs, stable order. */
export function resolvePickerLocales(islandLocales: string[] | undefined): string[] {
  const catalog = Object.keys(resources);
  const source = islandLocales?.length ? islandLocales : staticIslandConfig.locales;
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const raw of source) {
    const base = normalizeLocaleCode(raw);
    if (!catalog.includes(base) || seen.has(base)) {
      continue;
    }
    seen.add(base);
    ordered.push(base);
  }
  return ordered.length ? ordered : staticIslandConfig.locales.filter((c) => catalog.includes(c));
}

export function isActiveLocale(active: string, code: string): boolean {
  return normalizeLocaleCode(active) === normalizeLocaleCode(code);
}

// Boot language: the first language on the device's ordered preference list
// that the app ships, else English (see lib/device-locale.ts). A language saved
// in Settings is applied after this, in app/_layout.tsx, and overrides it.
const deviceLocales = Localization.getLocales().map(
  (locale) => locale.languageCode ?? locale.languageTag,
);
const initialLng = pickInitialLocale(
  deviceLocales,
  staticIslandConfig.locales.filter(isSupportedLocale),
);

void i18n.use(initReactI18next).init({
  resources,
  lng: initialLng,
  fallbackLng: FALLBACK_LOCALES,
  interpolation: { escapeValue: false },
});

export { saveLocale };

export default i18n;
