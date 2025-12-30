/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DataSource } from 'typeorm';
import { User } from '../src/modules/users/entities/user.entity';
import { Event } from '../src/modules/events/entities/event.entity';
import { AISummarizerService } from '../src/modules/ai/services/ai-summarizer.service';

describe('EventsController', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let testUserId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AISummarizerService)
      .useValue({
        summarizeMergedEvent: jest
          .fn()
          .mockResolvedValue('Merged Event Summary'),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();

    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await dataSource.query('DELETE FROM audit_logs');
    await dataSource.query('DELETE FROM event_invitees');
    await dataSource.query('DELETE FROM events');
    await dataSource.query('DELETE FROM users');

    const userRepo = dataSource.getRepository(User);
    const testUser = await userRepo.save({
      name: 'Test User',
      email: 'test@example.com',
    });
    testUserId = testUser.id;
  });

  describe('CRUD operations', () => {
    it('should create an event', async () => {
      const createDto = {
        userId: testUserId,
        title: 'Test Event',
        description: 'Test Description',
        startTime: '2025-01-15T10:00:00Z',
        endTime: '2025-01-15T11:00:00Z',
      };

      const response = await request(app.getHttpServer())
        .post('/events')
        .send(createDto)
        .expect(201);

      expect(response.body.title).toBe(createDto.title);
      expect(response.body.description).toBe(createDto.description);
      expect(response.body.id).toBeDefined();
    });

    it('should get an event by id', async () => {
      const eventRepo = dataSource.getRepository(Event);
      const event = await eventRepo.save({
        title: 'Test Event',
        description: 'Test Description',
        startTime: new Date('2025-01-15T10:00:00Z'),
        endTime: new Date('2025-01-15T11:00:00Z'),
        owner: { id: testUserId },
      });

      const response = await request(app.getHttpServer())
        .get(`/events/${event.id}`)
        .expect(200);

      expect(response.body.id).toBe(event.id);
      expect(response.body.title).toBe('Test Event');
    });

    it('should update an event', async () => {
      const eventRepo = dataSource.getRepository(Event);
      const event = await eventRepo.save({
        title: 'Original Title',
        startTime: new Date('2025-01-15T10:00:00Z'),
        endTime: new Date('2025-01-15T11:00:00Z'),
        owner: { id: testUserId },
      });

      const response = await request(app.getHttpServer())
        .patch(`/events/${event.id}`)
        .send({ title: 'Updated Title' })
        .expect(200);

      expect(response.body.title).toBe('Updated Title');
    });

    it('should delete an event', async () => {
      const eventRepo = dataSource.getRepository(Event);
      const event = await eventRepo.save({
        title: 'To Delete',
        startTime: new Date('2025-01-15T10:00:00Z'),
        endTime: new Date('2025-01-15T11:00:00Z'),
        owner: { id: testUserId },
      });

      await request(app.getHttpServer())
        .delete(`/events/${event.id}`)
        .expect(204);

      const found = await eventRepo.findOne({ where: { id: event.id } });
      expect(found).toBeNull();
    });
  });

  describe('Conflict detection', () => {
    it('should detect overlapping events', async () => {
      const eventRepo = dataSource.getRepository(Event);
      await eventRepo.save([
        {
          title: 'Event 1',
          startTime: new Date('2025-01-15T10:00:00Z'),
          endTime: new Date('2025-01-15T12:00:00Z'),
          owner: { id: testUserId },
        },
        {
          title: 'Event 2',
          startTime: new Date('2025-01-15T11:00:00Z'),
          endTime: new Date('2025-01-15T13:00:00Z'),
          owner: { id: testUserId },
        },
      ]);

      const response = await request(app.getHttpServer())
        .get(`/events/conflicts/${testUserId}`)
        .expect(200);

      expect(response.body.events).toHaveLength(1);
      expect(response.body.events[0]).toHaveLength(2);
    });

    it('should return empty array when no conflicts', async () => {
      const eventRepo = dataSource.getRepository(Event);
      await eventRepo.save([
        {
          title: 'Event 1',
          startTime: new Date('2025-01-15T10:00:00Z'),
          endTime: new Date('2025-01-15T11:00:00Z'),
          owner: { id: testUserId },
        },
        {
          title: 'Event 2',
          startTime: new Date('2025-01-15T12:00:00Z'),
          endTime: new Date('2025-01-15T13:00:00Z'),
          owner: { id: testUserId },
        },
      ]);

      const response = await request(app.getHttpServer())
        .get(`/events/conflicts/${testUserId}`)
        .expect(200);

      expect(response.body.events).toHaveLength(0);
    });
  });

  describe('Merge operations', () => {
    it('should merge overlapping events', async () => {
      const eventRepo = dataSource.getRepository(Event);
      await eventRepo.save([
        {
          title: 'Event 1',
          startTime: new Date('2025-01-15T10:00:00Z'),
          endTime: new Date('2025-01-15T12:00:00Z'),
          owner: { id: testUserId },
        },
        {
          title: 'Event 2',
          startTime: new Date('2025-01-15T11:00:00Z'),
          endTime: new Date('2025-01-15T13:00:00Z'),
          owner: { id: testUserId },
        },
      ]);

      const response = await request(app.getHttpServer())
        .post(`/events/merge-all/${testUserId}`)
        .expect(200);

      expect(response.body.userId).toBe(testUserId);
      expect(response.body.merged).toHaveLength(1);
      expect(response.body.merged[0].mergedFrom).toHaveLength(2);

      const auditLogs = await dataSource.query(
        'SELECT * FROM audit_logs WHERE "userId" = $1',
        [testUserId],
      );
      expect(auditLogs).toHaveLength(1);
    });
  });

  describe('Batch operations', () => {
    it('should batch create events', async () => {
      const events = Array.from({ length: 50 }, (_, i) => ({
        userId: testUserId,
        title: `Batch Event ${i}`,
        startTime: `2025-01-15T${String(10 + (i % 12)).padStart(2, '0')}:00:00Z`,
        endTime: `2025-01-15T${String(11 + (i % 12)).padStart(2, '0')}:00:00Z`,
      }));

      const startTime = Date.now();
      const response = await request(app.getHttpServer())
        .post('/events/batch')
        .send({ events })
        .expect(201);

      const duration = Date.now() - startTime;
      expect(response.body.inserted).toBe(50);
      expect(response.body.elapsedMs).toBeLessThan(2000);
      expect(duration).toBeLessThan(2000);
    });

    it('should reject batch with more than 500 events', async () => {
      const events = Array.from({ length: 501 }, (_, i) => ({
        userId: testUserId,
        title: `Batch Event ${i}`,
        startTime: '2025-01-15T10:00:00Z',
        endTime: '2025-01-15T11:00:00Z',
      }));

      await request(app.getHttpServer())
        .post('/events/batch')
        .send({ events })
        .expect(400);
    });
  });
});
