"""Fits a character in T-pose to the KayKit skeleton (CC0) and adds the ready-made animations.

Expects <name>.fbx and <name>_color.png from finish.py in the folder; writes <name>_rig.glb and
<name>_rig.fbx next to them.

blender -b -P rig.py -- <folder> <name> <rig folder> <height in metres> [--skirt]

The steps: find the joints from the shape of the body, compute which bone moves which vertex, bend
the body into the rest pose of the skeleton, and export it with the animations. Until the export the
character is one unit tall, stands at zero, and faces -Y.
"""

import argparse
import heapq
import os
import sys
from collections import Counter
from dataclasses import dataclass

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (  # noqa: E402
    DisjointSet,
    add_texture_node,
    new_material,
    open_empty_scene,
    principled_node,
    print_result,
    read_pixels,
    smoothstep,
)

# KayKit's names for the animations, and ours.
CLIPS = {
    "Idle_A": "Idle",
    "Walking_A": "Walk",
    "Running_A": "Run",
    "Waving": "Wave",
    "Jump_Full_Short": "Jump",
    "Interact": "Interact",
    "PickUp": "PickUp",
}

# The KayKit skeleton has toy-like short legs. These joint heights fit our characters.
JOINT_HEIGHTS = {
    "hips": 0.60,
    "spine": 0.74,
    "upperleg.l": 0.66,
    "upperleg.r": 0.66,
    "lowerleg.l": 0.385,
    "lowerleg.r": 0.385,
}

SIDES = ((".l", 1), (".r", -1))
ARM_BONES = ("upperarm", "lowerarm", "wrist", "hand")
TORSO_BONES = ("hips", "spine", "chest")
MAX_BONES_PER_VERTEX = 4
SMOOTHING_RADIUS = 0.022
SMOOTHING_NEIGHBOURS = 60
MIN_LOOSE_TRIANGLES = 40


def parse_arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("folder")
    parser.add_argument("name")
    parser.add_argument("rig")
    parser.add_argument("height", type=float)
    parser.add_argument("--skirt", action="store_true", help="skirt or dress over the legs")
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])


@dataclass
class Bone:
    head: Vector
    tail: Vector


@dataclass
class Joints:
    """The skeleton as it fits inside this character, and what was measured to place it."""

    bones: dict[str, Bone]
    neck: float
    is_tpose: bool
    arm_height: float
    torso_half_width: float
    # From the character's size to the size of the skeleton.
    scale: float


# Reading the skeleton and the character


def import_skeleton(rig_folder):
    bpy.ops.import_scene.fbx(filepath=os.path.join(rig_folder, "skeleton.fbx"))
    return next(item for item in bpy.data.objects if item.type == "ARMATURE")


def read_rest_bones(rig_folder):
    """The bones of the skeleton in their rest pose, with our joint heights."""
    open_empty_scene()
    skeleton = import_skeleton(rig_folder)
    world = skeleton.matrix_world
    bones = {
        bone.name: Bone(world @ bone.head_local, world @ bone.tail_local)
        for bone in skeleton.data.bones
    }
    for name, height in JOINT_HEIGHTS.items():
        bones[name].head.z = height
    chain = [("root", "hips"), ("hips", "spine"), ("spine", "chest")]
    chain += [(f"upperleg{suffix}", f"lowerleg{suffix}") for suffix, _ in SIDES]
    for name, child in chain:
        bones[name].tail = bones[child].head.copy()
    return bones


def import_character(folder, name):
    """Imports the finished model and brings it to a height of one unit."""
    open_empty_scene()
    bpy.ops.import_scene.fbx(filepath=os.path.join(folder, f"{name}.fbx"))
    character = next(item for item in bpy.data.objects if item.type == "MESH")
    character.data.transform(character.matrix_world)
    character.matrix_world = Matrix()

    positions = np.array([vertex.co for vertex in character.data.vertices])
    positions /= np.ptp(positions[:, 2])
    positions[:, 2] -= positions[:, 2].min()
    positions[:, 0] -= (positions[:, 0].max() + positions[:, 0].min()) / 2
    character.data.vertices.foreach_set("co", positions.astype(np.float32).ravel())
    character.data.update()
    return character, positions


