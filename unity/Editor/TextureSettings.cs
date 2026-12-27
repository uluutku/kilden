using UnityEditor;
using UnityEngine;

namespace Kilden
{
    internal static class TextureSettings
    {
        private const int ColorSize = 2048;

        /// <summary>Normal and metal maps are blurry by nature and do not gain from more pixels.</summary>
        private const int DetailSize = 1024;

        public static Texture2D ApplyToColor(string path) =>
            Apply(path, TextureImporterType.Default, ColorSize, isColor: true);

        public static Texture2D ApplyToNormal(string path) =>
            Apply(path, TextureImporterType.NormalMap, DetailSize, isColor: false);

        public static Texture2D ApplyToMetal(string path) =>
            Apply(path, TextureImporterType.Default, DetailSize, isColor: false);

        public static void ApplyToPicture(string path, string kind)
        {
            var type = kind == "icon" ? TextureImporterType.Sprite : TextureImporterType.Default;
            Apply(path, type, ColorSize, isColor: true, isTiled: kind == "texture");
        }

        private static Texture2D Apply(
            string path,
            TextureImporterType type,
            int maxSize,
            bool isColor,
            bool isTiled = true
        )
        {
            if (!(AssetImporter.GetAtPath(path) is TextureImporter importer))
                return null;
            importer.textureType = type;
            if (type != TextureImporterType.NormalMap)
                importer.sRGBTexture = isColor;
            if (type == TextureImporterType.Sprite)
            {
                importer.spriteImportMode = SpriteImportMode.Single;
                importer.alphaIsTransparency = true;
            }
            importer.maxTextureSize = maxSize;
            importer.textureCompression = TextureImporterCompression.CompressedHQ;
            importer.wrapMode = isTiled ? TextureWrapMode.Repeat : TextureWrapMode.Clamp;
            importer.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
        }
    }
}
