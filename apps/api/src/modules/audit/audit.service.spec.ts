import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AuditService } from './audit.service';
import { OperationAudit } from './entities/operation-audit.entity';

describe('AuditService', () => {
  it('写入操作审计且不填充敏感内容', async () => {
    const save = jest.fn();
    const module = await Test.createTestingModule({
      providers: [
        AuditService,
        { provide: getRepositoryToken(OperationAudit), useValue: { save } },
      ],
    }).compile();
    const service = module.get(AuditService);
    await service.record({
      action: 'auth.login',
      actorId: 'user-1',
      targetType: 'user',
      targetId: 'user-1',
    });
    expect(save).toHaveBeenCalledWith({
      scope: 'account',
      action: 'auth.login',
      actorId: 'user-1',
      outcome: 'SUCCESS',
      targetType: 'user',
      targetId: 'user-1',
      details: null,
    });
  });
});
