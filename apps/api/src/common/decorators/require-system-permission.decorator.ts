import { SetMetadata } from '@nestjs/common';

export const REQUIRE_SYSTEM_PERMISSION_KEY = 'requireSystemPermission';

/** 声明路由需要的系统权限（平台运营侧） */
export const RequireSystemPermission = (permission: string) =>
  SetMetadata(REQUIRE_SYSTEM_PERMISSION_KEY, permission);
