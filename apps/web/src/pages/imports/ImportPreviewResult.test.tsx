import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../test/utils';
import { ImportPreviewResult } from './ImportPreviewResult';

const preview = {
  batchId: 'batch',
  totalRows: 3,
  validRows: 1,
  invalidRows: 2,
  errors: [
    {
      row: '租约台账 第3行',
      column: '租金',
      message: '租金错误',
      sheet: '租约台账',
      rowNumber: 3,
      field: 'rentAmount',
      category: '金额',
      leaseRef: 'L001',
    },
    {
      row: '历史账单 第4行',
      message: '关联租约不存在',
      sheet: '历史账单',
      category: '关联',
    },
  ],
  warnings: [],
  stats: {},
  options: { sourceName: '台账', cutoffDate: '2026-09-01', mode: 'INITIAL' },
};
it('错误及依赖行不会禁用其他完整数据的保存入口', () => {
  renderWithProviders(
    <ImportPreviewResult
      preview={preview}
      confirmLoading={false}
      onConfirm={vi.fn()}
      onReset={vi.fn()}
    />,
  );
  expect(
    screen.getByRole('button', { name: '保存可用资料并继续检查' }),
  ).toBeEnabled();
});
it('没有完整数据时不能提交', () => {
  renderWithProviders(
    <ImportPreviewResult
      preview={{ ...preview, validRows: 0 }}
      confirmLoading={false}
      onConfirm={vi.fn()}
      onReset={vi.fn()}
    />,
  );
  expect(
    screen.getByRole('button', { name: '保存可用资料并继续检查' }),
  ).toBeDisabled();
});
