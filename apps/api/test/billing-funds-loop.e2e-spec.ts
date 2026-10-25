import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { addMoney } from '../src/common/utils/money.util';
import {
  Bill,
  BillSource,
  BillStatus,
} from '../src/modules/bills/entities/bill.entity';
import { Deposit } from '../src/modules/leases/entities/deposit.entity';
import { DepositTransactionType } from '../src/modules/leases/entities/deposit-transaction.entity';
import {
  createTestApp,
  createUserAndOrg,
  deliverApartment,
  randomPhone,
  seedInitialReadings,
  TestAccount,
} from './helpers';

dayjs.extend(utc);

describe('账单资金闭环与台账勾稽（e2e）', () => {
  let app: INestApplication;
  let account: TestAccount;
  const today = dayjs.utc().startOf('day');
  // 起租日前移一个月：签约时出账上界为服务器当天，首期与第二期（出账日 = 今天）一并生成
  const start = today.subtract(1, 'month');
  const second = start.add(1, 'month');
  const end = second.add(9, 'day');
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app);
  });
  afterAll(async () => {
    await app.close();
  });

  /** 每个场景独立签约，经营租金与押金、水电分别可核对。 */
  async function signLease(begin: dayjs.Dayjs = start) {
    const apartment = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({ name: `资金闭环-${randomPhone()}`, address: '对账路' })
      .expect(201);
    const apartmentId = apartment.body.data.id as string;
    await deliverApartment(app, account.headers, apartmentId);
    const rooms = await http()
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(account.headers)
      .send({ rooms: [{ roomNo: '101', layout: '一室' }] })
      .expect(201);
    const tenant = await http()
      .post('/api/v1/staff/tenants')
      .set(account.headers)
      .send({ name: '闭环租客', phone: randomPhone() })
      .expect(201);
    const roomId = rooms.body.data[0].id as string;
    const feeTypes = await http()
      .get('/api/v1/staff/fee-types')
      .set(account.headers)
      .expect(200);
    const managementFeeTypeId = feeTypes.body.data.find(
      (feeType: { name: string; id: string }) => feeType.name === '管理费',
    ).id as string;
    const lease = await http()
      .post('/api/v1/staff/leases')
      .set(account.headers)
      .send({
        roomId,
        tenantId: tenant.body.data.id,
        startDate: begin.format('YYYY-MM-DD'),
        endDate: begin.add(1, 'year').format('YYYY-MM-DD'),
        rentCycle: 'MONTHLY',
        rentAmount: 3000,
        fees: [{ feeTypeId: managementFeeTypeId, amount: 100 }],
        waterUnitPrice: 5,
        powerUnitPrice: 1,
        roomDepositAmount: 1000,
        keyDepositAmount: 0,
        status: 'ACTIVE',
      })
      .expect(201);
    const leaseId = lease.body.data.id as string;
    await seedInitialReadings(app, leaseId, 100, 200);
    return { apartmentId, roomId, leaseId };
  }

  /** 用独立租约限定查询范围，避免共享测试库分页截断影响断言。 */
  function billsFor(leaseId: string) {
    return app
      .get(DataSource)
      .getRepository(Bill)
      .find({
        where: { leaseId },
        relations: { items: true, payments: true },
        order: { billingDate: 'ASC' },
      });
  }

  async function billDetail(id: string): Promise<Bill> {
    const res = await http()
      .get(`/api/v1/staff/bills/${id}`)
      .set(account.headers)
      .expect(200);
    return res.body.data as Bill;
  }

  function pay(path: string, amount: number, discountAmount = 0) {
    return http()
      .post(`/api/v1/staff/${path}/payments`)
      .set(account.headers)
      .send({
        requestId: randomUUID(),
        amount,
        discountAmount,
        method: 'CASH',
      });
  }

  /** 同时校验表头、明细、现金和减免；paidAmount 保持实收加减免的既定口径。 */
  function assertBillBalanced(bill: Bill) {
    expect(bill.totalAmount).toBe(
      addMoney(...bill.items.map((item) => item.amount)),
    );
    expect(bill.paidAmount).toBe(
      addMoney(
        bill.openingPaidAmount,
        ...bill.payments.map((payment) =>
          addMoney(payment.amount, payment.discountAmount),
        ),
      ),
    );
  }

  /** 跨账期验证应收，押金只计净头寸；收款和减免不改变经营应收。 */
  async function assertLedger(
    apartmentId: string,
    rentAdjustment: number,
    depositNet: number,
  ) {
    const entries = [
      { date: start, amount: 3100 },
      { date: second, amount: 3170 },
      { date: end, amount: rentAdjustment + 135 },
    ];
    for (const period of new Set(
      entries.map((entry) => entry.date.format('YYYY-MM')),
    )) {
      const res = await http()
        .get(`/api/v1/staff/ledger/apartments/${apartmentId}`)
        .query({ period })
        .set(account.headers)
        .expect(200);
      const expected = addMoney(
        ...entries
          .filter((entry) => entry.date.format('YYYY-MM') === period)
          .map((entry) => entry.amount),
      );
      expect(res.body.data.receivable).toBe(expected);
      expect(res.body.data.grossProfit).toBe(expected - res.body.data.payable);
      expect(res.body.data.tenantDepositNet).toBe(depositNet);
      expect(res.body.data.depositNetPosition).toBe(depositNet);
      const overview = await http()
        .get('/api/v1/staff/ledger/overview')
        .query({ period })
        .set(account.headers)
        .expect(200);
      expect(
        overview.body.data.rows.find(
          (row: { apartmentId: string }) => row.apartmentId === apartmentId,
        ),
      ).toEqual(res.body.data);
      for (const key of [
        'receivable',
        'payable',
        'grossProfit',
        'depositNetPosition',
      ]) {
        expect(overview.body.data[key]).toBe(
          addMoney(
            ...overview.body.data.rows.map(
              (row: Record<string, number>) => row[key],
            ),
          ),
        );
      }
    }
  }

  /** 验证首期合并租金、管理费和押金，再登记部分收款。 */
  async function collectFirstBill(leaseId: string) {
    const initial = await billsFor(leaseId);
    // 签约补出账：首期（UNPAID，合并押金）+ 第二期（PENDING，出账日 = 今天）
    expect(initial).toHaveLength(2);
    const first = initial.find(
      (bill) =>
        bill.source === BillSource.PERIODIC &&
        bill.status !== BillStatus.PENDING,
    )!;
    expect(first).toMatchObject({
      totalAmount: 4100,
      paidAmount: 0,
      status: 'UNPAID',
    });
    expect(first.items.map((item) => item.category).sort()).toEqual([
      'DEPOSIT',
      'FEE',
      'RENT',
    ]);
    await pay(`bills/${first.id}`, 1000).expect(201);
    return first;
  }

  /** 第二期账单已在签约补出账时生成（PENDING），补读数解除 PENDING 并验证重复生成幂等。 */
  async function completeMonthlyBill(leaseId: string, roomId: string) {
    // 手动 generate 对已追平游标幂等空转；第二期账单直接取签约产出
    const generated = await http()
      .post('/api/v1/staff/bills/generate')
      .set(account.headers)
      .send({ leaseId })
      .expect(201);
    expect(generated.body.data.billIds).toHaveLength(0);
    const secondId = (await billsFor(leaseId)).find(
      (bill) => bill.status === BillStatus.PENDING,
    )!.id;
    expect(await billDetail(secondId)).toMatchObject({
      totalAmount: 3100,
      status: 'PENDING',
    });
    await pay(`bills/${secondId}`, 3101).expect(400);
    await http()
      .post('/api/v1/staff/meter-readings')
      .set(account.headers)
      .send({
        roomId,
        leaseId,
        month: second.format('YYYY-MM'),
        waterValue: 110,
        powerValue: 220,
      })
      .expect(201);
    expect(await billDetail(secondId)).toMatchObject({
      totalAmount: 3170,
      paidAmount: 0,
      status: 'UNPAID',
    });
    const duplicate = await http()
      .post('/api/v1/staff/bills/generate')
      .set(account.headers)
      .send({ leaseId })
      .expect(201);
    expect(duplicate.body.data.billIds).toHaveLength(0);
    return secondId;
  }

  /** 实收优先冲旧账，减免落到最新账单，保留 500 元欠款。 */
  async function allocateMonthlyPayment(
    leaseId: string,
    first: Bill,
    secondId: string,
  ) {
    // 剩余 6270；分摊 5760 实收 + 10 减免后，最新周期账单留欠 500。
    await pay(`leases/${leaseId}`, 6271).expect(400);
    const allocated = await pay(`leases/${leaseId}`, 5760, 10).expect(201);
    expect(
      addMoney(
        ...allocated.body.data.map(
          (payment: { amount: number }) => payment.amount,
        ),
      ),
    ).toBe(5760);
    expect(
      allocated.body.data.filter(
        (payment: { discountAmount: number }) => payment.discountAmount > 0,
      ),
    ).toEqual([
      expect.objectContaining({
        billId: secondId,
        amount: 2660,
        discountAmount: 10,
      }),
    ]);
    const before = await billsFor(leaseId);
    before.forEach(assertBillBalanced);
    expect(await billDetail(first.id)).toMatchObject({
      paidAmount: 4100,
      status: 'PAID',
    });
    expect(await billDetail(secondId)).toMatchObject({
      paidAmount: 2670,
      status: 'UNPAID',
    });
    return before;
  }

  /** 按独立日价或完整月结算，原账欠款与结算净额分别保留。 */
  async function terminateLease(
    leaseId: string,
    dailyRent: number | undefined,
    rentAdjustment: number,
  ) {
    const termination = await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({
        terminationReason: 'MUTUAL',
        terminateDate: end.format('YYYY-MM-DD'),
        finalWaterReading: 115,
        finalPowerReading: 230,
        damageDeduction: 100,
        ...(dailyRent === undefined
          ? {}
          : {
              rentSettlementMode: 'DAILY',
              dailyRent,
              dailyRentStartDate: second.format('YYYY-MM-DD'),
            }),
      })
      .expect(201);
    // 尾水电 25 + 10，定损 100，押金全额 -1000；前两期应收保持不变。
    const net = rentAdjustment - 865;
    expect(termination.body.data).toMatchObject({
      rentAdjustmentAmount: rentAdjustment,
      settlementNetAmount: net,
      depositReturnedAmount: 1000,
      unpaidPeriodicAmount: 500,
      outstandingAmount: 500 + Math.max(0, net),
    });
    const settlementId = termination.body.data.settlementBillId as string;
    return { settlementId, net };
  }

  /** 退租不改动原账单的应收、已收和明细。 */
  async function assertOriginalBillsUnchanged(before: Bill[]) {
    for (const original of before) {
      const current = await billDetail(original.id);
      expect(current.totalAmount).toBe(original.totalAmount);
      expect(current.paidAmount).toBe(original.paidAmount);
      expect(
        current.items
          .map(({ id, amount }) => ({ id, amount }))
          .sort((a, b) => a.id.localeCompare(b.id)),
      ).toEqual(
        original.items
          .map(({ id, amount }) => ({ id, amount }))
          .sort((a, b) => a.id.localeCompare(b.id)),
      );
    }
  }

  /** 押金全额记退付事实，快照和流水保持一致。 */
  async function assertDepositRefunded(leaseId: string) {
    const deposit = await app
      .get(DataSource)
      .getRepository(Deposit)
      .findOneOrFail({
        where: { leaseId },
        relations: { transactions: true },
      });
    expect(deposit).toMatchObject({
      paidAmount: 1000,
      refundedAmount: 1000,
      deductedAmount: 0,
      status: 'REFUNDED',
    });
    expect(
      deposit.transactions.map(({ type, amount }) => ({ type, amount })),
    ).toEqual(
      expect.arrayContaining([
        { type: 'CHARGE', amount: 1000 },
        { type: 'REFUND', amount: 1000 },
      ]),
    );
    expect(deposit.transactions).toHaveLength(2);
  }

  /** 登记实际退付或补收，再结清原周期欠款，并拒绝重复超收退付。 */
  async function settleCash(
    leaseId: string,
    settlementId: string,
    net: number,
  ) {
    if (net < 0) {
      await pay(`bills/${settlementId}`, 1).expect(400);
      await http()
        .post(`/api/v1/staff/bills/${settlementId}/refunds`)
        .set(account.headers)
        .send({ requestId: randomUUID(), amount: 100, method: 'BANK_TRANSFER' })
        .expect(201);
      expect(await billDetail(settlementId)).toMatchObject({
        paidAmount: -100,
        status: 'UNPAID',
      });
      await http()
        .post(`/api/v1/staff/bills/${settlementId}/refunds`)
        .set(account.headers)
        .send({
          requestId: randomUUID(),
          amount: -net - 100,
          method: 'BANK_TRANSFER',
        })
        .expect(201);
    } else if (net > 0) {
      await pay(`bills/${settlementId}`, net).expect(201);
    }
    await http()
      .post(`/api/v1/staff/bills/${settlementId}/refunds`)
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 1, method: 'CASH' })
      .expect(400);
    // 负结算单不抵消原账单欠款；租约级收款仍可把 500 全额分摊给原周期单。
    await pay(`leases/${leaseId}`, 500).expect(201);
    await pay(`leases/${leaseId}`, 1).expect(400);
  }

  /** 逐张对平现金与减免，并核对整个租约的净现金。 */
  async function assertLeaseBalanced(leaseId: string, rentAdjustment: number) {
    const final = await billsFor(leaseId);
    final.forEach((bill) => {
      assertBillBalanced(bill);
      expect(bill.status).toBe('PAID');
      expect(bill.paidAmount).toBe(bill.totalAmount);
    });
    const payments = final.flatMap((bill) => bill.payments);
    expect(addMoney(...payments.map((payment) => payment.amount))).toBe(
      6395 + rentAdjustment,
    );
    expect(addMoney(...payments.map((payment) => payment.discountAmount))).toBe(
      10,
    );
  }

  /** 本场景只有首期租金、定损和押金；结算前后押金不进入经营应收。 */
  async function assertPartialDepositLedger(
    apartmentId: string,
    receivable: number,
    depositNet: number,
  ) {
    const result = await http()
      .get(`/api/v1/staff/ledger/apartments/${apartmentId}`)
      .query({ period: today.format('YYYY-MM') })
      .set(account.headers)
      .expect(200);
    expect(result.body.data).toMatchObject({
      receivable,
      tenantDepositNet: depositNet,
      depositNetPosition: depositNet,
    });
    expect(result.body.data.grossProfit).toBe(
      receivable - result.body.data.payable,
    );
  }

  it('部分押金退租只退实收，撤销负冲后重算不重复退押金', async () => {
    // 今天起租：只有首期账单，无第二期（该场景不覆盖月周期账单）
    const { apartmentId, leaseId } = await signLease(today);
    const initial = await billsFor(leaseId);
    // 统一账单口径：首期合并账单 = 房租 3000 + 管理费 100 + 押金 1000
    const first = initial.find((bill) => bill.source === BillSource.PERIODIC)!;
    // 实收先覆盖非押金条目 3100，余额 600 计入押金
    await pay(`bills/${first.id}`, 3700).expect(201);
    await assertPartialDepositLedger(apartmentId, 3100, 600);
    const terminate = () =>
      http()
        .post(`/api/v1/staff/leases/${leaseId}/terminate`)
        .set(account.headers)
        .send({
          terminationReason: 'MUTUAL',
          terminateDate: today.format('YYYY-MM-DD'),
          finalWaterReading: 100,
          finalPowerReading: 200,
          damageDeduction: 100,
        });
    const terminated = await terminate().expect(201);
    expect(terminated.body.data).toMatchObject({
      depositReturnedAmount: 600,
      settlementNetAmount: -500,
      outstandingAmount: 0,
    });
    const settlementId = terminated.body.data.settlementBillId as string;
    // 退租后押金条目收敛为已收 600，账单保持结清
    expect(await billDetail(first.id)).toMatchObject({
      totalAmount: 3700,
      paidAmount: 3700,
      status: 'PAID',
    });
    await pay(`bills/${first.id}`, 400).expect(400);
    await assertPartialDepositLedger(apartmentId, 3200, 0);
    await http()
      .post(`/api/v1/staff/checkouts/${terminated.body.data.checkoutId}/void`)
      .set(account.headers)
      .send({ reason: '验收复核后重新结算' })
      .expect(201);
    expect(await billDetail(settlementId)).toMatchObject({
      totalAmount: 0,
      paidAmount: 0,
      status: 'VOID',
    });
    await assertPartialDepositLedger(apartmentId, 3100, 600);
    const recomputed = await terminate().expect(201);
    expect(recomputed.body.data).toMatchObject({
      depositReturnedAmount: 600,
      settlementNetAmount: -500,
    });
    const deposit = await app
      .get(DataSource)
      .getRepository(Deposit)
      .findOneOrFail({ where: { leaseId }, relations: { transactions: true } });
    expect(deposit).toMatchObject({
      paidAmount: 600,
      refundedAmount: 600,
      deductedAmount: 0,
      status: 'REFUNDED',
    });
    expect(
      deposit.transactions
        .filter(
          (transaction) => transaction.type === DepositTransactionType.REFUND,
        )
        .map((transaction) => transaction.amount)
        .sort((a, b) => a - b),
    ).toEqual([-600, 600, 600]);
    await http()
      .post(
        `/api/v1/staff/bills/${recomputed.body.data.settlementBillId}/refunds`,
      )
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 500, method: 'BANK_TRANSFER' })
      .expect(201);
    const final = await billsFor(leaseId);
    final.forEach(assertBillBalanced);
    expect(
      addMoney(
        ...final
          .flatMap((bill) => bill.payments)
          .map((payment) => payment.amount),
      ),
    ).toBe(3200);
    await assertPartialDepositLedger(apartmentId, 3200, 0);
  });

  it.each([
    { name: '完整月不退租金', dailyRent: undefined, rentAdjustment: 0 },
    { name: '转日租多退', dailyRent: 120, rentAdjustment: -1800 },
    { name: '转日租补收', dailyRent: 500, rentAdjustment: 2000 },
    { name: '轧差零额结清', dailyRent: 386.5, rentAdjustment: 865 },
  ])(
    '$name：首期 → 月周期 → 分摊 → 退租 → 收退付 → 台账',
    async ({ dailyRent, rentAdjustment }) => {
      const { apartmentId, roomId, leaseId } = await signLease();
      const first = await collectFirstBill(leaseId);
      const secondId = await completeMonthlyBill(leaseId, roomId);
      const before = await allocateMonthlyPayment(leaseId, first, secondId);
      const { settlementId, net } = await terminateLease(
        leaseId,
        dailyRent,
        rentAdjustment,
      );
      await assertOriginalBillsUnchanged(before);
      await assertDepositRefunded(leaseId);
      const settlement = await billDetail(settlementId);
      expect(settlement).toMatchObject({
        totalAmount: net,
        paidAmount: 0,
        status: net === 0 ? 'PAID' : 'UNPAID',
      });
      expect(settlement.payments).toHaveLength(0);
      await assertLedger(apartmentId, rentAdjustment, 0);
      await settleCash(leaseId, settlementId, net);
      await assertLeaseBalanced(leaseId, rentAdjustment);
      await assertLedger(apartmentId, rentAdjustment, 0);
    },
  );
});
