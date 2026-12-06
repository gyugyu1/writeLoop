import {
  DEFAULT_HOUSE_CATALOG,
  houseLevelSpec,
  isHouseLevel,
  normalizeEquippedStyles
} from "../house-upgrade";
import {
  HOUSE_STYLE_SLOTS,
  type HouseLevelSpec,
  type HouseRepayment,
  type HouseStyle,
  type HouseStyleSlot,
  type HouseUpgradeCatalog,
  type HouseUpgradeOrder,
  type HouseUpgradeState
} from "../types/house-upgrade";
import { apiFetch, parseApiError } from "./http";

// 인테리어 공방(집 증축·잔금·스타일). 경로와 본문은 백엔드 HouseUpgradeController를 따른다.
// 응답은 모두 바뀐 뒤의 집 상태다. 모양이 맞지 않으면 던진다(화면은 직전 상태를 그대로 둔다).
const BASE = "/api/house-upgrade";

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isText = (value: unknown): value is string => typeof value === "string";
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** 단계 규격 하나를 읽는다. 맞지 않으면 null. */
export function readHouseLevelSpec(value: unknown): HouseLevelSpec | null {
  if (!isRecord(value)) return null;
  const { level, name, price, capacity, width, depth, constructionDays } = value;
  if (!isHouseLevel(level) || !isCount(price) || !isCount(capacity) || !isCount(width) || !isCount(depth) || !isCount(constructionDays)) return null;
  if (capacity < 1 || width < 8 || depth < 11) return null;
  return { level, name: isText(name) ? name : houseLevelSpec(level).name, price, capacity, width, depth, constructionDays };
}

function readStyle(value: unknown): HouseStyle | null {
  if (!isRecord(value)) return null;
  const { id, slot, name, price } = value;
  if (!isText(id) || !id || !(HOUSE_STYLE_SLOTS as readonly string[]).includes(slot as string) || !isCount(price)) return null;
  return { id, slot: slot as HouseStyleSlot, name: isText(name) ? name : id, price };
}

/** 카탈로그를 읽는다. 단계표가 비거나 모양이 다르면 null(앱 기본 카탈로그를 쓴다). 모르는 부위 스타일은 건너뛴다. */
export function readHouseUpgradeCatalog(value: unknown): HouseUpgradeCatalog | null {
  if (!isRecord(value) || !Array.isArray(value.levels) || !Array.isArray(value.styles)) return null;
  const levels = value.levels.map(readHouseLevelSpec);
  if (levels.length === 0 || levels.some((level) => level === null)) return null;
  const styles = value.styles.map(readStyle).filter((style): style is HouseStyle => style !== null);
  return { levels: levels as HouseLevelSpec[], styles };
}

const optionalLevel = (value: unknown): number | null => (isHouseLevel(value) ? value : null);

/** 집 상태를 읽는다. 필수 값이 없거나 모양이 다르면 null. 모르는 스타일 장착은 기본 스타일로 둔다. */
export function readHouseUpgradeState(value: unknown): HouseUpgradeState | null {
  if (!isRecord(value)) return null;
  const { currentLevel, debtRemaining, debtTotal, balance } = value;
  if (!isHouseLevel(currentLevel) || !isCount(debtRemaining) || !isCount(debtTotal) || typeof balance !== "number" || !Number.isFinite(balance)) return null;
  const house = readHouseLevelSpec(value.house);
  return {
    currentLevel,
    pendingLevel: optionalLevel(value.pendingLevel),
    pendingCompleteDate: isText(value.pendingCompleteDate) ? value.pendingCompleteDate : null,
    justCompletedLevel: optionalLevel(value.justCompletedLevel),
    debtRemaining,
    debtTotal,
    debtTargetLevel: optionalLevel(value.debtTargetLevel),
    balance,
    // 완공 단계와 규격 단계가 어긋나면 완공 단계의 앱 기본 규격을 쓴다
    house: house && house.level === currentLevel ? house : houseLevelSpec(currentLevel),
    equippedStyles: normalizeEquippedStyles(value.equippedStyles),
    ownedStyles: Array.isArray(value.ownedStyles) ? value.ownedStyles.filter(isText) : []
  };
}

async function readState(response: Response, fallbackMessage: string): Promise<HouseUpgradeState> {
  if (!response.ok) throw await parseApiError(response, fallbackMessage);
  const state = readHouseUpgradeState(await response.json());
  if (!state) throw new Error("집 정보를 읽을 수 없어요.");
  return state;
}

/** 공개 카탈로그(단계표·스타일 가격). 읽지 못하면 앱 기본 카탈로그. */
export async function getHouseUpgradeCatalog(): Promise<HouseUpgradeCatalog> {
  const response = await apiFetch(`${BASE}/catalog`);
  if (!response.ok) throw await parseApiError(response, "인테리어 공방 목록을 불러오지 못했어요.");
  return readHouseUpgradeCatalog(await response.json()) ?? DEFAULT_HOUSE_CATALOG;
}

/** 계정의 집 상태. 다음 날 아침이 지난 공사는 이 조회에서 완공되어 justCompletedLevel로 한 번 알린다. 비로그인은 401이다. */
export async function getHouseUpgrade(): Promise<HouseUpgradeState> {
  return readState(await apiFetch(BASE), "집 정보를 불러오지 못했어요.");
}

/** 다음 단계 증축을 신청한다(선불 UPFRONT 또는 나눠 갚기 INSTALLMENT, 계약금 생략은 0). */
export async function requestHouseUpgrade(order: HouseUpgradeOrder): Promise<HouseUpgradeState> {
  const body: Record<string, unknown> = { targetLevel: order.targetLevel, paymentMode: order.paymentMode };
  if (order.downPayment !== undefined) body.downPayment = order.downPayment;
  return readState(
    await apiFetch(`${BASE}/upgrades`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    "집을 넓히지 못했어요."
  );
}

/** 잔금을 갚는다(금액 또는 일시 완납). */
export async function repayHouseDebt(payment: HouseRepayment): Promise<HouseUpgradeState> {
  const body = "payInFull" in payment ? { payInFull: true } : { amount: payment.amount, payInFull: false };
  return readState(
    await apiFetch(`${BASE}/repayments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    "잔금을 내지 못했어요."
  );
}

/** 스타일을 산다(가격·부위는 서버 카탈로그가 정한다). */
export async function purchaseHouseStyle(styleId: string): Promise<HouseUpgradeState> {
  return readState(
    await apiFetch(`${BASE}/styles/purchases`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ styleId }) }),
    "스타일을 사지 못했어요."
  );
}

/** 가진 스타일을 장착한다. */
export async function equipHouseStyle(styleId: string): Promise<HouseUpgradeState> {
  return readState(
    await apiFetch(`${BASE}/styles/equipped`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ styleId }) }),
    "스타일을 바꾸지 못했어요."
  );
}
