import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 附加费类型可配置化：
 * - 新增 fee_types 字典表并预置原 6 种类型（管理/卫生/电梯/物业/网络/其他）
 * - lease_fees 增加 feeTypeId 引用字典；type 允许为空（新签约按字典类型，账单归入附加费）
 * - 历史附加费按原 type 回填 feeTypeId，名称快照继续保留
 */
export class AddConfigurableFeeTypes1789940000000 implements MigrationInterface {
  name = 'AddConfigurableFeeTypes1789940000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "fee_types" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_13c213789b6c9fc376303db1fb9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_fee_types_name" ON "fee_types" ("name") WHERE "deletedAt" IS NULL`,
    );

    const defaults: [name: string, legacyType: string][] = [
      ['管理费', 'MANAGEMENT'],
      ['卫生费', 'SANITATION'],
      ['电梯费', 'ELEVATOR'],
      ['物业费', 'PROPERTY'],
      ['网络费', 'NETWORK'],
      ['其他', 'OTHER'],
    ];
    for (const [name] of defaults) {
      await queryRunner.query(`INSERT INTO "fee_types" ("name") VALUES ($1)`, [
        name,
      ]);
    }

    await queryRunner.query(`ALTER TABLE "lease_fees" ADD "feeTypeId" uuid`);
    await queryRunner.query(
      `ALTER TABLE "lease_fees" ALTER COLUMN "type" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "lease_fees" ADD CONSTRAINT "FK_eff3276658d358398727cf7231c" FOREIGN KEY ("feeTypeId") REFERENCES "fee_types"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    // 历史数据按原 type 关联到预置类型（名称快照保留不变）
    await queryRunner.query(
      `UPDATE "lease_fees" lf SET "feeTypeId" = ft."id" FROM "fee_types" ft WHERE ft."deletedAt" IS NULL AND ft."name" = CASE lf."type" WHEN 'MANAGEMENT' THEN '管理费' WHEN 'SANITATION' THEN '卫生费' WHEN 'ELEVATOR' THEN '电梯费' WHEN 'PROPERTY' THEN '物业费' WHEN 'NETWORK' THEN '网络费' WHEN 'OTHER' THEN '其他' END`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "lease_fees" DROP CONSTRAINT "FK_eff3276658d358398727cf7231c"`,
    );
    // 回退前把字典类型产生的新费用归入「其他」，满足原 NOT NULL 约束
    await queryRunner.query(
      `UPDATE "lease_fees" SET "type" = 'OTHER' WHERE "type" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "lease_fees" ALTER COLUMN "type" SET NOT NULL`,
    );
    await queryRunner.query(`ALTER TABLE "lease_fees" DROP COLUMN "feeTypeId"`);
    await queryRunner.query(`DROP INDEX "public"."uq_fee_types_name"`);
    await queryRunner.query(`DROP TABLE "fee_types"`);
  }
}
