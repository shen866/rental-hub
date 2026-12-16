import { useState } from 'react';
import { Button, Input } from 'antd-mobile';
import { AddOutline, DeleteOutline, DownOutline } from 'antd-mobile-icons';
import { useFeeTypesControllerList } from '@rental-hub/api-client';
import Selector from '../../components/Selector';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import CompactTaskOverlay from '../../components/CompactTaskOverlay';

import type { LeaseFeeFormValue } from './lease-fees';

const maxLeaseFees = 20;

/** 直接编辑表单内的每期附加费，空列表表示租约不收取附加费。 */
export default function LeaseFeeFields({
  value = [],
  showEmptyRow = false,
  onChange,
  onBlur,
}: {
  onBlur?: () => void;
  value?: LeaseFeeFormValue[];
  showEmptyRow?: boolean;
  onChange?: (fees: LeaseFeeFormValue[]) => void;
}) {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const query = useFeeTypesControllerList();
  const types = query.data?.data ?? [];
  const rows =
    showEmptyRow && value.length === 0 ? [{ name: '', amount: '' }] : value;
  const available = types.filter(
    (type) => !value.some((fee) => fee.name === type.name),
  );

  const currentName = editingIndex === null ? '' : rows[editingIndex]?.name;
  const options = types
    .filter((type) => type.name === currentName || available.includes(type))
    .map(({ name }) => ({ value: name, label: name }));
  if (currentName && !options.some(({ value }) => value === currentName)) {
    options.unshift({ value: currentName, label: currentName + '（原合同）' });
  }

  /** 首行常显时，清空唯一一行等同于不收附加费。 */
  function updateFee(index: number, patch: Partial<LeaseFeeFormValue>) {
    const updated = rows.map((fee, i) =>
      i === index ? { ...fee, ...patch } : fee,
    );
    const [first] = updated;
    onChange?.(
      showEmptyRow && updated.length === 1 && !first.name && !first.amount
        ? []
        : updated,
    );
  }

  function selectFeeType([name]: string[]) {
    if (editingIndex !== null && name) updateFee(editingIndex, { name });
    setEditingIndex(null);
  }

  return (
    <AsyncContent
      loading={query.isLoading}
      error={query.error}
      onRetry={() => void query.refetch()}
    >
      <div
        className="grid gap-2 @container"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) onBlur?.();
        }}
      >
        {rows.map((fee, index) => (
          <div
            className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] [align-items:end] gap-2 pb-2
              [border-bottom:1px_solid_var(--line)] [&_label]:grid [&_label]:gap-1 [&_label]:text-muted
              [&_label]:text-ui-meta [@container(max-width:260px)]:grid-cols-[minmax(0,1fr)_auto]
              [@container(max-width:260px)]:[&_label:first-child]:col-span-full"
            key={index}
          >
            <label>
              费用类型
              <button
                type="button"
                className="field-trigger"
                aria-label={
                  fee.name ? '费用类型：' + fee.name : '请选择费用类型'
                }
                aria-haspopup="dialog"
                disabled={!fee.name && available.length === 0}
                onClick={() => setEditingIndex(index)}
              >
                <span className="overflow-hidden whitespace-nowrap text-ellipsis">
                  {fee.name || '请选择费用类型'}
                </span>
                <DownOutline aria-hidden="true" />
              </button>
            </label>
            <label>
              每期金额
              <span className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1">
                <Input
                  className="field-input"
                  value={fee.amount}
                  placeholder="0.00"
                  inputMode="decimal"
                  onChange={(amount) => updateFee(index, { amount })}
                />
                元
              </span>
            </label>
            <Button
              type="button"
              size="small"
              color="danger"
              fill="solid"
              disabled={value.length === 0}
              aria-label={`移除第 ${index + 1} 项附加费`}
              onClick={() => onChange?.(value.filter((_, i) => i !== index))}
            >
              <DeleteOutline aria-hidden="true" />
            </Button>
          </div>
        ))}
        <div>
          <Button
            type="button"
            size="small"
            className="brand-foreground"
            color="primary"
            fill="outline"
            disabled={
              value.length >= maxLeaseFees ||
              available.length === 0 ||
              rows.some((fee) => !fee.name)
            }
            onClick={() => onChange?.([...value, { name: '', amount: '' }])}
          >
            <AddOutline aria-hidden="true" /> 添加费用
          </Button>
          {types.length === 0 && (
            <p>暂无可选类型，可由管理员在「我的 → 合同内附加费类型」中添加。</p>
          )}
        </div>
      </div>
      <CompactTaskOverlay
        visible={editingIndex !== null}
        label="请选择费用类型"
        onClose={() => setEditingIndex(null)}
      >
        <Selector
          className="field-selector"
          aria-label="费用类型"
          options={options}
          value={currentName ? [currentName] : []}
          onChange={selectFeeType}
        />
      </CompactTaskOverlay>
    </AsyncContent>
  );
}
