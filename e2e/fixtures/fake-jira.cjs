const http = require('node:http');

const acceptanceCriteria = [
  'Given an eligible customer has a basket',
  'When the customer confirms checkout',
  'Then the order is accepted and its status is confirmed',
].join('\n');

http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200);
    res.end('ok');
    return;
  }
  if (/^\/rest\/api\/2\/issue\/E2E-123(?:\?|$)/.test(req.url || '')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ key: 'E2E-123', fields: { summary: 'Accept eligible checkout orders', description: acceptanceCriteria, subtasks: [] } }));
    return;
  }
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: 'Deterministic E2E issue not found' }));
}).listen(3901, '0.0.0.0');