def read_vertex_colors(mesh, texture_file):
    image = bpy.data.images.load(texture_file)
    image.colorspace_settings.name = "Non-Color"
    width, height = image.size
    pixels = read_pixels(image).reshape(height, width, 4)[:, :, :3]
    uvs = mesh.uv_layers[0].data
    colors = np.zeros((len(mesh.vertices), 3))
    for loop in mesh.loops:
        uv = uvs[loop.index].uv
        row = min(height - 1, max(0, int(uv.y * height)))
        column = min(width - 1, max(0, int(uv.x * width)))
        colors[loop.vertex_index] = pixels[row, column]
    return colors


# Finding the joints


def width_at(positions, height, tolerance=0.012):
    """Width of a horizontal slice, or a huge number where there is nothing."""
    slice_ = positions[np.abs(positions[:, 2] - height) < tolerance]
    return np.ptp(slice_[:, 0]) if len(slice_) else 9


def find_joints(positions, rest):
    x, y, z = positions.T
    arm_ends = positions[np.abs(x) > np.abs(x).max() - 0.12]
    arm_height = float(np.median(arm_ends[:, 2]))
    is_tpose = float(np.std(arm_ends[:, 2])) < 0.04 and arm_height > 0.5

    if is_tpose:
        neck = arm_height + 0.10
        ribs = np.arange(arm_height - 0.17, arm_height - 0.07, 0.01)
        torso_half_width = min(width_at(positions, height, 0.008) for height in ribs) / 2
    else:
        # Without a T-pose the neck is the narrowest place in the upper half.
        candidates = np.arange(0.5, 0.82, 0.01)
        widths = [width_at(positions, height) for height in candidates]
        neck = float(candidates[int(np.argmin(widths))])
        torso_half_width = 0

    ratio = neck / rest["head"].head.z
    center_y = float(np.median(y[(z > neck * 0.6) & (z < neck)]))
    bones = {
        name: Bone(
            Vector((0, center_y, rest[name].head.z * ratio)),
            Vector((0, center_y, rest[name].tail.z * ratio)),
        )
        for name in ("root", "hips", "spine", "chest", "head")
    }
    bones["head"].tail.z = 1

    for suffix, sign in SIDES:
        outward = x * sign
        fingertip = Vector(positions[outward > outward.max() - 0.004].mean(0))
        if is_tpose:
            arm_y = float(np.median(arm_ends[:, 1]))
            shoulder = Vector((sign * torso_half_width * 0.8, arm_y, arm_height))
            fingertip.y, fingertip.z = arm_y, arm_height
        else:
            shoulder_x = width_at(positions, neck - 0.055) / 2 * 0.72
            shoulder = Vector((sign * shoulder_x, center_y, neck - 0.075))
        arm = fingertip - shoulder
        elbow, wrist, palm = (shoulder + arm * share for share in (0.42, 0.74, 0.82))
        bones[f"upperarm{suffix}"] = Bone(shoulder, elbow)
        bones[f"lowerarm{suffix}"] = Bone(elbow, wrist)
        bones[f"wrist{suffix}"] = Bone(wrist, palm)
        bones[f"hand{suffix}"] = Bone(palm, fingertip)

        shoe = positions[(z < 0.05) & (outward > 0)]
        shoe_x = float(np.median(shoe[:, 0]))
        heel, toe = shoe[:, 1].max(), shoe[:, 1].min()
        ankle_y = heel + (toe - heel) * 0.3
        hip_z, knee_z, ankle_z = (
            rest[bone + suffix].head.z * ratio for bone in ("upperleg", "lowerleg", "foot")
        )
        hip = Vector((shoe_x, center_y, hip_z))
        knee = Vector((shoe_x, ankle_y, knee_z))
        ankle = Vector((shoe_x, ankle_y, ankle_z))
        ball = Vector((shoe_x, heel + (toe - heel) * 0.6, 0.02))
        bones[f"upperleg{suffix}"] = Bone(hip, knee)
        bones[f"lowerleg{suffix}"] = Bone(knee, ankle)
        bones[f"foot{suffix}"] = Bone(ankle, ball)
        bones[f"toes{suffix}"] = Bone(ball, Vector((shoe_x, toe, 0.02)))

    scale = rest["head"].head.z / neck
    return Joints(bones, neck, is_tpose, arm_height, torso_half_width, scale)


# Computing the weights


