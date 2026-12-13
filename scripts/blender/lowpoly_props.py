"""Low-poly nature props for the Lowpoly Isle map. Run:
blender --background --python scripts/blender/lowpoly_props.py -- <outDir>
Writes tree.glb, pine.glb, rock.glb, crystal.glb, bush.glb and preview.png (flat-shaded, vertex-coloured)."""
import bpy, bmesh, sys, os, math, random
out = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
os.makedirs(out, exist_ok=True)
random.seed(7)

def clear():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()

def mat(color):
    m = bpy.data.materials.new('m'); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = 0.9; m.diffuse_color = (*color, 1)
    return m

def finish(obj, color):
    obj.data.materials.append(mat(color))
    bpy.context.view_layer.objects.active = obj; obj.select_set(True)
    bpy.ops.object.shade_flat()
    return obj

def cone(r, h, z, color, verts=6, r2=0.0):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=h, location=(0, 0, z))
    return finish(bpy.context.active_object, color)

def cyl(r, h, z, color, verts=6):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=(0, 0, z))
    return finish(bpy.context.active_object, color)

def blob(r, loc, color, jitter=0.18):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r, location=loc)
    o = bpy.context.active_object
    bm = bmesh.new(); bm.from_mesh(o.data)
    for v in bm.verts: v.co *= 1 + random.uniform(-jitter, jitter)
    bm.to_mesh(o.data); bm.free()
    return finish(o, color)

def export(name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, name + '.glb'), export_format='GLB', use_selection=True, export_yup=True)

def build(name, fn):
    clear(); objs = fn(); 
    for o in objs: o.select_set(True)
    return objs

props = {}
# Chunky Kenney-style: bright flat colours, simple shapes, no random jitter.
GREEN=(0.17,0.27,0.17); GREEN2=(0.11,0.19,0.13); TRUNK=(0.24,0.17,0.12); ROCK=(0.30,0.31,0.33); ROCK2=(0.22,0.23,0.26); ICE=(0.28,0.42,0.48)
def squash(o, sx, sy, sz):
    o.scale = (sx, sy, sz); bpy.ops.object.transform_apply(scale=True); return o
def ball(r, loc, color, sz=0.85):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r, location=loc)
    return squash(finish(bpy.context.active_object, color), 1, 1, sz)
def tree():
    return [cyl(0.28, 1.4, 0.7, TRUNK, 6), ball(1.25, (0, 0, 2.2), GREEN), ball(0.8, (0.1, 0.1, 3.2), GREEN2, 0.9)]
def pine():
    return [cyl(0.22, 0.8, 0.4, TRUNK, 6), cone(1.45, 1.5, 1.4, GREEN2, 7), cone(1.1, 1.4, 2.4, GREEN, 7), cone(0.7, 1.3, 3.3, GREEN2, 7)]
def rock():
    return [ball(1.0, (0, 0, 0.55), ROCK, 0.65), ball(0.55, (0.8, 0.3, 0.3), ROCK2, 0.65)]
def crystal():
    return [cyl(0.5, 1.6, 0.8, ICE, 6), cone(0.5, 0.9, 2.05, ICE, 6, 0.0), cyl(0.3, 1.0, 0.5, (0.36,0.52,0.58), 6)]
def bush():
    return [ball(0.8, (0, 0, 0.5), GREEN, 0.8), ball(0.55, (0.6, 0.2, 0.35), GREEN2, 0.8)]

clear()
x = 0
allobjs = []
for name, fn in [('tree', tree), ('pine', pine), ('rock', rock), ('crystal', crystal), ('bush', bush)]:
    clear(); objs = fn()
    # move origin to base (z=0 bottom) already authored bottom-aligned
    export(name, objs)
# preview scene
clear()
bpy.ops.mesh.primitive_plane_add(size=30, location=(5, 0, 0)); finish(bpy.context.active_object, (0.25, 0.28, 0.22))
for i, fn in enumerate([tree, pine, rock, crystal, bush]):
    objs = fn()
    for o in objs: o.location.x += i * 3.2; o.location.y += 0
bpy.ops.object.light_add(type='SUN', location=(5, -5, 10)); bpy.context.active_object.data.energy = 4
bpy.context.active_object.rotation_euler = (math.radians(50), 0, math.radians(30))
bpy.ops.object.camera_add(location=(6.4, -14, 7), rotation=(math.radians(65), 0, 0)); cam = bpy.context.active_object; cam.data.type = 'ORTHO'; cam.data.ortho_scale = 17; bpy.context.scene.camera = cam
w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.35, 0.38, 0.42, 1); bpy.context.scene.world = w
s = bpy.context.scene; s.render.resolution_x = 1000; s.render.resolution_y = 500; s.render.filepath = os.path.join(out, 'preview.png')
s.render.engine = 'BLENDER_WORKBENCH'; s.display.shading.light = 'STUDIO'; s.display.shading.color_type = 'MATERIAL'
bpy.ops.render.render(write_still=True)
print('DONE')
