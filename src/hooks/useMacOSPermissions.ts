import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  isMacOSPermissionApproved,
  unsupportedMacOSPermissionStatus,
  type MacOSPermissionId,
  type MacOSPermissionStatus,
  type PermissionGuideCopy,
} from "../utils/permissions";

export {
  buildPermissionGuideCopy,
  isMacOSPermissionApproved,
  type MacOSPermissionId,
  type MacOSPermissionItem,
  type MacOSPermissionStatus,
  type PermissionGuideCopy,
} from "../utils/permissions";

export interface RequestPermissionOptions {
  guideCopy?: PermissionGuideCopy;
  openGuideAlways?: boolean;
}

export function useMacOSPermissions(
  enabled: boolean,
  onAutoApproved?: (status: MacOSPermissionStatus) => void,
) {
  const [permissions, setPermissions] = useState<MacOSPermissionStatus>(
    unsupportedMacOSPermissionStatus,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const onAutoApprovedRef = useRef(onAutoApproved);
  onAutoApprovedRef.current = onAutoApproved;

  const refreshPermissions = useCallback(async () => {
    if (!enabled) {
      setPermissions(unsupportedMacOSPermissionStatus);
      return unsupportedMacOSPermissionStatus;
    }

    setLoading(true);
    setError("");
    try {
      const next = await invoke<MacOSPermissionStatus>(
        "get_macos_permission_status",
      );
      setPermissions(next);
      return next;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  const requestPermission = useCallback(
    async (
      permissionId: MacOSPermissionId,
      options?: RequestPermissionOptions,
    ) => {
      if (!enabled) {
        setPermissions(unsupportedMacOSPermissionStatus);
        return unsupportedMacOSPermissionStatus;
      }

      setLoading(true);
      setError("");
      try {
        const next = await invoke<MacOSPermissionStatus>(
          "request_macos_permission",
          {
            permissionId,
            guideCopy: options?.guideCopy,
            openGuideAlways: options?.openGuideAlways ?? false,
          },
        );
        setPermissions(next);
        return next;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [enabled],
  );

  const dismissPermissionGuide = useCallback(async () => {
    if (!enabled) {
      return;
    }
    try {
      await invoke("dismiss_macos_permission_guide");
    } catch {
      // 忽略关闭引导浮窗时的非关键异常
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setPermissions(unsupportedMacOSPermissionStatus);
      return;
    }

    void refreshPermissions();
  }, [enabled, refreshPermissions]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const handleFocus = () => {
      void refreshPermissions();
    };

    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [enabled, refreshPermissions]);

  useEffect(() => {
    if (!enabled || typeof window.__TAURI_INTERNALS__?.invoke !== "function") {
      return;
    }

    const unlistenFocus = getCurrentWindow().onFocusChanged(
      ({ payload: focused }) => {
        if (focused) {
          void refreshPermissions();
        }
      },
    );

    const unlistenPermission = listen<MacOSPermissionStatus>(
      "macos-permission-status-changed",
      (event) => {
        setPermissions((prev) => {
          const newlyApproved =
            (!isMacOSPermissionApproved(prev.accessibility.status) &&
              isMacOSPermissionApproved(event.payload.accessibility.status)) ||
            (!isMacOSPermissionApproved(prev.microphone.status) &&
              isMacOSPermissionApproved(event.payload.microphone.status));
          if (newlyApproved) {
            onAutoApprovedRef.current?.(event.payload);
          }
          return event.payload;
        });
      },
    );

    return () => {
      void unlistenFocus.then((dispose) => dispose());
      void unlistenPermission.then((dispose) => dispose());
    };
  }, [enabled, refreshPermissions]);

  return {
    error,
    loading,
    permissions,
    refreshPermissions,
    requestPermission,
    dismissPermissionGuide,
  };
}
