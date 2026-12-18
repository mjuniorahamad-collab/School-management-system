import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { settingsService } from "@/services/settingsService"
import type { SchoolSettings } from "@/types/settings"

export function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: () => settingsService.get(),
  })
}

export function useUpdateSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: Partial<SchoolSettings>) => settingsService.update(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] })
      // The branding projection (chrome, receipts, ID cards, report cards)
      // derives from the same SchoolSetting rows; always refresh it so profile
      // edits (name, contact, address, logo) apply immediately.
      queryClient.invalidateQueries({ queryKey: ["branding"] })
      toast.success("Settings saved")
    },
    onError: (error: Error) => {
      toast.error("Could not save settings", { description: error.message })
    },
  })
}
