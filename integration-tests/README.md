# Entegrasyon testleri

Strateji: [../docs/19-test-stratejisi.md](../docs/19-test-stratejisi.md). Çalıştırıcı Vitest (`vitest.config.ts` içindeki `contract`, `core`, `api`, `race` projeleri); komut `bun run test:integration`.

| Klasör      | Ne                                                                                                 | Hedef            |
| ----------- | -------------------------------------------------------------------------------------------------- | ---------------- |
| `api/`      | Hono uygulaması sunucusuz (`app.request()`), kaynak başına (`__tests__/<kaynak>.test.ts`)          | D1 **ve** SQLite |
| `core/`     | HTTP'siz servis mantığı: içerik, revizyon, taksonomi, medya, hook sırası, önbellek etiketi         | D1 **ve** SQLite |
| `race/`     | Eşzamanlı çağrılar: aynı slug, aynı `Idempotency-Key`, `If-Match` çakışması — tam bir kazanan      | D1 **ve** SQLite |
| `contract/` | Platform portları (`@wa/platform`), eklenti hook'ları, blok şemaları için ortak sözleşme paketleri | Vitest (Node)    |
| `helpers/`  | Hedef seçici, geçici DB, tohum yardımcıları                                                        |                  |

## Çift hedef

Her `core`, `api` ve `race` testi `describeEachTarget()` ile yazılır; aynı gövde iki hedefte koşar:

```ts
import { describeEachTarget } from "../../helpers"

await describeEachTarget("içerik servisi", (open) => {
  it("taslağı yayına alır", async () => {
    const db = await open() // her çağrıda taze, boş veritabanı
    // …
  })
})
```

- `sqlite`: `node:sqlite`, tmp altında geçici dosya; ek bağımlılık yok.
- `d1`: Miniflare'in yerel D1'i. `miniflare` kurulu değilse bu hedefin testleri **atlanır** (kırılmaz); kurmak için `bun add -d miniflare`.
- Seçim: `WA_TEST_TARGETS=sqlite` (yalnız SQLite), `WA_TEST_TARGETS=d1`, varsayılan ikisi.
- Veritabanı hiçbir zaman taklit edilmez. Tohum veri `helpers/fixtures.ts` üzerinden girer, testte ham `INSERT` yazılmaz.

Birim testleri burada değil, test ettikleri dosyanın yanındadır (`*.test.ts`). Bir eklentinin (`plugins/*`) kendi entegrasyon testleri o eklentinin `integration-tests/` klasöründedir.
