import { clsx } from 'clsx';
import { useContext, useState, type CSSProperties } from 'react';
import { MeterPicker } from '../pages/meter-readings/MeterPicker';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Entry } from '../auth/entry';
import { surfaceClasses } from '../components/ui/styles';
import {
  Button,
  Empty,
  Icon,
  SearchField,
  StickyGroup,
} from '../components/ui';
import { directorySections } from './directoryItems';

/** 按业务模块分组，只暴露已有真实办理流程的操作。 */
export default function Directory({ onNavigate }: { onNavigate?: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const open = useContext(Entry);
  const [keyword, setKeyword] = useState('');
  const sections = directorySections(keyword);
  const reading =
    location.pathname === '/all' &&
    new URLSearchParams(location.search).get('view') === 'read';
  function closeReading() {
    if ((location.state as { fromDirectory?: boolean } | null)?.fromDirectory)
      void navigate(-1);
    else void navigate('/all', { replace: true });
  }
  return (
    <div className="tw:flex tw:flex-col">
      {reading && <MeterPicker close={closeReading} />}
      <SearchField
        aria-label="搜索功能"
        placeholder="搜索功能或分类"
        value={keyword}
        onChange={setKeyword}
      />
      <div aria-live="polite">
        {!sections.length ? (
          <Empty>没有匹配的功能，请换个关键词</Empty>
        ) : (
          keyword.trim() && (
            <span className="tw:sr-only">
              找到{' '}
              {sections.reduce((sum, section) => sum + section.items.length, 0)}{' '}
              个功能
            </span>
          )
        )}
      </div>
      {sections.map(({ title, tone, items }, index) => (
        <StickyGroup
          sticky={!!onNavigate}
          key={tone}
          style={{ '--module-color': 'var(--' + tone + ')' } as CSSProperties}
          header={<h3 className="tw:m-0 tw:text-body-size">{title}</h3>}
          headingClassName={clsx(
            'tw:z-1',
            index === 0 ? 'tw:mt-0' : 'tw:mt-md',
            'tw:py-1.5 tw:mr-0 tw:mb-1.25 tw:pl-xs',
          )}
        >
          <div
            className={clsx(
              surfaceClasses,
              'tw:grid tw:grid-cols-4 tw:gap-0.5',
              'tw:p-xs',
              'tw:max-handset:py-0.75 tw:max-handset:px-0 tw:max-handset:gap-0',
            )}
          >
            {items.map(([name, icon, target]) => {
              const body = (
                <>
                  <Icon
                    className={clsx(
                      'tw:block',
                      'tw:w-5.75 tw:h-5.75',
                      'tw:[color:light-dark(var(--module-color),color-mix(in_srgb,var(--module-color),white_52%))]',
                    )}
                    name={icon}
                    size={23}
                  />
                  <span className="tw:text-text">{name}</span>
                </>
              );
              const handleSelect =
                target === 'create' ||
                target === 'join' ||
                target === 'team' ||
                target === 'fees'
                  ? () => open(target)
                  : undefined;
              return handleSelect ? (
                <Button
                  appearance="plain"
                  className={directoryItemClasses}
                  key={name}
                  onClick={handleSelect}
                >
                  {body}
                </Button>
              ) : (
                <Link
                  key={name}
                  className={directoryItemClasses}
                  to={target}
                  state={
                    target === '/all?view=read'
                      ? { fromDirectory: true }
                      : undefined
                  }
                  onClick={target === '/all?view=read' ? undefined : onNavigate}
                >
                  {body}
                </Link>
              );
            })}
          </div>
        </StickyGroup>
      ))}
    </div>
  );
}
const directoryItemClasses = clsx(
  'tw:flex tw:flex-col tw:items-center tw:justify-center tw:gap-xs',
  'tw:py-1.25 tw:px-0 tw:min-h-15 tw:min-w-0',
  'tw:rounded-xl',
  'tw:text-caption tw:font-medium tw:text-accent',
  'tw:active:bg-selected',
  'tw:max-handset:text-micro',
  'tw:hover:bg-selected tw:hover:opacity-100',
);
