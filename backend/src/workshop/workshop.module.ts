import { Module } from '@nestjs/common';
import { WorkshopRepository } from './workshop.repository';
import { WorkshopService } from './workshop.service';

/**
 * Manages all in-workshop business data:
 * customer orders, daily production logs, and material requests.
 *
 * Imported by `UssdModule` which is the sole entry point for mutations.
 */
@Module({
  providers: [WorkshopRepository, WorkshopService],
  exports: [WorkshopService],
})
export class WorkshopModule {}
