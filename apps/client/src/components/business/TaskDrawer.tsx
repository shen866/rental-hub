import { clsx } from 'clsx';
import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type ComponentProps,
} from 'react';
import { Stepped } from '../ui/formControl';
import { drawerBodyPadding } from '../ui/layoutStyles';
import { Drawer, Steps, type StepDefinition } from '../ui';
import { pickerLayout } from '../../styles/drawerLayouts';
import styles from './TaskDrawer.module.css';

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
      className={clsx(
        className,
        pickerLayout,
        styles.task,
        'tw:h-[var(--progress-height-limit)]',
      )}
      bodyClassName={clsx(
        bodyClassName ?? drawerBodyPadding,
        styles.body,
        'tw:flex-1',
      )}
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
      <Stepped value>
        <DrawerStep.Provider value={setReview}>{children}</DrawerStep.Provider>
      </Stepped>
    </Drawer>
  );
}
