import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 周期应付账单按「租金 / 水电」拆分成两张独立账单（可分别付款）：
 * expenses 新增 billKind 枚举列，仅新出账写入；存量合并账单保持 null 不迁移。
 * 拆分后租金账单不会被待抄表水电阻塞，水电账单读数齐全后单独转 UNPAID。
 */
export class SplitRentAndUtilityExpenses1790200000000 implements MigrationInterface {
  name = 'SplitRentAndUtilityExpenses1790200000000';

  public async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TYPE "public"."expenses_billkind_enum" AS ENUM('RENT', 'UTILITY')`,
    );
    await runner.query(
      `ALTER TABLE "expenses" ADD "billKind" "public"."expenses_billkind_enum"`,
    );
  }

  public async down(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "expenses" DROP COLUMN "billKind"`);
    await runner.query(`DROP TYPE "public"."expenses_billkind_enum"`);
  }
}
