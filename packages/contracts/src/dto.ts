// Generated from docs/api/openapi.json by pnpm --filter @ordo/contracts generate.
import { z } from "zod";

export const ErrorSchema = z.strictObject({
  "error": z.strictObject({
    "code": z.enum(["INVALID_JSON","PAYLOAD_TOO_LARGE","UNSUPPORTED_MEDIA_TYPE","INTERNAL_ERROR","CONFLICT","BAD_REQUEST","AUTH_REQUIRED","INVALID_CREDENTIALS","TOKEN_INVALID","FORBIDDEN","ORIGIN_REJECTED","NETWORK_NOT_ALLOWED","NETWORK_AMBIGUOUS","RESOURCE_NOT_FOUND","USERNAME_CONFLICT","MEMBERSHIP_CONFLICT","EMPLOYEE_INACTIVE","SHIFT_OVERLAP","AVAILABILITY_CONFLICT","OPEN_SESSION_EXISTS","SESSION_CHANGED","SESSION_STORE_MISMATCH","NO_OPEN_SESSION","IDEMPOTENCY_KEY_REUSED","CONCURRENT_WRITE","INVALID_STATE","REQUEST_ALREADY_REVIEWED","PERIOD_LOCKED","CLOSING_BLOCKED","REPORT_NOT_READY","NO_DRAFT_CHANGES","STALE_VERSION","VALIDATION_FAILED","INVALID_INTERVAL","INVALID_LOCAL_TIME","POLICY_UNRESOLVED","AVAILABILITY_UNSET","PRECONDITION_REQUIRED","RATE_LIMITED","TEMPORARILY_UNAVAILABLE","EXPORT_BUSY","PUSH_UNAVAILABLE"]),
    "messageKey": z.string().regex(new RegExp("^errors\\.[A-Z_]+$")),
    "requestId": z.uuid().regex(new RegExp("^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$")),
    "details": z.array(z.strictObject({
      "field": z.string().optional(),
      "code": z.string(),
      "resourceId": z.string().min(1).max(128).optional(),
      "sessionId": z.string().optional(),
      "revision": z.int().min(0).optional(),
    })).optional(),
  }),
  "meta": z.strictObject({
    "currentVersion": z.string().min(3).max(260).regex(new RegExp("^\"[!#-~]+\"$")).optional(),
  }).optional(),
});
export type Error = z.infer<typeof ErrorSchema>;

export const AckSchema = z.strictObject({
  "ok": z.literal(true),
});
export type Ack = z.infer<typeof AckSchema>;

export const StoreSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "name": z.string().min(1).max(150),
  "legalEntityName": z.string().min(1).max(150).nullable(),
  "address": z.string().max(500).nullable(),
  "status": z.enum(["ACTIVE","INACTIVE"]),
});
export type Store = z.infer<typeof StoreSchema>;

export const StoreInputSchema = z.strictObject({
  "name": z.string().min(1).max(150),
  "legalEntityName": z.string().min(1).max(150).nullable().optional(),
  "address": z.string().max(500).nullable().optional(),
  "status": z.enum(["ACTIVE","INACTIVE"]).optional(),
});
export type StoreInput = z.infer<typeof StoreInputSchema>;

export const NetworkSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "label": z.string().min(1).max(150).nullable(),
  "ipRange": z.string().max(64),
  "status": z.enum(["ACTIVE","INACTIVE"]),
});
export type Network = z.infer<typeof NetworkSchema>;

export const NetworkInputSchema = z.strictObject({
  "label": z.string().min(1).max(150).nullable().optional(),
  "ipRange": z.string().max(64),
  "status": z.enum(["ACTIVE","INACTIVE"]).optional(),
});
export type NetworkInput = z.infer<typeof NetworkInputSchema>;

export const MeSchema = z.strictObject({
  "userId": z.string().min(1).max(128),
  "displayName": z.string().min(1).max(150),
  "preferredLanguage": z.enum(["ko","fr","en"]),
  "employeeId": z.string().min(1).max(128).nullable(),
  "adminId": z.string().min(1).max(128).nullable(),
  "isSuperAdmin": z.boolean(),
  "permissions": z.array(z.enum(["store.read","store.update","store.network.manage","employee.read","employee.create","employee.update","employee.invite","employee.terminate","employee.reactivate","employee.archive.read","employee.reset_password","availability.read","availability.update","schedule.read","schedule.write","schedule.publish","schedule.template.manage","attendance.read","attendance.adjust","work_policy.manage","closing.read","closing.submit","closing.approve","closing.reopen","export.download","audit.read"])).refine(values => new Set(values).size === values.length).meta({ uniqueItems: true }),
  "adminStoreScope": z.strictObject({
    "allStores": z.boolean(),
    "storeIds": z.array(z.string().min(1).max(128)),
  }),
  "employeeStoreIds": z.array(z.string().min(1).max(128)),
  "pushEnabled": z.boolean(),
  "serverTime": z.iso.datetime().regex(new RegExp("Z$")),
});
export type Me = z.infer<typeof MeSchema>;

