import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test/utils';
import ConfirmButton from './ConfirmButton';

function setup(onConfirm: () => void | Promise<unknown> = () => undefined) {
  renderWithProviders(
    <ConfirmButton title="确认删除？" onConfirm={onConfirm}>
      删除
    </ConfirmButton>,
  );
  return screen.getByRole('button', { name: '删除' });
}

describe('ConfirmButton', () => {
  it('点击确认后触发 onConfirm 一次', async () => {
    const onConfirm = vi.fn();
    const trigger = setup(onConfirm);
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole('button', { name: '确认' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('onConfirm 未返回前重复点击确认只触发一次，且触发按钮 loading', async () => {
    let resolve!: () => void;
    const pending = new Promise<void>((r) => {
      resolve = r;
    });
    const onConfirm = vi.fn(() => pending);
    const trigger = setup(onConfirm);

    await userEvent.click(trigger);
    const okButton = screen.getByRole('button', { name: '确认' });
    await userEvent.click(okButton);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveClass('ant-btn-loading');

    fireEvent.click(okButton);
    expect(onConfirm).toHaveBeenCalledTimes(1);

    resolve();
    await waitFor(() => expect(trigger).not.toHaveClass('ant-btn-loading'));
  });
});
