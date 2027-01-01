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

  /** 只提取当前公寓预订的变更日期和备注，不暴露完整审计详情。 */
  async bookingEvents(id: string) {
    const current = businessContext.getStore();
    if (!current) throw new Error('缺少公寓上下文');
    const rows = await this.auditsRepository.find({
      where: {
        apartmentId: current.apartmentId,
        targetId: id,
        action: In(['booking.change', 'booking.refund']),
      },
      select: { id: true, createdAt: true, action: true, details: true },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    return rows.map(({ details, ...row }) =>
      row.action !== 'booking.change'
        ? row
        : {
            ...row,
            previous:
              typeof details?.previous === 'string'
                ? details.previous.slice(0, 10)
                : undefined,
            checkInDate:
              typeof details?.checkInDate === 'string'
                ? details.checkInDate.slice(0, 10)
                : undefined,
            note: typeof details?.note === 'string' ? details.note : undefined,
          },
    );
  }
  /** 仅向当前公寓的租约详情提供作废时间和原因。 */
  async leaseVoidRecord(id: string) {
    const current = businessContext.getStore();
    if (!current) throw Error('缺少公寓上下文');
    const row = await this.auditsRepository.findOne({
      where: {
        apartmentId: current.apartmentId,
        targetId: id,
        targetType: 'lease',
        action: 'lease.void',
      },
      select: { createdAt: true, details: true },
      order: { createdAt: 'DESC' },
    });
    return {
      voidedAt: row?.createdAt,
      voidReason:
        typeof row?.details?.reason === 'string'
          ? row.details.reason
          : undefined,
    };
  }

  async cancelledCheckouts(id: string) {
    const current = businessContext.getStore();
    if (!current) throw Error('缺少公寓上下文');
    const rows = await this.auditsRepository.find({
      where: {
        apartmentId: current.apartmentId,
        targetId: id,
        targetType: 'lease',
        action: 'lease.checkout.cancel',
      },
      select: { createdAt: true, details: true },
      order: { createdAt: 'DESC' },
    });
    return rows.flatMap((r) =>
      typeof r.details?.terminateDate === 'string'
        ? [{ createdAt: r.createdAt, terminateDate: r.details.terminateDate }]
        : [],
    );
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
