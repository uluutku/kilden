"""Turns the raw model into game-ready files: <name>.fbx, <name>.glb and its textures.

Removes hidden inner faces and floating crumbs, straightens the model, puts its base at zero, scales
it to its real height and pulls the colors toward the design picture.

blender -b -P finish.py -- raw.glb design.png <output folder> <name> <height in metres>
    [--turn DEGREES] [--keep-pose] [--keep-colors]
"""

import argparse
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (  # noqa: E402
    DisjointSet,
    add_texture_node,
    export_static_fbx,
    fit_to_height,
    new_material,
    open_empty_scene,
    principled_node,
    print_result,
    read_pixels,
)

LUMINANCE = np.array([0.3, 0.59, 0.11])


def parse_arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("model")
    parser.add_argument("design")
    parser.add_argument("output")
    parser.add_argument("name")
    parser.add_argument("height", type=float)
    parser.add_argument("--turn", type=float, default=0, help="extra rotation in degrees")
    parser.add_argument("--keep-pose", action="store_true", help="do not fix tilt and heading")
    parser.add_argument("--keep-colors", action="store_true", help="do not match the design")
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])


def import_model(path):
    """Imports the GLB and keeps only its mesh, with the transform applied."""
    bpy.ops.import_scene.gltf(filepath=path)
    model = next(item for item in bpy.data.objects if item.type == "MESH")
    model.data.transform(model.matrix_world)
    model.parent = None
    model.matrix_world = Matrix()
    for item in list(bpy.data.objects):
        if item != model:
            bpy.data.objects.remove(item)
    return model


def surface_area(faces):
    return sum(face.calc_area() for face in faces)


def group_connected_faces(mesh):
    """Faces that share a position. Texture seams split vertices, so indices cannot be compared."""
    groups = DisjointSet(len(mesh.faces))
    first_face_at = {}
    for face in mesh.faces:
        for vertex in face.verts:
            position = tuple(round(value, 5) for value in vertex.co)
            other = first_face_at.setdefault(position, face.index)
            if other != face.index:
                groups.join(face.index, other)
    islands = {}
    for face in mesh.faces:
        islands.setdefault(groups.find(face.index), []).append(face)
    return list(islands.values())


def remove_floating_crumbs(mesh, model_size):
    """Deletes small islands that do not touch the body. Returns how many."""
    islands = sorted(group_connected_faces(mesh), key=surface_area, reverse=True)
    minimum_area = surface_area(mesh.faces) * 0.03
    touching_distance = model_size * 0.012
    body, loose = islands[:1], islands[1:]
    changed = True
    # A part that touches a part of the body belongs to the body too, so repeat until nothing is added.
    while changed and loose:
        changed = False
        positions = [vertex.co.copy() for faces in body for face in faces for vertex in face.verts]
        tree = KDTree(len(positions))
        for index, position in enumerate(positions):
            tree.insert(position, index)
        tree.balance()
        remaining = []
        for faces in loose:
            distance = min(tree.find(vertex.co)[2] for face in faces for vertex in face.verts)
            if distance < touching_distance or surface_area(faces) > minimum_area:
                body.append(faces)
                changed = True
            else:
                remaining.append(faces)
        loose = remaining
    if loose:
        crumbs = [face for faces in loose for face in faces]
        bmesh.ops.delete(mesh, geom=crumbs, context="FACES")
        mesh.faces.ensure_lookup_table()
        mesh.faces.index_update()
    return len(loose)


def viewing_directions(count=48):
    """Directions spread evenly over a sphere."""
    directions = []
    for index in range(count):
        z = 1 - 2 * (index + 0.5) / count
        radius = math.sqrt(1 - z * z)
        angle = index * 2.39996  # golden angle
        directions.append(Vector((math.cos(angle) * radius, math.sin(angle) * radius, z)))
    return directions


def remove_hidden_faces(mesh):
    """Deletes faces that cannot be seen from outside. Returns how many."""
    tree = BVHTree.FromBMesh(mesh)
    directions = viewing_directions()

    def is_visible(face):
        start = face.calc_center_median() + face.normal * 0.0015
        return any(
            direction.dot(face.normal) > 0.05 and tree.ray_cast(start, direction)[0] is None
            for direction in directions
        )

    total = len(mesh.faces)
    keep = {face.index for face in mesh.faces if is_visible(face)}
    # Two rings of neighbours stay as well, so that no holes open up along creases.
    for _ in range(2):
        keep |= {
            neighbour.index
            for index in list(keep)
            for vertex in mesh.faces[index].verts
            for neighbour in vertex.link_faces
        }
    hidden = [face for face in mesh.faces if face.index not in keep]
    bmesh.ops.delete(mesh, geom=hidden, context="FACES")
    return total - len(keep)


