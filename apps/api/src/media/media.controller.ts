import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CurrentUser,
  MultipartUpload,
  type AuthRequest,
  type AuthState,
} from '../auth/auth-state.js';
import { RawResponse } from '../common/response.js';
import { AttachMediaDto, MediaUploadQueryDto } from './dto.js';
import { MediaService, type UploadedFile as UploadedImage } from './media.service.js';

@ApiTags('Media')
@Controller()
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('media')
  @MultipartUpload()
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload an image; it stays unattached until used' })
  upload(
    @CurrentUser() user: AuthState,
    @Query() query: MediaUploadQueryDto,
    @UploadedFile() file: UploadedImage | undefined,
  ) {
    return this.media.upload(user, query.purpose, file);
  }

  @Get('media/:id')
  @RawResponse()
  @ApiOperation({ summary: 'Read a private image the current user may see' })
  async read(
    @CurrentUser() user: AuthState,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const image = await this.media.read(user, id);
    response.setHeader('Cache-Control', 'private, max-age=86400');
    response.setHeader('Content-Disposition', 'inline');
    return new StreamableFile(image.body, { type: image.mimeType, length: image.body.length });
  }

  @Delete('media/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Discard your own upload that nothing uses, e.g. a replaced staged photo' })
  async discard(@CurrentUser() user: AuthState, @Param('id', ParseUUIDPipe) id: string) {
    await this.media.discardOwnUpload(user, id);
  }

  @Put('auth/me/avatar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Use an uploaded image as the account photo' })
  setAvatar(
    @CurrentUser() user: AuthState,
    @Body() body: AttachMediaDto,
    @Req() request: AuthRequest,
  ) {
    return this.media.setUserAvatar(user, body.assetId, request.requestId);
  }

  @Delete('auth/me/avatar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove the account photo' })
  removeAvatar(@CurrentUser() user: AuthState, @Req() request: AuthRequest) {
    return this.media.setUserAvatar(user, null, request.requestId);
  }
}