export const ProfileInputSchema = z.strictObject({
  "preferredLanguage": z.enum(["ko","fr","en"]),
});
export type ProfileInput = z.infer<typeof ProfileInputSchema>;

export const AdminSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "userId": z.string().min(1).max(128),
  "templateId": z.string().min(1).max(128).nullable(),
  "status": z.enum(["ACTIVE","INACTIVE"]),
  "allStores": z.boolean(),
  "storeIds": z.array(z.string().min(1).max(128)),
  "overrides": z.array(z.strictObject({
    "permission": z.enum(["store.read","store.update","store.network.manage","employee.read","employee.create","employee.update","employee.invite","employee.terminate","employee.reactivate","employee.archive.read","employee.reset_password","availability.read","availability.update","schedule.read","schedule.write","schedule.publish","schedule.template.manage","attendance.read","attendance.adjust","work_policy.manage","closing.read","closing.submit","closing.approve","closing.reopen","export.download","audit.read"]),
    "effect": z.enum(["ALLOW","DENY"]),
  })),
});
export type Admin = z.infer<typeof AdminSchema>;

export const AdminInputSchema = z.strictObject({
  "templateId": z.string().min(1).max(128).nullable(),
  "status": z.enum(["ACTIVE","INACTIVE"]),
  "allStores": z.boolean(),
  "storeIds": z.array(z.string().min(1).max(128)).refine(values => new Set(values).size === values.length).meta({ uniqueItems: true }),
  "overrides": z.array(z.strictObject({
    "permission": z.enum(["store.read","store.update","store.network.manage","employee.read","employee.create","employee.update","employee.invite","employee.terminate","employee.reactivate","employee.archive.read","employee.reset_password","availability.read","availability.update","schedule.read","schedule.write","schedule.publish","schedule.template.manage","attendance.read","attendance.adjust","work_policy.manage","closing.read","closing.submit","closing.approve","closing.reopen","export.download","audit.read"]),
    "effect": z.enum(["ALLOW","DENY"]),
  })),
});
export type AdminInput = z.infer<typeof AdminInputSchema>;

export const TemplateSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "name": z.string().min(1).max(150),
  "description": z.string().max(500).nullable(),
  "permissions": z.array(z.enum(["store.read","store.update","store.network.manage","employee.read","employee.create","employee.update","employee.invite","employee.terminate","employee.reactivate","employee.archive.read","employee.reset_password","availability.read","availability.update","schedule.read","schedule.write","schedule.publish","schedule.template.manage","attendance.read","attendance.adjust","work_policy.manage","closing.read","closing.submit","closing.approve","closing.reopen","export.download","audit.read"])),
});
export type Template = z.infer<typeof TemplateSchema>;

export const TemplateInputSchema = z.strictObject({
  "name": z.string().min(1).max(150),
  "description": z.string().max(500).nullable().optional(),
  "permissions": z.array(z.enum(["store.read","store.update","store.network.manage","employee.read","employee.create","employee.update","employee.invite","employee.terminate","employee.reactivate","employee.archive.read","employee.reset_password","availability.read","availability.update","schedule.read","schedule.write","schedule.publish","schedule.template.manage","attendance.read","attendance.adjust","work_policy.manage","closing.read","closing.submit","closing.approve","closing.reopen","export.download","audit.read"])).refine(values => new Set(values).size === values.length).meta({ uniqueItems: true }),
});
export type TemplateInput = z.infer<typeof TemplateInputSchema>;

export const EmployeeSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "userId": z.string().min(1).max(128),
  "displayName": z.string().min(1).max(150),
  "username": z.union([z.string(), z.null()]),
  "employmentStatus": z.enum(["ACTIVE","TERMINATED"]),
  "accountStatus": z.enum(["INVITED","ACTIVE","SUSPENDED","TERMINATED"]),
  "color": z.string().regex(new RegExp("^#[0-9A-Fa-f]{6}$")),
  "storeIds": z.array(z.string().min(1).max(128)),
  "hiredAt": z.iso.date().nullable(),
  "terminatedAt": z.iso.date().nullable(),
});
export type Employee = z.infer<typeof EmployeeSchema>;

export const EmployeeCreateSchema = z.strictObject({
  "displayName": z.string().min(1).max(150),
  "color": z.string().regex(new RegExp("^#[0-9A-Fa-f]{6}$")).optional(),
  "storeIds": z.array(z.string().min(1).max(128)).min(1).refine(values => new Set(values).size === values.length).meta({ uniqueItems: true }),
  "hiredAt": z.iso.date().optional(),
  "contract": z.strictObject({
    "weeklyMinutes": z.int().min(0),
    "effectiveFrom": z.iso.date(),
  }).optional(),
});
export type EmployeeCreate = z.infer<typeof EmployeeCreateSchema>;

export const EmployeeUpdateSchema = z.strictObject({
  "displayName": z.string().min(1).max(150).optional(),
  "color": z.string().regex(new RegExp("^#[0-9A-Fa-f]{6}$")).optional(),
  "hiredAt": z.iso.date().nullable().optional(),
});
export type EmployeeUpdate = z.infer<typeof EmployeeUpdateSchema>;

