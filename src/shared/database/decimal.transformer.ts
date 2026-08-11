import { ValueTransformer } from 'typeorm';

/** decimal 列与 number 互转（PostgreSQL decimal 读出为 string）；undefined 保持 undefined 以使用数据库默认值 */
export const decimalTransformer: ValueTransformer = {
  to: (value?: number | null) => (value === undefined ? undefined : value),
  from: (value?: string | null) =>
    value === null || value === undefined ? null : Number(value),
};
