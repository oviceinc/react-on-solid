import type { PluginOption } from 'vite'

export declare function reactOnSolid(options?: {
  /** Skip prebundling while developing the compatibility runtime. */
  liveSource?: boolean
}): PluginOption
