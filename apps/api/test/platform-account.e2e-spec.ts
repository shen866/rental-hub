import { DataSource } from 'typeorm';
import request from 'supertest';
import { createTestApp, nextPhone } from './helpers';
const auth = '/api/v1/staff/auth',
  platform = '/api/v1/platform',
  password = 'test-pass-123';
/** 新账号不继承创建者的系统角色或经营权限，重试不会覆盖密码。 */
it('仅系统管理员可创建无授权账号，重复创建冲突且日志不回显密码', async () => {
  const app = await createTestApp(false);
  try {
    const http = request(app.getHttpServer());
    const account = nextPhone();
    await http
      .post('/api/v1/setup')
      .send({
        account,
        password,
        confirmPassword: password,
        username: '系统管理员',
      })
      .expect(201);
    const login = async (name: string) => {
      const response = await http
        .post(auth + '/login')
        .send({ account: name, password })
        .expect(201);
      return {
        Authorization: 'Bearer ' + String(response.body.data.accessToken),
      };
    };
    const root = await login(account);
    const details = {
      account: 'staff.demo',
      username: '值班员',
      reason: '新成员',
      password,
    };
    const create = (user: typeof root, input = details) =>
      http
        .post(platform + '/users')
        .set(user)
        .send(input);
    await create(root, { ...details, account: nextPhone() }).expect(400);
    await create(root).expect(201);
    await create(root, { ...details, password: 'Changed123' }).expect(409);
    const member = await login(details.account);
    await create(member, { ...details, account: 'test.demo' }).expect(403);
    const self = await http
      .get(auth + '/access')
      .set(member)
      .expect(200);
    expect(self.body.data).toMatchObject({
      grants: [],
      roleIds: [],
      owned: 0,
      joined: 0,
    });
    await http
      .get(platform + '/audits')
      .set(member)
      .expect(403);
    const operations = platform + '/operations';
    await http.get(operations).expect(401);
    await http.get(operations).set(member).expect(403);
    const phone = nextPhone();
    await app
      .get(DataSource)
      .query(
        'UPDATE users SET account=$1,phone=$1,"smsRegistered"=true,"activatedAt"=now() WHERE id=$2',
        [phone, self.body.data.id],
      );
    const reason = '核对仅健康权限的运维访问范围';
    await http
      .put(platform + '/roles')
      .set(root)
      .send({
        name: '仅健康',
        description: '运行状态',
        permissions: ['health'],
        reason,
      })
      .expect(200);
    const roles = (
      await http
        .get(platform + '/roles')
        .set(root)
        .expect(200)
    ).body.data.roles;
    const health = roles.find(
      (role: { name: string }) => role.name === '仅健康',
    );
    await http
      .put(platform + '/users/' + self.body.data.id + '/roles')
      .set(root)
      .send({ roleIds: [health.id], reason })
      .expect(200);
    const observer = await login(phone);
    const access = await http
      .get(auth + '/access')
      .set(observer)
      .expect(200);
    expect(access.body.data.grants).toEqual(['health']);
    await http.get(operations).set(observer).expect(403);
    const status = await http
      .get(operations)
      .set(root)
      .expect('Cache-Control', 'private, no-store')
      .expect(200);
    expect(status.body.data).toEqual({
      collectedAt: expect.any(String),
      release: { result: 'missing' },
      backup: { result: 'missing' },
      restore: { result: 'missing' },
    });
    const logs = await http
      .get(platform + '/audits')
      .set(root)
      .expect(200);
    expect(logs.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: 'user.create', reason: '新成员' }),
      ]),
    );
    expect(logs.text).not.toContain(password);
  } finally {
    await app.close();
  }
});
