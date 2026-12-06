import useDesktopLayout from '../hooks/useDesktopLayout';
import ResponsiveOverlay, {
  type ResponsiveOverlayProps,
} from './ResponsiveOverlay/ResponsiveOverlay';

/**
 * 默认在手机全屏展示记录，桌面使用可与来源列表一同操作的右侧面板。
 * 内容较短时传入 compact，手机使用 Dialog，桌面使用 Modal。空间不足时切换到长详情布局。
 */
export default function RecordDetailOverlay({
  compact = false,
  ...props
}: ResponsiveOverlayProps & { compact?: boolean }) {
  const desktop = useDesktopLayout();
  const expandedPresentation = desktop ? 'side-panel' : 'detail-page';

  return compact ? (
    <ResponsiveOverlay
      {...props}
      presentation={desktop ? 'modal' : 'dialog'}
      overflowPresentation={expandedPresentation}
    />
  ) : (
    <ResponsiveOverlay {...props} presentation={expandedPresentation} />
  );
}
