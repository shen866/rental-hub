import { businessContext } from '../../shared/database/business-context';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository, In } from 'typeorm';
import {
  OperationAudit,
  OperationAuditOutcome,
} from './entities/operation-audit.entity';

export interface OperationAuditEntry {
  apartmentId?: string;
  membershipId?: string;
  scope?: string;
  action: string;
  actorId?: string | null;
  outcome?: OperationAuditOutcome;
  targetType?: string;
  targetId?: string;
  details?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(OperationAudit)
    private readonly auditsRepository: Repository<OperationAudit>,
  ) {}

  /** 仅允许从当前公寓查询指定单据的复制时间，不向普通成员暴露审计详情。 */
  statementCopies(id: string) {
    const current = businessContext.getStore();
    if (!current) throw new Error('缺少公寓上下文');
    return this.auditsRepository.find({
      where: {
        apartmentId: current.apartmentId,
        targetId: id,
        targetType: 'statement',
        action: 'statement.copy',
      },
      select: { id: true, createdAt: true },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
  }
  /** 只返回当前公寓预订的业务事件和时间，不暴露审计详情。 */
  bookingEvents(id: string) {
    const current = businessContext.getStore();
    if (!current) throw new Error('缺少公寓上下文');
    return this.auditsRepository.find({
      where: {
        apartmentId: current.apartmentId,
        targetId: id,
        action: In(['booking.change', 'booking.refund']),
      },
      select: { id: true, createdAt: true, action: true },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
  }
  /** 经营事务从授权上下文取经办身份，登录等账号操作不继承任何公寓。 */
  record(entry: OperationAuditEntry, manager?: EntityManager) {
    const current = businessContext.getStore();
    if (current && !entry.scope)
      entry = {
        ...entry,
        scope: current.membershipId ? 'apartment' : 'system',
        apartmentId: current.apartmentId,
        membershipId: current.membershipId,
        actorId: current.actorId,
      };
    if (!entry.scope) entry = { ...entry, scope: 'account' };
    const repository = manager
      ? manager.getRepository(OperationAudit)
      : this.auditsRepository;
    return repository.save({
      ...(entry.scope && {
        scope: entry.scope,
        apartmentId: entry.apartmentId,
        membershipId: entry.membershipId,
      }),
      action: entry.action,
      actorId: entry.actorId ?? null,
      outcome: entry.outcome ?? OperationAuditOutcome.SUCCESS,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      details: entry.details ?? null,
    });
  }
}