def lay_flat(model):
    """A design seen from above comes out tilted. Puts the widest bottom plane on the ground.

    Returns the tilt in degrees.
    """
    mesh = bmesh.new()
    mesh.from_mesh(model.data)
    hull = bmesh.ops.convex_hull(mesh, input=mesh.verts, use_existing_faces=False)["geom"]
    center = sum((vertex.co for vertex in mesh.verts), Vector()) / len(mesh.verts)
    planes = []
    for face in hull:
        if isinstance(face, bmesh.types.BMFace):
            points_out = face.normal.dot(face.calc_center_median() - center) > 0
            planes.append((face.normal.copy() if points_out else -face.normal, face.calc_area()))
    mesh.free()

    down = Vector((0, 0, -1))
    bottom = [plane for plane in planes if plane[0].z < -math.cos(math.radians(38))]
    if not bottom:
        return 0

    def nearly_parallel(normal):
        limit = math.cos(math.radians(3))
        return [(other, area) for other, area in bottom if other.dot(normal) > limit]

    widest, _ = max(bottom, key=lambda plane: sum(area for _, area in nearly_parallel(plane[0])))
    normal = sum((other * area for other, area in nearly_parallel(widest)), Vector()).normalized()
    model.data.transform(normal.rotation_difference(down).to_matrix().to_4x4())
    return math.degrees(normal.angle(down))


def vertex_positions(model):
    return np.array([vertex.co for vertex in model.data.vertices])


def find_heading(model):
    """Rotation that lines the model up with the axes, or 0 when it has no clear corners."""
    x, y = vertex_positions(model)[:, :2].T

    def footprint(angle):
        cos, sin = math.cos(angle), math.sin(angle)
        return np.ptp(x * cos - y * sin) * np.ptp(x * sin + y * cos)

    angles = np.radians(np.arange(-45, 45, 1.0))
    footprints = [footprint(angle) for angle in angles]
    if min(footprints) / footprint(0) > 0.93:
        return 0
    return angles[int(np.argmin(footprints))]


def find_source_image(socket):
    """Follows the links from a shader input back to the texture that feeds it."""
    pending = [link.from_node for link in socket.links]
    while pending:
        node = pending.pop()
        if node.type == "TEX_IMAGE":
            return node.image
        pending += [link.from_node for item in node.inputs for link in item.links]
    return None


def match_design_colors(texture, design):
    """Generated textures come out dull. Moves brightness, tint and saturation toward the design."""
    painted = texture[:, :3].max(1) > 0.03
    background = np.median(design[:2000, :3], 0)
    subject = np.abs(design[:, :3] - background).max(1) > 0.09
    texture_colors, design_colors = texture[painted, :3], design[subject, :3]
    texture_mean, design_mean = texture_colors.mean(0), design_colors.mean(0)

    def luminance(color):
        return float(color @ LUMINANCE)

    def saturation(colors):
        return float((colors.max(1) - colors.min(1)).mean())

    brightness_ratio = luminance(design_mean) / luminance(texture_mean)
    gain = float(np.clip(brightness_ratio, 0.9, 1.6))
    saturation_gain = saturation(design_colors) / max(saturation(texture_colors) * gain, 1e-3)
    saturation_gain = float(np.clip(saturation_gain, 1.08, 1.6))
    # Never so bright that the light parts burn out.
    gain = max(1.0, min(gain, 0.93 / float(np.percentile(texture_colors.max(1), 90))))
    tint = np.clip(design_mean / (texture_mean * brightness_ratio), 0.96, 1.04)

    colors = texture[:, :3] * gain * tint
    gray = (colors @ LUMINANCE)[:, None]
    matched = texture.copy()
    matched[:, :3] = np.clip(gray + (colors - gray) * saturation_gain, 0, 1)
    return matched


def save_texture(pixels, size, path, has_alpha=False):
    image = bpy.data.images.new(os.path.basename(path), *size, alpha=has_alpha)
    image.colorspace_settings.name = "Non-Color"
    if has_alpha:
        image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set(pixels.ravel())
    image.filepath_raw = path
    image.file_format = "PNG"
    image.save()


