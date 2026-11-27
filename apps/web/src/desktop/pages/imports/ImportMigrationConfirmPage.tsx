import { Navigate } from 'react-router-dom';
import { usePermission } from '../../auth/AuthContext';
import BatchConfirmPage from './BatchConfirmPage';
import { MIGRATION_IMPORT_CONFIG } from './migration-import-config';

/** 数据迁入确认页 */
export default function ImportMigrationConfirmPage() {
  const has = usePermission();
  if (!has('import:manage'))
    return <Navigate to={MIGRATION_IMPORT_CONFIG.listRoute} replace />;
  return <BatchConfirmPage config={MIGRATION_IMPORT_CONFIG} />;
}
