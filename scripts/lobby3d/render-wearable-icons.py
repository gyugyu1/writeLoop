"""Rebuild with: python -B scripts/lobby3d/render-wearable-icons.py (Pillow and Blender required).
Optional arguments: --blender PATH, --repo PATH, --out DIR, or --sheets-only to verify existing PNGs in DIR/icons.
Renders go to DIR/icons (default DIR: <system temp>/wearable-item-icons). Afterwards copy the PNGs into
apps/backend/src/main/resources/catalog/files and goggles.png into apps/mobile/assets/icons/wearables.
Note: before-after.png compares the repo's current icons (left, "before") with the DIR/icons renders (right).
Once the new PNGs are copied into the repo, running --sheets-only makes both columns identical, so build the
comparison sheet before copying.
"""
import argparse
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

DEFAULT_REPO = Path(__file__).resolve().parents[2]
ROOT = Path(os.environ.get("WEARABLE_ICON_OUT") or Path(tempfile.gettempdir()) / "wearable-item-icons")
ICON_DIR = ROOT / "icons"
ANGLES = {"hat": (27, 19), "top": (16, 10), "bottom": (19, 13),
          "shoes": (24, 24), "face": (16, 12), "back": (158, 16),
          "accessory": (18, 20)}
SLOTS = ("hat", "top", "bottom", "shoes", "face", "back", "accessory")
ANGLES_BY_ID = {"necklaceGold": (13, 16), "goggles": (18, 14),
                "wear-hat-peddler-straw": (23, 13)}


def catalog(repo):
    folder = repo / "apps/backend/src/main/resources/catalog"
    mobile = repo / "apps/mobile/assets"
    bundled = {"id": "goggles", "slot": "face", "name": "라룹이 고글"}
    rows = []
    ids = set()
    filenames = set()
    for item in json.loads((folder / "items.json").read_bytes())["items"]:
        if item["kind"] != "wearable":
            continue
        assets = item.get("assets") or item.get("files")
        if assets:
            model = folder / "files" / assets["model"]
            old = folder / "files" / assets["icon"]
            if old.name != assets["icon"]:
                raise ValueError(assets["icon"])
        elif item["id"] == "goggles":
            model = mobile / "models/wear-goggles.glb"
            old = mobile / "icons/wearables/goggles.png"
        else:
            raise ValueError(f"No assets for {item['id']}")
        if not model.is_file() or not old.is_file():
            raise FileNotFoundError((model, old))
        if item["id"] in ids or old.name in filenames:
            raise ValueError(f"Duplicate item or icon: {item['id']}")
        ids.add(item["id"])
        filenames.add(old.name)
        rows.append((item, model, old))
    if "goggles" not in ids:
        rows.append((bundled, mobile / "models/wear-goggles.glb", mobile / "icons/wearables/goggles.png"))
    return rows


def studio(bpy):
    from mathutils import Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_adaptive_sampling = False
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = 256
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("Studio")
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (1, 0.97, 0.92, 1)
    background.inputs["Strength"].default_value = 0.45
    scene.world = world
    light = bpy.data.lights.new("Sun", "SUN")
    light.energy = 2.4
    sun = bpy.data.objects.new("Sun", light)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    camera = bpy.data.cameras.new("Product")
    camera.type = "ORTHO"
    camera.clip_start = 0.001
    obj = bpy.data.objects.new("Product", camera)
    scene.collection.objects.link(obj)
    scene.camera = obj
    return scene


def fabric_and_color(meshes, slot, color):
    """Preserve printed textures, shading the inside of each shell as its lining."""
    materials = {m for obj in meshes for m in obj.data.materials if m}
    for material in materials:
        tree = material.node_tree
        shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
        base = shader.inputs["Base Color"]
        if color:
            rgb = [int(color[n:n+2], 16) / 255 for n in (1, 3, 5)]
            base.default_value = (*[v / 12.92 if v <= 0.04045 else
                                   ((v + 0.055) / 1.055) ** 2.4 for v in rgb], 1)
        if slot not in ("hat", "top", "bottom"):
            continue
        material.use_backface_culling = False
        mix = tree.nodes.new("ShaderNodeMixRGB")
        mix.blend_type = "MULTIPLY"
        mix.inputs[2].default_value = (0.40, 0.36, 0.33, 1)
        if base.is_linked:
            tree.links.new(base.links[0].from_socket, mix.inputs[1])
        else:
            mix.inputs[1].default_value = tuple(base.default_value)
        geometry = tree.nodes.new("ShaderNodeNewGeometry")
        tree.links.new(geometry.outputs["Backfacing"], mix.inputs[0])
        tree.links.new(mix.outputs[0], base)


