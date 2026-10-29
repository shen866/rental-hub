import { Button, Dialog, List, NoticeBar, Tabs, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useMigrationImportsControllerConfirmBatch,
  useMigrationImportsControllerDeleteBatchRow,
  useMigrationImportsControllerGetBatch,
  useMigrationImportsControllerRemoveBatch,
  useMigrationImportsControllerUploadBatchFile,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS } from '../../auth/permissions';
import ConfirmSheet from '../../components/ConfirmSheet';
import { DetailHeader, ListState, SectionTitle } from '../../components/UI';
import { date, errorMessage } from '../../lib/format';
import { downloadAuthorizedFile } from '../../lib/request';
import ImportRowForm from './ImportRowForm';
import {
  displayValue as String,
  importSheets,
  sheetRows,
  type ImportRow,
} from './importFields';

/** 核对双工作表批次，支持行修正、文件替换、整批确认与草稿清除。 */
export default function ImportBatchPage() {
  const { batchId = '' } = useParams();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState('apartments');
  const [editing, setEditing] = useState<ImportRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const query = useMigrationImportsControllerGetBatch(batchId);
  const batch = query.data?.data;
  const refresh = () => void query.refetch();
  const confirm = useMigrationImportsControllerConfirmBatch({
    mutation: {
      onSuccess(response) {
        Toast.show(
          `迁入完成：新建 ${response.data.leases.created} 份租约，更新 ${response.data.leases.updated} 份`,
        );
        refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const remove = useMigrationImportsControllerRemoveBatch({
    mutation: {
      onSuccess() {
        Toast.show('批次已清除');
        void navigate('/imports');
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const upload = useMigrationImportsControllerUploadBatchFile({
    mutation: {
      onSuccess() {
        Toast.show('批次行已按新文件替换');
        refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const deleteRow = useMigrationImportsControllerDeleteBatchRow({
    mutation: {
      onSuccess() {
        Toast.show('批次行已删除');
        refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  if (!batch)
    return (
      <div className="page">
        <DetailHeader title="迁入确认" />
        <ListState
          loading={query.isLoading}
          error={query.error}
          empty={!query.isLoading}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  const rows = sheetRows(batch.rows, sheet);
  const currentSheet =
    importSheets.find((item) => item.key === sheet) ?? importSheets[0];
  const replaceFile = (file?: File) => {
    if (!file) return;
    if (!file.name.endsWith('.xlsx') || file.size > 5 * 1024 * 1024) {
      Toast.show('请选择不超过 5 MB 的 .xlsx 文件');
      return;
    }
    upload.mutate({ batchId, data: { file } });
  };
  return (
    <div className="page detail-page">
      <DetailHeader title={`迁入确认 · ${batch.fileName}`} />
      <section className="detail-hero">
        <h1>{batch.totalRows} 行数据</h1>
        <p>
          {batch.failedRows
            ? `${batch.failedRows} 行未通过校验`
            : '全部通过校验'}{' '}
          · {date(batch.updatedAt)}
        </p>
      </section>
      {batch.warnings?.map((warning, index) => (
        <NoticeBar key={index} color="info" content={String(warning.message)} />
      ))}
      {batch.status === 'COMPLETED' ? (
        <section className="settlement-preview">
          <h2>迁入已完成</h2>
          <pre>{JSON.stringify(batch.result, null, 2)}</pre>
        </section>
      ) : (
        <>
          <Can permission={PERMISSIONS.importManage}>
            <div className="room-list-actions">
              <Button
                color="primary"
                disabled={!batch.totalRows || batch.failedRows > 0}
                loading={confirm.isPending}
                onClick={() => {
                  void Dialog.confirm({
                    content: `确认整批迁入 ${batch.totalRows} 行？任一失败则整批不落地。`,
                  }).then((confirmed) => {
                    if (confirmed) confirm.mutate({ batchId });
                  });
                }}
              >
                提交迁入
              </Button>
              <Button onClick={() => setAdding(true)}>新增一行</Button>
              <input
                aria-label="重新上传 Excel"
                type="file"
                accept=".xlsx"
                onChange={(event) => replaceFile(event.target.files?.[0])}
              />
              <Button
                onClick={() => {
                  void downloadAuthorizedFile(
                    `/api/v1/staff/imports/migration/batches/${batchId}/download`,
                    `${batch.fileName}.xlsx`,
                  ).catch((error: unknown) => Toast.show(errorMessage(error)));
                }}
              >
                下载当前数据
              </Button>
              <Button
                color="danger"
                fill="none"
                onClick={() => setDeleting(true)}
              >
                清除批次
              </Button>
            </div>
          </Can>
          <Tabs className="soft-tabs" activeKey={sheet} onChange={setSheet}>
            {importSheets.map((item) => (
              <Tabs.Tab
                key={item.key}
                title={`${item.title}（${sheetRows(batch.rows, item.key).length}）`}
              />
            ))}
          </Tabs>
          <SectionTitle title={currentSheet.title} />
          <List>
            {rows.map((row) => {
              const rowNumber = Number(row.rowNumber);
              const errors = (batch.errors ?? []).filter(
                (error) =>
                  error.rowNumber === rowNumber &&
                  (!error.sheet || error.sheet === sheet),
              );
              return (
                <List.Item
                  key={rowNumber}
                  description={
                    <>
                      {currentSheet.fields
                        .slice(0, 4)
                        .map(
                          (field) =>
                            `${field.label}：${String(row[field.field] ?? '—')}`,
                        )
                        .join(' · ')}
                      {errors.map((error) => (
                        <p
                          className="danger-text"
                          key={`${String(error.field)}-${String(error.message)}`}
                        >
                          {String(error.message)}
                        </p>
                      ))}
                    </>
                  }
                  extra={
                    <Can permission={PERMISSIONS.importManage}>
                      <Button size="mini" onClick={() => setEditing(row)}>
                        修正
                      </Button>
                      <Button
                        size="mini"
                        color="danger"
                        fill="none"
                        onClick={() =>
                          deleteRow.mutate({ batchId, sheet, rowNumber })
                        }
                      >
                        删除
                      </Button>
                    </Can>
                  }
                >
                  第 {rowNumber} 行
                </List.Item>
              );
            })}
          </List>
        </>
      )}
      <ImportRowForm
        key={`${sheet}-${editing ? String(editing.rowNumber) : 'editing'}`}
        batchId={batchId}
        sheet={sheet}
        fields={currentSheet.fields}
        row={editing}
        open={!!editing}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />
      <ImportRowForm
        batchId={batchId}
        sheet={sheet}
        fields={currentSheet.fields}
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={refresh}
      />
      <ConfirmSheet
        open={deleting}
        title="清除迁入批次"
        description="仅删除尚未迁入的草稿批次与校验记录。"
        loading={remove.isPending}
        onClose={() => setDeleting(false)}
        onConfirm={() => remove.mutate({ batchId })}
      />
    </div>
  );
}
