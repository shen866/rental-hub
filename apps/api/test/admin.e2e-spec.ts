import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  createTestApp,
  createUser,
  createUserAndOrg,
  randomPhone,
  TestAccount,
} from './helpers';

/** seed 管理员的默认账号（见 AdminSeedService / app.config） */
const ADMIN_PHONE = process.env.ADMIN_PHONE ?? (() => { throw new Error("ADMIN_PHONE is required"); })();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? (() => { throw new Error("ADMIN_PASSWORD is required"); })();

describe('Admin (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let user: TestAccount;

  beforeAll(async () => {
    app = await createTestApp();
    user = await createUserAndOrg(app, '运营测试');

    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ phone: ADMIN_PHONE, password: ADMIN_PASSWORD })
      .expect(201);
    adminToken = loginRes.body.data.accessToken;
    expect(loginRes.body.data.user.systemRole).toBe('ADMIN');
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('普通用户访问平台接口返回 403', async () => {
    await http()
      .get('/api/admin/organizations')
      .set('Authorization', `Bearer ${user.token}`)
      .expect(403);
    await http()
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${user.token}`)
      .expect(403);
  });

  it('管理员可列出全部组织（含成员/公寓数量）', async () => {
    const res = await http()
      .get('/api/admin/organizations')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const mine = res.body.data.find((o: any) => o.id === user.orgId);
    expect(mine).toBeDefined();
    expect(mine.status).toBe('ACTIVE');
    expect(mine.memberCount).toBe(1);
    expect(mine.apartmentCount).toBe(0);
  });

  it('管理员代建组织：owner 手机号未注册时自动开户', async () => {
    const ownerPhone = randomPhone();
    const res = await http()
      .post('/api/admin/organizations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: '代建组织', ownerPhone, ownerPassword: 'e2e-pass-123456' })
      .expect(201);
    expect(res.body.data.name).toBe('代建组织');

    // 自动开户的 owner 可以登录
    const ownerLogin = await http()
      .post('/api/auth/login')
      .send({ phone: ownerPhone, password: 'e2e-pass-123456' })
      .expect(201);
    const ownerToken = ownerLogin.body.data.accessToken;

    // owner 在自己的组织里是 owner 角色
    const orgsRes = await http()
      .get('/api/organizations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const membership = orgsRes.body.data.find(
      (m: any) => m.organization.id === res.body.data.id,
    );
    expect(membership.role.code).toBe('owner');
  });

  it('管理员可设置用户系统角色，OPERATOR 只能访问组织相关接口', async () => {
    const operator = await createUser(app);

    await http()
      .patch(`/api/admin/users/${operator.userId}/system-role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ systemRole: 'OPERATOR' })
      .expect(200);

    // OPERATOR 可访问组织列表
    await http()
      .get('/api/admin/organizations')
      .set('Authorization', `Bearer ${operator.token}`)
      .expect(200);
    // 但不可访问用户管理
    await http()
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${operator.token}`)
      .expect(403);
    // 也不可管理套餐
    await http()
      .post('/api/admin/plans')
      .set('Authorization', `Bearer ${operator.token}`)
      .send({ code: 'pro', name: '专业版' })
      .expect(403);
  });

  it('不能取消自己的系统管理员角色', async () => {
    const me = await http()
      .get('/api/auth/profile')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    await http()
      .patch(`/api/admin/users/${me.body.data.id}/system-role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ systemRole: 'USER' })
      .expect(400);
  });

  it('停用组织后普通成员访问业务接口返回 403，管理员不受影响', async () => {
    // 停用一个自建组织
    const target = await createUserAndOrg(app, '待停用');
    await http()
      .patch(`/api/admin/organizations/${target.orgId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SUSPENDED' })
      .expect(200);

    await http().get('/api/apartments').set(target.headers).expect(403);

    // 管理员带组织头仍可访问
    await http()
      .get('/api/apartments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-organization-id', target.orgId)
      .expect(200);

    // 恢复
    await http()
      .patch(`/api/admin/organizations/${target.orgId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACTIVE' })
      .expect(200);
    await http().get('/api/apartments').set(target.headers).expect(200);
  });

  it('套餐：内置 free 套餐存在，被引用的套餐不可删除', async () => {
    const plansRes = await http()
      .get('/api/admin/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const free = plansRes.body.data.find((p: any) => p.code === 'free');
    expect(free).toBeDefined();

    // 创建并挂载到组织
    const created = await http()
      .post('/api/admin/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: 'standard', name: '标准版', price: 99 })
      .expect(201);
    await http()
      .patch(`/api/admin/organizations/${user.orgId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ planId: created.body.data.id })
      .expect(200);
    await http()
      .delete(`/api/admin/plans/${created.body.data.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);

    // 取消引用后可删除
    await http()
      .patch(`/api/admin/organizations/${user.orgId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ planId: null })
      .expect(200);
    await http()
      .delete(`/api/admin/plans/${created.body.data.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });

  it('系统配置：PUT 创建并回读', async () => {
    await http()
      .put('/api/admin/configs/features.aiAgent')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ value: { enabled: true }, description: 'AI 功能开关' })
      .expect(200);

    const res = await http()
      .get('/api/admin/configs')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const config = res.body.data.find((c: any) => c.key === 'features.aiAgent');
    expect(config.value).toEqual({ enabled: true });
  });

  it('用量总览：返回组织/用户总量与各组织聚合', async () => {
    const res = await http()
      .get('/api/admin/stats/overview')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.body.data.organizationTotal).toBeGreaterThan(0);
    expect(res.body.data.userTotal).toBeGreaterThan(0);
    const mine = res.body.data.organizations.find(
      (o: any) => o.organizationId === user.orgId,
    );
    expect(mine).toBeDefined();
    expect(mine.memberCount).toBe(1);
  });

  it('预设角色：可查看并更新权限', async () => {
    const res = await http()
      .get('/api/admin/preset-roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const readonly = res.body.data.find((r: any) => r.code === 'readonly');
    expect(readonly).toBeDefined();

    const updated = await http()
      .patch(`/api/admin/preset-roles/${readonly.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: readonly.name,
        permissions: [...readonly.permissions, 'expense:view'],
      })
      .expect(200);
    expect(updated.body.data.permissions).toContain('expense:view');

    // owner 必须保留全部权限
    const owner = res.body.data.find((r: any) => r.code === 'owner');
    await http()
      .patch(`/api/admin/preset-roles/${owner.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: owner.name, permissions: ['org:view'] })
      .expect(400);
  });
});
