<p align="center"><img src="docs/images/building.webp" alt="Kilden'in Bina sayfası: stil, tür, çatı ve boy seçimleriyle bir kulübe" width="100%"></p>

# Kilden

[English](README.md) · **Türkçe**

**Kendi ekran kartında çalışan oyun asseti stüdyosu.** Ne istediğini yaz ya da bir resim bırak; oyuna hazır 3D model, iskeletli karakter, ikon ya da doku çıksın. Hepsi aranabilir bir kütüphanede birikir. Bulut servisi yok, kredi yok, API anahtarı yok.

_Adı "kil'den" diye okunur: çamurdan yapılmış. İskandinav dillerinde de "kaynak" demek._

## Kurulum

[SETUP-PROMPT.md](SETUP-PROMPT.md) dosyasını Claude Code'a ver ve "bunu uygula" yaz. Elle kurmak istersen:

```bash
git clone https://github.com/uluutku/kilden.git
cd kilden
npm install
npm run setup    # ComfyUI, Blender ve modeller: yaklaşık 27 GB, yarıda kalırsa kaldığı yerden sürer
npm start        # http://localhost:4870
```

|                |                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------- |
| Ekran kartı    | NVIDIA, 12 GB ve üstü. AMD için hazırlık var ama **denenmedi**, bkz. [docs/AMD.md](docs/AMD.md) |
| Bellek ve disk | 32 GB RAM önerilir, 45 GB boş yer                                                               |
| Sistem         | Windows 11'de denendi. Kurulum betiği Linux'u da destekler ama denenmedi                        |
| Yazılım        | Node 22.18 ve üstü, Git, ayrıca Claude Code (abonelikle) ya da OpenAI uyumlu bir yerel model    |

## Neler üretir

- **Altı tür:** eşya, bina, iskeletli karakter, şeffaf zeminli ikon, döşenebilir doku ve görsel.
- **Beş stil:** masalsı, low poly, gerçekçi, kil ve bilimkurgu. Stilsiz de olur, kendi stilini de ekleyebilirsin.
- **Yazıdan ya da resimden:** çizimi veya fotoğrafı modele çevir, başka stilde yeniden çizdir ya da stil örneği olarak kullan.
- **Fotoğraftan karakter:** bir kişinin bir ile sekiz arası fotoğrafını ekle, kıyafetini yaz, tasarımlardan birini seç. Aynı kişiyi sonra başka kıyafetle de yapabilirsin.
- **Hareketli karakterler:** bekleme, yürüme, koşma, el sallama, zıplama, kullanma ve yerden alma.

<img src="docs/images/person.webp" alt="Bir kişinin fotoğraflarını da alan Karakter sayfası" width="100%">

## Ne kolaylık sağlar

- **Önce tasarım:** birkaç çizimi karşılaştır, yalnızca iyi olanı 3D yap.
- **Gerçek ölçüler:** boyu bir insanın yanında ayarla, bütün modelleri boy sırasında yan yana gör. Kapıdan büyük kanepe hemen belli olur.
- **Kendini onarır:** Claude biten modeli tasarımıyla karşılaştırır. Bozuk olan yeniden üretilir ya da basit şekillerden baştan kurulur, en iyi deneme kalır.
- **Kullanışlı kütüphane:** arama, etiketler, favoriler, üstüne gelince dönen önizlemeler. Silme geri alınabilir.
- **Türkçe ve İngilizce** arayüz.

<img src="docs/images/lineup.webp" alt="Gerçek ölçüleriyle yan yana modeller" width="100%">

## Başka programlardan kullanmak

- **Yapay zekâ ajanları:** `claude mcp add --scope user kilden -- node <KILDEN>/server/mcp.ts`. Ajan kütüphanede arar, eksik olanı üretir, sonuca bakar ve projene kopyalar.
- **Unity 2022.3 ve üstü:** Window > Kilden. Tek tıkla malzemesi, çarpışması ve Animator'ı hazır prefab gelir; URP ve Built-in desteklenir.
- **Diğer motorlar:** GLB, FBX ve dokuları indir.

Ayrıntılar: [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md)

## Nasıl çalışır

```mermaid
flowchart LR
  A[Tarif] -->|Claude ya da yerel model| B[Ayrıntılı tarif]
  B -->|Qwen-Image 2.1| C[Tasarım]
  F[Resim] --> C
  C -->|BiRefNet, Pixal3D| D[Ham model]
  D -->|Blender| E[Oyuna hazır FBX ve GLB]
  E -->|Bozuksa| H[Onarım] --> E
  E -->|Karakterse| G[İskelet ve 7 hareket]
```

Blender görünmeyen yüzeyleri ve kopuk parçaları siler, tabanı sıfıra oturtur, boyu metreye getirir ve dokuları hazırlar. Bir eşya, 12 GB'lık RTX 4070 Ti'de beş altı dakika sürer.

## Gizlilik

Resimler ve modeller kendi bilgisayarında üretilir. Tarif yazarı Claude ise yazdığın tarif Claude'a gider; otomatik onarım açıksa tasarım ve biten modelin görüntüsü de gider. Kişi fotoğrafları gönderilmez. Tarif yazarı yerel model ise bilgisayarından hiçbir şey çıkmaz.

## Belgeler

Belgeler İngilizce.

|                                          |                                                 |
| ---------------------------------------- | ----------------------------------------------- |
| [İyi tarif yazmak](docs/PROMPT-GUIDE.md) | Temiz model almanın yolları                     |
| [Bağlantılar](docs/INTEGRATIONS.md)      | Claude, Cursor, Codex, Unity, HTTP              |
| [Sorun giderme](docs/TROUBLESHOOTING.md) | Bir şey çalışmadığında                          |
| [AMD kartlar](docs/AMD.md)               | NVIDIA olmadan çalıştırmak hakkında bilinenler  |
| [Mimari](docs/ARCHITECTURE.md)           | Kodun düzeni                                    |
| [Katkı](CONTRIBUTING.md)                 | Geliştirme göndermek ve almak                   |
| [Ajan rehberi](AGENTS.md)                | Kilden'i kullanan ya da değiştiren ajanlar için |

## Teşekkür ve lisans

Kod ve [examples](examples) klasöründeki assetler [MIT lisanslı](LICENSE). İskelet ve hareketler [KayKit](https://kaylousberg.com) (CC0). Arayüz efektleri [libraries.dev](https://libraries.dev) (MIT). Üretim [ComfyUI](https://github.com/Comfy-Org/ComfyUI) ve [Blender](https://www.blender.org) ile yapılır. Modeller Hugging Face'ten kendi lisanslarıyla iner; ürettiklerini satacaksan önce onlara bak.
