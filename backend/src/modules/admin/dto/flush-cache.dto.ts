import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class FlushCacheDto {
  @IsString()
  @IsNotEmpty({ message: 'keyPattern is required' })
  @MaxLength(100)
  keyPattern: string;
}
