import { Icon } from '@rental-hub/ui';

/** 两个系统平级，切换始终进入目标首页，不依赖浏览历史。 */
export function SystemSwitch({
  current,
  root,
}: {
  current: 'client' | 'admin';
  root: string;
}) {
  const client = current === 'client';
  const target = client ? '管理端' : '经营端';
  return (
    <a
      href={client ? root + 'admin/' : root}
      aria-label={'切换到' + target}
      title={'切换到' + target}
      className="tw:inline-flex tw:shrink-0 tw:items-center tw:justify-center tw:gap-xs tw:min-h-10 tw:min-w-9 tw:px-sm tw:max-panel:px-0 tw:rounded-button tw:text-label tw:text-accent tw:hover:bg-selected"
    >
      <Icon name="Swap" size={19} />
      <span className="tw:max-panel:hidden">{target}</span>
    </a>
  );
}
