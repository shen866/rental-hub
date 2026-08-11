import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  createTestApp,
  createUser,
  createUserAndOrg,
  randomPhone,
  TestAccount,
} from './helpers';

describe('Organizations (e2e)', () => {
  let app: INestApplication;
  let owner: TestAccount;

  beforeAll(async () => {
    app = await createTestApp();
    owner = await createUserAndOrg(app, '组织测试');
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('创建组织：创建者自动成为 owner 成员', async () => {
    const res = await http()
      .get('/api/organizations')
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);

    const mine = res.body.data.find(
      (m: any) => m.organization.id === owner.orgId,
    );
    expect(mine).toBeDefined();
    expect(mine.role.code).toBe('owner');
    expect(mine.role.permissions).toEqual(['*']);
  });

  it('组织详情：成员可访问', async () => {
    const res = await http()
      .get(`/api/organizations/${owner.orgId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
    expect(res.body.data.id).toBe(owner.orgId);
  });

  it('按手机号添加成员：未注册 404、成功后重复添加 409', async () => {
    // 未注册手机号 → 404
    await http()
      .post(`/api/organizations/${owner.orgId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ phone: randomPhone(), roleId: crypto.randomUUID() })
      .expect(404);

    // 查系统预置角色 readonly
    const rolesRes = await http()
      .get(`/api/organizations/${owner.orgId}/roles`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
    const readonlyRole = rolesRes.body.data.find(
      (r: any) => r.code === 'readonly',
    );
    expect(readonlyRole).toBeDefined();

    // 注册第二个用户并加入组织
    const member = await createUser(app);
    await http()
      .post(`/api/organizations/${owner.orgId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ phone: member.phone, roleId: readonlyRole.id })
      .expect(201);

    // 重复添加 → 409
    await http()
      .post(`/api/organizations/${owner.orgId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ phone: member.phone, roleId: readonlyRole.id })
      .expect(409);

    // 新成员可见成员列表（2 人：owner + readonly）
    const membersRes = await http()
      .get(`/api/organizations/${owner.orgId}/members`)
      .set('Authorization', `Bearer ${member.token}`)
      .expect(200);
    expect(membersRes.body.data).toHaveLength(2);

    // readonly 成员无写权限：创建公寓 → 403
    await http()
      .post('/api/apartments')
      .set('Authorization', `Bearer ${member.token}`)
      .set('x-organization-id', owner.orgId)
      .send({ name: '越权公寓', address: '某地址' })
      .expect(403);
  });

  it('非成员访问组织数据返回 403', async () => {
    const outsider = await createUser(app);

    await http()
      .get(`/api/organizations/${owner.orgId}`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .expect(403);

    await http()
      .get(`/api/organizations/${owner.orgId}/members`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .expect(403);

    // 带他人组织上下文访问业务接口 → 403
    await http()
      .get('/api/apartments')
      .set('Authorization', `Bearer ${outsider.token}`)
      .set('x-organization-id', owner.orgId)
      .expect(403);
  });

  it('缺少 x-organization-id 头访问业务接口返回 400', async () => {
    const res = await http()
      .get('/api/apartments')
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(400);
    expect(res.body.message).toContain('x-organization-id');
  });

  it('未登录访问组织接口返回 401', async () => {
    await http().get('/api/organizations').expect(401);
  });
});
