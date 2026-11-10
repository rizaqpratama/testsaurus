// Stateful GitHub REST fixture for the isolated E2E stack. It implements only the
// contracts Testsaurus exercises, never executes workflows (tests drive result
// ingestion through the production endpoint), and fails any other route loudly.
const http = require('node:http');

const SENTINEL_TOKEN = 'e2e-fixture-github-token';
const repos = new Map(); // "owner/repo" -> repo state
let nextRunId = 9000;
let nextCheckRunId = 5000;

function key(owner, repo) {
  return `${owner}/${repo}`.toLowerCase();
}

function repoState(owner, repo) {
  return repos.get(key(owner, repo)) ?? null;
}

function newRepo({ owner, repo, defaultBranch = 'main', branches, workflows = [] }) {
  return {
    owner,
    repo,
    defaultBranch,
    branches: (branches ?? [defaultBranch]).map((name) => ({ name, sha: shaFor(owner, repo, name) })),
    workflows,
    runs: new Map(),
    checkRuns: new Map(),
    rules: [],
    requests: [],
  };
}

function shaFor(owner, repo, ref) {
  let hash = 0;
  const text = `${owner}/${repo}@${ref}`;
  for (let i = 0; i < text.length; i += 1) hash = (Math.imul(31, hash) + text.charCodeAt(i)) | 0;
  return Math.abs(hash).toString(16).padStart(8, '0').repeat(5).slice(0, 40);
}

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve(undefined);
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(raw);
      }
    });
  });
}

// Rejections are consumed in order; `times` omitted means until cleared.
function takeRule(state, op) {
  const index = state.rules.findIndex((rule) => rule.op === op);
  if (index === -1) return null;
  const rule = state.rules[index];
  if (rule.times !== undefined && --rule.times <= 0) state.rules.splice(index, 1);
  return rule;
}

function runPayload(state, run) {
  return {
    id: run.id,
    run_attempt: run.attempt,
    status: run.status,
    conclusion: run.conclusion,
    event: run.event,
    head_branch: run.branch,
    display_title: run.displayTitle,
    name: run.displayTitle,
    created_at: run.createdAt,
    run_started_at: run.attemptStartedAt[run.attempt] ?? run.createdAt,
    html_url: `https://github.com/${state.owner}/${state.repo}/actions/runs/${run.id}`,
  };
}

