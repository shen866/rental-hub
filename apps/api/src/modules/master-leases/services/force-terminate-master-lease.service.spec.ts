import { TerminationReason } from '../../checkouts';
import { ForceTerminateMasterLeaseService } from './force-terminate-master-lease.service';

describe('ForceTerminateMasterLeaseService', () => {
  function setup(leaseIds: string[]) {
    const masterLease = { id: 'm1', apartmentId: 'a1', status: 'ACTIVE' };
    const dataSource = {
      getRepository: jest.fn().mockReturnValue({
        findOne: jest.fn().mockResolvedValue(masterLease),
      }),
    };
    const leaseQueries = {
      findEffectiveByApartment: jest
        .fn()
        .mockResolvedValue(leaseIds.map((id) => ({ id }))),
    };
    const checkoutService = {
      terminateLease: jest.fn().mockResolvedValue({}),
    };
    const terminateMasterLeaseService = {
      execute: jest.fn().mockResolvedValue({ masterLease }),
    };
    const service = new ForceTerminateMasterLeaseService(
      dataSource as never,
      leaseQueries as never,
      checkoutService as never,
      terminateMasterLeaseService as never,
    );
    return { service, checkoutService, terminateMasterLeaseService };
  }

  it('固定期限内强制清退按协商退租处理，不自动生成违约赔偿', async () => {
    const { service, checkoutService } = setup(['l1']);

    await service.execute('m1', {}, 'u1');

    expect(checkoutService.terminateLease).toHaveBeenCalledWith(
      'l1',
      {
        inspectionNote: '强制清退',
        damageDeduction: 0,
        terminationReason: TerminationReason.MUTUAL,
      },
      'u1',
    );
  });

  it('后续租约退租失败时不再执行拿房合同终止', async () => {
    const { service, checkoutService, terminateMasterLeaseService } = setup([
      'l1',
      'l2',
    ]);
    checkoutService.terminateLease
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('租约资料不完整'));

    await expect(service.execute('m1', {}, 'u1')).rejects.toThrow(
      '租约资料不完整',
    );

    expect(checkoutService.terminateLease).toHaveBeenCalledTimes(2);
    expect(terminateMasterLeaseService.execute).not.toHaveBeenCalled();
  });
});
