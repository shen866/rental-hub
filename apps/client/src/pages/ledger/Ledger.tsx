import { RoomReviewLinks } from './RoomReviewLinks';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import {
  Button,
  Disclosure,
  Card,
  Choice,
  Flex,
  FormItem,
  Grid,
  Tag,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { monthLabel, today } from '../../lib/today';
import CashRecovery from '../bills/CashRecovery';
import { JournalPeriod } from './JournalPeriod';
import { columns, metrics, sum } from './journalMetrics';
import { JournalDetails } from './JournalDetails';
import { LedgerBreakdown } from './LedgerBreakdown';
import { LedgerHistory } from './LedgerHistory';
import { useJournals } from './useJournals';

/** 只有所选公寓全部核对通过才展示组合合计；部分失败时仍可定位已核对的公寓。 */
export default function Ledger() {
  const { scope, label, refresh } = useScope();
  const [params, set] = useSearchParams();
  const period = params.get('period') || today().slice(0, 7);
  const apt = params.get('apt') ?? '';
  const category =
    [...Object.keys(columns), '现金流水'].find(
      (k) => k === params.get('category'),
    ) ?? '';
  const [past, showPast] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLElement>(null);
  const {
    apartments,
    missing,
    totals,
    ready,
    complete,
    entries,
    accruals,
    accrualCoverage,
    allowed,
    exporting,
    validPeriod,
  } = useJournals(period, apt, category);
  const busy = exporting.isPending;
  function filter(key: 'period' | 'apt' | 'category', value: string) {
    if (key !== 'category') top.current?.scrollIntoView({ block: 'start' });
    exporting.reset();
    if (value) params.set(key, value);
    else params.delete(key);
    set(params, { replace: true });
  }
  function show(category: string) {
    filter('category', category);
    details.current?.focus({ preventScroll: true });
    details.current?.scrollIntoView({ block: 'start' });
  }
  if (!scope.apartments.length) return <Notice message="暂无经营报表权限" />;
  return (
    <div
      ref={top}
      className="tw:grid tw:grid-cols-1 tw:gap-card-gap tw:max-w-256 tw:mx-auto tw:scroll-mt-20"
    >
      <RoomReviewLinks apt={apt} />
      <small>
        经营现金按实际发生月统计，押金单列。收支流水包含押金。账期应收应付与到期进度按不同日期汇总。
      </small>
      <div className="tw:grid tw:grid-cols-1 tw:min-[380px]:grid-cols-2 tw:gap-md">
        <JournalPeriod
          value={period}
          disabled={busy}
          choose={(month) => filter('period', month)}
        />
        <FormItem label="报表范围">
          <Choice
            label="报表范围"
            value={
              apt ||
              (scope.apartments.length === 1
                ? scope.apartments[0].apartmentId
                : '')
            }
            disabled={
              busy || (scope.apartments.length === 1 && apartments.length === 1)
            }
            onChange={(next) => filter('apt', next)}
            options={[
              ...(scope.apartments.length > 1
                ? [{ value: '', label: '当前组合' }]
                : []),
              ...(apt && !apartments.length
                ? [{ value: apt, label: '原公寓不可用', disabled: true }]
                : []),
              ...scope.apartments.map((a) => ({
                value: a.apartmentId,
                label: label(a.apartmentId, a.name),
              })),
            ]}
          />
        </FormItem>
      </div>
      {apartments.map((member) => (
        <CashRecovery key={member.membershipId} member={member} />
      ))}
      {!validPeriod ? (
        <Notice message="账期无效，请重新选择月份" />
      ) : !apartments.length ? (
        <Notice message="原公寓不可用，请重新选择" />
      ) : (
        <>
          <section className="tw:bg-fin tw:text-inverse tw:rounded-card tw:p-card-pad tw:tabular-nums tw:wrap-anywhere">
            <Flex align="center" justify="space-between" wrap gap="sm">
              <strong>
                {monthLabel(period)} · {totals.length}/{apartments.length} 栋
              </strong>
              <span role="status">
                <Tag
                  tone={
                    ready ? 'success' : missing.length ? 'warning' : 'neutral'
                  }
                >
                  {ready
                    ? '月结核对一致'
                    : missing.length
                      ? '核对未完成'
                      : '核对中…'}
                </Tag>
              </span>
            </Flex>
            {ready && (
              <Grid columns={2} className="tw:mt-lg">
                {(['经营毛利', '实际净流入'] as const).map((k) => (
                  <div
                    key={k}
                    className="tw:last:border-l tw:border-inverse/20 tw:last:pl-md"
                  >
                    <span className="tw:text-label">{k}</span>
                    <strong className="tw:block tw:text-stat tw:max-phone:text-section-title tw:mt-xs">
                      {money(sum(totals, metrics[k]))}
                    </strong>
                  </div>
                ))}
              </Grid>
            )}
          </section>
          {!!missing.length && (
            <Notice
              message={
                '无法完整对账，读取失败或复算不符：' + missing.join('、')
              }
              retry={refresh}
            />
          )}
          <Flex align="center" justify="space-between" gap="sm" wrap>
            <Button
              appearance="link"
              icon="History"
              disabled={busy}
              onClick={() => showPast(true)}
            >
              历史月报
            </Button>
            <Button
              appearance="soft"
              disabled={!ready || !allowed || busy}
              onClick={() => exporting.mutate()}
            >
              {busy ? '正在核对…' : '导出月报'}
            </Button>
          </Flex>
          {!allowed ? (
            <small>所选公寓未全部授权导出</small>
          ) : (
            category && <small>导出包括完整汇总和「{category}」明细。</small>
          )}
          {exporting.error && (
            <Notice
              message="数据或权限可能已变化，未导出，请刷新核对"
              retry={refresh}
            />
          )}
          {past && (
            <LedgerHistory
              period={period}
              apt={apt}
              apartments={apartments}
              close={() => showPast(false)}
              select={(month) => {
                showPast(false);
                filter('period', month);
              }}
            />
          )}
          {ready && (
            <LedgerBreakdown rows={totals} show={show} disabled={busy} />
          )}
          {apt && scope.apartments.length > 1 && (
            <Button
              appearance="link"
              disabled={busy}
              onClick={() => filter('apt', '')}
            >
              返回组合
            </Button>
          )}
          {apartments.length > 1 && !!totals.length && (
            <>
              <h3>{ready ? '分栋核对' : '已核对公寓'}</h3>
              <Grid>
                {totals.map((t) => (
                  <Card
                    as="section"
                    stack
                    key={t.apartmentId}
                    className="tw:tabular-nums tw:wrap-anywhere"
                  >
                    <Flex align="center" justify="space-between" wrap gap="sm">
                      <h3>{label(t.apartmentId, t.apartmentName)}</h3>

                      <Button
                        appearance="link"
                        disabled={busy}
                        onClick={() => filter('apt', t.apartmentId)}
                      >
                        按栋查看
                      </Button>
                    </Flex>
                    <strong>
                      毛利 {money(t.grossProfit)} · 净流入{' '}
                      {money(metrics.实际净流入(t))}
                    </strong>
                    <div className="tw:text-label tw:text-secondary">
                      <p>
                        账期应收 {money(t.receivable)} · 应付 {money(t.payable)}
                      </p>
                      <p>
                        核销损失 {money(t.writeOffLoss)} · 空置{' '}
                        {t.vacancyDays == null
                          ? '暂无数据'
                          : t.vacancyDays + ' 房天'}
                      </p>
                      <p>
                        到期应收 {money(t.billProgress.receivable)} · 应付{' '}
                        {money(t.billProgress.payable)}
                      </p>
                      <p>
                        实收 {money(t.received)} · 实付 {money(t.paid)}
                      </p>
                      <p>
                        空置损失{' '}
                        {t.vacancyCost == null
                          ? '暂无数据'
                          : money(t.vacancyCost)}
                      </p>
                    </div>
                  </Card>
                ))}
              </Grid>
            </>
          )}
          {complete && accrualCoverage.length > 0 && (
            <Disclosure summary="查看账期应收与应付构成">
              <p>明细覆盖 {accrualCoverage.join('、')}。预计额暂未出单。</p>
              <JournalDetails
                key={period + apt}
                entries={accruals}
                disabled={busy}
              />
            </Disclosure>
          )}
          <section
            ref={details}
            tabIndex={-1}
            aria-label="经营明细"
            className="tw:grid tw:grid-cols-1 tw:gap-card-gap tw:scroll-mt-20"
          >
            {complete && (
              <JournalDetails
                key={[apt, period, category].join('/')}
                entries={entries}
                category={category}
                disabled={busy}
                select={(next) => filter('category', next)}
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}