async function handleControl(req, res, url) {
  const body = await readBody(req);
  const owner = url.searchParams.get('owner') ?? body?.owner;
  const repo = url.searchParams.get('repo') ?? body?.repo;
  const path = url.pathname.replace(/^\/__control/, '');

  if (req.method === 'POST' && path === '/repos') {
    repos.set(key(body.owner, body.repo), newRepo(body));
    return json(res, 200, { ok: true });
  }
  if (req.method === 'DELETE' && path === '/repos') {
    repos.delete(key(owner, repo));
    return json(res, 200, { ok: true });
  }
  const state = owner && repo ? repoState(owner, repo) : null;
  if (!state) return json(res, 404, { error: 'Unknown fixture repo; register it with POST /__control/repos' });

  if (req.method === 'GET' && path === '/requests') return json(res, 200, state.requests);
  if (req.method === 'DELETE' && path === '/requests') {
    state.requests.length = 0;
    return json(res, 200, { ok: true });
  }
  if (req.method === 'GET' && path === '/runs') {
    return json(res, 200, [...state.runs.values()].map((run) => ({ ...runPayload(state, run), inputs: run.inputs })));
  }
  if (req.method === 'POST' && path === '/rules') {
    state.rules.push({ op: body.op, status: body.status ?? 500, message: body.message ?? 'fixture rejection', times: body.times });
    return json(res, 200, { ok: true });
  }
  if (req.method === 'DELETE' && path === '/rules') {
    state.rules.length = 0;
    return json(res, 200, { ok: true });
  }
  if (req.method === 'POST' && path === '/unrelated-run') {
    const id = nextRunId++;
    const now = new Date().toISOString();
    state.runs.set(String(id), {
      id,
      attempt: 1,
      attemptStartedAt: { 1: now },
      status: 'in_progress',
      conclusion: null,
      event: 'workflow_dispatch',
      branch: body.branch ?? state.defaultBranch,
      workflowPath: body.workflowPath,
      displayTitle: body.displayTitle ?? 'Unrelated run',
      createdAt: now,
      inputs: {},
      cancelRequested: false,
    });
    return json(res, 200, { id });
  }
  const runMatch = /^\/runs\/(\d+)\/state$/.exec(path);
  if (req.method === 'POST' && runMatch) {
    const run = state.runs.get(runMatch[1]);
    if (!run) return json(res, 404, { error: 'Unknown run' });
    run.status = body.status ?? run.status;
    run.conclusion = body.conclusion === undefined ? run.conclusion : body.conclusion;
    return json(res, 200, runPayload(state, run));
  }
  return json(res, 404, { error: `Unknown control route ${req.method} ${path}` });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://fake-github');
  if (url.pathname === '/health') {
    res.writeHead(200);
    res.end('ok');
    return;
  }
  if (url.pathname.startsWith('/__control/')) return handleControl(req, res, url);

  const body = await readBody(req);
  // The request log keeps whether the sentinel was presented, never the header.
  const authorized = req.headers.authorization === `Bearer ${SENTINEL_TOKEN}`;
  const segments = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);

  const owner = segments[0] === 'repos' ? segments[1] : segments[0] === 'orgs' ? segments[1] : undefined;
  const repo = segments[0] === 'repos' ? segments[2] : undefined;
  const state = owner && repo ? repoState(owner, repo) : null;
  const record = (extra = {}) => {
    state?.requests.push({
      method: req.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      authorized,
      body,
      ...extra,
    });
  };

  if (!authorized) {
    record({ rejected: 'unauthorized' });
    return json(res, 401, { message: 'Bad credentials' });
  }

  if (req.method === 'GET' && (url.pathname === '/user/repos' || (segments[0] === 'orgs' && segments[2] === 'repos'))) {
    // A 'repos' rule on any of the owner's fixture repos fails the listing, like a provider outage would.
    const owned = [...repos.values()].find((entry) => segments[0] === 'orgs' && entry.owner.toLowerCase() === segments[1].toLowerCase());
    const rule = owned ? takeRule(owned, 'repos') : null;
    if (rule) return json(res, rule.status, { message: rule.message });
    const list = [...repos.values()]
      .filter((entry) => segments[0] !== 'orgs' || entry.owner.toLowerCase() === segments[1].toLowerCase())
      .map((entry) => ({ name: entry.repo, full_name: `${entry.owner}/${entry.repo}`, owner: { login: entry.owner }, private: true }));
    return json(res, 200, list);
  }

  if (segments[0] !== 'repos' || !state) {
    return json(res, 404, { message: `Fixture has no route or repo for ${req.method} ${url.pathname}` });
  }

  const rest = segments.slice(3);
  const joined = rest.join('/');

  if (req.method === 'GET' && rest.length === 0) {
    record();
    return json(res, 200, { name: state.repo, full_name: `${state.owner}/${state.repo}`, default_branch: state.defaultBranch });
  }
  if (req.method === 'GET' && joined === 'branches') {
    record();
    const page = Number(url.searchParams.get('page') ?? '1');
    return json(res, 200, page > 1 ? [] : state.branches.map((branch) => ({ name: branch.name, commit: { sha: branch.sha } })));
  }
  if (req.method === 'GET' && rest[0] === 'commits' && rest.length === 2) {
    record();
    const branch = state.branches.find((entry) => entry.name === rest[1]);
    return branch ? json(res, 200, { sha: branch.sha }) : json(res, 404, { message: 'No commit found for ref' });
  }
  if (req.method === 'GET' && rest[0] === 'git' && rest[1] === 'trees') {
    record();
    return json(res, 200, { tree: [] });
  }
  if (req.method === 'GET' && joined === 'contents/.github/workflows') {
    record();
    return json(res, 200, state.workflows.map((path) => ({ type: 'file', path })));
  }

  // POST .../actions/workflows/{path}/dispatches
  if (req.method === 'POST' && rest[0] === 'actions' && rest[1] === 'workflows' && rest[3] === 'dispatches') {
    const rule = takeRule(state, 'dispatch');
    record(rule ? { rejected: rule.status } : {});
    if (rule) return json(res, rule.status, { message: rule.message });
    const id = nextRunId++;
    const now = new Date().toISOString();
    state.runs.set(String(id), {
      id,
      attempt: 1,
      attemptStartedAt: { 1: now },
      status: 'queued',
      conclusion: null,
      event: 'workflow_dispatch',
      branch: body?.ref,
      workflowPath: rest[2],
      displayTitle: body?.inputs?.testsaurusRunName ?? '',
      createdAt: now,
      inputs: body?.inputs ?? {},
      cancelRequested: false,
    });
    res.writeHead(204);
    res.end();
    return;
  }
  // GET .../actions/workflows/{path}/runs
  if (req.method === 'GET' && rest[0] === 'actions' && rest[1] === 'workflows' && rest[3] === 'runs') {
    const rule = takeRule(state, 'runs');
    record(rule ? { rejected: rule.status } : {});
    if (rule) return json(res, rule.status, { message: rule.message });
    const branch = url.searchParams.get('branch');
    const page = Number(url.searchParams.get('page') ?? '1');
    const workflowRuns = page > 1
      ? []
      : [...state.runs.values()]
          .filter((run) => (!branch || run.branch === branch) && (!run.workflowPath || run.workflowPath === rest[2]))
          .sort((a, b) => b.id - a.id)
          .map((run) => runPayload(state, run));
    return json(res, 200, { total_count: workflowRuns.length, workflow_runs: workflowRuns });
  }
  if (rest[0] === 'actions' && rest[1] === 'runs' && rest[2]) {
    const run = state.runs.get(rest[2]);
    const action = rest[3];
    if (req.method === 'GET' && !action) {
      record();
      return run ? json(res, 200, runPayload(state, run)) : json(res, 404, { message: 'Not Found' });
    }
    if (req.method === 'GET' && action === 'attempts' && rest[4]) {
      record();
      return run && run.attemptStartedAt[rest[4]]
        ? json(res, 200, runPayload(state, { ...run, attempt: Number(rest[4]) }))
        : json(res, 404, { message: 'Not Found' });
    }
    if (req.method === 'POST' && action === 'cancel') {
      const rule = takeRule(state, 'cancel');
      record(rule ? { rejected: rule.status } : {});
      if (rule) return json(res, rule.status, { message: rule.message });
      if (!run) return json(res, 404, { message: 'Not Found' });
      if (run.status === 'completed') return json(res, 409, { message: 'Cannot cancel a workflow run that is completed.' });
      run.cancelRequested = true;
      return json(res, 202, {});
    }
    if (req.method === 'POST' && action === 'rerun-failed-jobs') {
      const rule = takeRule(state, 'rerun');
      record(rule ? { rejected: rule.status } : {});
      if (rule) return json(res, rule.status, { message: rule.message });
      if (!run) return json(res, 404, { message: 'Not Found' });
      if (run.status !== 'completed') return json(res, 403, { message: 'Workflow run is not yet completed' });
      run.attempt += 1;
      run.attemptStartedAt[run.attempt] = new Date().toISOString();
      run.status = 'queued';
      run.conclusion = null;
      return json(res, 201, {});
    }
  }

  if (req.method === 'POST' && joined === 'check-runs') {
    const rule = takeRule(state, 'check-run');
    record(rule ? { rejected: rule.status } : {});
    if (rule) return json(res, rule.status, { message: rule.message });
    const id = nextCheckRunId++;
    state.checkRuns.set(String(id), { id, ...body });
    return json(res, 201, { id });
  }
  if (req.method === 'PATCH' && rest[0] === 'check-runs' && rest[1]) {
    record();
    const existing = state.checkRuns.get(rest[1]);
    if (!existing) return json(res, 404, { message: 'Not Found' });
    state.checkRuns.set(rest[1], { ...existing, ...body });
    return json(res, 200, { id: existing.id });
  }

  record({ rejected: 'unexpected-route' });
  return json(res, 404, { message: `Fixture does not implement ${req.method} ${url.pathname}` });
}).listen(3905, '0.0.0.0');
