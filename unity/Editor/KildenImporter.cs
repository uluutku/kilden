using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using UnityEditor;
using UnityEngine;

namespace Kilden
{
    /// <summary>
    /// Brings an asset into the project: downloads its files and builds the material and prefab.
    /// Importing again overwrites the same files, so references in scenes stay intact.
    /// </summary>
    public static class KildenImporter
    {
        private const string FolderKey = "Kilden.TargetFolder";
        private const string DefaultFolder = "Assets/Kilden";

        // Names come from the server, so they must not lead outside the asset folder or bring in a script.
        private static readonly Regex SafeId = new Regex(@"\A[a-z0-9][a-z0-9_-]{0,63}\z");
        private static readonly Regex SafeFile = new Regex(
            @"\A[\w-]+\.(fbx|png|jpe?g|webp)\z",
            RegexOptions.IgnoreCase
        );

        public static string TargetFolder
        {
            get => EditorPrefs.GetString(FolderKey, DefaultFolder);
            set => EditorPrefs.SetString(FolderKey, value.TrimEnd('/'));
        }

        public static string GetPrefabPath(Asset asset) =>
            $"{TargetFolder}/{asset.id}/{asset.id}.prefab";

        /// <summary>Returns the path of the prefab, or of the picture for a 2D asset.</summary>
        public static async Task<string> ImportAsync(string id)
        {
            var url = KildenClient.StudioUrl;
            var asset = await KildenClient.GetAssetAsync(url, id);
            var folder = PrepareFolder(asset);
            foreach (var file in GetFiles(asset))
            {
                var content = await KildenClient.DownloadAsync(url, asset, file);
                File.WriteAllBytes($"{folder}/{file}", content);
            }
            return Build(asset, folder);
        }

        /// <summary>For callers without an editor loop, such as batch mode with -executeMethod.</summary>
        public static string Import(string id)
        {
            // Settings can only be read on this thread, downloads would wait for it forever.
            var url = KildenClient.StudioUrl;
            var asset = Task.Run(() => KildenClient.GetAssetAsync(url, id)).GetAwaiter().GetResult();
            var folder = PrepareFolder(asset);
            foreach (var file in GetFiles(asset))
            {
                var download = Task.Run(() => KildenClient.DownloadAsync(url, asset, file));
                File.WriteAllBytes($"{folder}/{file}", download.GetAwaiter().GetResult());
            }
            return Build(asset, folder);
        }

        private static List<string> GetFiles(Asset asset)
        {
            var files = asset.files;
            var wanted = asset.Is3D
                ? new[] { asset.ModelFile, files.color, files.normal, files.metal }
                : new[] { files.image };
            return wanted.Where(file => !string.IsNullOrEmpty(file)).ToList();
        }

        private static string PrepareFolder(Asset asset)
        {
            if (asset.id == null || !SafeId.IsMatch(asset.id))
                throw new KildenException("Kilden: invalid asset name");
            var files = GetFiles(asset);
            if (files.Count == 0)
                throw new KildenException($"{asset.title} is not ready yet");
            var unsafeFile = files.Find(file => !SafeFile.IsMatch(file));
            if (unsafeFile != null)
                throw new KildenException("Kilden: invalid file name: " + unsafeFile);

            var folder = $"{TargetFolder}/{asset.id}";
            Directory.CreateDirectory(folder);
            return folder;
        }

        private static string Build(Asset asset, string folder)
        {
            AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
            if (asset.Is3D)
                return PrefabBuilder.Build(asset, folder);
            var picture = $"{folder}/{asset.files.image}";
            TextureSettings.ApplyToPicture(picture, asset.kind);
            return picture;
        }
    }
}
