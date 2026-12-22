export const surfaceClasses =
  'tw:min-w-0 tw:border-0 tw:bg-[var(--card-background,var(--surface))] tw:shadow-card tw:rounded-card';
export const cardClasses = ' ' + surfaceClasses + ' tw:p-card-pad';
export const rowClasses = 'tw:flex tw:items-center tw:justify-between';
export const betweenClasses = rowClasses + ' tw:gap-md';
export const actionRowClasses =
  'tw:flex tw:gap-sm tw:flex-wrap tw:[&_button]:px-2.5 tw:[&_button]:bg-page';
export const stackLayoutClasses =
  'tw:grid tw:grid-cols-1 tw:content-start tw:[main_&>*]:min-w-0 tw:[&[hidden]]:hidden';
export const stackClasses = stackLayoutClasses + ' tw:gap-card-gap';
export const lineClasses =
  ' ' + rowClasses + ' tw:[main_&]:flex-wrap tw:gap-sm';
export const summaryClasses =
  'tw:[main_&]:cursor-pointer tw:[main_&]:py-2.5 tw:[main_&]:font-semibold tw:[main_details[open]>&]:text-accent tw:[main_details[open]>&]:mb-sm';

export const drawerBodyPadding =
  'tw:pt-(--panel-gap) tw:px-(--panel-x) tw:pb-[max(var(--lg),env(safe-area-inset-bottom))]';
export const drawerFooterClasses =
  'tw:flex-none tw:bg-surface tw:divider-t tw:p-[var(--bar-y)_var(--panel-x)_var(--bar-bottom)] tw:[&_[data-primary]]:m-0 tw:[&_[data-primary]]:w-full tw:[&_[data-primary]]:min-h-submit tw:[&_[role=alert]]:mt-0 tw:[&_[role=alert]]:mx-0 tw:[&_[role=alert]]:mb-sm';
export const formFooterClasses =
  drawerFooterClasses +
  ' tw:sticky tw:bottom-0 tw:z-2 tw:-mx-(--panel-x) tw:-mb-(--panel-gap)';
