import { PERMISSIONS } from '../../identity/permissions.constants';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { PaymentMethod } from '../../../shared/payment-method.enum';
import { ManualExpenseDto, ManualExpenseType } from '../dto/manual-expense.dto';
import { ExpenseAudit } from '../entities/expense-audit.entity';
import { ExpenseItem } from '../entities/expense-item.entity';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';
import { ExpensePaymentsService } from './expense-payments.service';
import { ManualExpensesService } from './manual-expenses.service';

const dto: ManualExpenseDto = {
  apartmentId: 'apt1',
  payee: '维修公司',
  expenseCategory: '维修',
  amount: 100,
  method: PaymentMethod.BANK_TRANSFER,
  occurredDate: '2026-01-05',
  dueDate: '2026-01-05',
};

describe('ManualExpensesService', () => {
  let service: ManualExpensesService;
  let expensePayments: { recordExpensePayment: jest.Mock };
  let manager: {
    query: jest.Mock;
    getRepository: (entity: unknown) => unknown;
  };
  let expenseItemSave: jest.Mock;
  let expenseRepo: { save: jest.Mock; findOne: jest.Mock };

  beforeEach(async () => {
    expenseRepo = {
      save: jest.fn((data: object) => Promise.resolve({ id: 'e1', ...data })),
      findOne: jest.fn().mockResolvedValue({
        id: 'e1',
        status: ExpenseStatus.PAID,
        paidAmount: 100,
      }),
    };
    expenseItemSave = jest.fn((data: object) => data);
    const repoMap = new Map<unknown, unknown>([
      [
        Apartment,
        {
          findOneBy: jest
            .fn()
            .mockResolvedValue({ id: 'a1', status: 'OPERATING' }),
        },
      ],
      [
        MasterLease,
        {
          existsBy: ({ apartmentId }: { apartmentId: string }) =>
            apartmentId === dto.apartmentId,
        },
      ],
      [Expense, expenseRepo],
      [
        ExpenseItem,
        {
          findBy: jest.fn().mockResolvedValue([]),
          softDelete: jest.fn(),
          save: expenseItemSave,
        },
      ],
      [ExpenseAudit, { save: jest.fn((data: object) => data) }],
    ]);
    manager = {
      query: jest.fn(),
      getRepository: (entity) => repoMap.get(entity),
    };
    expensePayments = {
      recordExpensePayment: jest.fn().mockResolvedValue({ id: 'dis1' }),
    };

    const dataSource = {
      transaction: jest.fn((cb: (m: unknown) => unknown) => cb(manager)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ManualExpensesService,
        { provide: DataSource, useValue: dataSource },
        { provide: ExpensePaymentsService, useValue: expensePayments },
      ],
    }).compile();
    service = module.get(ManualExpensesService);
  });

  it('缺少付款权限时不创建已付款支出', async () => {
    await expect(service.create(dto, 'op1', [])).rejects.toThrow(
      '登记已付款支出需要登记付款权限',
    );
    expect(expenseRepo.save).not.toHaveBeenCalled();
  });
  it('登记后按发生日期与所选方式登记一笔全额付款', async () => {
    const result = await service.create(dto, 'op1', [
      PERMISSIONS.DISBURSEMENT_PAY,
    ]);

    expect(expensePayments.recordExpensePayment).toHaveBeenCalledWith(
      'e1',
      'op1',
      {
        amount: 100,
        method: PaymentMethod.BANK_TRANSFER,
        paidAt: new Date('2026-01-05'),
      },
      manager,
    );
    expect(result.status).toBe(ExpenseStatus.PAID);
  });

  it('已付款的支出须明确付款方式', async () => {
    await expect(
      service.create({ ...dto, method: undefined }, 'op1', [
        PERMISSIONS.DISBURSEMENT_PAY,
      ]),
    ).rejects.toThrow('实际付款方式');
    expect(expenseRepo.save).not.toHaveBeenCalled();
  });

  it.each([
    ['房东水电', undefined],
    ['水电费', undefined],
    ['11 月总表账单', ManualExpenseType.UTILITY],
  ] as const)(
    '在公寓登记「%s」归为水电费用并保留待付状态',
    async (expenseCategory, expenseType) => {
      await service.create(
        { ...dto, expenseCategory, expenseType, paid: false },
        'op1',
        [],
      );
      expect(expenseRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          apartmentId: dto.apartmentId,
          expenseType: ManualExpenseType.UTILITY,
          status: ExpenseStatus.UNPAID,
        }),
      );
      expect(expenseItemSave).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'UTILITY', name: expenseCategory }),
      );
      expect(expensePayments.recordExpensePayment).not.toHaveBeenCalled();
    },
  );

  it.each([
    { apartmentId: dto.apartmentId, masterLeaseId: 'ml1' },
    { apartmentId: 'apt2', masterLeaseId: null },
  ])(
    '调整历史支出至 $apartmentId 时正确处理原合同关联',
    async ({ apartmentId, masterLeaseId }) => {
      expenseRepo.findOne.mockResolvedValue({
        id: 'e1',
        source: ExpenseSource.MANUAL,
        apartmentId: null,
        masterLeaseId: 'ml1',
        revision: 0,
        paidAmount: 0,
        status: ExpenseStatus.UNPAID,
      });

      const result = await service.adjust(
        'e1',
        { ...dto, apartmentId, revision: 0, reason: '更正记账' },
        'op1',
      );

      expect(result).toMatchObject({ apartmentId, masterLeaseId, revision: 1 });
    },
  );

  it('工单验收应付不可通过手工支出入口改价', async () => {
    expenseRepo.findOne.mockResolvedValue({
      id: 'e1',
      source: ExpenseSource.MANUAL,
      fromWorkOrder: true,
      status: ExpenseStatus.UNPAID,
    });
    await expect(
      service.adjust(
        'e1',
        { ...dto, amount: 50, revision: 0, reason: '工单' },
        'op1',
      ),
    ).rejects.toThrow('仅未作废的手工支出可调整');
  });
  it('手工应付调低后保留原付款并记录待追回', async () => {
    expenseRepo.findOne.mockResolvedValue({
      id: 'e1',
      source: ExpenseSource.MANUAL,
      apartmentId: dto.apartmentId,
      revision: 0,
      paidAmount: 80,
      totalAmount: 100,
      status: ExpenseStatus.UNPAID,
    });
    const result = await service.adjust(
      'e1',
      { ...dto, amount: 50, revision: 0, reason: '按最终报价结算' },
      'op1',
    );
    expect(result).toMatchObject({
      totalAmount: 50,
      paidAmount: 80,
      status: ExpenseStatus.REFUND_PENDING,
      revision: 1,
    });
    expect(expensePayments.recordExpensePayment).not.toHaveBeenCalled();
  });

  it('期初应付把历史已付同时写入快照与 openingPaidAmount', async () => {
    await service.createOpeningPayable(
      {
        masterLeaseId: 'ml1',
        apartmentId: 'apt1',
        billType: '租赁费用',
        period: new Date('2025-12-01T00:00:00Z'),
        dueDate: new Date('2025-12-05T00:00:00Z'),
        amount: 1000,
        settledAmount: 400,
        operatorId: 'op1',
      },
      manager as unknown as EntityManager,
    );

    expect(expenseRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        totalAmount: 1000,
        paidAmount: 400,
        openingPaidAmount: 400,
        status: ExpenseStatus.UNPAID,
      }),
    );
  });
});
