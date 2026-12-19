import { IsIn, IsUUID } from 'class-validator';
import { MEDIA_PURPOSES, type MediaPurpose } from './image-processing.js';

export class MediaUploadQueryDto {
  @IsIn(MEDIA_PURPOSES)
  purpose!: MediaPurpose;
}

export class AttachMediaDto {
  @IsUUID()
  assetId!: string;
}
