import { getMigrationImportsControllerExportSystemDataUrl } from '@rental-hub/api-client';
import { usePermission } from '../../auth/AuthContext';
import { Alert, Button, Typography } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { useMutation } from '@tanstack/react-query';
import { PageCard, PageHeader } from '../../components';
import { useErrorMessage } from '../../lib/http';
import { downloadFile } from './download';
import ImportBatchList from './ImportBatchList';
import ImportCreatePanel from './ImportCreatePanel';
import { MIGRATION_IMPORT_CONFIG } from './migration-import-config';

/** 数据迁入：一个 Excel（四张业务工作表）迁入存量公寓与租约，提交前可在线编辑，提交即启用经营。 */
export default function ImportMigrationPage() {
  const has = usePermission();
  const canImport = has('import:manage');
  const canExport = has('data:export');
  const showError = useErrorMessage();
  const exportMutation = useMutation({
    mutationFn: () =>
      downloadFile(
        getMigrationImportsControllerExportSystemDataUrl(),
        'migration-export.xlsx',
      ),
    onError: showError,
  });

  return (
    <div>
      <PageHeader title="数据迁移" />
      {canExport && (
        <PageCard title="导出数据">
          <Typography.Paragraph>
            按导入模板导出当前有效拿房合同下的公寓、出租单元、在住租约及已确认的未结正向应收应付。可将文件上传到接管系统，核对后提交。
          </Typography.Paragraph>
          <Button
            icon={<DownloadOutlined />}
            loading={exportMutation.isPending}
            onClick={() => exportMutation.mutate()}
          >
            导出迁移文件
          </Button>
        </PageCard>
      )}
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
