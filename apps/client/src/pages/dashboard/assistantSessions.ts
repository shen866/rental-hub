import type {
  AssistantTurnDto,
  OperatingApartmentDto,
} from '@rental-hub/api-client';

export const topics = [
  {
    id: 'receivables',
    name: '待收账款',
    question: '查看待收账款',
    path: '/bills?view=COLLECTIBLE',
    match: /^(查看|查)?待收(账款|金额)?$/,
  },
  {
    id: 'vacancy',
    name: '空房',
    question: '查空房',
    path: '/rooms?view=list&tone=vacant',
    match: /^(查|查看)?空(房|置房间)$/,
  },
  {
    id: 'today',
    name: '今日待办',
    question: '今日待办',
    path: '/leases?view=URGENT',
    match: /^(今日)?待办$/,
  },
] as const;

export function queryTopics(turns: AssistantTurnDto[]) {
  return turns
    .map(({ apartmentId, reply }) => ({
      apartmentId: apartmentId ?? undefined,
      tools:
        reply.cards
          ?.filter((card) => card.status === 'ok')
          .map((card) => card.id) ?? [],
    }))
    .filter((t) => t.tools.length)
    .slice(-5);
}

export function followUp(
  input: string,
  turns: ReturnType<typeof queryTopics>,
  apartments: Pick<OperatingApartmentDto, 'name' | 'apartmentId'>[],
) {
  const previous = turns.filter((t) => t.tools.length).slice(-5);
  const context = previous.map((t) => ({ tools: t.tools }));
  const last = previous.at(-1);
  const matches = apartments.filter((a) => a.name && input.includes(a.name));
  const all = /全部公寓|所有公寓|整个组合|全部楼栋/.test(input);
  const apartmentId =
    matches[0]?.apartmentId ?? (all ? undefined : last?.apartmentId);
  if (
    matches.length > 1 ||
    (all && matches.length) ||
    (apartmentId && !apartments.some((a) => a.apartmentId === apartmentId)) ||
    (!matches.length &&
      !all &&
      /(?:[东西南北]|[A-Za-z0-9一二三四五六七八九十]+)(?:楼|栋)/.test(input))
  )
    return {
      error: '请指定当前组合中唯一的公寓，或输入“全部公寓”再查。',
    } as const;
  const subject = input
    .replace(matches[0]?.name ?? '', '')
    .replace(/全部公寓|所有公寓|整个组合|全部楼栋/g, '')
    .replace(/^(那|其中|再看看|看看)/, '')
    .replace(/[呢吗？?。\s]+$/, '')
    .trim();
  const exact = topics.find((t) => t.match.test(subject));
  const repeat =
    /^(再查一次|重新查询|再查一下|刷新|有多少|还有多少|多少|还有几间|有几间|是多少|还有多少间)?$/.test(
      subject,
    );
  const tool =
    exact?.id ??
    (repeat && last?.tools.length === 1
      ? topics.find((t) => t.id === last.tools[0])?.id
      : undefined);
  return { context, apartmentId, tool };
}
