import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../audit';
import { Landlord } from './entities/landlord.entity';
import { LandlordsService } from './landlords.service';

describe('LandlordsService 敏感资料审计', () => {
  it('更新银行资料只审计字段名和操作者，不记录账户值', async () => {
    const repository = {
      findOne: jest.fn().mockResolvedValue({
        id: 'landlord-1',
        phone: '13000000000',
      }),
      update: jest.fn(),
    };
    const dataSource = {
      transaction: jest.fn(
        (callback: (manager: { getRepository: () => unknown }) => unknown) =>
          callback({ getRepository: () => repository }),
      ),
    } as unknown as DataSource;
    const audit = { record: jest.fn() };
    const service = new LandlordsService(
      repository as unknown as Repository<Landlord>,
      dataSource,
      audit as unknown as AuditService,
    );

    await service.update(
      'landlord-1',
      { bankAccount: 'SYNTHETIC_BANK_ACCOUNT' },
      'operator-1',
    );

    expect(audit.record).toHaveBeenCalledWith(
      {
        action: 'landlord.update',
        actorId: 'operator-1',
        targetType: 'landlord',
        targetId: 'landlord-1',
        details: { fields: ['bankAccount'] },
      },
      expect.anything(),
    );
    expect(JSON.stringify(audit.record.mock.calls[0][0])).not.toContain(
      'SYNTHETIC_BANK_ACCOUNT',
    );
  });
});
