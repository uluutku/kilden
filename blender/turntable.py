"""Renders a model on a transparent background: poster.png and turntable.webp.

The turntable is a sheet of 24 views, six in a row, starting at the front.

blender -b -P turntable.py -- model.glb <output folder> [--clip NAME]
"""

import argparse
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import open_empty_scene, print_result, read_pixels  # noqa: E402

COLUMNS, ROWS = 6, 4
VIEWS = COLUMNS * ROWS
VIEW_SIZE = 256
POSTER_SIZE = 512
CAMERA_ELEVATION = math.radians(14)
POSE_FRAME = 8


def parse_arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("model")
    parser.add_argument("output")
    parser.add_argument("--clip", help="animation that poses the character")
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])


def play_only(clip):
    for armature in bpy.data.objects:
        if armature.type != "ARMATURE" or not armature.animation_data:
            continue
        for track in armature.animation_data.nla_tracks:
            track.mute = track.name != clip
        armature.animation_data.action = None


def posed_positions():
    """World positions of all vertices, with the animation applied."""
    graph = bpy.context.evaluated_depsgraph_get()
    positions = []
    for item in bpy.data.objects:
        # The glTF importer adds an icosphere to draw bones with.
        if item.type != "MESH" or item.name.startswith("Icosphere"):
            continue
        posed = item.evaluated_get(graph)
        mesh = posed.to_mesh()
        local = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get("co", local)
        matrix = np.array(posed.matrix_world)
        positions.append(local.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3])
        posed.to_mesh_clear()
    return np.concatenate(positions)


def add_object(name, data, parent=None):
    item = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(item)
    item.parent = parent
    return item


def add_sun(name, strength, rotation, color, parent):
    light = bpy.data.lights.new(name, "SUN")
    light.energy = strength
    light.angle = 0.35
    light.color = color
    add_object(name, light, parent).rotation_euler = rotation


def add_sky(scene):
    scene.world = bpy.data.worlds.new("Sky")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0.82, 0.88, 1, 1)
    background.inputs["Strength"].default_value = 0.75


def add_camera(scene, frame_size, parent):
    camera = bpy.data.cameras.new("Camera")
    camera.type = "ORTHO"
    camera.ortho_scale = frame_size
    camera.clip_end = frame_size * 20
    scene.camera = add_object("Camera", camera, parent)
    distance = frame_size * 4
    scene.camera.location = (
        0,
        -math.cos(CAMERA_ELEVATION) * distance,
        math.sin(CAMERA_ELEVATION) * distance,
    )
    scene.camera.rotation_euler = (math.pi / 2 - CAMERA_ELEVATION, 0, 0)


def configure_render(scene):
    engines = bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items.keys()
    # Blender 4.2 to 4.5 called it EEVEE_NEXT.
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 16
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"


def render_turntable(render, folder, start_angle):
    sheet = np.zeros((ROWS * VIEW_SIZE, COLUMNS * VIEW_SIZE, 4), np.float32)
    view_file = os.path.join(folder, "_view.png")
    for index in range(VIEWS):
        render(view_file, VIEW_SIZE, start_angle + index * math.tau / VIEWS)
        image = bpy.data.images.load(view_file, check_existing=False)
        view = read_pixels(image).reshape(VIEW_SIZE, VIEW_SIZE, 4)
        bpy.data.images.remove(image)
        # Blender stores the bottom row first, so the first views go to the top of the sheet.
        top = (ROWS - 1 - index // COLUMNS) * VIEW_SIZE
        left = index % COLUMNS * VIEW_SIZE
        sheet[top : top + VIEW_SIZE, left : left + VIEW_SIZE] = view
    os.remove(view_file)

    image = bpy.data.images.new("turntable", COLUMNS * VIEW_SIZE, ROWS * VIEW_SIZE, alpha=True)
    image.pixels.foreach_set(sheet.ravel())
    image.filepath_raw = os.path.join(folder, "turntable.webp")
    image.file_format = "WEBP"
    image.save(quality=88)


def main():
    args = parse_arguments()
    open_empty_scene()
    bpy.ops.import_scene.gltf(filepath=args.model)
    scene = bpy.context.scene
    play_only(args.clip)
    scene.frame_set(POSE_FRAME)

    positions = posed_positions()
    low, high = positions.min(0), positions.max(0)
    center = (low + high) / 2
    radius = float(np.linalg.norm(positions[:, :2] - center[:2], axis=1).max())
    height = float(high[2] - low[2])
    # The frame has to fit the model from every side.
    visible_height = height * math.cos(CAMERA_ELEVATION)
    visible_depth = 2 * radius * math.sin(CAMERA_ELEVATION)
    picture_height = visible_height + visible_depth
    frame_size = max(2 * radius, picture_height) * 1.04

    # Camera and lights turn around the model, which looks the same as the model turning.
    pivot = add_object("Pivot", None)
    pivot.location = center
    add_sky(scene)
    add_sun("Key", 3.1, (0.8, 0, -0.75), (1, 0.96, 0.9), pivot)
    add_sun("Rim", 1.6, (-1.1, 0, 0.5), (0.85, 0.92, 1), pivot)
    add_camera(scene, frame_size, pivot)
    configure_render(scene)

    def render(path, size, angle):
        pivot.rotation_euler = (0, 0, angle)
        scene.render.resolution_x = scene.render.resolution_y = size
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)

    start_angle = math.radians(18 if args.clip else -28)
    render(os.path.join(args.output, "poster.png"), POSTER_SIZE, start_angle)
    render_turntable(render, args.output, start_angle)
    print_result(
        ground=round((picture_height / 2 - visible_depth * 0.5) / frame_size, 4),
        fill=round(visible_height / frame_size, 4),
    )


main()
