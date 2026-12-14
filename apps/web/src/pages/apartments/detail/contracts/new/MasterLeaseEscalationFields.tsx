import Selector from '../../../../../components/Selector';
import { Button, Input } from 'antd-mobile';
import { AddOutline, DeleteOutline } from 'antd-mobile-icons';
import { useRef } from 'react';
import type { EscalationStepDto } from '@rental-hub/api-client';

export type EscalationRow = {
  key: number;
  cycle: string;
  type: EscalationStepDto['type'];
  amount: string;
};

const escalationTypes = [
  { label: '按比例', value: 'RATE' },
  { label: '按金额', value: 'AMOUNT' },
] satisfies { label: string; value: EscalationStepDto['type'] }[];

/** 直接编辑各档递增条款，保留未填完的数值供合同提交时校验。 */
export default function MasterLeaseEscalationFields({
  value = [],
  onChange,
}: {
  value?: EscalationRow[];
  onChange?: (rows: EscalationRow[]) => void;
}) {
  const nextKey = useRef(0);

  function updateRow(key: number, change: Partial<Omit<EscalationRow, 'key'>>) {
    onChange?.(
      value.map((row) => (row.key === key ? { ...row, ...change } : row)),
    );
  }

  function addRow() {
    const cycle = Math.max(
      2,
      ...value.map((row) =>
        Number.isSafeInteger(Number(row.cycle)) ? Number(row.cycle) + 1 : 2,
      ),
    );
    onChange?.([
      ...value,
      {
        key: nextKey.current++,
        cycle: String(cycle),
        type: 'RATE',
        amount: '',
      },
    ]);
  }

  return (
    <div className="grid gap-3">
      {value.map((row, index) => (
        <div
          className="grid gap-2 border-t border-line pt-2"
          key={row.key}
          role="group"
          aria-label={`递增档位 ${index + 1}`}
        >
          <div className="flex items-center justify-between">
            <span>档位 {index + 1}</span>
            <Button
              type="button"
              size="small"
              fill="solid"
              color="danger"
              aria-label={`移除档位 ${index + 1}`}
              onClick={() =>
                onChange?.(value.filter((item) => item.key !== row.key))
              }
            >
              <DeleteOutline aria-hidden="true" />
            </Button>
          </div>
          <Selector
            className="field-selector"
            columns={2}
            value={[row.type]}
            options={escalationTypes}
            onChange={([type]) => {
              if (type) updateRow(row.key, { type });
            }}
          />
          <div className="grid grid-cols-2 gap-3">
            <label className="field-stack">
              起始期数
              <Input
                className="field-input"
                type="number"
                min={1}
                inputMode="numeric"
                value={row.cycle}
                onChange={(cycle) => updateRow(row.key, { cycle })}
              />
            </label>
            <label className="field-stack">
              {row.type === 'RATE' ? '递增比例（%）' : '递增金额（元）'}
              <Input
                className="field-input"
                inputMode="decimal"
                value={row.amount}
                onChange={(amount) => updateRow(row.key, { amount })}
              />
            </label>
          </div>
        </div>
      ))}
      <Button type="button" fill="outline" size="small" onClick={addRow}>
        <AddOutline aria-hidden="true" /> 添加档位
      </Button>
    </div>
  );
}
