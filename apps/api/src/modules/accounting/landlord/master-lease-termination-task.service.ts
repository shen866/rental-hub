import { Injectable } from '@nestjs/common';
import {
  TerminationTasksService,
  ForceTerminateMasterLeaseDto,
} from '../../master-leases';
import { MasterLeaseTerminationTaskRunner } from './master-lease-termination-task.runner';
@Injectable()
export class MasterLeaseTerminationTaskService {
  constructor(
    private readonly tasks: TerminationTasksService,
    private readonly runner: MasterLeaseTerminationTaskRunner,
  ) {}
  async create(
    id: string,
    dto: ForceTerminateMasterLeaseDto,
    operatorId: string,
  ) {
    const task = await this.tasks.create(id, dto, operatorId);
    this.runner.kick(task.id);
    return task;
  }
  get(id: string) {
    return this.tasks.get(id);
  }
  getLatestByMasterLease(id: string) {
    return this.tasks.getLatestByMasterLease(id);
  }
  async retry(id: string) {
    await this.tasks.retry(id);
    this.runner.kick(id);
    return this.get(id);
  }
}
