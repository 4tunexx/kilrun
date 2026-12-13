import bpy, sys, os, glob, math
d = os.path.abspath(sys.argv[sys.argv.index('--') + 1]); out = os.path.abspath(sys.argv[sys.argv.index('--') + 2])
pick = sys.argv[sys.argv.index('--') + 3].split(',') if len(sys.argv) > sys.argv.index('--') + 3 else None
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
files = sorted(glob.glob(os.path.join(d, '*.glb')))
if pick: files = [f for f in files if any(p in f for p in pick)]
cols = 6; sp = 7
for i, f in enumerate(files):
    bpy.ops.import_scene.gltf(filepath=f)
    for o in bpy.context.selected_objects:
        if o.parent is None: o.location = ((i % cols) * sp, -(i // cols) * sp, 0)
    bpy.ops.object.select_all(action='DESELECT')
rows = (len(files) + cols - 1) // cols
bpy.ops.object.light_add(type='SUN'); bpy.context.active_object.rotation_euler = (math.radians(50), 0, math.radians(30))
bpy.ops.object.camera_add(location=((cols-1)*sp/2, -(rows-1)*sp/2 - 30, 22), rotation=(math.radians(62), 0, 0))
cam = bpy.context.active_object; cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(cols*sp, rows*sp*1.2) + 4
s = bpy.context.scene; s.camera = cam; s.render.resolution_x = 1600; s.render.resolution_y = 1000; s.render.filepath = out
s.render.engine = 'BLENDER_WORKBENCH'; s.display.shading.light = 'FLAT'; s.display.shading.color_type = 'TEXTURE'
w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.58, 0.66, 1); s.world = w
bpy.ops.render.render(write_still=True); print('RENDERED', len(files))
