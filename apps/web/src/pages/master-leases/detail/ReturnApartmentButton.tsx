import ResponsivePopup from '../../../components/ResponsivePopup/ResponsivePopup';
import SheetForm from '../../../components/SheetForm';
import { TextArea, Button, Form, Input, Selector, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useMasterLeasesControllerTerminate,
  type TerminateMasterLeaseDto,
} from '@rental-hub/api-client';
import { amountRule } from '../../../lib/amount-rule';
import { getErrorMessage } from '../../../lib/format';
import { paymentMethodLabels } from '../../../lib/labels';
import fieldStyles from '../../../styles/fields.module.css';

const methods = Object.entries(paymentMethodLabels).map(([value, label]) => ({
  value,
  label,
}));
type Method = NonNullable<TerminateMasterLeaseDto['paymentMethod']>;
interface ReturnForm {
  inspectionNote?: string;
  damageDeduction?: string;
  paymentAmount?: string;
  paymentMethod: Method[];
  recoverMethod: Method[];
}

/** 普通退房在当前事务内确认验收及实际收付款。 */
export default function ReturnApartmentButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const cache = useQueryClient();
  const mutation = useMasterLeasesControllerTerminate({
    mutation: {
      onError: (error) => {
        Toast.show(getErrorMessage(error));
      },
      onSuccess: async () => {
        setOpen(false);
        Toast.show('已办理退房');
        await cache.invalidateQueries();
      },
    },
  });
  const submit = (v: ReturnForm) =>
    mutation.mutate({
      id,
      data: {
        inspectionNote: v.inspectionNote,
        damageDeduction: v.damageDeduction
          ? Number(v.damageDeduction)
          : undefined,
        paymentAmount: v.paymentAmount ? Number(v.paymentAmount) : undefined,
        paymentMethod: v.paymentMethod[0],
        recoverMethod: v.recoverMethod[0],
      },
    });
  return (
    <>
      <Button size="small" onClick={() => setOpen(true)}>
        普通退房
      </Button>
      <ResponsivePopup
        formLayout
        label="向业主退房"
        visible={open}
        onClose={() => setOpen(false)}
      >
        <p>请核对房源已腾空及实际收付款。确认后将终止拿房合同。</p>
        <SheetForm
          initialValues={{
            recoverMethod: ['BANK_TRANSFER'],
            paymentMethod: ['BANK_TRANSFER'],
          }}
          onFinish={submit}
          submitAction={
            <Button
              size="small"
              color="primary"
              type="submit"
              loading={mutation.isPending}
            >
              确认退房
            </Button>
          }
        >
          <Form.Item label="验收说明" name="inspectionNote">
            <TextArea
              className={fieldStyles.fieldTextarea}
              rows={3}
              showCount
            />
          </Form.Item>
          <Form.Item
            label="损坏扣款（元）"
            name="damageDeduction"
            rules={[amountRule()]}
          >
            <Input className={fieldStyles.fieldInput} inputMode="decimal" />
          </Form.Item>
          <Form.Item label="押金回收方式" name="recoverMethod">
            <Selector options={methods} />
          </Form.Item>
          <Form.Item
            label="现场付款金额（元）"
            name="paymentAmount"
            rules={[amountRule(0.01)]}
          >
            <Input className={fieldStyles.fieldInput} inputMode="decimal" />
          </Form.Item>
          <Form.Item label="付款方式" name="paymentMethod">
            <Selector options={methods} />
          </Form.Item>
        </SheetForm>
      </ResponsivePopup>
    </>
  );
}
