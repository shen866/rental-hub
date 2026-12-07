import LeaseTermOptions from '../../LeaseTermOptions';
import { leaseEndDate, leaseTermMonths, termRule } from '../../lease-term';
import { Dialog } from 'antd-mobile';
import { useState } from 'react';
import { Switch } from 'antd-mobile';
import LeaseFeeFields from '../../LeaseFeeFields';
import {
  toLeaseFeeFormValues,
  toLeaseFeeInputs,
  validateLeaseFees,
  type LeaseFeeFormValue,
} from '../../lease-fees';
import { Input, TextArea, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useLeasesControllerPreviewAmendment,
  useLeasesControllerAmendRent,
  useLeasesControllerCorrectAmendment,
  type LeaseRentChangeRecord,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import DateField from '../../../../components/DateField';
import Form from '../../../../components/Form';
import FullPageTaskLayout from '../../../../components/FullPageTaskLayout';
import type { PopupTransition } from '../../../../hooks/usePopupTarget';
import { amountRule } from '../../../../lib/amount-rule';
import { businessToday, getErrorMessage } from '../../../../lib/format';

type Values = {
  effectiveDate: string;
  depositAmount?: string;
  termMonths?: string;
  rentAmount?: string;
  paymentDay?: string;
  reason: string;
  waterUnitPrice?: string;
  powerUnitPrice?: string;
  fees?: LeaseFeeFormValue[];
};

/** 登记双方协商的租金和生效日，保存后刷新租约及账单。 */
export default function LeaseRentChange({
  lease,
  pending,
  onClose,
  transition,
}: {
  lease: LeaseDetailResponseDto;
  pending?: LeaseRentChangeRecord;
  onClose: () => void;
  transition: PopupTransition;
}) {
  const startDate = lease.startDate.slice(0, 10);
  const initialMonths = leaseTermMonths(startDate, pending?.endDate);
  const existingEnd = initialMonths
    ? undefined
    : (pending?.endDate ?? undefined);
  const client = useQueryClient();
  const [changesFees, setChangesFees] = useState(pending?.fees !== undefined);
  const [noEndDate, setNoEndDate] = useState(pending?.endDate === null);
  const mutation = {
    onSuccess: async () => {
      Toast.show({
        icon: 'success',
        content: pending ? '待生效变更已更正' : '协商变更已登记',
      });
      onClose();
      await client.invalidateQueries();
    },
    onError: (error: Error) => Toast.show(getErrorMessage(error)),
  };
  const previewAmendment = useLeasesControllerPreviewAmendment();
  const amend = useLeasesControllerAmendRent({ mutation });
  const correct = useLeasesControllerCorrectAmendment({ mutation });
  const busy =
    previewAmendment.isPending || amend.isPending || correct.isPending;

  /** 保留未填写字段的继承语义，同时支持零元、空费用清单和不定期。 */
  function submit(values: Values) {
    const data = {
      reason: values.reason,
      endDate: noEndDate
        ? null
        : values.termMonths
          ? leaseEndDate(startDate, values.termMonths)
          : existingEnd,
      depositAmount: values.depositAmount
        ? Number(values.depositAmount)
        : undefined,
      rentAmount: values.rentAmount ? Number(values.rentAmount) : undefined,
      paymentDay: values.paymentDay ? Number(values.paymentDay) : undefined,
      waterUnitPrice: values.waterUnitPrice
        ? Number(values.waterUnitPrice)
        : undefined,
      powerUnitPrice: values.powerUnitPrice
        ? Number(values.powerUnitPrice)
        : undefined,
      fees: changesFees ? toLeaseFeeInputs(values.fees) : undefined,
    };
    if (pending) {
      correct.mutate({
        id: lease.id,
        amendmentId: pending.id,
        data: { ...data, revision: pending.revision ?? 0 },
      });
    } else {
      const request = {
        id: lease.id,
        data: { ...data, effectiveDate: values.effectiveDate },
      };
      previewAmendment.mutate(request, {
        onError: mutation.onError,
        onSuccess: ({ data: result }) => {
          void Dialog.confirm({
            title: '确认协商变更',
            content:
              '从 ' + result.effectiveDate + ' 开始的账期整期按新条款出账。',
            onConfirm: () =>
              amend.mutate({
                ...request,
                data: {
                  ...request.data,
                  expectedEffectiveDate: result.effectiveDate,
                },
              }),
          });
        },
      });
    }
  }

  return (
    <FullPageTaskLayout
      {...transition}
      label={pending ? '更正待生效变更' : '协商变更'}
      onClose={busy ? undefined : onClose}
    >
      <Form
        onFinish={submit}
        initialValues={{
          effectiveDate: businessToday(),
          rentAmount: pending?.rentAmount?.toString(),
          depositAmount: pending?.depositAmount?.toString(),
          paymentDay: pending?.paymentDay?.toString(),
          waterUnitPrice: pending?.waterUnitPrice?.toString(),
          powerUnitPrice: pending?.powerUnitPrice?.toString(),
          termMonths: initialMonths,
          reason: pending?.reason,
          fees: toLeaseFeeFormValues(
            pending?.fees ?? lease.effectiveFees ?? lease.fees,
          ),
        }}
        footer={
          <Form.Submit
            size="small"
            color="primary"
            loading={busy}
            disabled={busy}
          >
            {pending ? '保存更正' : '登记变更'}
          </Form.Submit>
        }
      >
        {!pending && (
          <Form.Item
            name="effectiveDate"
            label="约定变更日"
            rules={[{ required: true }]}
          >
            <DateField minDate={businessToday()} />
          </Form.Item>
        )}
        <Form.Item
          name="depositAmount"
          label="变更后的房租押金"
          rules={[amountRule(0, 9999999999.99)]}
        >
          <Input className="field-input" inputMode="decimal" />
        </Form.Item>
        <label className="flex items-center gap-2">
          <Switch checked={noEndDate} onChange={setNoEndDate} />
          改为不定期
        </label>
        {!noEndDate && (
          <Form.Item
            name="termMonths"
            label="变更后的总租期（月）"
            rules={[termRule(startDate)]}
          >
            <LeaseTermOptions startDate={startDate} existingEnd={existingEnd} />
          </Form.Item>
        )}
        <Form.Item
          name="rentAmount"
          label="变更后的每期租金"
          rules={[amountRule(0.01, 9999999999.99)]}
        >
          <Input className="field-input" inputMode="decimal" />
        </Form.Item>
        <Form.Item
          name="paymentDay"
          label="变更后的付款日（每月几号）"
          rules={[
            {
              pattern: /^(?:[1-9]|[12]\d|3[01])$/,
              message: '请输入 1 到 31 的整数',
            },
          ]}
        >
          <Input className="field-input" inputMode="numeric" />
        </Form.Item>
        <Form.Item
          name="waterUnitPrice"
          label="变更后的水费单价（元/吨）"
          rules={[amountRule(0, 99999999.99)]}
        >
          <Input className="field-input" inputMode="decimal" />
        </Form.Item>
        <Form.Item
          name="powerUnitPrice"
          label="变更后的电费单价（元/度）"
          rules={[amountRule(0, 99999999.99)]}
        >
          <Input className="field-input" inputMode="decimal" />
        </Form.Item>
        <label className="flex items-center gap-2">
          <Switch checked={changesFees} onChange={setChangesFees} />
          变更合同内附加费
        </label>
        {changesFees && (
          <Form.Item
            name="fees"
            label="生效后的完整费用清单"
            rules={[{ validator: validateLeaseFees }]}
          >
            <LeaseFeeFields />
          </Form.Item>
        )}
        <Form.Item
          name="reason"
          label="协商依据"
          rules={[{ required: true, whitespace: true }]}
        >
          <TextArea className="field-textarea" maxLength={500} />
        </Form.Item>
        <p className="meta-text">
          {pending
            ? '更正后的条款沿用原定生效账期。'
            : '下一个尚未出账的账期整期按新条款办理。'}
        </p>
      </Form>
    </FullPageTaskLayout>
  );
}
