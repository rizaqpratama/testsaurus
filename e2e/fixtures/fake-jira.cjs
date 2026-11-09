// Jira Server/Data Center (REST v2) fixture for the isolated E2E stack.
// E2E-123 stays a fixed read-only issue for generation tests. Journeys that
// need mutable state register their own issue through /__control/issues and are
// isolated by issue key. Routes the fixture does not implement fail loudly.
const http = require('node:http');

const ORIGIN = 'http://fake-jira:3901';
const acceptanceCriteria = [
  'Given an eligible customer has a basket',
  'When the customer confirms checkout',
  'Then the order is accepted and its status is confirmed',
].join('\n');

const issues = new Map(); // key -> issue state
let nextId = 10000;

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

function readRaw(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

function parseJson(buffer) {
  if (!buffer.length) return undefined;
  try {
    return JSON.parse(buffer.toString('utf8'));
  } catch {
    return undefined;
  }
}

// First file part of a multipart/form-data body, parsed on raw bytes so binary
// attachments are stored and returned exactly.
function parseMultipartFile(buffer, contentType) {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!boundaryMatch) return null;
  const boundary = Buffer.from(`--${boundaryMatch[1] ?? boundaryMatch[2]}`);
  let start = buffer.indexOf(boundary);
  while (start !== -1) {
    const headerStart = start + boundary.length + 2; // skip CRLF after boundary
    const headerEnd = buffer.indexOf('\r\n\r\n', headerStart);
    if (headerEnd === -1) return null;
    const headers = buffer.subarray(headerStart, headerEnd).toString('utf8');
    const next = buffer.indexOf(boundary, headerEnd + 4);
    if (next === -1) return null;
    const filename = /filename="([^"]*)"/i.exec(headers);
    if (filename) {
      return {
        filename: filename[1],
        mimeType: /content-type:\s*([^\r\n]+)/i.exec(headers)?.[1]?.trim() ?? 'application/octet-stream',
        bytes: buffer.subarray(headerEnd + 4, next - 2), // drop CRLF before next boundary
      };
    }
    start = next;
  }
  return null;
}

function takeRule(issue, op, filename) {
  const index = issue.rules.findIndex((rule) => rule.op === op && (!rule.filename || rule.filename === filename));
  if (index === -1) return null;
  const rule = issue.rules[index];
  if (rule.times !== undefined && --rule.times <= 0) issue.rules.splice(index, 1);
  return rule;
}

function newIssue(body) {
  return {
    key: body.key,
    summary: body.summary ?? 'Fixture issue',
    description: body.description ?? '',
    subtasks: body.subtasks ?? [],
    comments: new Map(),
    attachments: new Map(),
    rules: [],
    requests: [],
  };
}

function commentPayload(comment) {
  return { id: comment.id, body: comment.body, created: comment.created, updated: comment.updated };
}

function attachmentPayload(attachment) {
  return {
    id: attachment.id,
    filename: attachment.filename,
    mimeType: attachment.mimeType,
    size: attachment.bytes.length,
    content: `${ORIGIN}/secure/attachment/${attachment.id}/${encodeURIComponent(attachment.filename)}`,
  };
}

function issuePayload(issue) {
  return {
    key: issue.key,
    fields: {
      summary: issue.summary,
      description: issue.description,
      subtasks: issue.subtasks.map((sub) => ({ id: sub.id, key: sub.key })),
      comment: { comments: [...issue.comments.values()].map(commentPayload) },
      attachment: [...issue.attachments.values()].map(attachmentPayload),
    },
  };
}

