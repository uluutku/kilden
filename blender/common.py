"""Helpers shared by the Blender scripts."""

import json

import bpy
import numpy as np


def open_empty_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def print_result(**values):
    """The studio reads this line from the output."""
    print("RESULT " + json.dumps(values))


def principled_node(material):
    return next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")


def new_material(name):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    return material


def add_texture_node(material, image):
    node = material.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    return node


def read_pixels(image):
    """Returns the pixels as rows of RGBA, bottom row first."""
    pixels = np.empty(image.size[0] * image.size[1] * 4, np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape(-1, 4)


def fit_to_height(vertices, height):
    """Scale and offset that center the model, put its base at zero and give it a height in metres."""
    low, high = vertices.min(0), vertices.max(0)
    scale = height / max(1e-6, high[2] - low[2])
    offset = (-(low[0] + high[0]) / 2, -(low[1] + high[1]) / 2, -low[2])
    return scale, offset


def smoothstep(values, start, end):
    t = np.clip((values - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


class DisjointSet:
    """Groups items that are connected to each other."""

    def __init__(self, size):
        self.parents = list(range(size))

    def find(self, item):
        while self.parents[item] != item:
            self.parents[item] = self.parents[self.parents[item]]
            item = self.parents[item]
        return item

    def join(self, a, b):
        self.parents[self.find(a)] = self.find(b)


def export_static_fbx(path):
    """FBX for models without a skeleton. It names its textures but does not contain them."""
    bpy.ops.export_scene.fbx(
        filepath=path,
        use_selection=True,
        bake_space_transform=True,
        apply_scale_options="FBX_SCALE_ALL",
        path_mode="STRIP",
        mesh_smooth_type="OFF",
        add_leaf_bones=False,
        bake_anim=False,
    )
