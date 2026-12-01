import SheetFormLayout from './SheetFormLayout';
import {
  AddOutline,
  CheckOutline,
  CloseOutline,
  DeleteOutline,
} from 'antd-mobile-icons';
import ActionButton from './ActionButton';
import FieldTrigger from './FieldTrigger';
import { Button, Popup } from 'antd-mobile';
import { useState } from 'react';
import { formatMoney } from '../lib/format';
import layoutStyles from '../styles/layout.module.css';
import popupStyles from '../styles/popup.module.css';
import { Input } from './FieldControls';
import IconActionButton from './IconActionButton';
import styles from './FeeEditor.module.css';

type Fee = { name: string; amount: string; note?: string };
const emptyFee: Fee = { name: '', amount: '' };

/** 以汇总入口编辑任意数量的费用，单项通过校验后才回填外层表单。 */
export default function FeeEditor({
  title,
  amountLabel,
  withNote = false,
  value = [],
  onChange,
}: {
  title: string;
  amountLabel: string;
  withNote?: boolean;
  value?: Fee[];
  onChange?: (value: Fee[]) => void;
}) {
  const [fees, setFees] = useState<Fee[]>();
  const [editing, setEditing] = useState<{ index: number; fee: Fee }>();
  const fee = editing?.fee;
  const amount = Number(fee?.amount);
  const close = () => {
    setFees(undefined);
    setEditing(undefined);
  };
  const updateFee = (patch: Partial<Fee>) => {
    setEditing(
      (current) => current && { ...current, fee: { ...current.fee, ...patch } },
    );
  };
  const saveFee = () => {
    if (!fees || !editing) return;
    const next = fees.slice();
    next[editing.index] = { ...editing.fee, name: editing.fee.name.trim() };
    setFees(next);
    setEditing(undefined);
  };

  return (
    <>
      <FieldTrigger
        onClick={() => setFees(value)}
        aria-expanded={Boolean(fees)}
      >
        {title} · {value.length ? `已添加 ${value.length} 项` : '选填'}
      </FieldTrigger>
      {fees && (
        <Popup
          visible
          onMaskClick={close}
          onClose={close}
          bodyClassName={popupStyles.bottomSheetBody}
        >
          <SheetFormLayout
            title={title}
            onClose={close}
            action={
              fee ? (
                <ActionButton
                  size="small"
                  icon={<CheckOutline />}
                  color="primary"
                  disabled={
                    !fee.name.trim() || !Number.isFinite(amount) || amount <= 0
                  }
                  onClick={saveFee}
                >
                  确认费用
                </ActionButton>
              ) : (
                <ActionButton
                  size="small"
                  icon={<CheckOutline />}
                  color="primary"
                  onClick={() => {
                    onChange?.(fees);
                    close();
                  }}
                >
                  完成配置
                </ActionButton>
              )
            }
          >
            {fee ? (
              <div className={layoutStyles.filterPanel}>
                <label className={layoutStyles.dateFilterField}>
                  <span className={layoutStyles.formFieldLabel}>费用名称</span>
                  <Input
                    value={fee.name}
                    maxLength={50}
                    onChange={(name) => updateFee({ name })}
                  />
                </label>
                <label className={layoutStyles.dateFilterField}>
                  <span className={layoutStyles.formFieldLabel}>
                    {amountLabel}
                  </span>
                  <Input
                    value={fee.amount}
                    type="number"
                    inputMode="decimal"
                    min={0.01}
                    onChange={(amount) => updateFee({ amount })}
                  />
                </label>
                {withNote && (
                  <label className={layoutStyles.dateFilterField}>
                    <span className={layoutStyles.formFieldLabel}>说明</span>
                    <Input
                      value={fee.note ?? ''}
                      maxLength={500}
                      onChange={(note) => updateFee({ note })}
                    />
                  </label>
                )}
                <div className={layoutStyles.inlineActions}>
                  <ActionButton
                    icon={<CloseOutline />}
                    size="small"
                    fill="none"
                    onClick={() => setEditing(undefined)}
                  >
                    取消
                  </ActionButton>
                </div>
              </div>
            ) : (
              <div className={layoutStyles.listContent}>
                {fees.length > 0 && (
                  <div className={layoutStyles.listContent}>
                    {fees.map((item, index) => (
                      <div className={styles.feeRow} key={index}>
                        <Button
                          className={styles.feeName}
                          size="small"
                          fill="none"
                          onClick={() => setEditing({ index, fee: item })}
                        >
                          {item.name} · {formatMoney(Number(item.amount))}
                        </Button>
                        <IconActionButton
                          label={`删除${item.name}`}
                          color="danger"
                          icon={<DeleteOutline />}
                          onClick={() =>
                            setFees(
                              fees.filter((_, feeIndex) => index !== feeIndex),
                            )
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
                <div className={layoutStyles.inlineActions}>
                  <ActionButton
                    icon={<AddOutline />}
                    size="small"
                    fill="outline"
                    onClick={() =>
                      setEditing({ index: fees.length, fee: emptyFee })
                    }
                  >
                    添加费用
                  </ActionButton>
                </div>
              </div>
            )}
          </SheetFormLayout>
        </Popup>
      )}
    </>
  );
}
