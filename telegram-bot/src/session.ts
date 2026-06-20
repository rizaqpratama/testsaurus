interface SessionData {
  projectId: number | null;
  projectName: string | null;
}

const sessions = new Map<number, SessionData>();

export function getSession(userId: number): SessionData {
  if (!sessions.has(userId)) {
    sessions.set(userId, { projectId: null, projectName: null });
  }
  return sessions.get(userId)!;
}

export function setProject(userId: number, projectId: number, projectName: string): void {
  sessions.set(userId, { projectId, projectName });
}
