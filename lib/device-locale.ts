/**
 * Start-up language choice, kept free of native imports (`expo-localization`,
 * AsyncStorage) so it runs under the plain node test runner.
 *
 * This only decides the language the app BOOTS in. A language the rider saved
 * in Settings is applied afterwards (`app/_layout.tsx` → `loadSavedLocale`) and
 * always wins over whatever this returns.
 */

/**
 * The language for a device that prefers nothing the app ships. English, not
 * the island default: a Dutch or Polish phone is far more likely to belong to
 * someone who reads English than Portuguese.
 */
export const LAST_RESORT_LOCALE = 'en';

/** BCP-47 tag → base language code (`pt-PT` → `pt`). */
export function normalizeLocaleCode(code: string): string {
  return code.split(/[-_]/)[0]?.toLowerCase() ?? code;
}

/**
 * Picks the start-up language from the device's ORDERED preferred-language
 * list: the first entry the app ships wins, so an unsupported first language
 * falls through to the next one the rider listed rather than straight to the
 * last resort. Region variants count as their base language (`pt-BR` → `pt`).
 *
 * @param deviceLocales language codes or BCP-47 tags, most preferred first
 * @param supportedLocales languages the app can start in
 */
export function pickInitialLocale(
  deviceLocales: ReadonlyArray<string | null | undefined>,
  supportedLocales: ReadonlyArray<string>,
): string {
  const supported = new Set(supportedLocales.map(normalizeLocaleCode));
  for (const raw of deviceLocales) {
    if (!raw) {
      continue;
    }
    const base = normalizeLocaleCode(raw);
    if (supported.has(base)) {
      return base;
    }
  }
  return LAST_RESORT_LOCALE;
}
