import ResponsiveOverlay, {
  type ResponsiveOverlayProps,
} from './ResponsiveOverlay/ResponsiveOverlay';

/**
 * 手机使用全屏页，桌面使用右侧模态抽屉。
 * 正式路由使用 routePage 并由调用方处理退出。本地任务可通过 afterClose 在退场后清理数据。
 */
export default function FullPageTaskLayout(
  props: ResponsiveOverlayProps & { routePage?: boolean },
) {
  return <ResponsiveOverlay {...props} presentation="task" />;
}
