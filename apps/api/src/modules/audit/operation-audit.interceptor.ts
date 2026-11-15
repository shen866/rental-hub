import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { from, lastValueFrom, Observable } from 'rxjs';
import { OperationAuditOutcome } from './entities/operation-audit.entity';
import { AuditService, OperationAuditEntry } from './audit.service';

const WRITE_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

@Injectable()
export class OperationAuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  /** 为每个写请求持久化操作者、目标、时间与结果，不记录请求体。 */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{
      method: string;
      path: string;
      route?: { path?: string };
      params?: Record<string, string>;
      user?: { id?: string; sub?: string };
    }>();
    if (!WRITE_METHODS.has(request.method)) return next.handle();

    const entry: OperationAuditEntry = {
      action: `${request.method} ${request.route?.path ?? request.path}`,
      actorId: request.user?.id ?? request.user?.sub ?? null,
      targetType: context.getClass().name.replace('Controller', ''),
      targetId: request.params?.id ?? request.params?.leaseId,
    };
    return from(this.auditAfterRequest(next, entry));
  }

  private async auditAfterRequest(
    next: CallHandler,
    entry: OperationAuditEntry,
  ): Promise<unknown> {
    try {
      const result: unknown = await lastValueFrom(next.handle());
      await this.audit.record(entry);
      return result;
    } catch (error) {
      await this.audit.record({
        ...entry,
        outcome: OperationAuditOutcome.FAILURE,
      });
      throw error;
    }
  }
}
