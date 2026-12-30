import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { Notice, OperatingAction } from '../../components/business';
import {
  Button,
  Card,
  Disclosure,
  FieldStack,
  Grid,
  ListRow,
  TextInput,
  Empty,
  LoadingState,
} from '../../components/ui';
import { businessTime } from '../../lib/today';
import { useRead } from '../../auth/useRead';
import { MigrationDownload } from './MigrationDownload';
import { status } from './migrationUtils';

/** 上传、手填和历史重试都进入同一个批次核对页。 */
export function MigrationUpload({
  id,
  open,
}: {
  id: string;
  open: (batch: string) => void;
}) {
  const [fileName, select] = useState('');
  const [issue, warn] = useState('');
  const [page, change] = useState(1);
  const q = useRead(id, ['batches', page], (r) =>
    api.migrationImportsControllerListBatches({ page, pageSize: 20 }, r),
  );
  return (
    <FieldStack>
      <Card>
        <h3>导入台账</h3>
        <p>
          选择 Excel 台账（.xlsx 或 .xls，最大 5
          MB）。上传后先核对字段与数据，确认后才会迁入。
        </p>
        <OperatingAction
          invalidate="apartment"
          id={id}
          title="上传并识别"
          submitDisabled={!fileName || !!issue}
          run={async (f, r) => {
            const file = f.get('file');
            if (!(file instanceof File) || !file.size)
              throw Error('请选择台账文件');
            const upload = f.has('smart')
              ? api.migrationImportsControllerCreateSmart
              : api.migrationImportsControllerCreateBatch;
            const result = await upload({ file }, r);
            open(result.data.id);
          }}
        >
          <TextInput
            type="checkbox"
            name="smart"
            label="智能识别并人工复核（按平台配置使用模型）"
          />
          <div className="tw:relative tw:flex tw:items-center tw:justify-center tw:min-h-hit tw:bg-selected tw:rounded-button tw:text-accent tw:font-semibold tw:focus-within:outline-2 tw:focus-within:outline-accent">
            {fileName ? '重新选择台账' : '选择台账文件'}
            <TextInput
              aria-label="Excel 台账"
              className="tw:absolute tw:inset-0 tw:w-full tw:h-full tw:opacity-0 tw:cursor-pointer"
              name="file"
              type="file"
              accept=".xls,.xlsx"
              required
              onChange={(e) => {
                const f = e.target.files?.[0];
                select(f?.name ?? '');
                warn(
                  !f
                    ? ''
                    : !/[.]xlsx?$/i.test(f.name)
                      ? '请选择 .xls 或 .xlsx 文件'
                      : !f.size
                        ? '文件为空，请重新选择'
                        : f.size > 5 * 1024 * 1024
                          ? '文件超过 5 MB，请拆分后上传'
                          : '',
                );
              }}
            />
          </div>
          {fileName && (
            <span className="tw:wrap-anywhere" aria-live="polite">
              {fileName}
            </span>
          )}
          {issue && <small role="alert">{issue}</small>}
        </OperatingAction>
        <Disclosure summary="模板与手动录入">
          <Grid
            columns={2}
            gap="sm"
            className="tw:items-start tw:max-narrow:grid-cols-1"
          >
            <MigrationDownload
              id={id}
              title="下载模板"
              url={api.getMigrationImportsControllerDownloadTemplateUrl()}
              name="存量台账.xlsx"
            />
            <OperatingAction
              invalidate="apartment"
              id={id}
              inline
              title="新建空白批次"
              run={async (_, r) =>
                open(
                  (await api.migrationImportsControllerCreateDraft(r)).data.id,
                )
              }
            />
          </Grid>
        </Disclosure>
      </Card>
      <h3>迁移记录</h3>
      {!q.data ? (
        q.error ? (
          <Notice
            error={q.error}
            busy={q.isFetching}
            retry={() => void q.refetch()}
          />
        ) : (
          <LoadingState>正在读取记录…</LoadingState>
        )
      ) : (
        <>
          {!q.data.total && <Empty>暂无批次</Empty>}
          {q.data.items.map((b) => (
            <ListRow
              key={b.id}
              title={b.fileName}
              description={
                status[b.status] +
                ' · ' +
                b.totalRows +
                ' 行 · ' +
                businessTime(b.createdAt)
              }
              onClick={() => open(b.id)}
            />
          ))}
          {page > 1 && <Button onClick={() => change(page - 1)}>上一页</Button>}
          {page * 20 < q.data.total && (
            <Button onClick={() => change(page + 1)}>下一页</Button>
          )}
        </>
      )}
    </FieldStack>
  );
}