export const MembershipInputSchema = z.strictObject({
  "status": z.enum(["ACTIVE","INACTIVE"]),
  "reason": z.string().min(1).max(2000),
});
export type MembershipInput = z.infer<typeof MembershipInputSchema>;

export const LifecycleInputSchema = z.strictObject({
  "reason": z.string().min(1).max(2000),
  "effectiveDate": z.iso.date(),
});
export type LifecycleInput = z.infer<typeof LifecycleInputSchema>;

export const LinkIssuedSchema = z.strictObject({
  "url": z.url(),
  "expiresAt": z.iso.datetime().regex(new RegExp("Z$")),
});
export type LinkIssued = z.infer<typeof LinkIssuedSchema>;

export const RedeemInviteSchema = z.strictObject({
  "token": z.string().min(16).max(512),
  "password": z.string().min(12).max(128),
  "username": z.string().regex(new RegExp("^[A-Za-z0-9_.]{3,30}$")),
});
export type RedeemInvite = z.infer<typeof RedeemInviteSchema>;

export const ResetConfirmSchema = z.strictObject({
  "token": z.string().min(16).max(512),
  "password": z.string().min(1).max(1024),
});
export type ResetConfirm = z.infer<typeof ResetConfirmSchema>;

export const ContractInputSchema = z.strictObject({
  "weeklyMinutes": z.int().min(0),
  "monthlyLimitMinutes": z.int().min(0).nullable().optional(),
  "effectiveFrom": z.iso.date(),
  "effectiveUntil": z.iso.date().nullable().optional(),
});
export type ContractInput = z.infer<typeof ContractInputSchema>;

export const ContractSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "employeeId": z.string().min(1).max(128),
  "weeklyMinutes": z.int().min(0),
  "monthlyLimitMinutes": z.int().min(0).nullable(),
  "effectiveFrom": z.iso.date(),
  "effectiveUntil": z.iso.date().nullable(),
});
export type Contract = z.infer<typeof ContractSchema>;

export const AvailabilityDaySchema = z.strictObject({
  "type": z.enum(["AVAILABLE","UNAVAILABLE","PARTIAL"]),
  "windows": z.array(z.strictObject({
    "startMinute": z.int().min(0).max(1439),
    "endMinute": z.int().min(1).max(1440),
  })).max(24),
});
export type AvailabilityDay = z.infer<typeof AvailabilityDaySchema>;

export const RecurringInputSchema = z.strictObject({
  "effectiveFrom": z.iso.date(),
  "days": z.array(z.strictObject({
    "dayOfWeek": z.int().min(1).max(7),
    "availability": AvailabilityDaySchema,
  })).min(7).max(7),
  "reason": z.string().min(1).max(2000).optional(),
});
export type RecurringInput = z.infer<typeof RecurringInputSchema>;

export const RecurringDaySchema = z.strictObject({
  "dayOfWeek": z.int().min(1).max(7),
  "effectiveFrom": z.iso.date(),
  "effectiveUntil": z.iso.date().nullable(),
  "availability": AvailabilityDaySchema,
});
export type RecurringDay = z.infer<typeof RecurringDaySchema>;

export const OverrideInputSchema = z.strictObject({
  "availability": AvailabilityDaySchema,
  "reason": z.string().min(1).max(2000).optional(),
});
export type OverrideInput = z.infer<typeof OverrideInputSchema>;

export const EffectiveDaySchema = z.strictObject({
  "localDate": z.iso.date(),
  "source": z.enum(["RECURRING","OVERRIDE","UNSET"]),
  "availability": AvailabilityDaySchema.nullable(),
});
export type EffectiveDay = z.infer<typeof EffectiveDaySchema>;

export const AvailabilityResultSchema = z.strictObject({
  "conflicts": z.array(z.strictObject({
    "shiftId": z.string().min(1).max(128),
    "localDate": z.iso.date(),
    "code": z.string(),
  })),
  "version": z.string().min(1).max(256),
});
export type AvailabilityResult = z.infer<typeof AvailabilityResultSchema>;

export const ShiftTemplateInputSchema = z.strictObject({
  "name": z.string().min(1).max(150).nullable().optional(),
  "startMinute": z.int().min(0).max(1439),
  "endMinute": z.int().min(0).max(1439),
  "color": z.string().regex(new RegExp("^#[0-9A-Fa-f]{6}$")).nullable().optional(),
  "status": z.enum(["ACTIVE","INACTIVE"]).optional(),
});
export type ShiftTemplateInput = z.infer<typeof ShiftTemplateInputSchema>;

export const ShiftTemplateSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "name": z.string().min(1).max(150).nullable(),
  "startMinute": z.int().min(0).max(1439),
  "endMinute": z.int().min(0).max(1439),
  "color": z.string().regex(new RegExp("^#[0-9A-Fa-f]{6}$")).nullable(),
  "status": z.enum(["ACTIVE","INACTIVE"]),
});
export type ShiftTemplate = z.infer<typeof ShiftTemplateSchema>;

