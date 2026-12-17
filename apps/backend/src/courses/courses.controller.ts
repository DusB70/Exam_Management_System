import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Patch,
  Body,
  Param,
  Query,
  ParseIntPipe,
} from '@nestjs/common';
import { CoursesService } from './courses.service';
import {
  CreateCourseDto,
  UpdateCourseDto,
  AssignLecturerDto,
  AssignMarkersDto,
  SetCourseLecturerDto,
  SetCourseInChargeDto,
} from './dtos/courses.dto';
import {
  CreatePeriodDto,
  UpdatePeriodStatusDto,
  UpdatePeriodEndDateDto,
} from './dtos/registration-periods.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { UserRole } from '@ems/shared';

@Controller('courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get()
  async getAll(
    @Query('page') page = '1',
    @Query('limit') limit = '10',
    @Query('search') search?: string,
    @Query('departmentId') departmentId?: string,
    @Query('semester') semester?: string,
    @Query('academicYear') academicYear?: string,
    @Query('degreeId') degreeId?: string,
    @Query('specializationId') specializationId?: string,
    @Query('status') status?: string,
  ) {
    const parsedPage = parseInt(page, 10) || 1;
    const parsedLimit = parseInt(limit, 10) || 10;
    const parsedDeptId = departmentId ? parseInt(departmentId, 10) : undefined;
    const parsedSemester = semester || undefined;
    const parsedYear = academicYear ? parseInt(academicYear, 10) : undefined;
    const parsedDegreeId = degreeId ? parseInt(degreeId, 10) : undefined;
    const parsedSpecId = specializationId ? parseInt(specializationId, 10) : undefined;
    const parsedStatus = status || undefined;

    const data = await this.coursesService.findAll(
      parsedPage,
      parsedLimit,
      search,
      parsedDeptId,
      parsedSemester,
      parsedYear,
      parsedDegreeId,
      parsedSpecId,
      parsedStatus,
    );

    return {
      success: true,
      message: 'Courses retrieved successfully',
      data,
    };
  }

  // ==========================================
  // REGISTRATION PERIODS
  // ==========================================

  @Get('periods')
  async getAllPeriods() {
    const periods = await this.coursesService.findAllPeriods();
    return {
      success: true,
      message: 'Registration periods retrieved successfully',
      data: periods,
    };
  }

  @Post('periods')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF)
  async createPeriod(@Body() dto: CreatePeriodDto, @GetUser('id') executorId: number) {
    const period = await this.coursesService.createPeriod(dto, executorId);
    return {
      success: true,
      message: 'Registration period created successfully',
      data: period,
    };
  }

  @Patch('periods/:id/status')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF)
  async updatePeriodStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePeriodStatusDto,
    @GetUser('id') executorId: number,
  ) {
    const period = await this.coursesService.updatePeriodStatus(id, dto.status, executorId);
    return {
      success: true,
      message: `Registration period status updated to ${dto.status}`,
      data: period,
    };
  }

  @Patch('periods/:id/end-date')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF)
  async updatePeriodEndDate(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePeriodEndDateDto,
    @GetUser('id') executorId: number,
  ) {
    const period = await this.coursesService.updatePeriodEndDate(id, dto.endDate, executorId);
    return {
      success: true,
      message: 'Registration period end date updated successfully',
      data: period,
    };
  }

  @Delete('periods/:id')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF)
  async deletePeriod(@Param('id', ParseIntPipe) id: number, @GetUser('id') executorId: number) {
    const period = await this.coursesService.deletePeriod(id, executorId);
    return {
      success: true,
      message: 'Registration period deleted successfully',
      data: period,
    };
  }

  // ==========================================
  // COURSES SPECIFIC CRUD
  // ==========================================

  @Get('hod/assignments')
  @Roles(UserRole.LECTURER)
  async hodAssignmentCourses(
    @GetUser('id') userId: number,
    @Query('page') page = '1',
    @Query('limit') limit = '50',
  ) {
    const data = await this.coursesService.hodAssignmentCourses(
      userId,
      Math.max(1, parseInt(page, 10) || 1),
      Math.min(100, Math.max(1, parseInt(limit, 10) || 50)),
    );
    return { success: true, data };
  }

  @Get('hod/lecturers')
  @Roles(UserRole.LECTURER)
  async hodAssignmentLecturers(@GetUser('id') userId: number) {
    return { success: true, data: await this.coursesService.hodAssignmentLecturers(userId) };
  }

  @Get(':id')
  async getOne(@Param('id', ParseIntPipe) id: number) {
    const course = await this.coursesService.findOne(id);
    return {
      success: true,
      message: 'Course retrieved successfully',
      data: course,
    };
  }

  @Post()
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF)
  async create(@Body() dto: CreateCourseDto, @GetUser('id') executorId: number) {
    const course = await this.coursesService.create(dto, executorId);
    return {
      success: true,
      message: 'Course created successfully',
      data: course,
    };
  }

  @Put(':id')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF)
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCourseDto,
    @GetUser('id') executorId: number,
  ) {
    const course = await this.coursesService.update(id, dto, executorId);
    return {
      success: true,
      message: 'Course updated successfully',
      data: course,
    };
  }

  @Delete(':id')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF)
  async delete(@Param('id', ParseIntPipe) id: number, @GetUser('id') executorId: number) {
    await this.coursesService.delete(id, executorId);
    return {
      success: true,
      message: 'Course deleted successfully',
    };
  }

  // ==========================================
  // LECTURER ASSIGNMENTS
  // ==========================================

  @Post(':id/lecturers')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF, UserRole.LECTURER)
  async assignLecturer(
    @Param('id', ParseIntPipe) courseId: number,
    @Body() dto: AssignLecturerDto,
    @GetUser('id') executorId: number,
    @GetUser('role') role: UserRole,
  ) {
    if (role === UserRole.LECTURER) {
      await this.coursesService.checkAssignmentDepartment(executorId, courseId);
    }
    const assignment = await this.coursesService.assignLecturer(
      courseId,
      dto.lecturerId,
      executorId,
    );
    return {
      success: true,
      message: 'Lecturer assigned to course successfully',
      data: assignment,
    };
  }

  @Delete(':id/lecturers/:lecturerId')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF, UserRole.LECTURER)
  async removeLecturer(
    @Param('id', ParseIntPipe) courseId: number,
    @Param('lecturerId', ParseIntPipe) lecturerId: number,
    @GetUser('id') executorId: number,
    @GetUser('role') role: UserRole,
  ) {
    if (role === UserRole.LECTURER) {
      await this.coursesService.checkAssignmentDepartment(executorId, courseId);
    }
    await this.coursesService.removeLecturer(courseId, lecturerId, executorId);
    return {
      success: true,
      message: 'Lecturer removed from course successfully',
    };
  }

  @Post(':id/lecturers/external')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF, UserRole.LECTURER)
  async assignExternalLecturer(
    @Param('id', ParseIntPipe) courseId: number,
    @Body() dto: { name: string; email?: string },
    @GetUser('id') executorId: number,
    @GetUser('role') role: UserRole,
  ) {
    if (role === UserRole.LECTURER) {
      await this.coursesService.checkAssignmentDepartment(executorId, courseId);
    }
    const assignment = await this.coursesService.assignExternalLecturer(courseId, dto, executorId);
    return {
      success: true,
      message: 'External lecturer assigned to course successfully',
      data: assignment,
    };
  }

  @Delete(':id/lecturers/external/:externalId')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF, UserRole.LECTURER)
  async removeExternalLecturer(
    @Param('id', ParseIntPipe) courseId: number,
    @Param('externalId') externalId: string,
    @GetUser('id') executorId: number,
    @GetUser('role') role: UserRole,
  ) {
    if (role === UserRole.LECTURER) {
      await this.coursesService.checkAssignmentDepartment(executorId, courseId);
    }
    await this.coursesService.removeExternalLecturer(courseId, externalId, executorId);
    return {
      success: true,
      message: 'External lecturer removed from course successfully',
    };
  }

  @Put(':id/lecturer')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF)
  async setCourseLecturer(
    @Param('id', ParseIntPipe) courseId: number,
    @Body() dto: SetCourseLecturerDto,
    @GetUser('id') executorId: number,
  ) {
    const course = await this.coursesService.setCourseLecturer(
      courseId,
      dto.lecturerId,
      executorId,
    );
    return {
      success: true,
      message: 'Course lecturer updated successfully',
      data: course,
    };
  }

  @Patch(':id/in-charge')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF)
  async setCourseInCharge(
    @Param('id', ParseIntPipe) courseId: number,
    @Body() dto: SetCourseInChargeDto,
    @GetUser('id') executorId: number,
  ) {
    const course = await this.coursesService.setCourseInCharge(
      courseId,
      dto.inChargeLecturerId,
      executorId,
    );
    return {
      success: true,
      message: 'Course in-charge updated successfully',
      data: course,
    };
  }

  @Put(':id/markers')
  @Roles(UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF, UserRole.LECTURER)
  async assignCourseMarkers(
    @Param('id', ParseIntPipe) courseId: number,
    @Body() dto: AssignMarkersDto,
    @GetUser('id') executorId: number,
    @GetUser('role') role: UserRole,
  ) {
    if (role === UserRole.LECTURER) {
      await this.coursesService.checkAssignmentDepartment(executorId, courseId);
    }
    const course = await this.coursesService.assignCourseMarkers(courseId, dto, executorId);
    return {
      success: true,
      message: 'Course markers assigned successfully',
      data: course,
    };
  }
}
