export const REPORT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    classification: {
      type: 'string',
      enum: [
        'automation_defect',
        'suspected_application_bug',
        'environment_or_data',
        'not_reproduced',
        'unknown',
      ],
    },
    diagnosis: { type: 'string' },
    evidence: { type: 'array', items: { type: 'string' } },
    attemptedCommands: { type: 'array', items: { type: 'string' } },
    limitations: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'classification',
    'diagnosis',
    'evidence',
    'attemptedCommands',
    'limitations',
  ],
};
export function parseRepairReport(structured) {
  if (
    !structured ||
    !REPORT_SCHEMA.properties.classification.enum.includes(
      structured.classification,
    ) ||
    typeof structured.diagnosis !== 'string' ||
    !['evidence', 'attemptedCommands', 'limitations'].every(
      (key) =>
        Array.isArray(structured[key]) &&
        structured[key].every((item) => typeof item === 'string'),
    )
  )
    throw new Error('Invalid repair report');
  return structured;
}
