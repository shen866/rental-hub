import { Button, Space } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { useMutation } from '@tanstack/react-query';
import { PageCard, PageHeader } from '../../components';
import { useErrorMessage } from '../../lib/http';
import { downloadFile } from './download';
import { API_BASE } from './import-kind';
import ImportBatchList from './ImportBatchList';
import ImportCreatePanel from './ImportCreatePanel';
import ImportTemplateButton from './ImportTemplateButton';
import { MIGRATION_IMPORT_CONFIG } from './migration-import-config';

/** 数据迁入：一个 Excel（公寓台账 + 租约台账双工作表）迁入存量公寓与租约，提交前可在线编辑，提交即启用经营。 */
export default function ImportMigrationPage() {
  const showError = useErrorMessage();
  const exportMutation = useMutation({
    mutationFn: () =>
      downloadFile(
        `${API_BASE}/${MIGRATION_IMPORT_CONFIG.apiPath}/export`,
        'system-data-export.xlsx',
      ),
    onError: showError,
  });

  return (
    <div>
      <PageHeader
        title="数据迁入"
        sub="上传含「公寓台账」「租约台账」两个工作表的 Excel 迁入存量房源与租约；提交前可在线编辑，提交即启用经营。"
        actions={
          <Space wrap>
            <ImportTemplateButton config={MIGRATION_IMPORT_CONFIG} />
            <Button
              icon={<DownloadOutlined />}
              loading={exportMutation.isPending}
              onClick={() => exportMutation.mutate()}
            >
              导出系统数据
            </Button>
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
