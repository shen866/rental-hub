import LeaseTermOptions from '../../LeaseTermOptions';
import { leaseEndDate, leaseTermMonths, termRule } from '../../lease-term';
import DateField from '../../../../components/DateField';
import type { PopupTransition } from '../../../../hooks/usePopupTarget';
import { useState } from 'react';
import { Button, Input, Selector, TextArea, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  useLeasesControllerCorrectionVersions,
  useLeasesControllerPreviewCorrection,
  useLeasesControllerConfirmCorrection,
  type LeaseCorrectionPreviewDto,
  type PreviewLeaseCorrectionDto,
} from '@rental-hub/api-client';
import DescriptionList from '../../../../components/DescriptionList/DescriptionList';
import Form from '../../../../components/Form';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import FullPageTaskLayout from '../../../../components/FullPageTaskLayout';
import { formatMoney, getErrorMessage } from '../../../../lib/format';
import { amountRule } from '../../../../lib/amount-rule';
import LeaseFeeFields from '../../LeaseFeeFields';
import {
  correctionAmounts,
  correctionChanges,
} from './lease-correction-fields';
import {
  validateLeaseFees,
  toLeaseFeeInputs,
  toLeaseFeeFormValues,
  type LeaseFeeFormValue,
} from '../../lease-fees';

type Values = {
  rentAmount: string;
  depositAmount?: string;
  startDate?: string;
  termMonths?: string;
  paymentDay?: string;
  waterUnitPrice: string;
  powerUnitPrice: string;
  fees: LeaseFeeFormValue[];
  note?: string;
  reason: string;
};

