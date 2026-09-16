import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../test/utils';
import type { MergedReadingRow } from '../../lib/meter-reading';
import { MeterReadingCorrectModal } from './MeterReadingCorrectModal';

const row: MergedReadingRow = {
  key: '2025-02-01T00:00:00.000Z',
  month: '2025-02-01T00:00:00.000Z',
  waterValue: 130,
  powerValue: 260,
  waterReadingId: 'w1',
  powerReadingId: 'p1',
};

function renderModal(
  overrides: Partial<Parameters<typeof MeterReadingCorrectModal>[0]> = {},
) {
  const onSubmit = vi.fn();
  const onCancel = vi.fn();
  renderWithProviders(
    <MeterReadingCorrectModal
      open
      title="更正读数"
      row={row}
      confirmLoading={false}
      onCancel={onCancel}
      onSubmit={onSubmit}
      {...overrides}
    />,
  );
  return { onSubmit, onCancel };
}

const submitButton = () => screen.getByRole('button', { name: /提交更正/ });

describe('MeterReadingCorrectModal', () => {
  it('展示原读数，未改动时禁用提交', () => {
    renderModal();
    expect(screen.getByText('130')).toBeInTheDocument();
    expect(screen.getByText('260')).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it('改电表读数并填写原因后，只提交该条改动', async () => {
    const { onSubmit } = renderModal();
    const power = screen.getAllByRole('spinbutton')[1];
    await userEvent.clear(power);
    await userEvent.type(power, '1234');
    await userEvent.type(screen.getByLabelText('更正原因'), '末位多录一个 0');
    await userEvent.click(submitButton());

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        [{ readingId: 'p1', value: 1234 }],
        '末位多录一个 0',
      ),
    );
  });

  it('未填更正原因时不提交', async () => {
    const { onSubmit } = renderModal();
    const power = screen.getAllByRole('spinbutton')[1];
    await userEvent.clear(power);
    await userEvent.type(power, '1234');
    await userEvent.click(submitButton());

    await waitFor(() => expect(onSubmit).not.toHaveBeenCalled());
  });

  it('当月缺少一条读数时该输入框禁用', () => {
    renderModal({
      row: { ...row, powerReadingId: undefined, powerValue: undefined },
    });
    expect(screen.getAllByRole('spinbutton')[1]).toBeDisabled();
  });
});
