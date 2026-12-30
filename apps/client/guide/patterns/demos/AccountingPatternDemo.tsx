import { type FormEvent, useState } from 'react';
import * as B from '../../../src/components/business';
import * as U from '../../../src/components/ui';
import CashRecovery from '../../../src/pages/bills/CashRecovery';
import { apartment } from '../../components/sample-api';

const items = [
  { id: 'utilities', name: '水电费', amount: 200 },
  { id: 'refund', name: '退押金', amount: -2400 },
];

/** 用真实字段预设提交本地表单，并让净额与核对结果可观察。 */
export default function AccountingPatternDemo() {
  const [submitted, setSubmitted] = useState<[string, string][]>();
  const [net, setNet] = useState(-2200);

  function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSubmitted(
      Array.from(form.entries(), ([key, value]) => [
        key,
        value instanceof File ? value.name : value,
      ]),
    );
  }

  return (
    <div className="pattern-capability-demo">
      <div className="pattern-accounting-grid">
        <section className="pattern-demo-panel">
          <h3>字段预设实际提交了什么</h3>
          <U.FormStack onSubmit={inspect}>
            <B.Amount defaultValue={2400} />
            <B.PaymentMethodField />
            <B.ReadingFields water="water" power="power" suffix="终读数" />
            <B.Reason />
            <U.Button type="submit">检查提交字段</U.Button>
          </U.FormStack>
          <small>
            直接点提交会看到必填校验；把电表读数填 0
            仍能通过。原因是字段预设固定了 name、必填和范围。
          </small>
          {submitted && (
            <div className="pattern-form-result" role="status">
              <strong>提交到 FormData 的字段</strong>
              <dl>
                {submitted.map(([key, value]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </section>
        <section className="pattern-demo-panel">
          <h3>净额来自 net，不从明细重算</h3>
          <B.SettlementBreakdown title="退房结算" items={items} net={net} />
          <U.Button
            appearance="link"
            onClick={() => setNet((value) => (value === -2200 ? -2500 : -2200))}
          >
            模拟服务端更正净额
          </U.Button>
          <small>
            明细保持不变，只切换 net：当前显示「{net < 0 ? '应退' : '应补收'}
            」。 页面不自行把明细相加来覆盖服务端结果。
          </small>
        </section>
      </div>
      <section className="pattern-accounting-recovery">
        <h3>结果不明确时，回到原交易核对</h3>
        <CashRecovery member={{ ...apartment, membershipId: 'guide-cash' }} />
        <small>
          CashRecovery
          只显示原交易和原请求号；核对、原请求号重试或重新准备结算，都不会新建一笔收付。
        </small>
      </section>
    </div>
  );
}
