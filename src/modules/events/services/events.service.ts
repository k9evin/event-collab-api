import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { Event, EventStatus } from '../entities/event.entity';
import { User } from '../../users/entities/user.entity';
import { CreateEventDto } from '../dto/create-event.dto';
import { UpdateEventDto } from '../dto/update-event.dto';

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);

  constructor(
    @InjectRepository(Event)
    private eventRepository: Repository<Event>,
    @InjectRepository(User)
    private userRepository: Repository<User>,
    private dataSource: DataSource,
  ) {}

  async create(createEventDto: CreateEventDto): Promise<Event> {
    // Load owner user
    const owner = await this.userRepository.findOne({
      where: { id: createEventDto.userId },
    });

    if (!owner) {
      throw new NotFoundException(
        `User with ID ${createEventDto.userId} not found`,
      );
    }

    // Load invitees if provided
    let invitees: User[] = [];
    if (createEventDto.invitees && createEventDto.invitees.length > 0) {
      invitees = await this.userRepository.findBy({
        id: In(createEventDto.invitees),
      });
    }

    const event = this.eventRepository.create({
      title: createEventDto.title,
      description: createEventDto.description,
      startTime: new Date(createEventDto.startTime),
      endTime: new Date(createEventDto.endTime),
      status: createEventDto.status || EventStatus.TODO,
      owner,
      invitees,
    });

    return this.eventRepository.save(event);
  }

  async findOne(id: string): Promise<Event> {
    const event = await this.eventRepository.findOne({
      where: { id },
      relations: ['owner', 'invitees'],
    });

    if (!event) {
      throw new NotFoundException(`Event with ID ${id} not found`);
    }

    return event;
  }

  async update(id: string, updateEventDto: UpdateEventDto): Promise<Event> {
    const event = await this.findOne(id);

    Object.assign(event, {
      ...updateEventDto,
      startTime: updateEventDto.startTime
        ? new Date(updateEventDto.startTime)
        : event.startTime,
      endTime: updateEventDto.endTime
        ? new Date(updateEventDto.endTime)
        : event.endTime,
    });

    return this.eventRepository.save(event);
  }

  async remove(id: string): Promise<void> {
    await this.eventRepository.delete(id);
  }

  async batchCreate(events: CreateEventDto[]): Promise<{
    inserted: number;
    elapsedMs: number;
  }> {
    if (events.length === 0) {
      return { inserted: 0, elapsedMs: 0 };
    }

    if (events.length > 500) {
      throw new Error('Maximum 500 events per batch');
    }

    const startTime = Date.now();
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const eventRepo = queryRunner.manager.getRepository(Event);
      const userRepo = queryRunner.manager.getRepository(User);
      let inserted = 0;

      // Process in batches of 100
      const batchSize = 100;

      for (let i = 0; i < events.length; i += batchSize) {
        const batch = events.slice(i, i + batchSize);
        const eventEntities: Event[] = [];

        for (const dto of batch) {
          // Load owner user
          const owner = await userRepo.findOne({
            where: { id: dto.userId },
          });

          if (!owner) {
            throw new NotFoundException(`User with ID ${dto.userId} not found`);
          }

          // Load invitees if provided
          let invitees: User[] = [];
          if (dto.invitees && dto.invitees.length > 0) {
            invitees = await userRepo.findBy({
              id: In(dto.invitees),
            });
          }

          const event = eventRepo.create({
            title: dto.title,
            description: dto.description,
            startTime: new Date(dto.startTime),
            endTime: new Date(dto.endTime),
            status: dto.status || EventStatus.TODO,
            owner,
            invitees,
          });
          eventEntities.push(event);
        }

        await eventRepo.save(eventEntities);
        inserted += eventEntities.length;
      }

      await queryRunner.commitTransaction();

      const elapsedMs = Date.now() - startTime;
      this.logger.log(
        `Batch insert completed: ${inserted} events in ${elapsedMs}ms`,
      );

      if (elapsedMs > 2000) {
        this.logger.warn(`Batch insert exceeded 2s target: ${elapsedMs}ms`);
      }

      return { inserted, elapsedMs };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error('Batch insert failed', error);
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}
