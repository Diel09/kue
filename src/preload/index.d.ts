import type { ChurchScreenBridge } from './index'

declare global {
  interface Window {
    churchScreen: ChurchScreenBridge
  }
}

export {}
