import Ajv from 'ajv';
import { readFile } from 'node:fs/promises';
import { createOpenCodeCollector } from './opencode-events.mjs';

export const UNSUPPORTED_IMAGE_LIMITATION = 'Screenshots were not inspected because the primary model does not support image input.';
// Fixed categories and schema keywords only; never persist model text or validator
// messages (which can contain evidence, unexpected property names or credentials).
function schemaDiagnostic(errors) {
  const error=errors?.[0];
  const path=/^(?:\/[a-zA-Z0-9_~-]{1,80}){0,12}$/.test(error?.instancePath ?? '') ? error.instancePath || '/' : '[nested field]';
  const keyword=['required','type','enum','const','additionalProperties','minLength','maxLength','minItems','maxItems','minimum','maximum'].includes(error?.keyword) ? error.keyword : 'schema constraint';
  const field=error?.keyword==='required' && /^[a-zA-Z][a-zA-Z0-9_]{0,79}$/.test(error.params?.missingProperty ?? '') ? ` (${error.params.missingProperty})` : '';
  return `${path}: ${keyword}${field}`;
}
export function withUnsupportedImageLimitation(value) {
  const add = report => ({...report,limitations:[UNSUPPORTED_IMAGE_LIMITATION,...report.limitations.filter(item=>item!==UNSUPPORTED_IMAGE_LIMITATION)].slice(0,30)});
  return Array.isArray(value.findings) ? {...value,findings:value.findings.map(entry=>({...entry,triage:add(entry.triage)}))} : add(value);
}

/** Display prose may be shortened; decisions and supporting detail must survive intact. */
function boundTriageDisplayText(value, schema, errors) {
  const changes = [];
  const normalized = structuredClone(value);
  for (const error of errors) {
    if (error.keyword !== 'maxLength') return null;
    const path = error.instancePath;
    const match = /^(?:\/findings\/(\d+)\/triage)?\/(headline|summary)$/.exec(path);
    if (!match) return null;
    const field = match[2];
    const holder = match[1] === undefined ? normalized : normalized.findings[Number(match[1])].triage;
    const properties = match[1] === undefined ? schema.properties : schema.properties.findings.items.properties.triage.properties;
    const limit = properties[field]?.maxLength;
    const reasoningLimit = properties.reasoning?.maxLength;
    if (limit !== (field === 'headline' ? 100 : 240) || !Number.isSafeInteger(reasoningLimit)
      || typeof holder.reasoning !== 'string' || !holder.reasoning.trim()) return null;
    const original = holder[field];
    if (!original.trim()) return null;
    const reasoning = `${holder.reasoning}\n\nFull ${field} (display shortened): ${original}`;
    // Never discard substantive text or make an already oversized reasoning field fit.
    if (reasoning.length > reasoningLimit) return null;
    let prefix = original.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, '').trimEnd();
    const boundary = prefix.search(/\s+\S*$/u);
    if (boundary >= limit * 0.6) prefix = prefix.slice(0, boundary);
    holder[field] = `${prefix}…`;
    holder.reasoning = reasoning;
    changes.push({ path, originalLength: original.length, displayLength: holder[field].length });
  }
  return changes.length ? { value: normalized, changes } : null;
}

