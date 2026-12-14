import {
  ArgumentsHost,
  BadRequestException,
  HttpException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EntityNotFoundError, QueryFailedError } from 'typeorm';
import { HttpExceptionFilter } from './http-exception.filter';

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter();
  let logError: jest.SpyInstance;

  /** 构造带 method/originalUrl 请求与可断言响应的 ArgumentsHost 桩 */
  const createHost = () => {
    const status = jest.fn();
    const json = jest.fn();
    const response = { status, json, getHeader: () => 'trace-1' };
    status.mockReturnValue(response);
    json.mockReturnValue(response);
    const request = {
      method: 'GET',
      originalUrl: '/api/v1/staff/apartments?token=secret',
      route: { path: '/api/v1/staff/apartments' },
      user: { id: 'actor-1' },
    };
    return {
      host: {
        switchToHttp: () => ({
          getResponse: () => response,
          getRequest: () => request,
        }),
      } as unknown as ArgumentsHost,
      status,
      json,
    };
  };

  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(() => {
    logError.mockRestore();
  });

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

  it('未知异常返回 500 时落 error 日志（含请求上下文与堆栈）', () => {
    const { host, status, json } = createHost();
    const boom = new Error('boom');

    filter.catch(boom, host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      message: '服务器内部错误',
    });
    const message = String(logError.mock.calls[0][0]);
    expect(JSON.parse(message)).toMatchObject({
      method: 'GET',
      status: 500,
      requestId: 'trace-1',
      actorId: 'actor-1',
      route: '/api/v1/staff/apartments',
      reason: expect.stringContaining('http-exception.filter.spec.ts'),
    });
    expect(message).not.toMatch(/secret|boom/);
  });

  it('数据库事务失败保留 SQLSTATE，不记录 SQL、证件号或参数', () => {
    const cause = Object.assign(new Error('password=secret-789'), {
      code: '40P01',
    });
    filter.catch(
      new QueryFailedError(
        'SELECT private_data',
        ['110101199901010011'],
        cause,
      ),
      createHost().host,
    );
    const output = JSON.stringify(logError.mock.calls);
    expect(output).toContain('40P01');
    expect(output).not.toMatch(/private_data|secret-789|110101199901010011/);
  });

  it('非 Error 异常不直接记录抛出的值', () => {
    filter.catch('token=secret', createHost().host);
    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining('"reason":"unknown"'),
    );
    expect(JSON.stringify(logError.mock.calls)).not.toContain('secret');
  });

  it.each([
    'timeout exceeded when trying to connect',
    'Connection terminated due to connection timeout',
  ])('数据库获取连接失败不暴露驱动信息 %s', (reason) => {
    expect(filter.normalize(new Error(reason))).toEqual({
      status: 503,
      message: '数据库连接暂时不可用',
    });
  });

  it('4xx 客户端错误不写日志', () => {
    const { host } = createHost();

    filter.catch(new NotFoundException('房间不存在'), host);

    expect(logError).not.toHaveBeenCalled();
  });

  it('数据库冲突映射为 409 时不写日志', () => {
    const { host } = createHost();
    const error = Object.assign(new QueryFailedError('', [], new Error()), {
      code: '23505',
    });

    filter.catch(error, host);

    expect(logError).not.toHaveBeenCalled();
  });
});
