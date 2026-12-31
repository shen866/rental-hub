import { Button, Card, Flex, Icon, Tag } from '../../components/ui';
import { symbolClasses } from '../../components/ui/styles';

type Actions =
  | { kind: 'edit'; edit: () => void }
  | { kind: 'sort'; up?: () => void; down?: () => void };

export function GroupCard({
  name,
  summary,
  active,
  apartments,
  actions,
}: {
  name: string;
  summary: string;
  active: boolean;
  apartments: { apartmentId: string; name: string; address?: string }[];
  actions: Actions;
}) {
  return (
    <Card>
      <Flex align="center" gap="md">
        <span className={symbolClasses}>
          <Icon name="Layers" />
        </span>
        <div className="tw:min-w-0 tw:flex-1">
          <Flex align="center" gap="sm" wrap>
            <h3 className="tw:wrap-anywhere">{name}</h3>
            {active && (
              <Tag tone="info" compact>
                当前组合
              </Tag>
            )}
          </Flex>
          <small className="tw:block tw:mt-xs tw:tabular-nums">{summary}</small>
        </div>
        {actions.kind === 'edit' ? (
          <Button appearance="link" icon="EditS" onClick={actions.edit}>
            编辑
          </Button>
        ) : (
          <Flex gap="xs">
            <Button
              appearance="link"
              size="compact"
              disabled={!actions.up}
              onClick={actions.up}
            >
              上移
            </Button>
            <Button
              appearance="link"
              size="compact"
              disabled={!actions.down}
              onClick={actions.down}
            >
              下移
            </Button>
          </Flex>
        )}
      </Flex>
      {actions.kind === 'edit' && (
        <div className="tw:mt-md tw:pt-md tw:divider-t">
          {apartments.length ? (
            <ol className="tw:grid tw:gap-sm tw:m-0 tw:p-0 tw:list-none">
              {apartments.map((a, i) => (
                <li
                  key={a.apartmentId}
                  className="tw:flex tw:items-baseline tw:gap-sm"
                >
                  <span className="tw:text-secondary tw:text-caption tw:tabular-nums">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <div className="tw:flex tw:flex-1 tw:min-w-0 tw:flex-wrap tw:justify-between tw:items-baseline tw:gap-x-md tw:wrap-anywhere">
                    <span className="tw:text-label tw:font-medium">
                      {a.name}
                    </span>
                    <small>{a.address}</small>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <small>空组合 · 尚未添加公寓</small>
          )}
        </div>
      )}
    </Card>
  );
}
