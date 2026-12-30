// Local mock of the admin API for the list, use case and dashboard filters (no database). It records queries for the checks.
const http = require('http');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = `${b64({ alg: 'none' })}.${b64({ sub: 1, type: 'admin' })}.sig`;
const me = { id: 1, firstname: 'Real', lastname: 'Admin', email: 'admin@x.com', roles: ['admin'] };
const PAIRS = [
  { id: 'p1', source: 'xero', destination: 'qbo', displayName: 'Xero to QBO Alpha', isActive: true },
  { id: 'p2', source: 'myob', destination: 'qbo', displayName: 'MYOB to QBO Beta', isActive: true },
  { id: 'p3', source: 'zoho', destination: 'qbo', displayName: 'Zoho to QBO Gamma', isActive: true },
];
const GROUPS = {
  running: ['SUBMITTING', 'QUEUED', 'RUNNING'], partial_success: ['PARTIAL_SUCCESS'], completed_only: ['COMPLETED', 'UNDER_REVIEW'], failed: ['FAILED', 'CANCELLED'],
  draft: ['DRAFT', 'PAYMENT_PENDING', 'DATA_COUNT_READY'],
};
GROUPS.migrations = [...GROUPS.running, ...GROUPS.partial_success, ...GROUPS.completed_only, ...GROUPS.failed];
const MIGS = ['RUNNING', 'PARTIAL_SUCCESS', 'COMPLETED', 'FAILED', 'DRAFT', 'PAYMENT_PENDING', 'DATA_COUNT_READY'].map((status, i) => ({
  id: `1000000${i}`, status, progress: 50, startedAt: null, completedAt: null, createdAt: '2026-10-30T10:00:00Z', isQaPassed: null, migrationPair: PAIRS[0], user: null,
  customer: { name: `Cust ${status}`, email: `c${i}@c.com` }, runner: { type: 'CUSTOMER', id: null, name: 'Customer', email: null, role: null, removed: false }, orderSource: 'MIGRATION_HUB', plan: { name: 'Basic' }, karbonWorkItem: null,
}));
const stat = (pair, decision, techStatus) => ({ id: `s${pair.id}`, pairId: pair.id, decision, techStatus, solution: null, decidedAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00.000Z', pair: { id: pair.id, displayName: pair.displayName } });
const UC = [
  { title: 'Case open', st: [stat(PAIRS[0], 'ToBeHandled', 'NotImplemented'), stat(PAIRS[1], 'ToBeHandled', 'Implemented')] },
  { title: 'Case done', st: [stat(PAIRS[0], 'ToBeHandled', 'Implemented')] },
  { title: 'Case not applicable', st: [stat(PAIRS[0], 'NotApplicable', null)] },
  { title: 'Case unattached', st: [] },
].map((u, i) => ({ id: `u${i}`, title: u.title, st: u.st, scope: 'Universal', transactionType: null, function: null, fieldName: null, solution: 'Do it', deletedAt: null, createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z', sourceCount: 0, origin: { kind: 'Manual', pair: null, errorPairs: [] } }));
const row = (p, total, completed, processingMinutes) => ({ ...p, total, completed, inProgress: 0, pending: total - completed, failed: 0, successRate: total ? Math.round((completed / total) * 1000) / 10 : 0, isMaintenance: false, avgDurationMinutes: 0, turnaroundMinutes: processingMinutes, processingMinutes });
let calls = []; let failPairs = false;
const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); res.end(JSON.stringify(body)); };
http.createServer((req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  const url = new URL(req.url, 'http://x'); const path = url.pathname.replace(/^\/api(\/v1)?/, ''); const q = Object.fromEntries(url.searchParams);
  if (path === '/__calls') { const c = calls; calls = []; return send(res, 200, c); }
  if (path === '/__fail') { failPairs = q.on === '1'; return send(res, 200, {}); }
  calls.push({ path, q });
  if (req.method === 'POST' && /login|auth/.test(path)) return send(res, 200, { success: true, accessToken: token, refreshToken: 'r', data: { accessToken: token, refreshToken: 'r', user: me } });
  if (path === '/admin') return send(res, 200, { success: true, data: me, ...me });
  if (path === '/admin/analytics/pairs') {
    if (failPairs) return send(res, 500, { message: 'down' });
    // Dates change the numbers, so a check can tell the filter reached the server.
    const all = q.from ? [row(PAIRS[0], 4, 3, 12), row(PAIRS[1], 0, 0, null), row(PAIRS[2], 0, 0, null)] : [row(PAIRS[0], 10, 5, 30), row(PAIRS[1], 4, 4, 0), row(PAIRS[2], 0, 0, null)];
    return send(res, 200, { pairs: q.pairId ? all.filter((p) => p.id === q.pairId) : all });
  }
  if (path === '/admin/analytics/outcomes') return send(res, 200, { completed: 9, inProgress: 0, pending: 5, failed: 0, total: 14, successRate: 64.3, byPair: PAIRS.map((p, i) => ({ ...p, completed: 5 - i, successRate: 50 })) });
  if (path === '/activities') return send(res, 200, { data: [], total: 0 });
  if (path === '/admin/analytics/activity') return send(res, 200, { items: [] });
  if (path === '/admin/migrations') {
    const data = MIGS.filter((m) => (!q.group || GROUPS[q.group]?.includes(m.status)) && (!q.search || m.id.includes(q.search)));
    return send(res, 200, { data, total: data.length, skip: 0, take: 20 });
  }
  if (/pair/.test(path) && !/library/.test(path)) return send(res, 200, PAIRS);
  if (/operator/.test(path)) return send(res, 200, []);
  const put = req.method === 'PUT' && path.match(/^\/use-cases\/library\/(\w+)\/pairs\/(\w+)\/(decision|tech)$/);
  if (put) {
    let raw = ''; req.on('data', (d) => (raw += d)); req.on('end', () => {
      const b = JSON.parse(raw); const s = UC.find((u) => u.id === put[1]).st.find((x) => x.pairId === put[2]);
      if (b.expectedUpdatedAt !== s.updatedAt) return send(res, 409, { message: 'Changed by someone else' });
      if (put[3] === 'tech' && s.decision !== 'ToBeHandled') return send(res, 422, { message: 'Tech status needs To be handled' });
      if (put[3] === 'decision') { s.techStatus = b.decision === 'ToBeHandled' ? s.techStatus ?? 'NotImplemented' : null; s.decision = b.decision; } else s.techStatus = b.techStatus;
      s.updatedAt = new Date(Date.parse(s.updatedAt) + 1000).toISOString();
      send(res, 200, { result: 'updated', status: s });
    });
    return;
  }
  if (path === '/use-cases/library/meta') return send(res, 200, { transactionTypes: [], fields: {} });
  if (path === '/use-cases/library') {
    const of = (u) => u.st.find((s) => s.pairId === q.pairId);
    const items = UC.filter((u) => !q.pairId || (of(u) && (!q.handled || of(u).techStatus === (q.handled === 'yes' ? 'Implemented' : 'NotImplemented')))).map(({ st, ...u }) => ({ ...u, pairs: q.pairId ? [] : st, pairStatus: q.pairId ? st.find((s) => s.pairId === q.pairId) : null }));
    return send(res, 200, { items, total: items.length, page: 1, pageSize: 50, coverage: q.pairId ? { total: 3, notApplicable: 1, toBeHandled: 2, notImplemented: 1, implemented: 1 } : { total: 4, attached: 3, unattached: 1 } });
  }
  return send(res, 200, []);
}).listen(Number(process.env.MOCK_PORT || 19012), '127.0.0.1');
