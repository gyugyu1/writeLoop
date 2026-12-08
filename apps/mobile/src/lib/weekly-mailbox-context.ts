import { createContext, useContext } from "react";
import type { WeeklyLetter, WeeklyLetterStatus } from "./api/weekly-growth-letters";
import type { SessionStorageOwner } from "./storage-owner";

type Mailbox = {
  owner: SessionStorageOwner | null;
  status: WeeklyLetterStatus | null;
  refresh: () => void;
  open: (week: string) => Promise<WeeklyLetter>;
};
export const WeeklyMailboxContext = createContext<Mailbox>({
  owner: null, status: null, refresh: () => {},
  open: async () => { throw new Error("로그인이 필요해요."); }
});
export const useWeeklyMailbox = () => useContext(WeeklyMailboxContext);
