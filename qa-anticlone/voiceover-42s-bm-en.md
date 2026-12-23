# Skrip Suara Latar (Voiceover) 42 Saat — BM (DBP) & BI

Sumber angka tunggal: `standard` (`$3` input / `$15` output per 1M token), langganan `$29.00/bln`, `0%` *cache hit*, `4 jam × $35/jam = $140.00`.

| Metrik Asas | USD (0% *cache*) | USD (60% *cache*) | MYR (`RM 4.48`, 0% *cache*) | MYR (`RM 4.48`, 60% *cache*) |
|---|---:|---:|---:|---:|
| Langganan / bln | `$29.00` | `$29.00` | `RM 129.92` | `RM 129.92` |
| Fasa 1 — UI MVP (`3/12` lulus) | `$1.20` | `$0.88` | `RM 5.38` | `RM 3.92` |
| Fasa 1–3 — Token (`10/12` lulus) | `$15.60` (`13.0×`) | `$11.39` (`13.0×`, jimat `$4.21`) | `RM 69.89` (`13.0×`) | `RM 51.02` (`13.0×`, jimat `RM 18.87`) |
| Jumlah Penuh (+ `4 jam` dev) | `$155.60` (`5.4 bln`) | `$151.39` (`5.2 bln`) | `RM 697.09` (`5.4 bln`) | `RM 678.22` (`5.2 bln`) |

> Panduan rakaman: sasarkan ±130–145 patah perkataan seminit (~7–8 patah perkataan bagi `0–3s`). Gantikan angka tepat jika parameter kalkulator ditukar — gunakan eksport JSON/CSV v2 sebagai rujukan akhir.

---

## 0–3s · Hook (Pilih Satu Varian A / B / C)

### Varian A — Kontras Harga (`HOOK-A`)
- **BM**: "Klon aplikasi `$29` sebulan guna `$1.20`? Jom uji." *(8 patah perkataan)*
- **EN**: "Clone a `$29`/month app for `$1.20`? Let's test." *(8 words)*

### Varian B — Amaran Klon / *Dead Ends* (`HOOK-B`)
- **BM**: "Tiga per dua belas ujian lulus. `$1.20` cuma UI." *(9 patah perkataan)*
- **EN**: "Three of twelve tests passed. `$1.20` is just UI." *(9 words)*

### Varian C — Masa & Kos Sebenar (`HOOK-C`)
- **BM**: "`$1.20` jadi `$155.60` lepas empat jam pembangunan." *(7 patah perkataan)*
- **EN**: "`$1.20` became `$155.60` after four dev hours." *(7 words)*

---

## 3–9s · Dialog YOU lwn. CLAUDE (6 saat)
- **BM**:
  - **YOU**: "Klon aplikasi `$29` sebulan ini siap guna. Berapa kos?"
  - **CLAUDE**: "UI siap dengan `$1.20`. Ujian logik belum dijalankan."
- **EN**:
  - **YOU**: "Clone this `$29`/month app ready to ship. What's the cost?"
  - **CLAUDE**: "UI is done for `$1.20`. Logic tests haven't run yet."

---

## 9–17s · Graf Laluan Buntu / *Dead Ends* (8 saat)
- **BM**: "Bila diuji betul-betul, hanya tiga daripada dua belas ujian fail lulus. Paparan skrin memang hidup, tetapi pengesahan akses, bayaran dan eksport PDF terputus pada data olok-olok."
- **EN**: "When we actually test it, only three of twelve file tests pass. The screens render, yet auth, billing, and PDF exports hit dead ends on mock data."

---

## 17–26s · Metrik Kos & Pengganda (9 saat)
- **BM**: "Baiki laluan buntu dan kukuhkan keselamatan menaikkan kos token daripada `$1.20` kepada `$15.60` — tiga belas kali ganda untuk sepuluh per dua belas ujian. Tambah empat jam kerja pembangun, jumlah sebenar mencecah `$155.60`, setara lima perpuluhan empat bulan langganan."
- **EN**: "Fixing dead ends and hardening security pushes token spend from `$1.20` to `$15.60` — thirteen times higher for ten of twelve tests passing. Add four developer hours and the real total hits `$155.60`, equal to five-point-four months of subscription."

---

## 26–35s · Arkitektur Anti-Clone / BLA (9 saat)
- **BM**: "Untuk melindungi aplikasi, jangan berharap pada obfuskasi *client-side* semata-mata — ia cuma melambatkan semakan statik. Kekalkan logik harga dan formula di pelayan, sahkan sesi, dan kuatkuasakan had kadar."
- **EN**: "To defend your app, don't rely on client-side obfuscation alone — it only slows static inspection. Keep core pricing logic on the server, verify every session, and enforce rate limits."

---

## 35–42s · CTA Interaktif & Penutup (7 saat)
- **BM**: "Uji angka anda sendiri guna kalkulator dan matriks Anti-Clone di pautan demo. Komen: berapa jam anda habis baiki *dead ends* AI?"
- **EN**: "Run your own numbers with the interactive calculator and Anti-Clone matrix in the demo link. Comment: how many hours have you spent fixing AI dead ends?"
