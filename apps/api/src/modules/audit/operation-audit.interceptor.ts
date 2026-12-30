import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  SESSION_SCOPE,
  type Scope,
} from '../../common/decorators/session-scope.decorator';
import type { JwtPayload } from '../../common/guards/jwt-auth.guard';
import { from, lastValueFrom, Observable } from 'rxjs';
import { OperationAuditOutcome } from './entities/operation-audit.entity';
import { AuditService, OperationAuditEntry } from './audit.service';

// 结束当前会话的操作必须在业务事务内提交成功审计，提交后已不能重新授权。
export const TransactionalSuccessAudit = Reflector.createDecorator<boolean>();
const WRITE_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

@Injectable()
export class OperationAuditInterceptor implements NestInterceptor {
  constructor(
    private readonly audit: AuditService,
    private readonly reflector: Reflector,
  ) {}

  /** 为每个写请求持久化操作者、目标、时间与结果，不记录请求体。 */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{
      claims?: JwtPayload;
      method: string;
      path: string;
      route?: { path?: string };
      params?: Record<string, string>;
      user?: { id?: string; sub?: string };
    }>();
    if (!WRITE_METHODS.has(request.method)) return next.handle();

    const scope = this.reflector.getAllAndOverride<Scope>(SESSION_SCOPE, [
      context.getHandler(),
      context.getClass(),
    ]);
    const entry: OperationAuditEntry = {
      ...this.auditIdentity(scope, request.claims),
      action: `${request.method} ${request.route?.path ?? request.path}`,
      actorId: request.user?.id ?? request.user?.sub ?? null,
      targetType: context.getClass().name.replace('Controller', ''),
      targetId: request.params?.id ?? request.params?.leaseId,
    };
    return from(
      this.auditAfterRequest(
        next,
        entry,
        this.reflector.get(TransactionalSuccessAudit, context.getHandler()),
      ),
    );
  }

  /** 管理请求没有经营事务，从已验证的会话取得身份，不能信任请求体中的公寓编号。 */
  private auditIdentity(
    scope: Scope | undefined,
    claims?: JwtPayload,
  ): Partial<OperationAuditEntry> {
    if (scope === 'business' || scope === 'apartment')
      return {
        scope: 'apartment',
        apartmentId: claims?.apartmentId,
        membershipId: claims?.membershipId,
      };
    if (scope === 'platform' || scope === 'model') return { scope: 'platform' };
    return { scope: 'account' };
  }

  private async auditAfterRequest(
    next: CallHandler,
    entry: OperationAuditEntry,
    transactional = false,
  ): Promise<unknown> {
    try {
      const result: unknown = await lastValueFrom(next.handle());
      if (!transactional) await this.audit.record(entry);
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
