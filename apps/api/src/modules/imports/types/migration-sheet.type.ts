/** 合并迁入批次的工作表判别：行编辑端点路由、校验错误与提示的工作表定位共用 */

export const APARTMENTS_SHEET = 'apartments';
export const LEASES_SHEET = 'leases';

/** 双工作表键：'apartments' = 公寓台账，'leases' = 租约台账 */
export type MigrationSheetKey = 'apartments' | 'leases';
