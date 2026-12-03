import { Button, Form, Input, Popup } from 'antd-mobile';
import { AddOutline, DeleteOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import SheetForm from '../../components/SheetForm';
import SheetFormLayout from '../../components/SheetFormLayout';
import { formatMoney } from '../../lib/format';
import type { CheckoutSettlementFormValues } from './checkout-settlement';
import listStyles from '../../styles/editable-list.module.css';
import fieldStyles from '../../styles/fields.module.css';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

type Fee = NonNullable<CheckoutSettlementFormValues['extraFees']>[number];

/** 每笔费用在独立小表单中编辑，保存后立即回填金额与说明。 */
export default function CheckoutExtraFeeFields({
  id,
  value = [],
  onChange,
}: {
  id?: string;
  value?: Fee[];
  onChange?: (value: Fee[]) => void;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const close = () => setIndex(null);
  function saveFee(fee: Fee) {
    if (index === null) return;
    const next = value.slice();
    next[index] = { ...fee, name: fee.name.trim(), note: fee.note?.trim() };
    onChange?.(next);
    close();
  }

  return (
    <>
      <div className={layoutStyles.listContent}>
        {value.map((fee, i) => (
          <div className={listStyles.row} key={i}>
            <Button
              type="button"
              size="small"
              fill="none"
              onClick={() => setIndex(i)}
            >
              {fee.name} · {formatMoney(Number(fee.amount))}
            </Button>
            <Button
              type="button"
              size="small"
              color="danger"
              fill="none"
              aria-label={`删除${fee.name}`}
              onClick={() => onChange?.(value.filter((_, j) => j !== i))}
            >
              <DeleteOutline />
            </Button>
          </div>
        ))}
        <div>
          <Button
            id={id}
            size="small"
            type="button"
            fill="outline"
            onClick={() => setIndex(value.length)}
          >
            <AddOutline aria-hidden /> 添加费用
          </Button>
        </div>
      </div>
      {index !== null && (
        <Popup
          visible
          onMaskClick={close}
          onClose={close}
          bodyClassName={popupStyles.bottomSheetBody}
        >
          <SheetFormLayout
            title={value[index] ? '编辑费用' : '添加费用'}
            onClose={close}
          >
            <SheetForm
              initialValues={value[index]}
              onFinish={saveFee}
              submitAction={
                <Button type="submit" size="small" color="primary">
                  保存费用
                </Button>
              }
            >
              <Form.Item
                name="name"
                label="费用名称"
                rules={[
                  {
                    required: true,
                    whitespace: true,
                    message: '请填写费用名称',
                  },
                ]}
              >
                <Input
                  className={fieldStyles.fieldInput}
                  maxLength={50}
                  placeholder="如卫生费"
                />
              </Form.Item>
              <Form.Item
                name="amount"
                label="金额（元）"
                rules={[
                  { required: true, message: '请填写金额' },
                  {
                    pattern: /^(?!0+(?:\.0+)?$)\d+(?:\.\d{1,2})?$/,
                    message: '请输入大于零的金额，最多两位小数',
                  },
                ]}
              >
                <Input
                  className={fieldStyles.fieldInput}

                  inputMode="decimal"
                />
              </Form.Item>
              <Form.Item name="note" label="说明">
                <Input className={fieldStyles.fieldInput} maxLength={500} />
              </Form.Item>
            </SheetForm>
          </SheetFormLayout>
        </Popup>
      )}
    </>
  );
}
