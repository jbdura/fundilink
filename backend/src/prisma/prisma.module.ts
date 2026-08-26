import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/**
 * `@Global()` makes `PrismaService` available for injection in every
 * module without adding `PrismaModule` to each module's `imports` array.
 *
 * Import this module once in `AppModule` — that's all that's needed.
 */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
