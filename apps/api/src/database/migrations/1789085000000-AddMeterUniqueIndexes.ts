import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 表计唯一性收敛：历史上 findOrCreate 无并发保护可能产生同房间/同公寓同类型的重复表计，
 * 先把重复表计的读数归并到读数最多的一块（并列取最早创建）并软删多余表计，
 * 再建立部分唯一索引防止再次产生。
 */
/** 归并方向：重复组内保留读数最多（并列取最早创建）的一块，其余表计待改挂读数后软删 */
type MeterMergePair = { dup_id: string; keeper_id: string };

export class AddMeterUniqueIndexes1789085000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    const mergePairs = async (
      scope: 'ROOM' | 'APARTMENT',
    ): Promise<MeterMergePair[]> => {
      const ownerColumn = scope === 'ROOM' ? '"roomId"' : '"apartmentId"';
      return (await queryRunner.query(`
        WITH ranked AS (
          SELECT m.id, m.type, m.${ownerColumn} AS owner_id,
                 ROW_NUMBER() OVER (
                   PARTITION BY m.${ownerColumn}, m.type
                   ORDER BY (SELECT COUNT(*) FROM meter_readings r WHERE r."meterId" = m.id) DESC,
                            m."createdAt" ASC
                 ) AS rn
          FROM meters m
          WHERE m.scope = '${scope}' AND m.${ownerColumn} IS NOT NULL AND m."deletedAt" IS NULL
        )
        SELECT dup.id AS dup_id, keeper.id AS keeper_id
        FROM ranked dup
        JOIN ranked keeper
          ON keeper.owner_id = dup.owner_id AND keeper.type = dup.type AND keeper.rn = 1
        WHERE dup.rn > 1
      `)) as MeterMergePair[];
    };

    for (const scope of ['ROOM', 'APARTMENT'] as const) {
      const pairs = await mergePairs(scope);
      for (const { dup_id: dupId, keeper_id: keeperId } of pairs) {
        await queryRunner.query(
          `UPDATE meter_readings SET "meterId" = $1 WHERE "meterId" = $2`,
          [keeperId, dupId],
        );
        await queryRunner.query(
          `UPDATE meters SET "deletedAt" = now() WHERE id = $1`,
          [dupId],
        );
      }
    }

    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_meters_room_type" ON "meters" ("scope", "type", "roomId") WHERE scope = 'ROOM' AND "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_meters_apartment_type" ON "meters" ("scope", "type", "apartmentId") WHERE scope = 'APARTMENT' AND "deletedAt" IS NULL`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "uq_meters_apartment_type"`);
    await queryRunner.query(`DROP INDEX "uq_meters_room_type"`);
  }
}
