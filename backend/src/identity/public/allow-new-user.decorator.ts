import { SetMetadata } from '@nestjs/common';

export const ALLOW_NEW_USER_KEY = 'allowNewUser';
export const AllowNewUser = () => SetMetadata(ALLOW_NEW_USER_KEY, true);
