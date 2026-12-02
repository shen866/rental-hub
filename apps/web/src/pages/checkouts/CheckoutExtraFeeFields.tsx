import {
  DownOutline,
  AddOutline,
  CheckOutline,
  CloseOutline,
  DeleteOutline,
} from 'antd-mobile-icons';
import { Input, Button, Popup } from 'antd-mobile';
import { useState } from 'react';
import SheetFormLayout from '../../components/SheetFormLayout';
import { formatMoney } from '../../lib/format';
import listStyles from '../../styles/editable-list.module.css';
import fieldStyles from '../../styles/fields.module.css';
import iconStyles from '../../styles/icon-button.module.css';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

type Fee = { name: string; amount: string; note?: string };
const emptyFee: Fee = { name: '', amount: '' };

/** 以汇总入口编辑任意数量的费用，单项通过校验后才回填外层表单。 */
export default function CheckoutExtraFeeFields({
  value = [],
  onChange,
}: {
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
      <Button
        onClick={() => setFees(value)}
        aria-expanded={Boolean(fees)}
        className={fieldStyles.fieldTrigger}
        aria-haspopup="dialog"
      >
        <span className={fieldStyles.fieldTriggerContent}>
          <span className={fieldStyles.fieldTriggerValue}>
            卫生费等费用 · {value.length ? `已添加 ${value.length} 项` : '选填'}
          </span>
          <DownOutline aria-hidden="true" />
        </span>
      </Button>
      {fees && (
        <Popup
          visible
          onMaskClick={close}
          onClose={close}
          bodyClassName={popupStyles.bottomSheetBody}
        >
          <SheetFormLayout
            title="卫生费等费用"
            onClose={close}
            action={
              fee ? (
                <Button
                  size="small"
                  color="primary"
                  disabled={
                    !fee.name.trim() || !Number.isFinite(amount) || amount <= 0
                  }
                  onClick={saveFee}
                >
                  <CheckOutline aria-hidden="true" />
                  确认费用
                </Button>
              ) : (
                <Button
                  size="small"
                  color="primary"
                  onClick={() => {
                    onChange?.(fees);
                    close();
                  }}
                >
                  <CheckOutline aria-hidden="true" />
                  完成配置
                </Button>
              )
            }
          >
            {fee ? (
              <div className={layoutStyles.listContent}>
                <label className={layoutStyles.dateFilterField}>
                  <span className={layoutStyles.formFieldLabel}>费用名称</span>
                  <Input
                    className={fieldStyles.fieldInput}
                    value={fee.name}
                    maxLength={50}
                    onChange={(name) => updateFee({ name })}
                  />
                </label>
                <label className={layoutStyles.dateFilterField}>
                  <span className={layoutStyles.formFieldLabel}>
                    金额（元）
                  </span>
                  <Input
                    className={fieldStyles.fieldInput}
                    value={fee.amount}
                    type="number"
                    inputMode="decimal"
                    min={0.01}
                    onChange={(amount) => updateFee({ amount })}
                  />
                </label>

                <label className={layoutStyles.dateFilterField}>
                  <span className={layoutStyles.formFieldLabel}>说明</span>
                  <Input
                    className={fieldStyles.fieldInput}
                    value={fee.note ?? ''}
                    maxLength={500}
                    onChange={(note) => updateFee({ note })}
                  />
                </label>
                <div className={layoutStyles.inlineActions}>
                  <Button
                    size="small"
                    fill="none"
                    onClick={() => setEditing(undefined)}
                  >
                    <CloseOutline aria-hidden="true" />
                    取消
                  </Button>
                </div>
              </div>
            ) : (
              <div className={layoutStyles.listContent}>
                {fees.length > 0 && (
                  <div className={layoutStyles.listContent}>
                    {fees.map((item, index) => (
                      <div className={listStyles.row} key={index}>
                        <Button
                          className={listStyles.editButton}
                          size="small"
                          fill="none"
                          onClick={() => setEditing({ index, fee: item })}
                        >
                          {item.name} · {formatMoney(Number(item.amount))}
                        </Button>
                        <Button
                          color="danger"
                          onClick={() =>
                            setFees(
                              fees.filter((_, feeIndex) => index !== feeIndex),
                            )
                          }
                          aria-label={`删除${item.name}`}
                          className={iconStyles.iconActionButton}
                          size="small"
                          fill="none"
                        >
                          <DeleteOutline />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
                <div className={layoutStyles.inlineActions}>
                  <Button
                    size="small"
                    fill="outline"
                    onClick={() =>
                      setEditing({ index: fees.length, fee: emptyFee })
                    }
                  >
                    <AddOutline aria-hidden="true" />
                    添加费用
                  </Button>
                </div>
              </div>
            )}
          </SheetFormLayout>
        </Popup>
      )}
    </>
  );
}
