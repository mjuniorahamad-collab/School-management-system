import * as QRCode from "qrcode"

/**
 * Renders an opaque card token to a QR data URL. Used both by the on-screen
 * preview and by the print sheet, so both always show the same code.
 */
export function makeQrDataUrl(value: string): Promise<string> {
  return QRCode.toDataURL(value, {
    errorCorrectionLevel: "M",
    margin: 0,
    width: 256,
  })
}
