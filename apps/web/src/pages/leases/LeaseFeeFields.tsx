import { Button, Input } from 'antd-mobile';
import { AddOutline, DeleteOutline } from 'antd-mobile-icons';
import { useFeeTypesControllerList } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import PickerField from '../../components/PickerField';
import fieldStyles from '../../styles/fields.module.css';
import type { LeaseFeeFormValue } from './lease-fees';
import styles from './LeaseFeeFields.module.css';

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
  const query = useFeeTypesControllerList();
  const types = query.data?.data ?? [];
  const rows =
    showEmptyRow && value.length === 0 ? [{ name: '', amount: '' }] : value;
  const available = types.filter(
    (type) => !value.some((fee) => fee.name === type.name),
  );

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

  return (
    <AsyncContent
      loading={query.isLoading}
      error={query.error}
      onRetry={() => void query.refetch()}
    >
      <div
        className={styles.editor}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) onBlur?.();
        }}
      >
        {rows.map((fee, index) => (
          <div className={styles.row} key={index}>
            <label>
              费用类型
              <PickerField
                title="请选择费用类型"
                value={fee.name ? [fee.name] : []}
                options={[
                  ...(fee.name && !types.some((type) => type.name === fee.name)
                    ? [{ value: fee.name, label: `${fee.name}（原合同）` }]
                    : []),
                  ...types
                    .filter(
                      (type) =>
                        type.name === fee.name || available.includes(type),
                    )
                    .map(({ name }) => ({ value: name, label: name })),
                ]}
                onChange={([name]) => updateFee(index, { name })}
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
    </AsyncContent>
  );
}
