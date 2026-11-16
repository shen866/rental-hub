import { MigrationInterface, QueryRunner } from 'typeorm';
import { parseLegacyRoomLayout } from '../../shared/room-layout';

export class AddRoomCounts1795400019000 implements MigrationInterface {
  name = 'AddRoomCounts1795400019000';

  /** 回填可识别的户型。旧列保留供发布回滚，当前应用的新增记录由数据库提供占位值。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "rooms"
        ADD COLUMN "bedroomCount" integer,
        ADD COLUMN "bathroomCount" integer,
        ADD COLUMN "livingRoomCount" integer,
        ADD CONSTRAINT "CHK_rooms_non_negative_counts"
          CHECK ("bedroomCount" >= 0 AND "bathroomCount" >= 0 AND "livingRoomCount" >= 0),
        ALTER COLUMN "layout" SET DEFAULT '其他'
    `);
    const layouts = (await queryRunner.query(
      `SELECT DISTINCT "layout" FROM "rooms"`,
    )) as { layout: string }[];
    const counts = layouts.map(({ layout }) => ({
      layout,
      ...parseLegacyRoomLayout(layout),
    }));
    await queryRunner.query(
      `
      UPDATE "rooms" AS room
      SET "bedroomCount" = counts."bedroomCount",
          "bathroomCount" = counts."bathroomCount",
          "livingRoomCount" = counts."livingRoomCount"
      FROM jsonb_to_recordset($1::jsonb) AS counts(
        "layout" text, "bedroomCount" integer, "bathroomCount" integer, "livingRoomCount" integer
      )
      WHERE room."layout" = counts."layout"
      `,
      [JSON.stringify(counts)],
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "rooms"
        DROP CONSTRAINT "CHK_rooms_non_negative_counts",
        DROP COLUMN "bedroomCount",
        DROP COLUMN "bathroomCount",
        DROP COLUMN "livingRoomCount",
        ALTER COLUMN "layout" DROP DEFAULT
    `);
  }
}
