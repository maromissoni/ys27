# YS27

Web-alat za dizajn u stilu Canve, u vizualnom identitetu **YS27 (Mozaik)**.
Objave za društvene mreže, storyje, plakate, prezentacije, certifikate — sve u pregledniku.

Čisti HTML/CSS/JavaScript, bez build koraka — radi izravno na **GitHub Pages**.

## Što zna (v1)

- **Uređivač:** tekst, oblici (uklj. mozaik oblike iz identiteta), mozaik uzorci, linije i strelice, slike
- Povlačenje, promjena veličine, rotacija (Shift = koraci od 15°), pametno poravnavanje s vodilicama
- Boje (YS27 paleta + vlastite), gradijenti i slike za pozadinu, 20 fontova (Unbounded, Raleway, Lato…)
- Tekst: font, veličina, debljina, kurziv, podcrtano, poravnanje, razmak slova, prored, obrub, pozadina teksta
- Slike: svjetlina, kontrast, zasićenost, zamućenje, crno-bijelo, sepija; **okviri** (klikni okvir, pa sliku)
- Prozirnost, sjena, zrcaljenje, zaključavanje, grupiranje, poravnaj/raspodijeli, slojevi (povuci za redoslijed)
- Poništi/ponovi, kopiraj/zalijepi, dupliciraj, lijepljenje slika iz međuspremnika, drag & drop
- **Predlošci** u YS27 stilu i 16 gotovih formata + prilagođena veličina
- **Više stranica**, način **prezentacije** (cijeli zaslon, strelice)
- **Promjena veličine** dizajna (s prilagodbom sadržaja ili kao kopija)
- **Preuzimanje:** PNG (i proziran), JPG, PDF (više stranica), SVG, YS27 datoteka (.json) za uvoz
- **Brendovi:** stvori koliko god brendova želiš — svaki ima **palete boja**, **fontove** (naslov, podnaslov, tijelo + prijenos vlastitih .ttf/.otf/.woff/.woff2), **logotipe** i **elemente** (prijenos grafika ili "Spremi odabir kao element" iz uređivača). Aktivni brend puni birače boja, popis fontova i panel Brend u uređivaču.
- **Projekti (kampanje):** svi dizajni kampanje na jednom mjestu, **brief** (cilj, poruka, publika, kanali, datumi), povezani **brend**, zajednički **resursi**, **tim** (poziv po e-mailu), **status** po dizajnu (Skica → Na pregledu → Odobreno → Objavljeno), **kalendar objava** (povuci za promjenu datuma), **Verzije** (isti dizajn u drugim formatima), **paketi kampanja** (Regrutacija, Najava događaja, Forum) i **izvoz cijele kampanje** u ZIP s planom objava (CSV)
- **Računi s korisničkim imenom** (bez e-maila i potvrda) ili rad bez računa (sprema u preglednik). Stariji računi se i dalje prijavljuju e-mailom.
- **Administracija** (kartica *Admin*, samo za administratore): pregled korisnika, nova lozinka za korisnika, dodjela/uklanjanje admin prava, brisanje računa, pregled i uređivanje svih kampanja. Prvi račun registriran s korisničkim imenom `missonimaro` automatski postaje administrator.

### Prečaci
| Tipka | Radnja |
|---|---|
| Ctrl+Z / Ctrl+Y | Poništi / ponovi |
| Ctrl+C / Ctrl+V / Ctrl+X | Kopiraj / zalijepi / izreži |
| Ctrl+D | Dupliciraj |
| Ctrl+G / Ctrl+Shift+G | Grupiraj / razgrupiraj |
| Ctrl+A | Odaberi sve |
| Del | Obriši |
| Strelice (Shift ×10) | Pomakni |
| Ctrl + kotačić, Ctrl+0 | Zoom, prilagodi |
| T | Dodaj tekst |
| Ctrl+S | Spremi |

## Objava na GitHub Pages

1. U repozitoriju: **Settings → Pages**
2. *Source:* **Deploy from a branch**, *Branch:* `main`, mapa `/ (root)` → **Save**
3. Za minutu je stranica na `https://<korisnik>.github.io/ys27/`

> Lokalno ne otvaraj `index.html` dvoklikom (file://) — pokreni mali server, npr. `npx serve .` ili `python3 -m http.server`.

## Računi i spremanje u oblak (Supabase, besplatno)

Bez ovog koraka YS27 radi u **lokalnom načinu** (dizajni ostaju u pregledniku).

1. Napravi besplatan projekt na [supabase.com](https://supabase.com).
2. **SQL Editor → New query** → zalijepi sadržaj `supabase/schema.sql` → **Run**.
   (Stvara tablice `designs` i `brands` sa zaštitom da svatko vidi samo svoje, i spremnik `uploads` za slike, logotipe i fontove.)
   Ako si skriptu već pokrenuo prije, samo je pokreni ponovno — sigurno je.
3. **Authentication → URL Configuration:** kao *Site URL* upiši adresu svoje GitHub Pages stranice.
4. **Project Settings → API:** kopiraj *Project URL* i *anon public* ključ u `js/config.js`:
   ```js
   SUPABASE_URL: 'https://xxxx.supabase.co',
   SUPABASE_ANON_KEY: 'eyJ...'
   ```
   *anon* ključ smije biti javan. **Nikad** ne stavljaj `service_role` ključ u kod.
5. Commitaj i gotovo — na početnoj stranici radi registracija i prijava.
6. **Authentication → Sign In / Providers:** isključi **Confirm email** (računi koriste korisnička imena, e-mailovi se ne šalju).

## Struktura

```
index.html            sve tri stranice (prijava, početna, uređivač)
css/style.css         izgled (boje i fontovi identiteta su na vrhu kao CSS varijable)
js/config.js          Supabase postavke
js/brand.js           boje, fontovi, formati, oblici i mozaik generator
js/templates.js       predlošci — ovdje dodaješ nove
js/store.js           spremanje (Supabase ili IndexedDB)
js/brands.js          brendovi: palete, fontovi, logotipi, elementi
js/projects.js        projekti/kampanje: brief, tim, kalendar, verzije, ZIP izvoz
js/admin.js           administracija korisnika i kampanja
js/editor.js          uređivač (Fabric.js)
js/app.js             prijava, početna, usmjeravanje
js/vendor/            Fabric.js, jsPDF, JSZip, supabase-js (lokalne kopije)
fonts/, css/fonts.css fontovi identiteta (Unbounded, Raleway, Lato)
assets/               logo (zamijeni logo.svg / logo-white.svg pravim logom)
supabase/schema.sql   baza za oblak (cijela, za novi projekt)
supabase/migracija-korisnicka-imena.sql  jednokratna nadogradnja starije baze
```

## Kako dodati nešto kasnije

- **Novi predložak:** u `js/templates.js` dodaj objekt u `TEMPLATES` (pogledaj postojeće).
- **Nova boja ili font:** `js/brand.js` → `COLORS`, `FONTS`.
- **Novi format:** `js/brand.js` → `SIZES`.
- **Novi paket kampanje:** `js/templates.js` → `CAMPAIGNS`.
- **Novi oblik:** `js/brand.js` → `SHAPES` (SVG path u kutiji 100×100).

Biblioteke (u `js/vendor/`): [Fabric.js 5](http://fabricjs.com), [jsPDF](https://github.com/parallax/jsPDF), [supabase-js](https://github.com/supabase/supabase-js).
