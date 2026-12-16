import { templateName, withAdmin } from './test-database';

export default async function teardown() {
  const name = templateName();
  await withAdmin(async (admin) => {
    await admin.query(`DROP DATABASE IF EXISTS "${name}"`);
  });
  delete process.env.RENTAL_JEST_TEMPLATE;
}
