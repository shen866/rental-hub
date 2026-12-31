import type { MigrationInterface, QueryRunner } from 'typeorm';
import { legacyAddressParts } from '../../shared/apartment-address';

type AddressRow = { id: string; address: string };

export class ApartmentAddress1797638400035 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`ALTER TABLE apartments ADD "provinceCode" varchar(6), ADD "cityCode" varchar(6),
      ADD "countyCode" varchar(6), ADD "addressDetail" text,
      ADD CONSTRAINT apartment_address_parts CHECK (num_nonnulls("provinceCode","cityCode","countyCode")=0 OR
        (num_nonnulls("provinceCode","cityCode","countyCode")=3 AND "addressDetail" IS NOT NULL))`);
    // 只补齐新列，保留原始地址、更新时间以及旧客户端的读取结果。
    let last: string | null = null;
    for (;;) {
      const rows: AddressRow[] = await runner.manager.query<AddressRow[]>(
        'SELECT id,address FROM apartments WHERE "deletedAt" IS NULL AND ($1::uuid IS NULL OR id>$1) ORDER BY id LIMIT 500',
        [last],
      );
      if (!rows.length) break;
      const parts = rows.map(({ id, address }) => ({
        id,
        ...legacyAddressParts(address),
      }));
      await runner.query(
        `UPDATE apartments a SET "provinceCode"=p."provinceCode","cityCode"=p."cityCode","countyCode"=p."countyCode","addressDetail"=p."addressDetail"
        FROM jsonb_to_recordset($1::jsonb) p(id uuid,"provinceCode" text,"cityCode" text,"countyCode" text,"addressDetail" text) WHERE a.id=p.id`,
        [JSON.stringify(parts)],
      );
      last = rows[rows.length - 1].id;
    }
  }
  async down(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE apartments DROP CONSTRAINT apartment_address_parts, DROP "provinceCode", DROP "cityCode", DROP "countyCode", DROP "addressDetail"',
    );
  }
}
