import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { Checkout } from '../src/modules/checkouts/entities/checkout.entity';
import { Role } from '../src/modules/identity/entities/role.entity';
import { User } from '../src/modules/identity/entities/user.entity';
import {
  createTestApp,
  createUserAndOrg,
  randomPhone,
  TestAccount,
} from './helpers';

dayjs.extend(utc);

const today = () => dayjs.utc().startOf('day');

describe('MasterLeases & Expenses（房东侧闭环，e2e）', () => {
  let app: INestApplication;
  let account: TestAccount;

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '房东侧闭环测试');
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  const createLandlord = async (name: string) => {
    const res = await http()
      .post('/api/v1/staff/landlords')
      .set(account.headers)
      .send({ name, phone: randomPhone(), bankAccount: '6222020000000000' })
      .expect(201);
    return res.body.data.id as string;
  };

  const createApartmentWithRoom = async (name: string) => {
    const aptRes = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({ name, address: '测试路 1 号' })
      .expect(201);
    const apartmentId = aptRes.body.data.id as string;
    const roomRes = await http()
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(account.headers)
      .send({ rooms: [{ roomNo: '101', layout: '一室一厅' }] })
      .expect(201);
    return { apartmentId, roomId: roomRes.body.data[0].id as string };
  };

  describe('签约 → 首期应付（免租折算）→ 付押金 → 付款 → 退房', () => {
    let landlordId: string;
    let apartmentId: string;
    let masterLeaseId: string;
    let firstExpenseId: string;

    const startDate = today().format('YYYY-MM-DD');
    const endDate = today().add(1, 'year').format('YYYY-MM-DD');
    const rentAmount = 3000;
    const freeRentDays = 10;

    it('创建房东档案', async () => {
      landlordId = await createLandlord('张三');
      const list = await http()
        .get('/api/v1/staff/landlords')
        .set(account.headers)
        .expect(200);
      expect(list.body.data.items.some((l: any) => l.id === landlordId)).toBe(
        true,
      );
    });

    it('签约拿房合同（直接生效）：写入当前合同指针 + 建押金 + 出首期应付', async () => {
      ({ apartmentId } = await createApartmentWithRoom(
        '闭环公寓A-' + Date.now(),
      ));
      const res = await http()
        .post('/api/v1/staff/master-leases')
        .set(account.headers)
        .send({
          apartmentId,
          landlordId,
          startDate,
          endDate,
          rentCycle: 'MONTHLY',
          rentAmount,
          depositAmount: 3000,
          waterUnitPrice: 4,
          powerUnitPrice: 0.8,
          freeRentDays,
          status: 'ACTIVE',
        })
        .expect(201);
      masterLeaseId = res.body.data.id;
      expect(res.body.data.status).toBe('ACTIVE');

      const apartment = await http()
        .get(`/api/v1/staff/apartments/${apartmentId}`)
        .set(account.headers)
        .expect(200);
      expect(apartment.body.data.currentMasterLeaseId).toBe(masterLeaseId);
    });

    it('签约自动生成押金应付账单 + 首期租金应付（免租天数不计费）', async () => {
      const list = await http()
        .get(`/api/v1/staff/expenses?masterLeaseId=${masterLeaseId}`)
        .set(account.headers)
        .expect(200);
      // 独立押金账单 + 首期租金应付
      expect(list.body.data.items).toHaveLength(2);

      const depositExpense = list.body.data.items.find(
        (e: any) => e.source === 'DEPOSIT',
      );
      expect(depositExpense).toBeDefined();
      expect(Number(depositExpense.totalAmount)).toBe(3000);
      expect(depositExpense.items[0].category).toBe('DEPOSIT');
      expect(depositExpense.items[0].name).toBe('付房东押金');

      const expense = list.body.data.items.find(
        (e: any) => e.source === 'CONTRACT',
      );
      firstExpenseId = expense.id;
      expect(expense.status).toBe('UNPAID');
      // T1 决策：freeRentDays 仅展示/追溯；首期应付按名义租金全额出账
      const rentItem = expense.items.find((i: any) => i.category === 'RENT');
      expect(Number(rentItem.amount)).toBe(rentAmount);
      // 周期应付只含租金条目（押金走独立账单）
      expect(expense.items.every((i: any) => i.category === 'RENT')).toBe(true);
    });

    it('rentStartDate 起收租：起收租日前不产生应付', async () => {
      const landlordId = await createLandlord('免租测试房东');
      const { apartmentId } = await createApartmentWithRoom(
        `闭环公寓D-${Date.now()}`,
      );
      const res = await http()
        .post('/api/v1/staff/master-leases')
        .set(account.headers)
        .send({
          apartmentId,
          landlordId,
          startDate: today().format('YYYY-MM-DD'),
          endDate: today().add(1, 'year').format('YYYY-MM-DD'),
          rentCycle: 'MONTHLY',
          rentAmount: 3000,
          depositAmount: 0,
          waterUnitPrice: 4,
          powerUnitPrice: 0.8,
          // 交接后免租 1 个月，下月才起收租
          rentStartDate: today().add(1, 'month').format('YYYY-MM-DD'),
          status: 'ACTIVE',
        })
        .expect(201);
      const expenses = await http()
        .get(`/api/v1/staff/expenses?masterLeaseId=${res.body.data.id}`)
        .set(account.headers)
        .expect(200);
      expect(expenses.body.data.items).toHaveLength(0);
    });

    it('expense.generate 幂等：同出账日不重复出账', async () => {
      const first = await http()
        .post('/api/v1/staff/expenses/generate')
        .set(account.headers)
        .send({ masterLeaseId })
        .expect(201);
      expect(first.body.data.expenseIds).toEqual([]); // 已生成过，全部幂等跳过
    });

    it('公寓排他：同公寓再签生效合同返回 400', async () => {
      await http()
        .post('/api/v1/staff/master-leases')
        .set(account.headers)
        .send({
          apartmentId,
          landlordId,
          startDate,
          endDate,
          rentCycle: 'MONTHLY',
          rentAmount: 3200,
          waterUnitPrice: 4,
          powerUnitPrice: 0.8,
          status: 'ACTIVE',
        })
        .expect(400);
    });

    it('支付付房东押金：走押金应付账单付款并回写台账 PAY 流水', async () => {
      const list = await http()
        .get(`/api/v1/staff/expenses?masterLeaseId=${masterLeaseId}`)
        .set(account.headers)
        .expect(200);
      const depositExpense = list.body.data.items.find(
        (e: any) => e.source === 'DEPOSIT',
      );
      const input = {
        requestId: randomUUID(),
        amount: 3000,
        method: 'BANK_TRANSFER',
      };
      const payment = await http()
        .post(`/api/v1/staff/expenses/${depositExpense.id}/pay`)
        .set(account.headers)
        .send(input)
        .expect(201);
      const replay = await http()
        .post(`/api/v1/staff/expenses/${depositExpense.id}/pay`)
        .set(account.headers)
        .send(input)
        .expect(201);
      expect(replay.body.data).toEqual(payment.body.data);
      await http()
        .post(`/api/v1/staff/expenses/${depositExpense.id}/pay`)
        .set(account.headers)
        .send({ ...input, amount: 2999 })
        .expect(409);

      const deposit = await http()
        .get(`/api/v1/staff/master-leases/${masterLeaseId}/deposit`)
        .set(account.headers)
        .expect(200);
      expect(Number(deposit.body.data.paidAmount)).toBe(3000);
      expect(deposit.body.data.status).toBe('PAID');
      expect(deposit.body.data.transactions).toHaveLength(1);
      expect(deposit.body.data.transactions[0].type).toBe('PAY');
      expect(deposit.body.data.transactions[0].method).toBe('BANK_TRANSFER');

      // 押金账单与周期应付各自独立（不重复计入周期出账）
      const expenses = await http()
        .get(`/api/v1/staff/expenses?masterLeaseId=${masterLeaseId}`)
        .set(account.headers)
        .expect(200);
      expect(expenses.body.data.items).toHaveLength(2);
    });

    it('应付付款：全额付款后置 PAID', async () => {
      const detail = await http()
        .get(`/api/v1/staff/expenses/${firstExpenseId}`)
        .set(account.headers)
        .expect(200);
      await http()
        .post(`/api/v1/staff/expenses/${firstExpenseId}/pay`)
        .set(account.headers)
        .send({
          requestId: randomUUID(),
          amount: Number(detail.body.data.totalAmount),
          method: 'BANK_TRANSFER',
        })
        .expect(201);
      const paid = await http()
        .get(`/api/v1/staff/expenses/${firstExpenseId}`)
        .set(account.headers)
        .expect(200);
      expect(paid.body.data.status).toBe('PAID');
    });

    it('退房：合同 TERMINATED、清当前合同指针、押金全额回收（REFUNDED）', async () => {
      const res = await http()
        .post(`/api/v1/staff/master-leases/${masterLeaseId}/terminate`)
        .set(account.headers)
        .send({ inspectionNote: '验收通过', recoverMethod: 'BANK_TRANSFER' })
        .expect(201);
      expect(res.body.data.masterLease.status).toBe('TERMINATED');
      expect(res.body.data.checkout.status).toBe('SETTLED');
      expect(res.body.data.settlement.status).toBe('SETTLED');
      expect(Number(res.body.data.settlement.outstandingAmount)).toBe(0);
      expect(Number(res.body.data.settlement.depositReturnedAmount)).toBe(3000);

      const apartment = await http()
        .get(`/api/v1/staff/apartments/${apartmentId}`)
        .set(account.headers)
        .expect(200);
      expect(apartment.body.data.currentMasterLeaseId).toBeNull();

      const deposit = await http()
        .get(`/api/v1/staff/master-leases/${masterLeaseId}/deposit`)
        .set(account.headers)
        .expect(200);
      expect(deposit.body.data.status).toBe('REFUNDED');
      expect(deposit.body.data.transactions.map((t: any) => t.type)).toEqual([
        'PAY',
        'RECOVER',
      ]);
    });

    it('仅租客权限不能读取或作废房东验收单', async () => {
      const dataSource = app.get(DataSource);
      const checkout = await dataSource
        .getRepository(Checkout)
        .findOneByOrFail({ masterLeaseId });
      const role = await dataSource.getRepository(Role).save({
        code: `lease_only_${Date.now()}`,
        name: '仅租客权限',
        permissions: ['lease:view', 'lease:manage'],
        system: false,
      });
      const user = await dataSource.getRepository(User).save({
        phone: randomPhone(),
        username: '低权限测试账号',
        passwordHash: await bcrypt.hash('test-only-password', 10),
        roleId: role.id,
      });
      const token = await new JwtService({
        secret: process.env.JWT_SECRET,
      }).signAsync({ sub: user.id });
      const headers = { Authorization: `Bearer ${token}` };
      const list = await http()
        .get('/api/v1/staff/checkouts')
        .set(headers)
        .expect(200);
      expect(
        list.body.data.items.some((item: any) => item.id === checkout.id),
      ).toBe(false);
      await http()
        .get(`/api/v1/staff/checkouts/${checkout.id}`)
        .set(headers)
        .expect(403);
      await http()
        .post(`/api/v1/staff/checkouts/${checkout.id}/void`)
        .set(headers)
        .send({ reason: '越权测试' })
        .expect(403);
    });
  });

  describe('总表抄表回写应付水电（PENDING→UNPAID）', () => {
    let masterLeaseId: string;
    let currentReadingId: string;
    let utilityExpenseId: string;
    const start = today().subtract(2, 'month');

    it('两个月前起租的合同签约生效：当期应付出账，总表读数缺失置 PENDING', async () => {
      const landlordId = await createLandlord('李四');
      const { apartmentId } = await createApartmentWithRoom(
        '闭环公寓B-' + Date.now(),
      );
      const res = await http()
        .post('/api/v1/staff/master-leases')
        .set(account.headers)
        .send({
          apartmentId,
          landlordId,
          startDate: start.format('YYYY-MM-DD'),
          endDate: start.add(1, 'year').format('YYYY-MM-DD'),
          rentCycle: 'MONTHLY',
          rentAmount: 3000,
          depositAmount: 0,
          waterUnitPrice: 4,
          powerUnitPrice: 0.8,
          status: 'ACTIVE',
        })
        .expect(201);
      masterLeaseId = res.body.data.id;

      const expenses = await http()
        .get(`/api/v1/staff/expenses?masterLeaseId=${masterLeaseId}`)
        .set(account.headers)
        .expect(200);
      // 当期账期含上期总表水电条目，读数不齐 → PENDING
      const current = expenses.body.data.items.find(
        (e: any) => e.items.length > 1,
      );
      expect(current).toBeDefined();
      expect(current.status).toBe('PENDING');
      const utilityItems = current.items.filter(
        (i: any) => i.category === 'UTILITY',
      );
      expect(utilityItems.every((i: any) => Number(i.amount) === 0)).toBe(true);
    });

    it('录入期初/期末总表读数后，应付水电回写金额并转 UNPAID', async () => {
      // 最早的后付窗口 = 期初月（起租月）~ 期末月（起租月次月）
      await http()
        .post(`/api/v1/staff/master-leases/${masterLeaseId}/meter-readings`)
        .set(account.headers)
        .send({
          month: start.format('YYYY-MM'),
          waterValue: 100,
          powerValue: 500,
        })
        .expect(201);
      const currentReading = await http()
        .post(`/api/v1/staff/master-leases/${masterLeaseId}/meter-readings`)
        .set(account.headers)
        .send({
          month: start.add(1, 'month').format('YYYY-MM'),
          waterValue: 130,
          powerValue: 650,
        })
        .expect(201);
      currentReadingId = currentReading.body.data.waterReading.id;

      const expenses = await http()
        .get(`/api/v1/staff/expenses?masterLeaseId=${masterLeaseId}`)
        .set(account.headers)
        .expect(200);
      const completed = expenses.body.data.items.find(
        (e: any) => e.items.length > 1 && e.status === 'UNPAID',
      );
      expect(completed).toBeDefined();
      utilityExpenseId = completed.id;
      const water = completed.items.find((i: any) => i.name === '水费');
      const power = completed.items.find((i: any) => i.name === '电费');
      expect(Number(water.amount)).toBe(120); // 30 吨 × 4
      expect(Number(power.amount)).toBe(120); // 150 度 × 0.8
    });

    it('已付总表更正先产生待追回义务，实际追回后结清并保留审计', async () => {
      await http()
        .post(`/api/v1/staff/expenses/${utilityExpenseId}/pay`)
        .set(account.headers)
        .send({ requestId: randomUUID(), amount: 240, method: 'BANK_TRANSFER' })
        .expect(201);
      const corrected = await http()
        .patch(
          `/api/v1/staff/master-leases/meter-readings/${currentReadingId}/correct`,
        )
        .set(account.headers)
        .send({ value: 120, reason: '期末水表录高' })
        .expect(200);
      expect(corrected.body.data.recalculatedExpenseIds).toContain(
        utilityExpenseId,
      );
      expect(corrected.body.data.recoveryRequiredExpenseIds).toContain(
        utilityExpenseId,
      );

      let expense = await http()
        .get(`/api/v1/staff/expenses/${utilityExpenseId}`)
        .set(account.headers)
        .expect(200);
      expect(expense.body.data).toMatchObject({
        totalAmount: 200,
        paidAmount: 240,
        status: 'REFUND_PENDING',
      });
      expect(
        expense.body.data.disbursements.map((item: any) => item.amount),
      ).toEqual([240]);

      const recoveryInput = {
        requestId: randomUUID(),
        amount: 40,
        method: 'BANK_TRANSFER',
      };
      const recovery = await http()
        .post(`/api/v1/staff/expenses/${utilityExpenseId}/recover`)
        .set(account.headers)
        .send(recoveryInput)
        .expect(201);
      const replay = await http()
        .post(`/api/v1/staff/expenses/${utilityExpenseId}/recover`)
        .set(account.headers)
        .send(recoveryInput)
        .expect(201);
      expect(replay.body.data).toEqual(recovery.body.data);
      expense = await http()
        .get(`/api/v1/staff/expenses/${utilityExpenseId}`)
        .set(account.headers)
        .expect(200);
      expect(expense.body.data).toMatchObject({
        totalAmount: 200,
        paidAmount: 200,
        status: 'PAID',
      });
      expect(
        expense.body.data.disbursements.map((item: any) => item.amount),
      ).toEqual(expect.arrayContaining([240, -40]));
      const history = await http()
        .get(`/api/v1/staff/expenses/${utilityExpenseId}/history`)
        .set(account.headers)
        .expect(200);
      expect(history.body.data[0]).toMatchObject({
        action: 'READING_CORRECTION',
        reason: '期末水表录高',
      });
    });
  });

  describe('续租（RENEWED 接替 + 押金结转）', () => {
    let masterLeaseId: string;

    it('签约并付清押金', async () => {
      const landlordId = await createLandlord('王五');
      const { apartmentId } = await createApartmentWithRoom(
        '闭环公寓C-' + Date.now(),
      );
      const res = await http()
        .post('/api/v1/staff/master-leases')
        .set(account.headers)
        .send({
          apartmentId,
          landlordId,
          startDate: today().format('YYYY-MM-DD'),
          endDate: today().add(6, 'month').format('YYYY-MM-DD'),
          rentCycle: 'MONTHLY',
          rentAmount: 3000,
          depositAmount: 3000,
          waterUnitPrice: 4,
          powerUnitPrice: 0.8,
          status: 'ACTIVE',
        })
        .expect(201);
      masterLeaseId = res.body.data.id;
      const expenses = await http()
        .get(`/api/v1/staff/expenses?masterLeaseId=${masterLeaseId}`)
        .set(account.headers)
        .expect(200);
      const depositExpense = expenses.body.data.items.find(
        (e: any) => e.source === 'DEPOSIT',
      );
      await http()
        .post(`/api/v1/staff/expenses/${depositExpense.id}/pay`)
        .set(account.headers)
        .send({ requestId: randomUUID(), amount: 3000, method: 'CASH' })
        .expect(201);
    });

    it('续租：旧合同 RENEWED、新合同 ACTIVE，押金结转无现金流', async () => {
      const res = await http()
        .post(`/api/v1/staff/master-leases/${masterLeaseId}/renew`)
        .set(account.headers)
        .send({
          endDate: today().add(18, 'month').format('YYYY-MM-DD'),
          rentAmount: 3200,
          waterUnitPrice: 4.2,
          powerUnitPrice: 0.85,
        })
        .expect(201);
      const newLease = res.body.data;
      expect(newLease.status).toBe('ACTIVE');
      expect(newLease.id).not.toBe(masterLeaseId);
      // 衔接无空窗：新合同起租日 = 旧合同结束日 + 1 天
      expect(dayjs.utc(newLease.startDate).format('YYYY-MM-DD')).toBe(
        today().add(6, 'month').add(1, 'day').format('YYYY-MM-DD'),
      );

      const oldLease = await http()
        .get(`/api/v1/staff/master-leases/${masterLeaseId}`)
        .set(account.headers)
        .expect(200);
      expect(oldLease.body.data.status).toBe('RENEWED');

      // 旧押金 DEDUCT 转出（处置完毕），新押金 PAY 转入
      const oldDeposit = await http()
        .get(`/api/v1/staff/master-leases/${masterLeaseId}/deposit`)
        .set(account.headers)
        .expect(200);
      expect(oldDeposit.body.data.status).toBe('DEDUCTED');
      expect(Number(oldDeposit.body.data.deductedAmount)).toBe(3000);

      const newDeposit = await http()
        .get(`/api/v1/staff/master-leases/${newLease.id}/deposit`)
        .set(account.headers)
        .expect(200);
      expect(Number(newDeposit.body.data.paidAmount)).toBe(3000);
      expect(newDeposit.body.data.status).toBe('PAID');
      expect(newDeposit.body.data.transactions[0].note).toContain(
        masterLeaseId,
      );
    });
  });

  describe('退房前置：公寓存在生效租约时 blocked', () => {
    it('terminate 返回 409 与待清租约列表', async () => {
      const landlordId = await createLandlord('赵六');
      const { apartmentId, roomId } = await createApartmentWithRoom(
        `闭环公寓E-${Date.now()}`,
      );
      const leaseRes = await http()
        .post('/api/v1/staff/master-leases')
        .set(account.headers)
        .send({
          apartmentId,
          landlordId,
          startDate: today().format('YYYY-MM-DD'),
          endDate: today().add(1, 'year').format('YYYY-MM-DD'),
          rentCycle: 'MONTHLY',
          rentAmount: 3000,
          depositAmount: 0,
          waterUnitPrice: 4,
          powerUnitPrice: 0.8,
          // 签约即交付：公寓进入 DELIVERED，才能对房间签租户租约
          isDelivered: true,
          status: 'ACTIVE',
        })
        .expect(201);

      const tenantRes = await http()
        .post('/api/v1/staff/tenants')
        .set(account.headers)
        .send({ name: '测试租客', phone: randomPhone() })
        .expect(201);
      await http()
        .post('/api/v1/staff/leases')
        .set(account.headers)
        .send({
          roomId,
          tenantId: tenantRes.body.data.id,
          startDate: today().format('YYYY-MM-DD'),
          endDate: today().add(1, 'year').format('YYYY-MM-DD'),
          rentCycle: 'MONTHLY',
          rentAmount: 1500,
          waterUnitPrice: 5,
          powerUnitPrice: 1,
          status: 'ACTIVE',
        })
        .expect(201);

      const res = await http()
        .post(`/api/v1/staff/master-leases/${leaseRes.body.data.id}/terminate`)
        .set(account.headers)
        .send({})
        .expect(409);
      expect(res.body.blockedLeases ?? res.body.data?.blockedLeases).toEqual(
        expect.arrayContaining([expect.objectContaining({ roomId })]),
      );
    });
  });

  describe('到期看板（未来 30 天到期 + 已到期）', () => {
    it('30 天内到期的 ACTIVE 合同进入 expiringSoon，已到期不混入', async () => {
      const landlordId = await createLandlord('到期看板房东');
      const { apartmentId } = await createApartmentWithRoom(
        '到期看板公寓-' + Date.now(),
      );
      // 20 天后到期的生效合同
      const res = await http()
        .post('/api/v1/staff/master-leases')
        .set(account.headers)
        .send({
          apartmentId,
          landlordId,
          startDate: today().format('YYYY-MM-DD'),
          endDate: today().add(20, 'day').format('YYYY-MM-DD'),
          rentCycle: 'MONTHLY',
          rentAmount: 2500,
          waterUnitPrice: 4,
          powerUnitPrice: 0.8,
          status: 'ACTIVE',
        })
        .expect(201);
      const expiringId = res.body.data.id;

      const list = await http()
        .get('/api/v1/staff/master-leases/expiring')
        .set(account.headers)
        .expect(200);
      const { expiringSoon, expired } = list.body.data as {
        expiringSoon: any[];
        expired: any[];
      };
      expect(expiringSoon.some((m) => m.id === expiringId)).toBe(true);
      const found = expiringSoon.find((m) => m.id === expiringId);
      expect(found.apartment?.id).toBe(apartmentId);
      expect(found.landlord?.id).toBe(landlordId);
      // ACTIVE 合同不得出现在已到期分组
      expect(expired.some((m) => m.id === expiringId)).toBe(false);
    });
  });
});
