import { SetMetadata } from '@nestjs/common';
import { IS_PUBLIC_KEY } from '../../platform/public/public-route';

export const SkipAuth = (): ReturnType<typeof SetMetadata> => SetMetadata(IS_PUBLIC_KEY, true);
