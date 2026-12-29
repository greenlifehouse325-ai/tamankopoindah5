"""Export Flora | Gardenville (Lantai 1) and Flora | Lantai 2 from
assets/model/Flora-Gardenville-Studio.blend into high-detail glTF 2.0 (.glb)
files with baked PBR textures, proper cubic UV mapping, and camera metadata.
Does NOT modify the original .blend file.
"""
import json
import os
import struct
import zlib
from math import cos, pi, sin
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

BLEND_PATH = r"d:\Website_TamanKopoIndah\assets\model\Flora-Gardenville-Studio.blend"
OUT_DIR = Path(r"d:\Website_TamanKopoIndah\frontend\public\media\flora")
TEX_DIR = Path(r"d:\Website_TamanKopoIndah\.astro\site-tests\flora\hd-tex")
OUT_DIR.mkdir(parents=True, exist_ok=True)
TEX_DIR.mkdir(parents=True, exist_ok=True)


def write_png_rgb(path, arr_rgb):
    h, w, _ = arr_rgb.shape
    u8 = np.clip(np.rint(arr_rgb * 255.0), 0, 255).astype(np.uint8)
    raw = b"".join(b"\x00" + row.tobytes() for row in u8)
    def chunk(ctype, data):
        return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", zlib.crc32(ctype + data) & 0xFFFFFFFF)
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def fbm_2d(h, w, octaves=4, fx=4, fy=4, seed=10):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp, norm = 1.0, 0.0
    yy = np.linspace(0, 1, h, endpoint=False, dtype=np.float32)[:, None]
    xx = np.linspace(0, 1, w, endpoint=False, dtype=np.float32)[None, :]
    for o in range(octaves):
        gx, gy = max(2, int(fx * 2**o)), max(2, int(fy * 2**o))
        grid = rng.random((gy, gx), dtype=np.float32)
        px, py = (xx * gx) % gx, (yy * gy) % gy
        x0, y0 = px.astype(np.int32), py.astype(np.int32)
        x1, y1 = (x0 + 1) % gx, (y0 + 1) % gy
        tx, ty = px - x0, py - y0
        tx = tx * tx * (3 - 2 * tx)
        ty = ty * ty * (3 - 2 * ty)
        val = grid[y0, x0]*(1-tx)*(1-ty) + grid[y0, x1]*tx*(1-ty) + grid[y1, x0]*(1-tx)*ty + grid[y1, x1]*tx*ty
        acc += val * amp; norm += amp; amp *= 0.52
    return acc / max(norm, 1e-6)


def make_wood_png(name, c_dark, c_light, seed=1):
    h = w = 512
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) / 512.0
    n1 = fbm_2d(h, w, octaves=5, fx=6, fy=2, seed=seed)
    n2 = fbm_2d(h, w, octaves=4, fx=18, fy=4, seed=seed + 5)
    rings = 0.5 + 0.5 * np.sin((xx * 18.0 + n1 * 4.2 + n2 * 1.1) * pi * 2.0)
    t = np.clip(0.62 * rings + 0.38 * n2, 0, 1)[:, :, None]
    d = np.array(c_dark, dtype=np.float32)[None, None, :]
    l = np.array(c_light, dtype=np.float32)[None, None, :]
    rgb = d * (1 - t) + l * t
    p = str(TEX_DIR / f"{name}.png")
    write_png_rgb(p, rgb)
    return p


def make_fabric_png(name, base_rgb, dark=0.82, freq=48, seed=3, weave=True):
    h = w = 512
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) / 512.0
    noise = fbm_2d(h, w, octaves=4, fx=14, fy=14, seed=seed)
    if weave:
        wx = 0.5 + 0.5 * np.sin(xx * freq * pi * 2.0 + noise * 1.2)
        wy = 0.5 + 0.5 * np.sin(yy * freq * pi * 2.0 - noise * 1.2)
        t = (0.42 * wx + 0.42 * wy + 0.16 * noise)[:, :, None]
    else:
        t = noise[:, :, None]
    b = np.array(base_rgb, dtype=np.float32)[None, None, :]
    rgb = b * (dark + (1.08 - dark) * t)
    p = str(TEX_DIR / f"{name}.png")
    write_png_rgb(p, rgb)
    return p


def load_img(path, colorspace="sRGB"):
    name = os.path.basename(path)
    img = bpy.data.images.load(path, check_existing=True)
    img.name = name
    img.colorspace_settings.name = colorspace
    try:
        img.pack()
    except Exception:
        pass
    return img


