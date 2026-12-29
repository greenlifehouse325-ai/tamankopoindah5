"""Offline Flora studio exporter for Blender 5.1. See docs/FLORA.md for commands."""
import sys
import json
from pathlib import Path

import bpy
import numpy as np

stage = Path('.astro/site-tests/flora').resolve()
scene = bpy.context.scene
mode = sys.argv[sys.argv.index('--') + 1]
source = 'Gardenville / Flora / floor1.json'


def prepare():
    if bpy.data.filepath or not bpy.app.background:
        raise RuntimeError('Build the preview in an empty Blender batch process')
    for ob in list(scene.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    scene.name = 'Flora | Gardenville'
    scene['source'] = source
    palette, objects = json.loads((stage / 'floor1.json').read_text())
    for name, mat, verts, faces in objects:
        if not faces:
            continue
        kind = name.split(' / ')[0]
        if kind in ('Doors', 'Window', 'Walls', 'Section line', 'Curtains', 'Stairwell'):
            for point in verts:
                point[2] += 1.49 * min(1., max(0., (point[2] - .11) / 1.1))
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(verts, [], faces)
        ob = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(ob)
        ob['kind'], ob['finish'], ob['tint'] = kind, mat, palette[mat]
    facade = bpy.data.images.load(str(Path('frontend/public/images/flora.1600.webp').resolve()))
    facade.pack()
    scene['facade'] = facade.name
    bpy.ops.script.python_file_run(filepath=str(Path(__file__).with_name('flora-studio.py')))
    assert scene.camera and scene.camera.name == 'Ruang makan'
    bpy.ops.wm.save_as_mainfile(filepath=str(stage / 'studio.blend'), compress=True)


def export():
    # Keep the analytic boxes. Reduce turned objects from 64 sides to 12 or 16.
    # Do not include the studio lighting rig, backdrop, or high-poly bevels.
    props = []
    for ob in scene.objects:
        if ob.type != 'MESH' or not ob.get("studio") or len(ob.data.vertices) < 8:
            continue
        mat = ob.data.materials[0].name.split(' | ')[1]
        mesh = ob.data
        if len(mesh.vertices) == 8:
            mesh.calc_loop_triangles()
            vertices = [v.co for v in mesh.vertices]
            faces = [list(t.vertices) for t in mesh.loop_triangles]
        else:
            assert len(mesh.vertices) % 64 == 0
            count = 16 if ob.name.startswith(('Relief', 'Nampan', 'Keramik')) else 12
            rings = len(mesh.vertices) // 64
            vertices = [mesh.vertices[64*j + round(i*64/count)].co
                        for j in range(rings) for i in range(count)]
            faces = []
            for j in range(rings-1):
                for i in range(count):
                    a, b = j*count+i, j*count+(i+1)%count
                    faces.extend([[a,b,b+count], [b+count,a+count,a]])
        props.append(['Loft', mat, [list(ob.matrix_world @ v) for v in vertices], faces])
    if not props:
        raise ValueError('No studio props')
    (stage / 'studio-props.json').write_text(json.dumps(props))
    print('Studio props:', len(props), 'triangles:', sum(len(obj[3]) for obj in props))


def configure_device():
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for backend in ('CUDA', 'METAL', 'HIP'):
        try:
            prefs.compute_device_type = backend
            prefs.get_devices()
        except TypeError:
            continue
        if any(dev.type == backend for dev in prefs.devices):
            for dev in prefs.devices:
                dev.use = dev.type == backend
            scene.cycles.device = 'GPU'
            break


def render():
    configure_device()
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.use_persistent_data = True
    for i, name in enumerate(('Ruang makan', 'Ruang keluarga')):
        scene.camera = bpy.data.objects[name]
        scene.render.filepath = str(stage / f'master-{i}.png')
        bpy.ops.render.render(write_still=True)


def bake():
    # Only the indirect and area-light contribution is needed. Direct sun
    # already has separate morning and evening masks in the WebGL shader.
    for obj in scene.objects:
        if obj.type == 'LIGHT' and obj.data.type == 'SUN':
            obj.hide_render = True
    scene.cycles.samples = 32
    scene.cycles.diffuse_bounces = 4
    scene.cycles.use_adaptive_sampling = False
    configure_device()
    charts = np.load(stage / 'studio-uv.npz')
    coords = charts['points'].reshape(-1,3)
    tex = charts['uv'].reshape(-1,2)
    mesh = bpy.data.meshes.new('UV charts')
    mesh.from_pydata(coords.tolist(), [], np.arange(len(coords)).reshape(-1,3).tolist())
    uv = mesh.uv_layers.new()
    tex[:,1] = 1 - tex[:,1]
    uv.data.foreach_set('uv',tex.astype('f').ravel())
    # Offset copies sample the light directly above each face. They do not
    # occlude or bounce light back onto the original room.
    receiver = bpy.data.objects.new('Irradiance', mesh)
    scene.collection.objects.link(receiver)
    receiver.visible_shadow = False
    receiver.visible_diffuse = False
    receiver.visible_glossy = False
    receiver.visible_transmission = False
    mat = bpy.data.materials.new('White diffuse')
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.new('ShaderNodeBsdfDiffuse')
    bsdf.inputs[0].default_value = (1,1,1,1)
    mat.node_tree.links.new(bsdf.outputs[0],nodes.get('Material Output').inputs[0])
    target = nodes.new('ShaderNodeTexImage')
    size = 2048
    image = bpy.data.images.new('Light', size, size, float_buffer=True, alpha=True)
    image.colorspace_settings.name = 'Non-Color'
    target.image = image
    nodes.active = target
    mesh.materials.append(mat)
    bpy.ops.object.select_all(action='DESELECT')
    receiver.select_set(True)
    bpy.context.view_layer.objects.active = receiver
    bpy.context.view_layer.update()
    result = bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT','INDIRECT'},
                                 margin=4, margin_type='EXTEND', use_clear=True)
    assert result == {'FINISHED'}
    rgba = np.empty(size*size*4, dtype='f')
    image.pixels.foreach_get(rgba)
    pixels = rgba.reshape(size,size,4)[::-1,:,:3]
    if not np.isfinite(pixels).all() or np.mean(pixels) < .001:
        raise RuntimeError('Invalid Cycles irradiance')
    print('Light percentiles:', np.percentile(pixels,[10,50,80,95,99]))
    np.save(stage / 'studio-light.npy', pixels)


if mode == 'prepare':
    prepare()
elif scene.get('source') != source:
    raise ValueError('Expected Flora studio file')
elif mode == 'export':
    export()
elif mode == 'render':
    render()
elif mode == 'bake':
    bake()
else:
    raise ValueError(mode)