export const ScheduleTemplateInputSchema = z.strictObject({
  "name": z.string().min(1).max(150),
  "items": z.array(z.strictObject({
    "employeeId": z.string().min(1).max(128),
    "dayOfWeek": z.int().min(1).max(7),
    "startMinute": z.int().min(0).max(1439),
    "endMinute": z.int().min(0).max(1439),
  })).max(500),
});
export type ScheduleTemplateInput = z.infer<typeof ScheduleTemplateInputSchema>;

export const ScheduleTemplateSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "name": z.string().min(1).max(150),
  "items": z.array(z.strictObject({
    "employeeId": z.string().min(1).max(128),
    "dayOfWeek": z.int().min(1).max(7),
    "startMinute": z.int().min(0).max(1439),
    "endMinute": z.int().min(0).max(1439),
  })),
});
export type ScheduleTemplate = z.infer<typeof ScheduleTemplateSchema>;

export const TemplateApplySchema = z.strictObject({
  "weekStart": z.iso.date(),
});
export type TemplateApply = z.infer<typeof TemplateApplySchema>;

export const ShiftInputSchema = z.strictObject({
  "employeeId": z.string().min(1).max(128),
  "startAt": z.iso.datetime().regex(new RegExp("Z$")),
  "endAt": z.iso.datetime().regex(new RegExp("Z$")),
  "shiftTemplateId": z.string().min(1).max(128).nullable().optional(),
  "note": z.string().min(1).max(2000).nullable().optional(),
});
export type ShiftInput = z.infer<typeof ShiftInputSchema>;

export const ShiftRevisionSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "employeeId": z.string().min(1).max(128),
  "employeeName": z.string().min(1).max(150),
  "color": z.string().regex(new RegExp("^#[0-9A-Fa-f]{6}$")),
  "startAt": z.iso.datetime().regex(new RegExp("Z$")),
  "endAt": z.iso.datetime().regex(new RegExp("Z$")),
  "kind": z.enum(["ASSIGNED","CANCELLED"]),
  "shiftTemplateId": z.string().min(1).max(128).nullable(),
  "note": z.string().nullable(),
});
export type ShiftRevision = z.infer<typeof ShiftRevisionSchema>;

export const ShiftSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "localDate": z.iso.date(),
  "draft": ShiftRevisionSchema.nullable(),
  "published": ShiftRevisionSchema.nullable(),
});
export type Shift = z.infer<typeof ShiftSchema>;

export const PublicShiftSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "employeeId": z.string().min(1).max(128),
  "employeeName": z.string().min(1).max(150),
  "color": z.string().regex(new RegExp("^#[0-9A-Fa-f]{6}$")),
  "startAt": z.iso.datetime().regex(new RegExp("Z$")),
  "endAt": z.iso.datetime().regex(new RegExp("Z$")),
});
export type PublicShift = z.infer<typeof PublicShiftSchema>;

export const PublicationInputSchema = z.strictObject({
  "dateFrom": z.iso.date(),
  "dateTo": z.iso.date(),
  "validationToken": z.string().min(1).max(1024),
});
export type PublicationInput = z.infer<typeof PublicationInputSchema>;

export const PublicationSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "dateFrom": z.iso.date(),
  "dateTo": z.iso.date(),
  "publishedAt": z.iso.datetime().regex(new RegExp("Z$")),
  "changedShiftIds": z.array(z.string().min(1).max(128)),
});
export type Publication = z.infer<typeof PublicationSchema>;

export const NetworkStatusSchema = z.strictObject({
  "allowed": z.boolean(),
  "storeId": z.string().min(1).max(128).nullable(),
  "reason": z.enum(["MATCH","NOT_ALLOWED","AMBIGUOUS","INACTIVE","UNAVAILABLE"]),
  "serverTime": z.iso.datetime().regex(new RegExp("Z$")),
});
export type NetworkStatus = z.infer<typeof NetworkStatusSchema>;

export const SessionSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "employeeId": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "shiftRevisionId": z.string().min(1).max(128).nullable(),
  "startedAt": z.iso.datetime().regex(new RegExp("Z$")).nullable(),
  "endedAt": z.iso.datetime().regex(new RegExp("Z$")).nullable(),
  "status": z.enum(["OPEN","INCOMPLETE","COMPLETED","VOID"]),
  "revision": z.int().min(0),
  "clockInEventId": z.string().min(1).max(128).nullable(),
  "clockOutEventId": z.string().min(1).max(128).nullable(),
});
export type Session = z.infer<typeof SessionSchema>;

export const AttendanceEventSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "eventType": z.enum(["IN","OUT"]),
  "occurredAt": z.iso.datetime().regex(new RegExp("Z$")),
});
export type AttendanceEvent = z.infer<typeof AttendanceEventSchema>;

export const AttendanceStatusSchema = z.strictObject({
  "openSession": SessionSchema.nullable(),
  "serverTime": z.iso.datetime().regex(new RegExp("Z$")),
});
export type AttendanceStatus = z.infer<typeof AttendanceStatusSchema>;

