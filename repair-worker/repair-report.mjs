import { lstat, readFile, realpath } from "node:fs/promises";
import { resolve, sep } from "node:path";

export const REPAIR_REPORT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    classification: {
      type: "string",
      enum: [
        "automation_defect",
        "suspected_application_bug",
        "environment_or_data",
        "not_reproduced",
        "unknown",
      ],
    },
    changeSummary: { type: "string", minLength: 1, maxLength: 240 },
    diagnosis: { type: "string" },
    evidence: { type: "array", items: { type: "string" } },
    attemptedCommands: { type: "array", items: { type: "string" } },
    limitations: { type: "array", items: { type: "string" } },
  },
  required: [
    "classification",
    "changeSummary",
    "diagnosis",
    "evidence",
    "attemptedCommands",
    "limitations",
  ],
};

export function parseRepairReport(value) {
  if (
    !value ||
    !REPAIR_REPORT_SCHEMA.properties.classification.enum.includes(
      value.classification,
    ) ||
    typeof value.diagnosis !== "string" ||
    (value.changeSummary !== undefined &&
      (typeof value.changeSummary !== "string" ||
        !value.changeSummary.trim() ||
        value.changeSummary.length > 240)) ||
    !["evidence", "attemptedCommands", "limitations"].every(
      (key) =>
        Array.isArray(value[key]) &&
        value[key].length <= 30 &&
        value[key].every(
          (item) => typeof item === "string" && item.length <= 12000,
        ),
    )
  )
    throw new Error("Invalid repair report");
  return value;
}

/** Only link model citations that identify real lines in the untouched baseline. */
export async function verifiedSourceReferences(root, references = []) {
  const verified = [];
  const realRoot = await realpath(root);
  for (const reference of references.slice(0, 10)) {
    try {
      if (
        !/^(src|tests)\/[A-Za-z0-9_./-]+$/.test(reference.path) ||
        reference.path
          .split("/")
          .some((part) => !part || part.startsWith(".")) ||
        !Number.isSafeInteger(reference.line) ||
        reference.line < 1
      )
        continue;
      const path = resolve(root, reference.path);
      const file = await lstat(path);
      if (
        !file.isFile() ||
        file.isSymbolicLink() ||
        file.size > 1_000_000 ||
        !(await realpath(path)).startsWith(`${realRoot}${sep}`)
      )
        continue;
      const source = await readFile(path, "utf8");
      if (source.includes("\0") || reference.line > source.split("\n").length)
        continue;
      verified.push({ path: reference.path, line: reference.line });
    } catch {
      /* Missing or unsupported source stays as unlinked textual evidence. */
    }
  }
  return verified;
}
