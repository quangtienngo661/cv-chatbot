import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';

/** The route answers without the shared secret. Only for routes that hold no user data. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