export const ClockInSchema = z.strictObject({
  "storeId": z.string().min(1).max(128),
  "previousSession": z.strictObject({
    "id": z.string().min(1).max(128),
    "revision": z.int().min(0),
    "confirmMissingOut": z.literal(true),
  }).optional(),
});
export type ClockIn = z.infer<typeof ClockInSchema>;

export const ClockOutSchema = z.strictObject({
  "storeId": z.string().min(1).max(128),
  "sessionId": z.string().min(1).max(128),
  "expectedRevision": z.int().min(0),
});
export type ClockOut = z.infer<typeof ClockOutSchema>;

export const ClockResultSchema = z.strictObject({
  "event": AttendanceEventSchema,
  "session": SessionSchema,
  "previousIncompleteSessionId": z.string().min(1).max(128).nullable(),
});
export type ClockResult = z.infer<typeof ClockResultSchema>;

export const ExceptionSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "employeeId": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "workSessionId": z.string().min(1).max(128).nullable(),
  "shiftRevisionId": z.string().min(1).max(128).nullable(),
  "exceptionType": z.enum(["MISSING_IN","MISSING_OUT","MISSING_BOTH","INCORRECT_TIME"]),
  "status": z.enum(["OPEN","RESOLVED"]),
  "resolution": z.enum(["PENDING","CORRECTED","ABSENT","NO_ACTION"]),
  "detectedAt": z.iso.datetime().regex(new RegExp("Z$")),
});
export type Exception = z.infer<typeof ExceptionSchema>;

export const CorrectionInputSchema = z.strictObject({
  "storeId": z.string().min(1).max(128),
  "localDate": z.iso.date(),
  "exceptionId": z.string().min(1).max(128).nullable().optional(),
  "workSessionId": z.string().min(1).max(128).nullable().optional(),
  "requestedStartAt": z.iso.datetime().regex(new RegExp("Z$")).nullable().optional(),
  "requestedEndAt": z.iso.datetime().regex(new RegExp("Z$")).nullable().optional(),
  "reason": z.string().min(1).max(2000),
});
export type CorrectionInput = z.infer<typeof CorrectionInputSchema>;

export const CorrectionSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "employeeId": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "localDate": z.iso.date(),
  "exceptionId": z.string().min(1).max(128).nullable(),
  "workSessionId": z.string().min(1).max(128).nullable(),
  "requestedStartAt": z.iso.datetime().regex(new RegExp("Z$")).nullable(),
  "requestedEndAt": z.iso.datetime().regex(new RegExp("Z$")).nullable(),
  "reason": z.string().min(1).max(2000),
  "status": z.enum(["PENDING","APPROVED","APPROVED_WITH_CHANGES","REJECTED","CANCELLED"]),
  "reviewNote": z.string().nullable(),
  "createdAt": z.iso.datetime().regex(new RegExp("Z$")),
});
export type Correction = z.infer<typeof CorrectionSchema>;

export const CorrectionReviewSchema = z.strictObject({
  "decision": z.enum(["APPROVED","APPROVED_WITH_CHANGES","REJECTED"]),
  "startAt": z.iso.datetime().regex(new RegExp("Z$")).nullable().optional(),
  "endAt": z.iso.datetime().regex(new RegExp("Z$")).nullable().optional(),
  "reason": z.string().min(1).max(2000),
});
export type CorrectionReview = z.infer<typeof CorrectionReviewSchema>;

export const DirectCorrectionSchema = z.strictObject({
  "employeeId": z.string().min(1).max(128),
  "localDate": z.iso.date(),
  "workSessionId": z.string().min(1).max(128).nullable().optional(),
  "exceptionId": z.string().min(1).max(128).nullable().optional(),
  "startAt": z.iso.datetime().regex(new RegExp("Z$")),
  "endAt": z.iso.datetime().regex(new RegExp("Z$")),
  "reason": z.string().min(1).max(2000),
});
export type DirectCorrection = z.infer<typeof DirectCorrectionSchema>;

export const ExceptionResolutionSchema = z.strictObject({
  "resolution": z.enum(["ABSENT","NO_ACTION"]),
  "reason": z.string().min(1).max(2000),
});
export type ExceptionResolution = z.infer<typeof ExceptionResolutionSchema>;

export const ReviewContextSchema = z.strictObject({
  "request": CorrectionSchema,
  "session": SessionSchema.nullable(),
  "scheduledShifts": z.array(PublicShiftSchema),
  "peerSessions": z.array(z.strictObject({
    "employeeName": z.string().min(1).max(150),
    "startedAt": z.iso.datetime().regex(new RegExp("Z$")).nullable(),
    "endedAt": z.iso.datetime().regex(new RegExp("Z$")).nullable(),
  })),
  "rawEvents": z.array(AttendanceEventSchema),
});
export type ReviewContext = z.infer<typeof ReviewContextSchema>;

export const PolicyInputSchema = z.strictObject({
  "mealDeductionEnabled": z.boolean(),
  "mealDeductionMinutes": z.int().min(0),
  "mealDeductionMode": z.enum(["DAILY","PER_SESSION"]),
  "minimumWorkMinutes": z.int().min(0),
  "effectiveFrom": z.iso.date(),
  "effectiveUntil": z.iso.date().nullable().optional(),
});
export type PolicyInput = z.infer<typeof PolicyInputSchema>;

