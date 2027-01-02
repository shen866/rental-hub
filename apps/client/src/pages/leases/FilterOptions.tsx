import { clsx } from 'clsx';
import { Button, FieldStack } from '@rental-hub/ui';
import { toggle } from '../../components/business';

export function FilterOptions({
  title,
  options,
  all = '不限',
  values,
  change,
}: {
  title: string;
  options: string[];
  all?: string;
  values: string[];
  change: (next: string[]) => void;
}) {
  return (
    <FieldStack variant="plain" className="tw:min-w-0">
      <legend className="tw:p-0 tw:mb-sm tw:font-semibold tw:text-body-size">
        {title}
        <small className="tw:font-normal tw:ml-sm tw:text-micro">可多选</small>
      </legend>
      <div className="tw:flex tw:flex-wrap tw:gap-sm">
        {['', ...options].map((v) => (
          <Button
            className={choiceClasses}
            appearance="plain"
            type="button"
            key={v}
            aria-pressed={v ? values.includes(v) : !values.length}
            onClick={() => change(v ? toggle(values, v) : [])}
          >
            {v || all}
          </Button>
        ))}
      </div>
    </FieldStack>
  );
}
const choiceClasses = clsx(
  'tw:aria-[pressed=false]:font-normal tw:aria-[pressed=false]:text-text',
  'tw:text-label tw:wrap-anywhere',
  'tw:bg-surface tw:border tw:border-solid tw:border-divider tw:rounded-control',
  'tw:min-h-10 tw:min-w-12.5 tw:py-1.25 tw:px-3.25',
  'tw:hover:bg-selected',
  'tw:aria-pressed:text-accent tw:aria-pressed:border-accent tw:aria-pressed:bg-selected',
  'tw:aria-pressed:font-semibold',
);
