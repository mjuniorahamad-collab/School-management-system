import { useCallback, useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  QrCode,
  RefreshCw,
  WifiOff,
  XCircle,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  GATE_KIOSK_KEY_STORAGE,
  GATE_KIOSK_QUEUE_STORAGE,
  GateKioskError,
  gateKioskService,
} from "@/services/gateKioskService"
import type { GateScanResponseDto } from "@/types/gate"

interface QueuedScan {
  id: string
  cardToken: string
  localDate: string
  localTime: string
}

interface RecentScan {
  key: string
  result: GateScanResponseDto
}

function pad(value: number): string {
  return String(value).padStart(2, "0")
}

function localDateString(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function localTimeString(date: Date = new Date()): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID()
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function readStoredKey(): string {
  try {
    return window.localStorage.getItem(GATE_KIOSK_KEY_STORAGE) ?? ""
  } catch {
    return ""
  }
}

function readQueue(): QueuedScan[] {
  try {
    const raw = window.localStorage.getItem(GATE_KIOSK_QUEUE_STORAGE)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is QueuedScan =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as QueuedScan).id === "string" &&
        typeof (item as QueuedScan).cardToken === "string" &&
        typeof (item as QueuedScan).localDate === "string" &&
        typeof (item as QueuedScan).localTime === "string",
    )
  } catch {
    return []
  }
}

function writeQueue(items: QueuedScan[]): void {
  try {
    window.localStorage.setItem(GATE_KIOSK_QUEUE_STORAGE, JSON.stringify(items))
  } catch {
    // Storage can be full or blocked; the on-screen notice still shows the item.
  }
}

function resultTone(result: GateScanResponseDto): "green" | "amber" | "red" {
  if (result.result === "ACCEPTED") return "green"
  if (
    result.result === "DUPLICATE" ||
    result.result === "OUTSIDE_WINDOW" ||
    result.result === "NON_SCHOOL_DAY"
  ) {
    return "amber"
  }
  return "red"
}

function ResultCard({ result }: { result: GateScanResponseDto }) {
  const tone = resultTone(result)
  const frame =
    tone === "green"
      ? "border-emerald-500/60 bg-emerald-500/10"
      : tone === "amber"
        ? "border-amber-500/60 bg-amber-500/10"
        : "border-red-500/60 bg-red-500/10"
  const Icon = tone === "green" ? CheckCircle2 : tone === "amber" ? AlertTriangle : XCircle

  return (
    <section
      className={`flex flex-col items-center gap-2 rounded-2xl border-2 p-6 text-center ${frame}`}
      aria-live="polite"
    >
      <Icon
        className={
          tone === "green"
            ? "size-12 text-emerald-500"
            : tone === "amber"
              ? "size-12 text-amber-500"
              : "size-12 text-red-500"
        }
        aria-hidden="true"
      />
      {result.student ? (
        <>
          <p className="text-2xl font-bold sm:text-3xl">{result.student.name}</p>
          <p className="text-sm text-slate-300">
            {result.student.admissionNumber}
            {result.student.className
              ? ` · ${result.student.className}${result.student.sectionName ? ` (${result.student.sectionName})` : ""}`
              : ""}
          </p>
        </>
      ) : null}
      <p className="text-lg font-semibold sm:text-xl">{result.message}</p>
      <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
        {result.direction !== "NONE" && (
          <Badge variant={result.direction === "ENTRY" ? "default" : "secondary"}>
            {result.direction === "ENTRY" ? "Entry" : "Exit"}
          </Badge>
        )}
        {result.attendanceStatus && (
          <Badge variant={result.attendanceStatus === "LATE" ? "secondary" : "default"}>
            Attendance: {result.attendanceStatus}
          </Badge>
        )}
        {result.cardNumber && <Badge variant="outline">{result.cardNumber}</Badge>}
        <span className="inline-flex items-center gap-1 text-slate-400">
          <Clock className="size-3" aria-hidden="true" />
          {result.gateTime}
        </span>
      </div>
    </section>
  )
}