export const PolicySchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "mealDeductionEnabled": z.boolean(),
  "mealDeductionMinutes": z.int().min(0),
  "mealDeductionMode": z.enum(["DAILY","PER_SESSION"]),
  "minimumWorkMinutes": z.int().min(0),
  "effectiveFrom": z.iso.date(),
  "effectiveUntil": z.iso.date().nullable(),
});
export type Policy = z.infer<typeof PolicySchema>;

export const DeductionInputSchema = z.strictObject({
  "deductionSeconds": z.int().min(0),
  "reason": z.string().min(1).max(2000),
  "expectedRevision": z.int().min(0),
});
export type DeductionInput = z.infer<typeof DeductionInputSchema>;

export const CalculationSchema = z.strictObject({
  "sessionId": z.string().min(1).max(128),
  "sessionRevision": z.int().min(0),
  "status": z.enum(["READY","PENDING_POLICY","INCOMPLETE"]),
  "grossSeconds": z.int().min(0).nullable(),
  "deductionSeconds": z.int().min(0).nullable(),
  "netSeconds": z.int().min(0).nullable(),
  "policyId": z.string().min(1).max(128).nullable(),
});
export type Calculation = z.infer<typeof CalculationSchema>;

export const TotalsSchema = z.strictObject({
  "grossSeconds": z.int().min(0),
  "deductionSeconds": z.int().min(0),
  "netSeconds": z.int().min(0),
});
export type Totals = z.infer<typeof TotalsSchema>;

export const HoursSummarySchema = z.strictObject({
  "month": z.string().regex(new RegExp("^\\d{4}-(0[1-9]|1[0-2])$")),
  "stores": z.array(z.strictObject({
    "storeId": z.string().min(1).max(128),
    "totals": TotalsSchema.nullable(),
  })),
  "total": TotalsSchema.nullable(),
  "contractReferenceSeconds": z.int().min(0).nullable(),
  "positiveDifferenceSeconds": z.int().min(0).nullable(),
  "status": z.enum(["PROVISIONAL","FINAL","PENDING_POLICY"]),
});
export type HoursSummary = z.infer<typeof HoursSummarySchema>;

export const ClosingSchema = z.strictObject({
  "id": z.string().min(1).max(128).nullable(),
  "storeId": z.string().min(1).max(128),
  "month": z.string().regex(new RegExp("^\\d{4}-(0[1-9]|1[0-2])$")),
  "status": z.enum(["OPEN","SUBMITTED","APPROVED"]),
  "currentRevisionId": z.string().min(1).max(128).nullable(),
  "blockers": z.array(z.strictObject({
    "code": z.string(),
    "count": z.int().min(0),
  })),
  "totals": TotalsSchema.nullable(),
});
export type Closing = z.infer<typeof ClosingSchema>;

export const ClosingActionSchema = z.strictObject({
  "expectedRevisionId": z.string().min(1).max(128).nullable(),
  "reason": z.string().min(1).max(2000).optional(),
});
export type ClosingAction = z.infer<typeof ClosingActionSchema>;

export const ClosingReturnSchema = z.strictObject({
  "expectedRevisionId": z.string().min(1).max(128),
  "reason": z.string().min(1).max(2000),
});
export type ClosingReturn = z.infer<typeof ClosingReturnSchema>;

export const ClosingRevisionSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "month": z.string().regex(new RegExp("^\\d{4}-(0[1-9]|1[0-2])$")),
  "version": z.int().min(1),
  "submittedAt": z.iso.datetime().regex(new RegExp("Z$")),
  "approvedAt": z.iso.datetime().regex(new RegExp("Z$")).nullable(),
  "totals": TotalsSchema,
});
export type ClosingRevision = z.infer<typeof ClosingRevisionSchema>;

export const ClosingRowSchema = z.strictObject({
  "employeeId": z.string().min(1).max(128),
  "employeeName": z.string().min(1).max(150),
  "totals": TotalsSchema,
});
export type ClosingRow = z.infer<typeof ClosingRowSchema>;

export const ReportCreateSchema = z.strictObject({
  "month": z.string().regex(new RegExp("^\\d{4}-(0[1-9]|1[0-2])$")),
});
export type ReportCreate = z.infer<typeof ReportCreateSchema>;

export const ReportSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "month": z.string().regex(new RegExp("^\\d{4}-(0[1-9]|1[0-2])$")),
  "version": z.int().min(1),
  "sourceClosingRevisionIds": z.array(z.string().min(1).max(128)),
  "historical": z.boolean(),
  "createdAt": z.iso.datetime().regex(new RegExp("Z$")),
});
export type Report = z.infer<typeof ReportSchema>;

