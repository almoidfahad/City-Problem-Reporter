/**
 * Minimal i18n layer. Bengali is the default language; English is shown as a
 * secondary label (or becomes primary when the visitor switches to English).
 * Adding a language = add a dictionary file + register it in `dictionaries`.
 */
import { bn } from './bn';
import { en } from './en';

export const SUPPORTED_LANGS = ['bn', 'en'] as const;
export type Lang = (typeof SUPPORTED_LANGS)[number];
export const DEFAULT_LANG: Lang = 'bn';

const dictionaries: Record<Lang, Record<string, string>> = { bn, en };

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (SUPPORTED_LANGS as readonly string[]).includes(value);
}

/** Translate a key, interpolating {placeholders}. Falls back to English, then the key itself. */
export function translate(lang: Lang, key: string, vars: Record<string, string | number> = {}): string {
  const template = dictionaries[lang][key] ?? dictionaries.en[key] ?? key;
  const numberLocale = lang === 'bn' ? 'bn-BD' : 'en-US';
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = vars[name];
    if (value === undefined) return `{${name}}`;
    return typeof value === 'number' ? value.toLocaleString(numberLocale) : value;
  });
}

/** Subset of the dictionary exposed to browser scripts (toasts, client-rendered lists). */
export function clientDictionary(lang: Lang): Record<string, string> {
  const prefixes = ['js.', 'val.', 'ui.', 'notif.', 'category.', 'status.', 'priority.', 'common.', 'detail.', 'my.', 'admin.bulk.', 'map.', 'chat.'];
  const dict = dictionaries[lang];
  return Object.fromEntries(Object.entries(dict).filter(([k]) => prefixes.some((p) => k.startsWith(p))));
}

export function otherLang(lang: Lang): Lang {
  return lang === 'bn' ? 'en' : 'bn';
}
