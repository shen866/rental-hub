import type { Ref } from 'react';
import { Card, Flex } from '../../components/ui';

/** 三类办理任务始终标识原合同，换入房间和结算金额另行展示。 */
export function LeaseTaskSummary({
  title,
  tenant,
  period,
  heading,
}: {
  title: string;
  tenant: string;
  period: string;
  heading: Ref<HTMLElement>;
}) {
  return (
    <section
      ref={heading}
      className="tw:mb-md tw:scroll-mt-md tw:wrap-anywhere"
    >
      <Card>
        <Flex align="center" justify="space-between" wrap gap="xs">
          <h3>{title}</h3>
          <b>{tenant}</b>
        </Flex>
        <small className="tw:block tw:mt-xs tw:tabular-nums">
          租期 {period}
        </small>
      </Card>
    </section>
  );
}