def weld(character):
    """A copy without the splits along texture seams, which would tear when the body bends."""
    welded = character.copy()
    welded.data = character.data.copy()
    bpy.context.scene.collection.objects.link(welded)
    mesh = bmesh.new()
    mesh.from_mesh(welded.data)
    bmesh.ops.remove_doubles(mesh, verts=mesh.verts, dist=1e-4)
    mesh.to_mesh(welded.data)
    mesh.free()
    return welded


def build_tree(points, indices=None):
    indices = range(len(points)) if indices is None else indices
    tree = KDTree(len(indices))
    for index in indices:
        tree.insert(points[index], int(index))
    tree.balance()
    return tree


class Skin:
    """Weights of the welded character: one row per vertex, one column per bone."""

    def __init__(self, welded, joints):
        self.mesh = welded.data
        self.joints = joints
        self.names = [name for name in joints.bones if name != "root"]
        self.positions = np.array([vertex.co for vertex in self.mesh.vertices])
        self.count = len(self.positions)
        self.tree = build_tree(self.positions)
        self.edges = self._read_edges()
        self.distances = np.stack([self._distance_to(name) for name in self.names], 1)
        self.arm_columns = [i for i, name in enumerate(self.names) if name[:-2] in ARM_BONES]
        self.weights = self._bind_automatically(welded)
        self.unweighted = self._fill_unweighted()
        self.neighbours = []

    @property
    def height(self):
        return self.positions[:, 2]

    @property
    def arm_share(self):
        return self.weights[:, self.arm_columns].sum(1)

    def column(self, name):
        return self.names.index(name)

    def bone(self, name):
        return self.joints.bones[name]

    def normalize(self):
        self.weights /= self.weights.sum(1, keepdims=True)

    def limit_bones(self):
        """Game engines support four bones per vertex."""
        weakest = np.argsort(-self.weights, 1)[:, MAX_BONES_PER_VERTEX:]
        np.put_along_axis(self.weights, weakest, 0, 1)
        self.normalize()

    def smooth(self, rounds):
        for _ in range(rounds):
            self.weights = np.stack([self.weights[near].mean(0) for near in self.neighbours])

    def _read_edges(self):
        """For each vertex, the vertices it is connected to and how far away they are."""
        edges = [[] for _ in range(self.count)]
        for edge in self.mesh.edges:
            a, b = edge.vertices
            length = float(np.linalg.norm(self.positions[a] - self.positions[b]))
            edges[a].append((b, length))
            edges[b].append((a, length))
        return edges

    def _distance_to(self, name):
        head, tail = (np.array(point) for point in (self.bone(name).head, self.bone(name).tail))
        direction = tail - head
        along = ((self.positions - head) @ direction) / (direction @ direction)
        nearest = head + np.clip(along, 0, 1)[:, None] * direction
        return np.linalg.norm(self.positions - nearest, axis=1)

    def _bind_automatically(self, welded):
        """Blender's automatic weights are the starting point."""
        armature = bpy.data.objects.new("Armature", bpy.data.armatures.new("Armature"))
        bpy.context.scene.collection.objects.link(armature)
        bpy.context.view_layer.objects.active = armature
        bpy.ops.object.mode_set(mode="EDIT")
        for name in self.names:
            bone = armature.data.edit_bones.new(name)
            bone.head, bone.tail = self.bone(name).head, self.bone(name).tail
        bpy.ops.object.mode_set(mode="OBJECT")
        bpy.ops.object.select_all(action="DESELECT")
        welded.select_set(True)
        armature.select_set(True)
        bpy.context.view_layer.objects.active = armature
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")

        columns = {
            group.index: self.column(group.name)
            for group in welded.vertex_groups
            if group.name in self.names
        }
        weights = np.zeros((self.count, len(self.names)))
        for vertex in self.mesh.vertices:
            for group in vertex.groups:
                if group.group in columns:
                    weights[vertex.index, columns[group.group]] = group.weight
        return weights

    def _fill_unweighted(self):
        """Blender skips parts it cannot reach. They follow the nearest bone. Returns how many."""
        empty = self.weights.sum(1) < 1e-4
        self.weights[empty] = 0
        self.weights[np.where(empty)[0], self.distances[empty].argmin(1)] = 1
        return int(empty.sum())


