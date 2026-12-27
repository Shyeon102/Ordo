import { drizzle } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
import * as t from './index.js';

/** An isolated, deliberately non-login fixture. A duplicate seed fails atomically. */
export async function seed(binding: D1Database) {
  const db = drizzle(binding);
  const createdAt = Date.UTC(2026, 10, 2, 9);
  const end = createdAt + 3600000;
  const timestamps = { createdAt, updatedAt: createdAt };
  const org = { organizationId: 'demo' };
  const base = { ...org, ...timestamps };
  const stores = ['north', 'south', 'east', 'west'];
  const managers = stores.map((s) => 'manager-' + s);
  const workers = [...managers, 'worker-a', 'worker-b'];
  const people = ['owner', 'office', ...workers];
  const actor = managers[0];
  const period = {
    ...org,
    closingRevisionId: 'nov-1',
    grossSeconds: 3600,
    deductionSeconds: 0,
    netSeconds: 3600,
  };
  const event = { ...org, storeId: 'north', networkId: 'net-north' };
  const session = { ...base, storeId: 'north', revision: 0 };
  await db.batch([
    db.insert(t.organizations).values({ id: 'demo', name: 'Synthetic Ordo', ...timestamps }),
    db.insert(t.stores).values(stores.map((id) => ({ ...base, id, name: 'Demo ' + id }))),
    db.insert(t.userTable).values(
      people.map((id) => ({
        id: 'auth-' + id,
        name: id,
        username: id.replaceAll('-', '_'),
        email: id + '@ordo.invalid',
        createdAt: new Date(createdAt),
        updatedAt: new Date(createdAt),
      })),
    ),
    db
      .insert(t.users)
      .values(
        people.map((id) => ({
          ...base,
          id,
          authUserId: 'auth-' + id,
          displayName: 'Demo ' + id,
          status: 'ACTIVE' as const,
          isSuperAdmin: Number(id === 'owner'),
        })),
      ),
    db.insert(t.adminProfiles).values(
      ['owner', 'office', ...managers].map((userId) => ({
        ...base,
        id: 'admin-' + userId,
        userId,
        allStores: Number(!managers.includes(userId)),
      })),
    ),
    db.insert(t.adminStoreAssignments).values(
      stores.map((storeId, i) => ({
        ...org,
        storeId,
        adminId: 'admin-' + managers[i],
      })),
    ),
    db.insert(t.storeNetworks).values(
      stores.map((storeId, i) => ({
        ...base,
        id: 'net-' + storeId,
        storeId,
        ipRange: '192.0.2.' + (i + 1) + '/32',
        createdBy: 'owner',
      })),
    ),
    db.insert(t.employeeProfiles).values(
      workers.map((userId, i) => ({
        ...base,
        id: userId,
        userId,
        color: ['#825432', '#328254', '#325482', '#823254', '#548232', '#543282'][i],
      })),
    ),
    db
      .insert(t.employeeStoreAssignments)
      .values(
        workers.flatMap((employeeId, i) =>
          (i < 4 ? [stores[i]] : stores).map((storeId) => ({
            ...org,
            employeeId,
            storeId,
            assignedBy: 'owner',
            assignedAt: createdAt,
            updatedAt: createdAt,
          })),
        ),
      ),
    db
      .insert(t.recurringAvailabilities)
      .values({
        ...base,
        id: 'mon',
        employeeId: 'worker-a',
        dayOfWeek: 1,
        availabilityType: 'PARTIAL',
        effectiveFrom: '2026-11-01',
        updatedBy: actor,
      }),
    db
      .insert(t.recurringAvailabilityWindows)
      .values({ ...org, id: 'morning', availabilityId: 'mon', startMinute: 540, endMinute: 840 }),
    db
      .insert(t.shifts)
      .values({ ...base, id: 'plan', storeId: 'north', localDate: '2026-11-02', createdBy: actor }),
    db
      .insert(t.shiftRevisions)
      .values({
        ...org,
        id: 'plan-1',
        shiftId: 'plan',
        employeeId: 'worker-a',
        kind: 'ASSIGNED',
        startAt: createdAt,
        endAt: end,
        createdBy: actor,
        createdAt,
      }),
    db.update(t.shifts).set({ draftRevisionId: 'plan-1' }).where(eq(t.shifts.id, 'plan')),
    db.insert(t.attendanceEvents).values([
      { ...event, id: 'in', employeeId: 'worker-a', eventType: 'IN', occurredAt: createdAt, createdAt },
      { ...event, id: 'out', employeeId: 'worker-a', eventType: 'OUT', occurredAt: end, createdAt: end },
      {
        ...event,
        id: 'pending',
        employeeId: 'worker-b',
        eventType: 'IN',
        occurredAt: Date.UTC(2026, 11, 1),
        createdAt: Date.UTC(2026, 11, 1),
      },
      {
        ...event,
        id: 'current',
        employeeId: 'worker-b',
        eventType: 'IN',
        occurredAt: Date.UTC(2026, 11, 2),
        createdAt: Date.UTC(2026, 11, 2),
      },
    ]),
    db.insert(t.workSessions).values([
      {
        ...session,
        id: 'done',
        employeeId: 'worker-a',
        clockInEventId: 'in',
        clockOutEventId: 'out',
        startedAt: createdAt,
        endedAt: end,
        status: 'COMPLETED',
      },
      {
        ...session,
        id: 'missing',
        employeeId: 'worker-b',
        clockInEventId: 'pending',
        startedAt: Date.UTC(2026, 11, 1),
        status: 'INCOMPLETE',
      },
      {
        ...session,
        id: 'live',
        employeeId: 'worker-b',
        clockInEventId: 'current',
        startedAt: Date.UTC(2026, 11, 2),
        status: 'OPEN',
      },
    ]),
    db
      .insert(t.attendanceExceptions)
      .values({
        ...org,
        id: 'gap',
        employeeId: 'worker-b',
        storeId: 'north',
        workSessionId: 'missing',
        exceptionType: 'MISSING_OUT',
        status: 'OPEN',
        detectedAt: Date.UTC(2026, 11, 2),
      }),
    db
      .insert(t.workPolicies)
      .values({
        ...org,
        id: 'fixture',
        storeId: 'north',
        mealDeductionEnabled: 0,
        mealDeductionMinutes: 0,
        mealDeductionMode: 'DAILY',
        minimumWorkMinutes: 0,
        effectiveFrom: '2026-11-01',
        createdBy: 'owner',
        createdAt,
      }),
    db
      .insert(t.workingTimeCalculations)
      .values({
        ...org,
        id: 'calc',
        workSessionId: 'done',
        workPolicyId: 'fixture',
        sessionRevision: 0,
        grossSeconds: 3600,
        deductionSeconds: 0,
        netSeconds: 3600,
        calculationVersion: 'synthetic',
        calculatedAt: end,
      }),
    db
      .insert(t.monthlyClosings)
      .values(
        [11, 12].map((month) => ({
          ...base,
          id: month === 11 ? 'nov' : 'dec',
          storeId: 'north',
          year: 2026,
          month,
        })),
      ),
    db
      .insert(t.workSessionPeriods)
      .values(
        ['done', 'missing', 'live'].map((workSessionId) => ({
          ...org,
          workSessionId,
          monthlyClosingId: workSessionId === 'done' ? 'nov' : 'dec',
        })),
      ),
    db
      .insert(t.monthlyClosingRevisions)
      .values({
        ...org,
        id: 'nov-1',
        monthlyClosingId: 'nov',
        version: 1,
        submittedBy: actor,
        submittedAt: Date.UTC(2026, 11, 1),
      }),
    db.insert(t.monthlyClosingCalculationItems).values({ ...period, calculationId: 'calc' }),
    db
      .insert(t.monthlyClosingSnapshots)
      .values({
        ...period,
        employeeId: 'worker-a',
        employeeName: 'Demo worker-a',
        createdAt: Date.UTC(2026, 11, 1),
      }),
    db
      .update(t.monthlyClosingRevisions)
      .set({ sealedAt: Date.UTC(2026, 11, 1) })
      .where(eq(t.monthlyClosingRevisions.id, 'nov-1')),
    db
      .update(t.monthlyClosings)
      .set({ currentRevisionId: 'nov-1', status: 'SUBMITTED' })
      .where(eq(t.monthlyClosings.id, 'nov')),
    db
      .update(t.monthlyClosingRevisions)
      .set({ approvedAt: Date.UTC(2026, 11, 2), approvedBy: 'office' })
      .where(eq(t.monthlyClosingRevisions.id, 'nov-1')),
    db.update(t.monthlyClosings).set({ status: 'APPROVED' }).where(eq(t.monthlyClosings.id, 'nov')),
  ]);
}
