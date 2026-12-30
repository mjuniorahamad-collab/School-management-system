import { API_BASE_URL, unwrapApiData } from "@/lib/apiClient"
import type {
  GateKioskStatusDto,
  GateScanRequestPayload,
  GateScanResponseDto,
} from "@/types/gate"

export const GATE_KIOSK_KEY_STORAGE = "sms.gateKiosk.deviceKey"
export const GATE_KIOSK_QUEUE_STORAGE = "sms.gateKiosk.queue"

export class GateKioskError extends Error {
  readonly status: number
  readonly code?: string

  constructor(status: number, message: string, code?: string) {
    super(message)
    this.name = "GateKioskError"
    this.status = status
    this.code = code
  }
}

async function kioskRequest<T>(
  deviceKey: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10_000)
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "X-Gate-Device-Key": deviceKey,
      },
      // Same-origin cookies stay on the request so host-level access gates (for
      // example a preview proxy) keep working. The API itself authenticates the
      // kiosk only through the device key header.
      credentials: "same-origin",
      signal: controller.signal,
    })
  } catch {
    throw new GateKioskError(0, "No internet connection", "NETWORK_ERROR")
  } finally {
    clearTimeout(timer)
  }

  const text = await response.text()
  interface KioskEnvelope<TData> {
    data?: TData
    error?: { message?: string; code?: string }
  }
  let body: KioskEnvelope<T> | null = null
  if (text) {
    try {
      body = JSON.parse(text) as KioskEnvelope<T>
    } catch {
      body = null
    }
  }

  if (!response.ok) {
    throw new GateKioskError(
      response.status,
      body?.error?.message ?? `Request failed with status ${response.status}`,
      body?.error?.code,
    )
  }
  return unwrapApiData<T>(body)
}

export const gateKioskService = {
  getStatus(deviceKey: string, date: string): Promise<GateKioskStatusDto> {
    return kioskRequest<GateKioskStatusDto>(
      deviceKey,
      `/gate/kiosk/status?date=${encodeURIComponent(date)}`,
    )
  },
  scan(deviceKey: string, payload: GateScanRequestPayload): Promise<GateScanResponseDto> {
    return kioskRequest<GateScanResponseDto>(deviceKey, "/gate/scan", {
      method: "POST",
      body: JSON.stringify(payload),
    })
  },
}
