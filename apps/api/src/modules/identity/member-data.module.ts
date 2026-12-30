import { Module } from '@nestjs/common';
import { MemberQueryService } from './member-query.service';
@Module({ providers: [MemberQueryService], exports: [MemberQueryService] })
export class MemberDataModule {}
