import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RoomNumberNaturalOrder1797033600001 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE COLLATION room_number_natural
      (provider = icu, locale = 'zh-CN-u-kn-true')`);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP COLLATION room_number_natural');
  }
}
