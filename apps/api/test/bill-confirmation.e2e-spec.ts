import { BillCategory } from '../src/modules/bills/entities/bill-item.entity';
import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  Bill,
  BillSource,
  BillStatus,
} from '../src/modules/bills/entities/bill.entity';
import { Deposit } from '../src/modules/leases/entities/deposit.entity';
import {
  createTestApp,
  createUserAndOrg,
  deliverApartment,
  randomPhone,
  seedInitialReadings,
  TestAccount,
} from './helpers';

dayjs.extend(utc);

describe('金额确认、押金冲正和退款（e2e）', () => {
  let app: INestApplication;
  let account: TestAccount;
  // 起租日前移一个月：签约时出账上界为服务器当天，首期与第二期（出账日 = 今天）一并生成
  const start = dayjs.utc().startOf('day').subtract(1, 'month');
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app);
  });
  afterAll(async () => {
    await app.close();
  });

  /** 每个场景独立签约，经营租金与押金、水电分别可核对。 */
  async function signLease() {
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
        startDate: start.format('YYYY-MM-DD'),
        endDate: start.add(1, 'year').format('YYYY-MM-DD'),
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

  it('押金冲正同步负流水，重新收款不累计虚增实收', async () => {
    const { leaseId } = await signLease();
    // 首期合并账单：房租 3000 + 管理费 100 + 押金 1000；实收先覆盖非押金条目，余额计押金
    const bill = (await billsFor(leaseId)).find(
      (item) => item.source === BillSource.PERIODIC,
    )!;
    const payment = await http()
      .post(`/api/v1/staff/bills/${bill.id}/payments`)
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 3700, method: 'CASH' })
      .expect(201);
    await http()
      .post(`/api/v1/staff/payments/${payment.body.data.id}/reverse`)
      .set(account.headers)
      .send({ note: '错记收款' })
      .expect(201);
    let deposit = await app
      .get(DataSource)
      .getRepository(Deposit)
      .findOneByOrFail({ billId: bill.id });
    expect(deposit.paidAmount).toBe(0);
    await http()
      .post(`/api/v1/staff/bills/${bill.id}/payments`)
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 3500, method: 'CASH' })
      .expect(201);
    deposit = await app
      .get(DataSource)
      .getRepository(Deposit)
      .findOneByOrFail({ billId: bill.id });
    expect(deposit.paidAmount).toBe(400);
    expect(
      (await billsFor(leaseId)).find((item) => item.id === bill.id)?.paidAmount,
    ).toBe(3500);
  });

  it('待抄表可先收已确认租金，未确认水电不能超收或核销', async () => {
    const { leaseId } = await signLease();
    // 第二期（PENDING）已在签约补出账时生成；手动 generate 幂等空转
    const generated = await http()
      .post('/api/v1/staff/bills/generate')
      .set(account.headers)
      .send({ leaseId })
      .expect(201);
    expect(generated.body.data.billIds).toHaveLength(0);
    const bill = (await billsFor(leaseId)).find(
      (item) => item.status === BillStatus.PENDING,
    )!;
    expect(bill.confirmedAmount).toBe(3100);
    await http()
      .post(`/api/v1/staff/bills/${bill.id}/payments`)
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 3100, method: 'CASH' })
      .expect(201);
    await http()
      .post(`/api/v1/staff/bills/${bill.id}/payments`)
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 1, method: 'CASH' })
      .expect(400);
    await http()
      .post(`/api/v1/staff/bills/${bill.id}/write-off`)
      .set(account.headers)
      .send({ note: '金额尚未确认' })
      .expect(400);
    expect(
      (await billsFor(leaseId)).find((item) => item.id === bill.id)?.status,
    ).toBe('PENDING');
  });

  it('核销后可追缴并保留原处置与回收审计', async () => {
    const { leaseId } = await signLease();
    const bill = (await billsFor(leaseId)).find(
      (item) => item.source === BillSource.PERIODIC,
    )!;
    await http()
      .post(`/api/v1/staff/bills/${bill.id}/payments`)
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 400, method: 'CASH' })
      .expect(201);
    await http()
      .post(`/api/v1/staff/bills/${bill.id}/write-off`)
      .set(account.headers)
      .send({ note: '暂时无法联系租客' })
      .expect(201);
    await http()
      .post(`/api/v1/staff/bills/${bill.id}/payments`)
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 200, method: 'CASH' })
      .expect(201);
    const recovered = (await billsFor(leaseId)).find(
      (item) => item.id === bill.id,
    )!;
    expect(recovered.status).toBe('WRITTEN_OFF');
    expect(recovered.paidAmount).toBe(600);
    const history = await http()
      .get(`/api/v1/staff/bills/${bill.id}/history`)
      .set(account.headers)
      .expect(200);
    expect(
      history.body.data.some(
        (entry: any) => entry.action === 'WRITE_OFF_RECOVERY',
      ),
    ).toBe(true);
  });

  it('作废保留应收事实，重算不得重新打开终态', async () => {
    const { leaseId } = await signLease();
    const bill = (await billsFor(leaseId)).find(
      (item) => item.source === BillSource.PERIODIC,
    )!;
    await http()
      .post(`/api/v1/staff/bills/${bill.id}/void`)
      .set(account.headers)
      .expect(201);
    await http()
      .post(`/api/v1/staff/bills/${bill.id}/retry-billing`)
      .set(account.headers)
      .expect(400);
    const after = (await billsFor(leaseId)).find(
      (item) => item.id === bill.id,
    )!;
    // 首期账单含押金条目：租金 3000 + 管理费 100 + 押金 1000
    expect(after.totalAmount).toBe(4100);
    expect(after.status).toBe('VOID');
  });

  it('已收款调减生成关联退款义务，重复退款请求只入账一次', async () => {
    const { leaseId } = await signLease();
    const bill = (await billsFor(leaseId)).find(
      (item) => item.source === BillSource.PERIODIC,
    )!;
    await http()
      .post(`/api/v1/staff/bills/${bill.id}/payments`)
      .set(account.headers)
      .send({ requestId: randomUUID(), amount: 4100, method: 'CASH' })
      .expect(201);
    const rent = bill.items.find(
      (item) => item.category === BillCategory.RENT,
    )!;
    await http()
      .post(`/api/v1/staff/bills/${bill.id}/adjustments`)
      .set(account.headers)
      .send({
        revision: bill.revision,
        reason: '租金录入高了100元',
        items: [{ itemId: rent.id, amount: 2900 }],
      })
      .expect(201);
    expect(
      (await billsFor(leaseId)).find((item) => item.id === bill.id)?.status,
    ).toBe('REFUND_PENDING');
    const input = { amount: 50, method: 'CASH', requestId: randomUUID() };
    const one = await http()
      .post(`/api/v1/staff/bills/${bill.id}/refunds`)
      .set(account.headers)
      .send(input)
      .expect(201);
    const two = await http()
      .post(`/api/v1/staff/bills/${bill.id}/refunds`)
      .set(account.headers)
      .send(input)
      .expect(201);
    expect(two.body.data.id).toBe(one.body.data.id);
    expect(one.body.data.refundId).toBeTruthy();
    const after = (await billsFor(leaseId)).find(
      (item) => item.id === bill.id,
    )!;
    expect(after.paidAmount).toBe(4050);
    expect(after.totalAmount).toBe(4000);
    await http()
      .post(`/api/v1/staff/bills/${bill.id}/refunds`)
      .set(account.headers)
      .send({ ...input, requestId: randomUUID(), amount: 51 })
      .expect(400);
  });
  it('并发相同 requestId 重放首次收款且不重复入账', async () => {
    const { leaseId } = await signLease();
    const bill = (await billsFor(leaseId)).find(
      (item) => item.source === BillSource.PERIODIC,
    )!;
    const input = {
      requestId: randomUUID(),
      amount: 100,
      method: 'CASH',
    };
    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        http()
          .post(`/api/v1/staff/bills/${bill.id}/payments`)
          .set(account.headers)
          .send(input),
      ),
    );
    expect(responses.every((response) => response.status === 201)).toBe(true);
    expect(
      new Set(responses.map((response) => response.body.data.id)).size,
    ).toBe(1);
    const saved = (await billsFor(leaseId)).find(
      (item) => item.id === bill.id,
    )!;
    expect(saved.paidAmount).toBe(100);
    expect(saved.payments).toHaveLength(1);
  });

  it('并发收款共用账单锁，只有一笔可使用同一可收余额', async () => {
    const { leaseId } = await signLease();
    const bill = (await billsFor(leaseId)).find(
      (item) => item.source === BillSource.PERIODIC,
    )!;
    const responses = await Promise.all(
      [1, 2].map(() =>
        http()
          .post(`/api/v1/staff/bills/${bill.id}/payments`)
          .set(account.headers)
          .send({ requestId: randomUUID(), amount: 3000, method: 'CASH' }),
      ),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 400,
    ]);
    const saved = (await billsFor(leaseId)).find(
      (item) => item.id === bill.id,
    )!;
    expect(saved.paidAmount).toBe(3000);
    expect(saved.payments).toHaveLength(1);
  });
});
