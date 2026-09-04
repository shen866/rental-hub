import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { MetersService } from '../apartments/meters.service';
import { ApartmentsService } from '../apartments/apartments.service';
import { Room } from '../apartments/entities/room.entity';
import { Bill } from '../bills/entities/bill.entity';
import { BillItem } from '../bills/entities/bill-item.entity';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { PaymentsService } from '../bills/services/payments.service';
import { Lease, LeaseStatus } from '../leases/entities/lease.entity';
import { UnfinishedBillHandling } from '../leases/dto/terminate-lease.dto';
import { SettleDepositService } from '../leases/services/settle-deposit.service';
import { MasterLease } from '../master-leases/entities/master-lease.entity';
import { CheckoutService } from './checkout.service';
import { OutboxPublisher } from '../events/outbox-publisher.service';
import { Checkout, CheckoutStatus } from './entities/checkout.entity';
import { Settlement, SettlementStatus } from './entities/settlement.entity';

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
  let settleDepositService: { settle: jest.Mock };
  let apartmentsService: { setCurrentMasterLease: jest.Mock };

  const buildLease = (overrides: Partial<Lease> = {}): Lease =>
    ({
      id: 'l1',
      roomId: 'r1',
      tenantId: 't1',
      startDate: utc('2025-01-01'),
      endDate: utc('2025-06-30'),
      rentAmount: 3000,
      rentCycle: 'MONTHLY',
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      status: LeaseStatus.ACTIVE,
      fees: [],
      ...overrides,
    }) as Lease;

  beforeEach(async () => {
    checkoutRepo = createRepoMock('c');
    settlementRepo = createRepoMock('s');
    leaseRepo = createRepoMock('l');
    roomRepo = createRepoMock('r');
    billRepo = createRepoMock('b');
    // 缺省无未完成账单（handleUnfinishedBills 查询）
    billRepo.find.mockResolvedValue([]);
    const meterReadingsRepo = createRepoMock('m');
    billItemsRepo = createRepoMock('i');
    const masterLeaseRepo = createRepoMock('ml');

    settleDepositService = {
      settle: jest.fn().mockResolvedValue({
        deposits: [],
        deductTransactions: [],
        refundTransactions: [],
        unpaidBeforeAmount: 100,
        deductedAmount: 200,
        refundedAmount: 300,
        outstandingAmount: 0,
        settlementBillIds: ['b9'],
      }),
    };
    const paymentsService = { refreshBillTotals: jest.fn() };
    const metersService = { findOrCreateRoomMeter: jest.fn() };
    apartmentsService = { setCurrentMasterLease: jest.fn() };

    const repoMap = new Map<unknown, RepoMock>([
      [Checkout, checkoutRepo],
      [Settlement, settlementRepo],
      [Lease, leaseRepo],
      [Room, roomRepo],
      [Bill, billRepo],
      [BillItem, billItemsRepo],
      [MeterReading, meterReadingsRepo],
      [MasterLease, masterLeaseRepo],
    ]);
    const getRepository = jest.fn((entity: unknown) => {
      const repo = repoMap.get(entity);
      if (!repo) throw new Error(`missing repo mock for ${String(entity)}`);
      return repo;
    });
    const dataSource = {
      getRepository,
      transaction: jest.fn((cb: (manager: EntityManager) => unknown) =>
        cb({ getRepository } as never),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CheckoutService,
        { provide: DataSource, useValue: dataSource },
        { provide: PaymentsService, useValue: paymentsService },
        { provide: MetersService, useValue: metersService },
        { provide: SettleDepositService, useValue: settleDepositService },
        { provide: ApartmentsService, useValue: apartmentsService },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    service = module.get(CheckoutService);
  });

  describe('terminateLease（退租结算编排）', () => {
    it('完整结算：尾期账单 → 押金清算 → 结算快照 → 状态置终；提前退租返回 isEarly', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease());
      // resolveTailPeriodStart 的 lastBill 查询：无历史账单
      billRepo.findOne.mockResolvedValue(null);

      const result = await service.terminateLease(
        'l1',
        {
          terminateDate: '2025-03-15',
          damageDeduction: 50,
          inspectionNote: '墙面污损',
        },
        'u1',
      );

      // 提前退租（退租日早于结束日）
      expect(result.isEarly).toBe(true);
      // 结算快照金额取自押金清算结果
      expect(settlementRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          leaseId: 'l1',
          unpaidAmount: 100,
          depositAppliedAmount: 200,
          depositReturnedAmount: 300,
          outstandingAmount: 0,
          damageAmount: 50,
          status: SettlementStatus.SETTLED,
        }),
      );
      // 验收单 → SETTLED 并记录尾期账单
      expect(checkoutRepo.update).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          status: CheckoutStatus.SETTLED,
          tailBillId: expect.any(String),
        }),
      );
      // 房间释放、租约终止
      expect(roomRepo.update).toHaveBeenCalledWith('r1', { status: 'VACANT' });
      expect(leaseRepo.update).toHaveBeenCalledWith('l1', {
        status: 'TERMINATED',
        terminatedAt: expect.any(Date),
      });
      // 尾期账单含按天折算房租与损坏扣款
      const items = billItemsRepo.save.mock.calls[0][0] as Array<{
        name: string;
        amount: number;
      }>;
      expect(items.map((item) => item.name)).toEqual([
        '房租（尾期按天折算）',
        '损坏扣款',
      ]);
    });

    it('到期后退租（退租日晚于结束日）isEarly=false', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease());
      billRepo.findOne.mockResolvedValue(null);

      const result = await service.terminateLease(
        'l1',
        { terminateDate: '2025-07-01' },
        'u1',
      );
      expect(result.isEarly).toBe(false);
    });

    it('自动续租的不定期租约（endDate 为 null）退租不构成违约 isEarly=false', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease({ endDate: null }));
      billRepo.findOne.mockResolvedValue(null);

      const result = await service.terminateLease(
        'l1',
        { terminateDate: '2026-03-01' },
        'u1',
      );
      expect(result.isEarly).toBe(false);
    });

    it('非生效租约不可退租', async () => {
      leaseRepo.findOne.mockResolvedValue(
        buildLease({ status: LeaseStatus.DRAFT }),
      );
      await expect(service.terminateLease('l1', {}, 'u1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('缺省统一结算：结算后未完成账单批量核销 WRITTEN_OFF 并备注退租统一结算', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease());
      // resolveTailPeriodStart 的 lastBill 查询：无历史账单
      billRepo.findOne.mockResolvedValue(null);
      billRepo.find.mockResolvedValue([
        { id: 'b1', totalAmount: 100, paidAmount: 0 },
        { id: 'b2', totalAmount: 50, paidAmount: 20 },
      ]);

      const result = await service.terminateLease(
        'l1',
        { terminateDate: '2025-03-15' },
        'u1',
      );

      expect(result.unfinishedBillHandling).toBe('UNIFIED');
      expect(billRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: expect.any(Object) }),
        { status: 'WRITTEN_OFF', note: '退租统一结算' },
      );
      // In() 批量条件：按 id 覆盖两张未完成账单
      const criteria = billRepo.update.mock.calls[0][0] as {
        id: { _value: string[] };
      };
      expect(criteria.id._value).toEqual(['b1', 'b2']);
    });

    it('逐个结算：仍有未完成账单时拒绝并提示', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease());
      billRepo.findOne.mockResolvedValue(null);
      billRepo.find.mockResolvedValue([{ id: 'b1' }]);

      await expect(
        service.terminateLease(
          'l1',
          {
            terminateDate: '2025-03-15',
            unfinishedBillHandling: UnfinishedBillHandling.INDIVIDUAL,
          },
          'u1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('逐个结算：全部结清后正常结算且不触发核销', async () => {
      leaseRepo.findOne.mockResolvedValue(buildLease());
      billRepo.findOne.mockResolvedValue(null);
      billRepo.find.mockResolvedValue([]);

      const result = await service.terminateLease(
        'l1',
        {
          terminateDate: '2025-03-15',
          unfinishedBillHandling: UnfinishedBillHandling.INDIVIDUAL,
        },
        'u1',
      );
      expect(result.unfinishedBillHandling).toBe('INDIVIDUAL');
      expect(billRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('void（作废重算状态回退）', () => {
    it('租客侧：settlement 置 VOID 留痕、租约回退生效、房间回退占用、尾期账单作废', async () => {
      checkoutRepo.findOne
        .mockResolvedValueOnce({
          id: 'c1',
          leaseId: 'l1',
          status: CheckoutStatus.SETTLED,
          tailBillId: 'tail1',
        })
        .mockResolvedValueOnce({ id: 'c1', leaseId: 'l1' });
      settlementRepo.findOne.mockResolvedValue({
        id: 's1',
        checkoutId: 'c1',
        status: SettlementStatus.SETTLED,
      });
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
      // 尾期账单强制作废：条目清零、状态 VOID、总额清零
      expect(billItemsRepo.update).toHaveBeenCalledWith(
        { billId: 'tail1' },
        { amount: 0 },
      );
      expect(billRepo.update).toHaveBeenCalledWith('tail1', {
        status: 'VOID',
        totalAmount: 0,
      });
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

    it('仅已结算的验收单可以作废', async () => {
      checkoutRepo.findOne.mockResolvedValue({
        id: 'c1',
        status: CheckoutStatus.INSPECTED,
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
