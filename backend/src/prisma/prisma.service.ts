import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from 'src/generated/prisma/client';


/**
 * NestJS wrapper around `PrismaClient`.
 *
 * Implements `OnModuleInit` / `OnModuleDestroy` so the DB connection is
 * opened when the application starts and closed on graceful shutdown —
 * preventing connection leaks in long-running processes.
 *
 * `PrismaModule` declares this service as `@Global`, making it injectable
 * everywhere without re-importing `PrismaModule` in each feature module.
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor () {
    const adapter = new PrismaPg({
      connectionString: process.env.DATABASE_URL as string,
    });

    super({ adapter });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Database connection established');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Database connection closed');
  }
}