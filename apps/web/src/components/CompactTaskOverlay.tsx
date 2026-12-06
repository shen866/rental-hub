import useDesktopLayout from '../hooks/useDesktopLayout';
import ResponsiveOverlay, {
  type ResponsiveOverlayProps,
} from './ResponsiveOverlay/ResponsiveOverlay';

/**
 * 承载短表单和短任务。手机使用底部 Popup，桌面使用居中 Modal。
 * 内容超出可用高度时切换到长任务布局，并保留表单内容。
 */
export default function CompactTaskOverlay(props: ResponsiveOverlayProps) {
  const desktop = useDesktopLayout();
  return (
    <ResponsiveOverlay
      {...props}
      presentation={desktop ? 'modal' : 'bottom-sheet'}
      overflowPresentation="task"
    />
  );
}
