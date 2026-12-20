import { Router } from 'express';
import { CsvSchema, ManualAttendanceSchema, TokenSchema } from '@college-portal/shared';
import { authenticate } from '../../common/middleware/authenticate';
import { validate } from '../../common/middleware/validate';
import { AttendanceController as C } from './attendance.controller';

// Mounted at /events
export const attendanceRouter = Router();
attendanceRouter.use(authenticate);

attendanceRouter.post('/:id/checkin-token', C.eventToken);
attendanceRouter.post('/:id/checkin', validate(TokenSchema), C.checkin);
attendanceRouter.get('/:id/my-qr', C.myQr);
attendanceRouter.post('/:id/scan', validate(TokenSchema), C.scan);
attendanceRouter.post('/:id/attendance/import', validate(CsvSchema), C.importPreview);
attendanceRouter.post('/:id/attendance/confirm', validate(CsvSchema), C.importConfirm);
attendanceRouter.get('/:id/attendance', C.list);
attendanceRouter.put('/:id/attendance/:userId', validate(ManualAttendanceSchema), C.setManual);