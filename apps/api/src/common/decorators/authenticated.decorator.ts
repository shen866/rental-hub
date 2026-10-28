import { SetMetadata } from '@nestjs/common';

export const AUTHENTICATED_KEY = 'authenticated';

/** 声明路由只需有效登录，不额外要求角色权限。 */
export const Authenticated = () => SetMetadata(AUTHENTICATED_KEY, true);
