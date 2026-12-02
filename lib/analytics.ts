import { createClient } from '@supabase/supabase-js';
import { cookies, headers } from 'next/headers';

/**
 * Server-side analytics event logger.
 * Inserts rows into analytics_events table (bypasses RLS via service role key).
 * All methods are fire-and-forget — failures are logged but never throw,
 * so analytics never breaks the user request path.
 *
 * Test mode: if the visitor's cookie `cv_test_mode` equals process.env.ADMIN_TEST_SECRET,
 * the event is flagged `is_test = true` so admin stats exclude it.
 */

let _client: ReturnType<typeof createClient> | null = null;

function client() {
  if (_client) return _client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return null;
  }
  _client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return _client;
}

export type EventType =
  | 'blog_view'
  | 'product_view'
  | 'add_to_cart'
  | 'order_created';

/**
 * Check if current request is in "test mode" (admin's own browser).
 * Presence of `cv_test_mode` cookie (any value) means test mode is on.
 * No secret required — admin toggles it from /admin dashboard.
 */
async function isTestMode(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const c = cookieStore.get('cv_test_mode');
    return !!c;
  } catch {
    return false;
  }
}

/**
 * Read the request headers once. Defensive: returns null outside a request scope.
 */
async function getRequestHeaders(): Promise<Headers | null> {
  try {
    return await headers();
  } catch {
    return null;
  }
}

/**
 * Real browsers always send Accept-Language plus at least one Sec-Fetch-* header.
 * Scrapers that forge a desktop Chrome UA almost never do, which is what makes
 * this check worth more than the UA string alone.
 */
function looksLikeRealBrowser(h: Headers): boolean {
  const lang = h.get('accept-language');
  const fetchMode = h.get('sec-fetch-mode');
  const fetchDest = h.get('sec-fetch-dest');
  return !!lang && !!(fetchMode || fetchDest);
}

/**
 * Classify a request as a known crawler, a suspected fake, or a human.
 * Case-insensitive substring match on the UA, FIRST MATCH WINS.
 * Returns null only when the UA looks human AND the request carries browser headers.
 */
export function classifyBot(ua: string | null, h?: Headers | null): string | null {
  if (!ua) return 'No UA';
  const s = ua.toLowerCase();

  // --- AI / LLM crawlers ---------------------------------------------------
  // NOTE: OpenAI bots must be checked BEFORE "gptbot",
  // otherwise "OAI-SearchBot"/"ChatGPT-User" would collapse into GPTBot.
  if (s.includes('oai-searchbot')) return 'OAI-SearchBot';
  if (s.includes('chatgpt-user')) return 'ChatGPT-User';
  if (s.includes('gptbot')) return 'GPTBot';
  if (s.includes('perplexitybot')) return 'PerplexityBot';
  if (s.includes('perplexity-user')) return 'Perplexity-User';
  if (s.includes('claudebot')) return 'ClaudeBot';
  if (s.includes('claude-web')) return 'ClaudeBot';
  if (s.includes('anthropic-ai')) return 'ClaudeBot';
  if (s.includes('ccbot')) return 'CCBot';
  if (s.includes('bytespider')) return 'Bytespider';
  if (s.includes('meta-externalagent')) return 'Meta';
  if (s.includes('imagesiftbot')) return 'ImagesiftBot';
  if (s.includes('omgili')) return 'Omgilibot';
  if (s.includes('diffbot')) return 'Diffbot';
  if (s.includes('timpibot')) return 'Timpibot';
  if (s.includes('youbot')) return 'YouBot';

  // --- Search engines ------------------------------------------------------
  if (s.includes('applebot')) return 'Applebot';
  if (s.includes('amazonbot')) return 'Amazonbot';
  if (s.includes('googlebot')) return 'Googlebot';
  if (s.includes('bingbot')) return 'Bingbot';
  if (s.includes('yandexbot')) return 'YandexBot';
  if (s.includes('baiduspider')) return 'Baiduspider';
  if (s.includes('sogou')) return 'Sogou';
  if (s.includes('petalbot')) return 'PetalBot';

  // --- Link previews / social embeds --------------------------------------
  // These fire whenever a link is pasted into a chat app or shared to a board,
  // and would otherwise show up as "visitors".
  if (s.includes('facebookexternalhit')) return 'Facebook preview';
  if (s.includes('pinterest')) return 'Pinterest preview';
  if (s.includes('telegrambot')) return 'Telegram preview';
  if (s.includes('slackbot')) return 'Slack preview';
  if (s.includes('whatsapp')) return 'WhatsApp preview';
  if (s.includes('twitterbot')) return 'Twitter preview';
  if (s.includes('linkedinbot')) return 'LinkedIn preview';
  if (s.includes('discordbot')) return 'Discord preview';
  if (s.includes('embedly') || s.includes('iframely')) return 'Link preview';

  // --- SEO / monitoring / scraping tools ----------------------------------
  if (s.includes('ahrefsbot')) return 'AhrefsBot';
  if (s.includes('semrushbot')) return 'SemrushBot';
  if (s.includes('mj12bot')) return 'MJ12bot';
  if (s.includes('dotbot')) return 'DotBot';
  if (s.includes('dataforseo')) return 'DataForSeoBot';
  if (s.includes('screaming frog')) return 'Screaming Frog';
  if (s.includes('uptimerobot')) return 'UptimeRobot';
  if (s.includes('pingdom')) return 'Pingdom';
  if (s.includes('statuscake')) return 'StatusCake';
  if (s.includes('headlesschrome')) return 'Headless Chrome';
  if (s.includes('phantomjs')) return 'PhantomJS';
  if (s.includes('puppeteer') || s.includes('playwright')) return 'Browser automation';
  if (s.includes('selenium')) return 'Selenium';
  if (s.includes('camoufox') || s.includes('scraper') || s.includes('scrapy')) return 'Scraper';

  // --- Scripted HTTP clients (no browser ever sends these) ----------------
  if (s.includes('python-requests') || s.includes('python-urllib') || s.includes('aiohttp')) return 'Scripted client';
  if (s.startsWith('curl/') || s.includes(' curl/') || s.includes('wget')) return 'Scripted client';
  if (s.includes('go-http-client') || s.includes('okhttp') || s.includes('java/')) return 'Scripted client';
  if (s.includes('node-fetch') || s.includes('axios') || s.includes('undici')) return 'Scripted client';
  if (s.includes('libwww-perl') || s.includes('httpclient')) return 'Scripted client';

  // --- Generic fallback ----------------------------------------------------
  if (s.includes('bot') || s.includes('crawler') || s.includes('spider')) return 'Other bot';

  // UA claims to be a browser. Trust it only if the request also looks like one —
  // this catches scrapers that rotate a forged Chrome/iPhone UA.
  if (h && !looksLikeRealBrowser(h)) return 'Suspected';

  return null;
}

export async function trackEvent(
  eventType: EventType,
  targetId: string | null,
  sessionId: string | null,
): Promise<void> {
  const supabase = client();
  if (!supabase) {
    return;
  }
  try {
    const testMode = await isTestMode();
    const h = await getRequestHeaders();
    const ua = h?.get('user-agent') ?? null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any).from('analytics_events').insert({
      event_type: eventType,
      target_id: targetId,
      session_id: sessionId,
      is_test: testMode,
      user_agent: ua,
      bot_name: classifyBot(ua, h),
    });
  } catch (err) {
    console.error('[analytics] trackEvent failed:', err);
  }
}
