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
 * 경로·슬롯·부착·뼈·좌우·숨김은 human-wardrobe.json을 따른다.
 * 옷 모델 지문과 기본색은 appearance-wear-v2/notes.md, 바이트 수는 해당 원본 GLB 기준이다.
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
    public static final List<Human> HUMANS = List.of(
            new Human("capOrange", "hat", "bone", "head", null, null, List.of(), "a38025abc4d8d4be83d8b6df05d8b6d75d1d246bb08f1c7622dc5f1ca56f0d84", 106128, false),
            new Human("capBlue", "hat", "bone", "head", null, null, List.of(), "978cb0bf1462fa98087f94c8c2c605a17006dd27abbd2fb0f73b1c716217c0a5", 106696, false),
            new Human("capGreen", "hat", "bone", "head", null, null, List.of(), "101e6309009dd20165852aecc1a7d6926cc7a43347d59fad65e0e1f49874daa9", 104700, false),
            new Human("shortsNavy", "bottom", "skin", null, null, "#34507A", List.of("bottom_charcoal_cuffs"), "a7dda626eb7fa76954d21d8db40eb6d7eb0fe6b4eb3d0c3a64d8af2aba052669", 55212, false),
            new Human("shortsBrown", "bottom", "skin", null, null, "#8A5A3B", List.of("bottom_charcoal_cuffs"), "a7dda626eb7fa76954d21d8db40eb6d7eb0fe6b4eb3d0c3a64d8af2aba052669", 55212, false),
            new Human("shortsRed", "bottom", "skin", null, null, "#C8443A", List.of("bottom_charcoal_cuffs"), "a7dda626eb7fa76954d21d8db40eb6d7eb0fe6b4eb3d0c3a64d8af2aba052669", 55212, false),
            new Human("tshirtOrange", "top", "skin", null, null, "#F0873A", List.of("top_white_pocket_tee"), "fa3513907fe2c2ba10e60462ce4a2db989cbf7636bfb90a4122f1c5feb7f5f14", 85032, false),
            new Human("tshirtWhite", "top", "skin", null, null, "#F4F0E8", List.of("top_white_pocket_tee"), "fa3513907fe2c2ba10e60462ce4a2db989cbf7636bfb90a4122f1c5feb7f5f14", 85032, false),
            new Human("tshirtYellow", "top", "skin", null, null, "#F2C440", List.of("top_white_pocket_tee"), "fa3513907fe2c2ba10e60462ce4a2db989cbf7636bfb90a4122f1c5feb7f5f14", 85032, false),
            new Human("shoesBrown", "shoes", "bone", "foot_l", "foot_r", "#7A4A2A", List.of("shoe_canvas_l", "shoe_canvas_r"), "68e3fca255d992eb0adadb0902e171ec0a94c369aba3129e29a5e6931c42b5ca", 41936, false),
            new Human("shoesRed", "shoes", "bone", "foot_l", "foot_r", "#C8443A", List.of("shoe_canvas_l", "shoe_canvas_r"), "68e3fca255d992eb0adadb0902e171ec0a94c369aba3129e29a5e6931c42b5ca", 41936, false),
            new Human("shoesWhite", "shoes", "bone", "foot_l", "foot_r", "#DCD8CF", List.of("shoe_canvas_l", "shoe_canvas_r"), "68e3fca255d992eb0adadb0902e171ec0a94c369aba3129e29a5e6931c42b5ca", 41936, false),
            new Human("mufflerRed", "accessory", "bone", "spine", null, null, List.of(), "a4ef487e4ef09fd45d6544340d3cb3e4e48524fbe6f8f860b1a5cdcdef83b2d4", 65464, false),
            new Human("sunglassesBlack", "face", "bone", "head", null, null, List.of(), "c5c3b555dab1d7c35001fe5ff8e02a8d90afa1a93c7768c69e6c26cffd55e42c", 67588, false),
            new Human("necklaceGold", "accessory", "bone", "spine", null, null, List.of(), "3142b930edb64fd68a7b3fcc3fc371a7f855944c760e8f5a0afbabb2adf8d6ce", 46376, false),
            new Human("backpackRed", "back", "bone", "spine", null, null, List.of(), "3011ea36c17c2d0effc1e6b49a68e3ded43fdfd957c9dd2a021c6a0289d79f27", 87552, false),
            new Human("wear-top-kiln-jacket", "top", "skin", null, null, null, List.of("top_white_pocket_tee"), "113d8d591cdeff2aef76b76320057b8be082db59f13e4a27937affdbb6ac336e", 128184, false),
            new Human("wear-bottom-sage-cargo", "bottom", "skin", null, null, null, List.of("bottom_charcoal_cuffs"), "4c79615acbcb1320cd58342efe9f85ff1b5fef56d284d931636d7143539c9215", 90108, false),
            new Human("wear-hat-breakwater-bucket", "hat", "bone", "head", null, null, List.of(), "139a9f9e4d685ecddbf2672d19be93c105833cee07d5550f6756244ba548feca", 100588, false),
            new Human("wear-top-tide-sailor", "top", "skin", null, null, null, List.of("top_white_pocket_tee"), "10658560df7026df8e59cd75528bccf5618aadd4062fab0de808df9ddcdd013d", 198608, false),
            new Human("wear-bottom-jetty-denim", "bottom", "skin", null, null, null, List.of("bottom_charcoal_cuffs"), "9d40d79b788947060587c740117fabdf49efcb065f66d1001d696f3577d0d1f6", 140508, false),
            new Human("wear-top-field-blouse", "top", "skin", null, null, null, List.of("top_white_pocket_tee"), "63319b9ddb93b6e225e76f585f46d7d5a4fda384065f3a298da9990553fc5c06", 197312, false),
            new Human("wear-bottom-field-trousers", "bottom", "skin", null, null, null, List.of("bottom_charcoal_cuffs"), "035315481002efac392214db97c6536e745a8edb5811834901623411bbad9f54", 160100, false),
            // 2026-11-29: 새 몸에서 앉을 때 정강이가 단단한 신발 목을 뚫어, 신발 목이 정강이를 따르는 뼈대로 휘는 옷(두 짝 한 메시)으로 바꿨다
            new Human("wear-shoe-combat-boot", "shoes", "skin", null, null, null, List.of("shoe_canvas_l", "shoe_canvas_r", "socks"), "d23c7205d6067ec085d667fde87e171a5020d248727a5a91126b457b0ee1ec7c", 133356, false),
            new Human("wear-top-quilted-liner", "top", "skin", null, null, null, List.of("top_white_pocket_tee"), "2b7989b286b41ce4d06d30736bc67c3e9d91389dca94d8fddfb1cb8352faa76a", 170192, false),
            new Human("wear-hat-peddler-straw", "hat", "bone", "head", null, null, List.of(), "aa397ebadbbcdbd59ab0c49eaadfa784e376a53f589d28a5604d4e14dd513eae", 144416, false),
            new Human("wear-hat-bramble-beret", "hat", "bone", "head", null, null, List.of(), "bf998b098ada342a10db7ca06a9c6de7ea0795814c0372b33598b0afec9a5478", 66420, false),
            new Human("wear-face-honey-panto", "face", "bone", "head", null, null, List.of(), "3b4cff02c883892d5f6098b0ee9e87ed3228b5597d921cdabeaf331bb3c49e4f", 92616, false),
            new Human("wear-hat-field-cap", "hat", "bone", "head", null, null, List.of(), "2a47660db33c712f5b9c244e0527ab41888754e04fd1fdc197b72037f9d0cc1d", 116872, false),
            new Human("wear-top-henley-oatmeal", "top", "skin", null, null, null, List.of("top_white_pocket_tee"), "41a81de975fa214146d9aebf7d70b3179c705c4b9d16221a4539b3dfbe86d676", 124500, true),
            new Human("wear-bottom-chino-graphite", "bottom", "skin", null, null, null, List.of("bottom_charcoal_cuffs"), "6475048f092350572a83e6d2157c486c1b30b2a230f3306a9c6f14ce8f67c49c", 71964, true),
            new Human("wear-shoe-strap-sneaker", "shoes", "bone", "foot_l", "foot_r", null, List.of("shoe_canvas_l", "shoe_canvas_r"), "8f858923a67fe5dba89fab003ed6e89666056faf9e0d17ea03afa4327105e351", 47868, true),
            new Human("wear-hat-newsboy-walnut", "hat", "bone", "head", null, null, List.of(), "4a6713d16208030105847fa590897cc06520e9546fb5a8d5681d9a2dc6a61f50", 84408, true),
            new Human("wear-hat-pawprint-cap", "hat", "bone", "head", null, null, List.of(), "1560badc27e4640ce457edec060e693413ab64e75ccb53b65bb46167104b63ef", 117332, true)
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
     * 판매 연결을 포함한 서버 진열 파일의 LF 기준 sha256.
     * 2026-12-01 사용자 요청으로 옷집 진열을 새 몸 기준으로 다시 만들며 진열 상품의 출처 정보(wearableSource·wearableSHA256·wear.body)만 바뀌었다(그 전 261420f6…).
     */
    static final String STOCK_SHA = "c07d95703458a2ae64aba3ff74ea6a4a2f8a30e1b17e4162aaae02207f817cb7";
    public static final String VEST_MODEL_SHA = "c8609e5fcc00cdffd29943c980f8db556255c92fd9d9d82f667c3f7614e04eda";
    /** 기존 옷 31개의 id·kind·name·shopName·description·category·price·slot·alwaysOwned를 줄로 이은 글의 sha256(기준 커밋). */
    static final String OLD_META_SHA = "40649a0bd29d7c5ed36006a49129aefd52b7e78f511966c5658e0199257c0891";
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
        assertThat(sha256(stock.getBytes(StandardCharsets.UTF_8))).as("K4 registered stock sha256").isEqualTo(STOCK_SHA);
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
