# Regenerate the full-bleed app icons with Blender in background mode.
# The operating system applies its own corner mask.
import bpy, math
from mathutils import Vector, Matrix
from math import radians, pi, sin, cos
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine='CYCLES'

sc.cycles.use_denoising=True
sc.render.resolution_percentage=100
sc.render.film_transparent=True
sc.render.image_settings.file_format='PNG'
sc.render.image_settings.color_mode='RGBA'

sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - High Contrast'
sc.world=bpy.data.worlds.new("Studio")
sc.world.use_nodes=True
sc.world.node_tree.nodes.get('Background').inputs[0].default_value=(.85,.94,1,1)
sc.world.node_tree.nodes.get('Background').inputs[1].default_value=.48
def mat(name,c,rough=.37,metal=0,grain=0):
 m=bpy.data.materials.new(name)
 m.use_nodes=True
 nt=m.node_tree
 b=nt.nodes.get("Principled BSDF")
 b.inputs['Base Color'].default_value=(*c,1)
 b.inputs['Roughness'].default_value=rough
 b.inputs['Metallic'].default_value=metal
 if grain:
  tex=nt.nodes.new("ShaderNodeTexNoise")
  tex.inputs['Scale'].default_value=150
  bump=nt.nodes.new("ShaderNodeBump")
  bump.inputs["Strength"].default_value=grain
  bump.inputs["Distance"].default_value=.014
  nt.links.new(tex.outputs['Fac'],bump.inputs['Height'])
  nt.links.new(bump.outputs['Normal'],b.inputs['Normal'])
 return m
def apply(obj,m,b=0):
 obj.data.materials.append(m)
 if b:
  mod=obj.modifiers.new("Round",'BEVEL')
  mod.width=b
  mod.segments=8
  mod.harden_normals=True
  normal=obj.modifiers.new("Weighted",'WEIGHTED_NORMAL')
  normal.keep_sharp=True
 return obj
def disc(z,r,d,b,m):
 bpy.ops.mesh.primitive_cylinder_add(vertices=160,radius=r,depth=d,location=(0,0,z))
 return apply(bpy.context.object,m,b)
def ring(z,r,th,m):
 bpy.ops.mesh.primitive_torus_add(major_segments=160,minor_segments=20,major_radius=r,minor_radius=th,location=(0,0,z))
 bpy.ops.object.shade_smooth()
 apply(bpy.context.object,m)
from pathlib import Path
sc.render.film_transparent=False
sc.render.image_settings.color_mode='RGB'

sc.cycles.samples=24
sc.view_settings.look='AgX - High Contrast'
snow=mat("Glacier",(.91,.97,1),.26,.15)
ice=mat("Ice",(.64,.79,1),.25,.25)
blue=mat("Sky",(.008,.188,.77),.28,.2)
cobalt=mat("Blue",(.003,.084,.48),.25,.18)
shiny=mat("Steel",(.671,.732,.8),.19,.87)
aqua=mat("Sky bright",(.016,.345,.914),.26,.1)
def cap(z,m):
 for j in range(3):
  bpy.ops.mesh.primitive_cube_add(size=1,location=((j-1)*.201,0,z))
  o=bpy.context.object
  for v in o.data.vertices:
   for i,w in enumerate((.154,.58,.048)):v.co[i]*=w
  o.rotation_euler[2]=-.34;apply(o,m,.023)
def weight():
 core=aqua
 face=blue
 disc(0,.277,2.1,.05,shiny)
 for s in [-1,1]:
  disc(s*.876,.385,.21,.057,face)
  disc(s*1.192,1.087,.552,.149,core)
  disc(s*1.489,.78,.26,.08,face)
  disc(s*1.748,.905,.506,.16,core)
  disc(s*2.00,.591,.05,.024,cobalt)
  ring(s*2.00,.617,.041,face)
 cap(2.025,snow)
 axis=Vector((.65,-.50,.596)).normalized()
 xx=Vector((0,0,1)).cross(axis).normalized()
 yy=axis.cross(xx)
 M=Matrix([xx,yy,axis]).transposed().to_4x4()
 bpy.context.view_layer.update()
 for o in list(sc.objects):
  if o.type=='MESH':o.matrix_world=M@o.matrix_world
def point(o,loc):
 o.location=loc
 o.rotation_euler=(-Vector(loc)).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
cam=sc.camera=bpy.context.object
point(cam,(0,-19,0))
cam.data.type='ORTHO'
cam.data.ortho_scale=5.1
def area(loc,p,w,h,color):
 bpy.ops.object.light_add(type='AREA')
 o=bpy.context.object
 point(o,loc)
 o.data.shape='RECTANGLE';o.data.size=w;o.data.size_y=h
 o.data.energy=p;o.data.color=color
area((-3,-3,5),550,4.1,3.8,(1,.98,.97))
area((1,1,6),380,6,1.9,(.86,.94,1))
area((5,-3,-.6),126,2,4,(.76,.91,1))
area((-2,-1,-4),45,4,.9,(.66,.84,1))
def make(name,size):
 sc.render.resolution_x=sc.render.resolution_y=size
 colors=[(.27,.541,.95),(.80,.94,1)]
 for o in list(sc.objects):
  if o.type=='MESH':bpy.data.objects.remove(o,do_unlink=True)
 weight()
 back=mat('Background',colors[0],.84)
 nt=back.node_tree
 b=nt.nodes.get("Principled BSDF")
 b.inputs['Specular IOR Level'].default_value=.06
 tex=nt.nodes.new("ShaderNodeTexCoord")
 ramp=nt.nodes.new("ShaderNodeValToRGB")
 split=nt.nodes.new("ShaderNodeSeparateXYZ")
 nt.links.new(tex.outputs['Generated'],split.inputs[0])
 nt.links.new(split.outputs[1],ramp.inputs['Fac'])
 for i,elem in enumerate(ramp.color_ramp.elements):
  elem.color=(*colors[i],1)
 nt.links.new(ramp.outputs[0],b.inputs[0])
 bpy.ops.mesh.primitive_plane_add(size=5.2,location=(0,1.989,0),rotation=(pi/2,0,0))
 apply(bpy.context.object,back)
 sc.render.filepath=str(Path(__file__).resolve().parents[1] / (name+'.png'))
 bpy.ops.render.render(write_still=True)

make('apple-touch-icon',180)
make('icon-192',192)
make('icon-512',512)
