import { useState } from "react"
import { KeyRound, PowerOff, QrCode, RotateCcw, ShieldCheck } from "lucide-react"
import { useAuth } from "@/auth/useAuth"
import { GateDailyTimingCard } from "@/components/gate/GateDailyTimingCard"
import { GateDeviceKeyDialog } from "@/components/gate/GateDeviceKeyDialog"
import { GateWeeklyTimingCard } from "@/components/gate/GateWeeklyTimingCard"
import { PageContainer } from "@/components/layout/PageContainer"
import { PageHeader } from "@/components/layout/PageHeader"
import { ConfirmDialog } from "@/components/shared/ConfirmDialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import {
  useDeleteGateDailyTiming,
  useDisableGateDevice,
  useGateEffectiveTiming,
  useGateSettings,
  useGateWeeklyTimings,
  useRegisterGateDevice,
  useRotateGateDeviceKey,
  useSaveGateDailyTiming,
  useSaveGateWeeklyTimings,
  useUpdateGateSettings,
} from "@/hooks/useGate"
import type { GateDeviceDto } from "@/types/gate"

function todayLocalDate(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function formatDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}

export function GateTimingPage() {
  const { can } = useAuth()
  const canManage = can("gate:manage")

  const settingsQuery = useGateSettings()
  const weeklyQuery = useGateWeeklyTimings()
  const [selectedDate, setSelectedDate] = useState(todayLocalDate())
  const effectiveQuery = useGateEffectiveTiming(selectedDate)

  const updateSettings = useUpdateGateSettings()
  const registerDevice = useRegisterGateDevice()
  const disableDevice = useDisableGateDevice()
  const rotateKey = useRotateGateDeviceKey()
  const saveWeekly = useSaveGateWeeklyTimings()
  const saveDaily = useSaveGateDailyTiming()
  const deleteDaily = useDeleteGateDailyTiming()

  const [deviceName, setDeviceName] = useState("")
  const [keyDialog, setKeyDialog] = useState<{ deviceName: string; deviceKey: string } | null>(
    null,
  )
  const [deviceToDisable, setDeviceToDisable] = useState<GateDeviceDto | null>(null)

  const settings = settingsQuery.data
  const activeDevice = settings?.activeDevice ?? null
  const disabledDevices = (settings?.devices ?? []).filter((device) => device.status === "DISABLED")

  const handleRegister = () => {
    const name = deviceName.trim()
    if (!name) return
    registerDevice.mutate(name, {
      onSuccess: (result) => {
        setDeviceName("")
        setKeyDialog({ deviceName: result.device.name, deviceKey: result.deviceKey })
      },
    })
  }

  const handleRotate = (device: GateDeviceDto) => {
    rotateKey.mutate(device.id, {
      onSuccess: (result) => {
        setKeyDialog({ deviceName: result.device.name, deviceKey: result.deviceKey })
      },
    })
  }

  return (
    <PageContainer>
      <PageHeader
        title="Gate Timing"
        description="Set QR gate attendance mode, register the single gate device and manage entry and exit windows."
      />

      {settingsQuery.isPending && (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Loading gate settings…
        </p>
      )}

      {settingsQuery.isError && (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-8 text-center">
          <p className="text-sm text-muted-foreground">Could not load gate settings.</p>
          <Button variant="outline" size="sm" onClick={() => void settingsQuery.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {settings && (
        <>
          <section className="rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <QrCode className="mt-0.5 size-5 text-muted-foreground" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-semibold">QR gate attendance</h2>
                  <p className="text-xs text-muted-foreground">
                    Off by default. Manual class attendance stays the default when this is off.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={settings.qrEnabled ? "default" : "secondary"}>
                  {settings.qrEnabled ? "Enabled" : "Disabled"}
                </Badge>
                <Switch
                  checked={settings.qrEnabled}
                  disabled={!canManage || updateSettings.isPending}
                  onCheckedChange={(checked) => updateSettings.mutate({ qrEnabled: checked })}
                  aria-label="Enable QR gate attendance"
                />
              </div>
            </div>
          </section>

          <section className="rounded-lg border bg-card">
            <div className="border-b p-4">
              <h2 className="text-sm font-semibold">Gate device</h2>
              <p className="text-xs text-muted-foreground">
                One active gate device per school. The device key is stored hashed and shown only
                once.
              </p>
            </div>

            <div className="flex flex-col gap-4 p-4">
              {activeDevice ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="mt-0.5 size-5 text-emerald-600" aria-hidden="true" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium">{activeDevice.name}</p>
                        <Badge variant="secondary">Active</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Key ending ••••{activeDevice.keyHint} · Registered{" "}
                        {formatDateTime(activeDevice.registeredAt)}
                      </p>
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={rotateKey.isPending}
                        onClick={() => handleRotate(activeDevice)}
                      >
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        Rotate key
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={disableDevice.isPending}
                        onClick={() => setDeviceToDisable(activeDevice)}
                      >
                        <PowerOff className="size-3.5" aria-hidden="true" />
                        Disable
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-3 rounded-lg border border-dashed p-4">
                  <p className="text-sm text-muted-foreground">
                    No active gate device. Register one to get its device key.
                  </p>
                  {canManage && (
                    <form
                      className="flex flex-wrap items-end gap-2"
                      onSubmit={(event) => {
                        event.preventDefault()
                        handleRegister()
                      }}
                    >
                      <div className="flex flex-col gap-1">
                        <label
                          className="text-xs font-medium text-muted-foreground"
                          htmlFor="gate-device-name"
                        >
                          Device name
                        </label>
                        <Input
                          id="gate-device-name"
                          value={deviceName}
                          maxLength={80}
                          placeholder="e.g. Main Gate Tablet"
                          onChange={(event) => setDeviceName(event.target.value)}
                          className="h-8 w-[220px]"
                        />
                      </div>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={!deviceName.trim() || registerDevice.isPending}
                      >
                        <KeyRound className="size-3.5" aria-hidden="true" />
                        {registerDevice.isPending ? "Registering…" : "Register device"}
                      </Button>
                    </form>
                  )}
                </div>
              )}

              {disabledDevices.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-medium text-muted-foreground">
                    Disabled devices
                  </p>
                  <div className="flex flex-col gap-2">
                    {disabledDevices.map((device) => (
                      <div
                        key={device.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-sm"
                      >
                        <span>{device.name}</span>
                        <span className="text-xs text-muted-foreground">
                          Key ending ••••{device.keyHint}
                          {device.disabledAt ? ` · Disabled ${formatDateTime(device.disabledAt)}` : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {weeklyQuery.isPending && (
            <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              Loading weekly timing…
            </p>
          )}

          {weeklyQuery.isError && (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-8 text-center">
              <p className="text-sm text-muted-foreground">Could not load weekly timing.</p>
              <Button variant="outline" size="sm" onClick={() => void weeklyQuery.refetch()}>
                Try again
              </Button>
            </div>
          )}

          {weeklyQuery.data && (
            <GateWeeklyTimingCard
              weekly={weeklyQuery.data.weekly}
              canManage={canManage}
              isSaving={saveWeekly.isPending}
              onSave={(days) => saveWeekly.mutate(days)}
            />
          )}

          <GateDailyTimingCard
            date={selectedDate}
            onDateChange={setSelectedDate}
            effective={effectiveQuery.data}
            isLoading={effectiveQuery.isPending}
            canManage={canManage}
            isSaving={saveDaily.isPending}
            isDeleting={deleteDaily.isPending}
            onSave={(payload) => saveDaily.mutate({ date: selectedDate, payload })}
            onReset={() => deleteDaily.mutate(selectedDate)}
          />
        </>
      )}

      <GateDeviceKeyDialog
        open={keyDialog !== null}
        deviceName={keyDialog?.deviceName ?? ""}
        deviceKey={keyDialog?.deviceKey ?? ""}
        onClose={() => setKeyDialog(null)}
      />

      <ConfirmDialog
        open={deviceToDisable !== null}
        onOpenChange={(open) => !open && setDeviceToDisable(null)}
        title="Disable gate device?"
        description={
          deviceToDisable
            ? `"${deviceToDisable.name}" will stop working at the gate. You can register a new device later.`
            : ""
        }
        confirmLabel="Disable device"
        pendingLabel="Disabling…"
        isPending={disableDevice.isPending}
        onConfirm={() => {
          if (!deviceToDisable) return
          disableDevice.mutate(deviceToDisable.id, {
            onSuccess: () => setDeviceToDisable(null),
          })
        }}
      />
    </PageContainer>
  )
}
