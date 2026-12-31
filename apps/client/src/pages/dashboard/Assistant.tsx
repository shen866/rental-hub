import { assistantGuide, destinations } from './assistantGuide';
import { read } from '../../lib/read';
import { clsx } from 'clsx';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useAuthControllerGetProfile } from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { money } from '../../lib/money';
import {
  Button,
  TextInput,
  FormStack,
  Drawer,
  ListRow,
} from '../../components/ui';
import { Notice } from '../../components/business';
const prompts = ['查看待收账款', '查空房', '今日待办'];
const panel = 'tw:bg-surface tw:shadow-assistant-panel';
const topButton = clsx(panel, 'tw:rounded-sheet tw:px-lg');
const eye = clsx(
  'tw:absolute tw:top-[32%]',
  'tw:w-[10%] tw:h-[31%]',
  'tw:bg-machine-face tw:shadow-machine-eye tw:[border-radius:60%/27%]',
  'tw:motion-safe:animate-blink',
);
const cheek = clsx(
  'tw:absolute tw:top-[63%]',
  'tw:w-[14%] tw:h-[8%]',
  'tw:[border-radius:50%] tw:bg-machine-cheek tw:blur-machine-cheek',
);
const machine = (
  <div
    aria-hidden="true"
    className={clsx(
      'tw:absolute tw:aspect-[1.12] tw:left-1/2 tw:top-[49%] tw:-translate-1/2',
      'tw:w-(--machine-size)',
      'tw:perspective-machine',
      'tw:assistant-flat:hidden',
    )}
  >
    <div
      className={clsx(
        'tw:absolute tw:left-0 tw:bottom-[-15%]',
        'tw:w-full tw:h-[12%]',
        'tw:bg-machine-shade tw:blur-machine-shade tw:[border-radius:50%]',
      )}
    />
    <div
      className={clsx(
        'tw:absolute tw:bottom-[-10%] tw:left-[13%]',
        'tw:w-[74%] tw:h-[24%]',
        'tw:[border-radius:13%/32%] tw:bg-machine-foot tw:shadow-machine-foot',
      )}
    />
    <div className="tw:absolute tw:inset-0 tw:[border-radius:12%/14%] tw:bg-machine-shell tw:shadow-machine-shell">
      <div
        className={clsx(
          'tw:absolute tw:overflow-hidden tw:isolate',
          'tw:[inset:7%_7%_21%] tw:[border-radius:10%/13%] tw:bg-machine-glass',
          'tw:shadow-machine-glass',
        )}
      >
        <div className="tw:absolute tw:inset-0 tw:drop-shadow-machine-face">
          <div className={clsx(eye, 'tw:left-[28%]')} />
          <div className={clsx(eye, 'tw:left-[62%]')} />
          <div className={clsx(cheek, 'tw:left-[16%]')} />
          <div className={clsx(cheek, 'tw:left-[70%]')} />
          <svg
            className="tw:absolute tw:w-[17%] tw:left-[41.5%] tw:top-[60%] tw:text-machine-face"
            viewBox="0 0 50 27"
          >
            <path
              d="M6 6Q25 31 44 6"
              fill="none"
              stroke="currentColor"
              strokeWidth="7"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
      <div
        className={clsx(
          'tw:absolute tw:bottom-[8%] tw:left-[10%] tw:aspect-square',
          'tw:h-[3%]',
          'tw:rounded-full tw:bg-machine-led tw:shadow-machine-led',
        )}
      />
      <span
        className={clsx(
          'tw:absolute tw:left-[16%] tw:bottom-[7%]',
          'tw:font-semibold tw:text-[length:calc(var(--machine-size)*0.035)] tw:leading-[1.3]',
          'tw:tracking-machine-label tw:text-machine-label',
          'tw:[font-family:monospace]',
        )}
      >
        XIAOQI
      </span>
      <div className="tw:absolute tw:bottom-[6.5%] tw:right-[9%] tw:w-[24%] tw:h-[6%] tw:flex tw:gap-[6%]">
        {Array.from({ length: 10 }, (_, index) => (
          <i key={index} className="tw:w-[4%] tw:bg-machine-vent" />
        ))}
      </div>
    </div>
  </div>
);

