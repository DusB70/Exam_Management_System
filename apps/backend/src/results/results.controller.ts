import {
  Controller,
  Get,
  Res,
  Patch,
  Post,
  Param,
  Body,
  ParseIntPipe,
  Query,
  Sse,
} from '@nestjs/common';
import { ResultsService } from './results.service';
import { ResultsUpdatesService } from './results-updates.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { UserRole } from '@ems/shared';
import { Response } from 'express';

@Controller('results')
export class ResultsController {
  constructor(
    private readonly resultsService: ResultsService,
    private readonly resultsUpdates: ResultsUpdatesService,
  ) {}

  @Get('my-report')
  @Roles(UserRole.STUDENT)
  async getMyReport(@GetUser('id') studentUserId: number) {
    const report = await this.resultsService.getStudentReportCard(studentUserId);
    return {
      success: true,
      message: 'Student academic report retrieved successfully',
      data: report,
    };
  }

  @Sse('my-report/events')
  @Roles(UserRole.STUDENT)
  watchMyReport(@GetUser('id') studentUserId: number) {
    return this.resultsUpdates.watchStudentReport(studentUserId);
  }

  @Get('my-report/pdf')
  @Roles(UserRole.STUDENT)
  async getMyReportPdf(@GetUser('id') studentUserId: number, @Res() res: Response) {
    const buffer = await this.resultsService.generateReportCardPdfBuffer(studentUserId);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename=report_card.pdf',
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  @Get('my-report/excel')
  @Roles(UserRole.STUDENT)
  async getMyReportExcel(
    @GetUser('id') studentUserId: number,
    @Query('semester') semester: string | undefined,
    @Query('type') type: string | undefined,
    @Res() res: Response,
  ) {
    const buffer = await this.resultsService.generateReportCardExcelBuffer(
      studentUserId,
      semester,
      type,
    );
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename=report_card.xlsx',
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  @Patch('grades/:gradeId/withhold')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF)
  async toggleGradeWithheld(
    @Param('gradeId', ParseIntPipe) gradeId: number,
    @GetUser('id') executorId: number,
    @Body('isWithheld') isWithheld?: boolean,
  ) {
    const data = await this.resultsService.toggleGradeResultWithheld(
      gradeId,
      executorId,
      isWithheld,
    );
    return {
      success: true,
      message: `Result withheld status updated to ${data.result_status}`,
      data,
    };
  }

  @Post('violations')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF)
  async recordExamViolation(
    @Body() dto: { studentId: number; academicYear: number; semester: string; reason?: string },
    @GetUser('id') executorUserId: number,
  ) {
    return this.resultsService.recordExamViolation(
      dto.studentId,
      dto.academicYear,
      dto.semester,
      dto.reason,
      executorUserId,
    );
  }
}
