import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatOpenAI } from '@langchain/openai';
import { HumanMessage } from '@langchain/core/messages';
import { CacheService } from './cache.service';
import { Event } from '../../events/entities/event.entity';

@Injectable()
export class AISummarizerService {
  private readonly logger = new Logger(AISummarizerService.name);
  private readonly llm: ChatOpenAI;

  constructor(
    private cacheService: CacheService,
    private configService: ConfigService,
  ) {
    const apiKey = this.configService.get<string>('DEEPSEEK_API_KEY');
    if (!apiKey) {
      throw new Error('DEEPSEEK_API_KEY is required');
    }

    this.llm = new ChatOpenAI({
      modelName: 'deepseek-chat',
      openAIApiKey: apiKey,
      temperature: 0.7,
      maxTokens: 100,
      configuration: {
        baseURL: 'https://api.deepseek.com/v1',
      },
    });
  }

  async summarizeMergedEvent(events: Event[]): Promise<string> {
    const cacheKey = this.cacheService.generateCacheKey(
      'ai-summary',
      ...events.map((e) => e.id).sort(),
    );

    const cached = await this.cacheService.get<string>(cacheKey);
    if (cached) {
      this.logger.debug('Using cached summary');
      return cached;
    }

    const eventTitles = events.map((e) => e.title).join(', ');
    const prompt = `Summarize these ${events.length} overlapping events into a one-line short description: ${eventTitles}. 
Respond with just the summary text, like "Merged team sync from 2 overlapping events: Planning + Demo."`;

    try {
      const response = await this.llm.invoke([
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        new HumanMessage({ content: prompt }),
      ]);
      const content = response.content;
      const summary =
        typeof content === 'string'
          ? content.trim()
          : JSON.stringify(content).trim();

      await this.cacheService.set(cacheKey, summary, 86400);

      return summary;
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error('AI summarization failed', errorMessage);
      return `Merged Event (${events.length} events)`;
    }
  }
}