def set_gltf_principled(mat, img=None, base_rgb=(0.8, 0.8, 0.8), roughness=0.45, metallic=0.0,
                        em_rgb=None, em_strength=0.0, alpha=1.0, coat=0.0, unlit=False, blend=False):
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (500, 0)
    if unlit and img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.location = (-200, 0)
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Strength"].default_value = em_strength
        em.location = (180, 0)
        nt.links.new(tex.outputs["Color"], em.inputs["Color"])
        nt.links.new(em.outputs[0], out.inputs[0])
        return mat
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (180, 0)
    inp = bsdf.inputs
    if img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.location = (-220, 100)
        nt.links.new(tex.outputs["Color"], inp["Base Color"])
    else:
        inp["Base Color"].default_value = (*base_rgb, 1.0)
    inp["Roughness"].default_value = roughness
    inp["Metallic"].default_value = metallic
    inp["Alpha"].default_value = alpha
    if "Coat Weight" in inp:
        inp["Coat Weight"].default_value = coat
    if em_rgb and em_strength > 0:
        inp["Emission Color"].default_value = (*em_rgb, 1.0)
        inp["Emission Strength"].default_value = em_strength
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    if blend or alpha < 0.99:
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
    return mat


def apply_cubic_uv(mesh, world_matrix, scale=0.55):
    uv_layer = mesh.uv_layers.active or mesh.uv_layers.new(name="UVMap")
    # Ensure world-axis box projection for crisp real-world tiling (no stretching!)
    verts = mesh.vertices
    nm = world_matrix.to_3x3()
    for poly in mesh.polygons:
        n_world = (nm @ poly.normal).normalized()
        ax, ay, az = abs(n_world.x), abs(n_world.y), abs(n_world.z)
        for li in poly.loop_indices:
            v_world = world_matrix @ verts[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv_layer.data[li].uv = (v_world.x * scale, v_world.y * scale)
            elif ax >= ay:
                uv_layer.data[li].uv = (v_world.y * scale, v_world.z * scale)
            else:
                uv_layer.data[li].uv = (v_world.x * scale, v_world.z * scale)


def to_gltf_vec(v):
    # Blender Z-up (x, y, z) -> glTF/Three.js Y-up (x, z, -y)
    return [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]


bpy.ops.wm.open_mainfile(filepath=BLEND_PATH)

# Generate crisp seamless PBR PNG textures (linear-safe sRGB!)
img_walnut = load_img(make_wood_png("walnut", (0.28, 0.17, 0.10), (0.50, 0.34, 0.21), seed=11))
img_oak = load_img(make_wood_png("oak", (0.52, 0.38, 0.24), (0.76, 0.61, 0.44), seed=23))
img_boucle = load_img(make_fabric_png("boucle", (0.87, 0.83, 0.77), dark=0.88, freq=52, seed=31, weave=False))
img_throw = load_img(make_fabric_png("throw", (0.52, 0.30, 0.18), dark=0.78, freq=42, seed=41, weave=True))
img_drape = load_img(make_fabric_png("drape", (0.73, 0.67, 0.60), dark=0.88, freq=36, seed=51, weave=True))
img_jute = load_img(make_fabric_png("jute", (0.68, 0.62, 0.54), dark=0.76, freq=38, seed=61, weave=True))
img_plaster = load_img(make_fabric_png("plaster", (0.90, 0.87, 0.82), dark=0.95, freq=20, seed=71, weave=False))

# Grab already-packed hero images
def grab_img(name):
    return bpy.data.images.get(name)

img_calacatta = grab_img("Tex_Calacatta_Slab")
img_crema = grab_img("Tex_Crema_Floor")
img_limestone = grab_img("Tex_Limestone_Wall")

# Rewrite materials into clean glTF-compatible PBR Principled BSDF graphs
cubic_uv_mats = {}
for m in list(bpy.data.materials):
    n = m.name
    # Preserve custom artwork mats untouched (they already have clean TexImage -> Principled!)
    if n.startswith(("Hero_Art_", "Art_Kids")):
        continue
    if n == "Hero_Calacatta_Slab" and img_calacatta:
        set_gltf_principled(m, img_calacatta, roughness=0.14, coat=0.45)
        cubic_uv_mats[n] = 0.62
    elif n == "Hero_Crema_Floor" and img_crema:
        set_gltf_principled(m, img_crema, roughness=0.16, coat=0.38)
        cubic_uv_mats[n] = 0.56
    elif n == "Hero_Limestone" and img_limestone:
        set_gltf_principled(m, img_limestone, roughness=0.72)
        cubic_uv_mats[n] = 0.45
    elif n in ("Hero_Walnut", "Flora | walnut | timber"):
        set_gltf_principled(m, img_walnut, roughness=0.38, coat=0.12)
        cubic_uv_mats[n] = 0.90
    elif n in ("Hero_Oak", "Flora | oaklight | timber", "Flora | laminate | timber"):
        set_gltf_principled(m, img_oak, roughness=0.42, coat=0.08)
        cubic_uv_mats[n] = 0.90
    elif n in ("Hero_Boucle_Cream", "Flora | cream | cloth", "Flora | wool | cloth", "Flora | linenfold | cloth", "Flora | cushion | cloth"):
        set_gltf_principled(m, img_boucle, roughness=0.88)
        cubic_uv_mats[n] = 1.60
    elif n in ("Hero_Throw_Cognac", "Flora | leather | cloth"):
        set_gltf_principled(m, img_throw, roughness=0.90)
        cubic_uv_mats[n] = 1.40
    elif n == "Hero_Linen_Drape":
        set_gltf_principled(m, img_drape, roughness=0.88)
        cubic_uv_mats[n] = 1.30
    elif n in ("Hero_Jute_Rug", "Flora | rug | carpet"):
        set_gltf_principled(m, img_jute, roughness=0.94)
        cubic_uv_mats[n] = 0.95
    elif n in ("Hero_Plaster", "Flora | plaster | paint", "Flora | wool | paint", "Flora | sand | paint"):
        set_gltf_principled(m, img_plaster, roughness=0.82)
        cubic_uv_mats[n] = 0.65
    elif n in ("Hero_Brass", "Flora | brass | plain"):
        set_gltf_principled(m, base_rgb=(0.82, 0.59, 0.30), roughness=0.20, metallic=0.95)
    elif n in ("Hero_Dark_Bronze", "Flora | iron | plain"):
        set_gltf_principled(m, base_rgb=(0.06, 0.055, 0.052), roughness=0.30, metallic=0.86)
    elif n == "Hero_Graphite_Stainless":
        set_gltf_principled(m, base_rgb=(0.30, 0.295, 0.29), roughness=0.22, metallic=0.92, coat=0.12)
    elif n in ("Hero_Chrome", "Flora | metal | plain"):
        set_gltf_principled(m, base_rgb=(0.84, 0.85, 0.86), roughness=0.12, metallic=0.96)
    elif n in ("Hero_Taupe_Cabinet",):
        set_gltf_principled(m, base_rgb=(0.50, 0.42, 0.36), roughness=0.34, coat=0.18)
    elif n in ("Hero_Arch_Glass", "Hero_Clear_Glass", "Flora | glass | plain"):
        set_gltf_principled(m, base_rgb=(0.94, 0.97, 0.96), roughness=0.04, alpha=0.18, blend=True)
    elif n == "Hero_Amber_Glass":
        set_gltf_principled(m, base_rgb=(0.58, 0.26, 0.08), roughness=0.08, alpha=0.72, blend=True)
    elif n == "Hero_Sheer_Voile":
        set_gltf_principled(m, base_rgb=(0.95, 0.92, 0.87), roughness=0.86, alpha=0.52, blend=True)
    elif n in ("Hero_LED_Cove", "Hero_LED_Soft", "Flora | light | cove"):
        set_gltf_principled(m, base_rgb=(1.0, 0.72, 0.42), roughness=0.2, em_rgb=(1.0, 0.65, 0.30), em_strength=3.6)
    elif n in ("Hero_LED_Ring", "Flora | light | ring"):
        set_gltf_principled(m, base_rgb=(1.0, 0.78, 0.50), roughness=0.18, em_rgb=(1.0, 0.70, 0.36), em_strength=4.8)
    elif n in ("Hero_Downlight_LED", "Flora | light | globe"):
        set_gltf_principled(m, base_rgb=(1.0, 0.84, 0.62), roughness=0.12, em_rgb=(1.0, 0.78, 0.50), em_strength=5.5)
    elif n == "Hero_Candle_Flame":
        set_gltf_principled(m, base_rgb=(1.0, 0.76, 0.32), roughness=0.1, em_rgb=(1.0, 0.65, 0.18), em_strength=10.0)
    elif n == "Flora | facade | plain":
        # Preserve packed facade image cleanly
        facade_img = next((node.image for node in m.node_tree.nodes if node.type == "TEX_IMAGE" and node.image), None)
        if facade_img:
            set_gltf_principled(m, facade_img, unlit=True, em_strength=1.15)
    elif n.startswith("Flora | leaf") or n.startswith("Hero_Leaf"):
        col = (0.14, 0.24, 0.06) if "Dark" in n else (0.20, 0.30, 0.11)
        set_gltf_principled(m, base_rgb=col, roughness=0.38, coat=0.18)
    elif n == "Hero_Courtyard_Grass" or n == "Flora | grass | plain":
        set_gltf_principled(m, base_rgb=(0.14, 0.25, 0.06), roughness=0.86)
    elif n == "Hero_Bonsai_Bark":
        set_gltf_principled(m, base_rgb=(0.20, 0.15, 0.11), roughness=0.88)
    elif n == "Hero_Planter_Concrete":
        set_gltf_principled(m, base_rgb=(0.34, 0.32, 0.30), roughness=0.78)
    elif n == "Hero_Pebble_Light":
        set_gltf_principled(m, base_rgb=(0.78, 0.75, 0.70), roughness=0.48)
    elif n == "Hero_Pebble_Mid":
        set_gltf_principled(m, base_rgb=(0.48, 0.45, 0.42), roughness=0.50)
    elif n == "Hero_Pebble_Dark":
        set_gltf_principled(m, base_rgb=(0.25, 0.24, 0.23), roughness=0.54)
    elif n in ("Hero_Ceramic_Cream", "Flora | porcelain | plain", "Flora | ceramic | plain"):
        set_gltf_principled(m, base_rgb=(0.88, 0.85, 0.80), roughness=0.18, coat=0.42)
    elif n == "Hero_Ceramic_Charcoal":
        set_gltf_principled(m, base_rgb=(0.12, 0.115, 0.11), roughness=0.28, coat=0.26)
    elif n == "Flora | screen | plain" or n == "F2_OLED_Screen":
        set_gltf_principled(m, base_rgb=(0.018, 0.018, 0.022), roughness=0.10, coat=0.50)
    elif n == "Flora | tile | stone":
        if img_crema:
            set_gltf_principled(m, img_crema, roughness=0.18, coat=0.32)
            cubic_uv_mats[n] = 0.56
    elif n == "Flora | cream | stone":
        if img_calacatta:
            set_gltf_principled(m, img_calacatta, roughness=0.16, coat=0.38)
            cubic_uv_mats[n] = 0.62


CEIL_PREFIXES = ("Plafon", "Soffit", "Cove_", "DL_", "Courtyard_Ceiling", "F2_Ceil", "F2_Sof", "F2_Cove", "F2_DL")

meta = {"floors": {}}

for scene_name, key, out_name in [
    ("Flora | Gardenville", "floor1", "hd-lantai1.glb"),
    ("Flora | Lantai 2", "floor2", "hd-lantai2.glb"),
]:
    sc = bpy.data.scenes.get(scene_name)
    if not sc:
        raise RuntimeError(f"Scene not found: {scene_name}")
    bpy.context.window.scene = sc

    # Select ONLY visible renderable meshes (skip hidden originals, cameras, lights)
    bpy.ops.object.select_all(action="DESELECT")
    seen_data = set()
    cams = []
    for ob in sc.objects:
        if ob.type == "CAMERA":
            # Compute target along camera -Z forward axis
            fwd = ob.matrix_world.to_3x3() @ Vector((0, 0, -1))
            pos = ob.matrix_world.translation
            tgt = pos + fwd * 3.0
            cams.append({
                "name": ob.name,
                "pos": to_gltf_vec(pos),
                "target": to_gltf_vec(tgt),
                "fov": round(float(ob.data.angle_y * 180.0 / pi), 2),
            })
            continue
        if ob.type != "MESH" or ob.hide_render:
            continue
        # Skip overly large backdrop inside dollhouse top-down bounds? Keep it tagged!
        if any(ob.name.startswith(p) for p in CEIL_PREFIXES):
            ob.name = "CEIL_" + ob.name
        # Assign crisp world-space cubic UVs for procedural/box-mapped textures
        if ob.data not in seen_data and ob.data.materials:
            mat0 = ob.data.materials[0]
            if mat0 and mat0.name in cubic_uv_mats:
                # Duplicate datablock if shared across different matrices (rare here)
                apply_cubic_uv(ob.data, ob.matrix_world, scale=cubic_uv_mats[mat0.name])
                seen_data.add(ob.data)
        ob.select_set(True)

    # Sort nicely: put cameras in logical room order
    cam_order = ["Ruang makan", "Ruang keluarga", "Taman dalam", "Kamar bawah", "Kamar utama", "Kamar anak"]
    cams.sort(key=lambda c: cam_order.index(c["name"]) if c["name"] in cam_order else 99)

    out_path = str(OUT_DIR / out_name)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_yup=True,
        export_image_format="AUTO",
        export_extras=False,
    )
    size_mb = round(os.path.getsize(out_path) / (1024 * 1024), 2)
    meta["floors"][key] = {
        "glb": f"/media/flora/{out_name}",
        "sizeMB": size_mb,
        "cameras": cams,
    }
    print(f"Exported {out_name}: {size_mb} MB, {len(cams)} cameras")

meta_path = OUT_DIR / "hd-meta.json"
meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
print("Wrote", meta_path)
