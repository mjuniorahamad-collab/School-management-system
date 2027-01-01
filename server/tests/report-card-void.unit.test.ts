// Database-free tests for the report-card VOID transition and lifecycle audit.
// The Prisma access layer is mocked at `lib/database.js`, so this suite never
// imports a live client and never touches the database.
//
// It asserts: only an ISSUED card can be voided, the student-scope lock is
// taken before any state change, the VOID flip stores who/when/why with a
// status-guarded compare-and-swap, and a STATUS_CHANGE audit row is written for
// the REPORT_CARD entity in the same transaction.

import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../src/lib/database.js", () => ({
  getPrisma: vi.fn(),
  disconnectDatabase: vi.fn(),
}))

import { getPrisma } from "../src/lib/database.js"
import { ApiError } from "../src/lib/ApiError.js"
import { voidReportCard } from "../src/modules/report-cards/report-card.service.js"

const mockGetPrisma = vi.mocked(getPrisma)

const SCHOOL_ID = "00000000-0000-4000-8000-0000000000a1"
const SESSION_ID = "00000000-0000-4000-8000-0000000000b1"
const STUDENT_ID = "00000000-0000-4000-8000-0000000000d1"
const ACTOR_ID = "00000000-0000-4000-8000-0000000000e1"
const CARD_ID = "00000000-0000-4000-8000-0000000030f1"

const ACTOR = {
  schoolId: SCHOOL_ID,
  userId: ACTOR_ID,
  name: "Principal",
  email: "principal@example.com",
  roles: ["PRINCIPAL"],
}

interface CardFixture {
  id: string
  version: number
  status: string
  schoolId: string
  academicSessionId: string
  studentId: string
  snapshotHash: string | null
}

function cardFixture(overrides: Partial<CardFixture> = {}): CardFixture {
  return {
    id: CARD_ID,
    version: 2,
    status: "ISSUED",
    schoolId: SCHOOL_ID,
    academicSessionId: SESSION_ID,
    studentId: STUDENT_ID,
    snapshotHash: "hash-2",
    ...overrides,
  }
}

interface HarnessOptions {
  status?: string
  updateCount?: number
}

function makeHarness(options: HarnessOptions = {}) {
  const calls: string[] = []
  const card = cardFixture({ status: options.status ?? "ISSUED" })
  let cardReadCount = 0

  const reportCard = {
    findFirst: vi.fn(async (args?: { include?: unknown }) => {
      if (cardReadCount === 0) {
        cardReadCount += 1
        calls.push("reportCard.findFirst:scope")
        return { academicSessionId: SESSION_ID, studentId: STUDENT_ID }
      }
      if (args?.include) {
        calls.push("reportCard.findFirst:return")
        return card
      }
      calls.push("reportCard.findFirst:card")
      return card
    }),
    updateMany: vi.fn(async () => {
      calls.push("reportCard.updateMany")
      return { count: options.updateCount ?? 1 }
    }),
  }

  const auditLog = {
    create: vi.fn(async () => {
      calls.push("auditLog.create")
      return { id: "audit-1" }
    }),
  }

  const tx = {
    reportCard,
    auditLog,
    $queryRaw: vi.fn(async () => {
      calls.push("lock")
      return []
    }),
  }

  const prisma = {
    ...tx,
    $transaction: vi.fn(async (fn: (client: unknown) => Promise<unknown>) => fn(tx)),
  }

  mockGetPrisma.mockResolvedValue(prisma as unknown as Awaited<ReturnType<typeof getPrisma>>)
  return { calls, updateMany: reportCard.updateMany, auditCreate: auditLog.create }
}

async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
    return null
  } catch (error) {
    return error
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("voidReportCard — transition", () => {
  it("voids an ISSUED card with a compare-and-swap, stamping who/when/why", async () => {
    const harness = makeHarness()

    const voided = (await voidReportCard(CARD_ID, ACTOR, "Wrong student name")) as CardFixture

    expect(voided.status).toBe("ISSUED") // returned row is the mocked card
    const update = harness.updateMany.mock.calls[0]?.[0] as {
      where: Record<string, unknown>
      data: Record<string, unknown>
    }
    expect(update.where).toEqual({ id: CARD_ID, schoolId: SCHOOL_ID, status: "ISSUED" })
    expect(update.data.status).toBe("VOID")
    expect(update.data.voidedAt).toBeInstanceOf(Date)
    expect(update.data.voidedByUserId).toBe(ACTOR_ID)
    expect(update.data.voidReason).toBe("Wrong student name")
  })

  it("takes the student-scope lock before reading card state or flipping status", async () => {
    const harness = makeHarness()
    await voidReportCard(CARD_ID, ACTOR, "Wrong student name")
    expect(harness.calls.indexOf("lock")).toBeLessThan(
      harness.calls.indexOf("reportCard.findFirst:card"),
    )
    expect(harness.calls.indexOf("lock")).toBeLessThan(
      harness.calls.indexOf("reportCard.updateMany"),
    )
  })

  it("writes a STATUS_CHANGE audit row for the REPORT_CARD entity", async () => {
    const harness = makeHarness()
    await voidReportCard(CARD_ID, ACTOR, "Wrong student name")
    expect(harness.auditCreate).toHaveBeenCalledTimes(1)
    const input = harness.auditCreate.mock.calls[0]?.[0] as {
      data: {
        action: string
        entityType: string
        entityId: string
        metadata: Record<string, unknown>
      }
    }
    expect(input.data.action).toBe("STATUS_CHANGE")
    expect(input.data.entityType).toBe("REPORT_CARD")
    expect(input.data.entityId).toBe(CARD_ID)
    expect(input.data.metadata.reason).toBe("Wrong student name")
  })

  it("rejects voiding a card that is not ISSUED", async () => {
    const harness = makeHarness({ status: "SUPERSEDED" })
    const error = await captureError(voidReportCard(CARD_ID, ACTOR, "Wrong student name"))
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).code).toBe("REPORT_CARD_INVALID_STATE")
    expect(harness.updateMany).not.toHaveBeenCalled()
    expect(harness.auditCreate).not.toHaveBeenCalled()
  })

  it("rejects a lost race when the guarded update flips nothing", async () => {
    const harness = makeHarness({ updateCount: 0 })
    const error = await captureError(voidReportCard(CARD_ID, ACTOR, "Wrong student name"))
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).code).toBe("REPORT_CARD_INVALID_STATE")
    expect(harness.auditCreate).not.toHaveBeenCalled()
  })
})
