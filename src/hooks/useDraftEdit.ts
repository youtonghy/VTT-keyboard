import { createContext, useContext } from "react";

export interface DraftEditControls {
  /** 文本输入开始时调用：改动只更新草稿，不触发自动保存。 */
  beginDeferredEdit: () => void;
  /** 输入框失焦时调用：提交尚未保存的草稿。 */
  commitDraft: () => void;
}

export const DraftEditContext = createContext<DraftEditControls | null>(null);

/** 通用输入组件通过该 Context 接入“失焦后保存”行为，避免逐层传 props。 */
export function useDraftEdit(): DraftEditControls | null {
  return useContext(DraftEditContext);
}