export function GateKioskPage() {
  const queryClient = useQueryClient()
  const [deviceKey, setDeviceKey] = useState<string>(() => readStoredKey())
  const [keyInput, setKeyInput] = useState("")
  const [keyError, setKeyError] = useState("")
  const [scanInput, setScanInput] = useState("")
  const [recent, setRecent] = useState<RecentScan[]>([])
  const [queue, setQueue] = useState<QueuedScan[]>(() => readQueue())
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const flushingRef = useRef(false)
  const scanInputRef = useRef<HTMLInputElement>(null)

  const statusQuery = useQuery({
    queryKey: ["gate", "kiosk", "status", deviceKey],
    queryFn: () => gateKioskService.getStatus(deviceKey, localDateString()),
    enabled: Boolean(deviceKey),
    retry: false,
    refetchOnWindowFocus: false,
  })

  const status = statusQuery.data
  const statusError =
    statusQuery.error instanceof GateKioskError ? statusQuery.error : null

  const startKiosk = () => {
    const key = keyInput.trim()
    if (!key) return
    setKeyError("")
    try {
      window.localStorage.setItem(GATE_KIOSK_KEY_STORAGE, key)
    } catch {
      setKeyError("Could not save the key on this device.")
      return
    }
    setDeviceKey(key)
    setKeyInput("")
  }

  const changeKey = () => {
    try {
      window.localStorage.removeItem(GATE_KIOSK_KEY_STORAGE)
    } catch {
      // Ignore storage errors; the in-memory key is still cleared below.
    }
    setDeviceKey("")
    setKeyError("")
    setNotice("")
    queryClient.removeQueries({ queryKey: ["gate", "kiosk", "status"] })
  }

  const enqueue = useCallback((item: QueuedScan) => {
    setQueue((current) => {
      const next = [...current, item]
      writeQueue(next)
      return next
    })
  }, [])

  const pushRecent = useCallback((key: string, result: GateScanResponseDto) => {
    setRecent((current) => [{ key, result }, ...current].slice(0, 8))
  }, [])

  const flushQueue = useCallback(async () => {
    if (!deviceKey || flushingRef.current) return
    let pending = readQueue()
    if (pending.length === 0) return
    flushingRef.current = true
    try {
      while (pending.length > 0) {
        const item = pending[0]
        try {
          const result = await gateKioskService.scan(deviceKey, {
            cardToken: item.cardToken,
            localDate: item.localDate,
            localTime: item.localTime,
          })
          pending = pending.slice(1)
          writeQueue(pending)
          setQueue(pending)
          pushRecent(item.id, result)
        } catch (error) {
          if (error instanceof GateKioskError && error.status === 0) break
          // The server answered with a rejection (bad key, QR disabled, validation).
          pending = pending.slice(1)
          writeQueue(pending)
          setQueue(pending)
          if (error instanceof GateKioskError) {
            setNotice(error.message)
            if (error.status === 401) {
              changeKey()
              setKeyError(error.message)
              break
            }
          }
        }
      }
    } finally {
      flushingRef.current = false
    }
  }, [deviceKey, pushRecent])

  useEffect(() => {
    if (!deviceKey) return
    const tryFlush = () => {
      if (navigator.onLine) void flushQueue()
    }
    tryFlush()
    window.addEventListener("online", tryFlush)
    const timer = window.setInterval(tryFlush, 20_000)
    return () => {
      window.removeEventListener("online", tryFlush)
      window.clearInterval(timer)
    }
  }, [deviceKey, flushQueue])

  useEffect(() => {
    if (deviceKey && status?.qrEnabled && !busy) {
      scanInputRef.current?.focus()
    }
  }, [deviceKey, status?.qrEnabled, busy, recent.length])

  const handleScan = async (rawToken: string) => {
    const token = rawToken.trim()
    if (!token || !deviceKey || busy) return
    const now = new Date()
    const payload = {
      cardToken: token,
      localDate: localDateString(now),
      localTime: localTimeString(now),
    }
    setBusy(true)
    setNotice("")
    try {
      const result = await gateKioskService.scan(deviceKey, payload)
      pushRecent(newId(), result)
      setScanInput("")
      void statusQuery.refetch()
    } catch (error) {
      if (error instanceof GateKioskError && error.status === 0) {
        enqueue({ id: newId(), ...payload })
        setScanInput("")
        setNotice("No internet. Scan saved on this device and will sync automatically.")
      } else if (error instanceof GateKioskError) {
        if (error.status === 401) {
          changeKey()
          setKeyError(error.message)
        } else {
          setNotice(error.message)
        }
        setScanInput("")
      } else {
        setNotice("Scan failed. Try again.")
      }
    } finally {
      setBusy(false)
    }
  }

  if (!deviceKey) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 p-4 text-slate-100">
        <form
          className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl"
          onSubmit={(event) => {
            event.preventDefault()
            startKiosk()
          }}
        >
          <div className="mb-4 flex items-center gap-2">
            <QrCode className="size-6 text-indigo-400" aria-hidden="true" />
            <h1 className="text-xl font-semibold">Gate Kiosk</h1>
          </div>
          <p className="mb-4 text-sm text-slate-300">
            Enter the gate device key shown once on the Gate Timing page. The key is saved on this
            device only.
          </p>
          {keyError && (
            <p className="mb-3 rounded-lg border border-red-500/40 bg-red-500/10 p-2 text-sm text-red-300">
              {keyError}
            </p>
          )}
          <label className="mb-1 block text-xs font-medium text-slate-400" htmlFor="kiosk-device-key">
            Device key
          </label>
          <Input
            id="kiosk-device-key"
            value={keyInput}
            onChange={(event) => setKeyInput(event.target.value)}
            placeholder="gd_..."
            autoComplete="off"
            spellCheck={false}
            className="h-11 border-slate-700 bg-slate-950 font-mono text-slate-100 placeholder:text-slate-600"
          />
          <Button type="submit" className="mt-4 h-11 w-full" disabled={!keyInput.trim()}>
            <KeyRound className="size-4" aria-hidden="true" />
            Start kiosk
          </Button>
        </form>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-5 text-slate-100">
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">
              {status?.schoolName ?? "Gate Kiosk"}
            </h1>
            <p className="text-xs text-slate-400">
              {status?.deviceName ?? "Gate device"}
              {status ? ` · Today's scans: ${status.todayScanCount}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-slate-700 bg-transparent text-slate-200 hover:bg-slate-800"
              onClick={() => void statusQuery.refetch()}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Refresh
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-slate-700 bg-transparent text-slate-200 hover:bg-slate-800"
              onClick={changeKey}
            >
              Change key
            </Button>
          </div>
        </header>

        {statusQuery.isPending && (
          <p className="rounded-xl border border-slate-800 p-6 text-center text-sm text-slate-400">
            Loading gate status…
          </p>
        )}

        {statusError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">
            <span>{statusError.message}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-red-400/40 bg-transparent text-red-100 hover:bg-red-500/20"
              onClick={() => void statusQuery.refetch()}
            >
              Try again
            </Button>
          </div>
        )}

        {status && (
          <section className="grid gap-2 rounded-xl border border-slate-800 bg-slate-900 p-4 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-slate-400">Status</p>
              <Badge variant={status.qrEnabled ? "default" : "secondary"}>
                {status.qrEnabled ? "QR gate enabled" : "QR gate disabled"}
              </Badge>
            </div>
            <div>
              <p className="text-xs text-slate-400">Entry window</p>
              <p className="font-medium">
                {status.today.isSchoolDay
                  ? `${status.today.entryStart} – ${status.today.entryEnd} · late after ${status.today.lateCutoff}`
                  : "Not a school day"}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Exit window</p>
              <p className="font-medium">
                {status.today.isSchoolDay
                  ? `${status.today.exitStart} – ${status.today.exitEnd}`
                  : "—"}
              </p>
            </div>
          </section>
        )}

        {status && !status.qrEnabled && (
          <section className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
            QR gate attendance is off for this school. Enable it on the Gate Timing page.
          </section>
        )}

        {status?.qrEnabled && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              void handleScan(scanInput)
            }}
          >
            <label className="text-xs font-medium text-slate-400" htmlFor="kiosk-scan-input">
              Scan student card QR
            </label>
            <Input
              id="kiosk-scan-input"
              ref={scanInputRef}
              value={scanInput}
              onChange={(event) => setScanInput(event.target.value)}
              disabled={busy}
              placeholder="Scan QR or paste card token…"
              autoComplete="off"
              autoFocus
              spellCheck={false}
              className="h-14 border-slate-700 bg-slate-900 font-mono text-lg text-slate-100 placeholder:text-slate-600"
            />
            <Button type="submit" size="lg" className="h-12" disabled={busy || !scanInput.trim()}>
              {busy ? "Checking…" : "Submit scan"}
            </Button>
          </form>
        )}

        {queue.length > 0 && (
          <p className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
            <WifiOff className="size-4" aria-hidden="true" />
            {queue.length} scan(s) waiting to sync. Keep the kiosk online.
          </p>
        )}

        {notice && (
          <p className="rounded-xl border border-slate-700 bg-slate-900 p-3 text-sm text-slate-200">
            {notice}
          </p>
        )}

        {status?.qrEnabled && recent[0] && <ResultCard result={recent[0].result} />}

        {recent.length > 1 && (
          <section className="rounded-xl border border-slate-800 bg-slate-900">
            <p className="border-b border-slate-800 p-3 text-xs font-medium text-slate-400">
              Recent scans
            </p>
            <ul className="divide-y divide-slate-800">
              {recent.slice(1).map((item) => {
                const tone = resultTone(item.result)
                return (
                  <li key={item.key} className="flex items-center justify-between gap-3 p-3 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {item.result.student?.name ?? "Unknown card"}
                      </p>
                      <p className="text-xs text-slate-400">{item.result.message}</p>
                    </div>
                    <span
                      className={
                        tone === "green"
                          ? "text-emerald-400"
                          : tone === "amber"
                            ? "text-amber-400"
                            : "text-red-400"
                      }
                    >
                      {item.result.gateTime}
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </div>
    </main>
  )
}
