using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;
using UnityEngine.Rendering;

namespace Kilden
{
    /// <summary>Turns the downloaded files of a 3D asset into a prefab that works right away.</summary>
    internal static class PrefabBuilder
    {
        private const string Label = "Kilden";
        private const string IdleClip = "Idle";
        private const float MatteSmoothness = 0.12f;

        private static readonly string[] LoopingClips = { IdleClip, "Walk", "Run" };

        public static string Build(Asset asset, string folder)
        {
            var modelPath = $"{folder}/{asset.ModelFile}";
            ImportModel(modelPath, asset.rigged);
            var material = BuildMaterial(asset, folder);

            var model = AssetDatabase.LoadAssetAtPath<GameObject>(modelPath);
            var instance = (GameObject)PrefabUtility.InstantiatePrefab(model);
            try
            {
                instance.name = asset.id;
                var bounds = ApplyMaterial(instance, material);
                if (asset.rigged)
                {
                    AddCapsule(instance, asset.stats);
                    AddAnimator(instance, modelPath, $"{folder}/{asset.id}.controller");
                }
                else
                {
                    AddBox(instance, bounds);
                }
                return Save(instance, asset, $"{folder}/{asset.id}.prefab");
            }
            finally
            {
                Object.DestroyImmediate(instance);
            }
        }

        private static void ImportModel(string path, bool isRigged)
        {
            var importer = (ModelImporter)AssetImporter.GetAtPath(path);
            importer.materialImportMode = ModelImporterMaterialImportMode.None;
            importer.importCameras = false;
            importer.importLights = false;
            importer.meshCompression = ModelImporterMeshCompression.Low;
            importer.importAnimation = isRigged;
            importer.animationType = isRigged
                ? ModelImporterAnimationType.Generic
                : ModelImporterAnimationType.None;
            if (isRigged)
            {
                var clips = importer.defaultClipAnimations;
                foreach (var clip in clips)
                {
                    // Blender writes "Armature|Walk".
                    clip.name = clip.name.Split('|').Last();
                    clip.loopTime = LoopingClips.Contains(clip.name);
                }
                importer.clipAnimations = clips;
            }
            importer.SaveAndReimport();
        }

        private static Material BuildMaterial(Asset asset, string folder)
        {
            var files = asset.files;
            var color = TextureSettings.ApplyToColor($"{folder}/{files.color}");
            var normal = string.IsNullOrEmpty(files.normal)
                ? null
                : TextureSettings.ApplyToNormal($"{folder}/{files.normal}");
            var metal =
                asset.matte || string.IsNullOrEmpty(files.metal)
                    ? null
                    : TextureSettings.ApplyToMetal($"{folder}/{files.metal}");

            var path = $"{folder}/{asset.id}.mat";
            var material = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (!material)
            {
                material = new Material(FindLitShader());
                AssetDatabase.CreateAsset(material, path);
            }

            // Each render pipeline has its own names for the same property.
            SetTexture(material, color, "_BaseMap", "_MainTex", "_BaseColorMap");
            SetFloat(material, metal ? 1 : MatteSmoothness, "_Smoothness", "_Glossiness");
            SetFloat(material, 0, "_Metallic");
            if (normal)
            {
                SetTexture(material, normal, "_BumpMap", "_NormalMap");
                material.EnableKeyword("_NORMALMAP");
            }
            if (metal)
            {
                SetTexture(material, metal, "_MetallicGlossMap");
                material.EnableKeyword("_METALLICSPECGLOSSMAP");
                material.EnableKeyword("_METALLICGLOSSMAP");
            }
            material.enableInstancing = true;
            EditorUtility.SetDirty(material);
            return material;
        }

        private static Shader FindLitShader()
        {
            var pipeline = GraphicsSettings.currentRenderPipeline;
            if (pipeline == null)
                return Shader.Find("Standard");
            var isHighDefinition = pipeline.GetType().Name.Contains("HD");
            return Shader.Find(isHighDefinition ? "HDRP/Lit" : "Universal Render Pipeline/Lit");
        }

        private static void SetTexture(Material material, Texture texture, params string[] names)
        {
            foreach (var name in names.Where(material.HasProperty))
                material.SetTexture(name, texture);
        }

        private static void SetFloat(Material material, float value, params string[] names)
        {
            foreach (var name in names.Where(material.HasProperty))
                material.SetFloat(name, value);
        }

        /// <summary>Returns the bounds of everything that is visible.</summary>
        private static Bounds ApplyMaterial(GameObject instance, Material material)
        {
            var renderers = instance.GetComponentsInChildren<Renderer>();
            var bounds = renderers[0].bounds;
            foreach (var renderer in renderers)
            {
                renderer.sharedMaterials = renderer.sharedMaterials.Select(_ => material).ToArray();
                bounds.Encapsulate(renderer.bounds);
            }
            return bounds;
        }

        private static void AddBox(GameObject instance, Bounds bounds)
        {
            var box = instance.AddComponent<BoxCollider>();
            box.center = instance.transform.InverseTransformPoint(bounds.center);
            box.size = bounds.size;
        }

        /// <summary>
        /// Uses the measured size, because the bounds of a skinned mesh leave room for its animations.
        /// </summary>
        private static void AddCapsule(GameObject instance, AssetStats stats)
        {
            var capsule = instance.AddComponent<CapsuleCollider>();
            capsule.height = stats.height;
            // The arms are stretched out to the sides, so the depth tells how wide the body is.
            capsule.radius = Mathf.Min(stats.depth, stats.height / 2) / 2;
            capsule.center = new Vector3(0, stats.height / 2, 0);
        }

        private static void AddAnimator(GameObject instance, string modelPath, string controllerPath)
        {
            var clips = AssetDatabase
                .LoadAllAssetsAtPath(modelPath)
                .OfType<AnimationClip>()
                .Where(clip => !clip.name.StartsWith("__preview"))
                .ToList();
            var controller = AssetDatabase.LoadAssetAtPath<AnimatorController>(controllerPath);
            if (controller)
                RefreshClips(controller, clips);
            else
                controller = CreateController(controllerPath, clips);

            if (!instance.TryGetComponent<Animator>(out var animator))
                animator = instance.AddComponent<Animator>();
            animator.runtimeAnimatorController = controller;
            animator.applyRootMotion = false;
        }

        private static AnimatorController CreateController(string path, List<AnimationClip> clips)
        {
            var controller = AnimatorController.CreateAnimatorControllerAtPath(path);
            var stateMachine = controller.layers[0].stateMachine;
            foreach (var clip in clips)
            {
                var state = stateMachine.AddState(clip.name);
                state.motion = clip;
                if (clip.name == IdleClip)
                    stateMachine.defaultState = state;
            }
            return controller;
        }

        /// <summary>Keeps the transitions the user has made and only replaces the animations.</summary>
        private static void RefreshClips(AnimatorController controller, List<AnimationClip> clips)
        {
            foreach (var child in controller.layers[0].stateMachine.states)
            {
                var clip = clips.Find(item => item.name == child.state.name);
                if (clip)
                    child.state.motion = clip;
            }
        }

        private static string Save(GameObject instance, Asset asset, string path)
        {
            var prefab = PrefabUtility.SaveAsPrefabAsset(instance, path);
            var tags = asset.tags ?? new string[0];
            AssetDatabase.SetLabels(prefab, tags.Prepend(Label).ToArray());
            AssetDatabase.SaveAssets();
            return path;
        }
    }
}
