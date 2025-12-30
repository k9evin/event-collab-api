import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam } from '@nestjs/swagger';
import { EventsService } from '../services/events.service';
import { CreateEventDto, UpdateEventDto } from '../dto';
import { Event } from '../entities/event.entity';
import { BatchCreateEventDto } from '../dto/batch-create-event.dto';
import { MergeService } from '../services/merge.service';

@ApiTags('events')
@Controller('events')
export class EventsController {
  constructor(
    private eventsService: EventsService,
    private mergeService: MergeService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create event' })
  @ApiResponse({ status: 201, type: Event })
  async create(@Body() createEventDto: CreateEventDto): Promise<Event> {
    return this.eventsService.create(createEventDto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get event' })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, type: Event })
  async findOne(@Param('id') id: string): Promise<Event> {
    return this.eventsService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update event' })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, type: Event })
  async update(
    @Param('id') id: string,
    @Body() updateEventDto: UpdateEventDto,
  ): Promise<Event> {
    return this.eventsService.update(id, updateEventDto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete event' })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 204 })
  async remove(@Param('id') id: string): Promise<void> {
    return this.eventsService.remove(id);
  }

  @Post('batch')
  @ApiOperation({ summary: 'Batch create events' })
  @ApiResponse({ status: 201 })
  async batchCreate(@Body() batchDto: BatchCreateEventDto): Promise<{
    inserted: number;
    elapsedMs: number;
  }> {
    return this.eventsService.batchCreate(batchDto.events);
  }

  @Get('conflicts/:userId')
  @ApiOperation({ summary: 'Get conflict events' })
  @ApiParam({ name: 'userId' })
  @ApiResponse({ status: 200 })
  async getConflicts(
    @Param('userId') userId: string,
  ): Promise<{ events: Event[][] }> {
    return this.mergeService.findConflicts(userId);
  }

  @Post('merge-all/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Merge all conflict events' })
  @ApiParam({ name: 'userId' })
  @ApiResponse({ status: 200 })
  async mergeAll(@Param('userId') userId: string): Promise<{
    userId: string;
    merged: { newEventId: string; mergedFrom: string[] }[];
  }> {
    return this.mergeService.mergeAll(userId);
  }
}
