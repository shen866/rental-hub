import { useState } from 'react';
import { Button, Card, Flex, Icon } from '../../components/ui';

type Apartment = { apartmentId: string; name: string; addressDetail?: string };

export function GroupApartments({
  items,
  ids,
  onChange,
}: {
  items: Apartment[];
  ids: string[];
  onChange: (ids: string[]) => void;
}) {
  const [sorting, setSorting] = useState(false);
  const selected = new Set(ids);
  const available = items.filter((a) => !selected.has(a.apartmentId));
  const byId = new Map(items.map((a) => [a.apartmentId, a]));
  function move(index: number, by: number) {
    const next = [...ids];
    next.splice(index + by, 0, ...next.splice(index, 1));
    onChange(next);
  }
  return (
    <>
      <section>
        <Flex align="center" justify="space-between" className="tw:mb-xs">
          <h3>
            已选公寓{' '}
            <span className="tw:text-accent tw:tabular-nums">{ids.length}</span>
          </h3>
          {ids.length > 1 && (
            <Button
              appearance="link"
              size="compact"
              onClick={() => setSorting(!sorting)}
            >
              {sorting ? '完成排序' : '排序'}
            </Button>
          )}
        </Flex>
        {ids.length ? (
          <Card flush>
            {ids.map((id, i) => {
              const apartment = byId.get(id);
              return (
                <Flex
                  key={id}
                  align="center"
                  gap="md"
                  className="tw:py-md tw:not-first:divider-t"
                >
                  <span className="tw:grid tw:place-items-center tw:size-7 tw:shrink-0 tw:rounded-full tw:bg-selected tw:text-accent tw:font-semibold tw:text-caption tw:tabular-nums">
                    {i + 1}
                  </span>
                  <div className="tw:min-w-0 tw:flex-1 tw:wrap-anywhere">
                    <b>{apartment?.name ?? '不可用公寓'}</b>
                    <small className="tw:block tw:mt-xs">
                      {apartment?.addressDetail}
                    </small>
                  </div>
                  {sorting ? (
                    <Flex gap="xs">
                      {([-1, 1] as const).map((by) => (
                        <Button
                          key={by}
                          appearance="round"
                          label={
                            (by === -1 ? '上移' : '下移') +
                            (apartment?.name ?? '公寓')
                          }
                          icon="Down"
                          className={by === -1 ? 'tw:rotate-180' : undefined}
                          disabled={!ids[i + by]}
                          onClick={() => move(i, by)}
                        />
                      ))}
                    </Flex>
                  ) : (
                    <Button
                      appearance="round"
                      icon="Close"
                      iconSize={16}
                      label={'移除' + (apartment?.name ?? '公寓')}
                      onClick={() => onChange(ids.filter((v) => v !== id))}
                    />
                  )}
                </Flex>
              );
            })}
          </Card>
        ) : (
          <Card>
            <small>还没选择公寓，也可以保存为空组合。</small>
          </Card>
        )}
      </section>
      {!sorting && available.length > 0 && (
        <section>
          <h3 className="tw:mb-sm">可添加公寓</h3>
          <Card flush>
            {available.map((a) => (
              <Button
                key={a.apartmentId}
                appearance="plain"
                className="tw:w-full tw:gap-md tw:py-md tw:px-0 tw:text-left tw:text-inherit tw:font-normal tw:rounded-none tw:not-first:divider-t"
                onClick={() => onChange([...ids, a.apartmentId])}
              >
                <span className="tw:grid tw:place-items-center tw:size-7 tw:text-secondary tw:shrink-0">
                  <Icon name="Building" size={19} />
                </span>
                <span className="tw:min-w-0 tw:flex-1 tw:wrap-anywhere">
                  <b>{a.name}</b>
                  <small className="tw:block tw:mt-xs">{a.addressDetail}</small>
                </span>
                <span className="tw:grid tw:place-items-center tw:size-hit tw:rounded-full tw:shrink-0 tw:bg-selected tw:text-accent">
                  <Icon name="Add" size={19} />
                  <span className="tw:sr-only">添加</span>
                </span>
              </Button>
            ))}
          </Card>
        </section>
      )}
    </>
  );
}