function historyFor(key: string) {
  return (sessionStorage.getItem(key) ?? '')
    .split('|')
    .filter(
      (q) => prompts.includes(q) || destinations.some((d) => d.label === q),
    );
}
/** 历史只保存问题类型。每次提问重新校验经营摘要，不接受写入指令。 */
export default function Assistant() {
  const { scope, selection, can } = useScope(),
    nav = useNavigate();
  const profile = useAuthControllerGetProfile();
  const key =
    'assistant:' +
    JSON.stringify([
      profile.data?.data && profile.data.data.id,
      selection.type,
      selection.id,
      scope.apartments.map((a) => a.membershipId),
    ]);
  const [history, show] = useState(false),
    [question, set] = useState(''),
    [attempt, bump] = useState(0);
  const [guide, recommend] = useState({ label: '全部功能', path: '/all' });
  const todo = question === prompts[2];
  const query = useQuery({
    queryKey: [...scope.queryKey, 'assistant', key, attempt],
    // 房间视图授权不代表账单或租约权限，快捷问题按服务端各项可读范围展示。
    enabled: !question || prompts.includes(question),
    placeholderData: keepPreviousData,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const summary = (
        await scope.workspace.summary({ requireComplete: true }, signal)
      ).data;
      let todayCount = 0;
      if (todo && summary.leaseScopeCount) {
        let cursor: string | undefined;
        do {
          const { data } = await scope.workspace.leases(
            { view: 'URGENT', requireComplete: true, limit: 50, cursor },
            signal,
          );
          todayCount += data.items.filter(
            (row) =>
              row.checkoutDate === data.businessDay ||
              row.endDate === data.businessDay,
          ).length;
          cursor = data.nextCursor;
        } while (cursor);
      }
      return { summary, todayCount };
    },
  });
  const data = query.data?.summary;
  const available = [
    {
      question: prompts[0],
      topic: '待收账款',
      path: '/bills?view=COLLECTIBLE',
      count: data?.billScopeCount,
    },
    {
      question: prompts[1],
      topic: '空房',
      path: '/rooms?view=list&tone=vacant',
      count: data?.roomScopeCount,
    },
    {
      question: prompts[2],
      topic: '今日待办',
      path: '/leases?view=URGENT',
      count: data?.leaseScopeCount,
    },
  ].filter((item) => item.count);
  const topics = available.map((item) => item.topic).join('、');
  const allowed = (permission: string) => {
    if (permission === 'bill:view') return !!data?.billScopeCount;
    if (permission === 'lease:view') return !!data?.leaseScopeCount;
    return scope.apartments.some((a) => can(a.apartmentId, permission));
  };
  const recent = historyFor(key).filter(
    (q) =>
      available.some((item) => item.question === q) ||
      destinations.some((d) => d.label === q && allowed(d.permission)),
  );
  const agent = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (input: string) =>
      (await scope.workspace.ask({ question: input })).data,
    onSuccess(result, input) {
      if (!result.answer) {
        localQuery(input);
        return;
      }
      const target = assistantGuide(input, allowed);
      recommend(target);
      const entry = available.find((item) => item.question === input);
      remember(entry?.question ?? target.label);
    },
  });
  function ask(input: string) {
    if (!input || agent.isPending) return;
    show(false);
    agent.mutate(input);
  }
  function localQuery(input: string) {
    show(false);
    const q = /^(查看)?待收(账款|金额)?$/.test(input)
      ? prompts[0]
      : /^(查|查看)?空(房|置房间)$/.test(input)
        ? prompts[1]
        : /^(今日)?待办$/.test(input)
          ? prompts[2]
          : 'unsupported';
    const target = assistantGuide(input, allowed);
    if (q === 'unsupported') recommend(target);
    set(q);
    bump((n) => n + 1);
    const entry = prompts.includes(q) ? q : target.label;
    remember(entry);
  }
  function remember(entry: string) {
    if (entry !== '全部功能')
      sessionStorage.setItem(
        key,
        [entry, ...historyFor(key).filter((p) => p !== entry)].join('|'),
      );
  }
  const bill = question === prompts[0],
    vacant = question === prompts[1];
  const count = available.find((item) => item.question === question)?.count;
  return (
    <section
      data-page-scroll
      className={clsx(
        'tw:fixed tw:inset-0 tw:z-50',
        'tw:bg-agent tw:[--machine-size:min(65vw,35dvh,var(--machine-limit))]',
        'tw:text-text',
        'tw:assistant-short:[--machine-size:min(52vw,26dvh)]',
      )}
    >
      {machine}
      <div
        className={clsx(
          'tw:p-xl',
          'tw:assistant-short:p-2.25',
          'tw:relative tw:z-3 tw:flex tw:items-center tw:justify-between',
          'tw:text-label',
        )}
      >
        <Button
          appearance="plain"
          className={topButton}
          onClick={() => void nav('/')}
        >
          ‹ 返回
        </Button>
        <b aria-label="小栖 AI"></b>
        <Button
          appearance="plain"
          className={topButton}
          onClick={() => show(true)}
        >
          历史
        </Button>
      </div>
      <div
        className={clsx(
          panel,
          'tw:empty:hidden',
          'tw:absolute tw:bottom-[calc(51%_+_var(--machine-size)*0.51)] tw:left-1/2',
          'tw:-translate-x-1/2 tw:overflow-auto',
          'tw:py-3.5 tw:px-xl tw:max-h-[15dvh] tw:w-max',
          'tw:max-w-[min(90%,var(--assistant-answer-width))]',
          'tw:text-center',
          'tw:rounded-sheet',
          'tw:assistant-short:not-assistant-flat:max-h-[17dvh]',
          'tw:assistant-flat:bottom-[36%] tw:assistant-flat:max-h-[34dvh]',
        )}
        aria-live="polite"
      >
        {agent.isPending ? (
          '正在分析…'
        ) : agent.error ? (
          <Notice error={agent.error} />
        ) : agent.data?.answer ? (
          <>
            <span className="tw:block tw:whitespace-pre-wrap tw:wrap-anywhere">
              {agent.data.answer}
            </span>
            <small className="tw:block tw:mt-xs">
              AI 生成 · {selection.name}
              {agent.data.sources.length > 0 &&
                ' · ' + agent.data.sources.join('、')}
            </small>
            {agent.data.sources.length === 0 && (
              <Button
                appearance="link"
                className="tw:block tw:mx-auto"
                onClick={() => void nav(guide.path)}
              >
                查看{guide.label} ›
              </Button>
            )}
            {available
              .filter((item) => agent.data?.sources.includes(item.topic))
              .map((item) => (
                <Button
                  key={item.topic}
                  appearance="link"
                  className="tw:mx-xs"
                  onClick={() => void nav(item.path)}
                >
                  查看{item.topic} ›
                </Button>
              ))}
          </>
        ) : question === 'unsupported' ? (
          <>
            <span>暂不支持这个问题，可前往业务页面查看。</span>
            <Button
              appearance="link"
              className="tw:block tw:mx-auto"
              onClick={() => void nav(guide.path)}
            >
              查看{guide.label} ›
            </Button>
          </>
        ) : query.error ? (
          <Notice
            error={query.error}
            busy={query.isFetching}
            retry={() => void query.refetch()}
          />
        ) : query.isFetching || query.isPlaceholderData || !data ? (
          '正在查询…'
        ) : !question && topics ? (
          <span>我可以查{topics}</span>
        ) : !question || !count ? (
          question ? (
            '当前组合没有可查看此项的公寓，请核对岗位权限。'
          ) : (
            '当前范围暂无可查询的项目，请核对公寓组合或岗位权限。'
          )
        ) : (
          <>
            <strong>
              {bill
                ? '可收账单 ' +
                  data.collectibleCount +
                  ' 笔 · ' +
                  money(data.collectibleAmount)
                : vacant
                  ? '当前空置 ' + data.vacant + ' 间'
                  : '今日到期或退房 · ' + query.data?.todayCount + ' 份'}
            </strong>
            <small className="tw:block">
              来源 · {todo ? '租约提醒' : '工作台经营摘要'} · {selection.name} ·{' '}
              {count}/{data.scopeCount} 栋 · {data.businessDay}
            </small>
            <Button
              appearance="plain"
              className="tw:block tw:m-auto"
              onClick={() =>
                void nav(
                  bill
                    ? '/bills?view=COLLECTIBLE'
                    : vacant
                      ? '/rooms?view=list&tone=vacant'
                      : '/leases?view=URGENT',
                )
              }
            >
              {todo ? '查看近期到期与退房' : '查看明细'} ›
            </Button>
          </>
        )}
      </div>
      <div
        className={clsx(
          'tw:absolute tw:bottom-[max(--spacing(6.5),env(safe-area-inset-bottom))] tw:left-1/2',
          'tw:-translate-x-1/2',
          'tw:assistant-short:bottom-2.5',
          'tw:w-[min(var(--assistant-footer-width),94%)]',
        )}
      >
        <div className="tw:flex tw:justify-center tw:gap-1.75 tw:flex-wrap tw:assistant-flat:hidden">
          {available.map(({ question: q }) => (
            <Button
              appearance="plain"
              className={clsx(
                panel,
                'tw:rounded-sheet',
                'tw:text-label',
                'tw:px-3.25',
                'tw:assistant-short:text-micro tw:assistant-short:px-sm',
                'tw:max-compact-wide:text-micro tw:max-compact-wide:px-sm',
              )}
              disabled={agent.isPending}
              key={q}
              onClick={() => ask(q)}
            >
              {q}
            </Button>
          ))}
        </div>
        <small className="tw:block tw:text-center tw:mt-xs">
          AI 开启时会发送问题和经营汇总，请勿输入隐私信息
        </small>
        <FormStack
          className={clsx(
            panel,
            'tw:flex tw:items-center tw:mt-3.25 tw:rounded-4xl tw:py-1.75 tw:pr-2.25 tw:pl-3.75',
          )}
          onSubmit={(e) => {
            e.preventDefault();
            ask(read(new FormData(e.currentTarget), 'q'));
            e.currentTarget.reset();
          }}
        >
          <TextInput
            className="tw:flex-1 tw:bg-transparent tw:border-0 tw:text-text tw:[font:inherit]"
            placeholder={
              available.length === prompts.length
                ? '查待收、空房或今日待办'
                : topics
                  ? '查' + topics
                  : '输入问题'
            }
            name="q"
            aria-label="提问"
            required
            maxLength={120}
          />
          <Button
            appearance="plain"
            className="tw:rounded-full tw:w-hit tw:flex-none tw:bg-brand tw:text-inverse"
            type="submit"
            disabled={agent.isPending}
            aria-label="发送"
          >
            ↑
          </Button>
        </FormStack>
      </div>
      {history && (
        <Drawer title="历史" onClose={() => show(false)}>
          {recent.length
            ? recent.map((q) => (
                <ListRow
                  key={q}
                  title={q}
                  description="按当前授权重新查询"
                  onClick={() => {
                    const to = destinations.find(
                      (d) => d.label === q && allowed(d.permission),
                    );
                    if (to) void nav(to.path);
                    else ask(q);
                  }}
                />
              ))
            : '暂无历史'}
        </Drawer>
      )}
    </section>
  );
}
