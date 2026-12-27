export type MacOSPermissionId = "microphone" | "accessibility";

export interface MacOSPermissionItem {
  id: MacOSPermissionId;
  status: string;
  required: boolean;
}

export interface MacOSPermissionStatus {
  supported: boolean;
  microphone: MacOSPermissionItem;
  accessibility: MacOSPermissionItem;
}

export interface PermissionGuideCopy {
  title: string;
  body: string;
  dragHint: string;
  revealLabel: string;
  closeLabel: string;
}

export const unsupportedMacOSPermissionStatus: MacOSPermissionStatus = {
  supported: false,
  microphone: {
    id: "microphone",
    status: "unsupported",
    required: false,
  },
  accessibility: {
    id: "accessibility",
    status: "unsupported",
    required: false,
  },
};

export const isMacOSPermissionApproved = (status: string) =>
  status === "authorized" || status === "approved";

export const canStartMicrophoneTest = (isMacOS: boolean, microphoneStatus: string) =>
  !isMacOS || isMacOSPermissionApproved(microphoneStatus);

export function buildPermissionGuideCopy(
  permissionId: MacOSPermissionId,
  translate: (key: string) => string,
): PermissionGuideCopy {
  const prefix = `permissions.guide.${permissionId}`;
  return {
    title: translate(`${prefix}.title`),
    body: translate(`${prefix}.body`),
    dragHint: translate("permissions.guide.dragHint"),
    revealLabel: translate("permissions.guide.revealInFinder"),
    closeLabel: translate("permissions.guide.close"),
  };
}
