import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';

/** 游标仅承载最后一条排序键。范围、版本、业务日或筛选变化时无法继续旧分页。 */
export function workspaceCursor(secret: string, scope: string) {
  const sign = (value: string) =>
    createHmac('sha256', secret)
      .update('workspace-v1\n')
      .update(scope)
      .update('\n')
      .update(value)
      .digest();
  function encode(key: string) {
    const value = Buffer.from(key).toString('base64url');
    return value + '.' + sign(value).toString('base64url');
  }
  function decode(cursor?: string) {
    if (!cursor) return '';
    if (!/^[\w-]+\.[\w-]{43}$/.test(cursor))
      throw new BadRequestException('游标格式错误');
    const [value, signature] = cursor.split('.');
    if (
      !timingSafeEqual(
        Buffer.from(sign(value).toString('base64url')),
        Buffer.from(signature),
      )
    )
      throw new ConflictException('经营范围或筛选已变化，请从第一页重新查询');
    return Buffer.from(value, 'base64url').toString('utf8');
  }
  return { encode, decode };
}
