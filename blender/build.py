"""Builds a model from a shape script written by Claude or by the user.

The script can only use the shape commands of the `k` object, math and random; it has no access to
files, the network or the system. The front faces -Y and up is +Z.

blender -b -P build.py -- <script.py> <output folder> <name> <height in metres> [--turn DEGREES]
"""

import argparse
import builtins
import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (  # noqa: E402
    add_texture_node,
    export_static_fbx,
    fit_to_height,
    new_material,
    open_empty_scene,
    principled_node,
    print_result,
    read_pixels,
)
from script_guard import check_script  # noqa: E402

MAX_PARTS = 1500
MAX_TRIANGLES = 120_000
TEXTURE_SIZE = 1024
BEVEL_ANGLE = math.radians(40)
SMOOTH_ANGLE = math.radians(38)
CURVE_STEPS = 6

SAFE_BUILTINS = (
    "abs min max sum range len enumerate zip map filter list tuple dict set int float str bool "
    "round sorted reversed any all print isinstance"
).split()


def parse_arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("script")
    parser.add_argument("output")
    parser.add_argument("name")
    parser.add_argument("height", type=float)
    parser.add_argument("--turn", type=float, default=0, help="rotation in degrees")
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])


def srgb_to_linear(value):
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def angle_vectors(count, start=0.0, end=math.tau):
    step = (end - start) / count
    return [(math.cos(start + step * i), math.sin(start + step * i)) for i in range(count)]


