import { Module } from '@nestjs/common';
import { TestManagementModule } from '../test-management/test-management.module';
import { ReviewController } from './review.controller';
import { ReviewService } from './review.service';

@Module({ imports: [TestManagementModule], controllers: [ReviewController], providers: [ReviewService] })
export class ReviewModule {}
