const http = require('node:http');

// Minimal deterministic Cucumber Studio boundary used by the isolated E2E
// compose stack. Imports carry their versioned source records in the test;
// this endpoint supplies only the tag-hydration query used by the real adapter.
const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200);
    res.end('ok');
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
