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

export async function executeOpenCode({ run, runnerArgs, cwd, prompt, schemaPath, timeoutMs,
  provider, model, env, images = [], unsupportedImages = false, parseReport, onUsage, onEvent, onInput, secrets = [] }) {
  const schema = JSON.parse(await readFile(schemaPath, 'utf8'));
  const validate = new Ajv({ strict: true, allErrors: false }).compile(schema);
  const input = `${prompt}\n\n${unsupportedImages ? `${UNSUPPORTED_IMAGE_LIMITATION} Screenshot files are hidden. Use source, text evidence and history only. Do not decode, reconstruct or claim to see screenshot contents. Include this limitation in every finding.\n\n` : images.length ? `Read these evidence images with the image/file tool. If unreadable, say so in limitations:\n${images.join('\n')}\n\n` : ''}Return ONLY one JSON object matching this exact JSON Schema. No Markdown fences or commentary outside the object. Do not write a report file.\n${JSON.stringify(schema)}`;
  const collector = createOpenCodeCollector({ provider, model, onEvent, images: unsupportedImages ? [] : images, cwd });
  let streamed = false, result;
  try {
    try { await onInput?.(input); } catch { /* Optional diagnostics. */ }
    result = await run('/usr/sbin/gosu', [...runnerArgs, 'run', '--format', 'json', '--model', `${provider}/${model}`,
      '--agent', 'repair', '--title', 'Testsaurus repair'], { cwd, env, timeoutMs, captureLimit: 500_000, input,
      onStdout: chunk => { streamed = true; collector.push(chunk); } });
    if (!streamed && result.stdout) collector.push(result.stdout);
  } catch (error) {
    error.repairUsage = collector.usage;
    error.repairSessionId = secrets.filter(Boolean).some(secret=>collector.sessionId?.includes(secret)) ? null : collector.sessionId;
    throw error;
  } finally { collector.end(); onUsage?.(collector.usage); }
  const base = { ...result, exitCode: collector.failure && result.exitCode===0 ? 1 : result.exitCode,
    report: '', structured: null, sessionId: collector.sessionId,
    usage: collector.usage, failure: collector.failure };
  const invalidReport=(reason,detail='')=>{
    if(secrets.filter(Boolean).some(secret=>detail.includes(secret)))detail='[redacted]';
    const diagnostics={...collector.diagnostics,reason};
    const safeSession=secrets.filter(Boolean).some(secret=>base.sessionId?.includes(secret)) ? null : base.sessionId;
    onEvent?.({kind:'report_validation',...diagnostics});
    return Object.assign(new Error(`OpenCode returned an invalid structured report [${reason}]${detail ? `: ${detail}` : ''}; no code change was accepted`),
      {code:'REPAIR_REPORT_INVALID',repairUsage:collector.usage,repairSessionId:safeSession,repairReportDiagnostics:diagnostics});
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
  if(!validate(value))throw invalidReport('schema_validation',schemaDiagnostic(validate.errors));
  try {
    structured = parseReport(value);
    if(unsupportedImages) structured=withUnsupportedImageLimitation(structured);
  } catch(error) { throw invalidReport(error?.code==='REPAIR_CASE_COVERAGE' ? 'case_coverage' : 'domain_validation'); }
  return { ...base, report: JSON.stringify(structured), structured };
}
