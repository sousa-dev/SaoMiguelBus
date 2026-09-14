/**
 * Basemap tiles — OpenStreetMap raster, no API key, every platform and theme.
 *
 * Android used to point at CARTO because tile.openstreetmap.org rejected
 * react-native-maps' okhttp User-Agent. Android maps have since moved to a
 * Leaflet WebView, which sends a normal browser UA that OSM accepts — and CARTO
 * now watermarks keyless requests with "API KEY REQUIRED". Dark mode is a CSS
 * filter over the same tiles (see `leaflet-map-html.ts`), since OSM publishes no
 * dark tile set.
 *
 * If OSM ever rate-limits the app, this file and the tile layer in
 * `leaflet-map-html.ts` are the only places to swap in another raster provider.
 */
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

export function mapTileUrl(_isDark: boolean): string {
  return OSM_TILE_URL;
}

export function mapTileAttribution(_isDark: boolean): string {
  return OSM_ATTRIBUTION;
}
