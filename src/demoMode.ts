// The demo at /demo: a sample home for people without an account. It has its own database file on
// this device and never talks to Supabase or PowerSync, so it cannot touch a real home.
// A build with VITE_DEMO=1 is always the demo.
import type { Lang } from './i18n';

export const DEMO_PATH = '/demo';

export function isDemoPath(pathname: string): boolean {
  return pathname === DEMO_PATH || pathname.startsWith(`${DEMO_PATH}/`);
}

export const DEMO = import.meta.env.VITE_DEMO === '1' || (typeof location !== 'undefined' && isDemoPath(location.pathname));

/** The language in the link (/demo?lang=en), else the browser's: Arabic for Arabic, English for all others. */
export function demoLang(search: string, browserLanguage: string | undefined): Lang {
  const asked = new URLSearchParams(search).get('lang');
  if (asked === 'ar' || asked === 'en') return asked;
  return browserLanguage?.toLowerCase().startsWith('ar') ? 'ar' : 'en';
}
