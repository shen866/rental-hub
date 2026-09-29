import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 新增投资测算方案表 investment_scenarios：
 * 持久化物业收益计算器的输入参数（承包年限、前期投入、收入/成本假设、融资、退出与折现），
 * 收益计算在前端完成，本表不含计算结果。生成时仓库 dev 库与实体存在历史 schema 偏差
 * （lease_contracts 索引/FK、meter_readings 唯一索引、import_batches 枚举），与本表无关，不在本迁移处理。
 */
export class CreateInvestmentScenariosTable1790331679795 implements MigrationInterface {
  name = 'CreateInvestmentScenariosTable1790331679795';

  public async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TABLE "investment_scenarios" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying NOT NULL,
        "holdingYears" integer NOT NULL DEFAULT '5',
        "rentFreeMonths" integer NOT NULL DEFAULT '0',
        "deposit" numeric(12,2) NOT NULL DEFAULT '0',
        "transferFee" numeric(12,2) NOT NULL DEFAULT '0',
        "renovationCost" numeric(12,2) NOT NULL DEFAULT '0',
        "otherCost" numeric(12,2) NOT NULL DEFAULT '0',
        "roomCount" integer NOT NULL DEFAULT '0',
        "unitRent" numeric(10,2) NOT NULL DEFAULT '0',
        "occupancy" numeric(5,2) NOT NULL DEFAULT '0',
        "revenueGrowth" numeric(5,2) NOT NULL DEFAULT '0',
        "revenueGrowthStep" integer NOT NULL DEFAULT '1',
        "otherIncome" numeric(12,2) NOT NULL DEFAULT '0',
        "landlordRent" numeric(12,2) NOT NULL DEFAULT '0',
        "landlordGrowth" numeric(5,2) NOT NULL DEFAULT '0',
        "landlordGrowthStep" integer NOT NULL DEFAULT '1',
        "monthlyOpCost" numeric(12,2) NOT NULL DEFAULT '0',
        "opCostRate" numeric(5,2) NOT NULL DEFAULT '0',
        "loanAmount" numeric(12,2) NOT NULL DEFAULT '0',
        "loanRate" numeric(5,2) NOT NULL DEFAULT '0',
        "loanYears" integer NOT NULL DEFAULT '0',
        "repayMethod" character varying NOT NULL DEFAULT '等额本息',
        "exitPrice" numeric(12,2) NOT NULL DEFAULT '0',
        "exitCostRate" numeric(5,2) NOT NULL DEFAULT '0',
        "depositRefundable" boolean NOT NULL DEFAULT true,
        "discountRate" numeric(5,2) NOT NULL DEFAULT '0',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMP,
        CONSTRAINT "PK_99086e5e8cbf11c5a2da3802cab" PRIMARY KEY ("id")
      )`,
    );
  }

  public async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP TABLE "investment_scenarios"`);
  }
}
