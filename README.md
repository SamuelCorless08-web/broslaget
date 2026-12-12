# 🌉 Stockholmskriget

Ett strategispel för kompisgäng där Stockholms innerstad är spelplanen. 42 områden, 6 kontinenter,
broar, färjor och Runtåget mellan Stadshagen och Gärdet. 2–6 spelare, och datorspelare om ni är för få.

## Spela på din egen dator (första gången)

Du behöver bara göra steg 1 en gång.

1. **Installera Node.js.** Gå till <https://nodejs.org>, ladda ner versionen som heter **LTS** och installera den
   som ett vanligt program (klicka Nästa/Fortsätt hela vägen).
2. **Öppna ett terminalfönster i mappen `broslaget`.**
   - **Mac:** Högerklicka på mappen `broslaget` i Finder → *Tjänster* → *Ny terminal vid mapp*.
     (Syns det inte: öppna programmet *Terminal*, skriv `cd ` med ett mellanslag efter, dra in mappen i fönstret och tryck Enter.)
   - **Windows:** Öppna mappen `broslaget`, klicka i adressfältet högst upp, skriv `cmd` och tryck Enter.
3. **Skriv detta och tryck Enter** (bara första gången, tar någon minut):
   ```
   npm install
   ```
4. **Starta spelet:**
   ```
   npm start
   ```
   När det står `Stockholmskriget körs!` öppnar du <http://localhost:3000> i webbläsaren.
5. Skriv ditt namn, tryck **Skapa nytt rum** och lägg till datorspelare om du vill testa själv.

För att stänga av: tryck `Ctrl + C` i terminalfönstret. Nästa gång räcker steg 2 och 4.

### Spela med kompisar
- **Samma wifi:** Kompisarna kan gå med via din dators adress i nätverket, t.ex. `http://192.168.1.23:3000/?rum=ABCD`
  (adressen hittar du i datorns nätverksinställningar). Länken i lobbyn visar `localhost`, byt ut det mot din adress.
- **Över internet:** Det kräver att spelet läggs upp på en server (Render, gratis). Det är nästa steg.

## Regler i korthet
1. **Förstärk:** I början av turen får du trupper: dina områden delat med 3 (minst 3) plus bonus för varje kontinent du äger helt.
2. **Anfall:** Välj ditt område (minst 2 trupper) och ett grannområde. Anfallaren slår upp till 3 tärningar, försvararen upp till 2.
   Högsta mot högsta, lika vinner försvararen. *Blitz* slår tills någon vinner.
3. **Förflytta:** En gång per tur, mellan två av dina områden som hänger ihop.
4. **Kort:** Erövrar du minst ett område under turen får du ett kort (🌉 Bro, ⛴️ Färja, 🚆 Tåg eller ⭐ Joker).
   Tre lika eller tre olika ger 4, 6, 8, 10, 12, 15 trupper och sedan 5 fler varje gång. Med 5 kort måste du byta.
   Slår du ut en spelare tar du hens kort.
5. **Turtimer:** Värden väljer tid per tur i lobbyn. Tar tiden slut placeras trupperna automatiskt och turen går vidare.
6. **Vinst:** Den som äger hela Stockholm vinner.

| Kontinent | Områden | Bonus |
|---|---|---|
| City & Gamla stan (Riddarholmen inkl. Helgeandsholmen) | 9 | +5 |
| Södermalm (med Långholmen, Reimersholme) | 10 | +6 |
| Kungsholmen (med Essingeöarna) | 8 | +5 |
| Östermalm | 6 | +4 |
| Vasastan | 5 | +3 |
| Djurgården | 4 | +2 |

## För den som kodar
- `server/game.js` – alla regler (ren logik). `server/index.js` – rum och nätverk (Express + Socket.IO).
- `public/` – webbsidan (ingen byggprocess). `shared/map.js` – kartan, delas av server och webbsida.
- `npm test` – spelar 200 partier med datorspelare och ett parti över nätverket.
- Kartformerna kommer från Stockholms stads öppna data (CC0) via
  [krasch/stockholm-stadsdelar](https://github.com/krasch/stockholm-stadsdelar). Verktygen som delar upp kartan finns i `skiss/verktyg/`.
- Rummen sparas bara i minnet, så om servern startas om försvinner pågående partier.