export async function executeOpenCode({ run, runnerArgs, cwd, prompt, schemaPath, timeoutMs,
  provider, model, env, images = [], unsupportedImages = false, parseReport, onUsage, onEvent, onInput, secrets = [] }) {
  const schema = JSON.parse(await readFile(schemaPath, 'utf8'));
  const validate = new Ajv({ strict: true, allErrors: true }).compile(schema);
  const input = `${prompt}\n\n${unsupportedImages ? `${UNSUPPORTED_IMAGE_LIMITATION} Screenshot files are hidden. Use source, text evidence and history only. Do not decode, reconstruct or claim to see screenshot contents. Include this limitation in every finding.\n\n` : images.length ? `Read these evidence images with the image/file tool. If unreadable, say so in limitations:\n${images.join('\n')}\n\n` : ''}Return ONLY one JSON object matching this exact JSON Schema. No Markdown fences or commentary outside the object. Do not write a report file.\n${JSON.stringify(schema)}`;
  const collector = createOpenCodeCollector({ provider, model, onEvent, images: unsupportedImages ? [] : images, cwd });
  const started = Date.now();
  const diagnostics = () => ({ ...collector.metrics, promptCharacters: input.length, providerWaitMs: 0, durationMs: Date.now() - started });
  let streamed = false, result;
  try {
    try { await onInput?.(input); } catch { /* Optional diagnostics. */ }
    result = await run('/usr/sbin/gosu', [...runnerArgs, 'run', '--format', 'json', '--model', `${provider}/${model}`,
      '--agent', 'repair', '--title', 'Testsaurus repair'], { cwd, env, timeoutMs, captureLimit: 500_000, input,
      onStdout: chunk => { streamed = true; collector.push(chunk); } });
    if (!streamed && result.stdout) collector.push(result.stdout);
  } catch (error) {
    error.repairUsage = collector.usage;
    error.repairDiagnostics = diagnostics();
    error.repairSessionId = secrets.filter(Boolean).some(secret=>collector.sessionId?.includes(secret)) ? null : collector.sessionId;
    throw error;
  } finally { collector.end(); onUsage?.(collector.usage); }
  const base = { ...result, exitCode: collector.failure && result.exitCode===0 ? 1 : result.exitCode,
    report: '', structured: null, sessionId: collector.sessionId,
    usage: collector.usage, failure: collector.failure };
  base.diagnostics = diagnostics();
  const invalidReport=(reason,detail='')=>{
    if(secrets.filter(Boolean).some(secret=>detail.includes(secret)))detail='[redacted]';
    const diagnostics={...collector.diagnostics,reason};
    const safeSession=secrets.filter(Boolean).some(secret=>base.sessionId?.includes(secret)) ? null : base.sessionId;
    onEvent?.({kind:'report_validation',...diagnostics});
    return Object.assign(new Error(`OpenCode returned an invalid structured report [${reason}]${detail ? `: ${detail}` : ''}; no code change was accepted`),
      {code:'REPAIR_REPORT_INVALID',repairUsage:collector.usage,repairSessionId:safeSession,repairReportDiagnostics:diagnostics,repairDiagnostics:base.diagnostics});
  };
  if (secrets.filter(Boolean).some(secret=>base.sessionId?.includes(secret))) throw invalidReport('credential_in_session');
  if (result.exitCode !== 0 || collector.failure) return base;
  if(collector.diagnostics.reason)throw invalidReport(collector.diagnostics.reason);
  let structured;
  const report = collector.report;
  if(!report)throw invalidReport('missing_report');
  if(secrets.filter(Boolean).some(secret => report.includes(secret)))throw invalidReport('credential_in_report');
  // Only remove an entire JSON fence. Never scrape an object from commentary or
  // tool output, repair JSON syntax, coerce values, or drop unexpected fields.
  const trimmed=report.trim().replace(/^\uFEFF/,'').trim();
  const fenced=/^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```$/i.exec(trimmed);
  let value;
  try { value=JSON.parse(fenced ? fenced[1] : trimmed); }
  catch { throw invalidReport('json_syntax'); }
  let displayChanges;
  if (!validate(value)) {
    const normalized = boundTriageDisplayText(value, schema, validate.errors);
    if (!normalized) throw invalidReport('schema_validation', schemaDiagnostic(validate.errors));
    value = normalized.value;
    if (!validate(value)) throw invalidReport('schema_validation', schemaDiagnostic(validate.errors));
    displayChanges = normalized.changes;
  }
  try {
    structured = parseReport(value);
    if(unsupportedImages) structured=withUnsupportedImageLimitation(structured);
  } catch(error) { throw invalidReport(error?.code==='REPAIR_CASE_COVERAGE' ? 'case_coverage' : 'domain_validation'); }
  if (displayChanges) onEvent?.({ kind: 'report_display_normalized', changes: displayChanges });
  return { ...base, report: JSON.stringify(structured), structured };
}
