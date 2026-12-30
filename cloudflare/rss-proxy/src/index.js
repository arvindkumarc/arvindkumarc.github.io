// Allowed origins that can call this proxy from a browser
const ALLOWED_ORIGINS = ['https://arvindkumarc.github.io', 'https://arvindc.in', 'https://www.arvindc.in'];

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Max-Age': '86400',
  };
}

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/rss+xml, application/atom+xml, application/json, application/xml, text/xml, text/html, */*',
  'Accept-Language': 'en-US,en;q=0.9',
};

// =========================================================================
// Aggregated feed: accumulating blob in KV, refreshed at most every 15 min
// =========================================================================

const KV_KEY = 'feeds-blob';
const STATUS_KV_KEY = 'feeds-status';
const TRENDING_KV_KEY = 'gh-trending';
const TRENDING_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const REFRESH_INTERVAL_MS = 15 * 60 * 1000;
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_ITEMS = 10000;
const ARXIV_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const ARXIV_MAX_ITEMS = 150;

// Staggered across 3 hourly batches to stay comfortably under the 50 subrequest free-tier limit.
const BATCH_FAST_RSS = [
  { name: 'Lobsters', url: 'https://lobste.rs/rss' },
  { name: 'Techmeme', url: 'https://www.techmeme.com/feed.xml' },
  { name: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/technology-lab' },
  { name: 'The Register', url: 'https://www.theregister.com/headlines.atom' },
  { name: 'InfoQ', url: 'https://feed.infoq.com/' },
  { name: 'PostgreSQL News', url: 'https://www.postgresql.org/news.rss' },
  { name: 'Krebs on Security', url: 'https://krebsonsecurity.com/feed/' },
  { name: 'The Hacker News (Sec)', url: 'https://feeds.feedburner.com/TheHackersNews' },
  { name: 'SANS ISC', url: 'https://isc.sans.edu/rssfeed.xml' },
];

const BATCH_ENGINEERING_RSS = [
  { name: 'AWS Blog', url: 'https://aws.amazon.com/blogs/aws/feed/' },
  { name: 'Meta Eng', url: 'https://engineering.fb.com/feed/' },
  { name: 'Netflix Tech', url: 'https://medium.com/feed/netflix-techblog' },
  { name: 'Cloudflare', url: 'https://blog.cloudflare.com/rss/' },
  { name: 'Stripe', url: 'https://stripe.com/blog/feed.rss' },
  { name: 'Fly.io', url: 'https://fly.io/blog/feed.xml' },
  { name: 'GitHub Blog', url: 'https://github.blog/feed/' },
  { name: 'Vercel', url: 'https://vercel.com/atom' },
  { name: 'Tailscale', url: 'https://tailscale.com/blog/index.xml' },
  { name: 'Discord Blog', url: 'https://discord.com/blog/rss.xml' },
  { name: 'Slack Engineering', url: 'https://slack.engineering/feed/' },
  { name: 'Airbnb Eng', url: 'https://medium.com/feed/airbnb-engineering' },
  { name: 'Pinterest Eng', url: 'https://medium.com/feed/pinterest-engineering' },
  { name: 'Shopify Eng', url: 'https://shopify.engineering/blog.atom' },
  { name: 'Datadog Eng', url: 'https://www.datadoghq.com/blog/engineering/index.xml' },
  { name: 'Figma Eng', url: 'https://www.figma.com/blog/feed/atom.xml' },
  { name: 'PlanetScale', url: 'https://planetscale.com/blog/rss.xml' },
  { name: 'ClickHouse', url: 'https://clickhouse.com/rss.xml' },
  { name: 'Go Blog', url: 'https://go.dev/blog/feed.atom' },
  { name: 'Oxide', url: 'https://oxide.computer/blog/feed' },
  { name: 'Antithesis', url: 'https://antithesis.com/blog/rss.xml' },
  { name: 'Trail of Bits', url: 'https://blog.trailofbits.com/feed/' },
];

const BATCH_AI_AUTHORS_RSS = [
  { name: 'ArXiv AI', url: 'https://export.arxiv.org/api/query?search_query=cat:cs.AI&sortBy=submittedDate&max_results=50' },
  { name: 'Anthropic', url: 'https://raw.githubusercontent.com/Olshansk/rss-feeds/main/feeds/feed_anthropic_news.xml' },
  { name: 'OpenAI', url: 'https://openai.com/news/rss.xml' },
  { name: 'Hugging Face', url: 'https://huggingface.co/blog/feed.xml' },
  { name: 'Google AI', url: 'https://blog.research.google/feeds/posts/default' },
  { name: 'Google Project Zero', url: 'https://googleprojectzero.blogspot.com/feeds/posts/default' },
  { name: 'Interconnects', url: 'https://www.interconnects.ai/feed' },
  { name: 'Pragmatic Engineer', url: 'https://blog.pragmaticengineer.com/rss/' },
  { name: 'Simon Willison', url: 'https://simonwillison.net/atom/everything/' },
  { name: 'Julia Evans', url: 'https://jvns.ca/atom.xml' },
  { name: 'Dan Luu', url: 'https://danluu.com/atom.xml' },
  { name: 'Marc Brooker', url: 'https://brooker.co.za/blog/rss.xml' },
  { name: 'Armin Ronacher', url: 'https://lucumr.pocoo.org/feed.atom' },
  { name: 'Thorsten Ball', url: 'https://registerspill.thorstenball.com/feed' },
  { name: 'Mitchell Hashimoto', url: 'https://mitchellh.com/feed.xml' },
  { name: 'Martin Fowler', url: 'https://martinfowler.com/feed.atom' },
  { name: 'Eugene Yan', url: 'https://eugeneyan.com/rss/' },
  { name: 'Hamel Husain', url: 'https://hamel.dev/index.xml' },
  { name: 'Sebastian Raschka', url: 'https://magazine.sebastianraschka.com/feed' },
  { name: 'Latent Space', url: 'https://www.latent.space/feed' },
];

const DEVTO_TAGS = ['ai', 'programming', 'devops'];
const DEVTO_MIN_REACTIONS = 40;
const BATCH_COUNT = 3;

const GH_TRENDING_FEEDS = [
  { lang: 'Python', slug: 'python' },
  { lang: 'JavaScript', slug: 'javascript' },
  { lang: 'AI / ML', slug: 'jupyter-notebook' },
  { lang: 'All Languages', slug: 'unknown' },
];

// --- Tiny RSS/Atom parser (regex-based; runs without DOMParser) ---
function decodeEntities(s) {
  if (!s) return '';
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&rsquo;/g, "'")
    .replace(/&lsquo;/g, "'")
    .replace(/&rdquo;/g, '"')
    .replace(/&ldquo;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/<[^>]+>/g, '')
    .trim();
}

function pickTag(block, name) {
  const re = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i');
  const m = block.match(re);
  return m ? decodeEntities(m[1]) : '';
}

// --- Description extraction: strip HTML, trim whitespace, truncate to ~40 words ---
function truncateWords(text, maxWords) {
  if (!text) return '';
  maxWords = maxWords || 40;
  // Strip all HTML tags first, then decode entities
  let plain = text
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&rsquo;/g, "'")
    .replace(/&lsquo;/g, "'")
    .replace(/&rdquo;/g, '"')
    .replace(/&ldquo;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  const words = plain.split(' ');
  if (words.length <= maxWords) return plain;
  // Try to break at a sentence boundary in the last ~10 words of the window
  let cut = maxWords;
  for (let i = maxWords - 1; i >= Math.max(1, maxWords - 12); i--) {
    if (/[.!?]$/.test(words[i]) && !/^(Mr|Mrs|Ms|Dr|Prof|vs|etc|st|Inc|Ltd)$/.test(words[i].replace(/[.!?]$/, ''))) {
      cut = i + 1;
      break;
    }
  }
  return words
    .slice(0, cut)
    .join(' ')
    .replace(/[,;:]$/, '');
}

// Boilerplate that some feeds (e.g. Lobsters) put in <description> instead of a summary
const JUNK_DESC_RE = /^(comments?|discuss|read more|continue reading\.*|\[link\])$/i;

function pickDescription(block) {
  // RSS <description>, Atom <summary> and <content>, plus content:encoded extension
  const raw = pickTag(block, 'description') || pickTag(block, 'summary') || pickTag(block, 'content') || pickTag(block, 'content:encoded') || '';
  const text = truncateWords(raw, 40);
  return JUNK_DESC_RE.test(text.trim()) ? '' : text;
}

function pickLink(block) {
  // Atom: <link href="..." rel="alternate"/> or just <link href="..."/>
  const atomAlt = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i);
  if (atomAlt) return atomAlt[1];
  const atomAny = block.match(/<link[^>]*href=["']([^"']+)["']/i);
  if (atomAny) return atomAny[1];
  // RSS: <link>url</link>
  const rss = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
  if (rss) return decodeEntities(rss[1]);
  return '';
}

function pickImage(block) {
  const candidates = [
    block.match(/<media:content[^>]*url=["'](https:\/\/[^"']+)["'][^>]*>/i),
    block.match(/<media:thumbnail[^>]*url=["'](https:\/\/[^"']+)["'][^>]*>/i),
    block.match(/<enclosure[^>]*type=["']image\/[^"']+["'][^>]*url=["'](https:\/\/[^"']+)["'][^>]*>/i),
    block.match(/<enclosure[^>]*url=["'](https:\/\/[^"']+)["'][^>]*type=["']image\/[^"']+["'][^>]*>/i),
    block.match(/<img[^>]*src=["'](https:\/\/[^"']+)["']/i),
  ];
  for (const m of candidates) {
    if (!m || !m[1]) continue;
    const url = m[1].replace(/&amp;/g, '&').trim();
    if (/\.(svg|ico)(\?|$)/i.test(url)) continue;
    if (/1x1|pixel|tracker|feedburner|doubleclick/i.test(url)) continue;
    return url;
  }
  return '';
}

function parseRSS(xml, sourceName, limit) {
  if (!xml) return [];
  const blockRe = /<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  const items = [];
  let m;
  while ((m = blockRe.exec(xml)) !== null && items.length < (limit || 50)) {
    const block = m[2];
    const title = pickTag(block, 'title');
    if (!title) continue;
    const url = pickLink(block);
    const date = pickTag(block, 'pubDate') || pickTag(block, 'published') || pickTag(block, 'updated') || pickTag(block, 'dc:date') || '';
    let author = pickTag(block, 'dc:creator') || pickTag(block, 'author') || '';
    // strip nested <name>/<email> markup that may have leaked
    author = author.replace(/\s+/g, ' ').slice(0, 80);
    const description = pickDescription(block);
    const image = pickImage(block);
    items.push({
      title,
      url,
      source: sourceName,
      author: author || '',
      date: date || null,
      description: description || undefined,
      image: image || undefined,
    });
  }
  return items;
}

// --- Upstream fetchers ---
async function fetchHN() {
  try {
    const res = await fetch('https://hacker-news.firebaseio.com/v0/topstories.json', { cf: { cacheTtl: 60 } });
    if (!res.ok) {
      console.log(`[hn] topstories http ${res.status}`);
      return [];
    }
    // Cap at 15 in Batch 0 (15 + 1 list + 7 RSS + 3 devto = 26 subrequests, well under 50 limit).
    const ids = (await res.json()).slice(0, 15);
    const items = await Promise.all(
      ids.map((id) =>
        fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, { cf: { cacheTtl: 300 } })
          .then((r) => r.json())
          .catch((e) => {
            console.log(`[hn] item ${id} err ${e.message}`);
            return null;
          }),
      ),
    );
    const filtered = items.filter((i) => i && i.url);
    console.log(`[hn] ids=${ids.length} fetched=${items.filter(Boolean).length} withUrl=${filtered.length}`);
    return filtered.map((i) => ({
      title: i.title,
      url: i.url || `https://news.ycombinator.com/item?id=${i.id}`,
      source: 'Hacker News',
      points: i.score || 0,
      comments: i.descendants || 0,
      author: i.by || '',
      hnId: i.id,
      date: i.time ? new Date(i.time * 1000).toISOString() : null,
    }));
  } catch (e) {
    console.log(`[hn] err ${e.message}`);
    return [];
  }
}

async function fetchDevTo() {
  const all = [];
  await Promise.all(
    DEVTO_TAGS.map(async (tag) => {
      try {
        // top=7: best of the week, so only posts that earned traction qualify
        const res = await fetch(`https://dev.to/api/articles?tag=${tag}&per_page=10&top=7`, { headers: BROWSER_HEADERS, cf: { cacheTtl: 600 } });
        if (!res.ok) {
          console.log(`[devto] tag=${tag} http ${res.status}`);
          return;
        }
        const data = (await res.json()).filter((a) => (a.positive_reactions_count || 0) >= DEVTO_MIN_REACTIONS);
        console.log(`[devto] tag=${tag} kept=${data.length}`);
        data.forEach((a) => {
          all.push({
            title: a.title,
            url: a.url,
            source: `Dev.to · #${(a.tag_list && a.tag_list[0]) || tag}`,
            points: a.positive_reactions_count || 0,
            comments: a.comments_count || 0,
            author: (a.user && a.user.name) || '',
            date: a.published_at,
            description: truncateWords(a.description || '', 40) || undefined,
          });
        });
      } catch (e) {
        console.log(`[devto] tag=${tag} err ${e.message}`);
      }
    }),
  );
  return all;
}

const SECURITY_SOURCES = [
  'CISA KEV',
  'GH Advisories',
  'Krebs on Security',
  'BleepingComputer',
  'The Hacker News (Sec)',
  'SANS ISC',
  'Schneier',
  'Trail of Bits',
  'Google Project Zero',
];

const AI_SOURCES = [
  'ArXiv AI',
  'Anthropic',
  'OpenAI',
  'Hugging Face',
  'Google AI',
  'Interconnects',
  'Eugene Yan',
  'Hamel Husain',
  'Sebastian Raschka',
  'Latent Space',
];

const INFRA_SOURCES = [
  'AWS Blog',
  'Cloudflare',
  'Fly.io',
  'Tailscale',
  'PlanetScale',
  'ClickHouse',
  'PostgreSQL News',
  'Oxide',
  'Antithesis',
  'Datadog Eng',
];

const TAG_RULES = [
  {
    tag: 'security',
    re: /\b(cve-\d{4}-\d+|ghsa-|zero[- ]day|0-day|vulnerability|vulnerabilities|exploit|exploited|rce|xss|sqli|sql injection|ssrf|csrf|malware|ransomware|phishing|breach|backdoor|supply[- ]chain|security advisory|out-of-bounds|privilege escalation|auth bypass|cryptograph|tls|ssl|ssh|firewall|patch tuesday)\b/i,
  },
  {
    tag: 'ai',
    re: /\b(ai|llm|llms|gpt|claude|gemini|openai|anthropic|deepmind|llama|mistral|transformer|diffusion|embedding|rag|fine[- ]tun|inference|gpu|cuda|agentic|mcp|neural|benchmark|weights|token|prompt|ml|machine learning|arxiv)\b/i,
  },
  {
    tag: 'infra',
    re: /\b(postgres|postgresql|mysql|sqlite|redis|clickhouse|kafka|kubernetes|k8s|docker|container|aws|gcp|azure|cloud|cloudflare|cdn|dns|bgp|tcp|http\/3|quic|grpc|database|replication|sharding|consensus|raft|observability|prometheus|terraform|linux|kernel|ebpf|wasm|distributed|latency|load balanc)\b/i,
  },
  {
    tag: 'eng',
    re: /\b(react|next\.?js|angular|vue|svelte|typescript|javascript|python|golang|\bgo\b|rust|java|spring|compiler|refactor|architecture|testing|debugging|performance|api|graphql|rest|git|github|ci\/cd|browser|css|html|frontend|backend|developer|programming|software|engineer|semver|open source)\b/i,
  },
];

function classifyTags(item) {
  const tags = new Set();
  const src = String(item.source || '');
  const hay = `${item.title || ''} ${item.description || ''}`;

  if (SECURITY_SOURCES.some((s) => src.includes(s))) tags.add('security');
  if (AI_SOURCES.some((s) => src.includes(s))) tags.add('ai');
  if (INFRA_SOURCES.some((s) => src.includes(s))) tags.add('infra');

  for (const rule of TAG_RULES) {
    if (rule.re.test(hay)) tags.add(rule.tag);
  }

  if (tags.size === 0) tags.add('general');
  return Array.from(tags);
}

function normalizeUrl(raw) {
  if (!raw) return '';
  try {
    const u = new URL(raw);
    u.hash = '';
    u.hostname = u.hostname.replace(/^www\./, '').toLowerCase();
    for (const k of Array.from(u.searchParams.keys())) {
      if (/^(utm_|ref$|ref_src$|source$|fbclid$|gclid$|mc_cid$|mc_eid$)/i.test(k)) {
        u.searchParams.delete(k);
      }
    }
    const qs = u.searchParams.toString();
    const path = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.protocol}//${u.hostname}${path}${qs ? '?' + qs : ''}`;
  } catch {
    return String(raw).trim().replace(/\/+$/, '');
  }
}

async function fetchCisaKev(statusMap) {
  const name = 'CISA KEV';
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetch('https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json', {
      headers: BROWSER_HEADERS,
      cf: { cacheTtl: 1800 },
    });
    if (!res.ok) {
      if (statusMap) statusMap[name] = { ok: false, status: res.status, parsed: 0, checkedAt };
      return [];
    }
    const data = await res.json();
    const vulns = (data.vulnerabilities || [])
      .slice()
      .sort((a, b) => String(b.dateAdded || '').localeCompare(String(a.dateAdded || '')))
      .slice(0, 20);
    if (statusMap) statusMap[name] = { ok: true, status: res.status, parsed: vulns.length, checkedAt };
    return vulns.map((v) => ({
      title: `${v.cveID}: ${v.vulnerabilityName}`,
      url: `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(v.cveID)}`,
      source: name,
      author: `${v.vendorProject || ''} ${v.product || ''}`.trim(),
      date: v.dateAdded ? `${v.dateAdded}T00:00:00.000Z` : null,
      description: truncateWords(v.shortDescription || '', 40) || undefined,
      tags: ['security'],
      severity: 'kev',
    }));
  } catch (e) {
    if (statusMap) statusMap[name] = { ok: false, status: 0, parsed: 0, error: e.message, checkedAt };
    return [];
  }
}

async function fetchGithubAdvisories(statusMap) {
  const name = 'GH Advisories';
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetch('https://api.github.com/advisories?type=reviewed&severity=critical&per_page=15', {
      headers: {
        'User-Agent': 'arvindc-doomscroll',
        Accept: 'application/vnd.github+json',
      },
      cf: { cacheTtl: 1800 },
    });
    if (!res.ok) {
      if (statusMap) statusMap[name] = { ok: false, status: res.status, parsed: 0, checkedAt };
      return [];
    }
    const data = await res.json();
    const list = Array.isArray(data) ? data : [];
    if (statusMap) statusMap[name] = { ok: true, status: res.status, parsed: list.length, checkedAt };
    return list.map((a) => {
      const id = a.cve_id || a.ghsa_id;
      const pkg = a.vulnerabilities && a.vulnerabilities[0] && a.vulnerabilities[0].package
        ? `${a.vulnerabilities[0].package.ecosystem}/${a.vulnerabilities[0].package.name}`
        : '';
      return {
        title: `${id}: ${a.summary}`,
        url: a.html_url,
        source: name,
        author: pkg,
        date: a.published_at || a.updated_at || null,
        description: truncateWords(a.description || '', 36) || undefined,
        tags: ['security'],
        severity: 'crit',
      };
    });
  } catch (e) {
    if (statusMap) statusMap[name] = { ok: false, status: 0, parsed: 0, error: e.message, checkedAt };
    return [];
  }
}

async function fetchRSSFeed(feed, statusMap) {
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetch(feed.url, { headers: BROWSER_HEADERS, cf: { cacheTtl: 600 } });
    if (!res.ok) {
      console.log(`[rss] ${feed.name} http ${res.status}`);
      if (statusMap) statusMap[feed.name] = { ok: false, status: res.status, parsed: 0, checkedAt };
      return [];
    }
    const xml = await res.text();
    const items = parseRSS(xml, feed.name, 50);
    console.log(`[rss] ${feed.name} xml=${xml.length}B parsed=${items.length}`);
    if (statusMap) statusMap[feed.name] = { ok: true, status: res.status, parsed: items.length, checkedAt };
    return items;
  } catch (e) {
    console.log(`[rss] ${feed.name} err ${e.message}`);
    if (statusMap) statusMap[feed.name] = { ok: false, status: 0, parsed: 0, error: e.message, checkedAt };
    return [];
  }
}

// --- Refresh logic: run one staggered batch, merge into existing blob, dedupe, prune, sort, write ---
async function refreshBlob(env, batchIndex) {
  const batch = typeof batchIndex === 'number'
    ? ((batchIndex % BATCH_COUNT) + BATCH_COUNT) % BATCH_COUNT
    : new Date().getUTCHours() % BATCH_COUNT;

  const [existing, prevStatus] = await Promise.all([
    env.FEEDS_KV.get(KV_KEY, 'json').catch(() => null),
    env.FEEDS_KV.get(STATUS_KV_KEY, 'json').catch(() => null),
  ]);
  const oldItems = (existing && existing.items) || [];
  const statusMap = Object.assign({}, (prevStatus && prevStatus.sources) || {});

  let tasks = [];
  if (batch === 0) {
    tasks = [fetchHN(), fetchDevTo(), ...BATCH_FAST_RSS.map((f) => fetchRSSFeed(f, statusMap))];
  } else if (batch === 1) {
    tasks = [
      fetchCisaKev(statusMap),
      fetchGithubAdvisories(statusMap),
      ...BATCH_ENGINEERING_RSS.map((f) => fetchRSSFeed(f, statusMap)),
    ];
  } else {
    tasks = [refreshTrending(env), ...BATCH_AI_AUTHORS_RSS.map((f) => fetchRSSFeed(f, statusMap))];
  }

  console.log(`[refresh] running batch=${batch}`);
  const groups = await Promise.all(tasks);
  const fresh = groups.flat();

  const byUrl = new Map();
  // seed with existing items so first-seen metadata wins
  for (const item of oldItems) {
    if (item && item.url) {
      const key = normalizeUrl(item.url);
      if (key && !byUrl.has(key)) byUrl.set(key, item);
    }
  }
  for (const item of fresh) {
    if (!item || !item.url) continue;
    const key = normalizeUrl(item.url);
    const prev = byUrl.get(key);
    if (prev) {
      // merge source label if a new feed picked it up
      if (prev.source && item.source && !prev.source.includes(item.source)) {
        prev.source = `${prev.source} · ${item.source}`;
      }
      // preserve existing description/image if the fresh item lacks one
      if (!item.description && prev.description) {
        item.description = prev.description;
      }
      if (!item.image && prev.image) {
        item.image = prev.image;
      }
      if (item.severity && !prev.severity) {
        prev.severity = item.severity;
      }
    } else {
      byUrl.set(key, item);
    }
  }

  const now = Date.now();
  let merged = Array.from(byUrl.values()).filter((it) => {
    if (!it.date) return false; // require a date so undated items don't fill the blob forever
    const t = new Date(it.date).getTime();
    if (isNaN(t)) return false;
    // retroactively evict low-traction Dev.to items admitted before the quality floor
    if (it.source && it.source.indexOf('Dev.to') === 0 && (it.points || 0) < DEVTO_MIN_REACTIONS) return false;
    if (it.source === 'ArXiv AI') return now - t <= ARXIV_MAX_AGE_MS;
    return now - t <= MAX_AGE_MS;
  });

  merged.sort((a, b) => new Date(b.date) - new Date(a.date));

  // Cap ArXiv AI so it doesn't crowd out engineering blogs
  let arxivCount = 0;
  merged = merged.filter((it) => {
    if (it.source === 'ArXiv AI') {
      arxivCount++;
      return arxivCount <= ARXIV_MAX_ITEMS;
    }
    return true;
  });

  if (merged.length > MAX_ITEMS) merged = merged.slice(0, MAX_ITEMS);

  const nowIso = new Date(now).toISOString();
  // Strip empty/boilerplate descriptions and attach multi-tag array
  const blob = {
    items: merged.map(function (it) {
      const tags = classifyTags(it);
      if (!it.description || JUNK_DESC_RE.test(it.description.trim())) {
        const { description, ...rest } = it;
        return { ...rest, tags };
      }
      return { ...it, tags };
    }),
    lastRefresh: nowIso,
  };
  const statusBlob = {
    lastRefresh: nowIso,
    lastBatch: batch,
    totalItems: blob.items.length,
    sources: statusMap,
  };
  await Promise.all([
    env.FEEDS_KV.put(KV_KEY, JSON.stringify(blob)),
    env.FEEDS_KV.put(STATUS_KV_KEY, JSON.stringify(statusBlob)),
  ]);
  return blob;
}

async function refreshTrending(env) {
  const existing = await env.FEEDS_KV.get(TRENDING_KV_KEY, 'json').catch(() => null);
  const byUrl = new Map();
  for (const r of (existing && existing.repos) || []) {
    if (r && r.url) byUrl.set(normalizeUrl(r.url), r);
  }

  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);

  await Promise.all(
    GH_TRENDING_FEEDS.map(async ({ lang, slug }) => {
      const url = `https://mshibanami.github.io/GitHubTrendingRSS/daily/${slug}.xml`;
      try {
        const res = await fetch(url, { headers: BROWSER_HEADERS, cf: { cacheTtl: 1800 } });
        if (!res.ok) return;
        const xml = await res.text();
        const items = parseRSS(xml, lang, 15);
        for (const it of items) {
          if (!it.url || !it.title) continue;
          const key = normalizeUrl(it.url);
          const prev = byUrl.get(key);
          if (prev) {
            prev.lastSeen = nowIso;
            if (!Array.isArray(prev.days)) prev.days = [today];
            else if (!prev.days.includes(today)) prev.days.push(today);
            if (!prev.description && it.description) prev.description = it.description;
          } else {
            byUrl.set(key, {
              url: it.url,
              name: it.title.replace(/^https?:\/\/github\.com\//, '').trim(),
              lang,
              description: it.description || undefined,
              firstSeen: nowIso,
              lastSeen: nowIso,
              days: [today],
            });
          }
        }
      } catch (e) {
        console.log(`[trending] ${lang} err ${e.message}`);
      }
    }),
  );

  const cutoff = Date.now() - TRENDING_MAX_AGE_MS;
  const repos = Array.from(byUrl.values())
    .filter((r) => r.lastSeen && new Date(r.lastSeen).getTime() >= cutoff)
    .sort((a, b) => new Date(b.lastSeen) - new Date(a.lastSeen) || new Date(b.firstSeen) - new Date(a.firstSeen));

  const blob = { repos, lastRefresh: nowIso };
  await env.FEEDS_KV.put(TRENDING_KV_KEY, JSON.stringify(blob));
  return blob;
}

async function handleTrending(request, env) {
  const headers = corsHeaders(request);
  let data = await env.FEEDS_KV.get(TRENDING_KV_KEY, 'json').catch(() => null);
  if (!data || !Array.isArray(data.repos) || data.repos.length === 0) {
    data = await refreshTrending(env).catch(() => ({ repos: [], lastRefresh: null }));
  }
  return new Response(JSON.stringify(data), {
    headers: {
      ...headers,
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=300',
    },
  });
}

async function handleHealth(request, env) {
  const headers = corsHeaders(request);
  const status = await env.FEEDS_KV.get(STATUS_KV_KEY, 'json').catch(() => null);
  return new Response(JSON.stringify(status || { sources: {}, totalItems: 0 }), {
    headers: { ...headers, 'Content-Type': 'application/json' },
  });
}

async function handleAggregated(request, env, ctx) {
  const headers = corsHeaders(request);
  if (!env || !env.FEEDS_KV) {
    return new Response(JSON.stringify({ error: 'FEEDS_KV binding missing' }), {
      status: 500,
      headers: { ...headers, 'Content-Type': 'application/json' },
    });
  }

  const existing = await env.FEEDS_KV.get(KV_KEY, 'json').catch(() => null);
  const stale = !existing || !existing.lastRefresh || Date.now() - new Date(existing.lastRefresh).getTime() > REFRESH_INTERVAL_MS;

  if (stale) {
    if (!existing) {
      // Nothing cached yet → do an inline refresh so the first visitor sees something.
      const blob = await refreshBlob(env).catch(() => ({ items: [], lastRefresh: null }));
      return new Response(JSON.stringify(blob), {
        headers: { ...headers, 'Content-Type': 'application/json', 'X-Refresh': 'inline' },
      });
    }
    // Otherwise serve the stale blob and refresh in the background.
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(refreshBlob(env).catch(() => null));
    }
  }

  const body = existing || { items: [], lastRefresh: null };
  return new Response(JSON.stringify(body), {
    headers: {
      ...headers,
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=60',
      'X-Refresh': stale ? 'background' : 'fresh',
    },
  });
}

// =========================================================================
// Existing proxy endpoint (?url=...)
// =========================================================================

async function handleProxy(request) {
  const headers = corsHeaders(request);
  const url = new URL(request.url);
  const rssUrl = url.searchParams.get('url');

  if (!rssUrl || (!rssUrl.startsWith('http://') && !rssUrl.startsWith('https://'))) {
    return new Response(JSON.stringify({ error: 'Missing or invalid ?url= parameter' }), {
      status: 400,
      headers: { ...headers, 'Content-Type': 'application/json' },
    });
  }

  const parsed = new URL(rssUrl);
  if (
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname.startsWith('192.168.') ||
    parsed.hostname.startsWith('10.') ||
    parsed.hostname.startsWith('172.16.')
  ) {
    return new Response(JSON.stringify({ error: 'Internal URLs are not allowed' }), {
      status: 403,
      headers: { ...headers, 'Content-Type': 'application/json' },
    });
  }

  const cache = caches.default;
  const cacheKey = new Request(rssUrl, { method: 'GET' });
  const cached = await cache.match(cacheKey);
  if (cached) {
    return new Response(cached.body, {
      headers: {
        ...headers,
        'Content-Type': cached.headers.get('Content-Type') || 'application/xml',
        'X-Cache': 'HIT',
      },
    });
  }

  try {
    const response = await fetch(rssUrl, {
      headers: BROWSER_HEADERS,
      cf: { cacheTtl: 300 },
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      return new Response(
        JSON.stringify({
          error: `Upstream returned ${response.status}`,
          detail: errBody.slice(0, 200),
        }),
        {
          status: response.status,
          headers: { ...headers, 'Content-Type': 'application/json' },
        },
      );
    }

    const body = await response.text();
    const contentType = response.headers.get('Content-Type') || 'application/xml';

    const cacheRes = new Response(body, {
      headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=300' },
    });
    await cache.put(cacheKey, cacheRes);

    return new Response(body, {
      headers: {
        ...headers,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=300',
        'X-Cache': 'MISS',
      },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 502,
      headers: { ...headers, 'Content-Type': 'application/json' },
    });
  }
}

export { classifyTags };

export default {
  async scheduled(event, env, ctx) {
    const batch = new Date(event.scheduledTime).getUTCHours() % BATCH_COUNT;
    ctx.waitUntil(refreshBlob(env, batch).catch((e) => console.log(`[cron] ${e.message}`)));
  },

  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders(request) });
    }

    const url = new URL(request.url);
    if (url.pathname === '/aggregated') {
      return handleAggregated(request, env, ctx);
    }
    if (url.pathname === '/health') {
      return handleHealth(request, env);
    }
    if (url.pathname === '/trending') {
      return handleTrending(request, env);
    }
    return handleProxy(request);
  },
};