def compute_skin(welded, joints, vertex_colors):
    """vertex_colors is only given for characters in a skirt."""
    skin = Skin(welded, joints)
    legs = None
    detach_body_from_arms(skin)
    if joints.is_tpose:
        weight_arms_along_x(skin, reset_torso=vertex_colors is not None)
        if vertex_colors is None:
            blend_torso(skin)
    skin.smooth(3)
    stiffen_head(skin)
    if vertex_colors is not None:
        legs = hang_skirt(skin, *vertex_colors)
    skin.normalize()
    skin.smooth(4)
    main_part = attach_loose_parts(skin)
    skin.limit_bones()
    soften_shoulders(skin)
    skin.limit_bones()
    sharpen_leg_joints(skin, legs)
    return skin, main_part


def surface_distances(skin, sources):
    """Shortest way along the surface from any of the source vertices to every other vertex."""
    distances = np.full(skin.count, 9.0)
    queue = [(0.0, int(index)) for index in sources]
    distances[sources] = 0
    heapq.heapify(queue)
    while queue:
        distance, index = heapq.heappop(queue)
        if distance > distances[index]:
            continue
        for neighbour, length in skin.edges[index]:
            if distance + length < distances[neighbour]:
                distances[neighbour] = distance + length
                heapq.heappush(queue, (distance + length, neighbour))
    return distances


def detach_body_from_arms(skin):
    """Keeps skirt and torso from sticking to a hand that merely hangs close to them."""
    positions, weights, arms = skin.positions, skin.weights, skin.arm_columns
    x, _, z = positions.T
    arm_distance = skin.distances[:, arms].min(1)
    below_shoulder = z < skin.bone("upperarm.l").head.z - 0.09
    beside_body = np.abs(x) < abs(skin.bone("hand.l").tail.x) * 0.62
    not_arm = (arm_distance > 0.07) | ((arm_distance > 0.055) & beside_body & below_shoulder)

    # A vertex that is near the hand through the air but far along the surface is not arm either.
    for suffix, sign in SIDES:
        shoulder = np.array(skin.bone(f"upperarm{suffix}").head)
        arm = np.array(skin.bone(f"hand{suffix}").tail) - shoulder
        length = np.linalg.norm(arm)
        outward = x * sign
        fingertips = np.where(outward > outward.max() - 0.02)[0]
        from_hand = surface_distances(skin, fingertips)
        along = np.clip(((positions - shoulder) @ arm) / (length * length), 0, 1)
        not_arm |= (outward > 0) & (from_hand > (1 - along) * length * 1.3 + 0.075)

    weights[np.ix_(not_arm, arms)] = 0
    orphans = np.where(not_arm & (weights.sum(1) < 0.3))[0]
    torso = np.array([skin.column(name) for name in TORSO_BONES])
    weights[orphans] = 0
    nearest = skin.distances[np.ix_(orphans, torso)].argmin(1)
    weights[orphans, torso[nearest]] = 1
    skin.normalize()

    # Smoothing may mix arm and body only around the shoulder.
    is_arm = ~not_arm & (arm_distance < 0.07)
    elbow_height = skin.bone("lowerarm.l").head.z
    skin.neighbours = [
        [
            other
            for _, other, _ in skin.tree.find_range(position, SMOOTHING_RADIUS)
            if is_arm[other] == is_arm[index] or z[index] > elbow_height
        ][:SMOOTHING_NEIGHBOURS]
        for index, position in enumerate(positions)
    ]


def torso_weights(skin, spine_start):
    """Hips, spine and chest take over from each other by height."""
    spine, chest = skin.bone("spine").head.z, skin.bone("chest").head.z
    above_hips = smoothstep(skin.height, spine + spine_start, spine + 0.05)
    above_spine = smoothstep(skin.height, chest - 0.06, chest + 0.04)
    weights = np.zeros_like(skin.weights)
    weights[:, skin.column("hips")] = 1 - above_hips
    weights[:, skin.column("spine")] = above_hips * (1 - above_spine)
    weights[:, skin.column("chest")] = above_hips * above_spine
    return weights


