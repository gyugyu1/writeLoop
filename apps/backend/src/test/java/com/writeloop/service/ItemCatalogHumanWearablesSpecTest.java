package com.writeloop.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * [spec] 작업 134 ② 사람형 착용물 연결, 백엔드 아이템 목록 파일(items.json, catalog/files).
 * 기대값은 명세와 사람형 원본 human-wardrobe.json(경로·슬롯·부착·뼈·좌우·숨김·sha256·bytes)에서만 가져왔다.
 * 옷 모델 sha256·bytes는 원본 값을 그대로 적었다(원본 폴더가 없는 환경에서도 돌도록).
 * 그대로 둘 동작(K*: 조끼·고글·옷집 재고·가구·바꾸지 않는 옷 정보)은 기준 커밋 f6b6612의 값이라 지금 코드에서 통과가 맞다.
 * 바뀔 동작(H*)은 지금 코드에서 실패가 맞다.
 */
public class ItemCatalogHumanWearablesSpecTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    static final Path CATALOG_DIR = Path.of("src", "main", "resources", "catalog");
    static final Path FILES_DIR = CATALOG_DIR.resolve("files");

    /** 옷 하나의 기대값. color는 칠할 색(없으면 null), hide는 숨길 기본 메시, isNew는 이번에 목록에 더하는 옷. */
    public record Human(String id, String slot, String attach, String bone, String mirror, String color,
                        List<String> hide, String sha256, long bytes, boolean isNew) {
    }

    /** 기존 옷 29(라룹이 몸 16 + 옷집 13)와 새 사람형 옷 5. */
    // 2026-11-29: 옷을 플레이어 새 몸에 다시 맞춰 sha256·bytes를 새 몸 맞춤 결과(C:\WriteLoop-asset\플레이어\옷_새몸_맞춤\out\manifest.json) 값으로 고쳤다. 부착·뼈·좌우·숨김은 그대로다
    // 2026-12-02: 모자 9종과 안경 2종의 지문과 크기는 외모 부품 v3 최종 매니페스트의 headWearables를 따른다.
    public static final List<Human> HUMANS = List.of(
            new Human("capOrange", "hat", "bone", "head", null, null, List.of(), "82371815353e2a458c03ebf46291fe014ef58c18bd6cec40cc337a96cd5a1fe3", 108692, false),
            new Human("capBlue", "hat", "bone", "head", null, null, List.of(), "5f919d2160bcb19412696ca9623cf14d5998d465c5c0622b8e8127b7ac4ac80f", 111916, false),
            new Human("capGreen", "hat", "bone", "head", null, null, List.of(), "ac8ffbfafbc5c622ca3d9fc7b132450f42a5e2e82fae89ece468e7d714ba3ca9", 109316, false),
            new Human("shortsNavy", "bottom", "skin", null, null, null, List.of("bottom_charcoal_cuffs"), "74d3066a3d2c9dc9d09192521f62a5d9f44bfe7a200d70053719aa1fbd568ecb", 29584, false),
            new Human("shortsBrown", "bottom", "skin", null, null, "#8A5A3B", List.of("bottom_charcoal_cuffs"), "74d3066a3d2c9dc9d09192521f62a5d9f44bfe7a200d70053719aa1fbd568ecb", 29584, false),
            new Human("shortsRed", "bottom", "skin", null, null, "#C8443A", List.of("bottom_charcoal_cuffs"), "74d3066a3d2c9dc9d09192521f62a5d9f44bfe7a200d70053719aa1fbd568ecb", 29584, false),
            new Human("tshirtOrange", "top", "skin", null, null, null, List.of("top_white_pocket_tee"), "a84f9db4a9461900483635c484d1a423d6591fed7cf93a84475af3d0e19351dd", 68148, false),
            new Human("tshirtWhite", "top", "skin", null, null, "#F4F0E8", List.of("top_white_pocket_tee"), "a84f9db4a9461900483635c484d1a423d6591fed7cf93a84475af3d0e19351dd", 68148, false),
            new Human("tshirtYellow", "top", "skin", null, null, "#F2C440", List.of("top_white_pocket_tee"), "a84f9db4a9461900483635c484d1a423d6591fed7cf93a84475af3d0e19351dd", 68148, false),
            new Human("shoesBrown", "shoes", "bone", "foot_l", "foot_r", null, List.of("shoe_canvas_l", "shoe_canvas_r"), "e1fc5fa382a697f56c3e08d296aae9aa44fe00bea6e7d4ef34cc819b8505fcb8", 6548, false),
            new Human("shoesRed", "shoes", "bone", "foot_l", "foot_r", "#C8443A", List.of("shoe_canvas_l", "shoe_canvas_r"), "e1fc5fa382a697f56c3e08d296aae9aa44fe00bea6e7d4ef34cc819b8505fcb8", 6548, false),
            new Human("shoesWhite", "shoes", "bone", "foot_l", "foot_r", "#DCD8CF", List.of("shoe_canvas_l", "shoe_canvas_r"), "e1fc5fa382a697f56c3e08d296aae9aa44fe00bea6e7d4ef34cc819b8505fcb8", 6548, false),
            new Human("mufflerRed", "accessory", "bone", "spine", null, null, List.of(), "47f7eacdd0bc23f486f6f6d66f0b0e4cc5bab2106054312aea386faaa1df00c3", 18936, false),
            new Human("sunglassesBlack", "face", "bone", "head", null, null, List.of(), "1bb0939c474b1294e2ea54c48836266eeee51fe454f74b71cda85c52e7bad838", 35412, false),
            new Human("necklaceGold", "accessory", "bone", "spine", null, null, List.of(), "d12d8ae09a5f0342a5505fd3eb2d134aa6dc21ac77a94beb971fb711b802480c", 32836, false),
            new Human("backpackRed", "back", "bone", "spine", null, null, List.of(), "cb6c8eef2a3d068c6f6a85d9f0f0cf874dc94469d5dc145aff1fc1a2ac96e331", 48364, false),
            new Human("wear-top-kiln-jacket", "top", "skin", null, null, null, List.of("top_white_pocket_tee"), "0dceebd3e6f1e5e6e90d746043450d7a4b29b2d7f822c5411eb3355783f389dd", 152016, false),
            new Human("wear-bottom-sage-cargo", "bottom", "skin", null, null, null, List.of("bottom_charcoal_cuffs"), "d465a502517983330b89225fc11af314a4c22362f3cfa3bfb8049d50b0cb971a", 80344, false),
            new Human("wear-hat-breakwater-bucket", "hat", "bone", "head", null, null, List.of(), "1e5765e994e069459c1b16f0bd1c5f45f3166e600c9896e8d3fc19a7cf48eff5", 145760, false),
            new Human("wear-top-tide-sailor", "top", "skin", null, null, null, List.of("top_white_pocket_tee"), "4834c44898b7dbdbb83f8c55a3919ceb9f8624e215aa126e8b3557e8077b1c73", 135440, false),
            new Human("wear-bottom-jetty-denim", "bottom", "skin", null, null, null, List.of("bottom_charcoal_cuffs"), "3358c1cbff5c40316e633944c63ea8a6c2f6788ed98a70124a1ad822e6026eb9", 105172, false),
            new Human("wear-top-field-blouse", "top", "skin", null, null, null, List.of("top_white_pocket_tee"), "33e38802a39d97cfd395f0e18380de3d033397fc4ebb72d49f797a08f8afe7cd", 570812, false),
            new Human("wear-bottom-field-trousers", "bottom", "skin", null, null, null, List.of("bottom_charcoal_cuffs"), "930061c3f1109ed0e04d8d628938354ef80b005c6cb1923c72bf41927400f6e6", 127072, false),
            // 2026-11-29: 새 몸에서 앉을 때 정강이가 단단한 신발 목을 뚫어, 신발 목이 정강이를 따르는 뼈대로 휘는 옷(두 짝 한 메시)으로 바꿨다
            new Human("wear-shoe-combat-boot", "shoes", "skin", null, null, null, List.of("shoe_canvas_l", "shoe_canvas_r", "socks"), "029b9bef33ca99460aaf9b50c179d57b0e9486d7af7dff123383249e36114007", 363360, false),
            new Human("wear-top-quilted-liner", "top", "skin", null, null, null, List.of("top_white_pocket_tee"), "7c122fc7dad041236e0f1bf721e6fcaaf8138bd7355032378b456bfc246eb518", 298704, false),
            new Human("wear-hat-peddler-straw", "hat", "bone", "head", null, null, List.of(), "9af4aa3e6046f4dd0fd385ef8664e800205137ce7d5b7912a24a25c717361ada", 639128, false),
            new Human("wear-hat-bramble-beret", "hat", "bone", "head", null, null, List.of(), "a5187fffc882467c8a1729a0dfd89e8af6678e316dc4f6858618ef5287cc737f", 123240, false),
            new Human("wear-face-honey-panto", "face", "bone", "head", null, null, List.of(), "255b5d21604cb8091ed14294e078a5ffcb7e78b03f186ca42a6d848dd406a42b", 110088, false),
            new Human("wear-hat-field-cap", "hat", "bone", "head", null, null, List.of(), "ca9ba31bb32b5835ac270b33d19bb013dbc87dd2398e75de45e37e917a2d889b", 125664, false),
            new Human("wear-top-henley-oatmeal", "top", "skin", null, null, null, List.of("top_white_pocket_tee"), "119abd4b5f686ce45b7763cd935e1b31a5061ba75f9964319258a9645b21e3a3", 105884, true),
            new Human("wear-bottom-chino-graphite", "bottom", "skin", null, null, null, List.of("bottom_charcoal_cuffs"), "b1fa9613b3b2ebc2a784b367db08fdd2aacc56ee524005dee141dc255996097e", 42964, true),
            new Human("wear-shoe-strap-sneaker", "shoes", "bone", "foot_l", "foot_r", null, List.of("shoe_canvas_l", "shoe_canvas_r"), "d9e68014be06eba8802a9cffb8dae9d3a50eaa2d99384e2127041544861be483", 60864, true),
            new Human("wear-hat-newsboy-walnut", "hat", "bone", "head", null, null, List.of(), "ed2a08732e18fcca8807bca8ec13ae7dd1016cfb7b76f305236353b9bfb686b5", 165488, true),
            new Human("wear-hat-pawprint-cap", "hat", "bone", "head", null, null, List.of(), "0c0446988789848801306f91dcb3fdcba204321e0bcd2f771d355de8a596b89c", 248448, true)
    );

    /** 새 사람형 옷 5의 이름(품목 안내의 이름). */
    public static final Map<String, String> NEW_NAMES = newNames();

    private static Map<String, String> newNames() {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("wear-top-henley-oatmeal", "오트밀 헨리넥 반팔");
        map.put("wear-bottom-chino-graphite", "그래파이트 치노 반바지");
        map.put("wear-shoe-strap-sneaker", "아이보리 스트랩 스니커즈");
        map.put("wear-hat-newsboy-walnut", "월넛 뉴스보이캡");
        map.put("wear-hat-pawprint-cap", "발바닥 로고 캡모자");
        return map;
    }

    public record IconFile(String sha256, long bytes) {
    }

    /** player-human.glb v3로 렌더링한 서버 착용품 PNG 원본의 지문과 크기. */
    public static Map<String, IconFile> renderedIcons() throws IOException {
        return JSON.readValue(Path.of("src/test/resources/human-wearable-icons.json").toFile(), new TypeReference<>() {});
    }

    /**
     * 옷집 재고 파일(서버 사본)은 바꾸지 않는다: 기준 커밋의 LF 기준 sha256.
     * 2026-12-01 사용자 요청으로 옷집 진열을 새 몸 기준으로 다시 만들며 진열 상품의 출처 정보(wearableSource·wearableSHA256·wear.body)만 바뀌었다(그 전 261420f6…).
     */
    static final String STOCK_SHA = "f09cf53f09114ac93390cbcafb9a2406ada8c69dc7d489f8970ec81727026427";
    public static final String VEST_MODEL_SHA = "c8609e5fcc00cdffd29943c980f8db556255c92fd9d9d82f667c3f7614e04eda";
    /** 기존 옷 31개의 id·kind·name·shopName·description·category·price·slot·alwaysOwned를 줄로 이은 글의 sha256(기준 커밋). */
    static final String OLD_META_SHA = "67debee4f8b8bb7e889d7453b7d4c92f3596347ebc0299c87f1afc2b15a3239c";
    /** 가구 항목(JSON 글)과 그 파일 sha256을 이은 글의 sha256(기준 커밋). 가구 목록·파일은 그대로다. */
    static final String FURNITURE_SHA = "dd7aab33482a47bc188cfb3dfd5f7eb28b3b5c7aaa2f1d255d345e47b2015a25";

    static final Set<String> DRAW_KEYS = Set.of("attach", "bone", "mirror", "color", "body", "hide");

    // =====================================================================
    // H1~H6. 바뀔 동작
    // =====================================================================

    @Test
    void h1_everyHumanClothHasHumanDraw() throws Exception {
        Map<String, JsonNode> byId = byId(items());
        for (Human h : HUMANS) {
            JsonNode item = byId.get(h.id());
            assertThat(item).as("H1 %s in items.json", h.id()).isNotNull();
            assertThat(item.path("kind").asText()).as("H1 %s kind", h.id()).isEqualTo("wearable");
            assertThat(item.path("slot").asText()).as("H1 %s slot", h.id()).isEqualTo(h.slot());
            JsonNode draw = item.path("draw");
            assertThat(draw.isObject()).as("H1 %s draw is an object", h.id()).isTrue();
            Set<String> keys = new LinkedHashSet<>();
            draw.fieldNames().forEachRemaining(keys::add);
            assertThat(DRAW_KEYS).as("H1 %s draw keys %s are known", h.id(), keys).containsAll(keys);
            assertThat(draw.path("attach").asText()).as("H1 %s attach", h.id()).isEqualTo(h.attach());
            assertThat(text(draw, "bone")).as("H1 %s bone", h.id()).isEqualTo(h.bone());
            assertThat(text(draw, "mirror")).as("H1 %s mirror", h.id()).isEqualTo(h.mirror());
            assertThat(draw.path("body").isIntegralNumber()).as("H1 %s body is an integer: %s", h.id(), draw).isTrue();
            assertThat(draw.path("body").asInt()).as("H1 %s body", h.id()).isEqualTo(3); // 2026-11-29: 플레이어 새 몸(몸판 3)
            assertThat(text(draw, "color")).as("H1 %s color", h.id()).isEqualTo(h.color());
            assertThat(hide(draw)).as("H1 %s hide", h.id()).isEqualTo(h.hide());
        }
    }

    @Test
    void h2_hideNamesBySlot() throws Exception {
        Map<String, JsonNode> byId = byId(items());
        for (Human h : HUMANS) {
            List<String> hide = hide(byId.get(h.id()).path("draw"));
            switch (h.slot()) {
                case "top" -> assertThat(hide).as("H2 %s", h.id()).containsExactly("top_white_pocket_tee");
                case "bottom" -> assertThat(hide).as("H2 %s", h.id()).containsExactly("bottom_charcoal_cuffs");
                case "shoes" -> {
                    if (h.id().equals("wear-shoe-combat-boot")) {
                        assertThat(hide).as("H2 %s", h.id()).containsExactlyInAnyOrder("shoe_canvas_l", "shoe_canvas_r", "socks");
                    } else {
                        assertThat(hide).as("H2 %s", h.id()).containsExactlyInAnyOrder("shoe_canvas_l", "shoe_canvas_r");
                    }
                }
                default -> assertThat(hide).as("H2 %s hats, face, neck, back hide nothing", h.id()).isEmpty();
            }
        }
    }

    @Test
    void h3_modelFilesAreTheHumanGlbs() throws Exception {
        Map<String, JsonNode> byId = byId(items());
        for (Human h : HUMANS) {
            JsonNode item = byId.get(h.id());
            assertThat(item).as("H3 %s in items.json", h.id()).isNotNull();
            String name = item.path("files").path("model").asText();
            assertThat(name).as("H3 %s files.model is a .glb name", h.id()).endsWith(".glb").doesNotContain("/").doesNotContain("\\");
            byte[] content = Files.readAllBytes(FILES_DIR.resolve(name));
            assertThat((long) content.length).as("H3 %s bytes of %s", h.id(), name).isEqualTo(h.bytes());
            assertThat(sha256(content)).as("H3 %s sha256 of %s", h.id(), name).isEqualTo(h.sha256());
        }
    }

    @Test
    void h4_fiveNewClothesAreNotForSale() throws Exception {
        Map<String, JsonNode> byId = byId(items());
        assertThat(NEW_NAMES.keySet()).as("H4 setup").containsExactlyInAnyOrderElementsOf(
                HUMANS.stream().filter(Human::isNew).map(Human::id).toList());
        for (Human h : HUMANS) {
            if (!h.isNew()) {
                continue;
            }
            JsonNode item = byId.get(h.id());
            assertThat(item).as("H4 %s in items.json", h.id()).isNotNull();
            assertThat(item.path("kind").asText()).as("H4 %s kind", h.id()).isEqualTo("wearable");
            assertThat(item.path("name").asText()).as("H4 %s name", h.id()).isEqualTo(NEW_NAMES.get(h.id()));
            assertThat(item.path("shopName").asText()).as("H4 %s shopName = name", h.id()).isEqualTo(NEW_NAMES.get(h.id()));
            assertThat(item.hasNonNull("price")).as("H4 %s has no price: %s", h.id(), item).isFalse();
            assertThat(item.hasNonNull("category")).as("H4 %s has no category: %s", h.id(), item).isFalse();
            assertThat(item.path("alwaysOwned").asBoolean(false)).as("H4 %s is not always owned", h.id()).isFalse();
            assertThat(item.path("files").path("icon").asText()).as("H4 icon of %s", h.id()).isEqualTo(h.id() + ".png");
        }
    }

    @Test
    void h5_serverSlotsIncludeTheFiveNewClothes() {
        Map<String, String> slots = ItemCatalog.DEFAULT.wearableSlots();
        for (Human h : HUMANS) {
            if (h.isNew()) {
                assertThat(slots.get(h.id())).as("H5 slot of %s", h.id()).isEqualTo(h.slot());
            }
        }
        assertThat(slots).as("H5 31 wearables (goggles, vest included) + 5 new").hasSize(36);
    }

    @Test
    void h6_idsAreUniqueAndFiftySevenItems() throws Exception {
        List<String> ids = new ArrayList<>();
        List<String> withoutAppearance = new ArrayList<>();
        items().path("items").forEach(item -> {
            ids.add(item.path("id").asText());
            // 외모(appearance)는 이 테스트 뒤에 더해진 종류라 셈에서 뺀다
            if (!"appearance".equals(item.path("kind").asText())) {
                withoutAppearance.add(item.path("id").asText());
            }
        });
        assertThat(ids).as("H6 ids are unique").doesNotHaveDuplicates();
        assertThat(withoutAppearance).as("H6 52 old items + 5 new").hasSize(57);
    }

    // =====================================================================
    // K1~K6. 그대로 둘 동작
    // =====================================================================

    @Test
    void k1_vestStaysBodyOneWithoutHide() throws Exception {
        JsonNode vest = byId(items()).get("vestGreen");
        assertThat(vest.path("slot").asText()).as("K1 vest slot").isEqualTo("top");
        assertThat(vest.path("draw").path("attach").asText()).as("K1 attach").isEqualTo("skin");
        assertThat(vest.path("draw").path("body").asInt()).as("K1 vest body stays 1").isEqualTo(1);
        assertThat(vest.path("draw").has("hide")).as("K1 vest has no hide").isFalse();
        assertThat(vest.path("files").path("model").asText()).as("K1 vest model name").isEqualTo("wear-vest.glb");
        assertThat(sha256(Files.readAllBytes(FILES_DIR.resolve("wear-vest.glb")))).as("K1 vest model unchanged").isEqualTo(VEST_MODEL_SHA);
    }

    @Test
    void k2_gogglesStayWithoutDrawNorFiles() throws Exception {
        JsonNode goggles = byId(items()).get("goggles");
        assertThat(goggles.path("slot").asText()).as("K2 slot").isEqualTo("face");
        assertThat(goggles.path("alwaysOwned").asBoolean(false)).as("K2 always owned").isTrue();
        assertThat(goggles.hasNonNull("draw")).as("K2 no draw").isFalse();
        assertThat(goggles.hasNonNull("files")).as("K2 no files").isFalse();
    }

    @Test
    void k3_iconsMatchHumanRenders() throws Exception {
        Map<String, IconFile> icons = renderedIcons();
        assertThat(icons).as("K3 server wearable icons").hasSize(35);
        Map<String, JsonNode> byId = byId(items());
        for (Map.Entry<String, IconFile> entry : icons.entrySet()) {
            String name = byId.get(entry.getKey()).path("files").path("icon").asText();
            assertThat(name).as("K3 icon name of %s", entry.getKey()).isEqualTo(entry.getKey() + ".png");
            assertThat(sha256(Files.readAllBytes(FILES_DIR.resolve(name)))).as("K3 icon of %s", entry.getKey()).isEqualTo(entry.getValue().sha256());
        }
    }

    @Test
    void k4_clothingShopStockIsUnchanged() throws Exception {
        String stock = Files.readString(CATALOG_DIR.resolve("clothing-shop-stock.json"), StandardCharsets.UTF_8)
                .replace("\r\n", "\n");
        assertThat(sha256(stock.getBytes(StandardCharsets.UTF_8))).as("K4 stock sha256").isEqualTo(STOCK_SHA);
    }

    @Test
    void k5_oldClothesKeepNamePriceAndSlot() throws Exception {
        Set<String> newIds = NEW_NAMES.keySet();
        List<String> lines = new ArrayList<>();
        for (JsonNode item : items().path("items")) {
            if (!"wearable".equals(item.path("kind").asText()) || newIds.contains(item.path("id").asText())) {
                continue;
            }
            lines.add(String.join("|", item.path("id").asText(), item.path("kind").asText(), item.path("name").asText(),
                    item.path("shopName").asText(), item.path("description").asText(), String.valueOf(text(item, "category")),
                    item.hasNonNull("price") ? String.valueOf(item.path("price").asInt()) : "null", item.path("slot").asText(),
                    String.valueOf(item.path("alwaysOwned").asBoolean(false))));
        }
        assertThat(lines).as("K5 31 old wearables").hasSize(31);
        assertThat(sha256(String.join("\n", lines).getBytes(StandardCharsets.UTF_8))).as("K5 old wearable info").isEqualTo(OLD_META_SHA);
    }

    @Test
    void k6_furnitureItemsAndFilesAreUnchanged() throws Exception {
        StringBuilder text = new StringBuilder();
        for (JsonNode item : items().path("items")) {
            // 외모(appearance)는 이 테스트 뒤에 더해진 종류라 가구 비교에서 뺀다
            if ("wearable".equals(item.path("kind").asText()) || "appearance".equals(item.path("kind").asText())) {
                continue;
            }
            text.append(item.toString()).append('\n');
            for (String kind : List.of("model", "icon")) {
                if (item.path("files").hasNonNull(kind)) {
                    text.append(sha256(Files.readAllBytes(FILES_DIR.resolve(item.path("files").path(kind).asText())))).append('\n');
                }
            }
        }
        assertThat(sha256(text.toString().getBytes(StandardCharsets.UTF_8))).as("K6 furniture").isEqualTo(FURNITURE_SHA);
    }

    // =====================================================================
    // 도움 함수
    // =====================================================================

    static JsonNode items() throws Exception {
        return JSON.readTree(Files.readString(CATALOG_DIR.resolve("items.json")));
    }

    static Map<String, JsonNode> byId(JsonNode catalog) {
        Map<String, JsonNode> map = new LinkedHashMap<>();
        for (JsonNode item : catalog.path("items")) {
            map.put(item.path("id").asText(), item);
        }
        return map;
    }

    static String text(JsonNode node, String key) {
        JsonNode value = node.get(key);
        return value == null || value.isNull() ? null : value.asText();
    }

    /** draw.hide 문자열 배열. 칸이 없으면 빈 목록. */
    public static List<String> hide(JsonNode draw) {
        List<String> list = new ArrayList<>();
        JsonNode hide = draw.get("hide");
        if (hide != null && hide.isArray()) {
            hide.forEach(value -> list.add(value.asText()));
        }
        return list;
    }

    public static String sha256(byte[] content) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content));
    }
}
