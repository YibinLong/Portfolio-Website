import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { permitsAnalytics, countryPermitsAnalytics, sanitizeEvent, startSiteAnalytics } from '../src/lib/site-analytics.js';

function browser(overrides = {}) {
  return {location: {protocol: 'https:', hostname: 'www.yibin.ca', port: ''}, navigator: {}, ...overrides};
}

test('only production hostname and respecting privacy signals', () => {
  assert.equal(permitsAnalytics(browser()), true);
  assert.equal(permitsAnalytics(browser({navigator: {globalPrivacyControl: true}})), false);
  assert.equal(permitsAnalytics(browser({navigator: {doNotTrack: '1'}})), false);
  assert.equal(permitsAnalytics(browser({location: {protocol: 'https:', hostname: 'portfolio.vercel.app', port: ''}})), false);
  assert.equal(permitsAnalytics(browser({location: {protocol: 'https:', hostname: 'www.yibin.ca', port: '4433'}})), false);
});

test('only cookieless page events and safe properties leave the browser', () => {
  const original = {
    event: '$pageleave', properties: {
      distinct_id: '$posthog_cookieless', $cookieless_mode: true, token: 'mock-public-token', $host: 'www.yibin.ca',
      $current_url: 'https://www.yibin.ca/blog/post/?email=test@example.com#private',
      $pathname: '/blog/post/?secret=1', $referrer: 'https://example.org/private?token=secret',
      $prev_pageview_max_scroll_percentage: 0.8, $prev_pageview_duration: 12.5,
      $ip: '127.0.0.1', $raw_user_agent: 'Mock browser UA', $timezone: 'America/Toronto', email: 'test@example.com', $set: {secret: 'secret'},
      $process_person_profile: true, utm_campaign: 'private',
    },
  };
  const { properties } = sanitizeEvent(original);
  assert.equal(properties.token, 'mock-public-token');
  assert.equal(properties.$host, 'www.yibin.ca');
  assert.equal(properties.$current_url, 'https://www.yibin.ca/blog/post/');
  assert.equal(properties.$pathname, '/blog/post/');
  assert.equal(properties.$referrer, 'https://example.org');
  assert.equal(properties.$referring_domain, 'example.org');
  assert.equal(properties.$prev_pageview_max_scroll_percentage, 0.8);
  assert.equal(properties.$prev_pageview_duration, 12.5);
  assert.equal(properties.$process_person_profile, false);
  assert.equal(properties.email, undefined);
  assert.equal(properties.$ip, undefined);
  assert.equal(properties.$raw_user_agent, 'Mock browser UA');
  assert.equal(properties.$timezone, undefined);
  assert.equal(properties.$set, undefined);
  assert.equal(properties.utm_campaign, undefined);
  assert.equal(sanitizeEvent({...original,event:'$autocapture'}), null);
  assert.equal(sanitizeEvent({...original,properties:{...original.properties, distinct_id:'person'}}), null);
});

test('both providers load independently with explicit opt-outs', async () => {
  let appended, initialized;
  const mocked = browser({
    fetch: async () => ({ok:true, json:async()=>({allowed:true})}),
    document: {
      createElement: () => ({setAttribute(key,value) { this[key] = value; }}),
      head: {appendChild(script) { appended = script; }},
    },
  });
  await startSiteAnalytics({cloudflareToken:'mock-cf',posthogToken:'mock-ph',posthogHost:'https://us.i.posthog.com'}, mocked,
    async () => ({default:{init(token,options){initialized={token,options};}}}));
  assert.equal(appended.src, 'https://static.cloudflareinsights.com/beacon.min.js');
  assert.equal(JSON.parse(appended['data-cf-beacon']).token, 'mock-cf');
  assert.equal(initialized.options.cookieless_mode, 'always');
  assert.equal(initialized.options.person_profiles, 'never');
  assert.equal(initialized.options.disable_session_recording,true);
  assert.equal(initialized.options.autocapture,false);
  assert.equal(initialized.options.capture_pageview,true);
  assert.equal(initialized.options.capture_pageleave,true);
  assert.equal(initialized.options.disable_scroll_properties,false);
  assert.equal(initialized.options.before_send,sanitizeEvent);
  appended = initialized = undefined;
  await startSiteAnalytics({cloudflareToken:'mock-cf',posthogToken:'mock-ph'}, {...mocked,navigator:{globalPrivacyControl:true}},
    async () => {throw Error('should not load');});
  assert.equal(appended,undefined);
  assert.equal(initialized,undefined);
});

test('static Vercel geo route includes known countries and excludes EEA, UK, Switzerland and unknown codes', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)));
  const [positive, fallback] = config.rewrites;
  assert.equal(positive.source, '/analytics-permission.json');
  assert.equal(positive.has[0].key, 'x-vercel-ip-country');
  assert.equal(positive.destination, '/analytics-permitted.json');
  const allowed = new RegExp(positive.has[0].value);
  const blocked = 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH AX GF GP MQ MF RE YT SJ'.split(' ');
  for (const code of blocked) assert.equal(allowed.test(code), false, code);
  for (const code of ['', 'ZZ', 'XX', 'T1', 'EU', 'UK', 'CA,GB', 'ca', 'ABC', 'XK', 'AA']) assert.equal(allowed.test(code), false, code);
  for (const code of ['CA','US','AU','NZ','JP','KR','IN','BR','ZA','SG','MX','AR','TW','HK']) assert.equal(allowed.test(code), true, code);
  assert.equal(fallback.source, positive.source);
  assert.equal(fallback.has, undefined);
  assert.equal(fallback.destination, '/analytics-denied.json');
  assert.deepEqual(JSON.parse(readFileSync(new URL('../public/analytics-permitted.json', import.meta.url))), {allowed:true});
  assert.deepEqual(JSON.parse(readFileSync(new URL('../public/analytics-denied.json', import.meta.url))), {allowed:false});
  assert.equal(config.headers[0].headers.find(x=>x.key==='Cache-Control').value,'no-store, private');
  assert.equal(config.headers[0].headers.find(x=>x.key==='Vary').value,'X-Vercel-IP-Country');
});

test('denied, unknown, malformed, unavailable decisions load neither analytics provider', async () => {
  let attempted = 0;
  const config = {cloudflareToken:'mock-cf',posthogToken:'mock-ph'};
  for (const fetch of [
    async () => ({ok:true,json:async()=>({allowed:false})}),
    async () => ({ok:true,json:async()=>({})}),
    async () => ({ok:true,json:async()=>({allowed:'true'})}),
    async () => ({ok:false,json:async()=>({allowed:true})}),
    async () => {throw Error('offline')},
    async () => ({ok:true,json:async()=>{throw Error('invalid JSON')}}),
  ]) {
    await startSiteAnalytics(config,browser({fetch,document:{createElement(){attempted++;}}}),async()=>{attempted++});
  }
  assert.equal(attempted,0);
  let called = 0;
  const permitted = browser({fetch:async (url,opts)=> {
    called++;
    assert.equal(url,'/analytics-permission.json');
    assert.equal(opts.cache,'no-store');
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.redirect,'error');
    return {ok:true,json:async()=>({allowed:true})};
  }});
  assert.equal(await countryPermitsAnalytics(permitted),true);
  assert.equal(called,1);
  await startSiteAnalytics(config,{...permitted,navigator:{doNotTrack:'1'}},async()=>{attempted++});
  assert.equal(called,1);
  assert.equal(attempted,0);
});