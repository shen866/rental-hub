import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError, type AssistantSessionDto } from '@rental-hub/api-client';
import type { Scope } from '../../auth/useScope';
import { followUp, queryTopics } from './assistantSessions';

type Question = Parameters<Scope['workspace']['ask']>[0];

/** 标签页只记住正在查看的会话编号，访客设备首次打开时按服务器最近更新时间选择。 */
export function useAssistantSessions(scope: Scope) {
  const key = 'assistant:active:' + JSON.stringify(scope.queryKey);
  const [selected, setSelected] = useState<string | undefined>(
    () => sessionStorage.getItem(key) ?? undefined,
  );
  const records = useQuery({
    queryKey: [...scope.queryKey, 'assistant-history', selected || null],
    queryFn: async ({ signal }) =>
      (
        await scope.workspace.assistantHistory(
          { sessionId: selected || undefined },
          signal,
        )
      ).data,
    gcTime: 0,
    retry: false,
  });
  const sessions = records.data?.sessions ?? [];
  const active = selected ?? records.data?.active;
  const turns = active ? (records.data?.turns ?? []) : [];
  function choose(id: string | undefined) {
    if (id === undefined) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, id);
    setSelected(id);
  }
  const agent = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: (input: Question) => scope.workspace.ask(input),
    async onSuccess(_, input) {
      const id = input.session?.id;
      if (selected === id) await records.refetch();
      else choose(id);
    },
  });
  function select(id: string | undefined) {
    if (agent.isPending) return;
    agent.reset();
    if ((selected || undefined) === (id || undefined)) void records.refetch();
    choose(id);
  }
  const edit = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (
      change: { item: AssistantSessionDto } & (
        { action: 'rename'; title: string } | { action: 'delete' }
      ),
    ) => {
      const { item } = change;
      const target = {
        sessionId: item.id,
        revision: item.revision,
        expectedTitle: item.title,
      };
      if (change.action === 'delete')
        await scope.workspace.deleteAssistantSession(target);
      else
        await scope.workspace.renameAssistantSession({
          ...target,
          title: change.title,
        });
    },
    async onSuccess(_, { item, action }) {
      if (action === 'delete' && item.id === active) {
        select('');
      } else {
        await records.refetch();
      }
    },
    onError(error, { item }) {
      if (error instanceof ApiError && [404, 409].includes(error.status)) {
        if (error.status === 404 && selected === item.id) select(undefined);
        else void records.refetch();
      }
    },
  });
  function ask(question: string) {
    if (!question || agent.isPending || !records.data || records.isError)
      return;
    const plan = followUp(question, queryTopics(turns), scope.apartments);
    const session = {
      id: active || crypto.randomUUID(),
      requestId: crypto.randomUUID(),
      revision: turns.length,
    };
    if ('error' in plan) {
      agent.mutate({ question, session: { ...session, fallback: 'clarify' } });
      return;
    }
    agent.mutate({
      question,
      session: { ...session, fallback: plan.tool },
      apartmentIds: plan.apartmentId ? [plan.apartmentId] : undefined,
      context: plan.context.length ? plan.context : undefined,
    });
  }
  function retry() {
    if (
      agent.error instanceof ApiError &&
      [404, 409].includes(agent.error.status)
    ) {
      select(agent.error.status === 404 ? undefined : active);
    } else if (agent.variables) agent.mutate(agent.variables);
  }
  return { sessions, turns, active, edit, agent, ask, select, records, retry };
}
