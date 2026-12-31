import { getDailyPage, nameChipsHtml } from '../src/lib/daily-page';
import { getDayPage, getNamePage } from '../src/lib/detail-page';
import { HUNGARIAN_CALENDAR } from '../src/lib/names';
import { dataFiles } from '../src/lib/page-texts';
import { pathOf, placeFrom } from '../src/lib/places';
import { buildTodaySocialContent } from '../src/lib/social-card';
import { GET as llms } from '../src/pages/llms.txt.ts';
import { GET as llmsFull } from '../src/pages/llms-full.txt.ts';

/** Rewrites the prebuilt shell on the edge; no browser JS or daily build needed. */
export function renderDailyResponse(response, lang, now = new Date(), calendar = HUNGARIAN_CALENDAR) {
  const daily = getDailyPage(lang, now, calendar);
  const { place } = daily;
  const upcoming = (e, hook) => daily.upcoming[Number(e.getAttribute(hook)) - 1];
  const texts = {
    'hero-date': daily.hero.kicker,
    answer: daily.todayAnswer,
    iso: daily.today.iso,
    'year-days': String(daily.daysInCurrentYear),
    // Hero illustration (phone, notification, calendar leaf)
    'phone-date': daily.hero.phoneDate,
    'phone-name': daily.hero.phoneName,
    'phone-notif': daily.hero.phoneNotif,
    'tile-day': daily.hero.tileDay,
    'sheet-month': daily.hero.sheetMonth,
    'sheet-weekday': daily.hero.sheetWeekday,
    'letter-text': daily.hero.letterText,
    'letter-name': daily.hero.letterName,
  };
  const html = {
    'hero-title': daily.hero.titleHtml,
    'secondary-links': nameChipsHtml(place, daily.secondaryNames),
  };
  const rewriter = new HTMLRewriter()
    .on('title', { element(e) { e.setInnerContent(daily.pageTitle); } })
    .on('meta', { element(e) {
      const key = e.getAttribute('name') || e.getAttribute('property');
      if (['og:title', 'twitter:title'].includes(key)) e.setAttribute('content', daily.pageTitle);
      if (['description', 'og:description', 'twitter:description'].includes(key)) e.setAttribute('content', daily.pageDescription);
    } })
    .on('[data-daily]', { element(e) {
      const key = e.getAttribute('data-daily');
      if (key in texts) e.setInnerContent(texts[key]);
      if (key in html) e.setInnerContent(html[key], { html: true });
      if (key === 'hero-date') e.setAttribute('datetime', daily.today.iso);
      if (key === 'hero-title') e.setAttribute('style', daily.hero.sheetStyle);
      if (key === 'secondary-section') {
        if (daily.secondaryNames.length) e.removeAttribute('hidden'); else e.setAttribute('hidden', '');
      }
    } })
    .on('[data-upcoming-link]', { element(e) {
      const day = upcoming(e, 'data-upcoming-link');
      if (!day) return;
      e.setAttribute('href', day.href);
      e.setAttribute('aria-label', day.label);
    } })
    .on('[data-upcoming-date]', { element(e) {
      // Only the attribute: the visible day and month are separate child hooks below.
      const day = upcoming(e, 'data-upcoming-date');
      if (day) e.setAttribute('datetime', day.date.iso);
    } })
    .on('[data-upcoming-day]', { element(e) {
      const day = upcoming(e, 'data-upcoming-day');
      if (day) e.setInnerContent(String(day.date.day));
    } })
    .on('[data-upcoming-mon]', { element(e) {
      const day = upcoming(e, 'data-upcoming-mon');
      if (day) e.setInnerContent(day.month);
    } })
    .on('[data-upcoming-names]', { element(e) {
      const day = upcoming(e, 'data-upcoming-names');
      if (day) e.setInnerContent(day.names);
    } })
    .on('script[data-schema-type]', { element(e) {
      const type = e.getAttribute('data-schema-type');
      const schema = type === 'WebPage' ? daily.webPageSchema : type === 'FAQPage' ? daily.faqSchema : null;
      if (schema) e.setInnerContent(JSON.stringify(schema).replace(/</g, '\\u003c'), { html: true });
    } });
  return rewriter.transform(response);
}

