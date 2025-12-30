import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, In } from 'typeorm';
import { Event, EventStatus } from '../entities/event.entity';
import { AuditLog } from '../../audit/entities/audit-log.entity';
import { AISummarizerService } from '../../ai/services/ai-summarizer.service';

@Injectable()
export class MergeService {
  private readonly logger = new Logger(MergeService.name);

  constructor(
    @InjectRepository(Event)
    private eventRepository: Repository<Event>,
    private dataSource: DataSource,
    private aiSummarizer: AISummarizerService,
  ) {}

  isOverlapping(event1: Event, event2: Event): boolean {
    return (
      event1.startTime < event2.endTime && event2.startTime < event1.endTime
    );
  }

  async findConflicts(userId: string): Promise<{ events: Event[][] }> {
    const events = await this.eventRepository.find({
      where: { owner: { id: userId } },
      order: { startTime: 'ASC' },
    });

    if (events.length === 0) {
      return { events: [] };
    }

    const parent = new Map<string, string>();
    events.forEach((event) => parent.set(event.id, event.id));

    const find = (id: string): string => {
      if (parent.get(id) === id) return id;
      const root = find(parent.get(id)!);
      parent.set(id, root);
      return root;
    };

    const union = (id1: string, id2: string): void => {
      const root1 = find(id1);
      const root2 = find(id2);
      if (root1 !== root2) {
        parent.set(root1, root2);
      }
    };

    for (let i = 0; i < events.length; i++) {
      for (let j = i + 1; j < events.length; j++) {
        if (this.isOverlapping(events[i], events[j])) {
          union(events[i].id, events[j].id);
        }
      }
    }

    const groupMap = new Map<string, Event[]>();
    events.forEach((event) => {
      const root = find(event.id);
      if (!groupMap.has(root)) {
        groupMap.set(root, []);
      }
      groupMap.get(root)!.push(event);
    });

    const conflictEvents: Event[][] = [];
    groupMap.forEach((group) => {
      if (group.length > 1) {
        conflictEvents.push(group);
      }
    });

    return { events: conflictEvents };
  }

  async mergeAll(userId: string): Promise<{
    userId: string;
    merged: { newEventId: string; mergedFrom: string[] }[];
  }> {
    const conflicts = await this.findConflicts(userId);

    if (conflicts.events.length === 0) {
      return { userId, merged: [] };
    }

    return this.dataSource.transaction(async (manager) => {
      const eventRepo = manager.getRepository(Event);
      const auditLogRepo = manager.getRepository(AuditLog);

      const merged: { newEventId: string; mergedFrom: string[] }[] = [];

      for (const conflictGroup of conflicts.events) {
        const eventIds = conflictGroup.map((e) => e.id);

        const events = await eventRepo.find({
          where: { id: In(eventIds) },
        });

        if (events.length === 0) continue;

        const startTimes = events.map((e) => e.startTime.getTime());
        const endTimes = events.map((e) => e.endTime.getTime());
        const newStartTime = new Date(Math.min(...startTimes));
        const newEndTime = new Date(Math.max(...endTimes));

        const aiSummary = await this.aiSummarizer.summarizeMergedEvent(events);

        const newEvent = await eventRepo.save({
          title: aiSummary,
          description: `Merged from: ${events.map((e) => e.title).join(', ')}`,
          startTime: newStartTime,
          endTime: newEndTime,
          owner: { id: userId },
          mergedFrom: {
            eventIds,
            mergedAt: new Date(),
          },
        });

        await eventRepo.update(
          { id: In(eventIds) },
          { status: EventStatus.CANCELED },
        );

        await auditLogRepo.save({
          action: 'MERGE_EVENTS',
          entityType: 'Event',
          userId,
          newEventId: newEvent.id,
          mergedEventIds: eventIds,
          mergeReason: 'Overlapping events merged',
          metadata: {
            mergedFrom: eventIds,
            newStartTime: newStartTime.toISOString(),
            newEndTime: newEndTime.toISOString(),
          },
        });

        merged.push({
          newEventId: newEvent.id,
          mergedFrom: eventIds,
        });
      }

      return { userId, merged };
    });
  }
}
