"""Convert EVERY Synty FBX in SourceFiles/FBX to public/game/prototype/glb/synty-<name>.glb (+ 256px previews in
public/game/prototype/previews) so the whole pack shows in the map editor's built-in model library.
blender --background --python scripts/blender/synty_to_catalog.py -- <SourceFiles> <public/game/prototype>"""
import bpy, sys, os, glob, re, json, math, mathutils
import numpy as np
src, dst = [os.path.abspath(a) for a in sys.argv[sys.argv.index('--') + 1:][:2]]
glb_dir = os.path.join(dst, 'glb'); prev_dir = os.path.join(dst, 'previews'); os.makedirs(prev_dir, exist_ok=True)
tex_dir = os.path.join(src, 'Textures')
def load(n):
    i = bpy.data.images.load(os.path.join(tex_dir, n)); i.pack(); return i
tex = load('PolygonStarter_Texture_01.png')
def concrete_img():
    img = bpy.data.images.new('synty_concrete', tex.size[0], tex.size[1], alpha=True)
    px = np.array(tex.pixels[:], dtype=np.float32).reshape(-1, 4)
    lum = (px[:, 0] * 0.3 + px[:, 1] * 0.59 + px[:, 2] * 0.11)[:, None]
    px[:, :3] = np.clip(lum * np.array([1.5, 1.34, 1.12]), 0, 1)
    img.pixels = px.flatten().tolist(); img.pack(); return img
concrete = concrete_img()
sky = load('Simple_Sky_Texture_01.png')
def slug(n):
    n = re.sub(r'^SM_', '', n)
    n = re.sub(r'_01P$|_01$', '', n) if not n.endswith(('_02', '_03', '_04', '_05')) else n
    return 'synty-' + re.sub(r'[^a-z0-9]+', '-', n.lower()).strip('-')
def clear():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
    for c in (bpy.data.meshes, bpy.data.materials): 
        for x in list(c): c.remove(x)
def mat_for(n):
    img = sky if 'Sky' in n else (concrete if not n.startswith('SM_Generic_') and not n.startswith('SM_Bean') and 'Character' not in n and 'Wep' not in n and 'Plane' not in n else tex)
    m = bpy.data.materials.new('synty'); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img; t.interpolation = 'Closest'
    m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 1.0
    return m
files = sorted(f for f in glob.glob(os.path.join(src, 'FBX', '*.fbx')))
names = []
for f in files:
    n = os.path.splitext(os.path.basename(f))[0]
    if n == 'Characters': continue
    clear(); bpy.ops.import_scene.fbx(filepath=f)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if not meshes: continue
    m = mat_for(n)
    for o in meshes: o.data.materials.clear(); o.data.materials.append(m)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    s = slug(n); names.append(s)
    bpy.ops.export_scene.gltf(filepath=os.path.join(glb_dir, s + '.glb'), export_format='GLB', use_selection=True, export_yup=True)
    # preview render
    zs = [(o.matrix_world @ mathutils.Vector(c)) for o in meshes for c in o.bound_box]
    mn = mathutils.Vector((min(v.x for v in zs), min(v.y for v in zs), min(v.z for v in zs))); mx = mathutils.Vector((max(v.x for v in zs), max(v.y for v in zs), max(v.z for v in zs)))
    c = (mn + mx) / 2; r = max((mx - mn).length, 0.5)
    bpy.ops.object.light_add(type='SUN'); bpy.context.active_object.rotation_euler = (math.radians(55), 0, math.radians(35))
    bpy.ops.object.camera_add(location=(c.x + r * 0.9, c.y - r * 1.1, c.z + r * 0.8))
    cam = bpy.context.active_object; cam.data.type = 'ORTHO'; cam.data.ortho_scale = r * 1.15
    d = c - cam.location; cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc = bpy.context.scene; sc.camera = cam; sc.render.resolution_x = 256; sc.render.resolution_y = 256
    sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'
    sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
    sc.render.filepath = os.path.join(prev_dir, s + '.png'); bpy.ops.render.render(write_still=True)
json.dump(names, open(os.path.join(dst, '_synty_names.json'), 'w'))
print('CATALOG', len(names))
