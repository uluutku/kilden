using System;
using System.Net.Http;
using System.Threading.Tasks;
using UnityEditor;
using UnityEngine;

namespace Kilden
{
    [Serializable]
    public class AssetFiles
    {
        public string fbx;
        public string rigFbx;
        public string color;
        public string normal;
        public string metal;
        public string image;
        public string poster;
    }

    /// <summary>Measurements in meters.</summary>
    [Serializable]
    public class AssetStats
    {
        public float height;
        public float depth;
    }

    /// <summary>One asset as the studio describes it. The field names match its JSON.</summary>
    [Serializable]
    public class Asset
    {
        public string id;
        public string title;
        public string kind;
        public string[] tags;
        public AssetFiles files;
        public AssetStats stats;
        public bool rigged;
        public bool matte;
        public int version;

        public bool Is3D => !string.IsNullOrEmpty(ModelFile);

        /// <summary>The model with a skeleton when there is one.</summary>
        public string ModelFile => string.IsNullOrEmpty(files.rigFbx) ? files.fbx : files.rigFbx;
    }

    [Serializable]
    public class AssetList
    {
        public int total;
        public Asset[] items;
    }

    /// <summary>Talks to the HTTP API of the studio.</summary>
    public static class KildenClient
    {
        private const string UrlKey = "Kilden.StudioUrl";
        private const string DefaultUrl = "http://127.0.0.1:4870";
        private const int SearchLimit = 200;

        private static readonly HttpClient Http = new HttpClient { Timeout = TimeSpan.FromSeconds(60) };

        /// <summary>Unity allows reading this on the main thread only.</summary>
        public static string StudioUrl
        {
            get => EditorPrefs.GetString(UrlKey, DefaultUrl);
            set => EditorPrefs.SetString(UrlKey, value.TrimEnd('/'));
        }

        public static Task<AssetList> SearchAsync(string query) =>
            GetJsonAsync<AssetList>(
                StudioUrl,
                $"/api/assets?status=ready&limit={SearchLimit}&q={Uri.EscapeDataString(query ?? "")}"
            );

        public static Task<Asset> GetAssetAsync(string studioUrl, string id) =>
            GetJsonAsync<Asset>(studioUrl, "/api/assets/" + Uri.EscapeDataString(id));

        public static Task<byte[]> DownloadAsync(string studioUrl, Asset asset, string file) =>
            Http.GetByteArrayAsync(
                $"{studioUrl}/files/{asset.id}/{Uri.EscapeDataString(file)}?v={asset.version}"
            );

        private static async Task<T> GetJsonAsync<T>(string studioUrl, string path)
        {
            HttpResponseMessage response;
            try
            {
                response = await Http.GetAsync(studioUrl + path).ConfigureAwait(false);
            }
            catch (HttpRequestException exception)
            {
                throw new KildenException(
                    $"Kilden is not running. Open the studio and try again. ({studioUrl})",
                    exception
                );
            }
            using (response)
            {
                var text = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                if (!response.IsSuccessStatusCode)
                    throw new KildenException("Kilden: " + text);
                return JsonUtility.FromJson<T>(text);
            }
        }
    }

    public class KildenException : Exception
    {
        public KildenException(string message, Exception inner = null)
            : base(message, inner) { }
    }
}
