import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type ComponentProps,
} from 'react';
import { drawerBodyPadding } from '../ui/layoutStyles';
import { Drawer, Steps, type StepDefinition } from '../ui';

const DrawerStep = createContext<
  ((index: number | 'last' | undefined) => void) | null
>(null);
/** 内层表单只在挂载期间覆盖当前步骤。 */
export function useDrawerStep(index?: number | 'last') {
  const set = useContext(DrawerStep);
  useLayoutEffect(() => {
    set?.(index);
    return () => set?.(undefined);
  }, [index, set]);
}
/**
 * 分步任务抽屉。progress 传入步骤和当前进度，抽屉标题区显示 Steps。
 * 内层表单可用 useDrawerStep 临时切换进度，卸载后恢复调用方传入的当前步骤。
 *
 * @example
 * ```tsx
 * <TaskDrawer
 *   title="筛选房源"
 *   progress={{ steps, current: 0 }}
 *   onClose={close}
 * >
 *   {content}
 * </TaskDrawer>
 * ```
 */
export function TaskDrawer({
  progress,
  children,
  className = '',
  bodyClassName,
  ...props
}: Omit<ComponentProps<typeof Drawer>, 'headerExtra' | 'cancelLabel'> & {
  progress?: { steps: StepDefinition[]; current: number };
}) {
  const [review, setReview] = useState<number | 'last'>();
  if (!progress)
    return (
      <Drawer {...props} className={className} bodyClassName={bodyClassName}>
        {children}
      </Drawer>
    );
  return (
    <Drawer
      {...props}
      className={className + ' ' + taskClasses}
      bodyClassName={
        (bodyClassName ?? drawerBodyPadding) + ' ' + taskBodyClasses
      }
      headerExtra={
        <Steps
          items={progress.steps}
          current={
            review === 'last'
              ? progress.steps.length - 1
              : (review ?? progress.current)
          }
        />
      }
    >
      <DrawerStep.Provider value={setReview}>{children}</DrawerStep.Provider>
    </Drawer>
  );
}
const taskClasses =
  'tw:h-[min(var(--progress-height-limit),92dvh)] tw:[--drawer-max-height:92dvh] tw:[&_[data-drawer-picker]]:flex-1 tw:[&_[data-drawer-picker]]:min-h-0 tw:[&_[data-drawer-picker]]:max-h-none tw:[&_[data-drawer-filters]]:bg-page tw:[&_[data-drawer-filters]]:px-(--panel-x)';
const taskBodyClasses =
  'tw:flex-1 tw:has-[>form]:flex tw:has-[>form]:flex-col tw:has-[>form]:*:shrink-0 tw:[&>form:not([hidden])]:flex tw:[&>form]:flex-col tw:[&>form]:grow tw:[&>form>[data-drawer-footer]]:mt-auto tw:has-[>[data-drawer-picker]]:flex tw:has-[>[data-drawer-picker]]:flex-col tw:has-[>[data-drawer-picker]]:p-0';
