// frontend/src/utils/publicTelemetry.js
import { API_BASE_URL } from '../services/apiService';

export const PUBLIC_SESSION_ID_KEY = 'grow_public_expert_session_v1';
export const PUBLIC_INTERNAL_EXCLUSION_KEY = 'grow_exclude_public_telemetry_v1';

const PUBLIC_SESSION_STATE_KEY = 'grow_public_session_state_v2';
const PUBLIC_VISITOR_ID_KEY = 'grow_public_visitor_v1';
const PUBLIC_ATTRIBUTION_KEY = 'grow_public_ref_v1';

// Standard 30-minute rolling session window shared across tabs in the same browser
const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000;

const BOT_UA_PATTERN =
  /googlebot|adsbot-google|mediapartners-google|google-inspectiontool|googleother|apis-google|storebot-google|bingbot|bingpreview|adidxbot|msnbot|slurp|duckduckbot|baiduspider|yandexbot|ahrefsbot|semrushbot|mj12bot|dotbot|bytespider|petalbot|gptbot|chatgpt-user|oai-searchbot|claudebot|anthropic-ai|perplexitybot|ccbot|amazonbot|applebot|meta-externalagent|youbot|facebookexternalhit|linkedinbot|twitterbot|whatsapp|telegrambot|discordbot|slackbot|skypeuripreview|uptimerobot|pingdom|statuscake|betteruptime|betterstack|datadog|newrelicpinger|lighthouse|chrome-lighthouse|pagespeed|gtmetrix|headlesschrome|phantomjs|playwright|puppeteer|selenium|cypress|webdriver/i;

const recentPageViewGuard = new Map();
const pendingPrerenderEvents = new Set();

function generateSessionId() {
  const rand = Math.random().toString(36).slice(2, 10);
  return `pub_${Date.now().toString(36)}_${rand}`;
}

export function getOrCreatePublicSessionId() {
  if (typeof window === 'undefined') return 'ssr-anon';
  const now = Date.now();

  try {
    const rawState = window.localStorage.getItem(PUBLIC_SESSION_STATE_KEY);
    if (rawState) {
      const parsed = JSON.parse(rawState);
      if (
        parsed &&
        typeof parsed.id === 'string' &&
        parsed.id &&
        now - Number(parsed.lastActiveAt || 0) <= SESSION_IDLE_TIMEOUT_MS
      ) {
        const refreshed = { ...parsed, lastActiveAt: now };
        window.localStorage.setItem(PUBLIC_SESSION_STATE_KEY, JSON.stringify(refreshed));
        try {
          window.sessionStorage.setItem(PUBLIC_SESSION_ID_KEY, parsed.id);
        } catch {
          // ignore
        }
        return parsed.id;
      }
    }

    // Migrate an active tab session if upgrading from v1 within the current tab
    let nextId = '';
    try {
      const legacyTabId = window.sessionStorage.getItem(PUBLIC_SESSION_ID_KEY);
      if (legacyTabId && !rawState) {
        nextId = legacyTabId;
      }
    } catch {
      // ignore
    }

    if (!nextId) {
      nextId = generateSessionId();
      // Clear previous session's cached attribution so a new session resolves fresh referrer/UTM
      try {
        window.localStorage.removeItem(PUBLIC_ATTRIBUTION_KEY);
        window.sessionStorage.removeItem(PUBLIC_ATTRIBUTION_KEY);
      } catch {
        // ignore
      }
    }

    window.localStorage.setItem(
      PUBLIC_SESSION_STATE_KEY,
      JSON.stringify({ id: nextId, lastActiveAt: now })
    );
    try {
      window.sessionStorage.setItem(PUBLIC_SESSION_ID_KEY, nextId);
    } catch {
      // ignore
    }
    return nextId;
  } catch {
    try {
      let existing = window.sessionStorage.getItem(PUBLIC_SESSION_ID_KEY);
      if (!existing) {
        existing = generateSessionId();
        window.sessionStorage.setItem(PUBLIC_SESSION_ID_KEY, existing);
      }
      return existing;
    } catch {
      return `pub_${now.toString(36)}`;
    }
  }
}

export function peekPublicVisitorId() {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(PUBLIC_VISITOR_ID_KEY) || '';
  } catch {
    return '';
  }
}

