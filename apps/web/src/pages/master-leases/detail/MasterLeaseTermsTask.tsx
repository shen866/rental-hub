import LeaseTermOptions from '../../leases/LeaseTermOptions';
import {
  leaseEndDate,
  leaseTermMonths,
  termRule,
} from '../../leases/lease-term';
import { Dialog } from 'antd-mobile';
import MasterLeaseEscalationFields, {
  type EscalationRow,
} from '../../apartments/detail/contracts/new/MasterLeaseEscalationFields';
import {
  toEscalationSteps,
  validateEscalations,
} from '../../apartments/detail/contracts/new/master-lease-escalations';
import { useState } from 'react';
import { Button, Input, Switch, TextArea, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useMasterLeasesControllerPreviewAmendment,
  useMasterLeasesControllerAmend,
  useMasterLeasesControllerCorrectAmendment,
  type MasterLeaseRentChangeRecord,
  type MasterLeaseCorrectionDto,
  type MasterLeaseCorrectionPreviewDto,
  useMasterLeasesControllerPreviewCorrection,
  useMasterLeasesControllerCorrect,
  type MasterLease,
} from '@rental-hub/api-client';
import DateField from '../../../components/DateField';
import Form from '../../../components/Form';
import FullPageTaskLayout from '../../../components/FullPageTaskLayout';
import type { PopupTransition } from '../../../hooks/usePopupTarget';
import { amountRule } from '../../../lib/amount-rule';
import {
  businessToday,
  formatDate,
  formatMoney,
  getErrorMessage,
} from '../../../lib/format';

type Values = {
  effectiveDate: string;
  startDate?: string;
  rentStartDate?: string;
  changeEscalations?: boolean;
  termMonths?: string;
  depositAmount?: string;
  rentAmount: string;
  paymentDay: string;
  reason: string;
  escalations?: EscalationRow[];
};

function escalationRows(steps: MasterLease['escalations'] = []) {
  return steps.map((step, index) => ({
    key: -(index + 1),
    cycle: String(step.startCycle),
    type: step.type,
    amount: String(
      step.type === 'RATE'
        ? Number((step.value * 100).toFixed(12))
        : step.value,
    ),
  }));
}

