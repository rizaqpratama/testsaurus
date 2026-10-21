// Only adapter-owned structured errors authorize fallback, never model/tool text.
export const FAILURE_KINDS = ['quota', 'rate_limit', 'transient', 'auth', 'model', 'protocol', 'cancelled', 'unknown'];
export function classifyProviderError(error) {
  const chain = []; let current = error;
  while (current && typeof current === 'object' && !chain.includes(current) && chain.length < 8) {
    chain.push(current); current = current.cause;
  }
  let kind = 'unknown', retryAfterMs;
  for (const item of [...chain].reverse()) {
    const code = item.code ?? item.grpcStatus;
    const status = item.statusCode ?? item.status;
    if (Number.isFinite(item.retryAfterMs)) retryAfterMs = Math.min(15_001, Math.max(0, item.retryAfterMs));
    const retry = item.responseHeaders?.['retry-after'];
    if (retry && /^\d+(?:\.\d+)?$/.test(retry)) retryAfterMs = Math.min(15_001, Number(retry) * 1000);
    if (item.origin === 'local-cancel' || item.name === 'AbortError') return { kind: 'cancelled' };
    if (item.origin === 'auth' || item.kind === 'rejected' || item.kind === 'policy' || [401,403].includes(status)
      || ['unauthenticated','permission_denied'].includes(code)) return { kind: 'auth' };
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
  return { kind, ...(retryAfterMs === undefined ? {} : { retryAfterMs }) };
}

export function encodeFailure(failure) {
  return Buffer.from(JSON.stringify(failure)).toString('base64url');
}
export function decodeFailure(value) {
  try {
    if (typeof value !== 'string' || value.length > 500) return null;
    const data = JSON.parse(Buffer.from(value, 'base64url').toString());
    if (!FAILURE_KINDS.includes(data.kind)) return null;
    return { kind: data.kind, ...(Number.isSafeInteger(data.retryAfterMs) && data.retryAfterMs >= 0
      ? { retryAfterMs: Math.min(15_001, data.retryAfterMs) } : {}) };
  } catch { return null; }
}
