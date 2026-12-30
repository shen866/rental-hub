import {
  builtins,
  getTypeParser,
  type TypeId,
  type TypeFormat,
} from 'pg-types';
import { Raw } from 'typeorm';

/**
 * 旧表的 timestamp 保存 UTC 时间点。pg 默认按 Node 本地时区解释，
 * 因而只在本项目的连接池中为这类文本值补上 UTC，保留 date 和 timestamptz 的解析。
 */
export const postgresTime = {
  options: '-c timezone=UTC',
  types: {
    getTypeParser(oid: TypeId, format: TypeFormat = 'text') {
      const parse = getTypeParser(oid, format) as (value: string) => unknown;
      if (oid !== builtins.TIMESTAMP || format !== 'text') return parse;
      return (value: string) =>
        parse(value.includes(':') ? value + 'Z' : value);
    },
  },
};

/** timestamp 比较须保留 UTC 边界，避免 pg 发送本地时间后被数据库忽略偏移量。 */
export function recordedSince(since: Date) {
  return Raw<Date>((column) => `${column} >= :recordedSince`, {
    recordedSince: since.toISOString(),
  });
}
