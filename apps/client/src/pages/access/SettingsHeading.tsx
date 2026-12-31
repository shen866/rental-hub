import { useState, type ReactNode } from 'react';
import { Button, Card, SearchField } from '../../components/ui';

export function SettingsHeading({
  title,
  count,
  search,
  term,
  setTerm,
  create,
  children,
}: {
  title: string;
  count: number;
  search: string;
  term: string;
  setTerm: (v: string) => void;
  create?: string;
  children?: ReactNode;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <div className="tw:flex tw:items-center tw:justify-between tw:gap-sm">
        <h3>
          {title}{' '}
          <span className="tw:text-secondary tw:text-label tw:tabular-nums">
            {count}
          </span>
        </h3>
        {create && (
          <Button
            appearance="link"
            size="compact"
            icon={adding ? 'Close' : 'Add'}
            aria-expanded={adding}
            onClick={() => setAdding(!adding)}
          >
            {adding ? '取消' : create}
          </Button>
        )}
      </div>
      {adding && create && (
        <Card stack>
          <h3>{create}</h3>
          {children}
        </Card>
      )}
      <SearchField
        aria-label={search}
        placeholder={search}
        value={term}
        onChange={setTerm}
      />
    </>
  );
}
