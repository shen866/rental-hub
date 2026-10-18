import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, Repository } from 'typeorm';
import { Room, RoomStatus } from '../entities/room.entity';
import { RoomLifecycleService } from './room-lifecycle.service';

type RepoMock = {
  findOne: jest.Mock;
  update: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  findOne: jest.fn(),
  update: jest.fn().mockResolvedValue({ affected: 1 }),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve({ id: 'r-new', ...data })),
});

describe('RoomLifecycleService（房间状态唯一写入口）', () => {
  let repo: RepoMock;
  let manager: EntityManager;
  let service: RoomLifecycleService;

  beforeEach(() => {
    repo = createRepoMock();
    manager = {
      getRepository: jest.fn(() => repo),
    } as unknown as EntityManager;
    service = new RoomLifecycleService(repo as unknown as Repository<Room>);
  });

  describe('occupyVacantRoom', () => {
    it('空置房间加锁后置为已租', async () => {
      repo.findOne.mockResolvedValue({ id: 'r1', status: RoomStatus.VACANT });

      await service.occupyVacantRoom(manager, 'r1');

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { id: 'r1' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(repo.update).toHaveBeenCalledWith('r1', {
        status: RoomStatus.OCCUPIED,
      });
    });

    it('非空置房间返回 409 且不写入', async () => {
      repo.findOne.mockResolvedValue({
        id: 'r1',
        status: RoomStatus.OCCUPIED,
      });

      await expect(service.occupyVacantRoom(manager, 'r1')).rejects.toThrow(
        ConflictException,
      );
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('房间不存在时返回 404', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.occupyVacantRoom(manager, 'r9')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  it('releaseRoom：只释放仍为已租的房间', async () => {
    await service.releaseRoom(manager, 'r1');
    expect(repo.update).toHaveBeenCalledWith(
      { id: 'r1', status: RoomStatus.OCCUPIED },
      { status: RoomStatus.VACANT },
    );
  });

  it('restoreOccupiedRoom：只从空置恢复占用，不覆盖维修/自用/新租约', async () => {
    await service.restoreOccupiedRoom(manager, 'r1');
    expect(repo.update).toHaveBeenCalledWith(
      { id: 'r1', status: RoomStatus.VACANT },
      { status: RoomStatus.OCCUPIED },
    );
  });

  it('releaseOccupiedRooms：批量释放只命中已租房间', async () => {
    await service.releaseOccupiedRooms(manager, 'a1');
    expect(repo.update).toHaveBeenCalledWith(
      { apartmentId: 'a1', status: RoomStatus.OCCUPIED },
      { status: RoomStatus.VACANT },
    );
  });

  it('restoreVacantRooms：房东侧作废防御性恢复只命中空置房间', async () => {
    await service.restoreVacantRooms(manager, 'a1');
    expect(repo.update).toHaveBeenCalledWith(
      { apartmentId: 'a1', status: RoomStatus.VACANT },
      { status: RoomStatus.OCCUPIED },
    );
  });

  it('createImportedRoom：新建待补录空置房间，暂不纳入管理', async () => {
    const room = await service.createImportedRoom(manager, {
      apartmentId: 'a1',
      roomNo: '0101',
      layout: '待补录',
      importBatchId: 'b1',
    });

    expect(repo.create).toHaveBeenCalledWith({
      apartmentId: 'a1',
      roomNo: '0101',
      layout: '待补录',
      importBatchId: 'b1',
      status: RoomStatus.VACANT,
      managedAt: null,
    });
    expect(room).toMatchObject({ id: 'r-new', status: RoomStatus.VACANT });
  });

  it('occupyImportedRoom：占用空置房间并写入 managedAt', async () => {
    repo.findOne.mockResolvedValue({ id: 'r1', status: RoomStatus.VACANT });

    await service.occupyImportedRoom(manager, 'r1');

    expect(repo.update).toHaveBeenNthCalledWith(1, 'r1', {
      status: RoomStatus.OCCUPIED,
    });
    expect(repo.update).toHaveBeenNthCalledWith(2, 'r1', {
      managedAt: expect.any(Date),
    });
  });

  describe('saveManualEdit', () => {
    it('已租房间不能直接改为空置', async () => {
      await expect(
        service.saveManualEdit(
          { id: 'r1', status: RoomStatus.OCCUPIED } as Room,
          { status: RoomStatus.VACANT },
        ),
      ).rejects.toThrow(BadRequestException);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('其他字段与状态在同一次更新中写入', async () => {
      await service.saveManualEdit(
        { id: 'r1', status: RoomStatus.VACANT } as Room,
        { layout: '两室一厅', status: RoomStatus.MAINTENANCE },
      );
      expect(repo.update).toHaveBeenCalledWith('r1', {
        layout: '两室一厅',
        status: RoomStatus.MAINTENANCE,
      });
    });
  });
});
