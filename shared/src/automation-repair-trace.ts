/** Operator diagnostics only: never a private model transcript or replay artifact. */
export const REPAIR_TRACE_LIMITS = { calls: 6, tools: 60, prompt: 16000, explanation: 6000, evidence: 20 } as const;
export interface RepairTraceCall {
  index: number;
  phase: 'triage' | 'repair';
  group?: number;
  startedAt: string;
  finishedAt?: string;
  outcome: 'running' | 'completed' | 'failed' | 'interrupted';
  requestedModel: string;
  confirmedModel?: string;
  exitCode?: number;
  promptPreview: string;
  promptTruncated: boolean;
  evidence: Array<{ id: number; itemId: number; name: string; mimeType: string }>;
  tools: Array<{ elapsedMs: number; tool: string; status: 'started' | 'completed' }>;
  toolsOmitted: number;
  explanation: string;
  explanationTruncated: boolean;
}
export interface RepairExecutionTrace { version: 1; calls: RepairTraceCall[]; omittedCalls: number }
export interface RepairTraceAttempt { attemptNumber: number; trace: RepairExecutionTrace | null }

/** Redact before truncation; support both plain headers and JSON-escaped evidence. */
export function redactRepairTraceText(value: string, secrets: string[] = []): string {
  let text = String(value ?? '');
  for (const secret of [...new Set(secrets)].filter(Boolean)) text = text.split(secret).join('[REDACTED]');
  return text
    .replace(/\b(?:crsr_[A-Za-z0-9_-]{10,}|gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16})\b/g, '[REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED]')
    .replace(/\bBearer\s+[^\s"'\\]+/gi, 'Bearer [REDACTED]')
    .replace(/((?:\\?["'])?\b(?:[A-Z_][A-Z0-9_]*(?:TOKEN|KEY|PASSWORD|SECRET)|api[_-]?key|access[_-]?token|refresh[_-]?token|token|password|secret|authorization|cookie|set-cookie)(?:\\?["'])?\s*[:=]\s*)(?:\\"(?:[^"\\]|\\(?!")|\\.)*?\\"|"[^"\r\n]*"|'[^'\r\n]*'|[^\s"'\\,;}]+)/gi, '$1[REDACTED]')
    .replace(/\b(?:authorization|cookie|set-cookie)\s*:\s*[^\r\n"\\]*/gi, '[REDACTED HEADER]')
    .replace(/https?:\/\/[^\s"'<>\\]+/gi, (value) => {
      try { const url = new URL(value); return `${url.origin}${url.pathname}${url.search ? '?[REDACTED]' : ''}${url.hash ? '#[REDACTED]' : ''}`; }
      catch { return '[REDACTED URL]'; }
    })
    .replace(/data:image\/[^;]+;base64,[A-Za-z0-9+/=]+/gi, '[IMAGE BYTES OMITTED]')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/g, '');
}

/** An allowlist projection also protects reads of stored diagnostics. */
export function sanitizeRepairExecutionTrace(value: unknown, secrets: string[] = []): RepairExecutionTrace {
  const trace = value as RepairExecutionTrace;
  const integer = (n: unknown, max = Number.MAX_SAFE_INTEGER): n is number => Number.isSafeInteger(n) && Number(n) >= 0 && Number(n) <= max;
  const text = (s: unknown, max: number) => { if (typeof s !== 'string' || s.length > max) throw new Error('Invalid trace text'); return redactRepairTraceText(s, secrets).slice(0,max); };
  const date = (s: unknown) => { const result = text(s, 40); if (!/^\d{4}-\d{2}-\d{2}T/.test(result) || !Number.isFinite(Date.parse(result))) throw new Error('Invalid trace timestamp'); return result; };
  if (!trace || trace.version !== 1 || !Array.isArray(trace.calls) || trace.calls.length > REPAIR_TRACE_LIMITS.calls || !integer(trace.omittedCalls)) throw new Error('Invalid execution trace');
  return { version: 1, omittedCalls: trace.omittedCalls, calls: trace.calls.map((call, index) => {
    if (!call || call.index !== index + 1 || !['triage','repair'].includes(call.phase) || !['running','completed','failed','interrupted'].includes(call.outcome)
      || typeof call.promptTruncated !== 'boolean' || typeof call.explanationTruncated !== 'boolean' || !integer(call.toolsOmitted)
      || !Array.isArray(call.evidence) || call.evidence.length > REPAIR_TRACE_LIMITS.evidence || !Array.isArray(call.tools) || call.tools.length > REPAIR_TRACE_LIMITS.tools
      || (call.group !== undefined && (!integer(call.group) || !call.group)) || (call.exitCode !== undefined && (!Number.isSafeInteger(call.exitCode) || Math.abs(call.exitCode) > 65535))) throw new Error('Invalid trace call');
    return { index: call.index, phase: call.phase, ...(call.group === undefined ? {} : { group: call.group }), startedAt: date(call.startedAt),
      ...(call.finishedAt === undefined ? {} : { finishedAt: date(call.finishedAt) }), outcome: call.outcome,
      requestedModel: text(call.requestedModel,100), ...(call.confirmedModel === undefined ? {} : { confirmedModel: text(call.confirmedModel,100) }),
      ...(call.exitCode === undefined ? {} : { exitCode: call.exitCode }),
      promptPreview: text(call.promptPreview,REPAIR_TRACE_LIMITS.prompt), promptTruncated: call.promptTruncated,
      explanation: text(call.explanation,REPAIR_TRACE_LIMITS.explanation), explanationTruncated: call.explanationTruncated, toolsOmitted: call.toolsOmitted,
      evidence: call.evidence.map((e) => { if (!e || !integer(e.id) || !e.id || !integer(e.itemId) || !e.itemId) throw new Error('Invalid trace evidence'); return { id:e.id,itemId:e.itemId,name:text(e.name,255),mimeType:text(e.mimeType,100) }; }),
      tools: call.tools.map((e) => { if (!e || !integer(e.elapsedMs) || !['started','completed'].includes(e.status) || typeof e.tool !== 'string' || !/^[a-zA-Z0-9_]{1,80}$/.test(e.tool)) throw new Error('Invalid trace tool'); return { elapsedMs:e.elapsedMs,tool:redactRepairTraceText(e.tool,secrets) === e.tool ? e.tool : 'redactedTool',status:e.status }; }),
    };
  }) };
}

/** Only final diagnostic fields are retained; commands, diffs and tool results are omitted. */
function explanation(value: unknown): string {
  if (!value || typeof value !== 'object') return '';
  const report = value as Record<string, unknown>;
  const pick = (v: Record<string, unknown>) => Object.fromEntries(['itemId','headline','summary','cause','action','confidence','baselineState','repeatability','reasoning','evidence','limitations','diagnosis','changeSummary','classification'].filter((key) => key in v).map((key) => [key,v[key]]));
  return JSON.stringify(Array.isArray(report.findings) ? report.findings.map((f) => ({ itemId:f.itemId,...pick(f.triage) })) : pick(report), null, 2);
}

export function createRepairTraceRecorder({ enabled, secrets = [], now = Date.now }: { enabled: boolean; secrets?: string[]; now?: () => number }) {
  const trace: RepairExecutionTrace = { version: 1, calls: [], omittedCalls: 0 };
  const clean = (value: string, max: number) => redactRepairTraceText(value,secrets).slice(0,max);
  return {
    snapshot: () => sanitizeRepairExecutionTrace(trace,secrets),
    begin({ phase, group, requestedModel, evidence = [] }: Pick<RepairTraceCall,'phase'|'group'|'requestedModel'> & { evidence?: RepairTraceCall['evidence'] }) {
      if (!enabled) return undefined;
      if (trace.calls.length >= REPAIR_TRACE_LIMITS.calls) { trace.omittedCalls++; return undefined; }
      const start = now();
      const call: RepairTraceCall = { index: trace.calls.length+1,phase,...(group === undefined ? {} : { group }),requestedModel:clean(requestedModel,100),startedAt:new Date(start).toISOString(),outcome:'running',
        promptPreview:'',promptTruncated:false,evidence:evidence.slice(0,REPAIR_TRACE_LIMITS.evidence).map((e)=>({id:e.id,itemId:e.itemId,name:clean(e.name,255),mimeType:clean(e.mimeType,100)})),tools:[],toolsOmitted:0,explanation:'',explanationTruncated:false };
      trace.calls.push(call);
      return {
        input(value: string) { const safe=redactRepairTraceText(value,secrets); call.promptPreview=safe.slice(0,REPAIR_TRACE_LIMITS.prompt); call.promptTruncated=safe.length>REPAIR_TRACE_LIMITS.prompt; },
        model(value: string) { call.confirmedModel=clean(value,100); },
        event(value: { kind?: string; tool?: string; status?: string }) { if (value.kind!=='tool' || !/^[a-zA-Z0-9_]{1,80}$/.test(value.tool ?? '') || !['started','completed'].includes(value.status ?? '')) return;
          if (call.tools.length>=REPAIR_TRACE_LIMITS.tools) {call.toolsOmitted++;return;}
          call.tools.push({elapsedMs:Math.max(0,now()-start),tool:clean(value.tool!,80) === value.tool ? value.tool! : 'redactedTool',status:value.status as 'started'|'completed'}); },
        finish({ exitCode, structured, failed = false }: { exitCode?: number; structured?: unknown; failed?: boolean }) {
          call.finishedAt=new Date(now()).toISOString(); if (exitCode !== undefined) call.exitCode=exitCode;
          call.outcome=failed ? 'interrupted' : exitCode===0 && structured ? 'completed' : 'failed';
          const safe=redactRepairTraceText(explanation(structured),secrets);call.explanation=safe.slice(0,REPAIR_TRACE_LIMITS.explanation);call.explanationTruncated=safe.length>REPAIR_TRACE_LIMITS.explanation;
        },
      };
    },
  };
}
