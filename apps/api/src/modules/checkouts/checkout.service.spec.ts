import { RentSettlementService } from './services/rent-settlement.service';
import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { ApartmentsService } from '../apartments';
import { Room } from '../apartments/entities/room.entity';
import { Bill, BillSource, BillStatus } from '../bills/entities/bill.entity';
import { BillItem } from '../bills/entities/bill-item.entity';
import { PaymentsService } from '../bills';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../leases/entities/deposit-transaction.entity';
import { DepositType } from '../leases/entities/deposit.entity';
import { Lease, LeaseStatus } from '../leases/entities/lease.entity';
import { DepositService } from '../leases';
import { MasterLease } from '../master-leases/entities/master-lease.entity';
import { CheckoutService } from './checkout.service';
import { OutboxPublisher } from '../events/outbox-publisher.service';
import { Checkout, CheckoutStatus } from './entities/checkout.entity';
import { Settlement, SettlementStatus } from './entities/settlement.entity';
import { TerminationReason } from './termination-reason.enum';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
};

const createRepoMock = (idPrefix: string): RepoMock => {
  let seq = 0;
  return {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn((data) => data),
    save: jest.fn((data) =>
      Array.isArray(data)
        ? data.map((item) => ({ id: `${idPrefix}${++seq}`, ...item }))
        : { id: `${idPrefix}${++seq}`, ...data },
    ),
    update: jest.fn(),
    delete: jest.fn(),
  };
};

const utc = (value: string) => new Date(`${value}T00:00:00Z`);

