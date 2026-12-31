import { Module } from '@nestjs/common';
import { CardDataModule } from './card-data/card-data.module';

@Module({
  imports: [CardDataModule],
})
export class AppModule {}
