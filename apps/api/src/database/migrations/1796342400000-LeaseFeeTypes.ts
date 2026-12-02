import type { MigrationInterface, QueryRunner } from 'typeorm';

export class LeaseFeeTypes1796342400000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`UPDATE fee_types SET "deletedAt" = now()
      WHERE name IN ('网络费','物业费','电梯费','其他') AND "deletedAt" IS NULL`);
    await runner.query(
      `INSERT INTO fee_types (name) VALUES ('网费') ON CONFLICT DO NOTHING`,
    );
    await runner.query(`UPDATE lease_fees f SET "feeTypeId" = t.id FROM fee_types t
      WHERE f."feeTypeId" IS NULL AND f.name = t.name AND t."deletedAt" IS NULL`);
  }

  /** 回退可选字典，同时保留租约已经引用的类型记录。 */
  async down(runner: QueryRunner) {
    await runner.query(`UPDATE fee_types SET "deletedAt" = now()
      WHERE name = '网费' AND "deletedAt" IS NULL`);
    await runner.query(`INSERT INTO fee_types (name)
      VALUES ('网络费'),('物业费'),('电梯费'),('其他') ON CONFLICT DO NOTHING`);
  }
}
