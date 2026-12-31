import { requestContext } from '../request-log';
import { diagnostic, isConnectionTimeout } from '../utils/diagnostic';
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { EntityNotFoundError, QueryFailedError } from 'typeorm';

interface NormalizedError {
  status: number;
  message: string;
  /** 业务异常的附加字段（如退房 blocked 时的待清租约列表） */
  extra?: Record<string, unknown>;
}

/** 5xx 阈值：达到及以上的状态码视为服务端错误，必须落日志 */
const SERVER_ERROR_MIN_STATUS: number = HttpStatus.INTERNAL_SERVER_ERROR;

/** 统一异常响应格式：{ statusCode, message, ...extra }，并映射数据库错误 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  /** 关联响应追踪号和安全错误摘要，原始异常不写入日志。 */
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();
    const { status, message, extra } = this.normalize(exception);

    if (status >= SERVER_ERROR_MIN_STATUS)
      this.logger.error(
        JSON.stringify({
          ...requestContext(request, response),
          status,
          reason: diagnostic(exception),
        }),
      );
    response.status(status).json({ statusCode: status, message, ...extra });
  }

  /**
   * 将各类异常归一化为 HTTP 状态码与消息
   */
  normalize(exception: unknown): NormalizedError {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') return { status, message: body };
      const {
        message: rawMessage,
        error: _error,
        statusCode: _statusCode,
        ...rest
      } = body as Record<string, unknown>;
      const message = rawMessage ?? exception.message;
      return {
        status,
        message: Array.isArray(message)
          ? message.join('; ')
          : (message as string),
        extra: Object.keys(rest).length > 0 ? rest : undefined,
      };
    }
    // pg-pool 在排队和建连超时时抛普通 Error，没有 PostgreSQL SQLSTATE。
    if (isConnectionTimeout(exception)) {
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        message: '数据库连接暂时不可用',
      };
    }
    if (exception instanceof EntityNotFoundError) {
      return { status: HttpStatus.NOT_FOUND, message: '数据不存在' };
    }
    if (exception instanceof QueryFailedError) {
      const { code, constraint } = exception as {
        code?: string;
        constraint?: string;
      };
      if (code === 'P4101')
        return {
          status: 409,
          message: '所有者房间总数超出上限，请减少新增房间或联系系统管理员',
        };
      if (code === '23505') {
        const message =
          constraint === 'uq_leases_room_active'
            ? '房间已有占用租约，仅空置房间可以签约'
            : '数据已存在';
        return { status: HttpStatus.CONFLICT, message };
      }
      if (code === '23503') {
        return { status: HttpStatus.BAD_REQUEST, message: '数据仍被关联使用' };
      }
    }
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: '服务器内部错误',
    };
  }
}
