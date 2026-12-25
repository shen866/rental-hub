import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import { decodeMultipartFileName } from '../../../common/utils/file-name.util';

export type WorkbookUpload = { buffer: Buffer; filename: string };

@Injectable()
export class WorkbookUploadPipe implements PipeTransform<
  Express.Multer.File | undefined,
  WorkbookUpload
> {
  transform(file?: Express.Multer.File) {
    if (!file?.buffer) throw new BadRequestException('请选择 Excel 文件');
    return {
      buffer: file.buffer,
      filename: decodeMultipartFileName(file.originalname),
    };
  }
}
