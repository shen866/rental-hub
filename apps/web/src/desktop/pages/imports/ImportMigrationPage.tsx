import { Alert, Button } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { useMutation } from '@tanstack/react-query';
import { getMigrationImportsControllerExportSystemDataUrl } from '@rental-hub/api-client';
import { usePermission } from '../../auth/AuthContext';
import { PageCard, PageHeader } from '../../components';
import { useErrorMessage } from '../../lib/http';
import { downloadFile } from './download';
import ImportBatchList from './ImportBatchList';
import ImportCreatePanel from './ImportCreatePanel';
import { MIGRATION_IMPORT_CONFIG } from './migration-import-config';

/** 数据迁入：一个 Excel（四张业务工作表）迁入存量公寓与租约，提交前可在线编辑，提交即启用经营。 */
export default function ImportMigrationPage() {
  const has = usePermission();
  const showError = useErrorMessage();

  const exportMutation = useMutation({
    mutationFn: () =>
      downloadFile(
        getMigrationImportsControllerExportSystemDataUrl(),
        'migration-export.zip',
      ),
    onError: showError,
  });

  const canImport = has('import:manage');
  const canExport = has('data:export');

  return (
    <div>
      <PageHeader
        title="数据迁移"
        sub="每套公寓使用一份工作簿，房间、租约和历史账单随公寓一起迁入。"
        actions={
          canExport && (
            <Button
              icon={<DownloadOutlined />}
              loading={exportMutation.isPending}
              onClick={() => exportMutation.mutate()}
            >
              按公寓导出 ZIP
            </Button>
          )
        }
      />
      {canImport && (
        <>
          <ImportCreatePanel config={MIGRATION_IMPORT_CONFIG} />
          <PageCard title="导入批次">
            <ImportBatchList config={MIGRATION_IMPORT_CONFIG} />
          </PageCard>
        </>
      )}
      {!canImport && !canExport && (
        <Alert type="info" title="当前账号没有数据迁移权限" />
      )}
    </div>
  );
}
