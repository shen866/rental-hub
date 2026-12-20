import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { businessToday, startOfDay } from '../src/common/utils/date.util';
import { SmsAuthService } from '../src/modules/auth/sms-auth.service';
import { createTestApp, createUser, nextPhone } from './helpers';

const run = process.env.E2E_CLIENT_OPENING === '1' ? it : it.skip;
run(
  '新版开业：跨端建寓、邀请、建房、定价、接管、查房及撤权',
  async () => {
    const app = await createTestApp();
    const db = app.get(DataSource);
    let code = '';
    const sms = jest.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      code =
        new URL(input instanceof Request ? input.url : input).searchParams.get(
          'code',
        ) ?? '';
      return Promise.resolve(
        Response.json({ code: 200, msg: 'ok', request_id: 'mock' }),
      );
    });
    try {
      const owner = await createUser(app, 'creator');
      const phone = nextPhone();
      app.get(ConfigService).set('app.smsTemplateCode', 'test_template');
      await app.get(SmsAuthService).sendRegistrationCode(phone);
      expect(code).toMatch(/^\d{6}$/);
      const today = businessToday();
      await promisify(execFile)(process.execPath, ['test/opening-live.mjs'], {
        cwd: '../client',
        timeout: 90000,
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          CHROMIUM_PATH: process.env.CHROMIUM_PATH,
          ACCOUNT: owner.account,
          PHONE: phone,
          CODE: code,
          TEST_APP_ORIGIN: await app.getUrl(),
          TODAY: today,
          END: startOfDay(today).add(2, 'year').format('YYYY-MM-DD'),
        },
      });
      const api = request(app.getHttpServer());
      const base = '/api/v1/staff/auth/';
      const choices = await api
        .get(base + 'apartments')
        .set(owner.headers)
        .expect(200);
      expect(choices.body.data).toHaveLength(2);
      const summary = await api
        .post(base + 'workspace/summary')
        .set(owner.headers)
        .send({ type: 'ALL' })
        .expect(200);
      expect(summary.body.data.apartments).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            apartmentName: '青禾',
            rooms: 5,
            vacant: 5,
          }),
          expect.objectContaining({ apartmentName: '云庭', rooms: 0 }),
        ]),
      );
      expect(
        await db.query(
          'SELECT count(*)::int AS total FROM apartment_members WHERE "disabledAt" IS NOT NULL',
        ),
      ).toEqual([{ total: 1 }]);
    } finally {
      sms.mockRestore();
      await app.close();
    }
  },
  110000,
);
