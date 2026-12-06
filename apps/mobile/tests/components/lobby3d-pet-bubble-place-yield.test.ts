// 문 앞·사물 앞 안내 말풍선(들어가기·나가기·계산하기·꾸미기 등)이 떠 있는 동안 라룹이 머리 위 한마디가
// 그 위에 겹쳐 버튼을 가리지 않는다(실기기 QA B1): 한 번에 한 말풍선, 안내가 먼저.
import { ALL_PLACE_IDS } from "@/components/lobby3d/screen/constants";
import { visiblePetSpeech } from "@/components/lobby3d/screen/utils";
import { hasPlaceBubble, markInfo } from "@/lib/lobby3d/engine";
import { PetSim } from "@/lib/lobby3d/pet";

const promptPlaces = ALL_PLACE_IDS.filter((id) => hasPlaceBubble(id));
const silentPlaces = ALL_PLACE_IDS.filter((id) => !hasPlaceBubble(id));

describe("라룹이 말풍선과 장소 안내 말풍선", () => {
  it("들어가기·나가기 같은 안내가 있는 장소가 여럿 있다", () => {
    const labels = promptPlaces.map((id) => markInfo(id).buttonLabel);
    expect(labels).toEqual(expect.arrayContaining(["들어가기", "나가기"]));
  });

  it("안내 말풍선이 떠 있으면 자동 한마디·잠깐 누른 말은 숨긴다", () => {
    const auto = { line: "저기 가구점이야!", button: null, automatic: true };
    const tapped = { line: "안녕!", button: { label: "쓰러 가기", kind: "question" as const } };
    for (const id of promptPlaces) {
      expect(visiblePetSpeech(auto, id)).toBeNull();
      expect(visiblePetSpeech(tapped, id)).toBeNull();
    }
  });

  it("안내가 없으면 라룹이 말은 그대로 보이고, 직접 건 대화(held)는 안내가 있어도 둔다", () => {
    const auto = { line: "저기 가구점이야!", button: null, automatic: true };
    expect(visiblePetSpeech(auto, null)).toBe(auto);
    for (const id of silentPlaces) expect(visiblePetSpeech(auto, id)).toBe(auto);
    const held = { line: "무슨 일이야?", button: null, held: true };
    expect(visiblePetSpeech(held, promptPlaces[0])).toBe(held);
    expect(visiblePetSpeech(null, promptPlaces[0])).toBeNull();
  });

  it("PetSim.bubble은 자동 안내·직접 건 대화 표시를 함께 돌려준다", () => {
    const pet = new PetSim();
    pet.talk({ line: "저기 봐!", button: null, automatic: true }, "point", 1000);
    expect(pet.bubble(1000)).toEqual({ line: "저기 봐!", button: null, automatic: true });
    pet.talk({ line: "응?", button: null, held: true }, "wave", 2000);
    expect(pet.bubble(2000)).toEqual({ line: "응?", button: null, held: true });
  });
});
