import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OptionalContractContacts1797638400031 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE landlords ALTER COLUMN name DROP NOT NULL;
      ALTER TABLE tenants DROP CONSTRAINT "CHK_tenant_profile_fields";
      UPDATE tenants SET "profileStatus"='COMPLETE'
        WHERE name IS NOT NULL AND phone IS NULL;
      ALTER TABLE tenants ADD CONSTRAINT "CHK_tenant_profile_fields"
        CHECK (("profileStatus"='COMPLETE')=(name IS NOT NULL));

      -- 兼容滚动发布期间旧服务导入或清空手机号时写入的旧状态。
      CREATE FUNCTION normalize_named_tenant_status() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        NEW."profileStatus" := 'COMPLETE';
        RETURN NEW;
      END $$;
      CREATE TRIGGER normalize_named_tenant_status BEFORE INSERT OR UPDATE ON tenants
        FOR EACH ROW WHEN (NEW.name IS NOT NULL AND NEW.phone IS NULL AND NEW."profileStatus"='PENDING')
        EXECUTE FUNCTION normalize_named_tenant_status();
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      UPDATE landlords SET name='' WHERE name IS NULL;
      ALTER TABLE landlords ALTER COLUMN name SET NOT NULL;
      DROP TRIGGER normalize_named_tenant_status ON tenants;
      DROP FUNCTION normalize_named_tenant_status();
      ALTER TABLE tenants DROP CONSTRAINT "CHK_tenant_profile_fields";
      UPDATE tenants SET "profileStatus"='PENDING'
        WHERE name IS NOT NULL AND phone IS NULL;
      ALTER TABLE tenants ADD CONSTRAINT "CHK_tenant_profile_fields"
        CHECK (("profileStatus"='COMPLETE')=(name IS NOT NULL AND phone IS NOT NULL));
    `);
  }
}