export const ReportRowSchema = z.strictObject({
  "employeeId": z.string().min(1).max(128),
  "employeeName": z.string().min(1).max(150),
  "stores": z.array(z.strictObject({
    "storeId": z.string().min(1).max(128),
    "netSeconds": z.int().min(0),
  })),
  "totals": TotalsSchema,
  "contractReferenceSeconds": z.int().min(0).nullable(),
  "positiveDifferenceSeconds": z.int().min(0).nullable(),
});
export type ReportRow = z.infer<typeof ReportRowSchema>;

export const NotificationSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "type": z.string(),
  "titleKey": z.string(),
  "bodyKey": z.string(),
  "params": z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  "resourceType": z.string().nullable(),
  "resourceId": z.string().min(1).max(128).nullable(),
  "readAt": z.iso.datetime().regex(new RegExp("Z$")).nullable(),
  "createdAt": z.iso.datetime().regex(new RegExp("Z$")),
});
export type Notification = z.infer<typeof NotificationSchema>;

export const PushPreferenceSchema = z.strictObject({
  "pushEnabled": z.boolean(),
});
export type PushPreference = z.infer<typeof PushPreferenceSchema>;

export const PushSubscriptionInputSchema = z.strictObject({
  "endpoint": z.url().max(2048),
  "keys": z.strictObject({
    "p256dh": z.string().max(512),
    "auth": z.string().max(512),
  }),
});
export type PushSubscriptionInput = z.infer<typeof PushSubscriptionInputSchema>;

export const PushSubscriptionSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "createdAt": z.iso.datetime().regex(new RegExp("Z$")),
});
export type PushSubscription = z.infer<typeof PushSubscriptionSchema>;

export const PushConfigSchema = z.strictObject({
  "publicKey": z.string(),
  "available": z.boolean(),
});
export type PushConfig = z.infer<typeof PushConfigSchema>;

export const AuditEntrySchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "actorUserId": z.string().min(1).max(128).nullable(),
  "storeId": z.string().min(1).max(128).nullable(),
  "action": z.string(),
  "entityType": z.string(),
  "entityId": z.string().min(1).max(128),
  "reason": z.string().nullable(),
  "createdAt": z.iso.datetime().regex(new RegExp("Z$")),
});
export type AuditEntry = z.infer<typeof AuditEntrySchema>;

export const PermissionCatalogSchema = z.strictObject({
  "permissions": z.array(z.enum(["store.read","store.update","store.network.manage","employee.read","employee.create","employee.update","employee.invite","employee.terminate","employee.reactivate","employee.archive.read","employee.reset_password","availability.read","availability.update","schedule.read","schedule.write","schedule.publish","schedule.template.manage","attendance.read","attendance.adjust","work_policy.manage","closing.read","closing.submit","closing.approve","closing.reopen","export.download","audit.read"])),
});
export type PermissionCatalog = z.infer<typeof PermissionCatalogSchema>;

export const AdminUserCreateSchema = z.strictObject({
  "displayName": z.string().min(1).max(150),
  "admin": AdminInputSchema,
});
export type AdminUserCreate = z.infer<typeof AdminUserCreateSchema>;

export const MembershipSchema = z.strictObject({
  "employeeId": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "status": z.enum(["ACTIVE","INACTIVE"]),
});
export type Membership = z.infer<typeof MembershipSchema>;

export const ReadAllInputSchema = z.strictObject({
  "throughCreatedAt": z.iso.datetime().regex(new RegExp("Z$")),
});
export type ReadAllInput = z.infer<typeof ReadAllInputSchema>;

export const ReasonInputSchema = z.strictObject({
  "reason": z.string().min(1).max(2000).optional(),
});
export type ReasonInput = z.infer<typeof ReasonInputSchema>;

export const PeriodHoursSchema = z.strictObject({
  "stores": z.array(z.strictObject({
    "storeId": z.string().min(1).max(128),
    "totals": TotalsSchema.nullable(),
  })),
  "total": TotalsSchema.nullable(),
  "contractReferenceSeconds": z.int().min(0).nullable(),
  "positiveDifferenceSeconds": z.int().min(0).nullable(),
  "status": z.enum(["PROVISIONAL","FINAL","PENDING_POLICY"]),
  "dateFrom": z.iso.date(),
  "dateTo": z.iso.date(),
});
export type PeriodHours = z.infer<typeof PeriodHoursSchema>;

export const AdminUserSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "userId": z.string().min(1).max(128),
  "templateId": z.string().min(1).max(128).nullable(),
  "status": z.enum(["ACTIVE","INACTIVE"]),
  "allStores": z.boolean(),
  "storeIds": z.array(z.string().min(1).max(128)),
  "overrides": z.array(z.strictObject({
    "permission": z.enum(["store.read","store.update","store.network.manage","employee.read","employee.create","employee.update","employee.invite","employee.terminate","employee.reactivate","employee.archive.read","employee.reset_password","availability.read","availability.update","schedule.read","schedule.write","schedule.publish","schedule.template.manage","attendance.read","attendance.adjust","work_policy.manage","closing.read","closing.submit","closing.approve","closing.reopen","export.download","audit.read"]),
    "effect": z.enum(["ALLOW","DENY"]),
  })),
  "displayName": z.string(),
  "username": z.union([z.string(), z.null()]),
  "accountStatus": z.enum(["INVITED","ACTIVE","SUSPENDED","TERMINATED"]),
});
export type AdminUser = z.infer<typeof AdminUserSchema>;

