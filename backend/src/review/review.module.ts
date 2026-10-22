import { Module } from '@nestjs/common';
import { TestCasesModule } from '../test-cases/test-cases.module';
import { ReviewController } from './review.controller';
import { ReviewService } from './review.service';

@Module({ imports: [TestCasesModule], controllers: [ReviewController], providers: [ReviewService] })
export class ReviewModule {}
