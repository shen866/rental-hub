import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Apartment } from '../src/modules/apartments/entities/apartment.entity';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { Checkout } from '../src/modules/checkouts/entities/checkout.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { MasterLease } from '../src/modules/master-leases/entities/master-lease.entity';
import {
  createTestApp,
  createUserAndOrg,
  randomPhone,
  TestAccount,
} from './helpers';

dayjs.extend(utc);

type LeaseScenario = {
  startMonthsAgo?: number;
  incompleteHandover?: boolean;
};

type TerminationTaskStep = {
  stepKey: string;
  stepType: string;
  leaseId: string | null;
  status: string;
  checkoutId: string | null;
  error: string | null;
};

type TerminationTask = {
  taskId: string;
  masterLeaseId: string;
  status: string;
  currentStep: string | null;
  error: string | null;
  checkoutId: string | null;
  settlementId: string | null;
  steps: TerminationTaskStep[];
};

describe('强制清退后台任务（e2e）', () => {
  let app: INestApplication;
  let account: TestAccount;

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '强制清退任务测试');
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const today = () => dayjs.utc().startOf('day');

  async function createScenario(leaseScenarios: LeaseScenario[]) {
    const landlord = await http()
      .post('/api/v1/staff/landlords')
      .set(account.headers)
      .send({ name: '强制清退房东', phone: randomPhone() })
      .expect(201);
    const apartment = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({ name: `强制清退公寓-${randomPhone()}`, address: '清退路 1 号' })
      .expect(201);
    const apartmentId = apartment.body.data.id as string;
    const rooms = await http()
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(account.headers)
      .send({
        rooms: leaseScenarios.map((_, index) => ({
          roomNo: `${101 + index}`,
          layout: '一室',
        })),
      })
      .expect(201);
    const masterLease = await http()
      .post('/api/v1/staff/master-leases')
      .set(account.headers)
      .send({
        apartmentId,
        landlordId: landlord.body.data.id,
        startDate: today().subtract(2, 'month').format('YYYY-MM-DD'),
        endDate: today().add(1, 'year').format('YYYY-MM-DD'),
        rentCycle: 'MONTHLY',
        rentAmount: 3000,
        depositAmount: 0,
        waterUnitPrice: 4,
        powerUnitPrice: 0.8,
        isDelivered: true,
        status: 'ACTIVE',
      })
      .expect(201);

    const leases: Array<{ leaseId: string; roomId: string }> = [];
    for (const [index, scenario] of leaseScenarios.entries()) {
      const tenant = await http()
        .post('/api/v1/staff/tenants')
        .set(account.headers)
        .send({ name: '强制清退租客', phone: randomPhone() })
        .expect(201);
      const start = today().subtract(scenario.startMonthsAgo ?? 0, 'month');
      const lease = await http()
        .post('/api/v1/staff/leases')
        .set(account.headers)
        .send({
          roomId: rooms.body.data[index].id,
          tenantId: tenant.body.data.id,
          startDate: start.format('YYYY-MM-DD'),
          endDate: start.add(1, 'year').format('YYYY-MM-DD'),
          rentCycle: 'MONTHLY',
          rentAmount: 1500,
          waterUnitPrice: 5,
          powerUnitPrice: 1,
          status: 'ACTIVE',
        })
        .expect(201);
      const leaseId = lease.body.data.id as string;
      if (scenario.incompleteHandover) {
        await app
          .get(DataSource)
          .getRepository(Lease)
          .update(leaseId, {
            importHandover: {
              managementStatus: 'MANAGED',
            } as Lease['importHandover'],
          });
      }
      leases.push({ leaseId, roomId: rooms.body.data[index].id as string });
    }
    return {
      apartmentId,
      landlordId: landlord.body.data.id as string,
      masterLeaseId: masterLease.body.data.id as string,
      leases,
    };
  }

  async function acceptForceTermination(masterLeaseId: string) {
    const accepted = await http()
      .post(`/api/v1/staff/master-leases/${masterLeaseId}/force-terminate`)
      .set(account.headers)
      .send({})
      .expect(202);
    expect(accepted.body.data.taskId).toEqual(expect.any(String));
    expect(['PENDING', 'RUNNING']).toContain(accepted.body.data.status);
    return accepted.body.data.taskId as string;
  }

  async function waitForTask(
    taskId: string,
    expected: 'SUCCEEDED' | 'FAILED',
    timeoutMs = 15000,
  ): Promise<TerminationTask> {
    const startedAt = Date.now();
    let last: TerminationTask | null = null;
    while (Date.now() - startedAt < timeoutMs) {
      const res = await http()
        .get(`/api/v1/staff/master-leases/termination-tasks/${taskId}`)
        .set(account.headers)
        .expect(200);
      last = res.body.data as TerminationTask;
      if (last.status === expected) return last;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(
      `清退任务未在 ${timeoutMs}ms 内进入 ${expected}：${JSON.stringify(last)}`,
    );
  }

  it('受理后后台完成退租与拿房终止，并记录逐租约步骤', async () => {
    const { apartmentId, masterLeaseId, leases } = await createScenario([{}]);

    const taskId = await acceptForceTermination(masterLeaseId);
    const task = await waitForTask(taskId, 'SUCCEEDED');

    expect(task.steps).toHaveLength(2);
    expect(task.steps[0]).toMatchObject({
      stepType: 'LEASE',
      leaseId: leases[0].leaseId,
      status: 'SUCCEEDED',
      checkoutId: expect.any(String),
    });
    expect(task.steps[1]).toMatchObject({
      stepType: 'MASTER_LEASE',
      status: 'SUCCEEDED',
      checkoutId: expect.any(String),
    });
    expect(task.checkoutId).toEqual(task.steps[1].checkoutId);
    expect(task.settlementId).toEqual(expect.any(String));

    const dataSource = app.get(DataSource);
    expect(
      await dataSource.getRepository(Lease).findOneByOrFail({
        id: leases[0].leaseId,
      }),
    ).toMatchObject({ status: 'TERMINATED' });
    expect(
      await dataSource.getRepository(Room).findOneByOrFail({
        id: leases[0].roomId,
      }),
    ).toMatchObject({ status: 'VACANT' });
    expect(
      await dataSource.getRepository(MasterLease).findOneByOrFail({
        id: masterLeaseId,
      }),
    ).toMatchObject({ status: 'TERMINATED' });
    expect(
      await dataSource.getRepository(Apartment).findOneByOrFail({
        id: apartmentId,
      }),
    ).toMatchObject({ status: 'TERMINATED' });
  });

  it('中途失败保留已完成退租；修复后重试从失败步骤继续且不重复退租', async () => {
    const { apartmentId, landlordId, masterLeaseId, leases } =
      await createScenario([
        {},
        { startMonthsAgo: 1, incompleteHandover: true },
      ]);

    const taskId = await acceptForceTermination(masterLeaseId);
    const failed = await waitForTask(taskId, 'FAILED');

    expect(failed.steps[0].status).toBe('SUCCEEDED');
    expect(failed.steps[1].status).toBe('FAILED');
    expect(failed.steps[2].status).toBe('PENDING');

    const dataSource = app.get(DataSource);
    expect(
      await dataSource.getRepository(Lease).findOneByOrFail({
        id: leases[0].leaseId,
      }),
    ).toMatchObject({ status: 'TERMINATED' });
    expect(
      await dataSource.getRepository(Room).findOneByOrFail({
        id: leases[0].roomId,
      }),
    ).toMatchObject({ status: 'VACANT' });
    expect(
      await dataSource.getRepository(Lease).findOneByOrFail({
        id: leases[1].leaseId,
      }),
    ).toMatchObject({ status: 'ACTIVE' });
    expect(
      await dataSource.getRepository(MasterLease).findOneByOrFail({
        id: masterLeaseId,
      }),
    ).toMatchObject({ status: 'TERMINATING' });

    // 终止中仍占用公寓：不能签下一份拿房合同
    await http()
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
        isDelivered: true,
        status: 'ACTIVE',
      })
      .expect(400);

    // 修复失败原因后重试（沿用原请求）
    await dataSource.getRepository(Lease).update(leases[1].leaseId, {
      importHandover: null,
    });
    await http()
      .post(`/api/v1/staff/master-leases/termination-tasks/${taskId}/retry`)
      .set(account.headers)
      .send({})
      .expect(202);
    const succeeded = await waitForTask(taskId, 'SUCCEEDED');

    expect(succeeded.steps.map((step) => step.status)).toEqual([
      'SUCCEEDED',
      'SUCCEEDED',
      'SUCCEEDED',
    ]);
    expect(
      await dataSource.getRepository(MasterLease).findOneByOrFail({
        id: masterLeaseId,
      }),
    ).toMatchObject({ status: 'TERMINATED' });
    // 已成功退租的租约不重复执行：只保留首次退租产生的一张验收单
    const checkoutCount = await dataSource.getRepository(Checkout).count({
      where: { leaseId: leases[0].leaseId },
    });
    expect(checkoutCount).toBe(1);
  });

  it('重复提交同一合同的清退请求复用未完成任务', async () => {
    const { masterLeaseId } = await createScenario([{}]);

    const first = await http()
      .post(`/api/v1/staff/master-leases/${masterLeaseId}/force-terminate`)
      .set(account.headers)
      .send({})
      .expect(202);
    const second = await http()
      .post(`/api/v1/staff/master-leases/${masterLeaseId}/force-terminate`)
      .set(account.headers)
      .send({})
      .expect(202);

    expect(second.body.data.taskId).toBe(first.body.data.taskId);
    await waitForTask(first.body.data.taskId, 'SUCCEEDED');
  });
});