def to_unity_metallic(pixels):
    """glTF keeps roughness in G and metal in B. Unity wants metal in RGB and smoothness in A."""
    packed = np.empty_like(pixels)
    packed[:, :3] = pixels[:, 2:3]
    packed[:, 3] = 1 - pixels[:, 1]
    return packed


def build_material(name, color, normal=None, roughness_metal=None):
    """A plain material from the saved textures. Without roughness_metal the surface is matte."""
    material = new_material(name)
    shader = principled_node(material)
    nodes, links = material.node_tree.nodes, material.node_tree.links

    def load(path, is_data):
        image = bpy.data.images.load(path)
        image.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
        return add_texture_node(material, image).outputs[0]

    links.new(load(color, False), shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = 0.85
    shader.inputs["Metallic"].default_value = 0
    if normal:
        normal_map = nodes.new("ShaderNodeNormalMap")
        links.new(load(normal, True), normal_map.inputs["Color"])
        links.new(normal_map.outputs[0], shader.inputs["Normal"])
    if roughness_metal:
        channels = nodes.new("ShaderNodeSeparateColor")
        links.new(load(roughness_metal, True), channels.inputs[0])
        links.new(channels.outputs[1], shader.inputs["Roughness"])
        links.new(channels.outputs[2], shader.inputs["Metallic"])
    return material


def main():
    args = parse_arguments()
    os.makedirs(args.output, exist_ok=True)
    open_empty_scene()
    model = import_model(args.model)

    mesh = bmesh.new()
    mesh.from_mesh(model.data)
    mesh.faces.ensure_lookup_table()
    crumbs = remove_floating_crumbs(mesh, max(model.dimensions))
    hidden = remove_hidden_faces(mesh)
    mesh.to_mesh(model.data)
    mesh.free()

    tilt = 0 if args.keep_pose else lay_flat(model)
    heading = 0 if args.keep_pose else find_heading(model)
    model.data.transform(Matrix.Rotation(heading + math.radians(args.turn), 4, "Z"))
    scale, offset = fit_to_height(vertex_positions(model), args.height)
    model.data.transform(Matrix.Scale(scale, 4) @ Matrix.Translation(offset))
    model.name = args.name

    def output(suffix):
        return os.path.join(args.output, args.name + suffix)

    shader = principled_node(model.data.materials[0])
    color_image = find_source_image(shader.inputs["Base Color"])
    normal_image = find_source_image(shader.inputs["Normal"])
    metal_image = find_source_image(shader.inputs["Roughness"])

    colors = read_pixels(color_image)
    if not args.keep_colors:
        colors = match_design_colors(colors, read_pixels(bpy.data.images.load(args.design)))
    colors[:, 3] = 1
    save_texture(colors, color_image.size, output("_color.png"))
    if normal_image:
        save_texture(read_pixels(normal_image), normal_image.size, output("_normal.png"))
    if metal_image:
        pixels = read_pixels(metal_image)
        metallic = to_unity_metallic(pixels)
        save_texture(metallic, metal_image.size, output("_metallic.png"), has_alpha=True)
        # Only needed while the GLB is being written, which embeds it.
        save_texture(pixels, metal_image.size, output("_roughness.png"))

    use_metal = metal_image and args.keep_colors
    material = build_material(
        args.name,
        color=output("_color.png"),
        normal=output("_normal.png") if normal_image else None,
        roughness_metal=output("_roughness.png") if use_metal else None,
    )
    model.data.materials.clear()
    model.data.materials.append(material)
    bpy.context.view_layer.objects.active = model
    model.select_set(True)
    export_static_fbx(output(".fbx"))
    bpy.ops.export_scene.gltf(
        filepath=output(".glb"),
        export_format="GLB",
        use_selection=True,
        export_image_format="JPEG",
        export_jpeg_quality=90,
    )
    if metal_image:
        os.remove(output("_roughness.png"))

    width, depth, height = (round(float(value), 3) for value in model.dimensions)
    print_result(
        tris=sum(len(polygon.vertices) - 2 for polygon in model.data.polygons),
        width=width,
        depth=depth,
        height=height,
        tilt=round(tilt, 1),
        hidden=hidden,
        floaters=crumbs,
        texture=int(color_image.size[0]),
    )


main()