def arrange_shoes(scene, meshes, draw):
    from mathutils import Matrix, Vector
    if draw.get("mirror") or draw.get("bone") == "foot_l":
        # Provide space between the soles even in the three-quarter projection.
        for shoe in meshes:
            shoe.matrix_world = Matrix.Translation((0.025, 0, 0)) @ shoe.matrix_world
            other = shoe.copy()
            scene.collection.objects.link(other)
            other.matrix_world = Matrix.Diagonal(Vector((-1, 1, 1, 1))) @ shoe.matrix_world
            other.matrix_world.translation += Vector((0, 0.016, 0))
        return
    # The skinned combat boot asset already has symmetrical left/right geometry.
    # Offset both halves in mesh space, retaining skin weights and UVs.
    for obj in meshes:
        inv = obj.matrix_world.to_3x3().inverted()
        for v in obj.data.vertices:
            x = (obj.matrix_world @ v.co).x
            v.co += inv @ (Vector((0.025, 0, 0)) if x > 0 else Vector((-0.025, 0.016, 0)))


def product_meshes(scene):
    # Blender creates bone-display geometry in a non-rendering collection on skin import.
    return [obj for obj in scene.objects if obj.type == "MESH" and not obj.hide_render
            and any(not c.hide_render and c.name != "glTF_not_exported" for c in obj.users_collection)]


def frame(scene, bpy, yaw, pitch):
    from mathutils import Vector
    yaw, pitch = map(math.radians, (yaw, pitch))
    view = Vector((math.sin(yaw)*math.cos(pitch), -math.cos(yaw)*math.cos(pitch), math.sin(pitch)))
    q = (-view).to_track_quat("-Z", "Y")
    right, up = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0))
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    points = []
    for obj in product_meshes(scene):
        evaluated = obj.evaluated_get(deps)
        points.extend(evaluated.matrix_world @ v.co for v in evaluated.data.vertices)
    spans = []
    center = Vector((0, 0, 0))
    for axis in (right, up, view):
        values = [p.dot(axis) for p in points]
        lo, hi = min(values), max(values)
        center += axis * ((lo + hi) / 2)
        spans.append(hi - lo)
    scene.camera.location = center + view * (2 + max(spans))
    scene.camera.rotation_euler = q.to_euler()
    scene.camera.data.ortho_scale = max(spans[:2]) / 0.80


def render(repo):
    import bpy
    ICON_DIR.mkdir(parents=True, exist_ok=True)
    for item, model, old in catalog(repo):
        scene = studio(bpy)
        bpy.ops.import_scene.gltf(filepath=str(model))
        meshes = product_meshes(scene)
        if not meshes or any("writeloop_body" in o.name.lower() for o in meshes):
            raise ValueError(f"Unexpected mesh in {model}")
        draw = item.get("draw", {})
        slot = item["slot"]
        fabric_and_color(meshes, slot, draw.get("color"))
        if slot == "shoes":
            arrange_shoes(scene, meshes, draw)
        frame(scene, bpy, *ANGLES_BY_ID.get(item["id"], ANGLES[slot]))
        scene.render.filepath = str(ICON_DIR / old.name)
        bpy.ops.render.render(write_still=True)
        print(f"Rendered {old.name}", flush=True)


