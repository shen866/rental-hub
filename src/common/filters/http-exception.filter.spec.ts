import {
  BadRequestException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { EntityNotFoundError, QueryFailedError } from 'typeorm';
import { HttpExceptionFilter } from './http-exception.filter';

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter();

  it('HttpException 透传状态码与消息', () => {
    expect(filter.normalize(new NotFoundException('房间不存在'))).toEqual({
      status: 404,
      message: '房间不存在',
    });
  });

  it('class-validator 的数组消息拼接为字符串', () => {
    const exception = new BadRequestException(['name 必填', 'phone 格式错误']);
    expect(filter.normalize(exception)).toEqual({
      status: 400,
      message: 'name 必填; phone 格式错误',
    });
  });

  it('EntityNotFoundError 映射为 404', () => {
    const error = new EntityNotFoundError('User', { id: '1' });
    expect(filter.normalize(error)).toEqual({
      status: 404,
      message: '数据不存在',
    });
  });

  it('唯一约束冲突 23505 映射为 409', () => {
    const error = Object.assign(new QueryFailedError('', [], new Error()), {
      code: '23505',
    });
    expect(filter.normalize(error)).toEqual({
      status: 409,
      message: '数据已存在',
    });
  });

  it('外键约束 23503 映射为 400', () => {
    const error = Object.assign(new QueryFailedError('', [], new Error()), {
      code: '23503',
    });
    expect(filter.normalize(error)).toEqual({
      status: 400,
      message: '数据仍被关联使用',
    });
  });

  it('对象形式的异常体透传附加字段（剔除 error/statusCode 噪声）', () => {
    const exception = new HttpException(
      { message: '公寓内存在生效中的租约', blockedLeases: [{ leaseId: 'l1' }] },
      409,
    );
    expect(filter.normalize(exception)).toEqual({
      status: 409,
      message: '公寓内存在生效中的租约',
      extra: { blockedLeases: [{ leaseId: 'l1' }] },
    });
  });

  it('未知异常映射为 500', () => {
    expect(filter.normalize(new Error('boom'))).toEqual({
      status: 500,
      message: '服务器内部错误',
    });
    expect(filter.normalize('boom')).toEqual({
      status: 500,
      message: '服务器内部错误',
    });
  });

  it('HttpException 子类保留自定义状态码', () => {
    class Teapot extends HttpException {
      constructor() {
        super('teapot', 418);
      }
    }
    expect(filter.normalize(new Teapot()).status).toBe(418);
  });
});