def weight_arms_along_x(skin, reset_torso):
    """In a T-pose the arm lies on the x axis, so the way from shoulder to hand gives the weights."""
    joints = skin.joints
    if reset_torso:
        skin.weights = torso_weights(skin, spine_start=-0.05)
    weights = skin.weights
    half_width, arm_height = joints.torso_half_width, joints.arm_height
    at_arm_height = smoothstep(skin.height, arm_height - 0.15, arm_height - 0.10)
    for suffix, sign in SIDES:
        outward = skin.positions[:, 0] * sign
        arm = smoothstep(outward, half_width * 0.62, half_width * 1.12) * at_arm_height
        weights[:, [skin.column(name + suffix) for name in ARM_BONES]] = 0
        weights[weights.sum(1) < 1e-4, skin.column("chest")] = 1
        skin.normalize()
        weights *= (1 - arm)[:, None]
        elbow = skin.bone(f"lowerarm{suffix}").head.x * sign
        hand = skin.bone(f"hand{suffix}").head.x * sign
        past_elbow = smoothstep(outward, elbow - 0.03, elbow + 0.03)
        past_wrist = smoothstep(outward, hand - 0.02, hand + 0.015)
        weights[:, skin.column(f"upperarm{suffix}")] += arm * (1 - past_elbow)
        weights[:, skin.column(f"lowerarm{suffix}")] += arm * past_elbow * (1 - past_wrist)
        weights[:, skin.column(f"hand{suffix}")] += arm * past_elbow * past_wrist


def blend_torso(skin):
    """Replaces the automatic torso weights above the hips and leaves the arms as they are."""
    weights = skin.weights
    hips = skin.bone("hips").head.z
    above_hips = smoothstep(skin.height, hips, hips + 0.07)[:, None]
    is_arm = np.isin(np.arange(len(skin.names)), skin.arm_columns)[None]
    body_share = 1 - skin.arm_share
    body = np.where(is_arm, 0, weights)
    body /= np.maximum(body.sum(1, keepdims=True), 1e-6)
    body = body * (1 - above_hips) + torso_weights(skin, spine_start=-0.03) * above_hips
    skin.weights = np.where(is_arm, weights, body * body_share[:, None])
    skin.normalize()


def stiffen_head(skin):
    head = np.clip((skin.height - (skin.joints.neck - 0.01)) / 0.03, 0, 1)
    skin.weights *= (1 - head)[:, None]
    skin.weights[:, skin.column("head")] += head


def hang_skirt(skin, positions, colors):
    """Lets the cloth follow both legs and the legs move freely below it. Returns the leg vertices."""
    x, _, z = skin.positions.T
    weights = skin.weights
    side = np.sign(x)
    arm_share = skin.arm_share

    # The hem is where the body suddenly gets wider above the shoes.
    heights = np.arange(0.03, 0.3, 0.005)
    widths = np.array([width_at(positions, height, 0.006) for height in heights])
    hem = float(heights[int(np.argmax(np.diff(widths))) + 1])

    # A leg is a cylinder around the middle of its slice below the hem, plus the shoe.
    below_hem = np.abs(z - (hem - 0.05))
    is_leg = np.zeros(skin.count, bool)
    for sign in (1, -1):
        ring = skin.positions[(below_hem < 0.012) & (side == sign), :2]
        middle = np.median(ring, 0)
        radius = float(np.percentile(np.linalg.norm(ring - middle, axis=1), 90))
        from_middle = np.linalg.norm(skin.positions[:, :2] - middle, axis=1)
        inside = (from_middle < radius + 0.014) | (z < hem - 0.05)
        is_leg |= (side == sign) & (z < hem + 0.06) & inside

    # Around the hem the shape is not enough, so the color decides between leg and cloth.
    tree = build_tree(positions)
    vertex_colors = colors[[tree.find(position)[1] for position in skin.positions]]
    leg_color = np.median(vertex_colors[below_hem < 0.014], 0)
    cloth_color = np.median(vertex_colors[(np.abs(z - (hem + 0.05)) < 0.03) & ~is_leg], 0)
    leg_colored = np.linalg.norm(vertex_colors - leg_color, axis=1) < np.linalg.norm(
        vertex_colors - cloth_color, axis=1
    )
    mostly_leg_colored = np.array(
        [
            np.mean([leg_colored[other] for other, _ in skin.edges[index]] + [leg_colored[index]])
            for index in range(skin.count)
        ]
    )
    near_hem = (z > hem - 0.035) & (z < hem + 0.07) & (arm_share < 0.5)
    is_leg = np.where(near_hem, (mostly_leg_colored > 0.5) & is_leg, is_leg & (z < hem + 0.05))

    waist = skin.bone("spine").head.z + 0.02
    cloth = ~is_leg & (z < waist) & (arm_share < 0.5)
    down = 0.5 * smoothstep(waist - z[cloth], 0, waist - hem)
    left = smoothstep(0.5 + x[cloth] / 0.3 * 0.5, 0, 1)
    weights[cloth] *= (1 - down)[:, None]
    weights[cloth, skin.column("upperleg.l")] = down * left
    weights[cloth, skin.column("upperleg.r")] = down * (1 - left)

    weights[is_leg] = 0
    for suffix, sign in SIDES:
        leg = is_leg & (side == sign)
        above_ankle = np.clip((z[leg] - skin.bone(f"foot{suffix}").head.z) / 0.03, 0, 1)
        knee = skin.bone(f"lowerleg{suffix}").head.z
        above_knee = np.clip((z[leg] - knee) / 0.04 + 0.5, 0, 1)
        weights[leg, skin.column(f"upperleg{suffix}")] = above_ankle * above_knee
        weights[leg, skin.column(f"lowerleg{suffix}")] = above_ankle * (1 - above_knee)
        weights[leg, skin.column(f"foot{suffix}")] = 1 - above_ankle

    skin.neighbours = [
        [other for other in near if is_leg[other] == is_leg[index]]
        for index, near in enumerate(skin.neighbours)
    ]
    return is_leg


