import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CacheService } from './services/cache.service';
import { AISummarizerService } from './services/ai-summarizer.service';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [CacheService, AISummarizerService],
  exports: [CacheService, AISummarizerService],
})
export class AIModule {}

