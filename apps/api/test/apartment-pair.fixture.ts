import { DataSource } from 'typeorm';
import { createTestApp, createUser, createApartment } from './helpers';

/** 同一所有者在两套同名公寓中分别执行仓储断言，关闭应用由调用方负责。 */
export async function createApartmentPair() {
  const app = await createTestApp();
  try {
    const owner = await createUser(app, 'creator');
    const a = await createApartment(app, owner.headers, '同名', '甲路');
    const b = await createApartment(app, owner.headers, '同名', '乙路');
    return { app, db: app.get(DataSource), a, b, owner };
  } catch (error) {
    await app.close();
    throw error;
  }
}
