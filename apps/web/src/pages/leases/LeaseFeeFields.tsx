import { Button, Input } from 'antd-mobile';
import { AddOutline, DeleteOutline } from 'antd-mobile-icons';
import fieldStyles from '../../styles/fields.module.css';
import type { LeaseFeeFormValue } from './lease-fees';
import styles from './LeaseFeeFields.module.css';

const maxLeaseFees = 20;

/** 直接编辑表单内的每期附加费，空列表表示租约不收取附加费。 */
export default function LeaseFeeFields({
  value = [],
  onChange,
  onBlur,
}: {
  onBlur?: () => void;
  value?: LeaseFeeFormValue[];
  onChange?: (fees: LeaseFeeFormValue[]) => void;
}) {
  function updateFee(index: number, patch: Partial<LeaseFeeFormValue>) {
    onChange?.(
      value.map((fee, i) => (i === index ? { ...fee, ...patch } : fee)),
    );
  }

  return (
    <div
      className={styles.editor}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onBlur?.();
      }}
    >
      {value.map((fee, index) => (
        <div className={styles.row} key={index}>
          <label>
            费用名称
            <Input
              className={fieldStyles.fieldInput}
              value={fee.name}
              placeholder="输入名称"
              maxLength={50}
              onChange={(name) => updateFee(index, { name })}
            />
          </label>
          <label>
            每期金额
            <span className={styles.amountInput}>
              <Input
                className={fieldStyles.fieldInput}
                value={fee.amount}
                placeholder="0.00"
                inputMode="decimal"
                type="number"
                min={0.01}
                step={0.01}
                onChange={(amount) => updateFee(index, { amount })}
              />
              元
            </span>
          </label>
          <Button
            type="button"
            size="small"
            color="danger"
            fill="none"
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
          color="primary"
          fill="outline"
          disabled={value.length >= maxLeaseFees}
          onClick={() => onChange?.([...value, { name: '', amount: '' }])}
        >
          <AddOutline aria-hidden="true" /> 添加费用
        </Button>
      </div>
    </div>
  );
}
