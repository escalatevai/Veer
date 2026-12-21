const BASE = process.env.BASE ?? 'http://localhost:8788';
let cookie = '';

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map(s => s.split(';')[0]).join('; ');
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

(async () => {
  // 1. Sign up (first user bootstraps)
  const email = `scrapetest${Date.now()}@example.my`;
  const pw = 'correct horse battery';
  let r = await call('POST', '/api/auth/signup', { email, password: pw, name: 'Test', workspace: 'Scrape Test', accept_terms: true });
  console.log('signup status:', r.status, r.data);
  if (r.status !== 201) {
    console.error('Signup failed');
    process.exit(1);
  }

  // 2. Scrape a public URL
  const url = 'https://example.com';
  r = await call('POST', '/api/articles/scrape', { url });
  console.log('scrape status:', r.status, r.data);
  if (r.status !== 201 && r.status !== 200) {
    console.error('Scrape failed');
    process.exit(1);
  }
  const articleId = r.data.id;
  console.log('article id:', articleId);

  // 3. Check articles list
  r = await call('GET', '/api/articles');
  const articles = r.data.rows || r.data.articles || (Array.isArray(r.data) ? r.data : []);
  console.log('articles count:', Array.isArray(articles) ? articles.length : articles);
  const found = Array.isArray(articles) ? articles.some(a => a.id === articleId) : false;
  console.log('article row found in list:', found);
  if (!found) { console.error('Scraped article not found in list'); process.exit(1); }

  // 4. Check audit log
  r = await call('GET', '/api/audit?limit=200');
  const entries = r.data.entries || (Array.isArray(r.data) ? r.data : []);
  console.log('audit entries:', Array.isArray(entries) ? entries.length : entries);
  const auditFound = Array.isArray(entries) ? entries.some(e => e.action === 'article.scraped') : false;
  console.log('audit entry article.scraped found:', auditFound);
  if (!auditFound) { console.error('Audit entry article.scraped not found'); process.exit(1); }

  console.log('All scrape checks passed');
  process.exit(0);
})();