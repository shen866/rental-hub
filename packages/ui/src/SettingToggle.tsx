import { useId, type ComponentProps } from 'react';
import { Toggle } from './Toggle';

export function SettingToggle({
  description,
  ...props
}: Omit<ComponentProps<typeof Toggle>, 'className' | 'describedBy'> & {
  description: string;
}) {
  const id = useId();
  return (
    <div>
      <Toggle
        {...props}
        describedBy={id}
        className="tw:flex tw:w-full tw:flex-row-reverse tw:justify-between tw:text-left"
      />
      <small id={id} className="tw:block tw:text-secondary">
        {description}
      </small>
    </div>
  );
}
