import type { IncomingMessage } from 'node:http';
import { COUNTRIES_BY_CODE, sanitizeCountryCode } from '../shared/game.js';

const TIMEZONE_TO_COUNTRY: Record<string, string> = {
  'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN',
  'Asia/Tokyo': 'JP',
  'Asia/Seoul': 'KR',
  'Asia/Shanghai': 'CN',
  'Asia/Hong_Kong': 'HK',
  'Asia/Taipei': 'TW',
  'Asia/Singapore': 'SG',
  'Asia/Bangkok': 'TH',
  'Asia/Ho_Chi_Minh': 'VN',
  'Asia/Saigon': 'VN',
  'Asia/Manila': 'PH',
  'Asia/Jakarta': 'ID',
  'Asia/Kuala_Lumpur': 'MY',
  'Asia/Dhaka': 'BD',
  'Asia/Karachi': 'PK',
  'Asia/Dubai': 'AE',
  'Asia/Riyadh': 'SA',
  'Asia/Jerusalem': 'IL',
  'Europe/London': 'GB',
  'Europe/Dublin': 'IE',
  'Europe/Paris': 'FR',
  'Europe/Berlin': 'DE',
  'Europe/Madrid': 'ES',
  'Europe/Rome': 'IT',
  'Europe/Amsterdam': 'NL',
  'Europe/Brussels': 'BE',
  'Europe/Zurich': 'CH',
  'Europe/Vienna': 'AT',
  'Europe/Stockholm': 'SE',
  'Europe/Oslo': 'NO',
  'Europe/Copenhagen': 'DK',
  'Europe/Helsinki': 'FI',
  'Europe/Warsaw': 'PL',
  'Europe/Prague': 'CZ',
  'Europe/Budapest': 'HU',
  'Europe/Bucharest': 'RO',
  'Europe/Sofia': 'BG',
  'Europe/Athens': 'GR',
  'Europe/Istanbul': 'TR',
  'Europe/Kyiv': 'UA',
  'Europe/Kiev': 'UA',
  'Europe/Moscow': 'RU',
  'Europe/Lisbon': 'PT',
  'Europe/Zagreb': 'HR',
  'Europe/Belgrade': 'RS',
  'Atlantic/Reykjavik': 'IS',
  'America/New_York': 'US',
  'America/Chicago': 'US',
  'America/Denver': 'US',
  'America/Los_Angeles': 'US',
  'America/Phoenix': 'US',
  'America/Anchorage': 'US',
  'Pacific/Honolulu': 'US',
  'America/Toronto': 'CA',
  'America/Vancouver': 'CA',
  'America/Montreal': 'CA',
  'America/Mexico_City': 'MX',
  'America/Sao_Paulo': 'BR',
  'America/Buenos_Aires': 'AR',
  'America/Argentina/Buenos_Aires': 'AR',
  'America/Santiago': 'CL',
  'America/Bogota': 'CO',
  'America/Lima': 'PE',
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU',
  'Pacific/Auckland': 'NZ',
  'Africa/Cairo': 'EG',
  'Africa/Johannesburg': 'ZA',
  'Africa/Lagos': 'NG',
  'Africa/Nairobi': 'KE',
  'Africa/Casablanca': 'MA',
  'Africa/Accra': 'GH',
};

const LANG_ONLY_FALLBACK: Record<string, string> = {
  ja: 'JP',
  ko: 'KR',
  hi: 'IN',
  bn: 'BD',
  ur: 'PK',
  ta: 'IN',
  te: 'IN',
  fr: 'FR',
  de: 'DE',
  es: 'ES',
  it: 'IT',
  pt: 'BR',
  nl: 'NL',
  pl: 'PL',
  sv: 'SE',
  no: 'NO',
  nb: 'NO',
  da: 'DK',
  fi: 'FI',
  cs: 'CZ',
  hu: 'HU',
  ro: 'RO',
  bg: 'BG',
  el: 'GR',
  tr: 'TR',
  uk: 'UA',
  ru: 'RU',
  vi: 'VN',
  th: 'TH',
  id: 'ID',
  ms: 'MY',
  he: 'IL',
  ar: 'AE',
  zh: 'CN',
};

export interface DetectedCountry {
  code: string;
  source: 'header' | 'language' | 'timezone' | 'default';
}

function getHeaderString(req: IncomingMessage, name: string): string | null {
  const raw = req.headers[name.toLowerCase()];
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'string') return raw[0].trim();
  return null;
}

function detectCountryFromTokens(tokens: string[]): string | null {
  for (const token of tokens) {
    const parts = token.split(/[-_]/);
    if (parts.length >= 2) {
      const region = sanitizeCountryCode(parts[1]);
      if (region) return region;
    }
  }
  for (const token of tokens) {
    const lang = token.split(/[-_]/)[0]?.toLowerCase();
    if (lang && LANG_ONLY_FALLBACK[lang] && COUNTRIES_BY_CODE.has(LANG_ONLY_FALLBACK[lang])) {
      return LANG_ONLY_FALLBACK[lang];
    }
  }
  return null;
}

export function detectCountryFromBrowserLanguages(langs: unknown): string | null {
  if (!Array.isArray(langs)) return null;
  const tokens = langs
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 8);
  if (tokens.length === 0) return null;
  return detectCountryFromTokens(tokens);
}

export function detectCountryFromRequest(req: IncomingMessage): DetectedCountry {
  const geoHeaders = [
    'cf-ipcountry',
    'x-vercel-ip-country',
    'x-country-code',
    'cloudfront-viewer-country',
    'x-appengine-country',
    'x-geo-country',
  ];

  for (const header of geoHeaders) {
    const val = getHeaderString(req, header);
    if (!val || val.toUpperCase() === 'XX' || val.toUpperCase() === 'T1') continue;
    const valid = sanitizeCountryCode(val);
    if (valid) return { code: valid, source: 'header' };
  }

  const acceptLang = getHeaderString(req, 'accept-language');
  if (acceptLang) {
    const tokens = acceptLang.split(',').map((part) => part.split(';')[0]?.trim()).filter(Boolean);
    const detected = detectCountryFromTokens(tokens);
    if (detected) return { code: detected, source: 'language' };
  }

  return { code: 'US', source: 'default' };
}

export function detectCountryFromTimeZone(tz: unknown): string | null {
  if (typeof tz !== 'string') return null;
  const trimmed = tz.trim();
  if (TIMEZONE_TO_COUNTRY[trimmed]) {
    return TIMEZONE_TO_COUNTRY[trimmed];
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('australia/')) return 'AU';
  if (lower.startsWith('america/argentina/')) return 'AR';
  if (lower.startsWith('america/indiana/') || lower.startsWith('america/kentucky/')) return 'US';
  if (lower.startsWith('brazil/')) return 'BR';
  if (lower.startsWith('canada/')) return 'CA';
  return null;
}
