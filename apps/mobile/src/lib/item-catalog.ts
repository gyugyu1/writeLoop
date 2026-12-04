import AsyncStorage from "@react-native-async-storage/async-storage";
import { getItemCatalog } from "./api";
import { currentItemCatalog, parseItemCatalog, setItemCatalog, type ItemCatalogData } from "./item-catalog-store";
import { pruneItemFiles } from "./item-files";

// 아이템 목록 받기와 기기 저장. 홈이 보일 때 서울 날짜로 하루 한 번 서버 목록(GET /api/catalog)을 받는다.
// 로그인했으면 받은 목록을 기기에 저장해, 못 받을 때(다음에 켰을 때 포함) 저장해 둔 목록을 쓴다. 손님은 기기에 적지 않는다.
// 한 번도 받지 못했으면 앱에 든 기본값을 쓴다(item-catalog-store). 그릴 줄 아는지(3D 그리기 정보)는 여기서 정하지 않는다.

export { useItemCatalog } from "./item-catalog-store";

/**
 * 기기 저장 키. v1은 외모(kind appearance)를 모르는 앱이 외모 항목을 걸러 낸 목록을 서버 version과 함께 적어 두어,
 * 업데이트한 앱이 같은 version의 그 목록을 다시 쓰면 외모 선택지가 빠진다(2026-12-01 검토). 그래서 키를 바꾼다.
 * v1은 새 목록을 받아 v2에 적을 때까지만 임시로 쓰고 그 뒤에 지운다(업데이트 직후 받지 못해도 목록을 잃지 않게).
 */
const STORAGE_KEY = "writeloop.item-catalog.v2";
const LEGACY_STORAGE_KEYS = ["writeloop.item-catalog.v1"] as const;
const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 목록이 가리키는 모델·아이콘·명패 그림 파일의 해시. */
function catalogFileHashes(data: ItemCatalogData): Set<string> {
  const keep = new Set<string>();
  for (const item of data.items) {
    if (item.assets?.model) keep.add(item.assets.model.sha256);
    if (item.assets?.icon) keep.add(item.assets.icon.sha256);
    if (item.assets?.nameplate) keep.add(item.assets.nameplate.sha256);
  }
  return keep;
}

/** 마지막으로 받으러 간 서울 날짜. */
let fetchedDay: string | null = null;
let fetching: Promise<void> | null = null;
let storeCatalog = false;

function seoulDay(nowMs: number): string {
  return new Date(nowMs + SEOUL_OFFSET_MS).toISOString().slice(0, 10);
}

/** 기기에 저장해 둔 목록(없거나 읽지 못하면 null). */
async function loadStored(key: string = STORAGE_KEY): Promise<ItemCatalogData | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw === null ? null : parseItemCatalog(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** 예전 키에 저장해 둔 목록(외모가 빠졌을 수 있다). 새 목록을 받기 전까지만 임시로 쓴다. */
async function loadLegacy(): Promise<ItemCatalogData | null> {
  for (const key of LEGACY_STORAGE_KEYS) {
    const data = await loadStored(key);
    if (data) return data;
  }
  return null;
}

/**
 * 홈이 보일 때 부른다. 오늘(서울 날짜) 아직 받으러 가지 않았으면 서버 목록을 받는다.
 * - 받은 목록의 version이 저장해 둔 목록과 같으면 바꾸지 않고 저장해 둔 목록을 쓴다.
 * - 다르면 받은 목록을 쓰고, store가 참(로그인)이면 기기에 저장한다.
 * - 못 받았거나 모양이 틀리면, 아직 쓰는 목록이 없을 때 저장해 둔 목록을 쓴다(없으면 앱 기본값).
 */
export function refreshItemCatalog(options: { store?: boolean; force?: boolean }): Promise<void> {
  // 파일 복구 요청은 마지막 홈 요청의 저장 정책을 따른다.
  if (options.store !== undefined) storeCatalog = options.store;
  if (fetching) return fetching;
  const day = seoulDay(Date.now());
  if (!options.force && fetchedDay === day) return Promise.resolve();
  // 받으러 가기 전에 날짜를 적어 동시에 들어온 요청은 하나로 합친다. 받지 못하면 이전 값으로 되돌려 같은 날 다시 시도할 수 있게 한다.
  const previousDay = fetchedDay;
  fetchedDay = day;
  fetching = fetchCatalog(options.force === true)
    .catch(() => false)
    .then((succeeded) => {
      if (!succeeded && fetchedDay === day) fetchedDay = previousDay;
    })
    .finally(() => { fetching = null; });
  return fetching;
}

/** 서버 목록을 받아 반영한다. 받지 못했거나 모양이 틀리면 false. */
async function fetchCatalog(force: boolean): Promise<boolean> {
  const stored = await loadStored();
  // 새 키가 없으면(업데이트 뒤 처음) 예전 키의 목록을 받기 전까지만 임시로 쓴다(받지 못해도 옷·가구 목록을 잃지 않게).
  // 예전 목록은 외모 항목이 빠졌을 수 있어 version이 같아도 받은 목록으로 바꾸고, 새 키에 적은 뒤에 지운다
  const legacy = stored ? null : await loadLegacy();
  // 앱을 켠 뒤 처음이면 받기 전에 저장해 둔 목록부터 쓴다
  if (!currentItemCatalog()) {
    if (stored) setItemCatalog(stored);
    else if (legacy) setItemCatalog(legacy);
  }
  let received: ItemCatalogData | null = null;
  try {
    received = parseItemCatalog(await getItemCatalog());
  } catch {
    received = null;
  }
  if (!received) return false;
  if (!force && stored && received.version === stored.version) {
    if (currentItemCatalog()?.version !== stored.version) setItemCatalog(stored);
    // 새 키가 이미 있다. 예전 키는 기기에 적는 요청일 때만 지운다(손님·세션 확인 중에는 남긴다)
    if (storeCatalog) await removeLegacy();
    return true;
  }
  setItemCatalog(received);
  // 새 목록에 없는 모델·아이콘 파일은 기기에서 지운다(받지 못했을 때는 지우지 않는다)
  pruneItemFiles(catalogFileHashes(received));
  // 기기에 적지 않는 요청(손님, 세션을 확인하는 중)은 예전 키를 남긴다. 새 키에 적은 뒤에만 지운다(다음 실행이 오프라인이어도 목록을 잃지 않게)
  if (!storeCatalog) return true;
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(received));
    await removeLegacy();
  } catch {
    // 이번 화면은 받은 목록을 쓴다. 다음에 켜면 다시 받는다(새 키에 적지 못했으면 예전 키를 남겨 둔다)
  }
  return true;
}

/** 예전 키의 목록을 지운다(지우지 못해도 새 키가 있으면 읽지 않는다). */
async function removeLegacy(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([...LEGACY_STORAGE_KEYS]);
  } catch {
    // 다음에 다시 지운다
  }
}