/** Puts one name or one day into the empty page of its language and country. */
export function renderDetailResponse(response, page) {
  const isEmpty = (key) => !(page.html[key] ?? page.texts[key]);
  const address = `https://nevnap.app${page.path}`;
  return new HTMLRewriter()
    .on('title', { element(e) { e.setInnerContent(page.title); } })
    .on('link[rel="canonical"]', { element(e) { e.setAttribute('href', address); } })
    .on('meta', { element(e) {
      const key = e.getAttribute('name') || e.getAttribute('property');
      if (['og:title', 'twitter:title'].includes(key)) e.setAttribute('content', page.title);
      if (['description', 'og:description', 'twitter:description'].includes(key)) e.setAttribute('content', page.description);
      if (key === 'og:url') e.setAttribute('content', address);
    } })
    .on('[data-wall]', { element(e) { e.setAttribute('style', e.getAttribute(`data-wall-${page.season}`) ?? ''); } })
    .on('[data-cal]', { element(e) { e.setAttribute('style', page.thickness); } })
    .on('[data-part]', { element(e) { if (isEmpty(e.getAttribute('data-part'))) e.setAttribute('hidden', ''); } })
    .on('[data-fill]', { element(e) {
      const key = e.getAttribute('data-fill');
      if (key in page.html) e.setInnerContent(page.html[key], { html: true });
      else e.setInnerContent(page.texts[key] ?? '');
      if (key === 'sheet-title') e.setAttribute('style', page.printStyle);
    } })
    .transform(response);
}

const isHomePath = (path) => path === '/' || path === '/en';

async function readData(context, file) {
  const response = await context.env.ASSETS.fetch(new URL(file, context.request.url));
  if (!response.ok) throw new Error(`${file} ${response.status}`);
  return response.json();
}
/** Only the Hungarian names travel with this function; the others are read when somebody asks for them. */
async function calendarFor(context, country) {
  return country === 'hu' ? HUNGARIAN_CALENDAR : { country, year: await readData(context, dataFiles(country).yearFile) };
}

const decoded = (value) => { try { return decodeURIComponent(value); } catch { return ''; } };

async function detailResponse(context, place) {
  const [kind, value] = place.rest;
  const calendar = await calendarFor(context, place.country);
  const page = kind === 'name'
    ? getNamePage(place, calendar, await readData(context, dataFiles(place.country).meaningsFile), decoded(value))
    : getDayPage(place, calendar, decoded(value));
  if (!page) return Response.redirect(new URL(pathOf(place, kind === 'name' ? '/names' : '/calendar'), context.request.url), 302);
  const shell = await context.env.ASSETS.fetch(new URL(pathOf(place, `/${kind}/`), context.request.url));
  return shell.ok ? renderDetailResponse(shell, page) : shell;
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const path = url.pathname.replace(/\/$/, '') || '/';
  // Hungarian names in Hungarian are the first page itself.
  if (path === '/hu') return Response.redirect(new URL('/', url), 301);
  const place = placeFrom(path);
  const isHome = isHomePath(path) || (place.rest.length === 0 && url.pathname.endsWith('/'));
  const isDetail = path !== `/${place.rest.join('/')}` && ['name', 'day'].includes(place.rest[0]) && place.rest.length <= 2;
  const isText = path === '/llms.txt' || path === '/llms-full.txt';
  const isSocial = path === '/social/today.json';
  if (!isHome && !isDetail && !isText && !isSocial) return context.next();
  if (!['GET', 'HEAD'].includes(context.request.method)) return context.next();

  const now = new Date();
  let response;
  if (isSocial) {
    response = Response.json(buildTodaySocialContent(now));
  } else if (isText) {
    response = path === '/llms.txt' ? llms() : llmsFull();
  } else if (isDetail) {
    response = await detailResponse(context, place);
    if (response.status !== 200) return response;
  } else {
    // An asset ETag identifies the static shell, not today's rendered page.
    const request = new Request(context.request, { method: 'GET' });
    request.headers.delete('if-none-match');
    request.headers.delete('if-modified-since');
    response = await context.next(request);
    if (response.status !== 200) return response;
    response = renderDailyResponse(response, place.lang, now, await calendarFor(context, place.country));
  }
  response = new Response(context.request.method === 'HEAD' ? null : response.body, response);
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('X-Nameday-Date', getDailyPage('hu', now).today.iso);
  response.headers.delete('ETag');
  response.headers.delete('Last-Modified');
  response.headers.delete('Content-Length');
  if (url.hostname !== 'nevnap.app' || isText || isDetail) {
    response.headers.set('X-Robots-Tag', url.hostname.endsWith('.pages.dev') ? 'noindex, nofollow' : 'noindex, follow');
  }
  return response;
}