def attach_loose_parts(skin, small=200):
    """Buttons, buckles and eyelashes move as one with the nearest surface.

    Returns the vertices of the largest connected part.
    """
    parts = DisjointSet(skin.count)
    for index, edges in enumerate(skin.edges):
        for other, _ in edges:
            parts.join(index, other)
    labels = np.array([parts.find(index) for index in range(skin.count)])
    sizes = Counter(labels.tolist())
    main_label = min(sizes, key=lambda label: (-sizes[label], np.argmax(labels == label)))
    is_main = labels == main_label
    tree = build_tree(skin.positions, np.where(is_main)[0])
    for label, size in sizes.items():
        if size < small and label != main_label:
            part = labels == label
            nearest = tree.find(skin.positions[part].mean(0))[1]
            skin.weights[part] = skin.weights[nearest]
    return is_main


def soften_shoulders(skin, rounds=60, max_jump=0.28):
    """Triangles across which the arm weight jumps would tear, so the change is spread out."""
    skin.mesh.calc_loop_triangles()
    triangles = np.array([triangle.vertices[:] for triangle in skin.mesh.loop_triangles])
    for _ in range(rounds):
        jumps = np.ptp(skin.arm_share[triangles], axis=1)
        steep = triangles[jumps > max_jump]
        if not len(steep):
            break
        affected = set(steep.ravel().tolist())
        affected |= {other for index in list(affected) for other, _ in skin.edges[index]}
        affected = [index for index in affected if skin.edges[index]]
        skin.weights[affected] = [
            0.35 * skin.weights[index]
            + 0.65 * np.mean([skin.weights[other] for other, _ in skin.edges[index]], 0)
            for index in affected
        ]
    skin.normalize()


def sharpen_leg_joints(skin, legs):
    """Knees and ankles bend like joints, in a narrow band, instead of along the whole leg."""
    weights, z = skin.weights, skin.height
    for suffix, _ in SIDES:
        columns = [skin.column(name + suffix) for name in ("upperleg", "lowerleg", "foot")]
        upper, lower, foot = columns
        knee = skin.bone(f"lowerleg{suffix}").head.z
        ankle = skin.bone(f"foot{suffix}").head.z
        leg = ((weights[:, lower] > 0.02) | (weights[:, foot] > 0.02)) & (z < knee + 0.10)
        if legs is not None:
            leg &= legs
        total = weights[leg][:, columns].sum(1)
        above_knee = smoothstep(z[leg], knee - 0.035, knee + 0.035)
        above_ankle = smoothstep(z[leg], ankle - 0.012, ankle + 0.022)
        weights[leg, upper] = total * above_knee
        weights[leg, lower] = total * (1 - above_knee) * above_ankle
        weights[leg, foot] = total * (1 - above_knee) * (1 - above_ankle)


# Bending the body into the rest pose of the skeleton


def bone_axes(head, tail):
    """A frame whose second axis points along the bone."""
    along = (tail - head).normalized()
    reference = Vector((0, -1, 0)) if abs(along.y) < 0.8 else Vector((0, 0, 1))
    side = along.cross(reference).normalized()
    return np.array([side, along, side.cross(along)]).T


