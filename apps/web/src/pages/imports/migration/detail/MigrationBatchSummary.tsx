import type { ReactNode } from 'react';
import type { ImportBatch } from '@rental-hub/api-client';
import {
  CheckCircleOutline,
  ClockCircleOutline,
  CloseCircleOutline,
} from 'antd-mobile-icons';
import { formatDateTime } from '../../../../lib/format';
import { mobileStatusColor } from '../../../../lib/status-color';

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
    <section
      className="bg-surface rounded-ui-card border border-solid border-line p-5 [&[data-final=true]]:text-center
        [&[data-final=true]]:py-6 [&_h2]:[margin:8px_0_4px] [&_h2]:text-[22px] [&_h2]:leading-[1.4]
        [&_h2]:[overflow-wrap:anywhere]"
      data-final={batch.status !== 'PENDING'}
    >
      <span
        className="inline-flex items-center gap-1.25 text-[13px] font-semibold [[data-final=true]>&]:flex-col
          [[data-final=true]>&]:text-ui-title [[data-final=true]>&]:gap-2"
        style={{ color: mobileStatusColor(batch.status) }}
      >
        <span
          className="grid place-items-center w-8 h-8 [background:color-mix(in_srgb,currentColor_10%,transparent)]
          rounded-[50%] text-[20px] [[data-final=true]_&]:w-15 [[data-final=true]_&]:h-15
          [[data-final=true]_&]:text-[32px]"
        >
          <Icon aria-hidden="true" />
        </span>
        {label}
      </span>
      <h2>{batch.fileName}</h2>
      <p className="[margin:4px_0_0] text-[13px] text-muted">
        更新于 {formatDateTime(batch.updatedAt)}
      </p>
      {batch.status !== 'COMPLETED' && (
        <p className="[margin:4px_0_0] text-[13px] text-muted">
          共 {batch.totalRows} 行
        </p>
      )}
      {(batch.failedRows > 0 || (batch.errors?.length ?? 0) > 0) && (
        <p className="[color:var(--adm-color-danger)] [margin:4px_0_0] text-[13px]">
          {batch.failedRows > 0
            ? `${batch.failedRows} 行校验失败`
            : '批次校验失败'}
          {batch.status === 'PENDING' && '，请核对后提交。'}
        </p>
      )}
      <div className="[[data-final=true]>&]:justify-center flex flex-wrap gap-2 mt-4">
        {children}
      </div>
    </section>
  );
}
