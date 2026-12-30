import type { CheckoutPaymentQuoteDto } from '@rental-hub/api-client';
import { DetailSummary } from '../../components/business';
import { Card, Flex } from '../../components/ui';
import { money } from '../../lib/money';

/** 服务端明细已包含原账款。按符号分组展示，最终收退始终使用服务端净额。 */
export function CheckoutSummary({
  quote,
  description,
}: {
  quote: CheckoutPaymentQuoteDto;
  description: string;
}) {
  const net = quote.netAmount;
  return (
    <>
      <DetailSummary
        kind="fin"
        icon="Receipt"
        title={
          net < 0 ? '本次应退租客' : net > 0 ? '本次应收租客' : '本次无需收付'
        }
        description={description}
      >
        <strong className="tw:block tw:mt-md tw:text-total tw:tabular-nums">
          {money(Math.abs(net))}
        </strong>
      </DetailSummary>
      {['应收', '应退'].map((label, index) => {
        const lines = quote.items.filter((item) =>
          index === 0 ? item.amount >= 0 : item.amount < 0,
        );
        if (!lines.length) return null;
        const cents = lines.reduce(
          (sum, item) => sum + Math.round(Math.abs(item.amount) * 100),
          0,
        );
        return (
          <Card as="section" stack key={label}>
            <h3>{label}费用</h3>
            {lines.map(({ name, amount }, i) => (
              <Flex
                key={i}
                gap="md"
                justify="space-between"
                className="tw:wrap-anywhere"
              >
                <span className="tw:text-secondary">{name}</span>
                <b className="tw:shrink-0 tw:tabular-nums">
                  {money(Math.abs(amount))}
                </b>
              </Flex>
            ))}
            <Flex justify="space-between" className="tw:divider-t tw:pt-md">
              {label}合计
              <strong className="tw:text-accent tw:tabular-nums">
                {money(cents / 100)}
              </strong>
            </Flex>
          </Card>
        );
      })}
    </>
  );
}
