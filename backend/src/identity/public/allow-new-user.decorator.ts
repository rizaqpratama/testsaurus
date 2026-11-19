import { SetMetadata } from '@nestjs/common';

export const ALLOW_NEW_USER_KEY = 'allowNewUser';
export const AllowNewUser = (): ReturnType<typeof SetMetadata> => SetMetadata(ALLOW_NEW_USER_KEY, true);