async function handleControl(req, res, url) {
  const raw = await readRaw(req);
  const body = parseJson(raw);
  const path = url.pathname.replace(/^\/__control/, '');

  if (req.method === 'POST' && path === '/issues') {
    issues.set(body.key, newIssue(body));
    return json(res, 200, { ok: true });
  }
  const match = /^\/issues\/([^/]+)(\/.*)?$/.exec(path);
  const issue = match ? issues.get(decodeURIComponent(match[1])) : null;
  if (!match) return json(res, 404, { error: `Unknown control route ${req.method} ${path}` });
  if (!issue) return json(res, 404, { error: 'Unknown fixture issue; register it with POST /__control/issues' });
  const sub = match[2] ?? '';

  if (req.method === 'DELETE' && sub === '') {
    issues.delete(issue.key);
    return json(res, 200, { ok: true });
  }
  if (req.method === 'GET' && sub === '') {
    return json(res, 200, {
      ...issuePayload(issue),
      attachmentContent: Object.fromEntries(
        [...issue.attachments.values()].map((a) => [a.id, { filename: a.filename, base64: a.bytes.toString('base64') }]),
      ),
    });
  }
  if (req.method === 'GET' && sub === '/requests') return json(res, 200, issue.requests);
  if (req.method === 'DELETE' && sub === '/requests') {
    issue.requests.length = 0;
    return json(res, 200, { ok: true });
  }
  if (req.method === 'POST' && sub === '/rules') {
    issue.rules.push({ op: body.op, status: body.status ?? 500, message: body.message ?? 'fixture rejection', times: body.times, filename: body.filename });
    return json(res, 200, { ok: true });
  }
  if (req.method === 'DELETE' && sub === '/rules') {
    issue.rules.length = 0;
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { error: `Unknown control route ${req.method} ${path}` });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', ORIGIN);
  if (url.pathname === '/health') {
    res.writeHead(200);
    res.end('ok');
    return;
  }
  if (url.pathname.startsWith('/__control/')) return handleControl(req, res, url);

  if (/^\/rest\/api\/2\/issue\/E2E-123(?:\?|$)/.test(req.url || '')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ key: 'E2E-123', fields: { summary: 'Accept eligible checkout orders', description: acceptanceCriteria, subtasks: [] } }));
    return;
  }

  const raw = await readRaw(req);
  const segments = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);

  // Stored attachment bytes carry no auth in this fixture (signed URL stand-in).
  if (req.method === 'GET' && segments[0] === 'secure' && segments[1] === 'attachment') {
    for (const issue of issues.values()) {
      const attachment = issue.attachments.get(segments[2]);
      if (attachment) {
        res.writeHead(200, { 'content-type': attachment.mimeType });
        res.end(attachment.bytes);
        return;
      }
    }
    return json(res, 404, { errorMessages: ['Attachment not found'] });
  }

  if (segments[0] !== 'rest' || segments[1] !== 'api' || segments[2] !== '2') {
    return json(res, 404, { errorMessages: [`Fixture does not implement ${req.method} ${url.pathname}`] });
  }

  const authorized = /^Bearer \S+$/.test(req.headers.authorization || '');
  const rest = segments.slice(3);

  // DELETE /rest/api/2/attachment/{id}: harness cleanup of test-created uploads.
  if (rest[0] === 'attachment' && rest[1] && req.method === 'DELETE') {
    for (const issue of issues.values()) {
      if (issue.attachments.delete(rest[1])) {
        issue.requests.push({ method: 'DELETE', path: url.pathname, authorized });
        res.writeHead(204);
        res.end();
        return;
      }
    }
    return json(res, 404, { errorMessages: ['Attachment not found'] });
  }

  if (rest[0] !== 'issue' || !rest[1]) {
    return json(res, 404, { errorMessages: [`Fixture does not implement ${req.method} ${url.pathname}`] });
  }
  const issue = issues.get(rest[1]);
  if (!issue) return json(res, 404, { errorMessages: ['Issue Does Not Exist'] });

  const record = (extra = {}) => {
    issue.requests.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), authorized, ...extra });
  };
  const reject = (op, filename) => {
    const rule = takeRule(issue, op, filename);
    if (!rule) return false;
    record({ rejected: rule.status, filename });
    json(res, rule.status, { errorMessages: [rule.message] });
    return true;
  };
  if (!authorized) {
    record({ rejected: 401 });
    return json(res, 401, { errorMessages: ['You are not authenticated.'] });
  }

  const tail = rest.slice(2).join('/');
  if (req.method === 'GET' && tail === '') {
    if (reject('fetch')) return;
    record();
    return json(res, 200, issuePayload(issue));
  }
  if (req.method === 'POST' && tail === 'comment') {
    if (reject('comment')) return;
    const body = parseJson(raw);
    const now = new Date().toISOString();
    const comment = { id: String(nextId++), body: body?.body, created: now, updated: now };
    issue.comments.set(comment.id, comment);
    record({ body });
    return json(res, 201, commentPayload(comment));
  }
  if (req.method === 'GET' && tail === 'comment') {
    record();
    return json(res, 200, { comments: [...issue.comments.values()].map(commentPayload) });
  }
  if (rest[2] === 'comment' && rest[3]) {
    const comment = issue.comments.get(rest[3]);
    if (req.method === 'PUT') {
      if (reject('comment-update')) return;
      const body = parseJson(raw);
      record({ body });
      if (!comment) return json(res, 404, { errorMessages: ['Comment does not exist'] });
      comment.body = body?.body;
      comment.updated = new Date().toISOString();
      return json(res, 200, commentPayload(comment));
    }
    if (req.method === 'DELETE') {
      record();
      if (!issue.comments.delete(rest[3])) return json(res, 404, { errorMessages: ['Comment does not exist'] });
      res.writeHead(204);
      res.end();
      return;
    }
  }
  if (req.method === 'POST' && tail === 'attachments') {
    const file = parseMultipartFile(raw, req.headers['content-type']);
    if (!file) {
      record({ rejected: 400 });
      return json(res, 400, { errorMessages: ['Expected a multipart file part'] });
    }
    if (reject('attachment', file.filename)) return;
    if (req.headers['x-atlassian-token'] !== 'no-check') {
      record({ rejected: 403, filename: file.filename });
      return json(res, 403, { errorMessages: ['XSRF check failed'] });
    }
    const attachment = { id: String(nextId++), ...file };
    issue.attachments.set(attachment.id, attachment);
    record({ filename: file.filename, size: file.bytes.length });
    return json(res, 200, [attachmentPayload(attachment)]);
  }

  record({ rejected: 'unexpected-route' });
  return json(res, 404, { errorMessages: [`Fixture does not implement ${req.method} ${url.pathname}`] });
}).listen(3901, '0.0.0.0');