export function getOrCreatePublicVisitorId() {
  if (typeof window === 'undefined') return 'ssr-vis';
  try {
    let existing = window.localStorage.getItem(PUBLIC_VISITOR_ID_KEY);
    if (!existing) {
      const rand = Math.random().toString(36).slice(2, 11);
      existing = `vis_${Date.now().toString(36)}_${rand}`;
      window.localStorage.setItem(PUBLIC_VISITOR_ID_KEY, existing);
    }
    return existing;
  } catch {
    return getOrCreatePublicSessionId();
  }
}

/**
 * Permanently tags this browser as a System Owner / internal browser in localStorage
 * so public visits (even after Sign Out or idle token expiry) are never counted as prospects.
 * Respects explicit `disabled_for_testing` override if the owner intentionally turned exclusion off.
 */
export function markBrowserExcludedFromPublicTelemetry(reason = 'system_owner') {
  if (typeof window === 'undefined') return;
  try {
    const current = window.localStorage.getItem(PUBLIC_INTERNAL_EXCLUSION_KEY);
    if (current === 'disabled_for_testing') return;
    window.localStorage.setItem(PUBLIC_INTERNAL_EXCLUSION_KEY, reason || 'system_owner');
  } catch {
    // ignore
  }
}

export function setBrowserPublicTelemetryExclusion(excluded) {
  if (typeof window === 'undefined') return;
  try {
    if (excluded) {
      window.localStorage.setItem(PUBLIC_INTERNAL_EXCLUSION_KEY, 'system_owner');
    } else {
      window.localStorage.setItem(PUBLIC_INTERNAL_EXCLUSION_KEY, 'disabled_for_testing');
    }
  } catch {
    // ignore
  }
}

export function isBrowserExcludedFromPublicTelemetry() {
  if (typeof window === 'undefined') return false;
  try {
    const flag = window.localStorage.getItem(PUBLIC_INTERNAL_EXCLUSION_KEY);
    if (flag === 'disabled_for_testing') {
      return false;
    }
    if (flag) {
      return true;
    }
    // Also skip active signed-in platform sessions (System Owner, Corporate Admin, End User, Checker)
    const activeJwt = window.localStorage.getItem('jwt_token');
    const activeRole = window.localStorage.getItem('user_role');
    if (activeJwt || activeRole) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function isAutomatedBotRuntime() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  try {
    if (navigator.webdriver === true) return true;
    const ua = String(navigator.userAgent || '');
    if (ua && BOT_UA_PATTERN.test(ua)) return true;
  } catch {
    // ignore
  }
  return false;
}

function resolveAttributionOnce(sessionId) {
  if (typeof window === 'undefined') {
    return { source: 'Direct', campaign: '' };
  }
  try {
    const rawCached =
      window.localStorage.getItem(PUBLIC_ATTRIBUTION_KEY) ||
      window.sessionStorage.getItem(PUBLIC_ATTRIBUTION_KEY);
    if (rawCached) {
      const parsed = JSON.parse(rawCached);
      if (
        parsed &&
        parsed.source &&
        (!parsed.sessionId || parsed.sessionId === sessionId)
      ) {
        return { source: parsed.source, campaign: parsed.campaign || '' };
      }
    }
  } catch {
    // ignore
  }

  let source = 'Direct';
  let campaign = '';

  try {
    const params = new URLSearchParams(window.location.search || '');
    const utmSource = (params.get('utm_source') || '').trim();
    const utmMedium = (params.get('utm_medium') || '').trim();
    campaign = (params.get('utm_campaign') || '').trim();

    if (utmSource) {
      const low = utmSource.toLowerCase();
      if (low.includes('linkedin')) source = 'LinkedIn';
      else if (low.includes('whatsapp') || low === 'wa') source = 'WhatsApp';
      else if (low.includes('google')) source = utmMedium === 'cpc' ? 'Google Ads' : 'Google';
      else if (low.includes('facebook') || low.includes('meta') || low.includes('ig')) source = 'Facebook / Meta';
      else if (low.includes('email') || low.includes('newsletter')) source = 'Email';
      else source = utmSource.slice(0, 40);
    } else if (typeof document !== 'undefined' && document.referrer) {
      const refUrl = new URL(document.referrer);
      const host = (refUrl.hostname || '').toLowerCase().replace(/^www\./, '');
      const myHost = (window.location.hostname || '').toLowerCase().replace(/^www\./, '');
      if (host && host !== myHost && host !== 'localhost' && host !== '127.0.0.1') {
        if (host.includes('linkedin')) source = 'LinkedIn';
        else if (host.includes('google')) source = 'Google Search';
        else if (host.includes('bing')) source = 'Bing Search';
        else if (host.includes('whatsapp') || host.includes('wa.me')) source = 'WhatsApp';
        else if (host.includes('facebook') || host.includes('instagram') || host.includes('fb.')) source = 'Facebook / Meta';
        else if (host.includes('t.co') || host.includes('twitter') || host.includes('x.com')) source = 'X / Twitter';
        else if (host.includes('youtube')) source = 'YouTube';
        else source = host.slice(0, 50);
      }
    }
  } catch {
    source = 'Direct';
  }

  const attribution = { source, campaign, sessionId };
  try {
    window.localStorage.setItem(PUBLIC_ATTRIBUTION_KEY, JSON.stringify(attribution));
  } catch {
    try {
      window.sessionStorage.setItem(PUBLIC_ATTRIBUTION_KEY, JSON.stringify(attribution));
    } catch {
      // ignore
    }
  }
  return { source, campaign };
}

function detectDeviceType() {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth || 1280;
  const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
  const touchPoints =
    typeof navigator !== 'undefined' ? Number(navigator.maxTouchPoints || 0) : 0;

  if (/mobi|iphone|ipod|windows phone|blackberry|opera mini|iemobile/i.test(ua)) {
    return 'mobile';
  }
  if (
    /ipad|tablet|playbook|silk/i.test(ua) ||
    (/android/i.test(ua) && !/mobi/i.test(ua)) ||
    (/macintosh/i.test(ua) && touchPoints > 1)
  ) {
    return 'tablet';
  }
  if (touchPoints > 0) {
    if (w < 768) return 'mobile';
    if (w <= 1024) return 'tablet';
  }
  if (w < 640) return 'mobile';
  return 'desktop';
}

function isLocalhostRuntime() {
  if (typeof window === 'undefined' || !window.location) return false;
  const host = (window.location.hostname || '').toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local')
  );
}

