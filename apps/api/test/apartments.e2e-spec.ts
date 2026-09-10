import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  createTestApp,
  createUserAndOrg,
  deliverApartment,
  randomPhone,
  TestAccount,
} from './helpers';

describe('Apartments & Rooms (e2e)', () => {
  let app: INestApplication;
  let account: TestAccount;
  let apartmentId: string;
  const roomIds: Record<string, string> = {};
  // 随机基名，避免测试库残留数据导致公寓名唯一冲突
  const apartmentName = `Sunshine公寓-${Date.now()}`;

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '公寓测试');
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('创建公寓', async () => {
    const res = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({ name: apartmentName, address: '测试路 1 号', floors: 6 })
      .expect(201);
    apartmentId = res.body.data.id;
    expect(res.body.data.name).toBe(apartmentName);
    expect(res.body.data.floors).toBe(6);
  });

  it('公寓重名（大小写不敏感）返回 409', async () => {
    await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({
        name: apartmentName.toLowerCase(),
        address: '另一个地址',
      })
      .expect(409);
    await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({ name: apartmentName.toUpperCase(), address: '另一个地址' })
      .expect(409);
  });

  it('批量创建房间：请求内去重，已存在房间号跳过', async () => {
    const first = await http()
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(account.headers)
      .send({
        rooms: [
          { roomNo: '101', layout: '一室一厅', area: 35.5, floor: 1 },
          { roomNo: '101', layout: '重复项' },
          { roomNo: '102', layout: '两室一厅', floor: 1 },
        ],
      })
      .expect(201);
    expect(first.body.data).toHaveLength(2);

    const second = await http()
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(account.headers)
      .send({
        rooms: [
          { roomNo: '101', layout: '已存在' },
          { roomNo: '103', layout: '单间' },
        ],
      })
      .expect(201);
    expect(second.body.data).toHaveLength(1);
    expect(second.body.data[0].roomNo).toBe('103');

    const list = await http()
      // 房间列表为服务端分页，取满上限以覆盖本用例创建的全部房间
      .get('/api/v1/staff/rooms?pageSize=1000')
      .set(account.headers)
      .expect(200);
    const rooms = list.body.data.items.filter(
      (r: any) =>
        r.apartmentId === apartmentId || r.apartment?.id === apartmentId,
    );
    expect(rooms).toHaveLength(3);
    for (const room of rooms) roomIds[room.roomNo] = room.id;
    expect(Object.keys(roomIds).sort()).toEqual(['101', '102', '103']);
    // 新房间默认空置
    expect(rooms.every((r: any) => r.status === 'VACANT')).toBe(true);
  });

  it('修改房间：合法修改成功，房号冲突 409', async () => {
    await http()
      .patch(`/api/v1/staff/rooms/${roomIds['103']}`)
      .set(account.headers)
      .send({ layout: '精装单间', area: 20 })
      .expect(200);

    const res = await http()
      .get(`/api/v1/staff/rooms/${roomIds['103']}`)
      .set(account.headers)
      .expect(200);
    expect(res.body.data.layout).toBe('精装单间');
    expect(res.body.data.area).toBe(20);

    await http()
      .patch(`/api/v1/staff/rooms/${roomIds['103']}`)
      .set(account.headers)
      .send({ roomNo: '101' })
      .expect(409);
  });

  describe('删除与状态保护（需要生效租约）', () => {
    let leaseId: string;

    it('前置：公寓交付后创建租客并对 101 签约 ACTIVE 租约', async () => {
      // 公寓需处于 DELIVERED 才能签约租户租约
      await deliverApartment(app, account.headers, apartmentId);

      const tenantRes = await http()
        .post('/api/v1/staff/tenants')
        .set(account.headers)
        .send({ name: '测试租客', phone: randomPhone() })
        .expect(201);

      const today = new Date().toISOString().slice(0, 10);
      const end = new Date(
        Date.UTC(
          new Date().getUTCFullYear() + 1,
          new Date().getUTCMonth(),
          new Date().getUTCDate(),
        ),
      )
        .toISOString()
        .slice(0, 10);

      const leaseRes = await http()
        .post('/api/v1/staff/leases')
        .set(account.headers)
        .send({
          roomId: roomIds['101'],
          tenantId: tenantRes.body.data.id,
          startDate: today,
          endDate: end,
          rentCycle: 'MONTHLY',
          rentAmount: 1500,
          waterUnitPrice: 5,
          powerUnitPrice: 1,
          status: 'ACTIVE',
        })
        .expect(201);
      leaseId = leaseRes.body.data.id;

      const room = await http()
        .get(`/api/v1/staff/rooms/${roomIds['101']}`)
        .set(account.headers)
        .expect(200);
      expect(room.body.data.status).toBe('OCCUPIED');
    });

    it('OCCUPIED 房间不能直接改为 VACANT（400）', async () => {
      const res = await http()
        .patch(`/api/v1/staff/rooms/${roomIds['101']}`)
        .set(account.headers)
        .send({ status: 'VACANT' })
        .expect(400);
      expect(res.body.message).toContain('退租');
    });

    it('存在生效租约时删除房间 / 公寓被拒绝（400）', async () => {
      await http()
        .delete(`/api/v1/staff/rooms/${roomIds['101']}`)
        .set(account.headers)
        .expect(400);
      await http()
        .delete(`/api/v1/staff/apartments/${apartmentId}`)
        .set(account.headers)
        .expect(400);
    });

    it('退租后房间可删除，公寓随之可删除', async () => {
      await http()
        .post(`/api/v1/staff/leases/${leaseId}/terminate`)
        .set(account.headers)
        .send({ terminationReason: 'MUTUAL' })
        .expect(201);

      const room = await http()
        .get(`/api/v1/staff/rooms/${roomIds['101']}`)
        .set(account.headers)
        .expect(200);
      expect(room.body.data.status).toBe('VACANT');

      await http()
        .delete(`/api/v1/staff/rooms/${roomIds['101']}`)
        .set(account.headers)
        .expect(200);
      await http()
        .delete(`/api/v1/staff/apartments/${apartmentId}`)
        .set(account.headers)
        .expect(200);

      // 软删后详情 404
      await http()
        .get(`/api/v1/staff/apartments/${apartmentId}`)
        .set(account.headers)
        .expect(404);
    });
  });
});
