import { lazy, Suspense } from 'react';
import type { EChartOption } from './EChart';

const LazyEChart = lazy(() => import('./EChart'));

interface EChartLazyProps {
  option: EChartOption;
  height?: number;
}

/**
 * EChart 的懒加载封装：echarts 体积较大，按需拆分为独立 chunk，
 * 图表进入视图时才加载。fallback 占位保持布局高度避免抖动。
 */
export default function EChartLazy({ option, height = 320 }: EChartLazyProps) {
  return (
    <Suspense fallback={<div style={{ width: '100%', height }} />}>
      <LazyEChart option={option} height={height} />
    </Suspense>
  );
}
