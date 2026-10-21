/** Bounded operator diagnostics. No transcripts, tool arguments or tool results. */
export const REPAIR_TRACE_LIMITS = { calls: 6, tools: 60, prompt: 16000, explanation: 6000, evidence: 20, bytes: 128000, chunk: 1200 };

/** Redact before truncation; support both plain headers and JSON-escaped evidence. */
export function redactRepairTraceText(value, secrets = []) {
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


function finalExplanation(value) {
  if (!value || typeof value !== 'object') return '';
  const pick = (v) => Object.fromEntries(['itemId','headline','summary','cause','action','confidence','baselineState','repeatability','reasoning','evidence','limitations','diagnosis','changeSummary','classification']
    .filter((key) => v && key in v).map((key) => [key,v[key]]));
  try { return JSON.stringify(Array.isArray(value.findings) ? value.findings.map((f) => ({ itemId:f.itemId,...pick(f.triage) })) : pick(value), null, 2); }
  catch { return ''; }
}

export function createRepairTraceLog({ jobId, attemptNumber, enabled = false, secrets = [], write = console.log, now = Date.now, maxBytes = REPAIR_TRACE_LIMITS.bytes }) {
  let calls = 0, bytes = 0, limited = false, callLimitReported = false;
  const clean = (value, max) => redactRepairTraceText(String(value ?? ''),secrets).slice(0,max);
  function emit(event, fields, essential = false) {
    if (!enabled || (limited && !essential)) return;
    const record = { at:new Date(now()).toISOString(), attempt:attemptNumber, event, ...fields };
    const line = `[repair ${jobId}][trace] ${JSON.stringify(record)}`;
    const size = Buffer.byteLength(line);
    if (!essential && bytes + size > maxBytes) {
      limited = true;
      emit('limit', { reason:'byte_budget', message:'Further trace details suppressed; completion and lifecycle logs continue.' }, true);
      return;
    }
    if (!essential) bytes += size;
    try { write(line); } catch { /* Optional logging must never fail a repair. */ }
  }
  return {
    begin({ phase, group, requestedModel, evidence = [] }) {
      if (!enabled) return undefined;
      const call = ++calls, started = now();
      const captureDetails = call <= REPAIR_TRACE_LIMITS.calls;
      if (!captureDetails && !callLimitReported) {
        callLimitReported = true;
        emit('limit',{reason:'call_limit',message:'Further call details omitted; metrics and completion continue.'},true);
      }
      const detail = (event, fields) => { if (captureDetails) emit(event, fields); };
      const context = { call, phase, ...(group === undefined ? {} : { group }) };
      const model = clean(requestedModel,100);
      let confirmedModel, tools = 0, toolsOmitted = 0;
      function chunks(event,value,max) {
        const safe = redactRepairTraceText(String(value ?? ''),secrets);
        const preview = safe.slice(0,max);
        const parts = Math.max(1,Math.ceil(preview.length / REPAIR_TRACE_LIMITS.chunk));
        for (let index = 0; index < parts; index++) detail(event,{...context,part:index+1,parts,truncated:safe.length>max,text:preview.slice(index*REPAIR_TRACE_LIMITS.chunk,(index+1)*REPAIR_TRACE_LIMITS.chunk)});
      }
      detail('start',{...context,requestedModel:model});
      const selected = evidence.slice(0,REPAIR_TRACE_LIMITS.evidence).filter((e) => Number.isSafeInteger(e.id) && e.id>0 && Number.isSafeInteger(e.itemId) && e.itemId>0);
      detail('evidence_summary',{...context,count:selected.length,omitted:Math.max(0,evidence.length-selected.length)});
      for (const e of selected) detail('evidence',{...context,id:e.id,itemId:e.itemId,name:clean(e.name,255),mimeType:clean(e.mimeType,100)});
      return {
        metrics(value) {
          if (!value) return;
          const metrics = Object.fromEntries(['requestCount','toolCount','promptCharacters','providerWaitMs','durationMs']
            .filter(key => Number.isSafeInteger(value[key]) && value[key] >= 0).map(key => [key, value[key]]));
          emit('metrics', { ...context, ...metrics }, true);
        },
        input(value) { chunks('prompt',value,REPAIR_TRACE_LIMITS.prompt); },
        model(value) { confirmedModel = clean(value,100); emit('model',{...context,confirmedModel}); },
        event(value) {
          if (value.kind === 'report_display_normalized') {
            const changes = (value.changes ?? []).slice(0,40).filter(change =>
              /^(?:\/findings\/\d+\/triage)?\/(headline|summary)$/.test(change.path ?? '')
              && Number.isSafeInteger(change.originalLength) && Number.isSafeInteger(change.displayLength))
              .map(({path,originalLength,displayLength}) => ({path,originalLength,displayLength}));
            emit('report_display_normalized',{...context,changes},true);
            return;
          }
          if(value.kind==='report_validation') {
            emit('report_validation',{...context,reason:clean(value.reason,80),finishReason:clean(value.finishReason,30),reportCharacters:Number.isSafeInteger(value.reportCharacters)?value.reportCharacters:0},true);
            return;
          }
          if (value.kind!=='tool' || !/^[a-zA-Z0-9_]{1,80}$/.test(value.tool ?? '') || !['started','completed'].includes(value.status)) return;
          if (tools >= REPAIR_TRACE_LIMITS.tools) { toolsOmitted++; return; }
          tools++;
          detail('tool',{...context,elapsedMs:Math.max(0,now()-started),tool:clean(value.tool,80)===value.tool ? value.tool : 'redactedTool',status:value.status});
        },
        finish({exitCode,structured,failed = false}) {
          const outcome = failed ? 'interrupted' : exitCode===0 && structured ? 'completed' : 'failed';
          emit('complete',{...context,outcome,requestedModel:model,confirmedModel,exitCode,elapsedMs:Math.max(0,now()-started),toolsOmitted},true);
          if (structured) chunks('explanation',finalExplanation(structured),REPAIR_TRACE_LIMITS.explanation);
        },
      };
    },
  };
}