export function trackPublicEvent(eventType, options = {}) {
  if (typeof window === 'undefined') return;
  if (isLocalhostRuntime()) {
    try {
      const allowLocalDebug = window.localStorage.getItem('grow_debug_public_telemetry') === 'true';
      const targetsProdApi = String(API_BASE_URL || '').toLowerCase().includes('growbusinessdevelopment.com');
      if (!allowLocalDebug || targetsProdApi) {
        return;
      }
    } catch {
      return;
    }
  }

  // Skip automated headless browsers/crawlers and excluded internal/authenticated browsers
  if (isAutomatedBotRuntime() || isBrowserExcludedFromPublicTelemetry()) {
    return;
  }

  // Defer speculative Chrome omnibox / prerender loads until the user actually enters the page
  if (typeof document !== 'undefined' && document.prerendering) {
    const prerenderKey = `${eventType}:${options.page || ''}:${options.path || ''}`;
    if (!pendingPrerenderEvents.has(prerenderKey)) {
      pendingPrerenderEvents.add(prerenderKey);
      document.addEventListener(
        'prerenderingchange',
        () => {
          pendingPrerenderEvents.delete(prerenderKey);
          trackPublicEvent(eventType, options);
        },
        { once: true }
      );
    }
    return;
  }

  try {
    const sessionId = getOrCreatePublicSessionId();
    const visitorId = getOrCreatePublicVisitorId();
    const path = options.path || `${window.location.pathname || '/'}`;
    const page = options.page || '';
    const lang = options.lang || 'en';
    const metadata = options.metadata || {};

    if (eventType === 'page_view') {
      if (recentPageViewGuard.size > 200) {
        recentPageViewGuard.clear();
      }
      const guardKey = `${sessionId}:${page}:${path}`;
      const prevTs = recentPageViewGuard.get(guardKey) || 0;
      const now = Date.now();
      if (now - prevTs < 8000) {
        return;
      }
      recentPageViewGuard.set(guardKey, now);
    }

    const { source, campaign } = resolveAttributionOnce(sessionId);

    const body = JSON.stringify({
      event_type: eventType,
      session_id: sessionId,
      visitor_id: visitorId,
      page,
      path,
      referrer_source: source,
      utm_campaign: campaign,
      device_type: detectDeviceType(),
      lang,
      metadata,
    });

    fetch(`${API_BASE_URL}/public-demo/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Never interrupt public page UX
  }
}
