import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Event } from './entities/event.entity';
import { User } from '../users/entities/user.entity';
import { AuditModule } from '../audit/audit.module';
import { EventsService } from './services/events.service';
import { EventsController } from './controllers/events.controller';
import { MergeService } from './services/merge.service';

@Module({
  imports: [TypeOrmModule.forFeature([Event, User]), AuditModule],
  controllers: [EventsController],
  providers: [EventsService, MergeService],
  exports: [TypeOrmModule, EventsService, MergeService],
})
export class EventsModule {}
