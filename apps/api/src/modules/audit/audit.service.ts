import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  OperationAudit,
  OperationAuditOutcome,
} from './entities/operation-audit.entity';

export interface OperationAuditEntry {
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

  record(entry: OperationAuditEntry, manager?: EntityManager) {
    const repository = manager
      ? manager.getRepository(OperationAudit)
      : this.auditsRepository;
    return repository.save({
      action: entry.action,
      actorId: entry.actorId ?? null,
      outcome: entry.outcome ?? OperationAuditOutcome.SUCCESS,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      details: entry.details ?? null,
    });
  }
}
