import { EntityManager, EntityNotFoundError, In } from 'typeorm';
import { Bill } from '../entities/bill.entity';
import { requireSettlementBills } from './settlement-queries';

describe('结算账单批量复核', () => {
  function setup(rows: { id: string }[]) {
    const findBy = jest.fn().mockResolvedValue(rows);
    const getRepository = jest.fn(() => ({ findBy }));
    const manager = { getRepository } as unknown as EntityManager;
    return { manager, findBy, getRepository };
  }

  it('换房两组合并查询，按主键取回原单，重复 ID 只查一次', async () => {
    const { manager, findBy, getRepository } = setup([
      { id: 'new' },
      { id: 'old' },
    ]);
    const bills = await requireSettlementBills(manager, ['old', 'new', 'old']);
    expect(getRepository).toHaveBeenCalledWith(Bill);
    expect(findBy).toHaveBeenCalledTimes(1);
    expect(findBy).toHaveBeenCalledWith({ id: In(['old', 'new']) });
    expect(bills.get('old')).toEqual({ id: 'old' });
    expect(bills.get('new')).toEqual({ id: 'new' });
  });

  it('任一账单缺失时保持单笔读取的失败语义', async () => {
    const { manager } = setup([{ id: 'old' }]);
    await expect(
      requireSettlementBills(manager, ['old', 'missing']),
    ).rejects.toThrow(EntityNotFoundError);
  });

  it('无待结算项时不查库', async () => {
    const { manager, getRepository } = setup([]);
    await expect(requireSettlementBills(manager, [])).resolves.toEqual(
      new Map(),
    );
    expect(getRepository).not.toHaveBeenCalled();
  });
});
