import { IdentityDirectoryUser } from '../public/identity-directory.types';
import { User } from './user.entity';

export function directoryUser(row: User): IdentityDirectoryUser {
  return {
    id: row.id, auth0Sub: row.auth0Sub, email: row.email, name: row.name, picture: row.picture,
    isSuperAdmin: row.isSuperAdmin, confluenceBaseUrl: row.confluenceBaseUrl,
    confluenceEmail: row.confluenceEmail, cucumberClientId: row.cucumberClientId,
    cucumberUid: row.cucumberUid, createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}