def move_to_rest_pose(skin, rest):
    """Moves every bone to its place in the skeleton and takes the vertices along."""
    scale = skin.joints.scale
    moved = np.zeros_like(skin.positions)
    for column, name in enumerate(skin.names):
        bone = skin.bone(name)
        target_head, target_tail = rest[name].head, rest[name].tail
        if name == "head":
            target_tail = target_head + (bone.tail - bone.head) * scale
        stretch = (target_tail - target_head).length / (bone.tail - bone.head).length
        if name[:-2] in ("hand", "toes", "foot"):
            stretch = scale
        sizes = np.diag([scale, stretch, scale])
        turn = bone_axes(target_head, target_tail) @ sizes @ bone_axes(bone.head, bone.tail).T
        offset = np.array(target_head) - turn @ np.array(bone.head)
        moved += skin.weights[:, column : column + 1] * (skin.positions @ turn.T + offset)
    return moved


@dataclass
class PosedMesh:
    positions: np.ndarray
    normals: np.ndarray
    uvs: list
    weights: np.ndarray
    triangles: list


def build_posed_mesh(character, positions, welded, skin, posed, main_part):
    """Carries the pose and the weights from the welded copy back to the textured mesh."""
    welded.data.vertices.foreach_set("co", posed.astype(np.float32).ravel())
    mesh = bmesh.new()
    mesh.from_mesh(welded.data)
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces[:])
    mesh.to_mesh(welded.data)
    mesh.free()
    welded.data.update()
    face_normals = {
        tuple(sorted(polygon.vertices)): np.array(polygon.normal)
        for polygon in welded.data.polygons
    }
    vertex_normals = np.array([vertex.normal for vertex in welded.data.vertices])

    to_welded = [skin.tree.find(position)[1] for position in positions]
    arm_share = skin.arm_share
    source = character.data
    source.calc_loop_triangles()
    uvs = source.uv_layers[0].data
    corners = {}
    faces = []
    for triangle in source.loop_triangles:
        points = [to_welded[index] for index in triangle.vertices]
        # A membrane between arm and body would stretch across the whole pose.
        if np.ptp(arm_share[points]) > 0.8:
            continue
        loops = list(triangle.loops)
        # Some generated faces come out flipped; the welded copy knows the right direction.
        expected = face_normals.get(tuple(sorted(points)))
        a, b, c = posed[points]
        if expected is not None and np.dot(np.cross(b - a, c - a), expected) < 0:
            loops.reverse()
        face = []
        for loop in loops:
            uv = uvs[loop].uv
            key = (source.loops[loop].vertex_index, round(uv.x, 5), round(uv.y, 5))
            face.append(corners.setdefault(key, len(corners)))
        faces.append((points, face))

    welded_index = [to_welded[index] for index, _, _ in corners]
    return PosedMesh(
        positions=posed[welded_index],
        normals=vertex_normals[welded_index],
        uvs=[(u, v) for _, u, v in corners],
        weights=skin.weights[welded_index],
        triangles=drop_crumbs(faces, len(posed), main_part),
    )


def drop_crumbs(faces, vertex_count, main_part):
    """Removes splinters that came loose from the body when the membranes were cut."""
    islands = DisjointSet(vertex_count)
    for (a, b, c), _ in faces:
        islands.join(b, a)
        islands.join(c, a)
    sizes = Counter(islands.find(points[0]) for points, _ in faces)
    return [
        face
        for points, face in faces
        if sizes[islands.find(points[0])] >= MIN_LOOSE_TRIANGLES or not main_part[points[0]]
    ]


# Writing the result


def prepare_skeleton(rig_folder, rest):
    """The original skeleton without its body and actions, with our joint heights."""
    open_empty_scene()
    skeleton = import_skeleton(rig_folder)
    for item in list(bpy.data.objects):
        if item.type == "MESH":
            bpy.data.objects.remove(item)
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)

    bpy.context.view_layer.objects.active = skeleton
    skeleton.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bones = skeleton.data.edit_bones
    for bone in bones:
        bone.use_connect = False
    to_local = skeleton.matrix_world.inverted()
    for name in JOINT_HEIGHTS:
        # Moving head and tail together keeps direction and roll, which the animations rely on.
        bone = bones[name]
        shift = (to_local @ rest[name].head) - bone.head
        bone.head = bone.head + shift
        bone.tail = bone.tail + shift
    bpy.ops.object.mode_set(mode="OBJECT")
    return skeleton


