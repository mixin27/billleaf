import { Module } from "@nestjs/common"

import { FilesService } from "./files.service.js"
import { ScannedFiles } from "./scanned-files.service.js"

@Module({
  providers: [FilesService, ScannedFiles],
  exports: [FilesService, ScannedFiles],
})
export class FilesModule {}
