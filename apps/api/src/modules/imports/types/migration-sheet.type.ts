/** 合并迁入批次的工作表判别：行编辑端点路由、校验错误与提示的工作表定位共用 */

export const APARTMENTS_SHEET = 'apartments';
export const ROOMS_SHEET = 'rooms';
export const LEASES_SHEET = 'leases';
export const OPENING_BILLS_SHEET = 'openingBills';

export type MigrationSheetKey =
  'apartments' | 'rooms' | 'leases' | 'openingBills';
