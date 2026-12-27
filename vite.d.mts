import type { PluginOption } from 'vite'

export declare function solidReactCompat(options?: {
  /** Skip prebundling while developing the compatibility runtime. */
  liveSource?: boolean
}): PluginOption
