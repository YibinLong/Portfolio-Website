export const SITE_HOST = 'www.yibin.ca';

const safeFields = [
  'token', '$host', '$lib', '$lib_version', '$insert_id', '$pageview_id', '$prev_pageview_id',
  '$prev_pageview_duration', '$prev_pageview_last_scroll', '$prev_pageview_last_scroll_percentage',
  '$prev_pageview_max_scroll', '$prev_pageview_max_scroll_percentage',
  '$prev_pageview_last_content', '$prev_pageview_last_content_percentage',
  '$prev_pageview_max_content', '$prev_pageview_max_content_percentage',
  '$browser', '$browser_version', '$os', '$os_version', '$device_type',
];

export function permitsAnalytics(browser) {
  const { location, navigator } = browser;
  return location.protocol === 'https:' && location.hostname === SITE_HOST && !location.port &&
    navigator.globalPrivacyControl !== true &&
    ![navigator.doNotTrack, browser.doNotTrack, navigator.msDoNotTrack].some(
      (value) => value === '1' || value === 'yes' || value === true,
    );
}

export async function countryPermitsAnalytics(browser) {
  try {
    const response = await browser.fetch('/analytics-permission.json', {
      method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error',
    });
    if (!response.ok) return false;
    const decision = await response.json();
    return decision?.allowed === true;
  } catch {
    // Missing geolocation or unavailable routing must never enable tracking.
    return false;
  }
}

function cleanSiteURL(value) {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value, 'https://' + SITE_HOST);
    if (url.origin !== 'https://' + SITE_HOST) return undefined;
    return url.origin + url.pathname;
  } catch { return undefined; }
}

function referrerOrigin(value) {
  if (value === '$direct') return value;
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.origin : undefined;
  } catch { return undefined; }
}

export function sanitizeEvent(event) {
  if (!event || !['$pageview', '$pageleave'].includes(event.event)) return null;
  const original = event.properties ?? {};
  if (original.distinct_id !== '$posthog_cookieless' || !original.$cookieless_mode) return null;
  const properties = {
    distinct_id: '$posthog_cookieless',
    $cookieless_mode: original.$cookieless_mode,
    $process_person_profile: false,
  };
  // Required input to PostHog's daily cookieless server hash. The cookieless
  // ingestion pipeline removes raw UA and IP before event storage.
  // IP is already available to ingestion from the ordinary HTTP request.
  if (typeof original.$raw_user_agent === 'string' && original.$raw_user_agent) {
    properties.$raw_user_agent = original.$raw_user_agent;
  }
  for (const key of safeFields) {
    const value = original[key];
    if (['string', 'number', 'boolean'].includes(typeof value)) properties[key] = value;
  }
  for (const key of ['$current_url', '$prev_pageview_url', '$session_entry_url', '$initial_current_url']) {
    const clean = cleanSiteURL(original[key]);
    if (clean) properties[key] = clean;
  }
  for (const key of ['$pathname', '$prev_pageview_pathname']) {
    const clean = cleanSiteURL(original[key]);
    if (clean) properties[key] = new URL(clean).pathname;
  }
  for (const key of ['$referrer', '$initial_referrer']) {
    const origin = referrerOrigin(original[key]);
    if (origin) properties[key] = origin;
  }
  for (const [domainKey, referrerKey] of [
    ['$referring_domain', '$referrer'], ['$initial_referring_domain', '$initial_referrer'],
  ]) {
    const ref = properties[referrerKey];
    if (ref === '$direct') properties[domainKey] = '$direct';
    else if (ref) properties[domainKey] = new URL(ref).hostname;
  }
  return { ...event, properties };
}

export async function startSiteAnalytics(config, browser = window, loadPosthog = () => import('posthog-js/dist/module.no-external')) {
  if (!permitsAnalytics(browser) || !await countryPermitsAnalytics(browser)) return;
  if (config.cloudflareToken) {
    const script = browser.document.createElement('script');
    script.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.setAttribute('data-cf-beacon', JSON.stringify({ token: config.cloudflareToken }));
    browser.document.head.appendChild(script);
  }
  if (!config.posthogToken) return;
  try {
    const { default: posthog } = await loadPosthog();
    posthog.init(config.posthogToken, {
      api_host: config.posthogHost,
      cookieless_mode: 'always',
      person_profiles: 'never',
      disable_persistence: true,
      persistence: 'memory',
      respect_dnt: true,
      capture_pageview: true,
      capture_pageleave: true,
      disable_scroll_properties: false,
      autocapture: false,
      capture_dead_clicks: false,
      capture_exceptions: false,
      capture_heatmaps: false,
      capture_performance: false,
      rageclick: false,
      disable_session_recording: true,
      disable_surveys: true,
      disable_conversations: true,
      disable_web_experiments: true,
      advanced_disable_flags: true,
      disable_external_dependency_loading: true,
      opt_in_site_apps: false,
      save_campaign_params: false,
      save_referrer: true,
      disable_capture_url_hashes: true,
      disableDeviceModel: true,
      mask_personal_data_properties: true,
      before_send: sanitizeEvent,
    });
  } catch {
    // Analytics is optional; never disrupt the site on a blocked or failed load.
  }
}
