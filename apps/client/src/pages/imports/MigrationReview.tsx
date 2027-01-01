import * as api from '@rental-hub/api-client';
import { Notice, OperatingAction } from '../../components/business';
import {
  Button,
  Card,
  FieldStack,
  TextInput,
  LoadingState,
  Note,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import { Mapping } from './Mapping';
import { MigrationDownload } from './MigrationDownload';
import { MigrationResult } from './MigrationResult';
import { status } from './migrationUtils';
import { Records } from './Records';
import SmartReview from './SmartReview';

/** 确认绑定当前版本。超时后先回读原批次，已完成批次不再提供写入口。 */
export function MigrationReview({
  id,
  batch,
  mapping,
  show,
  back,
}: {
  id: string;
  batch: string;
  mapping: boolean;
  show: (value: boolean) => void;
  back: () => void;
}) {
  const q = useRead(id, ['migration', batch], (r) =>
    api.migrationImportsControllerGetBatch(batch, r),
  );
  const b = q.data;
  if (!b)
    return q.error ? (
      <Notice
        error={q.error}
        busy={q.isFetching}
        retry={() => void q.refetch()}
      />
    ) : (
      <LoadingState>正在核对台账…</LoadingState>
    );
  const d = b.review,
    w = b.workbookReview,
    editable = b.status === 'PENDING';
  const over =
    d?.roomLimit != null &&
    d.roomLimit >= 0 &&
    (d.currentRooms ?? 0) + (d.newRooms ?? 0) > d.roomLimit;
  if (mapping && w && !w.smart && editable)
    return (
      <Mapping
        key={b.updatedAt}
        id={id}
        batch={b}
        workbook={w}
        done={() => show(false)}
      />
    );
  return (
    <FieldStack>
      <Card>
        <h3>
          {status[b.status]} · {b.fileName}
        </h3>
        <small>
          {b.totalRows} 行 · {b.failedRows} 行校验异常
          {w?.issues.length ? ` · 源表异常 ${w.issues.length} 项` : null}
        </small>
        {w?.issues.map((m, i) => (
          <p key={i} className="tw:text-error-fg tw:wrap-anywhere">
            {m}
          </p>
        ))}
        {w && !w.smart && editable && (
          <Button appearance="soft" onClick={() => show(true)}>
            匹配字段
          </Button>
        )}
        {d && (
          <>
            <p>
              {d.matchedApartmentName} · 房间 {d.roomCount} 间 · 租约{' '}
              {d.leaseCount} 份
            </p>
            <p>
              历史实收 {money(d.received)} · 实付 {money(d.paid)}
            </p>
            <p>
              租客押金 {money(d.tenantDeposits)} · 房东押金{' '}
              {money(d.landlordDeposit)}
            </p>
            {editable && d.roomLimit != null && (
              <p>
                预计新增 {d.newRooms ?? 0} 间 · 所有者共享额度
                {d.roomLimit < 0
                  ? '不限'
                  : '剩余 ' +
                    Math.max(0, d.roomLimit - (d.currentRooms ?? 0)) +
                    ' 间'}
              </p>
            )}
            {over && (
              <Note>
                房间额度还差{' '}
                {(d.currentRooms ?? 0) + (d.newRooms ?? 0) - (d.roomLimit ?? 0)}{' '}
                间，请先调整额度
              </Note>
            )}
          </>
        )}
      </Card>
      {b.status === 'COMPLETED' && <MigrationResult batch={b} id={id} />}
      {w?.smart && editable ? (
        <SmartReview key={b.updatedAt} id={id} batch={b} smart={w.smart} />
      ) : (
        <Records key={b.updatedAt} id={id} b={b} />
      )}
      {editable && (
        <OperatingAction
          key={batch + b.updatedAt}
          id={id}
          title="确认迁入"
          disabled={
            q.isFetching ||
            q.isError ||
            over ||
            !b.totalRows ||
            !!b.failedRows ||
            (!!w?.smart && !w.smart.confirmedLinks) ||
            !!w?.issues.length
          }
          confirm={
            '确认将「' +
            b.fileName +
            '」的 ' +
            b.totalRows +
            ' 行迁入当前公寓？历史收付将写入经营记录。'
          }
          run={async (_, r) => {
            try {
              await api.migrationImportsControllerConfirmBatch(
                batch,
                { revision: b.updatedAt },
                r,
              );
            } catch (error) {
              const result = await q.refetch();
              if (result.data?.status !== 'COMPLETED') throw error;
            }
          }}
        />
      )}
      <Button appearance="soft" onClick={() => void q.refetch()}>
        刷新批次结果
      </Button>
      <MigrationDownload
        id={id}
        title={
          b.failedRows || w?.issues.length ? '下载批次及校验问题' : '下载批次'
        }
        url={api.getMigrationImportsControllerDownloadBatchUrl(batch)}
        name={b.fileName.replace(/\.xls[x]?$/i, '') + '.xlsx'}
      />
      {b.status === 'FAILED' && <Note>历史失败批次请下载修正后重新上传。</Note>}
      {editable && !w?.smart && (
        <OperatingAction
          id={id}
          key={'replace-' + b.updatedAt}
          inline
          invalidate="apartment"
          title="替换原文件"
          confirm="替换后将按新文件重新识别，当前批次的手工修改和字段匹配将被覆盖。"
          run={async (form, request) => {
            const file = form.get('file');
            if (!(file instanceof File) || !file.size)
              throw Error('请选择台账文件');
            await api.migrationImportsControllerUploadBatchFile(
              batch,
              { file },
              request,
            );
          }}
        >
          <TextInput
            type="file"
            required
            name="file"
            accept=".xls,.xlsx"
            label="选择替换文件"
          />
        </OperatingAction>
      )}
      {editable && (
        <OperatingAction
          id={id}
          inline
          title="清除草稿"
          confirm="确定清除本批次及修改？"
          run={(_, r) => api.migrationImportsControllerRemoveBatch(batch, r)}
          done={back}
        />
      )}
    </FieldStack>
  );
}
