import { createContext, useContext } from "react";

export const StoreContext = createContext(null);
export const ToastContext = createContext(() => {});

/** Memories, types and settings plus every action that changes them. */
export const useStore = () => useContext(StoreContext);

/** toast(message, { kind: "info" | "success" | "error", action: { label, run }, duration }) */
export const useToast = () => useContext(ToastContext);
