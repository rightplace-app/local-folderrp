// Bundle stub mirroring the host's usePlatform hook. The bundle webview
// runs in the same Tauri process as the host so navigator UA / platform
// detection produces the same answer; we just don't expose the same
// memoisation infrastructure.
import { useMemo } from "react";

export interface PlatformInfo {
  isMac: boolean;
  isWindows: boolean;
  isLinux: boolean;
}

export function usePlatform(): PlatformInfo {
  return useMemo(() => {
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
    const platform = typeof navigator !== "undefined" ? navigator.platform : "";
    const isMac = /Mac|iPhone|iPad|iPod/.test(platform) || /Mac OS X/.test(ua);
    const isWindows = /Win/.test(platform) || /Windows/.test(ua);
    const isLinux = /Linux/.test(platform) && !/Android/.test(ua);
    return { isMac, isWindows, isLinux };
  }, []);
}
