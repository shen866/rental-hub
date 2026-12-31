import type { FlowEntryDto } from '@rental-hub/api-client';
import { clsx } from 'clsx';
import { Button } from '../../components/ui';
import { money } from '../../lib/money';

function flowLabels({ source, kind, title }: FlowEntryDto, apartment: string) {
  const parts = title?.split(' · ') ?? [];
  const join = (...values: string[]) => values.filter(Boolean).join(' · ');
  if (source === 'exit') return { subject: kind, location: apartment };
  if (source === 'expense')
    return {
      subject: join(kind, parts[0]),
      location: join(...parts.slice(1), apartment),
    };

  // 预订快照包含公寓名，历史预订也可能只留下联系人。
  if (source === 'booking') {
    if (parts.length === 1)
      return { subject: join(kind, title), location: apartment };
    if (parts.length >= 3) {
      const snapshot = parts.slice(0, -2).join(' · ');
      const sameApartment =
        apartment === snapshot || apartment.startsWith(snapshot + ' · ');
      return {
        subject: join(kind, parts[parts.length - 1]),
        location: join(
          parts[parts.length - 2],
          sameApartment ? '' : snapshot,
          apartment,
        ),
      };
    }
  }
  return {
    subject: join(kind, ...parts.slice(1)),
    location: join(parts[0], apartment),
  };
}

export function FlowRow({
  apartment,
  row,
  open,
}: {
  apartment: string;
  row: FlowEntryDto;
  open: () => void;
}) {
  const { subject, location } = flowLabels(row, apartment);
  const time = new Date(row.at).toLocaleTimeString('zh-CN', {
    timeZone: 'Asia/Shanghai',
  });
  const income = row.amount > 0;
  return (
    <Button
      appearance="plain"
      className={clsx(
        'tw:w-full tw:flex tw:items-start tw:justify-between tw:gap-2.5',
        'tw:[padding:var(--row-pad)] tw:border-t tw:border-divider tw:first:border-0',
        'tw:text-text tw:text-left tw:font-normal tw:wrap-anywhere',
      )}
      onClick={open}
    >
      <span className="tw:grid tw:min-w-0 tw:flex-1 tw:gap-1">
        <b className="tw:text-control-size tw:max-narrow:text-label">
          {subject}
        </b>
        <small className="tw:tablet:text-label">{location}</small>
      </span>
      <span className="tw:grid tw:max-w-1/2 tw:gap-1 tw:text-right tw:tabular-nums">
        <strong
          className={clsx(
            'tw:text-control-size tw:max-narrow:text-label',
            income ? 'tw:text-income-fg' : 'tw:text-error-fg',
          )}
        >
          {income ? '+' : ''}
          {money(row.amount)}
        </strong>
        <small className="tw:tablet:text-label">
          {row.method} · <time dateTime={row.at}>{time}</time>
        </small>
      </span>
    </Button>
  );
}
