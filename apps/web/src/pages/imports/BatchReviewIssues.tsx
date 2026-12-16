import { Dialog, Toast, type SwipeActionProps, SwipeAction } from 'antd-mobile';
import {
  migrationSheets,
  useMigrationImportsControllerResolveMissingRoom,
  type BatchReviewDto,
  type MigrationSheetKey,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';
import { getSheetRows, type BatchRow } from './batch-review-rows';
import styles from './MigrationBatchPage.module.css';

/** 将映射、校验错误和业务提示定位到工作表与草稿行，已完成批次只读。 */
export default function BatchReviewIssues({
  batch,
  onEdit,
  onMapping,
  onRefresh,
}: {
  batch: BatchReviewDto;
  onEdit: (sheet: MigrationSheetKey, row?: BatchRow) => void;
  onMapping: () => void;
  onRefresh: () => Promise<void>;
}) {
  const resolve = useMigrationImportsControllerResolveMissingRoom({
    mutation: {
      onSuccess: onRefresh,
      onError: async (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
        await onRefresh();
      },
    },
  });
  const editable = batch.status === 'PENDING';
  const mappings = batch.workbookReview?.issues ?? [];
  const issues = [
    ...(batch.errors ?? []).map((item) => ({ item, kind: '错误' })),
    ...(batch.warnings ?? []).map((item) => ({ item, kind: '提示' })),
  ];
  const count = mappings.length + issues.length;
  const bySheet = new Map(
    migrationSheets.map((def) => [
      def.key,
      new Map(
        getSheetRows(batch.rows, def.key).map((row) => [row.rowNumber, row]),
      ),
    ]),
  );
  /** 从草稿中补齐房间或经确认后删除租约，携带页面读取的版本。 */
  async function repair(
    rowNumber: number,
    roomNo: string,
    action: 'addRoom' | 'removeLease',
  ) {
    if (resolve.isPending) return;
    if (
      action === 'removeLease' &&
      !(await Dialog.confirm({
        title: `删除房间 ${roomNo} 的草稿租约？`,
        content: `将删除租约台账第 ${rowNumber} 行，关联账单会重新校验。`,
        confirmText: '删除租约',
        cancelText: '取消',
      }))
    )
      return;
    resolve.mutate({
      batchId: batch.id,
      rowNumber,
      data: { action, updatedAt: batch.updatedAt },
    });
  }
  return (
    <section className={styles.issuePanel}>
      <h2>
        校验问题 <small>{count || (batch.failedRows ? '明细待核对' : 0)}</small>
      </h2>
      {!count && (
        <p>
          {batch.failedRows
            ? '存在未通过校验的记录，请检查台账记录或重新上传。'
            : '未发现校验问题。'}
        </p>
      )}
      {mappings.map((message, i) => (
        <article key={i}>
          <SwipeAction
            className="select-none"
            aria-label={`字段映射 · ${message}`}
            rightActions={
              editable
                ? [{ key: 'mapping', text: '调整映射', onClick: onMapping }]
                : []
            }
          >
            <div className="py-3">
              <small>字段映射</small>
              <p>{message}</p>
            </div>
          </SwipeAction>
        </article>
      ))}
      {issues.map(({ item, kind }, i) => {
        const def = migrationSheets.find((s) => s.key === item.sheet);
        const n =
          typeof item.rowNumber === 'number' ? item.rowNumber : undefined;
        const row =
          def && n !== undefined ? bySheet.get(def.key)?.get(n) : undefined;
        const label = def?.fields.find((f) => f.field === item.field)?.label;
        const roomNo = typeof row?.roomNo === 'string' ? row.roomNo : '';
        const missing =
          kind === '提示' &&
          def?.key === 'leases' &&
          item.field === 'roomNo' &&
          roomNo;
        const title = [kind, def?.title, n && `第 ${n} 行`, label]
          .filter(Boolean)
          .join(' · ');
        const actions: SwipeActionProps['rightActions'] = [];
        if (editable) {
          if (missing && row) {
            if (!resolve.isPending)
              actions.push(
                {
                  key: 'add',
                  color: 'primary',
                  text: '补齐房间',
                  onClick: () => void repair(row.rowNumber, roomNo, 'addRoom'),
                },
                {
                  key: 'delete',
                  text: '删除租约',
                  color: 'danger',
                  onClick: () =>
                    void repair(row.rowNumber, roomNo, 'removeLease'),
                },
              );
          } else if (def && row && (label || !item.field)) {
            actions.push({
              key: 'edit',
              text: '编辑' + def.rowLabel,
              onClick: () => onEdit(def.key, row),
            });
          } else if (
            def?.key === 'apartments' &&
            !bySheet.get('apartments')?.size
          ) {
            actions.push({
              key: 'add',
              color: 'primary',
              text: '补录公寓',
              onClick: () => onEdit('apartments'),
            });
          } else if (batch.workbookReview) {
            actions.push({
              key: 'mapping',
              text: '调整字段映射',
              onClick: onMapping,
            });
          }
        }
        return (
          <article key={i + '-row' + String(resolve.isPending)}>
            <SwipeAction
              className="select-none"
              aria-label={title}
              rightActions={actions}
            >
              <div className="py-3">
                <small>{title}</small>
                <p>{typeof item.message === 'string' && item.message}</p>
              </div>
            </SwipeAction>
          </article>
        );
      })}
    </section>
  );
}
