export type StepDefinition = { id: string; label: string };
/** 按业务步骤 ID 保持身份，current 为从零开始的进度。 */
export function Steps({
  items,
  current,
}: {
  items: readonly StepDefinition[];
  current: number;
}) {
  return (
    <ol
      data-drawer-steps=""
      className="tw:list-none tw:m-0 tw:flex tw:flex-none tw:[padding:--spacing(2.5)_var(--panel-x)_--spacing(3.25)] tw:gap-1.5 tw:bg-surface tw:divider-b"
    >
      {items.map(({ id, label }, i) => (
        <li
          key={id}
          className="tw:flex-1 tw:text-secondary tw:text-caption tw:text-center tw:after:[content:''] tw:after:block tw:after:mt-1.75 tw:after:rounded-step tw:after:h-xs tw:after:bg-track tw:data-active:text-accent tw:data-active:font-semibold tw:data-active:after:bg-accent tw:max-compact-wide:text-micro"
          data-active={i <= current || undefined}
          aria-current={current === i ? 'step' : undefined}
        >
          {label}
        </li>
      ))}
    </ol>
  );
}
