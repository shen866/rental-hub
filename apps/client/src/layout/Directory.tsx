import { clsx } from 'clsx';
import { useContext, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Entry } from '../auth/entry';
import { surfaceClasses } from '../components/ui/styles';
import { Button, Icon } from '../components/ui';
import { groups } from './directoryItems';
import styles from './Directory.module.css';

/** 按业务模块分组，只暴露已有真实办理流程的操作。 */
export default function Directory({ onNavigate }: { onNavigate?: () => void }) {
  const open = useContext(Entry);
  return (
    <div className="tw:flex tw:flex-col">
      {groups.map(([title, tone, items], index) => (
        <section
          key={tone}
          className="tw:contents"
          style={{ '--module-color': 'var(--' + tone + ')' } as CSSProperties}
        >
          <h3
            className={clsx(
              styles.heading,
              index === 0 ? 'tw:mt-0' : 'tw:mt-md',
              'tw:py-1.5 tw:mr-0 tw:mb-1.25 tw:pl-xs',
              'tw:text-body-size',
            )}
          >
            {title}
          </h3>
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
                target === 'create' || target === 'join' || target === 'team'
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
                  to={target ?? '/'}
                  onClick={onNavigate}
                >
                  {body}
                </Link>
              );
            })}
          </div>
        </section>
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
