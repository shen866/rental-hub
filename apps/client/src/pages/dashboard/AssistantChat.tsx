import { useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { clsx } from 'clsx';
import { useScope } from '../../auth/useScope';
import {
  Button,
  LoadingState,
  FormStack,
  TextInput,
} from '../../components/ui';
import { Notice } from '../../components/business';
import { read } from '../../lib/read';
import { AssistantMachine } from './AssistantMachine';
import { AssistantHistory } from './AssistantHistory';
import { AssistantMessage } from './AssistantMessage';
import { useAssistantSessions } from './useAssistantSessions';
import { topics } from './assistantSessions';

const panel = 'tw:bg-surface tw:shadow-assistant-panel';
const topButton = clsx(panel, 'tw:rounded-sheet tw:px-md');

export function AssistantChat() {
  const { scope, selection, can } = useScope();
  const nav = useNavigate();
  const location = useLocation();
  const [history, show] = useState(false);
  const { sessions, turns, active, edit, agent, ask, select, records, retry } =
    useAssistantSessions(scope);
  const scroll = useRef<HTMLDivElement>(null);
  const query = useQuery({
    queryKey: [...scope.queryKey, 'assistant', 'summary'],
    gcTime: 0,
    queryFn: async ({ signal }) =>
      (await scope.workspace.summary({ requireComplete: true }, signal)).data,
  });
  const data = query.data;
  const allowed = (permission: string) => {
    if (permission === 'bill:view') return !!data?.billScopeCount;
    if (permission === 'lease:view') return !!data?.leaseScopeCount;
    return scope.apartments.some((a) => can(a.apartmentId, permission));
  };
  const available = topics.filter((t) =>
    t.id === 'receivables'
      ? data?.billScopeCount
      : t.id === 'today'
        ? data?.leaseScopeCount
        : data?.roomScopeCount,
  );
  const busy = agent.isPending || !records.data || records.isError;
  useLayoutEffect(() => {
    const node = scroll.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [active, turns.length, agent.status]);
  const started = !!turns.length || agent.isPending || agent.isError;
  return (
    <section
      data-page-scroll
      className={clsx(
        'tw:fixed tw:inset-0 tw:z-50 tw:flex tw:flex-col tw:text-text',
        'tw:bg-agent tw:[--machine-size:min(65vw,35dvh,var(--machine-limit))]',
        'tw:assistant-short:[--machine-size:min(52vw,26dvh)]',
      )}
    >
      <div className="tw:p-lg tw:assistant-short:p-sm tw:assistant-flat:py-0 tw:flex tw:items-center tw:justify-between tw:gap-xs tw:text-label">
        <Button
          appearance="plain"
          className={topButton}
          onClick={() => {
            if (location.key === 'default') void nav('/', { replace: true });
            else void nav(-1);
          }}
        >
          ‹ 返回
        </Button>
        <div className="tw:flex tw:items-center tw:gap-sm tw:font-semibold">
          {started && (
            <div className="tw:relative tw:size-hit tw:[--machine-size:calc(var(--hit)*0.85)] tw:assistant-flat:hidden tw:max-sm:hidden">
              <AssistantMachine />
            </div>
          )}
          小栖 AI
        </div>
        <div className="tw:flex tw:gap-xs">
          <Button
            appearance="plain"
            className={topButton}
            disabled={agent.isPending}
            onClick={() => select('')}
          >
            新建会话
          </Button>
          <Button
            appearance="plain"
            className={topButton}
            disabled={agent.isPending}
            onClick={() => {
              edit.reset();
              show(true);
              void records.refetch();
            }}
          >
            历史
          </Button>
        </div>
      </div>
      <div
        ref={scroll}
        className="tw:flex-1 tw:min-h-0 tw:overflow-y-auto tw:flex tw:flex-col tw:items-center tw:px-md tw:py-sm tw:gap-lg"
        aria-live="polite"
      >
        {records.isError ? (
          <Notice error={records.error} retry={() => select(undefined)} />
        ) : query.isError && !started ? (
          <Notice error={query.error} retry={() => void query.refetch()} />
        ) : (!data && !started) || !records.data ? (
          <LoadingState>正在查询…</LoadingState>
        ) : (
          <>
            {query.isError && (
              <Notice
                message="实时摘要暂不可用，以下为已保存的历史记录"
                retry={() => void query.refetch()}
              />
            )}
            {turns.map((turn) => (
              <AssistantMessage
                key={turn.ordinal}
                turn={turn}
                scopeName={
                  scope.apartments.find(
                    (a) => a.apartmentId === turn.apartmentId,
                  )?.name ?? selection.name
                }
                available={available.map((t) => t.id)}
                allowed={allowed}
              />
            ))}
            {agent.isPending ? (
              <LoadingState>正在分析…</LoadingState>
            ) : agent.isError ? (
              <Notice error={agent.error} retry={retry} />
            ) : (
              !started && (
                <>
                  <div
                    className={clsx(
                      panel,
                      'tw:mt-auto tw:rounded-sheet tw:py-md tw:px-lg tw:text-center',
                    )}
                  >
                    {available.length
                      ? '我可以查' + available.map((t) => t.name).join('、')
                      : '当前范围暂无可查询的项目，请核对公寓组合或岗位权限。'}
                  </div>
                  <div className="tw:relative tw:shrink-0 tw:mb-auto tw:w-full tw:h-(--machine-size) tw:assistant-flat:hidden">
                    <AssistantMachine />
                  </div>
                </>
              )
            )}
          </>
        )}
      </div>
      <div className="tw:mx-auto tw:shrink-0 tw:pt-sm tw:pb-[max(--spacing(6.5),env(safe-area-inset-bottom))] tw:assistant-short:pb-2.5 tw:w-[min(var(--assistant-footer-width),94%)]">
        <div className="tw:flex tw:justify-center tw:gap-1.75 tw:flex-wrap">
          {available.map((t) => (
            <Button
              appearance="plain"
              className={clsx(
                panel,
                'tw:rounded-sheet tw:text-label tw:px-3.25',
                'tw:assistant-short:text-micro tw:assistant-short:px-sm tw:max-compact-wide:text-micro tw:max-compact-wide:px-sm',
              )}
              disabled={busy}
              key={t.id}
              onClick={() => ask(t.question)}
            >
              {t.question}
            </Button>
          ))}
        </div>
        <small className="tw:block tw:text-center tw:mt-xs">
          对话将保存到账号。AI
          开启时会发送问题、近期主题和经营汇总，请勿输入隐私信息
        </small>
        <FormStack
          key={active}
          className={clsx(
            panel,
            'tw:flex tw:items-center tw:mt-sm tw:rounded-4xl tw:py-1.75 tw:pr-2.25 tw:pl-3.75',
          )}
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            ask(read(new FormData(e.currentTarget), 'q'));
            e.currentTarget.reset();
          }}
        >
          <TextInput
            className="tw:flex-1 tw:bg-transparent tw:border-0 tw:text-text tw:[font:inherit]"
            placeholder={
              started
                ? '继续追问…'
                : available.length
                  ? '查' + available.map((t) => t.name).join('、')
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
            disabled={busy}
            aria-label="发送"
          >
            ↑
          </Button>
        </FormStack>
      </div>
      {history && (
        <AssistantHistory
          sessions={sessions}
          active={active}
          edit={edit}
          error={records.error}
          loading={records.isPending}
          select={select}
          close={() => show(false)}
        />
      )}
    </section>
  );
}
