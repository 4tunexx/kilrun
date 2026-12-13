"""Convert the Synty POLYGON Starter FBX files in SourceFiles/ to textured GLBs under public/game/synty.
blender --background --python scripts/blender/convert_synty.py -- <SourceFiles> <outDir>"""
import bpy, sys, os, glob, json, math
src, out = [os.path.abspath(a) for a in sys.argv[sys.argv.index('--') + 1:][:2]]
os.makedirs(out, exist_ok=True)
tex = bpy.data.images.load(os.path.join(src, 'Textures', 'PolygonStarter_Texture_01.png'))
tex.pack()
names = ['SM_Generic_Tree_01','SM_Generic_Tree_02','SM_Generic_Tree_03','SM_Generic_Tree_04','SM_Generic_TreeDead_01','SM_Generic_TreeStump_01',
 'SM_Generic_Small_Rocks_01','SM_Generic_Small_Rocks_02','SM_Generic_Small_Rocks_03','SM_Generic_Small_Rocks_04','SM_Generic_Small_Rocks_05',
 'SM_Generic_Ground_01','SM_Generic_Ground_02','SM_Generic_Ground_03','SM_Generic_Ground_04','SM_Generic_Ground_Flat_01',
 'SM_Generic_Mountains_Grass_02','SM_Generic_Mountains_Soft_01','SM_PolygonApocalypse_Bld_House_01','SM_PolygonCity_Veh_Car_Small_01',
 'SM_PolygonPrototype_Buildings_Block_1x1_01P','SM_PolygonPrototype_Buildings_Column_2x3_01P','SM_PolygonPrototype_Buildings_DoorFrame_01P',
 'SM_PolygonPrototype_Buildings_Floor_5x5_01P','SM_PolygonPrototype_Buildings_Ramp_25_1x1_01P','SM_PolygonPrototype_Buildings_Ramp_45_1x1_01P',
 'SM_PolygonPrototype_Buildings_Stairs_1x1_01P','SM_PolygonPrototype_Buildings_Stairs_1x3_01P','SM_PolygonPrototype_Buildings_WallDoor_2x3_01P',
 'SM_PolygonPrototype_Buildings_WallWindow_2x3_01P','SM_PolygonPrototype_Prop_Crate_03','SM_PolygonPrototype_Prop_Cone_01','SM_Bld_Door_01',
 'SM_Generic_CloudRing_01','SM_Wep_Shield_04']
def clear():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
    for m in list(bpy.data.meshes): bpy.data.meshes.remove(m)
    for m in list(bpy.data.materials): bpy.data.materials.remove(m)
# The prototype/building/vehicle pieces use a saturated blue palette; remap them to weathered concrete so the set stays muted.
def tinted_texture():
    import numpy as np
    img = bpy.data.images.new('synty_concrete', tex.size[0], tex.size[1], alpha=True)
    px = np.array(tex.pixels[:], dtype=np.float32).reshape(-1, 4)
    lum = (px[:, 0] * 0.3 + px[:, 1] * 0.59 + px[:, 2] * 0.11)[:, None]
    px[:, :3] = np.clip(lum * np.array([1.5, 1.34, 1.12]), 0, 1)
    img.pixels = px.flatten().tolist(); img.pack(); img.update()
    return img
concrete = None
def textured(image=None):
    m = bpy.data.materials.new('synty'); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = image or tex; t.interpolation = 'Closest'
    nt.links.new(t.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 1.0
    return m
info = {}
for n in names:
    f = os.path.join(src, 'FBX', n + '.fbx')
    if not os.path.exists(f): print('SKIP', n); continue
    clear()
    bpy.ops.import_scene.fbx(filepath=f)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    proto = not n.startswith('SM_Generic_')
    if proto and concrete is None: concrete = tinted_texture()
    m = textured(concrete if proto else None)
    for o in meshes:
        o.data.materials.clear(); o.data.materials.append(m)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    # bounds in world space (Blender Z-up): width x, depth y, height z
    xs=[];ys=[];zs=[]
    for o in meshes:
        for c in o.bound_box:
            w = o.matrix_world @ __import__('mathutils').Vector(c); xs.append(w.x); ys.append(w.y); zs.append(w.z)
    info[n] = dict(w=round(max(xs)-min(xs),2), d=round(max(ys)-min(ys),2), h=round(max(zs)-min(zs),2), minz=round(min(zs),2))
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, n + '.glb'), export_format='GLB', use_selection=True, export_yup=True, export_image_format='AUTO')
json.dump(info, open(os.path.join(out, '_sizes.json'), 'w'), indent=1)
print('CONVERTED', len(info))
