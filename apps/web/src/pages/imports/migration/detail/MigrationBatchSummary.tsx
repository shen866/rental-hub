import type { ReactNode } from 'react';
import type { ImportBatch } from '@rental-hub/api-client';
import {
  CheckCircleOutline,
  ClockCircleOutline,
  CloseCircleOutline,
} from 'antd-mobile-icons';
import { formatDateTime } from '../../../../lib/format';
import { mobileStatusColor } from '../../../../lib/status-color';
import localStyles from './MigrationBatchSummary.module.css';
import styles from './MigrationBatchDetail.module.css';

const states = {
  COMPLETED: { label: '已完成', Icon: CheckCircleOutline },
  PENDING: { label: '待确认', Icon: ClockCircleOutline },
  FAILED: { label: '迁入失败', Icon: CloseCircleOutline },
};

/** 展示当前批次的文件、处理状态及可用操作。 */
export default function MigrationBatchSummary({
  batch,
  children,
}: {
  batch: ImportBatch;
  children: ReactNode;
}) {
  const { label, Icon } = states[batch.status];
  return (
    <section className={styles.summary} data-final={batch.status !== 'PENDING'}>
      <span
        className={localStyles.state}
        style={{ color: mobileStatusColor(batch.status) }}
      >
        <span className={localStyles.symbol}>
          <Icon aria-hidden="true" />
        </span>
        {label}
      </span>
      <h2>{batch.fileName}</h2>
      <p className={localStyles.time}>
        更新于 {formatDateTime(batch.updatedAt)}
      </p>
      {batch.status !== 'COMPLETED' && (
        <p className={localStyles.count}>共 {batch.totalRows} 行</p>
      )}
      {(batch.failedRows > 0 || (batch.errors?.length ?? 0) > 0) && (
        <p className={localStyles.issue}>
          {batch.failedRows > 0
            ? `${batch.failedRows} 行校验失败`
            : '批次校验失败'}
          {batch.status === 'PENDING' && '，请核对后提交。'}
        </p>
      )}
      <div className={localStyles.actions}>{children}</div>
    </section>
  );
}
