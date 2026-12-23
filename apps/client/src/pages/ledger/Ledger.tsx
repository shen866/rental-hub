import { clsx } from 'clsx';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import { lineClasses, stackClasses } from '../../components/ui/styles';
import {
  Button,
  Card,
  Choice,
  Drawer,
  Flex,
  FormItem,
  Grid,
  Pager,
  TextInput,
} from '../../components/ui';
import { money } from '../../lib/money';
import { today } from '../../lib/operations';
import CashRecovery from '../bills/CashRecovery';
import { Source, type Entry } from './Source';
import { columns, metrics, sum, cents } from './journalMetrics';
import { useJournalHistory } from './useJournalHistory';
import { useJournals } from './useJournals';
import styles from './Ledger.module.css';

/** 每栋独立加载，缺失或复算不符不生成合计。导出时再次校验权限和快照。 */
export default function Ledger() {
  const { scope, label, refresh } = useScope();
  const [params, set] = useSearchParams();
  const period = params.get('period') ?? today().slice(0, 7);
  const apt = params.get('apt') ?? '';
  const category =
    [...Object.keys(columns), '现金流水'].find(
      (k) => k === params.get('category'),
    ) ?? '';
  const [past, showPast] = useState(false);
  const [page, go] = useState(1);
  const [entry, open] = useState<Entry>();
  function filter(key: string, value: string) {
    go(1);
    if (value) params.set(key, value);
    else params.delete(key);
    set(params, { replace: true });
  }
  const { apartments, missing, totals, ready, entries, allowed, exporting } =
    useJournals(period, apt, category);
  const { months, history } = useJournalHistory(period, apt, past, apartments);
  if (!scope.apartments.length) return <Notice message="暂无经营报表权限" />;
  return (
    <Flex direction="column" gap="card-gap">
      <Grid columns={2}>
        <TextInput
          label="经营账期"
          type="month"
          value={period}
          disabled={exporting.isPending}
          onChange={(e) => filter('period', e.target.value)}
        />
        <FormItem label="报表范围">
          <Choice
            label="报表范围"
            value={apt}
            disabled={exporting.isPending}
            onChange={(next) => filter('apt', next)}
            options={[
              { value: '', label: '全部授权公寓' },
              ...scope.apartments.map((a) => ({
                value: a.apartmentId,
                label: label(a.apartmentId, a.name),
              })),
            ]}
          />
        </FormItem>
      </Grid>
      {apartments.map((member) => (
        <CashRecovery key={member.membershipId} member={member} />
      ))}
      {!!missing.length && (
        <Notice
          message={'无法完整对账，读取失败或复算不符：' + missing.join('、')}
          retry={refresh}
        />
      )}
      {!apartments.length && <Notice message="原公寓不可用，请重新选择" />}
      <section
        className={clsx(
          stackClasses,
          'tw:bg-fin tw:rounded-card',
          'tw:p-card-pad',
          'tw:text-inverse tw:wrap-anywhere',
          'tw:[&_small]:text-inverse',
          'tw:[&_button]:text-inverse',
        )}
      >
        {ready && (
          <>
            <div>
              经营毛利 · {period}
              <strong className="tw:block tw:text-headline">
                {money(sum(totals, metrics.经营毛利))}
              </strong>
            </div>
            <Grid columns={2}>
              {(
                ['账期应收', '账期应付', '实际净流入', '核销损失'] as const
              ).map((k) => (
                <div key={k}>
                  {k}
                  <strong className="tw:block tw:text-section-title">
                    {money(sum(totals, metrics[k]))}
                  </strong>
                </div>
              ))}
            </Grid>
          </>
        )}
        <Flex align="center" justify="space-between" gap="sm" wrap>
          <h2>
            {ready ? '月结核对一致' : '待核对'} · {totals.length}/
            {apartments.length} 栋
          </h2>
          <Button
            appearance="link"
            disabled={!ready || !allowed || exporting.isPending}
            onClick={() => exporting.mutate()}
          >
            导出月报
          </Button>
        </Flex>
        {!allowed && <small>所选公寓未全部授权导出</small>}
        {exporting.error && (
          <Notice
            message="数据或权限可能已变化，未导出，请刷新核对"
            retry={refresh}
          />
        )}
        {ready && (
          <div
            className={clsx(
              'tw:grid tw:grid-cols-[repeat(auto-fit,minmax(min(var(--ledger-column-min),100%),1fr))]',
              'tw:gap-card-gap',
            )}
          >
            {Object.entries(metrics)
              .filter(
                ([key]) =>
                  ![
                    '经营毛利',
                    '账期应收',
                    '账期应付',
                    '实际净流入',
                    '核销损失',
                  ].includes(key),
              )
              .map(([name, read]) => {
                const value = sum(totals, read);
                return (
                  <div key={name}>
                    {name}
                    <strong className="tw:block tw:text-amount tw:tabular-nums tw:mt-xs">
                      {value == null ? '缺失' : money(value)}
                    </strong>
                  </div>
                );
              })}
          </div>
        )}
        <small>
          到期按交租日，经营收付按上海实际发生月，退款与冲正记负数。押金单列期末余额，毛利按费用归属期计算。
        </small>
      </section>
      <Flex wrap gap="sm">
        {['成本与支出', '现金流水', '历史月报'].map((k, i) => (
          <Button
            key={k}
            appearance="soft"
            disabled={!ready || exporting.isPending}
            onClick={() => {
              if (i === 2) showPast(true);
              else {
                filter('category', i ? '现金流水' : '到期应付');
                document
                  .getElementById('journal-details')
                  ?.scrollIntoView({ block: 'center' });
              }
            }}
          >
            {k}
          </Button>
        ))}
      </Flex>
      {past && (
        <Drawer title="历史月报" onClose={() => showPast(false)}>
          {history.map((q, i) => (
            <Card
              key={months[i]}
              className="tw:[--card-background:var(--fin)] tw:text-inverse tw:[&_button]:text-inverse"
              stack
            >
              <h3>{months[i]}</h3>
              {q.error ? (
                <Notice
                  error={q.error}
                  busy={q.isFetching}
                  retry={() => void q.refetch()}
                />
              ) : q.data && !q.isFetching ? (
                <>
                  <strong>
                    经营毛利{' '}
                    {money(
                      q.data.reduce((v, r) => v + cents(r.grossProfit), 0) /
                        100,
                    )}
                  </strong>
                  <span>
                    收入{' '}
                    {money(
                      q.data.reduce((v, r) => v + cents(r.receivable), 0) / 100,
                    )}{' '}
                    · 成本{' '}
                    {money(
                      q.data.reduce((v, r) => v + cents(r.payable), 0) / 100,
                    )}
                  </span>
                  <Button
                    appearance="link"
                    onClick={() => {
                      showPast(false);
                      filter('period', months[i]);
                    }}
                  >
                    查看月报
                  </Button>
                </>
              ) : (
                <small>核对中…</small>
              )}
            </Card>
          ))}
        </Drawer>
      )}
      <Grid>
        {totals.map((t) => (
          <Card stack key={t.apartmentId}>
            <h3>{label(t.apartmentId, t.apartmentName)}</h3>
            <strong>
              经营毛利 {money(t.grossProfit)} · 净流入{' '}
              {money(metrics.实际净流入(t))}
            </strong>
            <span>
              到期应收 {money(t.billProgress.receivable)} · 应付{' '}
              {money(t.billProgress.payable)}
            </span>
            <span>
              实收 {money(t.received)} · 实付 {money(t.paid)}
            </span>
            <span>
              空置 {t.vacancyDays ?? '—'} 房天 · 损失{' '}
              {t.vacancyCost == null ? '缺失' : money(t.vacancyCost)}
            </span>
            <Button
              appearance="link"
              onClick={() => filter('apt', apt ? '' : t.apartmentId)}
            >
              {apt ? '返回组合' : '按栋查看'}
            </Button>
          </Card>
        ))}
      </Grid>
      <div id="journal-details" />
      <FormItem label="经营明细">
        <Choice
          label="经营明细"
          value={category}
          disabled={exporting.isPending}
          onChange={(next) => filter('category', next)}
          options={[
            { value: '', label: '全部明细' },
            { value: '现金流水', label: '现金流水' },
            ...Object.keys(columns).map((k) => ({ value: k, label: k })),
          ]}
        />
      </FormItem>
      <Card>
        {entries.slice((page - 1) * 20, page * 20).map((e, i) => (
          <div className={clsx(lineClasses, styles.entry)} key={i}>
            <div>
              <strong className="tw:tabular-nums">
                {e.category} · {money(e.amount)}
              </strong>
              <p>
                {e.day} · {e.name}{' '}
                {e.transactionId && ' · ' + e.transactionId.slice(-8)}
              </p>
            </div>
            {e.sourceId && (
              <Button appearance="link" onClick={() => open(e)}>
                查看原单
              </Button>
            )}
          </div>
        ))}
      </Card>
      <Pager page={page} onPageChange={go} total={entries.length} />
      {entry && (
        <Drawer
          title={entry.name + ' · ' + entry.category}
          onClose={() => open(undefined)}
        >
          <strong>
            {entry.day} · {money(entry.amount)}
          </strong>
          <small>流水或单据 {entry.transactionId}</small>
          <Source entry={entry} />
        </Drawer>
      )}
    </Flex>
  );
}
