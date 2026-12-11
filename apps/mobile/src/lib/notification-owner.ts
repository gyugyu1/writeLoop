import { createContext } from "react";
import type { SessionStorageOwner } from "./storage-owner";

// undefined는 세션 확인 중, null은 로그아웃이다.
export const NotificationOwnerContext = createContext<SessionStorageOwner | null | undefined>(undefined);
