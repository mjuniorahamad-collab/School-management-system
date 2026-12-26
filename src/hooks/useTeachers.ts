import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { teachersService } from "@/services/teachersService"
import type { TeacherDetail, TeacherFormPayload, TeachersQuery } from "@/types/teachers"

const TEACHERS_QUERY_KEY = ["teachers"] as const

const QUERY_KEYS = {
  list: (query: TeachersQuery) => ["teachers", "list", query] as const,
  detail: (id: string) => ["teachers", "detail", id] as const,
  meta: ["teachers", "meta"] as const,
  me: ["teachers", "me"] as const,
}

export function useTeachers(query: TeachersQuery, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: QUERY_KEYS.list(query),
    queryFn: () => teachersService.list(query),
    placeholderData: (previous) => previous,
    enabled: options.enabled ?? true,
  })
}

export function useTeacher(id: string | undefined) {
  return useQuery({
    queryKey: QUERY_KEYS.detail(id ?? ""),
    queryFn: () => teachersService.get(id!),
    enabled: Boolean(id),
  })
}

export function useTeacherMeta() {
  return useQuery({
    queryKey: QUERY_KEYS.meta,
    queryFn: () => teachersService.meta(),
    staleTime: 5 * 60_000,
  })
}

/** The signed-in user's own linked teacher profile (profile + assignments). */
export function useTeacherMe() {
  return useQuery({
    queryKey: QUERY_KEYS.me,
    queryFn: () => teachersService.me(),
  })
}

export function useCreateTeacher() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: TeacherFormPayload) => teachersService.create(payload),
    onSuccess: (teacher) => {
      queryClient.invalidateQueries({ queryKey: TEACHERS_QUERY_KEY })
      toast.success("Teacher created", {
        description: `${teacher.name} (${teacher.employeeId})`,
      })
    },
    onError: (error: Error) => {
      toast.error("Could not create teacher", { description: error.message })
    },
  })
}

export function useUpdateTeacher(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: Partial<TeacherFormPayload>) => teachersService.update(id, payload),
    onSuccess: (teacher) => {
      queryClient.invalidateQueries({ queryKey: TEACHERS_QUERY_KEY })
      queryClient.setQueryData(QUERY_KEYS.detail(id), teacher)
      toast.success("Teacher updated", { description: teacher.name })
    },
    onError: (error: Error) => {
      toast.error("Could not update teacher", { description: error.message })
    },
  })
}

/** Upload/replace + remove mutations for a teacher's profile photo. */
export function useTeacherPhoto(id: string) {
  const queryClient = useQueryClient()

  const patchPhotoUrl = (photoUrl: string | null) => {
    queryClient.setQueryData<TeacherDetail>(QUERY_KEYS.detail(id), (current) =>
      current ? { ...current, photoUrl } : current,
    )
    queryClient.invalidateQueries({ queryKey: TEACHERS_QUERY_KEY })
  }

  const upload = useMutation({
    mutationFn: (file: File) => teachersService.uploadPhoto(id, file),
    onSuccess: (result) => {
      patchPhotoUrl(result.photoUrl)
      toast.success("Photo updated", { description: "The profile photo was saved." })
    },
    onError: (error: Error) => {
      toast.error("Could not upload photo", { description: error.message })
    },
  })

  const remove = useMutation({
    mutationFn: () => teachersService.removePhoto(id),
    onSuccess: (result) => {
      patchPhotoUrl(result.photoUrl)
      toast.success("Photo removed", { description: "The profile photo was removed." })
    },
    onError: (error: Error) => {
      toast.error("Could not remove photo", { description: error.message })
    },
  })

  return {
    uploadPhoto: upload.mutate,
    removePhoto: remove.mutate,
    isUploading: upload.isPending,
    isRemoving: remove.isPending,
  }
}