def sheets(repo):
    from PIL import Image, ImageDraw, ImageFont
    rows = catalog(repo)
    by_name = {old.name for item, model, old in rows}
    actual = {p.name for p in ICON_DIR.iterdir()}
    if actual != by_name:
        raise ValueError(f"Missing {by_name-actual}; extra {actual-by_name}")
    stats = []
    for item, model, old in rows:
        path = ICON_DIR / old.name
        with Image.open(path) as im:
            im.load()
            if im.format != "PNG" or im.mode != "RGBA" or im.size != (256, 256):
                raise ValueError(path)
            alpha = im.getchannel("A")
            if alpha.getextrema() != (0, 255):
                raise ValueError(f"Opacity: {path}")
            x, y, r, b = alpha.point(lambda v: 255 if v >= 16 else 0).getbbox()
            fill = max(r-x, b-y) / 256
            if not 0.76 <= fill <= 0.84 or max(abs((x+r)/2-128), abs((y+b)/2-128)) > 4:
                raise ValueError(f"Framing {path}: {(x,y,r,b)}")
            stats.append((item["slot"], old.name, path.stat().st_size, fill))
    cream, ink = "#FFF6E6", "#332D27"
    def font(size, bold=False):
        name = "malgunbd.ttf" if bold else "malgun.ttf"
        windir = os.environ.get("WINDIR")
        if not windir:
            raise SystemExit(f"Cannot find the {name} Korean font: WINDIR is not set (the sheets need Windows' Malgun Gothic).")
        return ImageFont.truetype(str(Path(windir) / "Fonts" / name), size)
    def thumb(canvas, path, left, top, size):
        with Image.open(path) as raw:
            scaled = raw.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
            canvas.paste(scaled, (left, top), scaled)
    ordered = sorted(rows, key=lambda row: SLOTS.index(row[0]["slot"]))
    cols, cw, ch = 6, 194, 145
    img = Image.new("RGB", (cols*cw, 68 + math.ceil(len(rows)/cols)*ch), cream)
    pen = ImageDraw.Draw(img)
    pen.text((20, 12), "착용 아이템", font=font(30, True), fill=ink)
    pen.text((img.width-20, 33), f"{len(rows)}종", anchor="rm", font=font(18), fill=ink)
    for n, (item, model, old) in enumerate(ordered):
        x, y = (n % cols)*cw, 68+(n//cols)*ch
        pen.rectangle((x, y, x+cw-1, y+ch-1), outline="#E9DECA")
        thumb(img, ICON_DIR/old.name, x+(cw-108)//2, y+2, 108)
        pen.text((x+cw//2, y+123), item["name"], font=font(15), fill=ink, anchor="mm")
    img.save(ROOT/"contact-sheet.png")
    examples = ["capOrange", "wear-top-henley-oatmeal", "shortsNavy", "wear-shoe-strap-sneaker",
                "goggles", "backpackRed", "mufflerRed"]
    lookup = {item["id"]: (item, old) for item, _, old in rows}
    compare = Image.new("RGB", (620, 86 + 110*len(examples)), cream)
    pen = ImageDraw.Draw(compare)
    for x, label in [(22, "착용 부위"), (317, "기존"), (510, "단독 렌더")]:
        pen.text((x, 43), label, anchor="lm" if x==22 else "mm", font=font(23, True), fill=ink)
    for n, name in enumerate(examples):
        item, old = lookup[name]
        y = 86 + n*110
        pen.line((16,y,604,y), fill="#DCCFB9")
        pen.text((22,y+27), item["slot"], font=font(15), fill="#695E51")
        pen.text((22,y+54), item["name"], font=font(17, True), fill=ink)
        thumb(compare, old, 263, y+1, 108)
        thumb(compare, ICON_DIR/old.name, 456, y+1, 108)
    compare.save(ROOT/"before-after.png")
    count = sum(i["kind"] == "wearable" for i in json.loads(
        (repo/"apps/backend/src/main/resources/catalog/items.json").read_bytes())["items"])
    lines = ["# 착용 아이템 단독 렌더", "", "| 검증 항목 | 결과 |", "|---|---|",
             f"| 카탈로그 커버리지 | {count}/{count} (100%), 누락·중복 0 |",
             f"| 아이콘 | {len(stats)}종, 256×256 RGBA PNG, 합계 {sum(s[2] for s in stats):,}바이트 |",
             "| 파일명 | items.json의 files.icon과 대조. 고글은 앱 번들의 goggles.png 사용 |",
             "| 렌더 | Cycles CPU 48 샘플, Standard, 투명 필름, 웜 월드와 태양광 |",
             "| 메시·재질 | 착용 GLB만 로드. 의류·모자 양면 셰이딩 및 텍스처를 보존하는 어두운 안감. draw.color는 sRGB에서 선형값으로 변환 |",
             "| 신발 | 한 짝 GLB는 좌우 반사. 양쪽 메시가 있는 전투화는 간격만 조정 |",
             "| 구도 | 부위별 정사영. 카메라에 투영한 메시의 가로·세로 경계로 중심과 배율을 결정 |",
             "", "긴 변 점유율은 알파 16/255 이상인 픽셀을 기준으로 측정했다.", "",
             "| 부위 | 파일명 | 바이트 | 긴 변 점유율 |", "|---|---|---:|---:|"]
    lines.extend(f"| {slot} | {name} | {size:,} | {fill:.1%} |" for slot,name,size,fill in stats)
    (ROOT/"notes.md").write_text("\n".join(lines)+"\n", encoding="utf-8")
    print(f"Verified {len(stats)} PNGs, catalog {count}/{count}; sizes and alpha bounds OK.")


def main():
    if "--" in sys.argv and "--render" in sys.argv:
        render(Path(sys.argv[sys.argv.index("--render")+1]))
        return
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=DEFAULT_REPO)
    parser.add_argument("--blender", type=Path)
    parser.add_argument("--out", type=Path, help="output folder (icons/, contact-sheet.png, notes.md)")
    parser.add_argument("--sheets-only", action="store_true")
    args = parser.parse_args()
    if args.out:
        global ROOT, ICON_DIR
        ROOT = args.out.resolve()
        ICON_DIR = ROOT / "icons"
        os.environ["WEARABLE_ICON_OUT"] = str(ROOT)
    ROOT.mkdir(parents=True, exist_ok=True)
    if not args.sheets_only:
        exe = args.blender or shutil.which("blender") or next(
            Path(os.environ.get("ProgramFiles", r"C:\Program Files")).joinpath("Blender Foundation").glob("Blender 5.2/blender.exe"), None)
        if not exe:
            raise SystemExit("Blender executable not found: pass --blender PATH, add blender to PATH, "
                             "or install Blender 5.2 under Program Files\\Blender Foundation.")
        with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
            env = dict(os.environ, TEMP=tmp, TMP=tmp, TMPDIR=tmp, PYTHONDONTWRITEBYTECODE="1",
                       BLENDER_USER_RESOURCES=tmp, XDG_CACHE_HOME=tmp)
            subprocess.run([str(exe), "-b", "--factory-startup", "--disable-autoexec",
                            "--python-exit-code", "1", "-P", str(Path(__file__).resolve()),
                            "--", "--render", str(args.repo)], cwd=ROOT, env=env, check=True)
    sheets(args.repo)


if __name__ == "__main__":
    main()


