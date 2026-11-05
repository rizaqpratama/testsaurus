/** Plain projections: never entity instances or stored credential values. */
export interface IdentityDirectoryUser { id: number; email: string; name: string; }
/** Established audit actor response; no credential columns. */
export interface IdentityAuditActorRecord {
  id: number; auth0Sub: string; email: string; name: string; picture: string | null;
  isSuperAdmin: boolean; confluenceBaseUrl: string | null; confluenceEmail: string | null;
  cucumberClientId: string | null; cucumberUid: string | null; createdAt: Date; updatedAt: Date;
}
export interface IdentityBackupMember {
  id: number; userId: number; userEmail: string | null; userName: string | null; roleNames: string[];
}
export interface IdentityRestoreMember { userEmail?: string | null; roleNames?: string[]; }
