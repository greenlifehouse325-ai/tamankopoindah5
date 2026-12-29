"""Build a photorealistic `Flora | Lantai 2` scene inside Flora-Gardenville-Studio.blend.
Covers Kamar Utama (master bedroom) and Kamar Anak & Meja Belajar (kids/study bedroom).
"""
import json
import os
import random
import struct
import zlib
from math import cos, pi, radians, sin
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

STAGE = Path(r"d:\Website_TamanKopoIndah\.astro\site-tests\flora")
TEX_DIR = STAGE / "textures"
TEX_DIR.mkdir(parents=True, exist_ok=True)
SCENE_NAME = "Flora | Lantai 2"

# Reuse materials/images already created in Floor 1 scene where present
old_scene = bpy.data.scenes.get(SCENE_NAME)
if old_scene:
    # Make sure we are not currently viewing old_scene when deleting it
    other = bpy.data.scenes.get("Flora | Gardenville")
    if other:
        bpy.context.window.scene = other
    for ob in list(old_scene.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.scenes.remove(old_scene)

scene = bpy.data.scenes.new(SCENE_NAME)
scene["source"] = "Gardenville / Flora / floor2.json"
bpy.context.window.scene = scene

scene.world = bpy.data.worlds.get("World_Lantai2") or bpy.data.worlds.new("World_Lantai2")
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes.get("Background")
bg.inputs[0].default_value = (0.76, 0.87, 1.0, 1.0)
bg.inputs[1].default_value = 0.65


def get_mat(name, fallback_rgb=(0.8, 0.78, 0.75), roughness=0.45, metallic=0.0, coat=0.0, sheen=0.0, emission=None, em_strength=0.0):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*fallback_rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    if emission and em_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = em_strength
    m.diffuse_color = (*fallback_rgb, 1.0)
    return m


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


def load_tex(name, arr_rgb):
    path = str(TEX_DIR / f"{name}.png")
    write_png_rgb(path, arr_rgb)
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    img = bpy.data.images.load(path, check_existing=False)
    img.name = name
    img.colorspace_settings.name = "sRGB"
    img.pack()
    return img


def make_art_mat(name, img):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.65
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    return m


def generate_master_art():
    size = 768
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rgb = np.ones((size, size, 3), dtype=np.float32) * np.array([0.925, 0.905, 0.865], dtype=np.float32)
    # Soft organic overlapping olive/taupe/charcoal shapes matching flora-utama.960.webp
    c1 = np.hypot((xx - 0.36) * 0.95, (yy - 0.56) * 1.15)
    m1 = np.clip((0.30 - c1) * 110, 0, 1)[:, :, None]
    rgb = rgb * (1 - m1) + np.array([0.74, 0.69, 0.61]) * m1
    c2 = np.hypot((xx - 0.66) * 1.0, (yy - 0.68) * 1.15)
    m2 = np.clip((0.28 - c2) * 110, 0, 1)[:, :, None]
    rgb = rgb * (1 - m2) + np.array([0.27, 0.31, 0.24]) * m2
    c3 = np.hypot((xx - 0.48) * 1.2, (yy - 0.32) * 1.25)
    m3 = np.clip((0.18 - c3) * 110, 0, 1)[:, :, None]
    rgb = rgb * (1 - m3) + np.array([0.56, 0.51, 0.43]) * m3
    pad = 0.055
    mask = (xx < pad) | (xx > 1 - pad) | (yy < pad) | (yy > 1 - pad)
    rgb[mask] = np.array([0.95, 0.935, 0.905])
    return make_art_mat("Hero_Art_Master", load_tex("Tex_Art_Master", rgb))


def generate_kids_art(name, variant):
    size = 640
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rgb = np.ones((size, size, 3), dtype=np.float32) * np.array([0.94, 0.915, 0.87], dtype=np.float32)
    if variant == 0:
        # Playful minimalist sage arch & sun shapes
        arch = ((np.abs(xx - 0.5) < 0.26) & (yy > 0.42) & (yy < 0.84)) | (np.hypot(xx - 0.5, (yy - 0.42) * 1.1) < 0.26)
        rgb[arch] = np.array([0.45, 0.52, 0.39])
        sun = np.hypot(xx - 0.5, yy - 0.42) < 0.12
        rgb[sun] = np.array([0.84, 0.72, 0.50])
        dot = np.hypot(xx - 0.5, yy - 0.68) < 0.08
        rgb[dot] = np.array([0.92, 0.89, 0.84])
    else:
        # Cute minimalist bear silhouette in sage & cream
        head = np.hypot(xx - 0.5, (yy - 0.52) * 1.05) < 0.22
        ear1 = np.hypot(xx - 0.33, yy - 0.33) < 0.09
        ear2 = np.hypot(xx - 0.67, yy - 0.33) < 0.09
        rgb[head | ear1 | ear2] = np.array([0.45, 0.52, 0.39])
        snout = np.hypot(xx - 0.5, (yy - 0.58) * 1.35) < 0.10
        rgb[snout] = np.array([0.89, 0.85, 0.77])
        eye1 = np.hypot(xx - 0.43, yy - 0.48) < 0.022
        eye2 = np.hypot(xx - 0.57, yy - 0.48) < 0.022
        nose = np.hypot(xx - 0.50, yy - 0.56) < 0.025
        rgb[eye1 | eye2 | nose] = np.array([0.16, 0.18, 0.14])
    pad = 0.06
    mask = (xx < pad) | (xx > 1 - pad) | (yy < pad) | (yy > 1 - pad)
    rgb[mask] = np.array([0.96, 0.945, 0.92])
    return make_art_mat(name, load_tex(f"Tex_{name}", rgb))


# Shared hero materials
m_floor = get_mat("Hero_Crema_Floor", (0.83, 0.79, 0.73), roughness=0.14, coat=0.45)
m_marble = get_mat("Hero_Calacatta_Slab", (0.87, 0.84, 0.79), roughness=0.11, coat=0.55)
m_plaster = get_mat("Hero_Plaster", (0.86, 0.81, 0.74), roughness=0.80)
m_walnut = get_mat("Hero_Walnut", (0.21, 0.11, 0.055), roughness=0.34, coat=0.16)
m_oak = get_mat("Hero_Oak", (0.48, 0.33, 0.19), roughness=0.38, coat=0.10)
m_boucle = get_mat("Hero_Boucle_Cream", (0.83, 0.77, 0.69), roughness=0.88, sheen=0.42)
m_drape = get_mat("Hero_Linen_Drape", (0.58, 0.50, 0.41), roughness=0.88, sheen=0.35)
m_sheer = get_mat("Hero_Sheer_Voile", (0.94, 0.91, 0.86), roughness=0.82)
m_jute = get_mat("Hero_Jute_Rug", (0.54, 0.46, 0.37), roughness=0.94, sheen=0.20)
m_brass = get_mat("Hero_Brass", (0.80, 0.57, 0.28), roughness=0.20, metallic=0.96)
m_dark = get_mat("Hero_Dark_Bronze", (0.045, 0.040, 0.038), roughness=0.28, metallic=0.88)
m_chrome = get_mat("Hero_Chrome", (0.82, 0.83, 0.84), roughness=0.10, metallic=0.98)
m_ceramic_w = get_mat("Hero_Ceramic_Cream", (0.87, 0.83, 0.77), roughness=0.16, coat=0.45)
m_cove = get_mat("Hero_LED_Cove", (1.0, 0.65, 0.31), emission=(1.0, 0.62, 0.27), em_strength=8.5)
m_dl_led = get_mat("Hero_Downlight_LED", (1.0, 0.80, 0.56), emission=(1.0, 0.78, 0.50), em_strength=14.0)
m_arch_glass = get_mat("Hero_Arch_Glass", (0.97, 0.985, 0.975), roughness=0.02)
m_olive = get_mat("F2_Olive_Throw", (0.21, 0.24, 0.14), roughness=0.90, sheen=0.48)
m_sage = get_mat("F2_Sage_Accent", (0.34, 0.40, 0.31), roughness=0.88, sheen=0.42)
m_linen_w = get_mat("F2_Crisp_Duvet", (0.89, 0.86, 0.81), roughness=0.84, sheen=0.35)
m_screen = get_mat("F2_OLED_Screen", (0.012, 0.012, 0.015), roughness=0.09, coat=0.50)
m_art_master = generate_master_art()
m_art_kids0 = generate_kids_art("Art_Kids0", 0)
m_art_kids1 = generate_kids_art("Art_Kids1", 1)

# Load base floor2.json geometry (stretching walls/doors/windows up to full room height 2.70m!)
palette, objects = json.loads((STAGE / "floor2.json").read_text())
for name, mat_key, verts, faces in objects:
    if not faces:
        continue
    kind = name.split(" / ")[0]
    if kind == "Section line":
        continue
    if kind == "Curtains":
        continue
    pts = [list(v) for v in verts]
    if kind in ("Doors", "Window", "Walls", "Stairwell"):
        for p in pts:
            p[2] += 1.49 * min(1.0, max(0.0, (p[2] - 0.11) / 1.1))
    if kind == "Doors" and mat_key == "walnut":
        for p in pts:
            p[2] = min(p[2], 2.30)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(pts, [], faces)
    ob = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(ob)
    if kind == "Doors" and mat_key == "brass":
        ob.location.z -= 1.02

    # Material mapping
    if kind == "Floor":
        mat = m_floor
    elif kind == "Walls" or mat_key == "plaster":
        mat = m_plaster
    elif kind == "Window" and mat_key == "glass":
        mat = m_arch_glass
    elif kind == "Window" and mat_key == "iron":
        mat = m_dark
    elif mat_key == "brass":
        mat = m_brass
    elif mat_key == "walnut":
        mat = m_walnut
    elif mat_key in ("oaklight", "laminate"):
        mat = m_oak
    elif mat_key == "rug":
        mat = m_jute
    elif mat_key in ("cream", "wool"):
        mat = m_boucle
    elif mat_key == "linenbed":
        mat = m_linen_w
    elif mat_key == "olive":
        mat = m_olive
    elif mat_key == "sage":
        mat = m_sage
    elif mat_key == "leather":
        mat = m_olive  # cohesive olive accent runner in master bedroom matching flora-utama!
    elif mat_key == "screen":
        mat = m_screen
    elif mat_key == "metal":
        mat = m_chrome
    elif mat_key == "iron":
        mat = m_dark
    elif mat_key == "light":
        mat = m_cove
    elif mat_key == "tile" and kind == "Loft":
        mat = m_marble
    elif mat_key == "cushion":
        mat = m_boucle
    elif mat_key in ("porcelain", "ceramic"):
        mat = m_ceramic_w
    else:
        hex_c = palette.get(mat_key, "cfc7bc")
        rgb = tuple((int(hex_c[i:i+2], 16) / 255.0) ** 2.2 for i in (0, 2, 4))
        mat = get_mat(f"F2_{mat_key}", rgb, roughness=0.55)
    mesh.materials.append(mat)

    if kind in ("Upholstery", "Throw", "Tartan", "Garden pot", "Pottery"):
        for p in mesh.polygons:
            p.use_smooth = True
        if kind in ("Upholstery", "Tartan"):
            sd = ob.modifiers.new("Subsurf", "SUBSURF")
            sd.levels = 1
            sd.render_levels = 2
    if len(mesh.vertices) == 8 and mat_key not in ("light", "glass") and kind not in ("Walls", "Floor", "Slab"):
        bv = ob.modifiers.new("Bevel", "BEVEL")
        bv.width = 0.0025
        bv.segments = 2


# Helper builders
def make_box_b(name, x0, y0, z0, x1, y1, z1, mat, bevel=0.002):
    hx, hy, hz = abs(x1 - x0) * 0.5, abs(y1 - y0) * 0.5, abs(z1 - z0) * 0.5
    verts = [(-hx,-hy,-hz),(hx,-hy,-hz),(hx,hy,-hz),(-hx,hy,-hz),(-hx,-hy,hz),(hx,-hy,hz),(hx,hy,hz),(-hx,hy,hz)]
    faces = [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(name, mesh)
    ob.location = ((x0+x1)*0.5, (y0+y1)*0.5, (z0+z1)*0.5)
    scene.collection.objects.link(ob)
    if bevel > 0:
        b = ob.modifiers.new("Bevel", "BEVEL")
        b.width = bevel
        b.segments = 2
    return ob


def make_plane_uv(name, p0, p1, p2, p3, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([p0, p1, p2, p3], [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new()
    for loop, xy in zip(uv.data, ((0,0),(1,0),(1,1),(0,1))):
        loop.uv = xy
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(ob)
    return ob


def aim(ob, target):
    ob.rotation_euler = (Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()


def add_area(name, at, target, w, h, energy, color):
    d = bpy.data.lights.new(name, "AREA")
    d.energy = energy; d.color = color; d.shape = "RECTANGLE"; d.size = w; d.size_y = h
    ob = bpy.data.objects.new(name, d); ob.location = at; aim(ob, target)
    scene.collection.objects.link(ob); return ob


def add_spot(name, at, target, energy, color, deg=92):
    d = bpy.data.lights.new(name, "SPOT")
    d.energy = energy; d.color = color; d.spot_size = radians(deg); d.spot_blend = 0.65; d.shadow_soft_size = 0.04
    ob = bpy.data.objects.new(name, d); ob.location = at; aim(ob, target)
    scene.collection.objects.link(ob); return ob


def tray_ceiling(x0, y0, x1, y1, margin=0.35, drop_z=2.58, top_z=2.76, tag="M"):
    make_box_b(f"F2_Ceil_{tag}", x0, y0, top_z, x1, y1, top_z + 0.08, m_plaster, 0.0)
    make_box_b(f"F2_SofW_{tag}", x0, y0, drop_z, x0 + margin, y1, top_z, m_plaster, 0.002)
    make_box_b(f"F2_SofE_{tag}", x1 - margin, y0, drop_z, x1, y1, top_z, m_plaster, 0.002)
    make_box_b(f"F2_SofS_{tag}", x0 + margin, y0, drop_z, x1 - margin, y0 + margin, top_z, m_plaster, 0.002)
    make_box_b(f"F2_SofN_{tag}", x0 + margin, y1 - margin, drop_z, x1 - margin, y1, top_z, m_plaster, 0.002)
    lip = 0.032
    make_box_b(f"F2_CoveW_{tag}", x0 + margin - lip, y0 + margin - lip, drop_z + 0.06, x0 + margin - 0.005, y1 - margin + lip, drop_z + 0.085, m_cove, 0.0)
    make_box_b(f"F2_CoveE_{tag}", x1 - margin + 0.005, y0 + margin - lip, drop_z + 0.06, x1 - margin + lip, y1 - margin + lip, drop_z + 0.085, m_cove, 0.0)
    make_box_b(f"F2_CoveS_{tag}", x0 + margin, y0 + margin - lip, drop_z + 0.06, x1 - margin, y0 + margin - 0.005, drop_z + 0.085, m_cove, 0.0)
    make_box_b(f"F2_CoveN_{tag}", x0 + margin, y1 - margin + 0.005, drop_z + 0.06, x1 - margin, y1 - margin + lip, drop_z + 0.085, m_cove, 0.0)


def make_downlight(name, x, y, z, power=8.5):
    make_box_b(name + "_B", x - 0.045, y - 0.045, z - 0.003, x + 0.045, y + 0.045, z + 0.005, m_ceramic_w, 0.02)
    make_box_b(name + "_L", x - 0.026, y - 0.026, z - 0.005, x + 0.026, y + 0.026, z, m_dl_led, 0.01)
    add_spot(name + "_S", (x, y, z - 0.015), (x, y, 0.0), power, (1.0, 0.78, 0.54))


def curtain(name, xc, w, yb, z0=0.012, z1=2.57, folds=8, d=0.038, mat=m_drape):
    nx, nz = folds * 6 + 1, 12
    verts = []
    for iz in range(nz):
        tz = iz / (nz - 1)
        z = z0 + tz * (z1 - z0)
        for ix in range(nx):
            tx = ix / (nx - 1)
            y = yb + cos(tx * folds * 2 * pi) * d
            x = xc + (tx - 0.5) * w
            verts.append((x, y, z))
    faces = [(iz*nx+ix, iz*nx+ix+1, (iz+1)*nx+ix+1, (iz+1)*nx+ix) for iz in range(nz-1) for ix in range(nx-1)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for p in mesh.polygons: p.use_smooth = True
    mesh.materials.append(mat)
    scene.collection.objects.link(bpy.data.objects.new(name, mesh))


def framed_art(name, xw, y0, y1, z0, z1, normal_dir, art_mat):
    fw, fd = 0.022, 0.032
    xf = xw + normal_dir * fd
    make_box_b(name + "_T", min(xw, xf), y0, z1 - fw, max(xw, xf), y1, z1, m_oak)
    make_box_b(name + "_B", min(xw, xf), y0, z0, max(xw, xf), y1, z0 + fw, m_oak)
    make_box_b(name + "_L", min(xw, xf), y0, z0 + fw, max(xw, xf), y0 + fw, z1 - fw, m_oak)
    make_box_b(name + "_R", min(xw, xf), y1 - fw, z0 + fw, max(xw, xf), y1, z1 - fw, m_oak)
    cx = xw + normal_dir * (fd - 0.01)
    if normal_dir > 0:
        make_plane_uv(name + "_C", (cx, y0 + fw, z0 + fw), (cx, y1 - fw, z0 + fw), (cx, y1 - fw, z1 - fw), (cx, y0 + fw, z1 - fw), art_mat)
    else:
        make_plane_uv(name + "_C", (cx, y1 - fw, z0 + fw), (cx, y0 + fw, z0 + fw), (cx, y0 + fw, z1 - fw), (cx, y1 - fw, z1 - fw), art_mat)


# Ceilings & recessed lighting
tray_ceiling(0.10, 0.08, 3.98, 4.02, margin=0.36, drop_z=2.58, top_z=2.76, tag="Master")
tray_ceiling(4.02, 0.08, 6.92, 4.02, margin=0.32, drop_z=2.58, top_z=2.76, tag="Kids")
make_box_b("F2_Ceil_Rear", 0.10, 4.02, 2.66, 6.92, 7.92, 2.78, m_plaster, 0.0)

for i, (dx, dy) in enumerate([(0.95, 0.72), (3.15, 0.72), (0.95, 3.18), (3.15, 3.18), (4.65, 0.72), (6.20, 0.72), (4.65, 3.18), (6.20, 3.18)]):
    make_downlight(f"F2_DL_{i}", dx, dy, 2.58, 9.0)

# Master Bedroom hero touches (matching flora-utama.960.webp!)
# Brass vertical inlay strips on headboard wall + hanging bedside pendant
for ly in (1.35, 2.49):
    make_box_b(f"M_Inlay_{ly}", 0.185, ly, 1.09, 0.197, ly + 0.012, 2.62, m_brass, 0.0)
# Hide old flat headwall art frames on Master Bedroom West wall (x < 0.32) & Kids Bedroom East wall (x > 6.72)
for ob in scene.objects:
    if ob.type == "MESH" and ob.name.startswith("Loft"):
        pts = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
        minx, maxx = min(p.x for p in pts), max(p.x for p in pts)
        miny, maxy = min(p.y for p in pts), max(p.y for p in pts)
        minz, maxz = min(p.z for p in pts), max(p.z for p in pts)
        if minx > 6.72 and 1.35 < minz < 2.22 and 1.0 < miny < 2.6:
            ob.hide_render = True
            ob.hide_viewport = True
        if 0.175 < maxx < 0.30 and 1.35 < minz < 2.25 and 1.35 < miny and maxy < 2.50:
            ob.hide_render = True
            ob.hide_viewport = True
framed_art("M_Art", 0.21, 1.48, 2.36, 1.38, 2.24, 1, m_art_master)
# Floor-to-ceiling sheer + linen drapes on front master window (x: 1.77..3.50)
curtain("M_SheerL", 2.15, 0.56, 0.18, folds=6, d=0.028, mat=m_sheer)
curtain("M_SheerR", 3.12, 0.56, 0.18, folds=6, d=0.028, mat=m_sheer)
curtain("M_DrapeL", 1.88, 0.34, 0.24, folds=5, d=0.042, mat=m_drape)
curtain("M_DrapeR", 3.38, 0.34, 0.24, folds=5, d=0.042, mat=m_drape)
# Under-TV console warm LED & headboard cove
add_area("M_Head_LED", (0.28, 1.92, 1.15), (0.28, 1.92, 2.55), 0.12, 1.80, 12.0, (1.0, 0.68, 0.36))
add_area("M_TV_LED", (3.70, 1.84, 1.45), (3.30, 1.84, 1.45), 1.30, 1.65, 8.0, (1.0, 0.70, 0.38))
add_area("M_Win_Daylight", (2.63, 0.12, 1.45), (1.75, 2.15, 0.80), 1.55, 2.25, 68.0, (0.86, 0.93, 1.0))
add_area("M_Lamp_Glow", (0.40, 3.02, 0.72), (0.80, 2.55, 0.45), 0.26, 0.26, 9.5, (1.0, 0.68, 0.34))

# Kids & Study Bedroom hero touches (matching flora-kamar.960.webp!)
framed_art("K_Art0", 6.80, 1.38, 1.86, 1.42, 2.08, -1, m_art_kids0)
framed_art("K_Art1", 6.80, 1.98, 2.46, 1.42, 2.08, -1, m_art_kids1)
# Under-bed warm floating LED glow
make_box_b("K_Bed_LED", 4.82, 1.08, 0.04, 6.70, 1.11, 0.058, m_cove, 0.0)
make_box_b("K_Bed_LED2", 4.82, 2.72, 0.04, 6.70, 2.75, 0.058, m_cove, 0.0)
# Study desk warm LED under shelf
make_box_b("K_Desk_Shelf", 4.08, 0.55, 1.56, 4.38, 2.05, 1.60, m_oak, 0.003)
make_box_b("K_Desk_LED", 4.18, 0.60, 1.55, 4.24, 2.00, 1.56, m_cove, 0.0)
# Sheer + linen drapes on front kids window (x: 4.86..6.08)
curtain("K_SheerL", 5.14, 0.44, 0.18, folds=5, d=0.026, mat=m_sheer)
curtain("K_SheerR", 5.80, 0.44, 0.18, folds=5, d=0.026, mat=m_sheer)
curtain("K_DrapeL", 4.94, 0.26, 0.24, folds=4, d=0.038, mat=m_drape)
curtain("K_DrapeR", 6.00, 0.26, 0.24, folds=4, d=0.038, mat=m_drape)
add_area("K_Head_LED", (6.72, 1.92, 1.15), (6.72, 1.92, 2.55), 0.12, 1.80, 11.0, (1.0, 0.68, 0.36))
add_area("K_Desk_Glow", (4.22, 1.30, 1.50), (4.35, 1.30, 0.80), 0.12, 1.30, 8.5, (1.0, 0.72, 0.42))
add_area("K_Win_Daylight", (5.47, 0.12, 1.45), (5.35, 2.15, 0.80), 1.15, 2.25, 58.0, (0.86, 0.93, 1.0))

# Exterior backdrop plane for both Floor 2 windows (positioned higher to match 2nd-floor sightline!)
ext_mat = bpy.data.materials.get("Flora | facade | plain")
if ext_mat:
    make_plane_uv("F2_Backdrop", (13.5, -10.5, -1.5), (-11.5, -10.5, -1.5), (-11.5, -10.5, 9.7), (13.5, -10.5, 9.7), ext_mat)
    bd = bpy.data.objects["F2_Backdrop"]
    bd.visible_shadow = False
    bd.visible_diffuse = False

# Cameras matching flora-utama.960.webp & flora-kamar.960.webp
def make_cam(name, at, target, lens, shift_y=0.0):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens; cd.shift_y = shift_y; cd.clip_start = 0.025
    ob = bpy.data.objects.new(name, cd); ob.location = at; aim(ob, target)
    scene.collection.objects.link(ob); return ob


scene.camera = make_cam("Kamar utama", (3.32, 3.24, 1.24), (1.05, 1.45, 1.15), 18.5, -0.01)
make_cam("Kamar anak", (4.68, 3.32, 1.24), (6.05, 1.45, 1.12), 18.0, -0.008)

# Cycles OPTIX GPU + AgX
scene.render.engine = "CYCLES"
scene.cycles.device = "GPU"
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPENIMAGEDENOISE"
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.015
scene.cycles.samples = 96
scene.cycles.max_bounces = 8
scene.cycles.diffuse_bounces = 4
scene.cycles.glossy_bounces = 4
scene.cycles.sample_clamp_indirect = 7.0
scene.render.resolution_x = 1600
scene.render.resolution_y = 1200
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = -0.35

bpy.context.view_layer.update()
print(f"Floor 2 Studio scene complete! {len(scene.objects)} objects.")
