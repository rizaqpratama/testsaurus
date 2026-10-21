// Only structured provider errors authorize fallback, never model/tool text.
export const FAILURE_KINDS = ['quota', 'rate_limit', 'transient', 'auth', 'model', 'protocol', 'cancelled', 'unknown'];
const DIAGNOSTIC_TEXT = /^[\w .,:;!?'"()\[\]{}+\-/]{1,240}$/;
const REQUEST_ID = /^[a-zA-Z0-9._:/-]{1,120}$/;

function safeText(value) {
  if (typeof value !== 'string') return undefined;
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer [redacted]')
    .replace(/\b(?:eyJ[a-zA-Z0-9_-]{8,}\.){2}[a-zA-Z0-9_.-]+\b/g, '[redacted]')
    .replace(/\b[a-zA-Z0-9_-]{32,}\b/g, '[redacted]')
    .replace(/\b(?:sk|key|token|secret)[-_][a-zA-Z0-9_-]{8,}\b/gi, '[redacted]')
    .slice(0, 240);
  return clean && DIAGNOSTIC_TEXT.test(clean) ? clean : undefined;
}

function safeId(value) {
  return typeof value === 'string' && REQUEST_ID.test(value) ? value : undefined;
}

function upstreamError(error) {
  for (const item of [error, error?.data, error?.cause]) {
    let body = item?.responseBody ?? item?.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { body = null; }
    }
    const nested = body?.error ?? body;
    if (nested && typeof nested === 'object') {
      const type = safeId(nested.type ?? nested.code);
      const message = safeText(nested.message ?? nested.detail);
      if (type || message) return { ...(type ? { errorType: type } : {}), ...(message ? { errorMessage: message } : {}) };
    }
    const type = safeId(item?.errorType ?? item?.type);
    if (type) return { errorType: type };
  }
  return {};
}

export function classifyProviderError(error) {
  const chain = []; let current = error;
  while (current && typeof current === 'object' && !chain.includes(current) && chain.length < 8) {
    chain.push(current); current = current.cause ?? current.data;
  }
  let kind = 'unknown', retryAfterMs, status;
  const headers = {};
  for (const item of [...chain].reverse()) {
    const code = item.code ?? item.grpcStatus;
    const itemStatus = item.statusCode ?? item.status;
    if (status === undefined && Number.isInteger(itemStatus) && itemStatus >= 100 && itemStatus <= 599) status = itemStatus;
    const rawHeaders = item.responseHeaders;
    if (rawHeaders && typeof rawHeaders === 'object') {
      const entries = rawHeaders instanceof Headers ? [...rawHeaders.entries()] : Object.entries(rawHeaders);
      for (const [rawName, rawValue] of entries) {
        const name = rawName.toLowerCase();
        if (['retry-after','x-ratelimit-reset','ratelimit-reset','x-request-id','request-id','cf-ray','x-opencode-log-id'].includes(name)
          && typeof rawValue === 'string') headers[name] = rawValue;
      }
    }
    if (Number.isFinite(item.retryAfterMs)) retryAfterMs = Math.min(15_001, Math.max(0, item.retryAfterMs));
    const retry = headers['retry-after'];
    if (retry && /^\d+(?:\.\d+)?$/.test(retry)) retryAfterMs = Math.min(15_001, Number(retry) * 1000);
    if (item.origin === 'local-cancel' || item.name === 'AbortError') { kind = 'cancelled'; continue; }
    if (item.origin === 'auth' || item.kind === 'rejected' || item.kind === 'policy' || [401,403].includes(status)
      || ['unauthenticated','permission_denied'].includes(code)) { kind = 'auth'; continue; }
    if (['auth','cancelled'].includes(kind)) continue;
    if (status === 402 || ['quota_exceeded','usage_limit_exceeded','insufficient_quota'].includes(code)) kind = 'quota';
    else if (status === 429 || code === 'resource_exhausted' || code === 8) kind = kind === 'quota' ? kind : 'rate_limit';
    else if ([400,404,422].includes(status) || ['not_found','invalid_argument'].includes(code)) {
      // Cursor's host-facing wrapper caps transient status below 500; inspect its cause instead.
      if (kind === 'unknown') kind = item.origin === 'protocol' ? 'protocol' : 'model';
    } else if (item.transient === true || item.kind === 'transient' || item.name==='TimeoutError' || status >= 500 && status <= 599
      || ['ECONNRESET','ECONNREFUSED','ETIMEDOUT','EAI_AGAIN','ENOTFOUND','UND_ERR_CONNECT_TIMEOUT'].includes(code)) {
      if (!['quota','rate_limit'].includes(kind)) kind = 'transient';
    } else if (item.origin === 'protocol' && kind === 'unknown') kind = 'protocol';
  }
  const reset = headers['x-ratelimit-reset'] ?? headers['ratelimit-reset'];
  if (retryAfterMs === undefined && reset && /^\d{1,13}$/.test(reset)) {
    const timestamp = Number(reset) * (reset.length <= 10 ? 1000 : 1);
    if (Number.isSafeInteger(timestamp)) retryAfterMs = Math.min(15_001, Math.max(0, timestamp - Date.now()));
  }
  const diagnostic = upstreamError(chain[0] ?? error);
  const requestId = safeId(headers['x-request-id'] ?? headers['request-id'] ?? headers['x-opencode-log-id']);
  const cfRay = safeId(headers['cf-ray']);
  return { kind, ...(retryAfterMs === undefined ? {} : { retryAfterMs }), ...(status === undefined ? {} : { status }),
    ...diagnostic, ...(requestId ? { requestId } : {}), ...(cfRay ? { cfRay } : {}) };
}

export function encodeFailure(failure) {
  return Buffer.from(JSON.stringify(failure)).toString('base64url');
}
export function decodeFailure(value) {
  try {
    if (typeof value !== 'string' || value.length > 1800) return null;
    const data = JSON.parse(Buffer.from(value, 'base64url').toString());
    if (!FAILURE_KINDS.includes(data.kind)) return null;
    const result = { kind: data.kind, ...(Number.isSafeInteger(data.retryAfterMs) && data.retryAfterMs >= 0
      ? { retryAfterMs: Math.min(15_001, data.retryAfterMs) } : {}) };
    if (Number.isInteger(data.status) && data.status >= 100 && data.status <= 599) result.status = data.status;
    const errorType = safeId(data.errorType), errorMessage = safeText(data.errorMessage);
    const requestId = safeId(data.requestId), cfRay = safeId(data.cfRay);
    if (errorType) result.errorType = errorType;
    if (errorMessage) result.errorMessage = errorMessage;
    if (requestId) result.requestId = requestId;
    if (cfRay) result.cfRay = cfRay;
    return result;
  } catch { return null; }
}
