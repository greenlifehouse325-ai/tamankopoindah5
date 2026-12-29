"""Photorealistic studio upgrade for Flora Gardenville (Lantai 1).
Preserves existing `studio` objects for WebGL export compatibility while putting
high-detail Cycles upgrades into a dedicated `Hero Upgrade` collection.
"""
import math
import os
import random
import struct
import zlib
from math import cos, pi, radians, sin

import bpy
import numpy as np
from mathutils import Matrix, Vector

TEX_DIR = r"d:\Website_TamanKopoIndah\.astro\site-tests\flora\textures"
os.makedirs(TEX_DIR, exist_ok=True)

scene = bpy.context.scene
assert scene.get("source") == "Gardenville / Flora / floor1.json", f"Unexpected scene source: {scene.get('source')}"

# Clean up any previous Hero Upgrade run
HERO_COL_NAME = "Hero Upgrade"
old_col = bpy.data.collections.get(HERO_COL_NAME)
if old_col:
    for ob in list(old_col.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.collections.remove(old_col)
for ob in list(scene.objects):
    if ob.get("hero"):
        bpy.data.objects.remove(ob, do_unlink=True)

hero_col = bpy.data.collections.new(HERO_COL_NAME)
scene.collection.children.link(hero_col)


def link_hero(ob):
    hero_col.objects.link(ob)
    ob["hero"] = True
    return ob


def aim(ob, target):
    ob.rotation_euler = (Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()


def bbox(ob):
    pts = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    return (
        min(p.x for p in pts),
        min(p.y for p in pts),
        min(p.z for p in pts),
        max(p.x for p in pts),
        max(p.y for p in pts),
        max(p.z for p in pts),
    )


def make_box(name, center, size, mat, bevel_width=0.002, segments=3):
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    verts = [
        (-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
        (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz),
    ]
    faces = [
        (3, 2, 1, 0), (4, 5, 6, 7),
        (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7),
    ]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(name, mesh)
    ob.location = center
    link_hero(ob)
    if bevel_width > 0:
        b = ob.modifiers.new("Bevel", "BEVEL")
        b.width = bevel_width
        b.segments = segments
        b.limit_method = "ANGLE"
    for p in mesh.polygons:
        p.use_smooth = bevel_width > 0
    return ob


def make_box_bounds(name, x0, y0, z0, x1, y1, z1, mat, bevel_width=0.002, segments=3):
    return make_box(
        name,
        ((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5),
        (abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)),
        mat,
        bevel_width=bevel_width,
        segments=segments,
    )


def make_lathe(name, at, profile, mat, segs=64, smooth=True):
    verts = [(r * cos(i * 2 * pi / segs), r * sin(i * 2 * pi / segs), z) for r, z in profile for i in range(segs)]
    faces = []
    for j in range(len(profile) - 1):
        for i in range(segs):
            a = j * segs + i
            b = j * segs + (i + 1) % segs
            faces.append((a, b, b + segs, a + segs))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(name, mesh)
    ob.location = at
    return link_hero(ob)


def make_plane_uv(name, p0, p1, p2, p3, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([p0, p1, p2, p3], [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new()
    for loop, xy in zip(uv.data, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop.uv = xy
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(name, mesh)
    return link_hero(ob)


def add_area_light(name, at, target, w, h, energy, color, spread=None):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = energy
    data.color = color
    data.shape = "RECTANGLE"
    data.size = w
    data.size_y = h
    if spread is not None and hasattr(data, "spread"):
        data.spread = radians(spread)
    ob = bpy.data.objects.new(name, data)
    ob.location = at
    aim(ob, target)
    return link_hero(ob)


def add_spot_light(name, at, target, energy, color, spot_size_deg=95, blend=0.55, radius=0.045):
    data = bpy.data.lights.new(name, "SPOT")
    data.energy = energy
    data.color = color
    data.spot_size = radians(spot_size_deg)
    data.spot_blend = blend
    data.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, data)
    ob.location = at
    aim(ob, target)
    return link_hero(ob)


# ---------------------------------------------------------------------------
# Procedural Texture Generators (numpy -> packed bpy.data.images)
# ---------------------------------------------------------------------------
def fbm_2d(h, w, octaves=5, freq_x=3.0, freq_y=3.0, seed=42):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 1.0
    norm = 0.0
    yy = np.linspace(0, 1, h, endpoint=False, dtype=np.float32)[:, None]
    xx = np.linspace(0, 1, w, endpoint=False, dtype=np.float32)[None, :]
    for o in range(octaves):
        gx = max(2, int(round(freq_x * (2 ** o))))
        gy = max(2, int(round(freq_y * (2 ** o))))
        grid = rng.random((gy, gx), dtype=np.float32)
        fx = (xx * gx) % gx
        fy = (yy * gy) % gy
        x0 = fx.astype(np.int32)
        y0 = fy.astype(np.int32)
        x1 = (x0 + 1) % gx
        y1 = (y0 + 1) % gy
        tx = fx - x0
        ty = fy - y0
        tx = tx * tx * (3 - 2 * tx)
        ty = ty * ty * (3 - 2 * ty)
        val = (
            grid[y0, x0] * (1 - tx) * (1 - ty)
            + grid[y0, x1] * tx * (1 - ty)
            + grid[y1, x0] * (1 - tx) * ty
            + grid[y1, x1] * tx * ty
        )
        acc += val * amp
        norm += amp
        amp *= 0.52
    return acc / max(norm, 1e-6)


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


def make_image_from_rgb(name, arr_rgb, colorspace="sRGB"):
    path = os.path.join(TEX_DIR, f"{name}.png")
    write_png_rgb(path, arr_rgb)
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    img = bpy.data.images.load(path, check_existing=False)
    img.name = name
    img.colorspace_settings.name = colorspace
    img.pack()
    return img


def generate_calacatta_image(name="Tex_Calacatta_Marble", size=1024, tiles=0, seed=11):
    w = h = size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) / size
    warp1 = fbm_2d(h, w, octaves=5, freq_x=3.0, freq_y=3.0, seed=seed)
    warp2 = fbm_2d(h, w, octaves=4, freq_x=6.0, freq_y=6.0, seed=seed + 7)
    fine = fbm_2d(h, w, octaves=3, freq_x=18.0, freq_y=18.0, seed=seed + 19)

    base = np.array([0.895, 0.865, 0.822], dtype=np.float32)[None, None, :]
    warm_cloud = np.array([0.825, 0.785, 0.735], dtype=np.float32)[None, None, :]
    vein_col = np.array([0.52, 0.48, 0.43], dtype=np.float32)[None, None, :]
    gold_vein = np.array([0.67, 0.56, 0.43], dtype=np.float32)[None, None, :]

    cloud = np.clip((warp1 - 0.35) * 1.4, 0.0, 1.0)[:, :, None]
    rgb = base * (1 - 0.45 * cloud) + warm_cloud * (0.45 * cloud)

    phase = (xx * 2.1 + yy * 1.5 + warp1 * 1.65 + warp2 * 0.45) * pi * 2.0
    v1 = np.abs(np.sin(phase))
    vein_mask = np.clip(1.0 - v1 * 9.0, 0.0, 1.0) ** 2.6
    phase2 = (xx * 3.4 - yy * 2.2 + warp2 * 1.35 + warp1 * 0.55) * pi * 2.0
    v2 = np.abs(np.sin(phase2))
    vein_mask2 = np.clip(1.0 - v2 * 13.0, 0.0, 1.0) ** 3.2
    gold_mask = np.clip(1.0 - np.abs(np.sin(phase2 * 0.5 + 1.1)) * 16.0, 0.0, 1.0) ** 3.5

    rgb = rgb * (1 - 0.55 * vein_mask[:, :, None]) + vein_col * (0.55 * vein_mask[:, :, None])
    rgb = rgb * (1 - 0.28 * vein_mask2[:, :, None]) + vein_col * (0.28 * vein_mask2[:, :, None])
    rgb = rgb * (1 - 0.25 * gold_mask[:, :, None]) + gold_vein * (0.25 * gold_mask[:, :, None])
    rgb *= (0.97 + 0.05 * fine[:, :, None])

    if tiles > 0:
        gx = (xx * tiles) % 1.0
        gy = (yy * tiles) % 1.0
        grout = (gx < 0.008) | (gx > 0.992) | (gy < 0.008) | (gy > 0.992)
        rgb[grout] *= 0.72
    return make_image_from_rgb(name, rgb)


def generate_abstract_art(name, variant="living", size=768):
    w = h = size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) / size
    grain = (fbm_2d(h, w, octaves=3, freq_x=40, freq_y=40, seed=101) - 0.5) * 0.035

    if variant == "living":
        # Minimalist warm landscape (muted sun, layered sage/olive/sand hills)
        rgb = np.ones((h, w, 3), dtype=np.float32) * np.array([0.925, 0.895, 0.845], dtype=np.float32)
        sun_d = np.hypot((xx - 0.44) * 1.0, (yy - 0.28) * 1.25)
        sun = np.clip((0.145 - sun_d) * 90, 0, 1)[:, :, None]
        rgb = rgb * (1 - sun) + np.array([0.82, 0.67, 0.46]) * sun
        layers = [
            (0.49 + 0.075 * np.sin(xx * 5.2 + 0.4) + 0.03 * np.cos(xx * 11.0), [0.69, 0.66, 0.56]),
            (0.60 + 0.085 * np.sin(xx * 4.1 + 2.2) + 0.025 * np.sin(xx * 9.5), [0.49, 0.54, 0.44]),
            (0.73 + 0.065 * np.cos(xx * 4.8 + 0.8) + 0.02 * np.sin(xx * 13.0), [0.35, 0.40, 0.31]),
            (0.84 + 0.045 * np.sin(xx * 6.0 + 3.5), [0.56, 0.41, 0.30]),
        ]
        for line, col in layers:
            mask = np.clip((yy - line) * 140, 0, 1)[:, :, None]
            rgb = rgb * (1 - mask) + np.array(col, dtype=np.float32) * mask
    elif variant == "dining":
        # Architectural terracotta + taupe circles + curved arch relief aesthetic
        rgb = np.ones((h, w, 3), dtype=np.float32) * np.array([0.90, 0.86, 0.80], dtype=np.float32)
        d1 = np.hypot((xx - 0.43) * 1.0, (yy - 0.41) * 1.25)
        m1 = np.clip((0.23 - d1) * 120, 0, 1)[:, :, None]
        rgb = rgb * (1 - m1) + np.array([0.52, 0.33, 0.21]) * m1
        d2 = np.hypot((xx - 0.62) * 1.0, (yy - 0.64) * 1.25)
        m2 = np.clip((0.24 - d2) * 120, 0, 1)[:, :, None]
        rgb = rgb * (1 - m2) + np.array([0.74, 0.67, 0.59]) * m2
        d3 = np.hypot((xx - 0.58) * 1.0, (yy - 0.72) * 1.25)
        m3 = np.clip((0.18 - d3) * 120, 0, 1)[:, :, None]
        rgb = rgb * (1 - m3) + np.array([0.36, 0.25, 0.17]) * m3
    else:
        # Soft neutral botanical/abstract for Floor 1 Bedroom
        rgb = np.ones((h, w, 3), dtype=np.float32) * np.array([0.92, 0.895, 0.855], dtype=np.float32)
        arch = ((np.abs(xx - 0.5) < 0.27) & (yy > 0.36) & (yy < 0.85)) | (np.hypot((xx - 0.5), (yy - 0.36) * 1.25) < 0.27)
        rgb[arch] = np.array([0.77, 0.72, 0.64], dtype=np.float32)
        # Curved stem + leaves
        stem_x = 0.5 + 0.08 * np.sin((yy - 0.2) * 5.2)
        stem = (np.abs(xx - stem_x) < 0.008) & (yy > 0.25) & (yy < 0.84)
        rgb[stem] = np.array([0.28, 0.31, 0.24], dtype=np.float32)
        for lx, ly, ang, rx, ry in [
            (0.42, 0.38, -0.5, 0.09, 0.04), (0.58, 0.44, 0.6, 0.095, 0.042),
            (0.41, 0.54, -0.45, 0.10, 0.044), (0.59, 0.60, 0.55, 0.09, 0.04),
            (0.45, 0.69, -0.5, 0.08, 0.036),
        ]:
            ca, sa = cos(ang), sin(ang)
            du = (xx - lx) * ca - (yy - ly) * sa
            dv = (xx - lx) * sa + (yy - ly) * ca
            leaf = (du / rx) ** 2 + (dv / ry) ** 2 < 1.0
            rgb[leaf] = np.array([0.40, 0.46, 0.34], dtype=np.float32)

    # Soft matte frame border (passpartout mat)
    pad = 0.055
    mat_mask = (xx < pad) | (xx > 1 - pad) | (yy < pad) | (yy > 1 - pad)
    rgb[mat_mask] = np.array([0.945, 0.928, 0.90], dtype=np.float32)
    rgb += grain[:, :, None]
    return make_image_from_rgb(name, rgb)


def generate_limestone_image(name="Tex_Limestone_Wall", size=1024):
    w = h = size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) / size
    n1 = fbm_2d(h, w, octaves=5, freq_x=6, freq_y=6, seed=71)
    n2 = fbm_2d(h, w, octaves=4, freq_x=22, freq_y=22, seed=83)
    base = np.array([0.82, 0.76, 0.67], dtype=np.float32)[None, None, :]
    dark = np.array([0.62, 0.56, 0.48], dtype=np.float32)[None, None, :]
    t = np.clip(0.55 * n1 + 0.45 * n2, 0, 1)[:, :, None]
    rgb = dark * t + base * (1 - t)
    # Large stone slab courses
    courses_y = (yy * 8.0) % 1.0
    row = np.floor(yy * 8.0).astype(np.int32)
    courses_x = ((xx * 3.0) + (row % 2) * 0.5) % 1.0
    seam = (courses_y < 0.015) | (courses_x < 0.008)
    rgb[seam] *= 0.62
    height = (0.6 * n1 + 0.4 * n2)
    height[seam] *= 0.25
    h_rgb = np.repeat(height[:, :, None], 3, axis=2)
    return make_image_from_rgb(name, rgb), make_image_from_rgb(name + "_H", h_rgb, colorspace="Non-Color")


# ---------------------------------------------------------------------------
# Hero PBR Materials
# ---------------------------------------------------------------------------
def build_mat(name, base_rgb, roughness=0.45, metallic=0.0, coat=0.0, sheen=0.0, sss=0.0,
              emission_rgb=None, emission_strength=0.0, transmission=0.0, ior=1.45, alpha=1.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (500, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (180, 0)
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    inp = bsdf.inputs
    inp["Base Color"].default_value = (*base_rgb, 1.0)
    inp["Roughness"].default_value = roughness
    inp["Metallic"].default_value = metallic
    if "Coat Weight" in inp:
        inp["Coat Weight"].default_value = coat
    if "Sheen Weight" in inp:
        inp["Sheen Weight"].default_value = sheen
    if "Subsurface Weight" in inp:
        inp["Subsurface Weight"].default_value = sss
    if "Transmission Weight" in inp:
        inp["Transmission Weight"].default_value = transmission
    inp["IOR"].default_value = ior
    inp["Alpha"].default_value = alpha
    if emission_rgb and emission_strength > 0:
        inp["Emission Color"].default_value = (*emission_rgb, 1.0)
        inp["Emission Strength"].default_value = emission_strength
    mat.diffuse_color = (*base_rgb, alpha)
    return mat


def make_image_mat(name, image, roughness=0.14, coat=0.4, scale=(1, 1, 1), bump_image=None, bump_strength=0.08, box_proj=False):
    mat = build_mat(name, (0.9, 0.9, 0.9), roughness=roughness, coat=coat)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-880, 0)
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.location = (-680, 0)
    mapping.inputs["Scale"].default_value = scale
    nt.links.new(tex_coord.outputs["Object" if box_proj else "UV"], mapping.inputs["Vector"])
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-380, 120)
    tex.image = image
    if box_proj:
        tex.projection = "BOX"
        tex.projection_blend = 0.2
    nt.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if bump_image is not None:
        btex = nt.nodes.new("ShaderNodeTexImage")
        btex.location = (-380, -180)
        btex.image = bump_image
        if box_proj:
            btex.projection = "BOX"
            btex.projection_blend = 0.2
        nt.links.new(mapping.outputs["Vector"], btex.inputs["Vector"])
        bump = nt.nodes.new("ShaderNodeBump")
        bump.location = (-80, -180)
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.008
        nt.links.new(btex.outputs["Color"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_woven_mat(name, base_rgb, scale=140.0, roughness=0.88, sheen=0.42, bump_strength=0.35, dark_factor=0.80, use_noise=False):
    mat = build_mat(name, base_rgb, roughness=roughness, sheen=sheen)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    geo.location = (-900, 0)
    if use_noise:
        n1 = nt.nodes.new("ShaderNodeTexNoise")
        n1.location = (-560, 120)
        n1.inputs["Scale"].default_value = scale
        n1.inputs["Detail"].default_value = 6.0
        n1.inputs["Roughness"].default_value = 0.72
        nt.links.new(geo.outputs["Position"], n1.inputs["Vector"])
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.location = (-220, 160)
        ramp.color_ramp.elements[0].position = 0.25
        ramp.color_ramp.elements[0].color = tuple(c * dark_factor for c in base_rgb) + (1.0,)
        ramp.color_ramp.elements[1].position = 0.80
        ramp.color_ramp.elements[1].color = tuple(min(1.0, c * 1.10) for c in base_rgb) + (1.0,)
        nt.links.new(n1.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
        bump = nt.nodes.new("ShaderNodeBump")
        bump.location = (-80, -160)
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.0014
        nt.links.new(n1.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
        return mat
    w1 = nt.nodes.new("ShaderNodeTexWave")
    w1.location = (-620, 120)
    w1.wave_type = "BANDS"
    w1.bands_direction = "X"
    w1.inputs["Scale"].default_value = scale
    w1.inputs["Distortion"].default_value = 1.6
    w1.inputs["Detail"].default_value = 3.0
    nt.links.new(geo.outputs["Position"], w1.inputs["Vector"])
    w2 = nt.nodes.new("ShaderNodeTexWave")
    w2.location = (-620, -120)
    w2.wave_type = "BANDS"
    w2.bands_direction = "Y"
    w2.inputs["Scale"].default_value = scale * 1.05
    w2.inputs["Distortion"].default_value = 1.6
    w2.inputs["Detail"].default_value = 3.0
    nt.links.new(geo.outputs["Position"], w2.inputs["Vector"])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "FLOAT"
    mix.location = (-360, 0)
    mix.inputs["Factor"].default_value = 0.5
    nt.links.new(w1.outputs["Fac"], mix.inputs["A"])
    nt.links.new(w2.outputs["Fac"], mix.inputs["B"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (-160, 160)
    ramp.color_ramp.elements[0].position = 0.2
    ramp.color_ramp.elements[0].color = tuple(c * dark_factor for c in base_rgb) + (1.0,)
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = tuple(min(1.0, c * 1.12) for c in base_rgb) + (1.0,)
    nt.links.new(mix.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (-80, -160)
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.0022
    nt.links.new(mix.outputs["Result"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_wood_mat(name, c_dark, c_light, roughness=0.34, coat=0.14):
    mat = build_mat(name, c_light, roughness=roughness, coat=coat)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    geo.location = (-950, 0)
    mul = nt.nodes.new("ShaderNodeVectorMath")
    mul.operation = "MULTIPLY"
    mul.location = (-740, 0)
    mul.inputs[1].default_value = (14.0, 14.0, 1.8)
    nt.links.new(geo.outputs["Position"], mul.inputs[0])
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.location = (-520, 80)
    noise.inputs["Scale"].default_value = 4.5
    noise.inputs["Detail"].default_value = 6.0
    noise.inputs["Roughness"].default_value = 0.62
    noise.inputs["Distortion"].default_value = 1.15
    nt.links.new(mul.outputs["Vector"], noise.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (-240, 120)
    ramp.color_ramp.elements[0].position = 0.28
    ramp.color_ramp.elements[0].color = (*c_dark, 1.0)
    ramp.color_ramp.elements[1].position = 0.74
    ramp.color_ramp.elements[1].color = (*c_light, 1.0)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (-60, -140)
    bump.inputs["Strength"].default_value = 0.14
    bump.inputs["Distance"].default_value = 0.0012
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_sheer_mat(name="Hero_Sheer_Voile"):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (520, 0)
    mix = nt.nodes.new("ShaderNodeMixShader")
    mix.location = (280, 0)
    mix.inputs["Fac"].default_value = 0.48
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp.location = (0, -80)
    transp.inputs["Color"].default_value = (0.98, 0.96, 0.92, 1.0)
    transl = nt.nodes.new("ShaderNodeBsdfPrincipled")
    transl.location = (0, 140)
    transl.inputs["Base Color"].default_value = (0.93, 0.90, 0.85, 1.0)
    transl.inputs["Roughness"].default_value = 0.82
    if "Subsurface Weight" in transl.inputs:
        transl.inputs["Subsurface Weight"].default_value = 0.35
    nt.links.new(transl.outputs[0], mix.inputs[1])
    nt.links.new(transp.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    return mat


def make_arch_glass(name="Hero_Arch_Glass"):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (560, 0)
    mix = nt.nodes.new("ShaderNodeMixShader")
    mix.location = (340, 0)
    lp = nt.nodes.new("ShaderNodeLightPath")
    lp.location = (40, 220)
    glossy = nt.nodes.new("ShaderNodeBsdfGlossy")
    glossy.location = (40, -140)
    glossy.inputs["Color"].default_value = (0.92, 0.96, 0.98, 1.0)
    glossy.inputs["Roughness"].default_value = 0.02
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp.location = (40, 20)
    transp.inputs["Color"].default_value = (0.97, 0.985, 0.975, 1.0)
    fresnel = nt.nodes.new("ShaderNodeLayerWeight")
    fresnel.location = (-200, -140)
    fresnel.inputs["Blend"].default_value = 0.08
    mix_vis = nt.nodes.new("ShaderNodeMixShader")
    mix_vis.location = (180, -80)
    nt.links.new(fresnel.outputs["Facing"], mix_vis.inputs["Fac"])
    nt.links.new(transp.outputs[0], mix_vis.inputs[1])
    nt.links.new(glossy.outputs[0], mix_vis.inputs[2])
    nt.links.new(lp.outputs["Is Shadow Ray"], mix.inputs["Fac"])
    nt.links.new(mix_vis.outputs[0], mix.inputs[1])
    nt.links.new(transp.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    return mat


# Generate textures
img_marble_slab = generate_calacatta_image("Tex_Calacatta_Slab", 1024, tiles=0, seed=11)
img_marble_floor = generate_calacatta_image("Tex_Crema_Floor", 1024, tiles=2, seed=29)
img_limestone, img_limestone_h = generate_limestone_image("Tex_Limestone_Wall", 1024)
img_art_living = generate_abstract_art("Tex_Art_Living", "living", 768)
img_art_dining = generate_abstract_art("Tex_Art_Dining", "dining", 768)
img_art_bed = generate_abstract_art("Tex_Art_Bed1", "bed", 768)

# Core Hero Materials
m_marble_slab = make_image_mat("Hero_Calacatta_Slab", img_marble_slab, roughness=0.11, coat=0.55, scale=(0.65, 0.65, 0.65), box_proj=True)
m_marble_floor = make_image_mat("Hero_Crema_Floor", img_marble_floor, roughness=0.13, coat=0.45, scale=(0.56, 0.56, 0.56), box_proj=True)
m_limestone = make_image_mat("Hero_Limestone", img_limestone, roughness=0.72, coat=0.0, scale=(0.45, 0.45, 0.45), bump_image=img_limestone_h, bump_strength=0.35, box_proj=True)
m_plaster = build_mat("Hero_Plaster", (0.86, 0.81, 0.74), roughness=0.80)
m_brass = build_mat("Hero_Brass", (0.80, 0.57, 0.28), roughness=0.20, metallic=0.96)
m_dark_metal = build_mat("Hero_Dark_Bronze", (0.045, 0.040, 0.038), roughness=0.28, metallic=0.88)
m_graphite_ss = build_mat("Hero_Graphite_Stainless", (0.24, 0.235, 0.23), roughness=0.22, metallic=0.92, coat=0.15)
m_chrome = build_mat("Hero_Chrome", (0.82, 0.83, 0.84), roughness=0.10, metallic=0.98)
m_walnut = make_wood_mat("Hero_Walnut", (0.11, 0.055, 0.028), (0.26, 0.14, 0.072), roughness=0.34, coat=0.16)
m_oak = make_wood_mat("Hero_Oak", (0.34, 0.21, 0.115), (0.58, 0.40, 0.235), roughness=0.38, coat=0.10)
m_taupe_cab = build_mat("Hero_Taupe_Cabinet", (0.48, 0.40, 0.34), roughness=0.34, coat=0.18)
m_boucle = make_woven_mat("Hero_Boucle_Cream", (0.83, 0.77, 0.69), scale=260.0, roughness=0.88, sheen=0.42, bump_strength=0.34, dark_factor=0.84, use_noise=True)
m_throw = make_woven_mat("Hero_Throw_Cognac", (0.31, 0.15, 0.075), scale=125.0, roughness=0.90, sheen=0.52, bump_strength=0.48, dark_factor=0.72, use_noise=True)
m_drape = make_woven_mat("Hero_Linen_Drape", (0.58, 0.50, 0.41), scale=195.0, roughness=0.88, sheen=0.35, bump_strength=0.22, dark_factor=0.86, use_noise=True)
m_sheer = make_sheer_mat("Hero_Sheer_Voile")
m_jute = make_woven_mat("Hero_Jute_Rug", (0.54, 0.46, 0.37), scale=58.0, roughness=0.94, sheen=0.20, bump_strength=0.62, dark_factor=0.74)
m_cove = build_mat("Hero_LED_Cove", (1.0, 0.65, 0.31), emission_rgb=(1.0, 0.62, 0.27), emission_strength=8.5, roughness=0.25)
m_cove_soft = build_mat("Hero_LED_Soft", (1.0, 0.66, 0.32), emission_rgb=(1.0, 0.63, 0.28), emission_strength=5.2, roughness=0.25)
m_ring_led = build_mat("Hero_LED_Ring", (1.0, 0.72, 0.40), emission_rgb=(1.0, 0.68, 0.34), emission_strength=10.0, roughness=0.2)
m_downlight_led = build_mat("Hero_Downlight_LED", (1.0, 0.80, 0.56), emission_rgb=(1.0, 0.78, 0.50), emission_strength=14.0, roughness=0.1)
m_glass = build_mat("Hero_Clear_Glass", (0.98, 0.99, 0.98), roughness=0.025, transmission=1.0, ior=1.50)
m_amber_glass = build_mat("Hero_Amber_Glass", (0.42, 0.18, 0.05), roughness=0.08, transmission=0.88, ior=1.50)
m_arch_glass = make_arch_glass("Hero_Arch_Glass")
m_ceramic_w = build_mat("Hero_Ceramic_Cream", (0.87, 0.83, 0.77), roughness=0.16, coat=0.45)
m_ceramic_d = build_mat("Hero_Ceramic_Charcoal", (0.09, 0.085, 0.08), roughness=0.28, coat=0.28)
m_concrete = build_mat("Hero_Planter_Concrete", (0.28, 0.265, 0.25), roughness=0.76)
m_pebble_w = build_mat("Hero_Pebble_Light", (0.76, 0.73, 0.68), roughness=0.46)
m_pebble_m = build_mat("Hero_Pebble_Mid", (0.46, 0.43, 0.40), roughness=0.48)
m_pebble_d = build_mat("Hero_Pebble_Dark", (0.24, 0.23, 0.22), roughness=0.52)
m_moss = build_mat("Hero_Courtyard_Grass", (0.085, 0.16, 0.038), roughness=0.86, sss=0.12)
m_bark = make_wood_mat("Hero_Bonsai_Bark", (0.09, 0.065, 0.045), (0.22, 0.17, 0.12), roughness=0.86, coat=0.0)
m_leaf_dark = build_mat("Hero_Leaf_Dark", (0.06, 0.135, 0.032), roughness=0.34, coat=0.22, sss=0.22)
m_leaf_olive = build_mat("Hero_Leaf_Olive", (0.14, 0.21, 0.095), roughness=0.40, coat=0.12, sss=0.18)
m_napkin = make_woven_mat("Hero_Napkin_Linen", (0.78, 0.72, 0.63), scale=120.0, roughness=0.86, sheen=0.3, bump_strength=0.22, dark_factor=0.86)
m_art_living = make_image_mat("Hero_Art_Living", img_art_living, roughness=0.68, coat=0.0)
m_art_dining = make_image_mat("Hero_Art_Dining", img_art_dining, roughness=0.68, coat=0.0)
m_art_bed = make_image_mat("Hero_Art_Bed1", img_art_bed, roughness=0.68, coat=0.0)
m_outlet = build_mat("Hero_Outlet_White", (0.86, 0.85, 0.83), roughness=0.35)
m_flame = build_mat("Hero_Candle_Flame", (1.0, 0.70, 0.25), emission_rgb=(1.0, 0.62, 0.16), emission_strength=28.0)

# Upgrade key existing materials in-place for cleaner realism
def upgrade_existing_mats():
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        if m.name == "Flora | tile | stone":
            m_src = m_marble_floor
            # Swap material on Floor, Table.004, Splashback, Loft marble directly instead
        elif m.name == "Flora | rug | carpet":
            pass
        elif m.name == "Flora | brass | plain":
            bsdf.inputs["Base Color"].default_value = (0.80, 0.57, 0.28, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.20
            bsdf.inputs["Metallic"].default_value = 0.96
        elif m.name == "Flora | screen | plain":
            bsdf.inputs["Base Color"].default_value = (0.012, 0.012, 0.014, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.10
            if "Coat Weight" in bsdf.inputs:
                bsdf.inputs["Coat Weight"].default_value = 0.45
        elif m.name == "Flora | facade | plain":
            em = next((n for n in m.node_tree.nodes if n.type == "EMISSION"), None)
            if em:
                em.inputs["Strength"].default_value = 1.48


upgrade_existing_mats()

# ---------------------------------------------------------------------------
# Hide old low-poly / clipping objects from render & replace cleanly
# ---------------------------------------------------------------------------
replaced_names = []
for ob in scene.objects:
    if ob.get("hero"):
        continue
    if ob.type != "MESH":
        continue
    k = ob.get("kind") or ""
    f = ob.get("finish") or ""
    b = bbox(ob)
    hide = False

    # Hide black cutaway section caps (visible right at ceiling edge!)
    if k == "Section line":
        hide = True
    # Hide old flat Plafon & misaligned List plafon
    elif ob.name in ("Plafon", "List plafon"):
        hide = True
    # Hide clipping brown throw on sofa (Throw.001)
    elif ob.name == "Throw.001":
        hide = True
    # Hide flat grey box fridge + floating handle
    elif k in ("Fridge", "Refrigerator") or ob.name.startswith(("Fridge", "Refrigerator")):
        hide = True
    # Hide old faceted halo pendant + cables
    elif k == "Loft" and 1.70 < b[2] < 2.25 and 1.25 < b[0] and b[3] < 2.45 and 3.70 < b[1] and b[4] < 4.70:
        hide = True
    # Hide halo canopy box
    elif k == "Loft" and f == "iron" and b[2] > 2.60 and 1.45 < b[0] and b[3] < 2.25 and 4.0 < b[1] and b[4] < 4.4:
        hide = True
    # Hide old boxy dining chairs (legs + seat + pinched backrest)
    elif k in ("Chair", "Upholstery") and 1.2 < b[0] and b[3] < 2.55 and 3.25 < b[1] and b[4] < 5.15 and b[5] < 0.90:
        hide = True
    # Hide old curtains (front window & bedroom window)
    elif k == "Curtains":
        hide = True
    # Hide old flat dining wall artwork
    elif ob.name.startswith(("Bingkai", "Kanvas", "Relief")):
        hide = True
    # Hide old courtyard grass + tiny sparse courtyard plants + pots (keep walls/window frames!)
    elif b[0] > 2.52 and b[3] < 4.94 and b[1] > 5.62 and b[4] < 6.96 and b[5] < 2.55:
        if k in ("Courtyard", "Garden pot", "Garden leaves", "Soil", "Planter", "Pavers"):
            hide = True
    # Hide old small courtyard uplight strips (we add vertical architectural LED grazing)
    elif k == "Loft" and f in ("tile", "light") and 2.54 < b[0] and b[3] < 4.92 and b[1] > 6.86:
        hide = True
    # Hide old kitchen cabinet strip/door lighting conflicts? Keep clean cabinets, upgrade marble/hood/toe-kick
    # Hide old flat front door handle
    elif k == "Doors" and f == "brass" and b[0] < 3.4 and b[1] < 1.5:
        hide = True
    # Hide old dining table centerpiece plant & small coffee/candles? Keep plates/bowls/placemats, upgrade centerpiece!
    elif k in ("Garden pot", "Garden leaves", "Soil") and 1.65 < b[0] and b[3] < 2.05 and 3.98 < b[1] and b[4] < 4.40 and b[2] > 0.78:
        hide = True
    elif ob.name.startswith(("Nampan", "Lilin", "Lilin putih", "Sumbu")):
        hide = True
    # Hide old living room framed art layers (we replace with crisp high-res canvas)
    elif k == "Loft" and 0.14 < b[0] and b[3] < 0.25 and 1.0 < b[1] and b[4] < 1.75 and b[2] > 1.12 and b[5] < 2.15:
        hide = True
    # Hide old bedroom f1 art layers so we can put a crisp framed botanical print
    elif k == "Loft" and 6.70 < b[0] and b[3] < 6.90 and 0.75 < b[1] and b[4] < 1.65 and 1.35 < b[2] and b[5] < 2.20:
        hide = True
    # Hide old curtain track + brass hooks on front & bedroom windows
    elif k == "Loft" and f in ("iron", "brass") and b[2] > 2.40 and b[5] < 2.55 and (b[4] < 0.8 or (b[0] > 5.4 and b[4] < 0.35)):
        hide = True
    # Hide old Gardenville backdrop so we position cleanly
    elif ob.name == "Gardenville":
        hide = True
    # Hide old Floor mesh material swap, keep geometry
    if hide:
        ob.hide_render = True
        ob.hide_viewport = True
        replaced_names.append(ob.name)
        continue

    # Material upgrades on kept base objects
    if ob.name == "Floor":
        ob.data.materials.clear()
        ob.data.materials.append(m_marble_floor)
    elif ob.name == "Table.004":  # Dining tabletop
        ob.data.materials.clear()
        ob.data.materials.append(m_marble_slab)
    elif k == "Splashback" or (k == "Worktop"):
        ob.data.materials.clear()
        ob.data.materials.append(m_marble_slab)
    elif k == "Loft" and f == "tile" and 3.7 < b[0] < 4.0 and 1.2 < b[1] < 2.7:  # TV marble slab
        ob.data.materials.clear()
        ob.data.materials.append(m_marble_slab)
    elif ob.name == "Carpet":
        ob.data.materials.clear()
        ob.data.materials.append(m_jute)
    elif ob.name.startswith("Pintu kabinet") or (k == "Loft" and f == "wool" and b[0] < 2.45 and b[1] > 5.0):
        ob.data.materials.clear()
        ob.data.materials.append(m_taupe_cab)
    elif k == "Cupboard" and f == "wool":
        ob.data.materials.clear()
        ob.data.materials.append(m_taupe_cab)
    elif k == "Upholstery" and f in ("cream", "wool") and b[0] < 1.2 and 0.8 < b[1] < 3.0:
        ob.data.materials.clear()
        ob.data.materials.append(m_boucle)
        if not ob.modifiers.get("HeroSubdiv"):
            sd = ob.modifiers.new("HeroSubdiv", "SUBSURF")
            sd.levels = 1
            sd.render_levels = 2
        for p in ob.data.polygons:
            p.use_smooth = True
    elif k in ("Upholstery", "Tartan") and b[0] < 1.2 and 0.8 < b[1] < 3.0:
        if not ob.modifiers.get("HeroSubdiv"):
            sd = ob.modifiers.new("HeroSubdiv", "SUBSURF")
            sd.levels = 1
            sd.render_levels = 1
        for p in ob.data.polygons:
            p.use_smooth = True
    elif k == "Window" and f == "glass":
        ob.data.materials.clear()
        ob.data.materials.append(m_arch_glass)

# Soften old studio area lights slightly & replace with architectural lighting below
for ob in scene.objects:
    if ob.type == "LIGHT" and not ob.get("hero"):
        if ob.name in ("Lampu ruang keluarga", "Cahaya ruang makan", "Lampu dinding", "Lampu dinding.001", "Lampu dinding.002"):
            ob.data.energy *= 0.65
        elif ob.name == "Cahaya dapur":
            ob.data.energy = 8.0
        elif ob.name == "Taman belakang":
            ob.data.energy = 68.0
        elif ob.name == "Cahaya jendela":
            ob.data.energy = 98.0
        elif ob.name == "Pintu depan":
            ob.data.energy = 42.0
        elif ob.name == "Matahari":
            ob.data.energy = 2.05
            ob.data.angle = radians(4.5)
            ob.data.color = (1.0, 0.88, 0.72)

# ---------------------------------------------------------------------------
# 1. Architectural Recessed Tray Ceiling + Perimeter Warm LED Cove + Downlights
# ---------------------------------------------------------------------------
def build_tray_ceiling(x0, y0, x1, y1, margin=0.38, drop_z=2.58, top_z=2.76, tag="LDK"):
    # Upper recessed ceiling slab
    make_box_bounds(f"Plafon_Upper_{tag}", x0, y0, top_z, x1, y1, top_z + 0.08, m_plaster, 0.0)
    # 4 soffit bands around perimeter
    make_box_bounds(f"Soffit_W_{tag}", x0, y0, drop_z, x0 + margin, y1, top_z, m_plaster, 0.002, 2)
    make_box_bounds(f"Soffit_E_{tag}", x1 - margin, y0, drop_z, x1, y1, top_z, m_plaster, 0.002, 2)
    make_box_bounds(f"Soffit_S_{tag}", x0 + margin, y0, drop_z, x1 - margin, y0 + margin, top_z, m_plaster, 0.002, 2)
    make_box_bounds(f"Soffit_N_{tag}", x0 + margin, y1 - margin, drop_z, x1 - margin, y1, top_z, m_plaster, 0.002, 2)
    # Small cove lip + glowing LED strip tucked upward inside the tray recess
    lip = 0.035
    make_box_bounds(f"Cove_W_{tag}", x0 + margin - lip, y0 + margin - lip, drop_z + 0.06, x0 + margin - 0.005, y1 - margin + lip, drop_z + 0.085, m_cove, 0.0)
    make_box_bounds(f"Cove_E_{tag}", x1 - margin + 0.005, y0 + margin - lip, drop_z + 0.06, x1 - margin + lip, y1 - margin + lip, drop_z + 0.085, m_cove, 0.0)
    make_box_bounds(f"Cove_S_{tag}", x0 + margin, y0 + margin - lip, drop_z + 0.06, x1 - margin, y0 + margin - 0.005, drop_z + 0.085, m_cove, 0.0)
    make_box_bounds(f"Cove_N_{tag}", x0 + margin, y1 - margin + 0.005, drop_z + 0.06, x1 - margin, y1 - margin + lip, drop_z + 0.085, m_cove, 0.0)


def add_downlight(name, x, y, z, power=9.0):
    # Outer white trim ring, recessed dark baffle, glowing diffuser disc
    make_lathe(name + "_Trim", (x, y, z - 0.004), [
        (0.036, 0.0), (0.056, 0.0), (0.056, 0.006), (0.036, 0.006), (0.036, 0.025)
    ], m_ceramic_w, segs=32)
    make_lathe(name + "_Baffle", (x, y, z), [
        (0.001, 0.022), (0.035, 0.022), (0.035, 0.001)
    ], m_dark_metal, segs=32)
    make_lathe(name + "_LED", (x, y, z + 0.018), [
        (0.001, 0.0), (0.028, 0.0), (0.028, 0.003), (0.001, 0.003)
    ], m_downlight_led, segs=24)
    add_spot_light(name + "_Spot", (x, y, z - 0.015), (x, y, 0.0), power, (1.0, 0.78, 0.54), spot_size_deg=92, blend=0.65, radius=0.04)


# Living / Dining / Kitchen main ceiling (keep courtyard skylight open x:2.55..4.93, y:5.62..6.98!)
build_tray_ceiling(0.10, 0.55, 3.96, 5.48, margin=0.38, drop_z=2.58, top_z=2.76, tag="LD")
# Kitchen rear flat ceiling + cove strip
make_box_bounds("Plafon_Kitchen", 0.10, 5.48, 2.58, 2.48, 7.04, 2.76, m_plaster, 0.0)
# Hallway near stairs (leaving stairwell void x:5.00..6.88, y:3.16..5.52 open upward gently)
make_box_bounds("Plafon_Hall", 3.96, 3.12, 2.66, 6.95, 5.56, 2.78, m_plaster, 0.0)
# Skylight shaft framing around courtyard top so bright sky pours straight down
make_box_bounds("Courtyard_Ceiling_Rim", 2.45, 5.50, 2.58, 2.56, 7.04, 2.86, m_plaster, 0.0)
make_box_bounds("Courtyard_Ceiling_RimE", 4.91, 5.50, 2.58, 5.06, 7.04, 2.86, m_plaster, 0.0)
make_box_bounds("Plafon_Bath_Top", 5.04, 5.52, 2.66, 6.96, 7.04, 2.80, m_plaster, 0.0)
# Bedroom Floor 1 recessed tray ceiling
build_tray_ceiling(4.02, 0.08, 6.92, 3.08, margin=0.34, drop_z=2.58, top_z=2.76, tag="Bed1")

# Downlights matching reference photos
for i, (dx, dy, dz, pw) in enumerate([
    (0.88, 1.35, 2.58, 9.0),
    (2.98, 1.35, 2.58, 9.0),
    (0.88, 3.15, 2.58, 8.5),
    (2.98, 3.15, 2.58, 8.5),
    (1.25, 5.95, 2.58, 12.0),
    (2.05, 5.95, 2.58, 10.0),
    (4.95, 4.35, 2.66, 8.0),
    (4.65, 0.72, 2.58, 8.0),
    (4.65, 2.38, 2.58, 8.0),
    (6.18, 2.38, 2.58, 8.0),
]):
    add_downlight(f"DL_{i}", dx, dy, dz, pw)

# ---------------------------------------------------------------------------
# 2. Smooth 160-Segment Dual Tilted Halo Pendant (Dining)
# ---------------------------------------------------------------------------
def build_smooth_halo_pendant(cx, cy, ceil_z=2.76):
    make_box("Halo_Canopy", (cx, cy, ceil_z - 0.018), (0.50, 0.14, 0.036), m_dark_metal, 0.004, 3)
    rings = [
        (0.525, 0.335, 0.17, 0.40, 1.88),
        (0.372, 0.245, -0.22, -0.58, 1.97),
    ]
    segs = 160
    for idx, (rx, ry, tilt, az, cz) in enumerate(rings):
        def pt(t, inset, h):
            a = (rx - inset) * cos(t)
            b = (ry - inset) * sin(t)
            return (
                cx + a * cos(az) - b * sin(az),
                cy + b * cos(az) + a * sin(az),
                cz + h + tilt * a,
            )
        # Brushed brass anodized outer profile
        brass_prof = [(0.0, 0.0), (0.0, 0.029), (0.003, 0.032), (0.020, 0.032), (0.023, 0.029), (0.023, 0.0), (0.020, -0.002), (0.003, -0.002)]
        verts = [pt(2 * pi * j / segs, d, h) for d, h in brass_prof for j in range(segs)]
        faces = []
        pn = len(brass_prof)
        for p_i in range(pn):
            p_next = (p_i + 1) % pn
            for j in range(segs):
                jn = (j + 1) % segs
                faces.append((p_i * segs + j, p_i * segs + jn, p_next * segs + jn, p_next * segs + j))
        mesh = bpy.data.meshes.new(f"Halo_Brass_{idx}")
        mesh.from_pydata(verts, [], faces)
        for p in mesh.polygons:
            p.use_smooth = True
        mesh.materials.append(m_brass)
        link_hero(bpy.data.objects.new(f"Halo_Brass_{idx}", mesh))

        # Warm glowing opal acrylic LED diffuser underneath
        led_prof = [(0.003, 0.001), (0.003, -0.009), (0.020, -0.009), (0.020, 0.001)]
        lverts = [pt(2 * pi * j / segs, d, h) for d, h in led_prof for j in range(segs)]
        lfaces = []
        for p_i in range(len(led_prof) - 1):
            for j in range(segs):
                jn = (j + 1) % segs
                lfaces.append((p_i * segs + j, p_i * segs + jn, (p_i + 1) * segs + jn, (p_i + 1) * segs + j))
        lmesh = bpy.data.meshes.new(f"Halo_LED_{idx}")
        lmesh.from_pydata(lverts, [], lfaces)
        for p in lmesh.polygons:
            p.use_smooth = True
        lmesh.materials.append(m_ring_led)
        link_hero(bpy.data.objects.new(f"Halo_LED_{idx}", lmesh))

        # 3 slender braided steel suspension cables
        for j in range(3):
            p_bot = Vector(pt(2 * pi * j / 3, 0.011, 0.030))
            p_top = Vector((cx + (p_bot.x - cx) * 0.36, cy + (p_bot.y - cy) * 0.14, ceil_z - 0.03))
            mid = (p_bot + p_top) * 0.5
            vec = p_top - p_bot
            length = vec.length
            bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.0016, depth=length, location=mid)
            cab = bpy.context.active_object
            cab.name = f"Halo_Cable_{idx}_{j}"
            cab.rotation_mode = "QUATERNION"
            cab.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(vec.normalized())
            cab.data.materials.append(m_dark_metal)
            # Move from default collection into Hero Upgrade
            for col in list(cab.users_collection):
                col.objects.unlink(cab)
            link_hero(cab)


build_smooth_halo_pendant(1.85, 4.192, ceil_z=2.76)

# ---------------------------------------------------------------------------
# 3. Fixed Zero-Clipping Plush Woven Throw Blanket on Sofa Armrest
# ---------------------------------------------------------------------------
def build_sofa_throw():
    # Sofa armrest outer envelope (measured): x in [0.192..1.011], y in [2.660..2.876], z in [0.314..0.622]
    # Drape cleanly OVER the top & outer side (+Y) and gently onto front seat edge (+X) — ZERO penetration!
    nu, nv = 34, 42
    # u goes across the armrest/seat fold; v runs from inner cushion side over the top down the front/outer skirt
    verts = []
    for iv in range(nv):
        tv = iv / (nv - 1)  # 0 = inner seat edge, 0.42 = over arm top, 1.0 = outer/front skirt near floor
        for iu in range(nu):
            tu = iu / (nu - 1)  # 0 = back of throw (x=0.49), 1 = front drape (x=1.06)
            # Soft organic cloth wave
            pleat = 0.011 * sin(tu * 22.0 + tv * 3.0) + 0.005 * cos(tu * 41.0 - tv * 5.0)
            hem_wave = 0.008 * sin(tu * 15.0) * tv

            if tv < 0.28:
                # Gently resting on seat cushion top (y: 2.40 -> 2.64, z >= 0.535)
                s = tv / 0.28
                y = 2.42 + s * 0.22
                z = 0.538 + s * 0.098 + 0.008 * sin(pi * s) + pleat * 0.35
                x = 0.56 + tu * 0.46
            elif tv < 0.58:
                # Arcing cleanly over the armrest top (y: 2.64 -> 2.898, z strictly > 0.635!)
                s = (tv - 0.28) / 0.30
                y = 2.64 + s * 0.258
                z = 0.636 + 0.022 * sin(pi * s) + pleat * 0.45
                x = 0.56 + tu * 0.47
            else:
                # Cascading smoothly down the outer armrest face (y >= 2.898, z: 0.636 -> 0.14)
                s = (tv - 0.58) / 0.42
                y = 2.898 + 0.028 * sin(s * pi * 0.85) + pleat * 1.15
                z = 0.636 - s * 0.49 + hem_wave
                x = 0.56 + tu * 0.47 + 0.025 * s * (tu - 0.35)

            verts.append((x, y, max(0.06, z)))

    faces = []
    for iv in range(nv - 1):
        for iu in range(nu - 1):
            a = iv * nu + iu
            faces.append((a, a + 1, a + 1 + nu, a + nu))

    mesh = bpy.data.meshes.new("Hero_Sofa_Throw")
    mesh.from_pydata(verts, [], faces)
    for p in mesh.polygons:
        p.use_smooth = True
    mesh.materials.append(m_throw)
    ob = bpy.data.objects.new("Hero_Sofa_Throw", mesh)
    link_hero(ob)
    sol = ob.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.011
    sol.offset = 1.0
    sub = ob.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 2


build_sofa_throw()

# ---------------------------------------------------------------------------
# 4. Sleek Curved Dining Chairs (replacing boxy/pinched originals)
# ---------------------------------------------------------------------------
def build_dining_chair(cx, cy, face_sign, idx):
    # face_sign: -1 means chair is on South side (y~3.59) facing North (+Y), backrest on South (-Y)
    # Wait: check original chair positions:
    # South chairs at y=3.591 had backrest at y=3.314..3.537 (South of seat, facing +Y toward table!)
    # North chairs at y=4.785 had backrest at y=4.839..5.062 (North of seat, facing -Y toward table!)
    back_dir = -1.0 if face_sign < 0 else 1.0

    # Tapered solid walnut legs with brushed brass ferrules
    for lx in (-0.175, 0.175):
        for ly in (-0.165, 0.165):
            top = Vector((cx + lx, cy + ly, 0.43))
            bot = Vector((cx + lx * 1.18, cy + ly * 1.18, 0.0))
            mid = (top + bot) * 0.5
            vec = top - bot
            bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.014, radius2=0.022, depth=vec.length, location=mid)
            leg = bpy.context.active_object
            leg.name = f"DChair_{idx}_Leg"
            leg.rotation_mode = "QUATERNION"
            leg.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(vec.normalized())
            for p in leg.data.polygons:
                p.use_smooth = True
            leg.data.materials.append(m_walnut)
            for col in list(leg.users_collection):
                col.objects.unlink(leg)
            link_hero(leg)
            # Brass foot ferrule
            f_bot = bot
            f_top = bot + vec.normalized() * 0.055
            bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.0145, radius2=0.016, depth=0.055, location=(f_bot + f_top) * 0.5)
            fer = bpy.context.active_object
            fer.name = f"DChair_{idx}_Ferrule"
            fer.rotation_mode = "QUATERNION"
            fer.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(vec.normalized())
            for p in fer.data.polygons:
                p.use_smooth = True
            fer.data.materials.append(m_brass)
            for col in list(fer.users_collection):
                col.objects.unlink(fer)
            link_hero(fer)

    # Rounded upholstered seat cushion
    seat = make_box(f"DChair_{idx}_Seat", (cx, cy, 0.462), (0.46, 0.44, 0.072), m_boucle, bevel_width=0.028, segments=4)
    sd = seat.modifiers.new("Subsurf", "SUBSURF")
    sd.levels = 1
    sd.render_levels = 2

    # Smooth curved wrap-around barrel backrest (high resolution, ZERO pinching!)
    n_arc = 36
    profile = [
        (-0.022, 0.45), (-0.028, 0.52), (-0.024, 0.68), (-0.018, 0.80),
        (-0.004, 0.842), (0.018, 0.848), (0.036, 0.835), (0.044, 0.79),
        (0.048, 0.56), (0.034, 0.47), (0.012, 0.45),
    ]
    verts = []
    for j in range(n_arc + 1):
        t = (2.0 * j / n_arc - 1.0) * 1.18
        edge_drop = 0.08 * (abs(t) / 1.18) ** 3.2
        for d, h in profile:
            # Smoothly blend height drop so bottom edge stays straight above seat
            z = h - edge_drop * max(0.0, (h - 0.48) / 0.36)
            u = sin(t) * (0.242 + d * 0.42)
            v = cos(t) * (0.205 + d) + 0.048 * max(0.0, h - 0.45)
            verts.append((cx + u, cy + back_dir * v, z))
    m = len(profile)
    faces = []
    for i in range(n_arc):
        for k in range(m):
            kn = (k + 1) % m
            f = (i * m + k, i * m + kn, (i + 1) * m + kn, (i + 1) * m + k)
            faces.append(f[::-1] if back_dir > 0 else f)
    faces.append(tuple(range(m - 1, -1, -1)) if back_dir < 0 else tuple(range(m)))
    base = n_arc * m
    faces.append(tuple(range(base, base + m)) if back_dir < 0 else tuple(range(base + m - 1, base - 1, -1)))
    bmesh = bpy.data.meshes.new(f"DChair_{idx}_Back")
    bmesh.from_pydata(verts, [], faces)
    for p in bmesh.polygons:
        p.use_smooth = True
    bmesh.materials.append(m_boucle)
    bob = bpy.data.objects.new(f"DChair_{idx}_Back", bmesh)
    link_hero(bob)
    bsd = bob.modifiers.new("Subsurf", "SUBSURF")
    bsd.levels = 1
    bsd.render_levels = 2


chair_idx = 0
for ax in (1.526, 2.207):
    for by, sign in ((3.591, -1), (4.785, 1)):
        build_dining_chair(ax, by, sign, chair_idx)
        chair_idx += 1

# ---------------------------------------------------------------------------
# 5. Dining Centerpiece, Clear Drinking Glasses & Folded Linen Napkins
# ---------------------------------------------------------------------------
make_lathe("Hero_Tray", (1.85, 4.192, 0.814), [
    (0.001, 0), (0.165, 0), (0.172, 0.006), (0.174, 0.025), (0.168, 0.026), (0.160, 0.007), (0.001, 0.007)
], m_brass, segs=64)
# Sculptural ceramic vase
make_lathe("Hero_Center_Vase", (1.82, 4.18, 0.821), [
    (0.001, 0), (0.056, 0), (0.072, 0.035), (0.078, 0.09), (0.064, 0.145),
    (0.036, 0.185), (0.038, 0.21), (0.031, 0.21), (0.029, 0.16), (0.001, 0.05)
], m_ceramic_w, segs=48)
# Smoked amber glass candle + flame
make_lathe("Hero_Amber_Candle", (1.96, 4.24, 0.821), [
    (0.001, 0), (0.035, 0), (0.037, 0.078), (0.033, 0.078), (0.031, 0.062), (0.001, 0.062)
], m_amber_glass, segs=36)
make_lathe("Hero_Candle_Wax", (1.96, 4.24, 0.824), [(0.001, 0), (0.031, 0), (0.031, 0.055), (0.001, 0.055)], m_ceramic_w, segs=24)
make_lathe("Hero_Candle_Flame", (1.96, 4.24, 0.884), [(0.001, 0), (0.0045, 0.008), (0.002, 0.019), (0.001, 0.022)], m_flame, segs=16)

# Helper to build organic branching stems with individual glossy leaves
def build_branching_plant(name, origin, stems=5, height=0.55, spread=0.22, leaf_mat=m_leaf_olive, leaf_len=0.065, leaf_w=0.024, seed=7, is_tree=False):
    rng = random.Random(seed)
    branch_verts, branch_faces = [], []
    leaf_verts, leaf_faces = [], []

    def add_tube(pts, radii, segs=8):
        base = len(branch_verts)
        for pi_idx, (p, r) in enumerate(zip(pts, radii)):
            if pi_idx == 0:
                t = (pts[1] - p).normalized()
            elif pi_idx == len(pts) - 1:
                t = (p - pts[pi_idx - 1]).normalized()
            else:
                t = (pts[pi_idx + 1] - pts[pi_idx - 1]).normalized()
            ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
            u = t.cross(ref).normalized()
            v = t.cross(u).normalized()
            for j in range(segs):
                a = 2 * pi * j / segs
                branch_verts.append(p + (u * cos(a) + v * sin(a)) * r)
        for i in range(len(pts) - 1):
            for j in range(segs):
                jn = (j + 1) % segs
                a0 = base + i * segs + j
                a1 = base + i * segs + jn
                b0 = base + (i + 1) * segs + j
                b1 = base + (i + 1) * segs + jn
                branch_faces.append((a0, a1, b1, b0))

    def add_leaf(p, direction, length, width):
        d = direction.normalized()
        up = Vector((0, 0, 1)) if abs(d.z) < 0.88 else Vector((1, 0, 0))
        side = d.cross(up).normalized()
        norm = side.cross(d).normalized()
        base = len(leaf_verts)
        # Curved diamond-oval leaf with midrib dip (6 verts)
        leaf_verts.extend([
            p,
            p + d * (length * 0.35) + side * (width * 0.45) + norm * (length * 0.06),
            p + d * (length * 0.35) - side * (width * 0.45) + norm * (length * 0.06),
            p + d * (length * 0.72) + side * (width * 0.36) + norm * (length * 0.03),
            p + d * (length * 0.72) - side * (width * 0.36) + norm * (length * 0.03),
            p + d * length - norm * (length * 0.08),
        ])
        leaf_faces.extend([
            (base, base + 1, base + 3, base + 2),
            (base + 2, base + 3, base + 4),
            (base + 1, base + 5, base + 3),
            (base + 3, base + 5, base + 4),
        ])

    ox, oy, oz = origin
    base_pt = Vector((ox, oy, oz))

    if is_tree:
        # Sculpted bonsai / ficus trunk + tier pads (matching flora-taman.960.webp!)
        trunk_pts = [
            base_pt,
            base_pt + Vector((0.02, -0.02, height * 0.22)),
            base_pt + Vector((-0.05, 0.03, height * 0.46)),
            base_pt + Vector((0.03, -0.02, height * 0.72)),
            base_pt + Vector((0.0, 0.01, height * 0.96)),
        ]
        trunk_rad = [0.055, 0.044, 0.036, 0.026, 0.015]
        add_tube(trunk_pts, trunk_rad, segs=12)

        pad_specs = [
            (trunk_pts[1], Vector((0.30, -0.14, 0.16)), 0.25, 165),
            (trunk_pts[2], Vector((-0.28, -0.18, 0.18)), 0.27, 185),
            (trunk_pts[2], Vector((0.26, 0.16, 0.20)), 0.25, 175),
            (trunk_pts[3], Vector((-0.22, 0.14, 0.18)), 0.26, 185),
            (trunk_pts[3], Vector((0.28, -0.10, 0.16)), 0.25, 170),
            (trunk_pts[4], Vector((0.02, 0.0, 0.16)), 0.30, 220),
        ]
        for root, offset, rad, count in pad_specs:
            mid = root + offset * 0.55 + Vector((0, 0, 0.04))
            tip = root + offset
            add_tube([root, mid, tip], [0.018, 0.012, 0.006], segs=8)
            for _ in range(count):
                ang = rng.uniform(0, 2 * pi)
                rr = rad * (rng.random() ** 0.55)
                dz = rng.uniform(-0.045, 0.065)
                lp = tip + Vector((cos(ang) * rr, sin(ang) * rr, dz))
                ld = Vector((cos(ang) * 0.9 + rng.uniform(-0.3, 0.3), sin(ang) * 0.9 + rng.uniform(-0.3, 0.3), rng.uniform(-0.15, 0.45)))
                add_leaf(lp, ld, leaf_len * rng.uniform(0.8, 1.35), leaf_w * rng.uniform(0.85, 1.25))
    else:
        for s in range(stems):
            ang = 2 * pi * s / stems + rng.uniform(-0.3, 0.3)
            r = spread * rng.uniform(0.55, 1.05)
            h = height * rng.uniform(0.72, 1.15)
            pts = [
                base_pt,
                base_pt + Vector((cos(ang) * r * 0.32, sin(ang) * r * 0.32, h * 0.42)),
                base_pt + Vector((cos(ang) * r * 0.72, sin(ang) * r * 0.72, h * 0.78)),
                base_pt + Vector((cos(ang) * r, sin(ang) * r, h)),
            ]
            add_tube(pts, [0.0045, 0.0036, 0.0026, 0.0014], segs=6)
            for k in range(10):
                t = 0.25 + 0.72 * (k / 9.0)
                idx_seg = min(2, int(t * 3))
                lt = (t * 3) - idx_seg
                pos = pts[idx_seg].lerp(pts[idx_seg + 1], lt)
                side_ang = ang + (1.1 if k % 2 == 0 else -1.1) + rng.uniform(-0.25, 0.25)
                ld = Vector((cos(side_ang), sin(side_ang), rng.uniform(0.05, 0.52)))
                add_leaf(pos, ld, leaf_len * rng.uniform(0.8, 1.2), leaf_w * rng.uniform(0.85, 1.15))

    bm = bpy.data.meshes.new(name + "_Branch")
    bm.from_pydata(branch_verts, [], branch_faces)
    for p in bm.polygons:
        p.use_smooth = True
    bm.materials.append(m_bark)
    link_hero(bpy.data.objects.new(name + "_Branch", bm))

    lm = bpy.data.meshes.new(name + "_Leaves")
    lm.from_pydata(leaf_verts, [], leaf_faces)
    for p in lm.polygons:
        p.use_smooth = True
    lm.materials.append(leaf_mat)
    link_hero(bpy.data.objects.new(name + "_Leaves", lm))


build_branching_plant("Hero_Dining_Olive", (1.82, 4.18, 0.99), stems=9, height=0.31, spread=0.20, leaf_mat=m_leaf_olive, leaf_len=0.062, leaf_w=0.026, seed=21)

# Clear thin-wall drinking glasses next to each place setting (clear of stonepot mugs!)
for gx, gy in [(1.27, 3.85), (2.02, 3.84), (1.71, 4.53), (2.43, 4.53)]:
    make_lathe("Hero_Glass", (gx, gy, 0.815), [
        (0.001, 0), (0.027, 0), (0.031, 0.015), (0.033, 0.098),
        (0.031, 0.099), (0.028, 0.014), (0.001, 0.009)
    ], m_arch_glass, segs=32)

# ---------------------------------------------------------------------------
# 6. Sleek Brushed Dark-Stainless French-Door Refrigerator
# ---------------------------------------------------------------------------
# Cavity x:0.15..0.74, y:4.56..5.22, z:0.0..1.79
make_box_bounds("Fridge_Body", 0.155, 4.58, 0.025, 0.695, 5.20, 1.79, m_dark_metal, 0.006, 2)
# Upper French doors (opening toward +X, facing dining table)
make_box_bounds("Fridge_Door_UL", 0.698, 4.582, 0.66, 0.742, 4.887, 1.782, m_graphite_ss, 0.006, 3)
make_box_bounds("Fridge_Door_UR", 0.698, 4.893, 0.66, 0.742, 5.198, 1.782, m_graphite_ss, 0.006, 3)
# Lower freezer drawers
make_box_bounds("Fridge_Drawer_L", 0.698, 4.582, 0.035, 0.742, 5.198, 0.648, m_graphite_ss, 0.006, 3)
# Sleek recessed matte-black handle trims & brushed brass accent strips
make_box_bounds("Fridge_Handle_L", 0.740, 4.872, 0.74, 0.752, 4.884, 1.48, m_dark_metal, 0.002, 2)
make_box_bounds("Fridge_Handle_R", 0.740, 4.896, 0.74, 0.752, 4.908, 1.48, m_dark_metal, 0.002, 2)
make_box_bounds("Fridge_Handle_F", 0.740, 4.66, 0.618, 0.752, 5.12, 0.634, m_dark_metal, 0.002, 2)
# Subtle vertical LED glow behind fridge recess
make_box_bounds("Fridge_Recess_LED", 0.66, 4.54, 0.08, 0.68, 4.555, 1.76, m_cove_soft, 0.0)

# ---------------------------------------------------------------------------
# 7. Kitchen Upgrades: Range Hood, Induction Rings, Toe-Kick LED, Outlet, Props
# ---------------------------------------------------------------------------
# Sleek slim black integrated range hood under upper cabinet over hob (x:1.16..1.94, y:6.40..6.91)
make_box_bounds("Kitchen_RangeHood", 1.15, 6.46, 1.515, 1.95, 6.93, 1.568, m_dark_metal, 0.003, 2)
make_box_bounds("Kitchen_Hood_Light", 1.24, 6.66, 1.511, 1.86, 6.72, 1.516, m_downlight_led, 0.0)
# Warm toe-kick floating LED strip along base cabinets
make_box_bounds("Kitchen_ToeKick_L", 0.71, 5.26, 0.02, 0.735, 6.36, 0.036, m_cove_soft, 0.0)
make_box_bounds("Kitchen_ToeKick_N", 0.75, 6.34, 0.02, 2.38, 6.365, 0.036, m_cove_soft, 0.0)
# Minimalist duplex power outlet on marble backsplash
make_box_bounds("Kitchen_Outlet_Plate", 0.94, 6.925, 1.12, 1.07, 6.938, 1.205, m_outlet, 0.003, 2)
make_box_bounds("Kitchen_Outlet_SlotL", 0.962, 6.922, 1.148, 0.996, 6.926, 1.178, m_dark_metal, 0.0)
make_box_bounds("Kitchen_Outlet_SlotR", 1.014, 6.922, 1.148, 1.048, 6.926, 1.178, m_dark_metal, 0.0)
# Amber olive oil bottle + ceramic utensil holder on counter near hob
make_lathe("Kitchen_Oil_Bottle", (2.14, 6.78, 0.908), [
    (0.001, 0), (0.034, 0), (0.036, 0.145), (0.014, 0.21), (0.014, 0.245), (0.011, 0.245)
], m_amber_glass, segs=28)
make_lathe("Kitchen_Oil_Cap", (2.14, 6.78, 1.153), [(0.001, 0), (0.013, 0), (0.013, 0.026), (0.001, 0.026)], m_brass, segs=20)
make_lathe("Kitchen_Herb_Vase", (0.28, 6.66, 0.908), [
    (0.001, 0), (0.045, 0), (0.056, 0.06), (0.042, 0.14), (0.036, 0.16), (0.031, 0.16)
], m_ceramic_d, segs=32)
build_branching_plant("Kitchen_Herb_Sprigs", (0.28, 6.66, 1.04), stems=4, height=0.22, spread=0.10, leaf_mat=m_leaf_olive, leaf_len=0.045, leaf_w=0.016, seed=37)

# ---------------------------------------------------------------------------
# 8. Lush Indoor Courtyard Garden (matching flora-taman.960.webp!)
# ---------------------------------------------------------------------------
# Split-face travertine/limestone feature wall (x:2.55..4.93, y:6.91..6.98)
make_box_bounds("CY_Limestone_Wall", 2.548, 6.915, 0.02, 4.932, 6.975, 2.75, m_limestone, 0.003, 2)
# 3 recessed vertical warm LED grazing light strips framing the feature stone wall
for i, lx in enumerate((2.58, 3.36, 4.14)):
    make_box_bounds(f"CY_VertLED_{i}", lx, 6.895, 0.04, lx + 0.024, 6.915, 2.70, m_cove, 0.0)
# Top grazing LED slot + floor uplight bars
make_box_bounds("CY_TopLED", 2.58, 6.85, 2.70, 4.90, 6.89, 2.73, m_cove, 0.0)
for i, (ax, ay) in enumerate([(2.98, 6.18), (3.62, 6.46), (4.06, 6.46), (4.50, 6.46)]):
    add_spot_light(f"CY_Uplight_{i}", (ax, ay, 0.08), (ax, 6.91, 2.2), 26.0 if i == 0 else 13.0, (1.0, 0.70, 0.38), spot_size_deg=70, blend=0.75, radius=0.06)
# Daylight skylight portal pouring down into indoor courtyard
add_area_light("CY_Skylight", (3.74, 6.25, 3.05), (3.74, 6.38, 0.0), 2.15, 1.15, 165.0, (0.86, 0.93, 1.0))

# Base bed: pebble gravel + lush moss strip under the 3 square planters
make_box_bounds("CY_Gravel_Base", 2.548, 5.64, 0.0, 4.932, 6.92, 0.032, m_pebble_m, 0.0)
make_box_bounds("CY_Grass_Strip", 3.38, 6.18, 0.028, 4.88, 6.89, 0.056, m_moss, 0.008, 2)

# Large concrete planter box (left) with sculpted bonsai / ficus tree
make_box_bounds("CY_Planter_Main", 2.62, 6.26, 0.03, 3.32, 6.86, 0.44, m_concrete, 0.008, 2)
make_box_bounds("CY_Planter_Soil", 2.66, 6.30, 0.40, 3.28, 6.82, 0.435, m_pebble_w, 0.0)
build_branching_plant("CY_Bonsai_Tree", (3.04, 6.46, 0.42), height=1.26, leaf_mat=m_leaf_dark, leaf_len=0.095, leaf_w=0.044, seed=91, is_tree=True)

# 3 matching concrete square shrub planters
for i, px in enumerate((3.62, 4.06, 4.50)):
    make_box_bounds(f"CY_Pot_{i}", px - 0.145, 6.46, 0.045, px + 0.145, 6.75, 0.29, m_concrete, 0.006, 2)
    make_box_bounds(f"CY_Pot_Soil_{i}", px - 0.12, 6.485, 0.26, px + 0.12, 6.725, 0.29, m_pebble_w, 0.0)
    build_branching_plant(f"CY_Shrub_{i}", (px, 6.60, 0.28), stems=18, height=0.40, spread=0.16, leaf_mat=m_leaf_dark, leaf_len=0.062, leaf_w=0.029, seed=105 + i * 7)

# Scatter smooth river pebbles across courtyard foreground & planter tops (joined into 3 meshes for speed!)
def scatter_pebbles(name, zones, count, mat, seed=55):
    rng = random.Random(seed)
    verts, faces = [], []
    # Smooth low-poly squashed pebble sphere (rings=4, segs=8)
    template_v = []
    template_f = []
    for ir in range(5):
        phi = -pi * 0.48 + ir * (pi * 0.96 / 4)
        for j in range(8):
            th = 2 * pi * j / 8
            template_v.append((cos(phi) * cos(th), cos(phi) * sin(th), sin(phi) * 0.52))
    for ir in range(4):
        for j in range(8):
            jn = (j + 1) % 8
            a = ir * 8 + j
            template_f.append((a, a + jn - j, a + jn - j + 8, a + 8))

    for _ in range(count):
        x0, y0, x1, y1, z, smin, smax = rng.choice(zones)
        px = rng.uniform(x0, x1)
        py = rng.uniform(y0, y1)
        rx = rng.uniform(smin, smax)
        ry = rx * rng.uniform(0.65, 1.25)
        rz = rx * rng.uniform(0.45, 0.85)
        ang = rng.uniform(0, 2 * pi)
        ca, sa = cos(ang), sin(ang)
        base = len(verts)
        for tx, ty, tz in template_v:
            sx, sy, sz = tx * rx, ty * ry, tz * rz
            verts.append((px + sx * ca - sy * sa, py + sx * sa + sy * ca, z + sz + rz * 0.42))
        for f in template_f:
            faces.append(tuple(base + k for k in f))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for p in mesh.polygons:
        p.use_smooth = True
    mesh.materials.append(mat)
    link_hero(bpy.data.objects.new(name, mesh))


pebble_zones = [
    (2.58, 5.68, 4.88, 6.22, 0.032, 0.022, 0.048),
    (2.58, 6.22, 3.38, 6.89, 0.032, 0.020, 0.042),
]
white_zones = [
    (2.67, 6.31, 3.27, 6.81, 0.435, 0.020, 0.040),
    (2.58, 5.68, 3.45, 6.22, 0.032, 0.022, 0.046),
]
scatter_pebbles("CY_Pebbles_Light", white_zones, 160, m_pebble_w, seed=51)
scatter_pebbles("CY_Pebbles_Mid", pebble_zones, 180, m_pebble_m, seed=52)
scatter_pebbles("CY_Pebbles_Dark", pebble_zones, 140, m_pebble_d, seed=53)

# Sliding glass door vertical matte-black pull handle
make_box_bounds("CY_Door_Handle", 3.715, 5.515, 0.85, 3.742, 5.532, 1.38, m_dark_metal, 0.004, 2)

# ---------------------------------------------------------------------------
# 9. Floor-to-Ceiling Pleated Linen + Sheer Voile Curtains (Front & Bed 1)
# ---------------------------------------------------------------------------
def build_curtain_panel(name, x_center, width, y_base, z_bot=0.012, z_top=2.575, folds=10, depth=0.048, mat=m_drape):
    nx, nz = folds * 6 + 1, 14
    verts = []
    for iz in range(nz):
        tz = iz / (nz - 1)
        z = z_bot + tz * (z_top - z_bot)
        # Slightly wider fullness near floor
        fullness = 1.0 + 0.06 * (1.0 - tz)
        for ix in range(nx):
            tx = ix / (nx - 1)
            phase = tx * folds * 2 * pi
            y = y_base + cos(phase) * depth * (0.85 + 0.2 * (1 - tz)) + 0.006 * sin(phase * 0.5 + tz * 4)
            x = x_center + (tx - 0.5) * width * fullness
            verts.append((x, y, z))
    faces = []
    for iz in range(nz - 1):
        for ix in range(nx - 1):
            a = iz * nx + ix
            faces.append((a, a + 1, a + 1 + nx, a + nx))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for p in mesh.polygons:
        p.use_smooth = True
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(name, mesh)
    return link_hero(ob)


# Front living window (x: 0.26..2.07, y: 0.53)
make_box_bounds("Win_CurtainBox_F", 0.16, 0.56, 2.555, 2.18, 0.78, 2.59, m_plaster, 0.002, 2)
build_curtain_panel("Curtain_Sheer_FL", 0.62, 0.60, 0.64, 0.014, 2.57, folds=7, depth=0.030, mat=m_sheer)
build_curtain_panel("Curtain_Sheer_FR", 1.72, 0.60, 0.64, 0.014, 2.57, folds=7, depth=0.030, mat=m_sheer)
build_curtain_panel("Curtain_Drape_FL", 0.34, 0.34, 0.70, 0.012, 2.57, folds=5, depth=0.044, mat=m_drape)
build_curtain_panel("Curtain_Drape_FR", 1.98, 0.34, 0.70, 0.012, 2.57, folds=5, depth=0.044, mat=m_drape)

# Bedroom 1 window (x: 5.57..6.81, y: 0.07)
build_curtain_panel("Curtain_Sheer_BL", 5.82, 0.48, 0.17, 0.014, 2.57, folds=6, depth=0.028, mat=m_sheer)
build_curtain_panel("Curtain_Sheer_BR", 6.56, 0.48, 0.17, 0.014, 2.57, folds=6, depth=0.028, mat=m_sheer)
build_curtain_panel("Curtain_Drape_BL", 5.64, 0.28, 0.23, 0.012, 2.57, folds=4, depth=0.040, mat=m_drape)
build_curtain_panel("Curtain_Drape_BR", 6.74, 0.28, 0.23, 0.012, 2.57, folds=4, depth=0.040, mat=m_drape)

# ---------------------------------------------------------------------------
# 10. Sleek Matte-Black Front Door Handle & Smart Lock + Framed High-Res Art
# ---------------------------------------------------------------------------
make_box_bounds("Door_SmartLock_Plate", 2.635, 1.32, 0.90, 2.685, 1.35, 1.18, m_dark_metal, 0.006, 2)
make_box_bounds("Door_Lever_Front", 2.68, 1.24, 1.00, 2.71, 1.355, 1.028, m_dark_metal, 0.005, 2)
make_box_bounds("Door_Lever_Back", 2.605, 1.24, 1.00, 2.635, 1.355, 1.028, m_dark_metal, 0.005, 2)

# Living room framed abstract landscape (x: 0.145, y: 1.04..1.72, z: 1.16..2.12)
def build_framed_art(name, x_wall, y0, y1, z0, z1, normal_dir, art_mat, frame_depth=0.036):
    # Frame rails
    fw = 0.024
    x_front = x_wall + normal_dir * frame_depth
    xc = (x_wall + x_front) * 0.5
    make_box_bounds(name + "_Top", min(x_wall, x_front), y0, z1 - fw, max(x_wall, x_front), y1, z1, m_oak, 0.002, 2)
    make_box_bounds(name + "_Bot", min(x_wall, x_front), y0, z0, max(x_wall, x_front), y1, z0 + fw, m_oak, 0.002, 2)
    make_box_bounds(name + "_L", min(x_wall, x_front), y0, z0 + fw, max(x_wall, x_front), y0 + fw, z1 - fw, m_oak, 0.002, 2)
    make_box_bounds(name + "_R", min(x_wall, x_front), y1 - fw, z0 + fw, max(x_wall, x_front), y1, z1 - fw, m_oak, 0.002, 2)
    cx = x_wall + normal_dir * (frame_depth - 0.012)
    if normal_dir > 0:
        make_plane_uv(name + "_Canvas", (cx, y0 + fw, z0 + fw), (cx, y1 - fw, z0 + fw), (cx, y1 - fw, z1 - fw), (cx, y0 + fw, z1 - fw), art_mat)
    else:
        make_plane_uv(name + "_Canvas", (cx, y1 - fw, z0 + fw), (cx, y0 + fw, z0 + fw), (cx, y0 + fw, z1 - fw), (cx, y1 - fw, z1 - fw), art_mat)


build_framed_art("Hero_Art_Living", 0.145, 1.04, 1.72, 1.16, 2.12, 1, m_art_living)
build_framed_art("Hero_Art_Dining", 0.165, 3.66, 4.32, 1.04, 1.94, 1, m_art_dining)
build_framed_art("Hero_Art_Bed1", 6.81, 0.84, 1.58, 1.38, 2.16, -1, m_art_bed)

# ---------------------------------------------------------------------------
# 11. Positioned Exterior Gardenville Backdrop (balanced exposure & grounded)
# ---------------------------------------------------------------------------
if scene.get("facade") and scene["facade"] in bpy.data.images:
    ext_mat = bpy.data.materials.get("Flora | facade | plain")
    if ext_mat:
        make_plane_uv(
            "Hero_Gardenville_Backdrop",
            (13.5, -9.8, -0.55),
            (-11.5, -9.8, -0.55),
            (-11.5, -9.8, 10.65),
            (13.5, -9.8, 10.65),
            ext_mat,
        )
        bd = bpy.data.objects["Hero_Gardenville_Backdrop"]
        bd.visible_shadow = False
        bd.visible_diffuse = False

# ---------------------------------------------------------------------------
# 12. Upgrade Bedroom Floor 1 Lighting & TV Wall Polish
# ---------------------------------------------------------------------------
add_area_light("Bed1_Cove_Glow", (6.75, 1.21, 1.15), (6.75, 1.21, 2.55), 0.08, 1.72, 12.0, (1.0, 0.68, 0.36))
add_area_light("Bed1_Lamp_Fill", (6.58, 2.31, 0.72), (6.15, 1.78, 0.45), 0.28, 0.28, 11.0, (1.0, 0.70, 0.38))
add_area_light("Bed1_Window_Daylight", (6.18, 0.28, 1.48), (5.55, 1.85, 0.85), 1.12, 2.15, 92.0, (0.86, 0.93, 1.0))
add_area_light("Living_TV_Glow", (3.80, 1.93, 1.40), (3.45, 1.93, 1.40), 1.35, 1.80, 6.0, (1.0, 0.68, 0.35))

# ---------------------------------------------------------------------------
# 13. Cameras (4 Architectural Angles on Floor 1)
# ---------------------------------------------------------------------------
def ensure_camera(name, at, target, focal, shift_y=0.0):
    ob = bpy.data.objects.get(name)
    if ob and ob.type == "CAMERA":
        ob.location = at
        ob.data.lens = focal
        ob.data.shift_y = shift_y
        ob.data.clip_start = 0.025
        aim(ob, target)
        return ob
    data = bpy.data.cameras.new(name)
    data.lens = focal
    data.shift_y = shift_y
    data.clip_start = 0.025
    ob = bpy.data.objects.new(name, data)
    ob.location = at
    aim(ob, target)
    return link_hero(ob)


ensure_camera("Ruang makan", (3.69, 3.02, 1.30), (1.17, 4.62, 1.30), 20.0, -0.015)
ensure_camera("Ruang keluarga", (2.56, 5.44, 1.35), (1.76, 1.82, 1.35), 20.5, 0.015)
ensure_camera("Taman dalam", (2.18, 3.16, 1.24), (3.55, 6.50, 1.18), 19.0, 0.008)
ensure_camera("Kamar bawah", (4.55, 2.70, 1.25), (6.22, 1.00, 1.12), 18.5, -0.005)
scene.camera = bpy.data.objects["Ruang makan"]

# ---------------------------------------------------------------------------
# 14. Cycles Render Configuration (OPTIX GPU + AgX)
# ---------------------------------------------------------------------------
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
scene.cycles.transmission_bounces = 6
scene.cycles.transparent_max_bounces = 8
scene.cycles.sample_clamp_indirect = 7.0
scene.render.resolution_x = 1600
scene.render.resolution_y = 1200
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = -0.20

# Make sure OPTIX GPU is enabled
prefs = bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = (d.type == "OPTIX")
except Exception:
    pass

bpy.context.view_layer.update()
print(f"Floor 1 Hero Upgrade complete! Replaced {len(replaced_names)} objects, added {len(hero_col.objects)} hero objects.")
