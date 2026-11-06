const http = require('node:http');

// Deterministic remote source boundary; all catalog writes still use the real API.
const folders = [
  { id: 'checkout', type: 'folders', attributes: { name: 'Checkout', 'parent-id': null } },
  { id: 'payments', type: 'folders', attributes: { name: 'Payments', 'parent-id': 'checkout' } },
];
const scenarios = [
  { id: 'browser-payment-v1', type: 'scenarios', attributes: { name: 'Imported browser payment', 'folder-id': 'payments', steps: [
    { keyword: 'Given', value: 'an eligible checkout customer' }, { keyword: 'When', value: 'the customer pays by card' }, { keyword: 'Then', value: 'the payment is accepted' },
  ] } },
  { id: 'browser-refund-v1', type: 'scenarios', attributes: { name: 'Imported browser refund', 'folder-id': 'payments', steps: [
    { keyword: 'Given', value: 'a captured payment' }, { keyword: 'When', value: 'the customer requests a refund' }, { keyword: 'Then', value: 'the refund is recorded' },
  ] } },
];
const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200);
    res.end('ok');
    return;
  }

  const url = new URL(req.url, 'http://fake-cucumber:3903');
  if (url.pathname.startsWith('/api/projects/e2e-browser-v1/')) {
    let data = [];
    if (url.pathname.endsWith('/folders')) data = folders;
    else if (url.pathname.endsWith('/children')) {
      const parent = url.pathname.split('/').at(-2);
      data = folders.filter(folder => folder.attributes['parent-id'] === parent);
    } else if (url.pathname.includes('/scenarios')) data = scenarios;
    res.writeHead(200, { 'content-type': 'application/vnd.api+json' });
    res.end(JSON.stringify({ data, included: folders, meta: { 'total-count': data.length } }));
    return;
  }

  if ((req.url || '').startsWith('/api/projects/') && (req.url || '').includes('/scenarios')) {
    res.writeHead(200, { 'content-type': 'application/vnd.api+json' });
    res.end(JSON.stringify({ data: [], included: [], meta: { 'total-count': 0 } }));
    return;
  }

  res.writeHead(404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: 'No deterministic fixture for this route' }));
});

server.listen(3903, '0.0.0.0');
