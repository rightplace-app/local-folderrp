// Bundle stub for the host's useModuleIcon hook (reads the registered
// resource icon for a given module/resource type). Returns null in the
// bundle — call sites typically have a fallback icon.
import type { ComponentType } from "react";

export function useModuleIcon(_moduleType?: string | null): ComponentType<{ size?: number }> | null {
  return null;
}