class ShapeCommands:
    """The `k` object of a shape script. SHAPE_SCRIPT_GUIDE in server/writer/reviewer.ts documents it.

    Every command takes color '#rrggbb', loc (x, y, z), rot (x, y, z) in degrees, scale, metal 0-1,
    rough 0-1, and mirror=True for a second copy mirrored across x.
    """

    def __init__(self):
        self.parts = []
        self._materials = {}

    def box(self, size, color, bevel=0, seg=3, **placement):
        mesh = bmesh.new()
        bmesh.ops.create_cube(mesh, size=1)
        mesh.transform(Matrix.Diagonal((*size, 1)))
        self._add(mesh, color, bevel=bevel, segments=seg, **placement)

    def cyl(self, r, h, color, r2=None, bevel=0, seg=3, n=40, **placement):
        mesh = bmesh.new()
        bmesh.ops.create_cone(
            mesh,
            cap_ends=True,
            segments=min(int(n), 96),
            radius1=r,
            radius2=r if r2 is None else r2,
            depth=h,
        )
        self._add(mesh, color, bevel=bevel, segments=seg, **placement)

    def ball(self, r, color, n=32, **placement):
        mesh = bmesh.new()
        segments = min(int(n), 64)
        bmesh.ops.create_uvsphere(mesh, u_segments=segments, v_segments=segments // 2, radius=r)
        self._add(mesh, color, **placement)

    def lathe(self, profile, color, a0=0, a1=360, n=64, **placement):
        mesh = bmesh.new()
        steps = min(int(n), 128)
        closed = abs(a1 - a0 - 360) < 1e-6
        rows = []
        for index in range(steps if closed else steps + 1):
            angle = math.radians(a0 + (a1 - a0) * index / steps)
            sin, cos = math.sin(angle), math.cos(angle)
            rows.append([mesh.verts.new((r * sin, -r * cos, z)) for r, z in profile])
        for index in range(steps):
            row, following = rows[index], rows[(index + 1) % len(rows)]
            for i in range(len(profile) - 1):
                mesh.faces.new((row[i], following[i], following[i + 1], row[i + 1]))
        if not closed and len(profile) > 2:
            mesh.faces.new(rows[0])
            mesh.faces.new(rows[-1][::-1])
        bmesh.ops.remove_doubles(mesh, verts=mesh.verts, dist=1e-6)
        self._add(mesh, color, **placement)

    def plate(self, outline, thick, color, bevel=0, seg=2, **placement):
        mesh = bmesh.new()
        face = mesh.faces.new([mesh.verts.new((x, y, -thick / 2)) for x, y in outline])
        extruded = bmesh.ops.extrude_face_region(mesh, geom=[face])["geom"]
        top = [item for item in extruded if isinstance(item, bmesh.types.BMVert)]
        bmesh.ops.translate(mesh, verts=top, vec=(0, 0, thick))
        polygons = [face for face in mesh.faces if len(face.verts) > 4]
        bmesh.ops.triangulate(mesh, faces=polygons)
        self._add(mesh, color, bevel=bevel, segments=seg, **placement)

    def tube(self, points, r, color, n=12, smooth=True, **placement):
        path = [Vector(point) for point in points]
        radii = list(r) if isinstance(r, (list, tuple)) else [r] * len(path)
        if smooth and len(path) > 2:
            path, radii = smooth_path(path, radii)
        mesh = bmesh.new()
        sides = max(3, min(int(n), 32))
        rings = []
        side = None
        for index, center in enumerate(path):
            ahead = path[min(index + 1, len(path) - 1)]
            behind = path[max(index - 1, 0)]
            direction = (ahead - behind).normalized()
            # Carry the previous side vector along, so that the tube does not twist.
            carried = side - direction * side.dot(direction) if side else None
            if carried and carried.length > 1e-4:
                side = carried.normalized()
            else:
                side = direction.orthogonal().normalized()
            up = direction.cross(side)
            rings.append(
                [
                    mesh.verts.new(center + (side * cos + up * sin) * radii[index])
                    for cos, sin in angle_vectors(sides)
                ]
            )
        for ring, following in zip(rings, rings[1:]):
            for i in range(sides):
                after = (i + 1) % sides
                mesh.faces.new((ring[i], ring[after], following[after], following[i]))
        mesh.faces.new(rings[0][::-1])
        mesh.faces.new(rings[-1])
        self._add(mesh, color, **placement)

    def ellipse(self, rx, ry, cx=0, cy=0, rot=0, n=28):
        cos, sin = math.cos(math.radians(rot)), math.sin(math.radians(rot))
        return [
            (cx + rx * x * cos - ry * y * sin, cy + rx * x * sin + ry * y * cos)
            for x, y in angle_vectors(n)
        ]

    def rrect(self, w, h, r, n=6):
        quarter = math.pi / 2
        corners = ((1, 1), (-1, 1), (-1, -1), (1, -1))
        return [
            (
                x * (w / 2 - r) + r * math.cos((corner + step / n) * quarter),
                y * (h / 2 - r) + r * math.sin((corner + step / n) * quarter),
            )
            for corner, (x, y) in enumerate(corners)
            for step in range(n + 1)
        ]

    def _add(
        self,
        mesh,
        color,
        loc=(0, 0, 0),
        rot=(0, 0, 0),
        scale=1,
        metal=0,
        rough=0.8,
        mirror=False,
        bevel=0,
        segments=1,
    ):
        if len(self.parts) > MAX_PARTS:
            raise ValueError("Too many parts")
        if bevel > 0:
            sharp = [
                edge
                for edge in mesh.edges
                if len(edge.link_faces) == 2 and edge.calc_face_angle(0) > BEVEL_ANGLE
            ]
            if sharp:
                bmesh.ops.bevel(
                    mesh,
                    geom=sharp,
                    offset=bevel,
                    segments=segments,
                    profile=0.5,
                    affect="EDGES",
                    clamp_overlap=True,
                )
        scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
        rotation = Euler([math.radians(angle) for angle in rot]).to_matrix().to_4x4()
        mesh.transform(Matrix.Translation(loc) @ rotation @ Matrix.Diagonal((*scale, 1)))
        self._add_object(mesh, color, metal, rough)
        if mirror:
            mesh.transform(Matrix.Diagonal((-1, 1, 1, 1)))
            self._add_object(mesh, color, metal, rough)
        mesh.free()

    def _add_object(self, mesh, color, metal, rough):
        bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
        data = bpy.data.meshes.new("part")
        mesh.to_mesh(data)
        data.materials.append(self._get_material(color, metal, rough))
        part = bpy.data.objects.new("part", data)
        bpy.context.collection.objects.link(part)
        self.parts.append(part)

    def _get_material(self, color, metal, rough):
        digits = str(color).lstrip("#").lower()
        if len(digits) == 3:
            digits = "".join(digit * 2 for digit in digits)
        key = (digits, round(float(metal), 2), round(float(rough), 2))
        if key not in self._materials:
            material = new_material(f"part{len(self._materials)}")
            shader = principled_node(material)
            channels = [int(digits[i : i + 2], 16) / 255 for i in (0, 2, 4)]
            linear = [srgb_to_linear(channel) for channel in channels]
            shader.inputs["Base Color"].default_value = (*linear, 1)
            shader.inputs["Metallic"].default_value = 0
            shader.inputs["Roughness"].default_value = key[2]
            # Metal would darken the baked color, so it is kept aside and baked separately.
            material["metal"] = key[1]
            self._materials[key] = material
        return self._materials[key]


def smooth_path(points, radii):
    """Catmull-Rom curve through the points."""
    path, widths = [], []
    for index in range(len(points) - 1):
        before = points[max(index - 1, 0)]
        start, end = points[index], points[index + 1]
        after = points[min(index + 2, len(points) - 1)]
        for step in range(CURVE_STEPS):
            t = step / CURVE_STEPS
            path.append(
                0.5
                * (
                    2 * start
                    + (end - before) * t
                    + (2 * before - 5 * start + 4 * end - after) * t * t
                    + (3 * start - before - 3 * end + after) * t**3
                )
            )
            widths.append(radii[index] + (radii[index + 1] - radii[index]) * t)
    return path + [points[-1]], widths + [radii[-1]]


def run_script(path):
    """Checks the script, runs it with nothing but the safe names, and returns the parts it made."""
    with open(path, encoding="utf-8") as file:
        code = file.read()
    check_script(code)
    modules = {"math": math, "random": random}

    def import_allowed(name, *_):
        if name not in modules:
            raise ImportError(name)
        return modules[name]

    safe = {name: getattr(builtins, name) for name in SAFE_BUILTINS}
    safe["__import__"] = import_allowed
    commands = ShapeCommands()
    random.seed(7)
    exec(compile(code, "script", "exec"), {"__builtins__": safe, "k": commands, **modules})
    if not commands.parts:
        raise SystemExit("The script produced no parts")
    return commands.parts


def join_parts(parts, name):
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    model = bpy.context.object
    model.name = name
    return model


def unwrap(model):
    bpy.ops.object.shade_smooth_by_angle(angle=SMOOTH_ANGLE)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.004, area_weight=0.3)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake_textures(model, model_size):
    """Bakes the part materials into one texture each for color, metal and roughness."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.render.bake.margin = 8
    scene.world = bpy.data.worlds.new("World")
    scene.world.light_settings.distance = model_size * 0.18

    def bake(kind, is_color=False, **options):
        image = bpy.data.images.new(kind, TEXTURE_SIZE, TEXTURE_SIZE)
        image.colorspace_settings.name = "sRGB" if is_color else "Non-Color"
        for material in model.data.materials:
            material.node_tree.nodes.active = add_texture_node(material, image)
        bpy.ops.object.bake(type=kind, **options)
        return read_pixels(image)

    color = bake("DIFFUSE", is_color=True, pass_filter={"COLOR"})
    shading = bake("AO")[:, :1]
    roughness = bake("ROUGHNESS")[:, :1]
    # There is no bake type for metal, so it is baked as light.
    for material in model.data.materials:
        shader = principled_node(material)
        shader.inputs["Emission Color"].default_value = (*(material["metal"],) * 3, 1)
        shader.inputs["Emission Strength"].default_value = 1
    metal = bake("EMIT")[:, :1]

    color[:, :3] *= 0.45 + 0.55 * np.clip(shading, 0, 1) ** 0.8
    color[:, 3] = 1
    return color, metal, roughness


def save_texture(pixels, path, is_color=False):
    image = bpy.data.images.new(os.path.basename(path), TEXTURE_SIZE, TEXTURE_SIZE, alpha=True)
    image.colorspace_settings.name = "sRGB" if is_color else "Non-Color"
    image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set(pixels.astype(np.float32).ravel())
    image.filepath_raw = path
    image.file_format = "PNG"
    image.save()
    return image


def build_material(name, color_image, roughness_metal_image):
    material = new_material(name)
    shader = principled_node(material)
    nodes, links = material.node_tree.nodes, material.node_tree.links
    links.new(add_texture_node(material, color_image).outputs[0], shader.inputs["Base Color"])
    channels = nodes.new("ShaderNodeSeparateColor")
    links.new(add_texture_node(material, roughness_metal_image).outputs[0], channels.inputs[0])
    links.new(channels.outputs[1], shader.inputs["Roughness"])
    links.new(channels.outputs[2], shader.inputs["Metallic"])
    return material


def main():
    args = parse_arguments()
    open_empty_scene()
    parts = run_script(args.script)
    model = join_parts(parts, args.name)
    model.data.transform(Matrix.Rotation(math.radians(args.turn), 4, "Z"))
    positions = np.array([vertex.co for vertex in model.data.vertices])
    scale, offset = fit_to_height(positions, args.height)
    model.data.transform(Matrix.Scale(scale, 4) @ Matrix.Translation(offset))
    size = np.ptp(positions, axis=0) * scale

    model.data.calc_loop_triangles()
    triangles = len(model.data.loop_triangles)
    if triangles > MAX_TRIANGLES:
        raise SystemExit(f"Model too heavy: {triangles} triangles")

    unwrap(model)
    color, metal, roughness = bake_textures(model, max(size))
    ones = np.ones_like(metal)

    def output(suffix):
        return os.path.join(args.output, args.name + suffix)

    color_image = save_texture(color, output("_color.png"), is_color=True)
    # Unity: metal in RGB, smoothness in A.
    metallic = np.concatenate([metal, metal, metal, 1 - roughness], 1)
    save_texture(metallic, output("_metallic.png"))
    # glTF: roughness in G, metal in B. Only needed while the GLB is being written.
    gltf_file = output("_roughness.png")
    gltf_image = save_texture(np.concatenate([ones, roughness, metal, ones], 1), gltf_file)

    model.data.materials.clear()
    model.data.materials.append(build_material(args.name, color_image, gltf_image))
    model.data.polygons.foreach_set("material_index", [0] * len(model.data.polygons))
    bpy.ops.export_scene.gltf(filepath=output(".glb"), use_selection=True)
    export_static_fbx(output(".fbx"))
    os.remove(gltf_file)

    width, depth, height = (round(float(value), 3) for value in size)
    print_result(
        tris=triangles,
        width=width,
        depth=depth,
        height=height,
        parts=len(parts),
        texture=TEXTURE_SIZE,
    )


main()
