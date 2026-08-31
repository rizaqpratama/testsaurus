export const ALLOWED_ARTIFACT_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.pdf', '.txt', '.json', '.xml', '.csv'];
export const ARTIFACT_ACCEPT_ATTR = ALLOWED_ARTIFACT_EXTENSIONS.join(',');

/** Returns a user-facing error message, or null if the file's extension is allowed. */
export function validateArtifactFile(file: File): string | null {
  const dot = file.name.lastIndexOf('.');
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
  if (!ALLOWED_ARTIFACT_EXTENSIONS.includes(ext)) {
    return `"${file.name}" can't be uploaded. Allowed file types: ${ALLOWED_ARTIFACT_EXTENSIONS.join(', ')}.`;
  }
  return null;
}
