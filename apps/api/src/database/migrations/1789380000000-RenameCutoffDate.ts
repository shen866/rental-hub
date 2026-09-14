import { MigrationInterface, QueryRunner } from 'typeorm';

/** 术语统一：导入域的 takeoverDate 更名为数据截止日 cutoffDate（仅改键名，语义不变）。 */
export class RenameCutoffDate1789380000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE leases SET "importHandover" = ("importHandover" - 'takeoverDate') || jsonb_build_object('cutoffDate', "importHandover"->'takeoverDate') WHERE "importHandover" ? 'takeoverDate'`,
    );
    await queryRunner.query(
      `UPDATE import_batches SET options = (options - 'takeoverDate') || jsonb_build_object('cutoffDate', options->'takeoverDate') WHERE options ? 'takeoverDate'`,
    );
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE leases SET "importHandover" = ("importHandover" - 'cutoffDate') || jsonb_build_object('takeoverDate', "importHandover"->'cutoffDate') WHERE "importHandover" ? 'cutoffDate'`,
    );
    await queryRunner.query(
      `UPDATE import_batches SET options = (options - 'cutoffDate') || jsonb_build_object('takeoverDate', options->'cutoffDate') WHERE options ? 'cutoffDate'`,
    );
  }
}
