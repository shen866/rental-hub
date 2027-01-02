import { useAccountAccessControllerSelf } from '@rental-hub/api-client';
import { SystemSwitch } from '@rental-hub/frontend/SystemSwitch';
import { clsx } from 'clsx';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { MeterPicker } from '../pages/meter-readings/MeterPicker';
import {
  Link,
  useLocation,
  useNavigate,
  useOutletContext,
} from 'react-router-dom';
import { useDirectoryReturn } from '../hooks/useDirectoryReturn';
import { useEntry } from '../auth/entry';
import { surfaceClasses } from '@rental-hub/ui/styles';
import { Button, Empty, Icon, SearchField, StickyGroup } from '@rental-hub/ui';
import { directorySections } from './directoryItems';

export type DirectoryPosition = { keyword: string; scrollTop: number };
export type DirectoryNavigation = {
  position?: DirectoryPosition;
  remember: (position: DirectoryPosition) => void;
};

/** 按业务模块分组，只暴露已有真实办理流程的操作。 */
export default function Directory() {
  const access = useAccountAccessControllerSelf({
    request: { cache: 'no-store' },
  });
  const page = useOutletContext<{ directory?: DirectoryNavigation }>();
  const source = page?.directory;
  const returnToDirectory = useDirectoryReturn();
  const root = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const open = useEntry();
  const position = source?.position;
  const [keyword, setKeyword] = useState(position?.keyword ?? '');
  const scroller = () =>
    root.current?.closest<HTMLElement>('[data-page-scroll]');
  useLayoutEffect(() => {
    const top = position?.scrollTop;
    if (top) {
      const frame = requestAnimationFrame(() => scroller()?.scrollTo(0, top));
      return () => cancelAnimationFrame(frame);
    }
  }, [position?.scrollTop]);
  const sections = directorySections(keyword);
  const reading =
    location.pathname === '/all' &&
    new URLSearchParams(location.search).get('view') === 'read';
  function closeReading() {
    if (returnToDirectory) returnToDirectory();
    else void navigate('/all', { replace: true });
  }
  return (
    <div ref={root} className="tw:flex tw:flex-col">
      {reading && <MeterPicker close={closeReading} />}
      <div className="tw:flex tw:items-center tw:gap-sm">
        <div className="tw:min-w-0 tw:flex-1">
          <SearchField
            aria-label="搜索功能"
            placeholder="搜索功能或分类"
            value={keyword}
            onChange={setKeyword}
          />
        </div>
        {!access.error && !!access.data?.data.grants?.length && (
          <SystemSwitch current="client" root={import.meta.env.BASE_URL} />
        )}
      </div>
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
          sticky={false}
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
              const task =
                target.includes('?view=') || target.includes('?item=');
              const remember = () =>
                source?.remember({
                  keyword,
                  scrollTop: scroller()?.scrollTop ?? 0,
                });
              const handleSelect =
                target === 'team' || target === 'scope'
                  ? () => {
                      remember();
                      open(target);
                    }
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
                  state={task ? { fromDirectory: true } : undefined}
                  onClick={(event) => {
                    if (
                      !event.metaKey &&
                      !event.ctrlKey &&
                      !event.shiftKey &&
                      !event.altKey
                    )
                      remember();
                  }}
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
