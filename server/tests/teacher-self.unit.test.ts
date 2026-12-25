import { describe, expect, it } from "vitest"
import { requireSelfTeacherId, teacherSelfWhere } from "../src/modules/teachers/teacher.scope.js"

function fakePrisma(row: { id: string } | null) {
  const calls: unknown[] = []
  return {
    calls,
    client: {
      teacher: {
        findFirst: async (args: unknown) => {
          calls.push(args)
          return row
        },
      },
    },
  }
}

describe("teacherSelfWhere", () => {
  it("pins the lookup to the caller's school and user id", () => {
    expect(teacherSelfWhere("school-1", "user-1")).toEqual({
      schoolId: "school-1",
      userId: "user-1",
    })
  })
})

describe("requireSelfTeacherId", () => {
  it("returns the linked teacher id using only the caller's school and user", async () => {
    const fake = fakePrisma({ id: "teacher-1" })
    const id = await requireSelfTeacherId(fake.client as never, {
      schoolId: "school-1",
      userId: "user-1",
    })
    expect(id).toBe("teacher-1")
    expect(fake.calls).toEqual([
      { where: { schoolId: "school-1", userId: "user-1" }, select: { id: true } },
    ])
  })

  it("rejects an account with no linked teacher profile with 403", async () => {
    const fake = fakePrisma(null)
    await expect(
      requireSelfTeacherId(fake.client as never, { schoolId: "school-1", userId: "user-1" }),
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" })
  })
})
