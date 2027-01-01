import {
  businessTables,
  enforceBusinessScope,
  prepareScopedOperations,
} from './business-scope';
import type { EntityManager } from 'typeorm';

/** 只在已迁移的独立库内授予现有登录角色所需权限。调用方持有迁移事务。 */
export async function prepareApartmentRuntime(
  manager: EntityManager,
  role: string,
) {
  if (
    !manager.queryRunner?.isTransactionActive ||
    !/^[a-z_][a-z0-9_]{0,62}$/.test(role)
  )
    throw new Error('需要迁移事务和独立运行角色');
  const [state] = await manager.query<
    { initialized: boolean; apartmentMode: boolean }[]
  >(
    'SELECT initialized,"apartmentMode" FROM system_state WHERE key=\'default\' FOR UPDATE',
  );
  if (!state || (state.initialized && !state.apartmentMode))
    throw new Error('不能直接切换存量单组织库');
  const [safe] = await manager.query<unknown[]>(
    `SELECT 1 FROM pg_roles r WHERE rolname=$1 AND rolcanlogin AND NOT rolsuper
 AND NOT rolbypassrls AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND rolname<>current_user
 AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid)
 AND NOT EXISTS(SELECT FROM pg_database WHERE datname=current_database() AND datdba=r.oid)
 AND NOT EXISTS(SELECT FROM pg_class WHERE relnamespace='public'::regnamespace AND relowner=r.oid)`,
    [role],
  );
  if (!safe) throw new Error('请使用无继承、非所有者的普通运行账号');
  const [version] = await manager.query<{ version: number }[]>(
    'SELECT "scopeVersion" AS version FROM system_state',
  );
  if (!version || ![0, 1].includes(version.version))
    throw new Error('公寓数据版本不兼容');
  if (!version.version) {
    if (!state.initialized) {
      if (
        (await manager.query<unknown[]>('SELECT FROM apartments LIMIT 1'))
          .length
      )
        throw new Error('请先完成存量映射');
      await manager.query(`CREATE TABLE apartment_fee_defaults AS SELECT name FROM fee_types WHERE "deletedAt" IS NULL;
      DELETE FROM fee_types WHERE NOT EXISTS(SELECT FROM lease_fees)`);
    }
    await enforceBusinessScope(manager);
  }
  await prepareScopedOperations(manager);
  const user = '"' + role + '"';
  await manager.query(`
 ALTER TABLE room_operating_history ENABLE ROW LEVEL SECURITY;
 ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
 ALTER TABLE apartments ENABLE ROW LEVEL SECURITY;
 ALTER TABLE master_leases ENABLE ROW LEVEL SECURITY;
 ALTER TABLE apartment_management ENABLE ROW LEVEL SECURITY;
 ALTER TABLE room_furnishings ENABLE ROW LEVEL SECURITY;
 ALTER VIEW apartment_overview SET (security_invoker=true);
 GRANT USAGE ON SCHEMA public TO ${user};
 REVOKE ALL ON platform_grants,account_tokens FROM ${user};
 REVOKE SELECT ON roles,role_permissions,user_additional_roles FROM ${user};
 GRANT SELECT ON platform_permissions,owned_apartments,effective_quotas,apartment_usage TO ${user};
 GRANT SELECT,UPDATE ON platform_defaults TO ${user};
 GRANT SELECT,INSERT,UPDATE ON system_admin TO ${user};
 GRANT SELECT ON platform_failed_events TO ${user};
 GRANT SELECT ON platform_billing_failures TO ${user};
 GRANT SELECT ON apartment_directory,apartment_overview,apartment_management TO ${user};
 GRANT SELECT,INSERT,UPDATE,DELETE ON ${businessTables.filter((t) => t !== 'apartments').join(',')} TO ${user};
 GRANT SELECT ON ledger_expense_months,ledger_expense_exclusions TO ${user};
 GRANT SELECT ON apartment_fee_defaults,lease_import_details,primary_payment_bills TO ${user};
 GRANT UPDATE (name,address,code,"defaultWaterUnitPrice","defaultPowerUnitPrice","updatedAt") ON apartment_overview TO ${user};
 GRANT USAGE ON SEQUENCE bill_statement_numbers,payment_allocation_order TO ${user};
 GRANT SELECT,INSERT,UPDATE ON apartment_jobs TO ${user};
 GRANT SELECT,INSERT,DELETE,UPDATE ("requestId") ON apartment_request_records TO ${user};
 GRANT SELECT,INSERT,UPDATE,DELETE ON apartment_dispatch_claims TO ${user};
 REVOKE UPDATE ("apartmentMode","organizationName") ON system_state FROM ${user};
 REVOKE UPDATE ON system_state FROM ${user};
 GRANT SELECT,UPDATE (initialized,"initializedAt","initializedBy","updatedAt") ON system_state TO ${user};
 GRANT UPDATE ("confirmedAt") ON apartment_service_breaks TO ${user};
 GRANT SELECT,INSERT,UPDATE,DELETE ON assistant_sessions TO ${user};
 GRANT SELECT,INSERT ON assistant_turns TO ${user};
 GRANT SELECT,INSERT,UPDATE ON account_visits TO ${user};
 GRANT SELECT,INSERT,UPDATE,DELETE ON leasing_visits TO ${user};
 GRANT SELECT,INSERT ON lease_move_ins TO ${user};
 GRANT SELECT,INSERT ON operation_audits,apartment_service_breaks TO ${user};
 GRANT SELECT,INSERT,UPDATE ON room_operating_history,apartments,rooms,users,apartment_access,apartment_members,apartment_invitations,apartment_roles,apartment_settings TO ${user};
 GRANT SELECT,INSERT,UPDATE,DELETE ON apartment_groups,apartment_group_items TO ${user};
 GRANT SELECT,INSERT,UPDATE,DELETE ON phone_appeals,platform_roles,platform_user_roles,user_quotas,sms_challenges,apartment_member_roles,apartment_invitation_roles,import_model_settings,ai_services,ai_import_policy,ai_assistant_policy,room_furnishings TO ${user};
 UPDATE system_state SET "apartmentMode"=true,"scopeVersion"=1 WHERE key='default';
 `);
}
