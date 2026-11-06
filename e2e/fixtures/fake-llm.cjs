const http = require('node:http');

const proposal = JSON.stringify([
  {
    title: 'Generated checkout is accepted',
    content: 'Scenario: generated checkout is accepted\n  Given an eligible customer\n  When the customer confirms checkout\n  Then the order is accepted',
    priority: 'high',
  },
]);
const qualityEvaluation = JSON.stringify({
  readiness: 'READY_FOR_TEST_GENERATION',
  score: { breakdown: {
    requirementClarity: 3, acceptanceCriteriaTestability: 3, actorRoleClarity: 3,
    scopeBoundary: 3, dataFieldRules: 3, positiveBehavior: 3, negativeBehavior: 3,
    workflowStateRules: 3, uiApiContract: 3, dependenciesConfig: 3,
    testDataReadiness: 3, sideEffectsObservability: 3,
  } },
  summary: 'The deterministic acceptance criteria are clear and testable.',
  canGenerate: { happyPath: true, negativeCases: true, permissionCases: true, edgeCases: true, apiCases: true, uiCases: true, integrationCases: true, regressionCases: true },
  missingInformation: [], ambiguousStatements: [], riskFlags: [], recommendedClarifyingQuestions: [],
  suggestedImprovedAcceptanceCriteria: [], testGenerationGuidance: { recommendedMode: 'FULL', instruction: 'Generate full test coverage.' },
});
const answer = 'The E2E product policy requires an eligible customer and a confirmed checkout before an order is accepted.';
const embedding = Array.from({ length: 768 }, (_, index) => index === 0 ? 1 : 0);

const server = http.createServer(async (req, res) => {
  if (req.url === '/health') {
    res.writeHead(200);
    res.end('ok');
    return;
  }
  if (req.method === 'GET' && (req.url || '').startsWith('/v1beta/models')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ models: [{ name: 'models/gemini-3.6-flash', displayName: 'E2E deterministic Gemini', supportedGenerationMethods: ['generateContent'] }] }));
    return;
  }
  if (req.method !== 'POST' || !(req.url || '').startsWith('/v1beta/models/')) {
    res.writeHead(404);
    res.end(JSON.stringify({ error: 'No deterministic model fixture for this route' }));
    return;
  }

  let body = '';
  for await (const chunk of req) body += chunk;
  let request;
  try { request = JSON.parse(body); } catch {
    res.writeHead(400);
    res.end(JSON.stringify({ error: 'Invalid JSON request' }));
    return;
  }
  const route = req.url || '';
  if (route.includes(':batchEmbedContents')) {
    const count = request.requests?.length ?? 1;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ embeddings: Array.from({ length: count }, () => ({ values: embedding })) }));
    return;
  }
  if (route.includes(':embedContent')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ embeddings: [{ values: embedding }] }));
    return;
  }

  const prompt = [
    ...(request.systemInstruction?.parts ?? []).map(part => part.text ?? ''),
    ...(request.contents ?? []).flatMap(content => (content.parts ?? []).map(part => part.text ?? '')),
  ].join('\n');
  const priorToolResult = (request.contents ?? []).some(content => content.role === 'function'
    || (content.parts ?? []).some(part => part.functionResponse));
  const knowledgeSearch = /checkout policy from the project knowledge documents/i.test(prompt) && !priorToolResult;
  if (knowledgeSearch) {
    const payload = { candidates: [{ index: 0, content: { role: 'model', parts: [{ functionCall: { name: 'search_knowledge', args: { query: 'checkout eligibility and order confirmation policy' } } }] }, finishReason: 'STOP' }] };
    if ((req.url || '').includes(':streamGenerateContent')) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end(`data: ${JSON.stringify(payload)}\n\n`);
    } else {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(payload));
    }
    return;
  }
  const content = prompt.includes('You are a QA test design assistant evaluating whether a Jira ticket is ready')
    ? qualityEvaluation
    : prompt.includes('Generate Gherkin scenarios that fully cover all acceptance criteria above.')
    || prompt.includes('Return ONLY a valid JSON array with no markdown fences')
    ? proposal
    : answer;
  const payload = {
    candidates: [{ index: 0, content: { role: 'model', parts: [{ text: content }] }, finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
  };

  if ((req.url || '').includes(':streamGenerateContent')) {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(`data: ${JSON.stringify(payload)}\n\n`);
  } else {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
  }
});

server.listen(3904, '0.0.0.0');
