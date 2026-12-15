import { businessContext } from '../../shared/database/business-context';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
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
    if (!entry.scope && process.env.APARTMENT_MODE === 'true')
      entry = { ...entry, scope: 'account' };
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
