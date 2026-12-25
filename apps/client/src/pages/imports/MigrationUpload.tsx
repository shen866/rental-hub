import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { Notice, OperatingAction } from '../../components/business';
import {
  Button,
  Card,
  Disclosure,
  FieldStack,
  ListRow,
  TextInput,
} from '../../components/ui';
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
  const [page, change] = useState(1);
  const q = useRead(id, ['batches', page], (r) =>
    api.migrationImportsControllerListBatches({ page, pageSize: 20 }, r),
  );
  return (
    <FieldStack>
      <Card>
        <h3>导入台账</h3>
        <OperatingAction
          invalidate="apartment"
          id={id}
          title="上传并识别"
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
          <TextInput
            label="Excel 台账"
            name="file"
            type="file"
            accept=".xls,.xlsx"
            required
          />
        </OperatingAction>
        <Disclosure summary="模板与手动录入">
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
              open((await api.migrationImportsControllerCreateDraft(r)).data.id)
            }
          />
        </Disclosure>
      </Card>
      <h3>迁移记录</h3>
      {!q.data ? (
        <Notice
          error={q.error}
          message={q.error ? undefined : '正在读取记录…'}
          busy={q.isFetching}
          retry={() => void q.refetch()}
        />
      ) : (
        <>
          {!q.data.total && <small>暂无批次</small>}
          {q.data.items.map((b) => (
            <ListRow
              key={b.id}
              title={b.fileName}
              description={
                status[b.status] +
                ' · ' +
                b.totalRows +
                ' 行 · ' +
                new Date(b.createdAt).toLocaleString()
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
