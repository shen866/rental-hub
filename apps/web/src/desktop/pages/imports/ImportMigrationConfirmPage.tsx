import BatchConfirmPage from './BatchConfirmPage';
import { MIGRATION_IMPORT_CONFIG } from './migration-import-config';

/** 数据迁入确认页 */
export default function ImportMigrationConfirmPage() {
  return <BatchConfirmPage config={MIGRATION_IMPORT_CONFIG} />;
}
