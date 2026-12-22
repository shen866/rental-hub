import request from 'supertest';
import { DataSource } from 'typeorm';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { useApartmentRuntime } from './postgres.setup';
import { createTestApp } from './helpers';

const browserTimeoutMs = 240_000;
const run = process.env.E2E_OPERATIONS_BROWSER === '1' ? it : it.skip;
run(
  '系统角色、用户额度和公寓设置跨端验证',
  async () => {
    await useApartmentRuntime();
    const app = await createTestApp(false);
    try {
      const password = 'ApartmentPass123';
      await request(app.getHttpServer())
        .post('/api/v1/setup')
        .send({
          account: '13900000100',
          username: '系统管理员',
          password,
          confirmPassword: password,
        })
        .expect(201);
      const db = app.get(DataSource);
      await db.query('UPDATE users SET phone=account,"smsRegistered"=true');
      await db.query(
        'INSERT INTO users(account,phone,username,"passwordHash","smsRegistered") SELECT $1,$1,$2,"passwordHash",true FROM users',
        ['13900000101', '经营者'],
      );
      await promisify(execFile)(
        process.execPath,
        ['../client/test/apartment-live.mjs'],
        {
          timeout: browserTimeoutMs,
          env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            CHROMIUM_PATH: process.env.CHROMIUM_PATH,
            TEST_APP_ORIGIN: await app.getUrl(),
          },
        },
      );
    } finally {
      await app.close();
    }
  },
  browserTimeoutMs + 20_000,
);
