/**
 * Reverse / forward geocoding via OpenStreetMap Nominatim.
 * Calls are made server-side so we can send a proper User-Agent (required by
 * the Nominatim usage policy), cache results and keep the browser CSP tight.
 */
import { env } from '../config/env';
import { logger } from './logger';

interface NominatimReverse {
  display_name?: string;
  error?: string;
}

interface NominatimSearchItem {
  display_name: string;
  lat: string;
  lon: string;
}

export interface GeoSearchResult {
  label: string;
  lat: number;
  lng: number;
}

const CACHE_LIMIT = 500;
const cache = new Map<string, string | null>();

function remember(key: string, value: string | null) {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

async function nominatim<T>(path: string, params: Record<string, string>, lang: string): Promise<T | null> {
  const url = new URL(path, env.NOMINATIM_URL);
  Object.entries({ format: 'jsonv2', ...params }).forEach(([k, v]) => url.searchParams.set(k, v));
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': env.NOMINATIM_USER_AGENT,
        'Accept-Language': lang === 'en' ? 'en,bn' : 'bn,en',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      logger.warn(`Nominatim responded ${res.status}`, { path });
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    logger.warn('Nominatim request failed', { message: (err as Error).message });
    return null;
  }
}

/** Convert coordinates into a human readable address (or null when unavailable). */
export async function reverseGeocode(lat: number, lng: number, lang = 'bn'): Promise<string | null> {
  const key = `${lang}:${lat.toFixed(5)},${lng.toFixed(5)}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  const data = await nominatim<NominatimReverse>(
    '/reverse',
    { lat: String(lat), lon: String(lng), zoom: '18', addressdetails: '0' },
    lang,
  );
  const address = data && !data.error && data.display_name ? data.display_name.slice(0, 500) : null;
  if (data) remember(key, address); // don't cache network failures
  return address;
}

/** Search places by free text (used by the "search location" box on the report form). */
export async function searchPlaces(query: string, lang = 'bn'): Promise<GeoSearchResult[]> {
  const data = await nominatim<NominatimSearchItem[]>(
    '/search',
    { q: query, limit: '5', countrycodes: 'bd', addressdetails: '0' },
    lang,
  );
  if (!Array.isArray(data)) return [];
  return data.map((item) => ({ label: item.display_name, lat: Number(item.lat), lng: Number(item.lon) }));
}
