import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { EntityNotFoundError, QueryFailedError } from 'typeorm';

interface NormalizedError {
  status: number;
  message: string;
  /** 业务异常的附加字段（如退房 blocked 时的待清租约列表） */
  extra?: Record<string, unknown>;
}

/** 统一异常响应格式：{ statusCode, message, ...extra }，并映射数据库错误 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, message, extra } = this.normalize(exception);
    response.status(status).json({ statusCode: status, message, ...extra });
  }

  /** 将各类异常归一化为 HTTP 状态码与消息 */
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
    if (exception instanceof EntityNotFoundError) {
      return { status: HttpStatus.NOT_FOUND, message: '数据不存在' };
    }
    if (exception instanceof QueryFailedError) {
      const code = (exception as { code?: string }).code;
      if (code === '23505') {
        return { status: HttpStatus.CONFLICT, message: '数据已存在' };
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
