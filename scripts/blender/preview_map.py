"""Render a top/iso preview of a map JSON using its GLBs. blender -b -P preview_map.py -- map.json public out.png [view]"""
import bpy, sys, os, json, math, mathutils
a = sys.argv[sys.argv.index('--') + 1:]
mp, pub, out = os.path.abspath(a[0]), os.path.abspath(a[1]), os.path.abspath(a[2]); view = a[3] if len(a) > 3 else 'iso'
doc = json.load(open(mp))
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
cache = {}
for e in doc['entities']:
    u = e.get('customModelUrl')
    if not u: continue
    f = os.path.join(pub, u.lstrip('/'))
    if not os.path.exists(f): continue
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f)
    new = [o for o in bpy.data.objects if o not in before]
    root = [o for o in new if o.parent is None]
    meshes = [o for o in new if o.type == 'MESH']
    # base-align like the editor does
    zs = [(o.matrix_world @ mathutils.Vector(c)).z for o in meshes for c in o.bound_box]
    minz = min(zs) if zs else 0
    p = e['position']; r = e['rotation']; s = e['scale']
    em = bpy.data.objects.new('e', None); bpy.context.scene.collection.objects.link(em)
    em.scale = (s[0], s[2], s[1]); em.rotation_euler = (0, 0, math.radians(r[1]))
    em.location = (p[0], -p[2], p[1] - minz * s[1])
    for o in root: o.parent = em
xs = [e['position'][0] for e in doc['entities']]; zs = [e['position'][2] for e in doc['entities']]
bpy.ops.object.light_add(type='SUN'); bpy.context.active_object.rotation_euler = (math.radians(50), 0, math.radians(30))
if view == 'top':
    loc, rot, sc = (0, 0, 120), (0, 0, 0), 100
else:
    loc, rot, sc = (55, -75, 55), (math.radians(60), 0, math.radians(36)), 95
bpy.ops.object.camera_add(location=loc, rotation=rot)
cam = bpy.context.active_object; cam.data.type = 'ORTHO'; cam.data.ortho_scale = sc; cam.data.clip_end = 1000
s = bpy.context.scene; s.camera = cam; s.render.resolution_x = 1600; s.render.resolution_y = 1000; s.render.filepath = out
s.render.engine = 'BLENDER_WORKBENCH'; s.display.shading.light = 'STUDIO'; s.display.shading.color_type = 'TEXTURE'
w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.24, 0.28, 0.33, 1); s.world = w
bpy.ops.render.render(write_still=True); print('RENDERED')