/** 对选中的签约版本先预览，用户确认同一份预览后才写入合同和差额账单。 */
export default function LeaseCorrectionPopup({
  id,
  onClose,
  transition,
}: {
  id: string;
  onClose: () => void;
  transition: PopupTransition;
}) {
  const client = useQueryClient();
  const [form] = Form.useForm<Values>();
  const startDate = Form.useWatch<string>('startDate', form);
  const [selected, setSelected] = useState('');
  const [retryValues, setRetryValues] = useState<Partial<Values>>({});
  const [review, setReview] = useState<{
    input: PreviewLeaseCorrectionDto;
    preview: LeaseCorrectionPreviewDto;
    requestId: string;
  }>();
  const versions = useLeasesControllerCorrectionVersions(id, {
    query: { refetchOnWindowFocus: false },
  });
  const preview = useLeasesControllerPreviewCorrection();
  const confirm = useLeasesControllerConfirmCorrection();
  const choices = versions.data?.data ?? [];
  const version = choices.find((v) => v.versionId === selected) ?? choices[0];
  const busy = preview.isPending || confirm.isPending;

  /** 网络中断可重试同一请求，版本冲突需重新预览。 */
  async function submit(values: Values) {
    if (busy || !version) return;
    try {
      if (review) {
        await confirm.mutateAsync({
          id,
          data: {
            ...review.input,
            requestId: review.requestId,
            previewToken: review.preview.token,
          },
        });
        Toast.show({ icon: 'success', content: '租约录入已更正' });
        onClose();
        await client.invalidateQueries();
      } else {
        const input = {
          versionId: version.versionId,
          revision: version.revision,
          rentAmount: Number(values.rentAmount),
          depositAmount: values.depositAmount
            ? Number(values.depositAmount)
            : undefined,
          startDate: values.startDate,
          endDate: values.termMonths
            ? leaseEndDate(values.startDate, values.termMonths)
            : version.endDate,
          paymentDay: values.paymentDay ? Number(values.paymentDay) : undefined,
          waterUnitPrice: Number(values.waterUnitPrice),
          powerUnitPrice: Number(values.powerUnitPrice),
          fees: toLeaseFeeInputs(values.fees),
          note: values.note?.trim() ?? '',
          reason: values.reason.trim(),
        };
        const result = await preview.mutateAsync({ id, data: input });
        setReview({
          input,
          preview: result.data,
          requestId: crypto.randomUUID(),
        });
      }
    } catch (error) {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      if (error instanceof ApiError && error.status === 409) {
        // 保留经办人改过的字段，其他字段采用服务器上的最新条款。
        const edits: Partial<Values> = { reason: values.reason };
        for (const { key } of correctionAmounts) {
          if (Number(values[key]) !== version[key]) edits[key] = values[key];
        }
        if (values.paymentDay !== version.paymentDay?.toString())
          edits.paymentDay = values.paymentDay;
        if (values.startDate !== version.startDate)
          edits.startDate = values.startDate;
        if (
          values.termMonths !==
          leaseTermMonths(version.startDate, version.endDate)
        )
          edits.termMonths = values.termMonths;
        if (values.depositAmount !== version.depositAmount?.toString())
          edits.depositAmount = values.depositAmount;
        if ((values.note ?? '') !== version.note) edits.note = values.note;
        if (
          JSON.stringify(toLeaseFeeInputs(values.fees)) !==
          JSON.stringify(version.fees)
        )
          edits.fees = values.fees;
        setRetryValues(edits);
        setSelected(version.versionId);
        setReview(undefined);
        await versions.refetch();
      }
    }
  }

  return (
    <FullPageTaskLayout
      {...transition}
      label="更正录入"
      onClose={busy ? undefined : onClose}
    >
      <AsyncContent
        loading={versions.isLoading}
        error={versions.error}
        onRetry={() => void versions.refetch()}
      >
        {version && (
          <>
            {choices.length > 1 && (
              <Selector
                className="field-selector"
                options={choices.map((v) => ({
                  label: v.title,
                  value: v.versionId,
                }))}
                value={[version.versionId]}
                disabled={busy || Boolean(review)}
                onChange={([v]) => {
                  if (!v) return;
                  setRetryValues({});
                  setSelected(v);
                }}
              />
            )}
            <Form
              form={form}
              key={version.versionId + version.revision}
              initialValues={{
                ...version,
                fees: toLeaseFeeFormValues(version.fees),
                rentAmount: String(version.rentAmount),
                depositAmount: version.depositAmount?.toString(),
                startDate: version.startDate,
                termMonths: leaseTermMonths(version.startDate, version.endDate),
                paymentDay: version.paymentDay?.toString(),
                waterUnitPrice: String(version.waterUnitPrice),
                powerUnitPrice: String(version.powerUnitPrice),
                ...retryValues,
              }}
              onFinish={(values: Values) => void submit(values)}
              footer={
                <Form.Submit
                  size="small"
                  color="primary"

                  loading={busy}
                  disabled={busy}
                >
                  {review ? '确认更正' : '查看影响'}
                </Form.Submit>
              }
            >
              <div hidden={Boolean(review)} inert={busy}>
                {correctionAmounts.map(({ key, label, unit }) => (
                  <Form.Item
                    key={key}
                    name={key}
                    label={label}
                    extra={unit}
                    rules={[
                      { required: true },
                      amountRule(version[key] === 0 ? 0 : 0.01),
                    ]}
                  >
                    <Input
                      className="field-input"
                      inputMode="decimal"
                      readOnly={busy}
                    />
                  </Form.Item>
                ))}
                <Form.Item
                  name="depositAmount"
                  label="房租押金"
                  rules={[amountRule(0, 9999999999.99)]}
                >
                  <Input
                    className="field-input"
                    inputMode="decimal"
                    readOnly={busy}
                  />
                </Form.Item>
                <Form.Item name="startDate" label="起租日">
                  <DateField />
                </Form.Item>
                <Form.Item
                  name="termMonths"
                  label="总租期（月）"
                  rules={[termRule(startDate)]}
                >
                  <LeaseTermOptions
                    startDate={startDate}
                    existingEnd={version.endDate ?? undefined}
                  />
                </Form.Item>
                <Form.Item
                  name="paymentDay"
                  label="付款日（每月几号）"
                  rules={[
                    {
                      required: version.paymentDay !== undefined,
                      pattern: /^(?:[1-9]|[12]\d|3[01])$/,
                      message: '请输入 1 到 31 的整数',
                    },
                  ]}
                >
                  <Input
                    className="field-input"
                    inputMode="numeric"
                    readOnly={busy}
                  />
                </Form.Item>
                <Form.Item
                  name="fees"
                  label="合同内附加费"
                  rules={[{ validator: validateLeaseFees }]}
                >
                  <LeaseFeeFields />
                </Form.Item>
                <Form.Item name="note" label="合同备注">
                  <TextArea
                    className="field-textarea"
                    maxLength={2000}
                    rows={3}
                    showCount
                    readOnly={busy}
                  />
                </Form.Item>
                <Form.Item
                  name="reason"
                  label="更正原因"
                  rules={[
                    {
                      required: true,
                      whitespace: true,
                      message: '请填写更正原因',
                    },
                  ]}
                >
                  <TextArea
                    className="field-textarea"
                    maxLength={500}
                    rows={3}
                    showCount
                    readOnly={busy}
                  />
                </Form.Item>
              </div>
            </Form>
            {review && (
              <>
                <section aria-label="更正内容">
                  <div className="section-heading">
                    <h3>{version.title} · 更正内容</h3>
                    <Button
                      size="small"
                      fill="none"
                      color="primary"
                      disabled={busy}
                      onClick={() => setReview(undefined)}
                    >
                      返回修改
                    </Button>
                  </div>
                  <DescriptionList
                    layout="rows"
                    items={[
                      ...correctionChanges(version, review.input).map(
                        (change, index) => ({
                          id: index,
                          label: change.label,
                          value: (
                            <>
                              <span className="text-muted">
                                {change.before} →{' '}
                              </span>
                              <strong>{change.after}</strong>
                            </>
                          ),
                        }),
                      ),
                      { label: '更正原因', value: review.input.reason },
                    ]}
                  />
                </section>
                <section aria-label="已出账差额">
                  <h3 className="mbs-4 mbe-1 pbs-3 [border-block-start:1px_solid_var(--line)] text-ui-secondary">
                    已出账差额
                  </h3>
                  {review.preview.nextBillingDate && (
                    <DescriptionList
                      layout="rows"
                      items={[
                        {
                          label: '下次出账日',
                          value: review.preview.nextBillingDate,
                        },
                      ]}
                    />
                  )}
                  {review.preview.lines.length ? (
                    <div className="mt-3">
                      {review.preview.lines.map((line) => (
                        <div className="record-row" key={line.ref + line.name}>
                          <div className="record-heading">
                            <strong className="record-title">
                              {line.name}
                            </strong>
                            <strong className="record-title">
                              {line.amount > 0 ? '补收' : '调减'}{' '}
                              {formatMoney(Math.abs(line.amount))}
                            </strong>
                          </div>
                          <p className="meta-text mt-1">
                            账期 {line.periodStart} 至 {line.periodEnd}
                          </p>
                          <p className="meta-text">
                            {line.ref} · 已收 {formatMoney(line.collected)}
                            {line.refund > 0 &&
                              ` · 待退 ${formatMoney(line.refund)}`}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="supporting-text">
                      本次更正无需开具差额账单。
                    </p>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </AsyncContent>
    </FullPageTaskLayout>
  );
}