def add_body(skeleton, name, posed, bone_names, texture_file):
    to_local = skeleton.matrix_world.inverted()
    rotate = to_local.to_3x3()
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([to_local @ Vector(point) for point in posed.positions], [], posed.triangles)
    mesh.update()
    uvs = mesh.uv_layers.new(name="UVMap").data
    for loop in mesh.loops:
        uvs[loop.index].uv = posed.uvs[loop.vertex_index]
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.normals_split_custom_set_from_vertices(
        [(rotate @ Vector(normal)).normalized() for normal in posed.normals]
    )

    body = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(body)
    body.parent = skeleton
    for column, bone_name in enumerate(bone_names):
        group = body.vertex_groups.new(name=bone_name)
        for index in np.where(posed.weights[:, column] > 1e-4)[0]:
            group.add([int(index)], float(posed.weights[index, column]), "REPLACE")
    body.modifiers.new("Skeleton", "ARMATURE").object = skeleton

    material = new_material(name)
    shader = principled_node(material)
    texture = add_texture_node(material, bpy.data.images.load(texture_file))
    material.node_tree.links.new(texture.outputs[0], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = 0.85
    shader.inputs["Metallic"].default_value = 0
    mesh.materials.append(material)
    return body


def add_animations(skeleton, rig_folder):
    """Takes the wanted clips from the KayKit files. Returns their names."""
    skeleton.animation_data_create()
    own_objects = set(bpy.data.objects)
    kept = {}
    for file in sorted(os.listdir(rig_folder)):
        if not file.startswith("Rig_Medium_"):
            continue
        bpy.ops.import_scene.fbx(filepath=os.path.join(rig_folder, file))
        for item in set(bpy.data.objects) - own_objects:
            bpy.data.objects.remove(item)
        for action in list(bpy.data.actions):
            if action in kept.values():
                continue
            clip = CLIPS.get(action.name.split("|")[-1].split(".")[0])
            if clip is None or clip in kept:
                bpy.data.actions.remove(action)
                continue
            kept[clip] = action
            action.name = clip
            action.use_fake_user = True
            track = skeleton.animation_data.nla_tracks.new()
            track.name = clip
            strip = track.strips.new(clip, 1, action)
            strip.name = clip
            if hasattr(strip, "action_slot") and action.slots:
                strip.action_slot = action.slots[0]
            track.mute = False
    skeleton.animation_data.action = None
    return list(kept)


def export(skeleton, body, path):
    bpy.ops.object.select_all(action="DESELECT")
    skeleton.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = skeleton
    bpy.ops.export_scene.gltf(
        filepath=f"{path}.glb",
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_image_format="JPEG",
        export_jpeg_quality=90,
    )
    bpy.ops.export_scene.fbx(
        filepath=f"{path}.fbx",
        use_selection=True,
        object_types={"ARMATURE", "MESH"},
        apply_scale_options="FBX_SCALE_ALL",
        path_mode="STRIP",
        mesh_smooth_type="OFF",
        add_leaf_bones=False,
        bake_anim=True,
        bake_anim_use_nla_strips=True,
        bake_anim_use_all_actions=False,
    )


def main():
    args = parse_arguments()
    texture_file = os.path.join(args.folder, f"{args.name}_color.png")
    rest = read_rest_bones(args.rig)
    character, positions = import_character(args.folder, args.name)
    joints = find_joints(positions, rest)
    welded = weld(character)
    colors = (positions, read_vertex_colors(character.data, texture_file)) if args.skirt else None
    skin, main_part = compute_skin(welded, joints, colors)
    posed_positions = move_to_rest_pose(skin, rest)
    posed = build_posed_mesh(character, positions, welded, skin, posed_positions, main_part)

    skeleton = prepare_skeleton(args.rig, rest)
    body = add_body(skeleton, args.name, posed, skin.names, texture_file)
    clips = add_animations(skeleton, args.rig)
    height = float(np.ptp(posed_positions[:, 2]))
    skeleton.scale = [args.height / height] * 3
    export(skeleton, body, os.path.join(args.folder, f"{args.name}_rig"))
    print_result(
        clips=clips,
        tpose=joints.is_tpose,
        unweighted=skin.unweighted,
        nan=int(np.isnan(posed.weights).sum()),
        tris=len(posed.triangles),
    )


main()
