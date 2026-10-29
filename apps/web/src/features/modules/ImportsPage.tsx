import { Button, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useMigrationImportsControllerCreateBatch,
  useMigrationImportsControllerListBatches,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS } from '../../auth/permissions';
import Pager from '../../components/Pager';
import { ListState, SectionTitle, Status } from '../../components/UI';
import { useServerPagination } from '../../hooks/useServerPagination';
import { date, errorMessage, statusText } from '../../lib/format';
import { downloadAuthorizedFile } from '../../lib/request';
import ModuleLayout from './ModuleLayout';

/** 从 Excel 创建迁入草稿，并提供模板、系统数据导出和批次继续办理入口。 */
export default function ImportsPage() {
  const navigate = useNavigate();
  const [downloading, setDownloading] = useState('');
  const { page, pageSize, setPage } = useServerPagination();
  const query = useMigrationImportsControllerListBatches({ page, pageSize });
  const create = useMigrationImportsControllerCreateBatch({
    mutation: {
      onSuccess(response) {
        Toast.show('批次已创建，请核对后提交');
        void query.refetch();
        void navigate(`/imports/batches/${response.data.id}`);
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const batches = query.data?.data.items ?? [];
  const download = async (kind: 'template' | 'export') => {
    setDownloading(kind);
    try {
      await downloadAuthorizedFile(
        `/api/v1/staff/imports/migration/${kind === 'template' ? 'template' : 'export'}`,
        kind === 'template'
          ? 'migration-import-template.xlsx'
          : 'system-data-export.xlsx',
      );
    } catch (error) {
      Toast.show(errorMessage(error));
    } finally {
      setDownloading('');
    }
  };
  const upload = (file?: File) => {
    if (!file) return;
    if (!file.name.endsWith('.xlsx') || file.size > 5 * 1024 * 1024) {
      Toast.show('请选择不超过 5 MB 的 .xlsx 文件');
      return;
    }
    create.mutate({ data: { file } });
  };
  return (
    <ModuleLayout title="数据迁入" eyebrow="DATA IMPORT">
      <div className="room-list-actions">
        <Can permission={PERMISSIONS.importManage}>
          <Button
            loading={downloading === 'template'}
            onClick={() => void download('template')}
          >
            下载模板
          </Button>
        </Can>
        <Can permission={PERMISSIONS.dataExport}>
          <Button
            loading={downloading === 'export'}
            onClick={() => void download('export')}
          >
            导出系统数据
          </Button>
        </Can>
      </div>
      <Can permission={PERMISSIONS.importManage}>
        <section className="contract-panel">
          <h2>上传 Excel 创建批次</h2>
          <p>
            包含“公寓台账”“租约台账”两个工作表；提交前可在线修正，确认时整批落地。
          </p>
          <input
            aria-label="迁入 Excel"
            type="file"
            accept=".xlsx"
            disabled={create.isPending}
            onChange={(event) => upload(event.target.files?.[0])}
          />
          {create.isPending && <p>正在上传并校验，请勿重复提交…</p>}
        </section>
      </Can>
      <SectionTitle title="迁入批次" />
      <section className="import-list">
        <ListState
          loading={query.isLoading}
          error={query.error}
          onRetry={() => void query.refetch()}
          empty={!batches.length}
        />
        {batches.map((batch) => (
          <div className="import-batch" key={batch.id}>
            <div>
              <strong>{batch.fileName}</strong>
              <Status>{statusText(batch.status)}</Status>
            </div>
            <p>
              {batch.totalRows} 行 · {batch.failedRows} 行错误 ·{' '}
              {date(batch.createdAt)}
            </p>
            <Button
              fill="none"
              onClick={() => void navigate(`/imports/batches/${batch.id}`)}
            >
              {batch.status === 'COMPLETED' ? '查看结果' : '继续核对'}
            </Button>
          </div>
        ))}
      </section>
      <Pager
        page={page}
        pageSize={pageSize}
        total={query.data?.data.total ?? 0}
        onChange={setPage}
      />
    </ModuleLayout>
  );
}
