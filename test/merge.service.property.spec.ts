import * as fc from 'fast-check';
import { MergeService } from '../src/modules/events/services/merge.service';
import { Event, EventStatus } from '../src/modules/events/entities/event.entity';
import { User } from '../src/modules/users/entities/user.entity';

describe('MergeService Property-based Tests', () => {
  let mergeService: MergeService;

  beforeEach(() => {
    mergeService = new MergeService(null as any, null as any, null as any);
  });

  it('should handle random overlapping events', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            start: fc.date({
              min: new Date('2020-01-01'),
              max: new Date('2030-01-01'),
            }),
            duration: fc.integer({ min: 60, max: 600 }),
          }),
          { minLength: 2, maxLength: 10 },
        ),
        (eventSpecs) => {
          const sorted = eventSpecs.sort(
            (a, b) => a.start.getTime() - b.start.getTime(),
          );

          const events: Event[] = [];
          for (const spec of sorted) {
            const start = spec.start;
            const end = new Date(start.getTime() + spec.duration * 60000);
            events.push(createMockEvent(`event-${events.length}`, start, end));
          }

          for (let i = 0; i < events.length; i++) {
            for (let j = i + 1; j < events.length; j++) {
              const overlap1 = mergeService.isOverlapping(events[i], events[j]);
              const overlap2 = mergeService.isOverlapping(events[j], events[i]);
              if (overlap1 !== overlap2) {
                return false;
              }
            }
          }

          return true;
        },
      ),
    );
  });
});

function createMockEvent(id: string, startTime: Date, endTime: Date): Event {
  const mockUser: Partial<User> = {
    id: 'user-1',
    email: 'test@example.com',
    name: 'Test User',
  };

  return {
    id,
    title: `Event ${id}`,
    description: '',
    status: EventStatus.TODO,
    startTime,
    endTime,
    owner: mockUser as User,
    invitees: [],
    mergedFrom: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as Event;
}

