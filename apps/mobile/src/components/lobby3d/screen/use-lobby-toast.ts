import { useCallback, useEffect, useRef, useState } from "react";
import { TOAST_MS } from "./constants";

export function useLobbyToast() {
  const [purchasedItem, setPurchasedItem] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, itemId?: string) => {
    setPurchasedItem(itemId ?? null);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);
  return { toast, purchasedItem, showToast };
}
