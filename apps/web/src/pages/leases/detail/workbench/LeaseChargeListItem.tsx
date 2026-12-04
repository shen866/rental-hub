import { ActionSheet } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import type { LeaseCharge } from '@rental-hub/api-client';
import { formatDate, formatMoney, today } from '../../../../lib/format';

/** 展示合约外月费，在操作面板中列出当前可执行的调价和停用操作。 */
export default function LeaseChargeListItem({
  charge,
  canManage,
  canAdjust,
  onEdit,
  onStop,
}: {
  charge: LeaseCharge;
  canManage: boolean;
  canAdjust: boolean;
  onEdit: () => void;
  onStop: () => void;
}) {
  const [actionsVisible, setActionsVisible] = useState(false);
  const planned = charge.startDate > today();
  const actions = [
    ...(canAdjust ? [{ key: 'edit', text: '调月费', onClick: onEdit }] : []),
    ...(canManage
      ? [
          {
            key: 'stop',
            text: planned ? '取消预约或停用' : '停用',
            danger: true,
            onClick: onStop,
          },
        ]
      : []),
  ];
  const canOpenActions = actions.length > 0;
  const details = (
    <>
      <span className="flex items-start justify-between gap-3 [&>:first-child]:min-w-0">
        <span className="text-ui-body leading-ui-body font-semibold">
          {charge.name}
        </span>
        <span className="inline-flex items-center gap-1">
          <strong className="shrink-0 font-semibold whitespace-nowrap">
            <span className="text-status-warning">
              {formatMoney(charge.monthlyAmount)}
            </span>{' '}
            / 月
          </strong>
          {canOpenActions && (
            <RightOutline
              aria-hidden="true"
              className="flex-none text-muted text-ui-secondary"
            />
          )}
        </span>
      </span>
      <span className="text-muted text-ui-meta leading-ui-body mt-1">
        {formatDate(charge.startDate)} {planned ? '计划开通' : '开通'}
        {charge.prepaidThrough &&
          ` · 原账单已覆盖至 ${formatDate(charge.prepaidThrough)}`}
        {charge.stopDate &&
          (charge.stopDate < charge.startDate
            ? ' · 已取消开通'
            : ` · ${formatDate(charge.stopDate)} ${charge.stopDate > today() ? '计划停用' : '停用'}`)}
      </span>
      {charge.note && (
        <span className="text-muted text-ui-meta leading-ui-body mt-1">
          {charge.note}
        </span>
      )}
    </>
  );
  if (!canOpenActions)
    return (
      <div
        className="flex flex-col inline-full py-2 px-3 border-0 [border-radius:var(--adm-radius-m)] bg-page text-inherit
        [font:inherit] text-start [overflow-wrap:anywhere] [&+&]:mbs-2 [button&]:cursor-pointer
        [button&:focus-visible]:[outline:2px_solid_var(--adm-color-primary)]
        [button&:focus-visible]:[outline-offset:-2px]"
      >
        {details}
      </div>
    );
  return (
    <>
      <button
        type="button"
        className="flex flex-col inline-full py-2 px-3 border-0 [border-radius:var(--adm-radius-m)] bg-page text-inherit
          [font:inherit] text-start [overflow-wrap:anywhere] [&+&]:mbs-2 [button&]:cursor-pointer
          [button&:focus-visible]:[outline:2px_solid_var(--adm-color-primary)]
          [button&:focus-visible]:[outline-offset:-2px]"
        aria-label={`${charge.name}，查看可用操作`}
        aria-haspopup="dialog"
        aria-expanded={actionsVisible}
        onClick={() => setActionsVisible(true)}
      >
        {details}
      </button>
      <ActionSheet
        visible={actionsVisible}
        extra={charge.name}
        actions={actions}
        cancelText="取消"
        closeOnAction
        onClose={() => setActionsVisible(false)}
      />
    </>
  );
}
