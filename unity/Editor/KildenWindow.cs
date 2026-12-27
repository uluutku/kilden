using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using UnityEditor;
using UnityEngine;
using UnityEngine.UIElements;

namespace Kilden
{
    /// <summary>Window > Kilden: search the library, click to import, drag into the scene.</summary>
    public class KildenWindow : EditorWindow
    {
        private const int SearchDelayMs = 250;
        private const float DragThreshold = 2;

        private readonly Dictionary<string, Texture2D> thumbnails = new Dictionary<string, Texture2D>();
        private VisualElement grid;
        private Label status;
        private string query = "";

        /// <summary>Counts searches, so that a slow answer does not replace a newer one.</summary>
        private int latestSearch;

        [MenuItem("Window/Kilden")]
        private static void Open() => GetWindow<KildenWindow>("Kilden").minSize = new Vector2(280, 260);

        private void CreateGUI()
        {
            var root = rootVisualElement;
            root.style.paddingLeft = root.style.paddingRight = root.style.paddingTop = 6;
            root.Add(CreateToolbar());

            status = new Label();
            status.style.whiteSpace = WhiteSpace.Normal;
            status.style.marginTop = status.style.marginBottom = 6;
            root.Add(status);

            var scroll = new ScrollView();
            scroll.style.flexGrow = 1;
            root.Add(scroll);
            grid = new VisualElement();
            grid.style.flexDirection = FlexDirection.Row;
            grid.style.flexWrap = Wrap.Wrap;
            scroll.Add(grid);

            root.Add(CreateSettings());
            Refresh();
        }

        private void OnDestroy()
        {
            foreach (var thumbnail in thumbnails.Values)
                DestroyImmediate(thumbnail);
        }

        private VisualElement CreateToolbar()
        {
            var toolbar = new VisualElement();
            toolbar.style.flexDirection = FlexDirection.Row;

            var search = new TextField { tooltip = "Search the library" };
            search.style.flexGrow = 1;
            var delayedSearch = search.schedule.Execute(Refresh);
            delayedSearch.Pause();
            search.RegisterValueChangedCallback(change =>
            {
                query = change.newValue;
                delayedSearch.ExecuteLater(SearchDelayMs);
            });
            toolbar.Add(search);
            toolbar.Add(new Button(Refresh) { text = "Refresh" });
            toolbar.Add(
                new Button(() => Application.OpenURL(KildenClient.StudioUrl)) { text = "Studio" }
            );
            return toolbar;
        }

        private VisualElement CreateSettings()
        {
            var settings = new Foldout { text = "Settings", value = false };

            var url = new TextField("Studio address") { value = KildenClient.StudioUrl, isDelayed = true };
            url.RegisterValueChangedCallback(change =>
            {
                KildenClient.StudioUrl = change.newValue;
                Refresh();
            });
            settings.Add(url);

            var folder = new TextField("Target folder")
            {
                value = KildenImporter.TargetFolder,
                isDelayed = true,
            };
            folder.RegisterValueChangedCallback(change =>
            {
                if (change.newValue.StartsWith("Assets/"))
                    KildenImporter.TargetFolder = change.newValue;
                else
                    folder.SetValueWithoutNotify(KildenImporter.TargetFolder);
            });
            settings.Add(folder);
            return settings;
        }

        private async void Refresh()
        {
            var search = ++latestSearch;
            try
            {
                var found = await KildenClient.SearchAsync(query);
                if (search != latestSearch)
                    return;
                grid.Clear();
                status.text =
                    found.items.Length == 0
                        ? "Nothing found. You can make it in the studio."
                        : $"{found.total} assets. Click to import, then drag into the scene.";
                foreach (var asset in found.items)
                    grid.Add(CreateCard(asset));
            }
            catch (Exception exception)
            {
                if (search != latestSearch)
                    return;
                grid.Clear();
                status.text = exception.Message;
            }
        }

        private VisualElement CreateCard(Asset asset)
        {
            var card = new Button { tooltip = asset.title };
            card.style.width = 104;
            card.style.height = 128;
            card.style.paddingTop = 4;
            card.style.alignItems = Align.Center;
            card.style.justifyContent = Justify.SpaceBetween;
            card.clicked += () => Import(asset, card);
            card.RegisterCallback<PointerMoveEvent>(move => StartDrag(asset, card, move));

            var picture = new Image { scaleMode = ScaleMode.ScaleToFit };
            picture.style.width = picture.style.height = 92;
            card.Add(picture);
            ShowThumbnail(asset, picture);

            var title = new Label(asset.title);
            title.style.overflow = Overflow.Hidden;
            title.style.textOverflow = TextOverflow.Ellipsis;
            title.style.maxWidth = 96;
            card.Add(title);
            return card;
        }

        private async void Import(Asset asset, Button card)
        {
            card.SetEnabled(false);
            status.text = "Importing " + asset.title;
            try
            {
                var path = await KildenImporter.ImportAsync(asset.id);
                var imported = AssetDatabase.LoadMainAssetAtPath(path);
                Selection.activeObject = imported;
                EditorGUIUtility.PingObject(imported);
                status.text = "Imported: " + path;
            }
            catch (Exception exception)
            {
                status.text = exception.Message;
                Debug.LogException(exception);
            }
            card.SetEnabled(true);
        }

        /// <summary>An imported asset can be dragged from the window into the scene.</summary>
        private static void StartDrag(Asset asset, Button card, PointerMoveEvent move)
        {
            const int leftButton = 1;
            if ((move.pressedButtons & leftButton) == 0 || move.deltaPosition.magnitude < DragThreshold)
                return;
            var prefab = AssetDatabase.LoadMainAssetAtPath(KildenImporter.GetPrefabPath(asset));
            if (!prefab)
                return;
            card.ReleasePointer(move.pointerId);
            DragAndDrop.PrepareStartDrag();
            DragAndDrop.objectReferences = new[] { prefab };
            DragAndDrop.StartDrag(asset.title);
        }

        private async void ShowThumbnail(Asset asset, Image picture)
        {
            try
            {
                picture.image = await LoadThumbnail(asset);
            }
            catch (Exception)
            {
                // The card also works without its picture.
            }
        }

        private async Task<Texture2D> LoadThumbnail(Asset asset)
        {
            var file = string.IsNullOrEmpty(asset.files.poster) ? asset.files.image : asset.files.poster;
            if (string.IsNullOrEmpty(file))
                return null;
            var key = $"{asset.id} {asset.version}";
            if (thumbnails.TryGetValue(key, out var known) && known)
                return known;
            var content = await KildenClient.DownloadAsync(KildenClient.StudioUrl, asset, file);
            var thumbnail = new Texture2D(2, 2) { hideFlags = HideFlags.HideAndDontSave };
            thumbnail.LoadImage(content, markNonReadable: true);
            thumbnails[key] = thumbnail;
            return thumbnail;
        }
    }
}
