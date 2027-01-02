import { useNavigate } from 'react-router-dom';
import { Button } from '@rental-hub/ui';
import { AssistantResult } from './AssistantResult';
import { topics } from './assistantSessions';
import type { AssistantTurnDto } from '@rental-hub/api-client';
import { visitsEnabled } from '../../features';
import { assistantGuide } from './assistantGuide';

export function AssistantMessage({
  turn,
  scopeName,
  available,
  allowed,
}: {
  turn: AssistantTurnDto;
  scopeName: string;
  available: string[];
  allowed: (permission: string) => boolean;
}) {
  const nav = useNavigate();
  const { reply, apartmentId } = turn;
  const cards = reply?.cards ?? [];
  const day = cards.find((c) => c.businessDay)?.businessDay;
  const guide = assistantGuide(turn.input, allowed, visitsEnabled);
  const link = (id: string) => {
    const target = topics.find((t) => t.id === id && available.includes(id));
    return target
      ? () =>
          void nav(
            target.path +
              (apartmentId ? '&apt=' + encodeURIComponent(apartmentId) : ''),
          )
      : undefined;
  };
  return (
    <div className="tw:w-full tw:max-w-(--assistant-answer-width) tw:shrink-0 tw:wrap-anywhere">
      <time
        className="tw:block tw:text-right tw:text-caption tw:text-secondary tw:mb-xs tw:tabular-nums"
        dateTime={turn.createdAt}
      >
        {new Date(turn.createdAt).toLocaleString('zh-CN')}
      </time>
      <div className="tw:ml-auto tw:w-fit tw:max-w-full tw:rounded-sheet tw:bg-brand tw:text-inverse tw:py-sm tw:px-lg tw:mb-sm">
        {turn.input}
      </div>
      <div className="tw:rounded-sheet tw:bg-surface tw:shadow-assistant-panel tw:py-md tw:px-lg">
        {cards.length ? (
          <>
            <header className="tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-sm tw:pb-md">
              <h2 className="tw:text-subtitle tw:font-semibold">
                {cards.length > 1 ? '经营简报' : (reply?.summary ?? '查询结果')}
              </h2>
              <small className="tw:text-secondary tw:tabular-nums">{day}</small>
            </header>
            <div className="tw:divider-b tw:[&>article]:divider-t">
              {cards.map((card) => (
                <AssistantResult
                  key={card.id}
                  card={card}
                  open={link(card.id)}
                />
              ))}
            </div>
            <small className="tw:block tw:text-secondary tw:mt-md">
              {!reply.local
                ? 'AI 生成 · ' + reply.sources.join('、') + ' · '
                : ''}
              {scopeName}
            </small>
            {cards.length > 1 && reply?.summary && (
              <small className="tw:block tw:text-secondary">
                {reply.summary}
              </small>
            )}
          </>
        ) : reply.guide ? (
          <>
            <span>{reply.answer}</span>
            <Button
              appearance="link"
              className="tw:block"
              onClick={() => void nav(guide.path)}
            >
              查看{guide.label} ›
            </Button>
          </>
        ) : (
          <>
            <span className="tw:block tw:whitespace-pre-wrap">
              {reply.answer}
            </span>
            {topics
              .filter(
                (t) =>
                  reply.sources.includes(t.name) && available.includes(t.id),
              )
              .map((t) => (
                <Button appearance="link" key={t.id} onClick={link(t.id)}>
                  查看{t.name} ›
                </Button>
              ))}
          </>
        )}
      </div>
    </div>
  );
}