describe('CheckoutService', () => {
  let service: CheckoutService;
  let checkoutRepo: RepoMock;
  let settlementRepo: RepoMock;
  let leaseRepo: RepoMock;
  let roomRepo: RepoMock;
  let billRepo: RepoMock;
  let billItemsRepo: RepoMock;
  let depositTransactionRepo: RepoMock;
  let rentSettlement: { buildSettlementItems: jest.Mock };
  let depositService: {
    findByLeaseId: jest.Mock;
    nonBillChargeTotal: jest.Mock;
    syncChargeFromBill: jest.Mock;
    recordTransaction: jest.Mock;
    remove: jest.Mock;
  };
  let apartmentsService: { setCurrentMasterLease: jest.Mock };

  /**
   * 一次性退租（非 initiateOnly），收窄出完整结算结果类型；
   * 两阶段流程（initiateOnly + settleCheckout）见 describe('settleCheckout')
   */
  async function terminateFully(
    leaseId: string,
    dto: Parameters<CheckoutService['terminateLease']>[1],
    userId = 'u1',
  ) {
    const result = await service.terminateLease(leaseId, dto, userId);
    if (!('settlementId' in result)) throw new Error('预期一次性退租完成结算');
    return result;
  }

  async function settleCheckout(
    checkoutId: string,
    dto: Parameters<CheckoutService['settleCheckout']>[2],
    userId = 'u1',
  ) {
    const result = await service.settleCheckout(checkoutId, userId, dto);
    if (!('settlementId' in result))
      throw new Error('预期 settleCheckout 返回结算结果');
    return result;
  }

  const buildLease = (overrides: Partial<Lease> = {}): Lease =>
    ({
      id: 'l1',
      roomId: 'r1',
      tenantId: 't1',
      startDate: utc('2025-01-01'),
      endDate: utc('2025-06-30'),
      rentAmount: 3000,
      depositAmount: 3000,
      keyDepositAmount: 100,
      rentCycle: 'MONTHLY',
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      status: LeaseStatus.ACTIVE,
      ...overrides,
    }) as Lease;

  const mockRentResult = (overrides: Record<string, unknown> = {}) => ({
    rentItems: [],
    utilityItems: [],
    rentAdjustmentAmount: 0,
    utilityAmount: 0,
    rentSettlementMode: 'MONTHLY',
    dailyRent: null,
    dailyRentStartDate: null,
    dailyRentDays: 0,
    ...overrides,
  });

  beforeEach(async () => {
    checkoutRepo = createRepoMock('c');
    settlementRepo = createRepoMock('s');
    leaseRepo = createRepoMock('l');
    roomRepo = createRepoMock('r');
    billRepo = createRepoMock('b');
    billItemsRepo = createRepoMock('i');
    depositTransactionRepo = createRepoMock('tx');
    const masterLeaseRepo = createRepoMock('ml');
    // 缺省无未收周期账单（sumUnpaidPeriodic 查询）
    billRepo.find.mockResolvedValue([]);

    rentSettlement = {
      buildSettlementItems: jest.fn().mockResolvedValue(mockRentResult()),
    };
    depositService = {
      findByLeaseId: jest.fn().mockResolvedValue([]),
      nonBillChargeTotal: jest.fn().mockResolvedValue(0),
      syncChargeFromBill: jest.fn(),
      recordTransaction: jest.fn(),
      remove: jest.fn(),
    };
    const paymentsService = { refreshBillTotals: jest.fn() };
    apartmentsService = { setCurrentMasterLease: jest.fn() };

    const repoMap = new Map<unknown, RepoMock>([
      [Checkout, checkoutRepo],
      [Settlement, settlementRepo],
      [Lease, leaseRepo],
      [Room, roomRepo],
      [Bill, billRepo],
      [BillItem, billItemsRepo],
      [DepositTransaction, depositTransactionRepo],
      [MasterLease, masterLeaseRepo],
    ]);
    const getRepository = jest.fn((entity: unknown) => {
      const repo = repoMap.get(entity);
      if (!repo) throw new Error(`missing repo mock for ${String(entity)}`);
      return repo;
    });
    const dataSource = {
      getRepository,
      // 账单编号取号的咨询锁（allocateBillRef）
      query: jest.fn().mockResolvedValue([]),
      transaction: jest.fn((cb: (manager: EntityManager) => unknown) =>
        cb({ getRepository, query: jest.fn().mockResolvedValue([]) } as never),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CheckoutService,
        { provide: RentSettlementService, useValue: rentSettlement },
        { provide: DataSource, useValue: dataSource },
        { provide: PaymentsService, useValue: paymentsService },
        { provide: DepositService, useValue: depositService },
        { provide: ApartmentsService, useValue: apartmentsService },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    service = module.get(CheckoutService);
  });

  describe('terminateLease（退租轧差结算编排）', () => {
    it('完整结算：租金/水电/押金/定损合并为一张轧差结算账单，快照与状态置终', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease());
      rentSettlement.buildSettlementItems.mockResolvedValue(
        mockRentResult({
          rentItems: [
            {
              category: 'RENT',
              name: '按完整月结算调整',
              amount: -500,
            },
          ],
          utilityItems: [
            { category: 'UTILITY', name: '水费（尾期实算）', amount: 100 },
          ],
          rentAdjustmentAmount: -500,
          utilityAmount: 100,
        }),
      );
      depositService.findByLeaseId.mockResolvedValue([
        {
          id: 'd1',
          leaseId: 'l1',
          type: DepositType.ROOM,
          amount: 1000,
          paidAmount: 1000,
          status: 'PAID',
          billId: 'db1',
        },
      ]);
      // voidDepositBillIfOpen 的押金账单查询：已结清不作废
      billRepo.findOne.mockResolvedValue({ id: 'db1', status: 'PAID' });
      billRepo.find.mockResolvedValue([
        { id: 'pb1', totalAmount: 1200, paidAmount: 0 },
      ]);

      const result = await terminateFully(
        'l1',
        {
          terminateDate: '2025-03-15',
          terminationReason: TerminationReason.MUTUAL,
          damageDeduction: 100,
          inspectionNote: '墙面污损',
        },
        'u1',
      );

      // 提前退租（退租日早于结束日）
      expect(result.isEarly).toBe(true);
      // 结算账单：租金调整 -500 + 水电 100 + 应退押金 -1000 + 定损 100 = -1300
      expect(billRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          leaseId: 'l1',
          source: BillSource.SETTLEMENT,
          billingDate: utc('2025-03-15'),
          dueDate: utc('2025-03-15'),
        }),
      );
      const items = billItemsRepo.save.mock.calls[0][0] as Array<{
        name: string;
        amount: number;
      }>;
      expect(items.map((item) => [item.name, item.amount])).toEqual([
        ['按完整月结算调整', -500],
        ['水费（尾期实算）', 100],
        ['应退押金（房租押金）', -1000],
        ['损坏扣款（验收定损）', 100],
      ]);
      expect(result.settlementNetAmount).toBe(-1300);
      // 押金全额记 REFUND 流水并关联验收单
      expect(depositService.recordTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          depositId: 'd1',
          type: DepositTransactionType.REFUND,
          amount: 1000,
          checkoutId: expect.any(String),
        }),
        expect.anything(),
      );
      // 结算快照：净额 -1300，周期账单未收 1200 不参与轧差
      expect(settlementRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          leaseId: 'l1',
          settlementNetAmount: -1300,
          unpaidAmount: 1200,
          outstandingAmount: 1200,
          depositAppliedAmount: 0,
          depositReturnedAmount: 1000,
          damageAmount: 100,
          status: SettlementStatus.SETTLED,
        }),
      );
      // 验收单 → SETTLED 并记录结算账单
      expect(checkoutRepo.update).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          status: CheckoutStatus.SETTLED,
          settlementBillId: expect.any(String),
        }),
      );
      expect(roomRepo.update).toHaveBeenCalledWith('r1', { status: 'VACANT' });
      expect(leaseRepo.update).toHaveBeenCalledWith('l1', {
        status: 'TERMINATED',
        terminatedAt: expect.any(Date),
      });
      expect(result.unpaidPeriodicAmount).toBe(1200);
    });

    it('无任何结算条目时不建结算账单', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease());

      const result = await terminateFully(
        'l1',
        { terminateDate: '2025-07-01' },
        'u1',
      );

      expect(billRepo.save).not.toHaveBeenCalled();
      expect(result.settlementBillId).toBeNull();
      expect(result.settlementNetAmount).toBe(0);
      expect(checkoutRepo.update).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ settlementBillId: null }),
      );
    });

    it('未收押金的账单作废且押金记录删除，不产生退付条目', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease());
      depositService.findByLeaseId.mockResolvedValue([
        {
          id: 'd1',
          leaseId: 'l1',
          type: DepositType.ROOM,
          amount: 1000,
          paidAmount: 0,
          status: 'UNPAID',
          billId: 'db1',
        },
      ]);
      billRepo.findOne.mockResolvedValue({
        id: 'db1',
        status: 'UNPAID',
        source: BillSource.DEPOSIT,
      });

      const result = await terminateFully(
        'l1',
        { terminateDate: '2025-07-01' },
        'u1',
      );

      expect(billItemsRepo.update).toHaveBeenCalledWith(
        { billId: 'db1' },
        { amount: 0 },
      );
      expect(billRepo.update).toHaveBeenCalledWith('db1', {
        status: 'VOID',
        totalAmount: 0,
      });
      expect(depositService.remove).toHaveBeenCalledWith(
        'd1',
        expect.anything(),
      );
      expect(depositService.recordTransaction).not.toHaveBeenCalled();
      expect(result.depositReturnedAmount).toBe(0);
    });

    it('首期合并账单：未收押金条目收敛为零并重算账单，不整单作废', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease());
      depositService.findByLeaseId.mockResolvedValue([
        {
          id: 'd1',
          leaseId: 'l1',
          type: DepositType.ROOM,
          amount: 1000,
          paidAmount: 0,
          status: 'UNPAID',
          billId: 'pb1',
          itemId: 'i-deposit',
        },
      ]);
      billRepo.findOne.mockResolvedValue({
        id: 'pb1',
        status: 'UNPAID',
        source: BillSource.PERIODIC,
        openingPaidAmount: 0,
        items: [
          { id: 'i-rent', category: 'RENT', amount: 3000 },
          { id: 'i-deposit', category: 'DEPOSIT', amount: 1000 },
        ],
        payments: [],
      });

      await service.terminateLease('l1', { terminateDate: '2025-07-01' }, 'u1');

      // 仅押金条目清零，租金条目保留；重算账单总额状态
      expect(billItemsRepo.update).toHaveBeenCalledWith('i-deposit', {
        amount: 0,
      });
      expect(billItemsRepo.update).not.toHaveBeenCalledWith(
        { billId: 'pb1' },
        { amount: 0 },
      );
      expect(billRepo.update).not.toHaveBeenCalledWith(
        'pb1',
        expect.objectContaining({ status: BillStatus.VOID }),
      );
      expect(depositService.remove).toHaveBeenCalledWith(
        'd1',
        expect.anything(),
      );
    });

    it('到期后退租（退租日晚于结束日）isEarly=false', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease());

      const result = await terminateFully(
        'l1',
        { terminateDate: '2025-07-01' },
        'u1',
      );
      expect(result.isEarly).toBe(false);
    });

    it('自动续租的不定期租约（endDate 为 null）退租不构成违约 isEarly=false', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease({ endDate: null }));

      const result = await terminateFully(
        'l1',
        { terminateDate: '2026-03-01' },
        'u1',
      );
      expect(result.isEarly).toBe(false);
    });

    it('提前退租缺少发起方式时拒绝，不创建结算', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease());
      await expect(
        service.terminateLease('l1', { terminateDate: '2025-03-15' }, 'u1'),
      ).rejects.toThrow('提前退租请选择退租发起方式');
      expect(checkoutRepo.save).not.toHaveBeenCalled();
    });

    it.each([
      [TerminationReason.TENANT, '2025-03-15', utc('2025-06-30'), 3000, 0],
      [TerminationReason.LANDLORD, '2025-03-15', utc('2025-06-30'), 0, 3000],
      [TerminationReason.MUTUAL, '2025-03-15', utc('2025-06-30'), 0, 0],
      ...Object.values(TerminationReason).flatMap((reason) => [
        [reason, '2025-06-30', utc('2025-06-30'), 0, 0] as const,
        [reason, '2025-07-01', utc('2025-06-30'), 0, 0] as const,
        [reason, '2025-07-01', null, 0, 0] as const,
      ]),
    ] as const)(
      '责任与金额：%s，退租日 %s，结束日 %s',
      async (reason, date, endDate, penalty, compensation) => {
        leaseRepo.findOne.mockResolvedValue(buildLease({ endDate }));
        const result = await terminateFully(
          'l1',
          { terminateDate: date, terminationReason: reason },
          'u1',
        );
        expect(result).toMatchObject({
          tenantPenaltyAmount: penalty,
          landlordCompensationAmount: compensation,
        });
        expect(settlementRepo.save).toHaveBeenCalledWith(
          expect.objectContaining({
            terminationReason: reason,
            tenantPenaltyAmount: penalty,
            landlordCompensationAmount: compensation,
          }),
        );
        const items = (billItemsRepo.save.mock.calls[0]?.[0] ?? []) as Array<{
          name: string;
          amount: number;
        }>;
        expect(
          items
            .filter((item) => item.name.includes('违约金'))
            .map((item) => item.amount),
        ).toEqual(penalty ? [penalty] : []);
        expect(
          items
            .filter((item) => item.name.includes('赔偿'))
            .map((item) => item.amount),
        ).toEqual(compensation ? [-compensation] : []);
      },
    );

    it('合同押金为零时单方提前退租违约金为零', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease({ depositAmount: 0 }));
      const result = await terminateFully(
        'l1',
        {
          terminateDate: '2025-03-15',
          terminationReason: TerminationReason.TENANT,
        },
        'u1',
      );
      expect(result.tenantPenaltyAmount).toBe(0);
    });

    it('非生效租约不可退租', async () => {
      leaseRepo.findOne.mockResolvedValue(
        buildLease({ status: LeaseStatus.DRAFT }),
      );
      await expect(service.terminateLease('l1', {}, 'u1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('两阶段流程（initiateOnly 发起退租 + settleCheckout 办理结算）', () => {
    it('initiateOnly：租约进入退租中（停止自动出账），生成待结算验收单；不终止租约、不释放房间', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease());

      const result = await service.terminateLease(
        'l1',
        {
          initiateOnly: true,
          terminationReason: TerminationReason.TENANT,
          terminateDate: '2025-06-15',
        },
        'u1',
      );

      expect(result).toEqual({
        leaseId: 'l1',
        checkoutId: expect.any(String),
        isEarly: true,
        terminationReason: TerminationReason.TENANT,
      });
      // 验收单：待结算，发起方式落库供结算时计算违约金
      expect(checkoutRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          leaseId: 'l1',
          status: CheckoutStatus.INSPECTED,
          terminationReason: TerminationReason.TENANT,
          terminateDate: utc('2025-06-15'),
        }),
      );
      // 租约进入退租中（由退租流程接管），房间保持占用；无结算账单/快照
      expect(leaseRepo.update).toHaveBeenCalledWith('l1', {
        status: LeaseStatus.TERMINATING,
      });
      expect(roomRepo.update).not.toHaveBeenCalled();
      expect(billRepo.save).not.toHaveBeenCalled();
      expect(settlementRepo.save).not.toHaveBeenCalled();
      expect(checkoutRepo.update).not.toHaveBeenCalled();
    });

    it('已有待结算验收单时禁止重复发起退租', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease());
      checkoutRepo.findOne.mockResolvedValue({
        id: 'c-pending',
        leaseId: 'l1',
        status: CheckoutStatus.INSPECTED,
      });

      await expect(
        service.terminateLease(
          'l1',
          { initiateOnly: true, terminationReason: TerminationReason.MUTUAL },
          'u1',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(checkoutRepo.create).not.toHaveBeenCalled();
    });

    it('settleCheckout：录入定损/终表读数，生成轧差账单与快照，验收单置 SETTLED', async () => {
      checkoutRepo.findOne.mockResolvedValueOnce({
        id: 'c9',
        leaseId: 'l1',
        status: CheckoutStatus.INSPECTED,
        terminateDate: utc('2025-06-15'),
        terminationReason: TerminationReason.MUTUAL,
      });
      leaseRepo.findOne.mockResolvedValue(buildLease());
      rentSettlement.buildSettlementItems.mockResolvedValue(
        mockRentResult({
          rentItems: [
            {
              category: 'RENT',
              name: '按完整月结算调整',
              amount: -500,
              periodStart: utc('2025-06-01'),
              periodEnd: utc('2025-06-15'),
            },
          ],
          utilityItems: [
            {
              category: 'UTILITY',
              name: '水费（尾期实算）',
              amount: 100,
              periodStart: utc('2025-06-01'),
              periodEnd: utc('2025-06-15'),
            },
          ],
          rentAdjustmentAmount: -500,
          utilityAmount: 100,
        }),
      );
      depositService.findByLeaseId.mockResolvedValue([]);

      const result = await settleCheckout('c9', {
        inspectionNote: '墙面破损',
        damageDeduction: 100,
        finalWaterReading: 130,
      });

      // 结算时录入验收与终表事实
      expect(checkoutRepo.update).toHaveBeenCalledWith(
        'c9',
        expect.objectContaining({
          inspectionNote: '墙面破损',
          damageDeduction: 100,
          finalWaterReading: 130,
        }),
      );
      // 轧差账单与快照：发起方式取自验收单落库值
      expect(billRepo.save).toHaveBeenCalled();
      expect(settlementRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          settlementNetAmount: -300,
          damageAmount: 100,
          terminationReason: TerminationReason.MUTUAL,
          status: SettlementStatus.SETTLED,
        }),
      );
      expect(checkoutRepo.update).toHaveBeenCalledWith(
        'c9',
        expect.objectContaining({
          status: CheckoutStatus.SETTLED,
          settlementBillId: expect.any(String),
        }),
      );
      // 结算完成时才终止租约、释放房间
      expect(leaseRepo.update).toHaveBeenCalledWith('l1', {
        status: 'TERMINATED',
        terminatedAt: expect.any(Date),
      });
      expect(roomRepo.update).toHaveBeenCalledWith('r1', {
        status: 'VACANT',
      });
      expect(result.settlementNetAmount).toBe(-300);
      expect(result.terminationReason).toBe(TerminationReason.MUTUAL);
    });

    it('settleCheckout：仅租客侧待结算验收单可办理', async () => {
      // 已结算不可重复办理
      checkoutRepo.findOne.mockResolvedValueOnce({
        id: 'c1',
        leaseId: 'l1',
        status: CheckoutStatus.SETTLED,
      });
      await expect(service.settleCheckout('c1', 'u1', {})).rejects.toThrow(
        BadRequestException,
      );

      // 房东侧在退房时一步完成，无办理入口
      checkoutRepo.findOne.mockResolvedValueOnce({
        id: 'c2',
        masterLeaseId: 'ml1',
        status: CheckoutStatus.INSPECTED,
      });
      await expect(service.settleCheckout('c2', 'u1', {})).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('void（作废重算状态回退）', () => {
    it('租客侧：settlement 置 VOID 留痕、结算账单作废、押金流水负冲、租约/房间回退', async () => {
      checkoutRepo.findOne
        .mockResolvedValueOnce({
          id: 'c1',
          leaseId: 'l1',
          status: CheckoutStatus.SETTLED,
          settlementBillId: 'tail1',
        })
        .mockResolvedValueOnce({ id: 'c1', leaseId: 'l1' });
      settlementRepo.findOne.mockResolvedValue({
        id: 's1',
        checkoutId: 'c1',
        status: SettlementStatus.SETTLED,
      });
      depositTransactionRepo.find.mockResolvedValue([
        {
          id: 'tx1',
          depositId: 'd1',
          type: DepositTransactionType.REFUND,
          amount: 1000,
          method: 'BANK_TRANSFER',
          checkoutId: 'c1',
        },
      ]);
      leaseRepo.findOne.mockResolvedValue(
        buildLease({
          status: LeaseStatus.TERMINATED,
          endDate: utc('2099-12-31'),
        }),
      );

      await service.void('c1', '结算金额算错');

      expect(settlementRepo.update).toHaveBeenCalledWith('s1', {
        status: SettlementStatus.VOID,
        voidedAt: expect.any(Date),
        voidReason: '结算金额算错',
      });
      expect(checkoutRepo.update).toHaveBeenCalledWith('c1', {
        status: CheckoutStatus.VOID,
      });
      // 结算账单强制作废：条目清零、状态 VOID、总额清零
      expect(billItemsRepo.update).toHaveBeenCalledWith(
        { billId: 'tail1' },
        { amount: 0 },
      );
      expect(billRepo.update).toHaveBeenCalledWith('tail1', {
        status: 'VOID',
        totalAmount: 0,
      });
      // 押金退付流水负冲
      expect(depositService.recordTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          depositId: 'd1',
          type: DepositTransactionType.REFUND,
          amount: -1000,
          checkoutId: 'c1',
          note: '结算作废冲回',
        }),
        expect.anything(),
      );
      // 租约回退 ACTIVE（结束日在未来）、清空终止时间
      expect(leaseRepo.update).toHaveBeenCalledWith('l1', {
        status: LeaseStatus.ACTIVE,
        terminatedAt: null,
      });
      // 房间回退占用（仅仍为 VACANT 的）
      expect(roomRepo.update).toHaveBeenCalledWith(
        { id: 'r1', status: 'VACANT' },
        { status: 'OCCUPIED' },
      );
    });

    it('已负冲的押金流水不重复冲回', async () => {
      checkoutRepo.findOne
        .mockResolvedValueOnce({
          id: 'c1',
          leaseId: 'l1',
          status: CheckoutStatus.SETTLED,
        })
        .mockResolvedValueOnce({ id: 'c1', leaseId: 'l1' });
      settlementRepo.findOne.mockResolvedValue(null);
      depositTransactionRepo.find.mockResolvedValue([
        {
          id: 'tx1',
          depositId: 'd1',
          type: DepositTransactionType.REFUND,
          amount: -1000,
          checkoutId: 'c1',
        },
      ]);
      leaseRepo.findOne.mockResolvedValue(
        buildLease({
          status: LeaseStatus.TERMINATED,
          endDate: utc('2099-12-31'),
        }),
      );

      await service.void('c1', '重算');
      expect(depositService.recordTransaction).not.toHaveBeenCalled();
    });

    it('结束日已过：租约回退 EXPIRED', async () => {
      checkoutRepo.findOne
        .mockResolvedValueOnce({
          id: 'c1',
          leaseId: 'l1',
          status: CheckoutStatus.SETTLED,
        })
        .mockResolvedValueOnce({ id: 'c1', leaseId: 'l1' });
      settlementRepo.findOne.mockResolvedValue(null);
      depositTransactionRepo.find.mockResolvedValue([]);
      leaseRepo.findOne.mockResolvedValue(
        buildLease({
          status: LeaseStatus.TERMINATED,
          endDate: utc('2000-01-01'),
        }),
      );

      await service.void('c1', '重算');
      expect(leaseRepo.update).toHaveBeenCalledWith('l1', {
        status: 'EXPIRED',
        terminatedAt: null,
      });
    });

    it('待结算（发起退租未结算）与已结算的验收单都可以作废；已作废不可重复作废', async () => {
      // 待结算：无结算单/账单，仅回退租约与房间
      checkoutRepo.findOne.mockResolvedValue({
        id: 'c1',
        leaseId: 'l1',
        status: CheckoutStatus.INSPECTED,
      });
      settlementRepo.findOne.mockResolvedValue(null);
      depositTransactionRepo.find.mockResolvedValue([]);
      // 退租中作废：租约回退生效，房间本就占用无需回退
      leaseRepo.findOne.mockResolvedValue({
        id: 'l1',
        status: LeaseStatus.TERMINATING,
        endDate: null,
        roomId: 'r1',
      });
      await expect(service.void('c1', '取消退租')).resolves.toBeTruthy();
      // 待结算作废：验收单置 VOID（结算单/账单不存在）
      expect(checkoutRepo.update).toHaveBeenCalledWith('c1', {
        status: CheckoutStatus.VOID,
      });
      expect(leaseRepo.update).toHaveBeenCalledWith('l1', {
        status: LeaseStatus.ACTIVE,
        terminatedAt: null,
      });
      expect(roomRepo.update).not.toHaveBeenCalled();

      // 已作废：拒绝重复作废
      checkoutRepo.findOne.mockResolvedValue({
        id: 'c1',
        status: CheckoutStatus.VOID,
      });
      await expect(service.void('c1', 'test')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('房东侧：合同回退生效并恢复当前合同指针', async () => {
      checkoutRepo.findOne
        .mockResolvedValueOnce({
          id: 'c1',
          masterLeaseId: 'ml1',
          status: CheckoutStatus.SETTLED,
        })
        .mockResolvedValueOnce({ id: 'c1', masterLeaseId: 'ml1' });
      settlementRepo.findOne.mockResolvedValue(null);
      const masterLeaseRepoUpdate = jest.fn();
      // MasterLease repo 是独立 mock：通过 update 断言前先替换
      const mlRepo = (
        service as unknown as {
          dataSource: { getRepository: (e: unknown) => RepoMock };
        }
      ).dataSource.getRepository(MasterLease);
      mlRepo.findOne.mockResolvedValue({
        id: 'ml1',
        apartmentId: 'a1',
        status: 'TERMINATED',
        endDate: utc('2099-12-31'),
      });
      // 用可断言的 update 包装
      mlRepo.update.mockImplementation(masterLeaseRepoUpdate);

      await service.void('c1', '重算');

      expect(masterLeaseRepoUpdate).toHaveBeenCalledWith('ml1', {
        status: LeaseStatus.ACTIVE,
        terminatedAt: null,
      });
      expect(apartmentsService.setCurrentMasterLease).toHaveBeenCalledWith(
        'a1',
        'ml1',
        expect.anything(),
      );
    });
  });
});