export const ClosingPreviewRowSchema = z.strictObject({
  "employeeId": z.string().min(1).max(128),
  "employeeName": z.string().min(1).max(150),
  "totals": TotalsSchema.nullable(),
  "status": z.enum(["READY","INCOMPLETE","PENDING_POLICY"]),
});
export type ClosingPreviewRow = z.infer<typeof ClosingPreviewRowSchema>;

export const AccountStatusInputSchema = z.strictObject({
  "status": z.enum(["ACTIVE","SUSPENDED"]),
  "reason": z.string().min(1).max(2000),
});
export type AccountStatusInput = z.infer<typeof AccountStatusInputSchema>;

export const UserIdentitySchema = z.strictObject({
  "id": z.string(),
  "displayName": z.string(),
  "username": z.union([z.string(), z.null()]),
  "status": z.enum(["INVITED","ACTIVE","SUSPENDED","TERMINATED"]),
  "isSuperAdmin": z.boolean(),
});
export type UserIdentity = z.infer<typeof UserIdentitySchema>;

export const TemplateApplyResultSchema = z.strictObject({
  "createdShiftIds": z.array(z.string()),
  "version": z.string(),
});
export type TemplateApplyResult = z.infer<typeof TemplateApplyResultSchema>;

export const SessionDetailSchema = z.strictObject({
  "id": z.string().min(1).max(128),
  "employeeId": z.string().min(1).max(128),
  "storeId": z.string().min(1).max(128),
  "shiftRevisionId": z.string().min(1).max(128).nullable(),
  "startedAt": z.iso.datetime().regex(new RegExp("Z$")).nullable(),
  "endedAt": z.iso.datetime().regex(new RegExp("Z$")).nullable(),
  "status": z.enum(["OPEN","INCOMPLETE","COMPLETED","VOID"]),
  "revision": z.int().min(0),
  "clockInEventId": z.string().min(1).max(128).nullable(),
  "clockOutEventId": z.string().min(1).max(128).nullable(),
  "rawEvents": z.array(AttendanceEventSchema),
});
export type SessionDetail = z.infer<typeof SessionDetailSchema>;

export const StoreReplaceSchema = z.strictObject({
  "name": z.string().min(1).max(150),
  "legalEntityName": z.string().min(1).max(150).nullable(),
  "address": z.string().max(500).nullable(),
  "status": z.enum(["ACTIVE","INACTIVE"]),
});
export type StoreReplace = z.infer<typeof StoreReplaceSchema>;

export const NetworkReplaceSchema = z.strictObject({
  "label": z.string().min(1).max(150).nullable(),
  "ipRange": z.string().max(64),
  "status": z.enum(["ACTIVE","INACTIVE"]),
});
export type NetworkReplace = z.infer<typeof NetworkReplaceSchema>;

export const ShiftTemplateReplaceSchema = z.strictObject({
  "name": z.string().min(1).max(150).nullable(),
  "startMinute": z.int().min(0).max(1439),
  "endMinute": z.int().min(0).max(1439),
  "color": z.string().regex(new RegExp("^#[0-9A-Fa-f]{6}$")).nullable(),
  "status": z.enum(["ACTIVE","INACTIVE"]),
});
export type ShiftTemplateReplace = z.infer<typeof ShiftTemplateReplaceSchema>;

export const TemplateReplaceSchema = z.strictObject({
  "name": z.string().min(1).max(150),
  "description": z.string().max(500).nullable(),
  "permissions": z.array(z.enum(["store.read","store.update","store.network.manage","employee.read","employee.create","employee.update","employee.invite","employee.terminate","employee.reactivate","employee.archive.read","employee.reset_password","availability.read","availability.update","schedule.read","schedule.write","schedule.publish","schedule.template.manage","attendance.read","attendance.adjust","work_policy.manage","closing.read","closing.submit","closing.approve","closing.reopen","export.download","audit.read"])).refine(values => new Set(values).size === values.length).meta({ uniqueItems: true }),
});
export type TemplateReplace = z.infer<typeof TemplateReplaceSchema>;

export const ShiftReplaceSchema = z.strictObject({
  "employeeId": z.string().min(1).max(128),
  "startAt": z.iso.datetime().regex(new RegExp("Z$")),
  "endAt": z.iso.datetime().regex(new RegExp("Z$")),
  "shiftTemplateId": z.string().min(1).max(128).nullable(),
  "note": z.string().min(1).max(2000).nullable(),
});
export type ShiftReplace = z.infer<typeof ShiftReplaceSchema>;

export const PublicationRangeSchema = z.strictObject({
  "dateFrom": z.iso.date(),
  "dateTo": z.iso.date(),
});
export type PublicationRange = z.infer<typeof PublicationRangeSchema>;

export const PublicationCheckSchema = z.strictObject({
  "validationToken": z.string().min(1).max(1024),
});
export type PublicationCheck = z.infer<typeof PublicationCheckSchema>;
