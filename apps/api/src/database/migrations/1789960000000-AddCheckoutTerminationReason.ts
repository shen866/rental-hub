import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 退租两阶段流程（发起退租 / 办理结算分离）：
 * checkouts 增加 terminationReason 列，退租发起时落库，
 * 供后续「办理结算」环节计算提前退租违约金/赔偿（原在一次性 terminate 中由 DTO 直传）。
 */
export class AddCheckoutTerminationReason1789960000000 implements MigrationInterface {
  name = 'AddCheckoutTerminationReason1789960000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "checkouts" ADD "terminationReason" varchar`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "checkouts" DROP COLUMN "terminationReason"`,
    );
  }
}
