import type { CheckoutRentPeriodDto } from '@rental-hub/api-client';
import { Button, Card } from 'antd-mobile';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  getLeasesControllerPrepareCheckoutBillsUrl,
  leasesControllerPrepareCheckoutBills,
  leasesControllerQuoteCheckoutPayment,
  type CheckoutInspectionDto,
} from '@rental-hub/api-client';
import DescriptionList from '../../../components/DescriptionList/DescriptionList';
import Form from '../../../components/Form';
import { formatMoney, getErrorMessage } from '../../../lib/format';
import CollectionPage from '../../leases/detail/collect/CollectionPage';
import CheckoutSettlementFields from './CheckoutSettlementFields';
import CheckoutBillList from './CheckoutBillList';
import CheckoutPaymentForm from './CheckoutPaymentForm';
import {
  createCheckoutSettlementInitialValues,
  toCheckoutSettlementDto,
  type CheckoutSettlementFormValues,
} from './checkout-settlement';

/** 核对历史欠费和服务端试算，返回修改时仅保留当前页面的输入。 */
export default function CheckoutSettleForm({
  leaseId,
  terminateDate,
  rentPeriod,
  inspection,
  step,
  onStep,
  onComplete,
}: {
  leaseId: string;
  terminateDate: string;
  rentPeriod?: CheckoutRentPeriodDto;
  inspection?: CheckoutInspectionDto;
  step: number;
  onStep: (step: number) => void;
  onComplete: (net: number) => void;
}) {
  const [values, setValues] = useState(() =>
    createCheckoutSettlementInitialValues(inspection),
  );
  const [statement, setStatement] = useState('');
  const [confirmed, setConfirmed] = useState<number>();
  const data = toCheckoutSettlementDto(values);
  const bills = useQuery({
    queryKey: [getLeasesControllerPrepareCheckoutBillsUrl(leaseId)],
    queryFn: ({ signal }) =>
      leasesControllerPrepareCheckoutBills(leaseId, { signal }),
    enabled: step === 1,
  });
  const cleared =
    bills.isSuccess && !bills.isFetching && bills.data.data.length === 0;
  const quote = useQuery({
    queryKey: ['checkout-quote', leaseId, data],
    queryFn: ({ signal }) =>
      leasesControllerQuoteCheckoutPayment(leaseId, data, { signal }),
    enabled: step === 1 && cleared,
    retry: false,
    gcTime: 0,
  });
  function review(input: CheckoutSettlementFormValues) {
    setValues(input);
    onStep(1);
  }
  if (step === 0)
    return (
      <Card title="填写退租情况">
        <Form
          className="card-full-width"
          initialValues={values}
          onFinish={review}
          footer={
            <Form.Submit block color="primary">
              下一步 · 核对结算单
            </Form.Submit>
          }
        >
          <CheckoutSettlementFields
            leaseId={leaseId}
            terminateDate={terminateDate}
            rentPeriod={rentPeriod}
          />
        </Form>
      </Card>
    );
  if (step === 2 && confirmed !== undefined)
    return (
      <CheckoutPaymentForm
        leaseId={leaseId}
        data={data}
        net={confirmed}
        onBack={() => onStep(1)}
        onComplete={onComplete}
      />
    );
  if (statement)
    return (
      <>
        <Button onClick={() => setStatement('')}>返回结算单</Button>
        <CollectionPage
          key={statement}
          statementId={statement}
          onCollected={() => {
            setStatement('');
            void bills.refetch();
          }}
        />
      </>
    );
  const result = quote.data?.data;
  return (
    <>
      {(!cleared || bills.isError) && (
        <CheckoutBillList
          bills={bills.data?.data}
          loading={bills.isFetching}
          error={bills.error}
          onRetry={() => void bills.refetch()}
          onCollect={setStatement}
        />
      )}
      {cleared && (
        <Card title="退租结算单">
          {quote.isFetching ? (
            <p role="status">正在试算结算金额…</p>
          ) : quote.isError ? (
            <div role="alert">
              {getErrorMessage(quote.error)}{' '}
              <Button size="small" onClick={() => void bills.refetch()}>
                重新核对
              </Button>
            </div>
          ) : (
            result && (
              <>
                <DescriptionList
                  layout="rows"
                  items={result.items.map((item, index) => ({
                    id: index,
                    label: item.name,
                    value: formatMoney(item.amount),
                  }))}
                />
                <section
                  aria-label="结算净额"
                  className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-ui-card border
                    border-solid border-line bg-surface-info px-4 py-3"
                >
                  <span className="text-ui-body font-semibold">
                    {result.netAmount > 0
                      ? '应补收'
                      : result.netAmount < 0
                        ? '应退款'
                        : '收支两清'}
                  </span>
                  <strong
                    className={`text-ui-metric tabular-nums ${result.netAmount > 0 ? 'text-income' : result.netAmount < 0 ? 'text-expense' : ''}`}
                  >
                    {formatMoney(Math.abs(result.netAmount))}
                  </strong>
                </section>
              </>
            )
          )}
        </Card>
      )}
      <div className="flex gap-3">
        <Button onClick={() => onStep(0)}>返回修改</Button>
        <Button
          className="flex-1"
          color="primary"
          disabled={!cleared || !quote.isSuccess || quote.isFetching}
          onClick={() => {
            if (result) {
              setConfirmed(result.netAmount);
              onStep(2);
            }
          }}
        >
          确认结算单
        </Button>
      </div>
    </>
  );
}
