import { networkInterfaces } from 'os'
import QRCode from 'qrcode'
import type { NetworkInterfaceInfo } from '@shared/schemas'

export function listLanInterfaces(): NetworkInterfaceInfo[] {
  const nets = networkInterfaces()
  const result: NetworkInterfaceInfo[] = []

  for (const [name, entries] of Object.entries(nets)) {
    if (!entries) continue
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        result.push({ name, address: entry.address })
      }
    }
  }

  return result
}

export function buildPairingUrls(
  port: number,
  bindAddress: string,
  interfaces: NetworkInterfaceInfo[] = listLanInterfaces()
): string[] {
  if (bindAddress !== '0.0.0.0' && bindAddress !== '::') {
    return [`http://${bindAddress}:${port}/pair`]
  }

  const urls = interfaces.map((iface) => `http://${iface.address}:${port}/pair`)
  if (urls.length === 0) {
    urls.push(`http://127.0.0.1:${port}/pair`)
  }
  return urls
}

export async function generateQrDataUrl(url: string): Promise<string> {
  try {
    return await QRCode.toDataURL(url, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 240,
      color: {
        dark: '#0a0a0a',
        light: '#ffffff'
      }
    })
  } catch {
    return ''
  }
}
