import { createContext, useContext } from "react";

export const ArrivalContext = createContext({
  yesterday: "", hasEntries: false, unread: false,
  refresh: () => {}, markSeen: (_date: string): boolean => false
});
export const useReflectionArrival = () => useContext(ArrivalContext);
