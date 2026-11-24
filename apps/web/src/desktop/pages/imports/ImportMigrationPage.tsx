import { getMigrationImportsControllerExportSystemDataUrl } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { Button, Space } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { useMutation } from '@tanstack/react-query';
import { PageCard, PageHeader } from '../../components';
import { useErrorMessage } from '../../lib/http';
import { downloadFile } from './download';
import ImportBatchList from './ImportBatchList';
import ImportCreatePanel from './ImportCreatePanel';
import ImportTemplateButton from './ImportTemplateButton';
import { MIGRATION_IMPORT_CONFIG } from './migration-import-config';

/** 数据迁入：一个 Excel（四张业务工作表）迁入存量公寓与租约，提交前可在线编辑，提交即启用经营。 */
export default function ImportMigrationPage() {
  const permissions = useAuth().user?.role?.permissions ?? [];
  const canExport =
    permissions.includes('*') || permissions.includes('data:export');
  const showError = useErrorMessage();
  const exportMutation = useMutation({
    mutationFn: () =>
      downloadFile(
        getMigrationImportsControllerExportSystemDataUrl(),
        'system-data-export.xlsx',
      ),
    onError: showError,
  });

  return (
    <div>
      <PageHeader
        title="数据迁入"
        sub="上传含公寓、出租单元、租约、期初账单四张工作表的 Excel 迁入存量房源与租约；提交前可在线编辑，提交即启用经营。"
        actions={
          <Space wrap>
            <ImportTemplateButton config={MIGRATION_IMPORT_CONFIG} />
            {canExport && (
              <Button
                icon={<DownloadOutlined />}
                loading={exportMutation.isPending}
                onClick={() => exportMutation.mutate()}
              >
                导出系统数据
              </Button>
            )}
          </Space>
        }
      />
      <ImportCreatePanel config={MIGRATION_IMPORT_CONFIG} />
      <PageCard title="迁移批次">
        <ImportBatchList config={MIGRATION_IMPORT_CONFIG} />
      </PageCard>
    </div>
  );
}