/** 按所选操作登记协商日或更正原始租金约定，并刷新相关应付。 */
export default function MasterLeaseTermsTask({
  lease,
  originalEnd,
  mode,
  pending,
  onClose,
  transition,
}: {
  lease: MasterLease;
  originalEnd: string;
  mode: 'amend' | 'correct';
  pending?: MasterLeaseRentChangeRecord;
  onClose: () => void;
  transition: PopupTransition;
}) {
  const client = useQueryClient();
  const [form] = Form.useForm();
  const startDate =
    Form.useWatch<string>('startDate', form) ?? lease.startDate.slice(0, 10);
  const changeEscalations = Form.useWatch('changeEscalations', form) === true;
  const [review, setReview] = useState<{
    input: MasterLeaseCorrectionDto;
    preview: MasterLeaseCorrectionPreviewDto;
  }>();
  const correction = mode === 'correct';
  const mutation = {
    onSuccess: async () => {
      Toast.show({
        icon: 'success',
        content: correction
          ? '合同录入已更正'
          : pending
            ? '待生效变更已更正'
            : '协商变更已登记',
      });
      onClose();
      await client.invalidateQueries();
    },
    onError: (error: Error) => Toast.show(getErrorMessage(error)),
  };
  const previewAmendment = useMasterLeasesControllerPreviewAmendment();
  const amend = useMasterLeasesControllerAmend({ mutation });
  const correct = useMasterLeasesControllerCorrect({ mutation });
  const correctPending = useMasterLeasesControllerCorrectAmendment({
    mutation,
  });
  const preview = useMasterLeasesControllerPreviewCorrection();
  const busy =
    previewAmendment.isPending ||
    amend.isPending ||
    correct.isPending ||
    correctPending.isPending ||
    preview.isPending;

  function saveCorrection(
    input: MasterLeaseCorrectionDto,
    result: MasterLeaseCorrectionPreviewDto,
  ) {
    correct.mutate(
      { id: lease.id, data: { ...input, previewToken: result.token } },
      { onError: () => setReview(undefined) },
    );
  }

  /** 先提交预览，已出账的账期由操作员确认后再更正。 */
  function submit(values: Values) {
    const { id } = lease;
    const common = {
      reason: values.reason,
      endDate: values.termMonths
        ? leaseEndDate(
            values.startDate || lease.startDate.slice(0, 10),
            values.termMonths,
          )
        : correction
          ? originalEnd.slice(0, 10)
          : (pending?.endDate ?? undefined),
      depositAmount: values.depositAmount
        ? Number(values.depositAmount)
        : undefined,
      rentStartDate: values.rentStartDate || undefined,
      escalations:
        correction || values.changeEscalations
          ? toEscalationSteps(values.escalations)
          : undefined,
    };
    if (correction) {
      const input = {
        ...common,
        rentAmount: Number(values.rentAmount),
        startDate: values.startDate,
        paymentDay: Number(values.paymentDay),
        revision: lease.updatedAt,
      };
      preview.mutate(
        { id, data: input },
        {
          onSuccess: ({ data: result }) => {
            setReview({ input, preview: result });
          },
          onError: mutation.onError,
        },
      );
    } else if (pending) {
      correctPending.mutate({
        id,
        amendmentId: pending.id,
        data: {
          ...common,
          rentAmount: values.rentAmount ? Number(values.rentAmount) : undefined,
          paymentDay: values.paymentDay ? Number(values.paymentDay) : undefined,
          revision: pending.revision ?? 0,
        },
      });
    } else {
      const request = {
        id,
        data: {
          ...common,
          rentAmount: values.rentAmount ? Number(values.rentAmount) : undefined,
          effectiveDate: values.effectiveDate,
          paymentDay: values.paymentDay ? Number(values.paymentDay) : undefined,
        },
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
      label={correction ? '更正录入' : pending ? '更正待生效变更' : '协商变更'}
      onClose={busy ? undefined : onClose}
    >
      <Form
        form={form}
        onFinish={submit}
        initialValues={
          correction
            ? {
                rentAmount: String(lease.rentAmount),
                paymentDay: String(lease.paymentDay),
                depositAmount: String(lease.depositAmount),
                startDate: lease.startDate.slice(0, 10),
                termMonths: leaseTermMonths(lease.startDate, originalEnd),
                rentStartDate: (lease.rentStartDate ?? lease.startDate).slice(
                  0,
                  10,
                ),
                escalations: escalationRows(lease.escalations),
              }
            : pending
              ? {
                  rentAmount: pending.rentAmount?.toString(),
                  paymentDay: pending.paymentDay?.toString(),
                  depositAmount: pending.depositAmount?.toString(),
                  termMonths: leaseTermMonths(lease.startDate, pending.endDate),
                  reason: pending.reason,
                  rentStartDate: pending.rentStartDate,
                  changeEscalations: pending.escalations !== undefined,
                  escalations: escalationRows(pending.escalations),
                }
              : { effectiveDate: businessToday() }
        }
        footer={
          review ? (
            <>
              <Button
                size="small"
                disabled={busy}
                onClick={() => setReview(undefined)}
              >
                返回修改
              </Button>
              <Button
                size="small"
                color="primary"
                loading={busy}
                onClick={() => saveCorrection(review.input, review.preview)}
              >
                确认更正
              </Button>
            </>
          ) : (
            <Form.Submit
              size="small"
              color="primary"
              loading={busy}
              disabled={busy}
            >
              {correction || pending ? '保存更正' : '登记变更'}
            </Form.Submit>
          )
        }
      >
        <div hidden={Boolean(review)}>
          {!correction && !pending && (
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
            label="付房东押金"
            rules={[amountRule(0, 9999999999.99)]}
          >
            <Input className="field-input" inputMode="decimal" />
          </Form.Item>
          {correction && (
            <Form.Item
              name="startDate"
              label="起租日"
              rules={[{ required: true }]}
            >
              <DateField />
            </Form.Item>
          )}
          <Form.Item
            name="termMonths"
            label="总租期（月）"
            rules={[termRule(startDate)]}
          >
            <LeaseTermOptions
              startDate={startDate}
              existingEnd={
                correction
                  ? originalEnd.slice(0, 10)
                  : (pending?.endDate ?? undefined)
              }
            />
          </Form.Item>
          <Form.Item
            name="rentStartDate"
            label="起收租日"
            help={
              correction
                ? '起租日至起收租日前一天为免租期。'
                : '变更生效日至新起收租日前一天为免租期。'
            }
          >
            <DateField clearable />
          </Form.Item>
          <Form.Item
            name="rentAmount"
            label={
              correction
                ? '原合同租金基数'
                : lease.rentCycle === 'MONTHLY'
                  ? '变更后的每月租金'
                  : '变更后的租金'
            }
            rules={[{ required: correction }, amountRule(0.01, 9999999999.99)]}
          >
            <Input className="field-input" inputMode="decimal" />
          </Form.Item>
          <Form.Item
            name="paymentDay"
            label="付款日（每月几号）"
            rules={[
              {
                required: correction,
                pattern: /^(?:[1-9]|[12]\d|3[01])$/,
                message: '请输入 1 到 31 的整数',
              },
            ]}
          >
            <Input className="field-input" inputMode="numeric" />
          </Form.Item>
          {!correction && (
            <Form.Item
              name="changeEscalations"
              label="变更租金递增规则"
              valuePropName="checked"
              help="开启后可设置新档位。档位留空表示取消递增。"
            >
              <Switch />
            </Form.Item>
          )}
          {(correction || changeEscalations) && (
            <Form.Item
              name="escalations"
              label="租金递增"
              rules={[{ validator: validateEscalations }]}
            >
              <MasterLeaseEscalationFields />
            </Form.Item>
          )}
          <Form.Item
            name="reason"
            label={correction ? '更正原因' : '协商依据'}
            rules={[{ required: true, whitespace: true }]}
          >
            <TextArea className="field-textarea" maxLength={500} />
          </Form.Item>
          <p className="meta-text">
            {correction
              ? '更正会同步受影响的租金应付，已结清账单会保留原单并另开差额单。'
              : pending
                ? '更正后的条款沿用原定生效账期。'
                : '下一个尚未出账的账期整期按新条款办理。'}
          </p>
        </div>
        {review && (
          <section>
            <h3>更正影响</h3>
            {review.preview.nextBillingDate && (
              <p>下次出账日 {formatDate(review.preview.nextBillingDate)}</p>
            )}
            <p>
              租金应付差额{' '}
              {formatMoney(
                review.preview.periods.reduce(
                  (sum, row) => sum + row.difference,
                  0,
                ),
              )}
            </p>
            <p>押金应付差额 {formatMoney(review.preview.depositDifference)}</p>
            {review.preview.periods.map((period) => (
              <div
                className="record-row"
                key={period.expenseId ?? period.proposedStart}
              >
                <p className="meta-text">
                  原账期{' '}
                  {period.previousStart
                    ? `${formatDate(period.previousStart)} 至 ${formatDate(period.previousEnd)} · ${formatMoney(period.previousAmount)}`
                    : '无'}
                </p>
                <p className="meta-text">
                  更正后{' '}
                  {period.proposedStart
                    ? `${formatDate(period.proposedStart)} 至 ${formatDate(period.proposedEnd)} · ${formatMoney(period.proposedAmount)}`
                    : '无租金账期'}
                </p>
                <div>应付差额 {formatMoney(period.difference)}</div>
              </div>
            ))}
          </section>
        )}
      </Form>
    </FullPageTaskLayout>
  );
}
