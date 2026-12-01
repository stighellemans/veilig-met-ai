# Ontwikkelen aan Veilig met AI

## Eerste lokale test

Clone de repository en open `chrome://extensions` in Chrome 148 of hoger. Schakel Ontwikkelaarsmodus in, klik op **Uitgepakte extensie laden** en selecteer `extensie/`. Voor deze stap heb je geen compiler, server of npm-installatie nodig. Het schild in de werkbalk opent de werkruimte. Na een codewijziging gebruik je het herlaadpijltje bij de extensie en heropen je de werkruimte. Ververs ook een reeds geopend AI-tabblad om de bijgewerkte contentscripts te laden.

Plak bijvoorbeeld ‘Zilverproef heeft het verslag nagekeken’. Vul `Zilverproef` in als extra waarde en controleer de voorvertoning. In een lokale kopie van een chat kun je vervolgens testen dat de keuze **Nee** niets overdraagt en **Ja** gevolgd door **Invoegen** de bewerkte versie teruggeeft.

## Waar loopt de inhoud langs?

1. `diensten.js` koppelt ondersteunde websites aan hun invoervelden. `chat.js` onderschept plakken, slepen en lokale bestandskeuze en houdt het oorspronkelijke pakket tijdelijk in het tabblad. `kiezer.js` verzorgt de koppeling met door de website geopende bestandskiezers.
2. De serviceworker `route.js` opent een eigen extensiepagina. In `chrome.storage.session` koppelt hij de werkruimte aan het juiste venster, document en gesprek. Hij stuurt berichten door tussen die twee uiteinden. Bestanden en zoektekst staan in het werkgeheugen van de betrokken pagina’s.
3. `controle.html`, `controle.css` en `controle.js` vormen de werkruimte. Wijzigingen in gegevens of markeringen maken een eerder goedgekeurde uitvoer ongeldig. PDF en OCR draaien met lokaal ingeladen middelen in een aparte worker.
4. `invoegen.js` controleert of de bevestiging hoort bij de huidige uitvoer. De route **Invoegen** gebruikt de bewerkte bytes. De afzonderlijke route **Skip anonimisatie** gebruikt de originele invoer. `chat.js` biedt het resultaat aan de oorspronkelijke website aan en controleert daar de ontvangst.
5. `namenlijst.js` leest een vrij tekstveld of één/twee gekopieerde naamkolommen, toont de telling en levert zoekregels voor lokale verwerking. Voor permanente bewaring regelt deze module de passkey en de versleutelde opslag. Het privacydocument beschrijft de levensduur per opslagplaats. [Privacy](../PRIVACY.md)

## Documentbewerking

| Onderdeel | Code en gedrag |
| --- | --- |
| Zoekregels | `extensie/engine/matching.js` verwerkt naamvarianten, datums, adressen en automatische detectie. `phone.js` bevat libphonenumber-js. De PDF-worker bevat dezelfde zoekregels. |
| PDF | `extensie/engine/worker.js` gebruikt MuPDF/WASM. De werkruimte zoekt in digitale tekst en in lokaal herkende beeldtekst. De PDF-route verwijdert geraakte tekens of beeldpixels, schrijft een nieuwe PDF en vergelijkt tekst, paginageometrie en gerenderde pixels. Een technisch onbetrouwbare omzetting krijgt een foutmelding. |
| Word en PowerPoint | `extensie/engine/office.js` leest het OOXML-ZIP-pakket, bewerkt ondersteunde tekstonderdelen en afbeeldingen, schrijft het resultaat en opent het pakket opnieuw om het te controleren. Het diavoorbeeld is vereenvoudigd. De Word-voorvertoning kan qua opmaak afwijken van Word. |
| Afbeeldingen en tekst | `controle.js` verzorgt het laden, voorvertonen en toepassen van beeldvakken. Beeldresultaten worden als PNG uitgevoerd. Geplakte tekst wordt een tijdelijk UTF-8-tekstbestand of keert vanuit een chat terug in het tekstvak. |
| Lokale afhankelijkheden | `engine/` bevat de WASM-binary, JavaScript en de Engelse en Nederlandse OCR-modellen. `bron/` bevat licenties en bronarchieven. Er is geen modelserver nodig. |

Open herkenningsproblemen omvatten bijvoorbeeld moeilijke handschriften, gezichten en indirecte herkenning uit de context. Een telling van nul betekent dat de actieve regels niets vonden. Bij een gescande pagina is het beeld zelf de bron. Bij digitale PDF’s blijft niet-verwijderde tekst selecteerbaar binnen de ondersteunde opmaak. Een getekend vak dat een letter raakt, verwijdert de volledige letter.

## Een eigen aanpassing doorvoeren

Voor een nieuw invoerveld op een reeds ondersteunde AI-website wijzig je de selectors van die dienst in `extensie/diensten.js`. Maak in een browsertest een klein lokaal HTML-formulier met hetzelfde zichtbare gedrag. Test de eerste plakactie, de controle met **Nee**, het invoegen na **Ja** en de ontvangst in het juiste concept. Voeg je een nieuw domein toe, werk dan ook de twee lijsten `content_scripts.matches` in het manifest bij en beoordeel welke toegang de gewijzigde extensie nodig heeft.

Wie een herkenningsregel aanpast, wijzigt `extensie/engine/matching.js` en houdt de overeenkomstige sectie in `extensie/engine/worker.js` gelijk. De zelfstandige HTML heeft haar eigen matching- en UI-scripts in `standalone/werkruimte.html`. Neem wijzigingen die beide varianten betreffen ook daar over. Gebruik positieve én negatieve voorbeelden om overmatige redactie te ontdekken.

## Bouwen en testen

Het bouwscript draait op Python 3.10 of hoger met de standaardbibliotheek. Voer de opdrachten uit vanuit de hoofdmap.

```sh
python3 tools/bouw.py
node --test tests/herkenning.test.cjs
```

De map `dist/` bevat één zelfstandig HTML-bestand en een ZIP met `manifest.json` op het hoogste niveau. De ZIP neemt uitsluitend de bestandsnamen uit de pakketlijst in het bouwscript op. De HTML-generator vult lokale WASM-, OCR- en bronarchieven in het sjabloon in. Je kunt beide uitvoerbestanden daarna offline gebruiken.

De browsertests gebruiken Python, Playwright, PyMuPDF en een Chromium-installatie met extensieondersteuning. De test voor handmatige PDF-redactie gebruikt de zojuist gebouwde HTML. De invoegtest onderschept de URL van ChatGPT en levert daar een lokaal testformulier met fictieve tekst.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install playwright pymupdf
python -m playwright install chromium
python -m unittest discover -s tests -p '*_test.py'
```

Met `CHROME_EXECUTABLE` kun je een bestaande installatie van Chrome for Testing kiezen. Updates uitbrengen doe je door de versie in `extensie/manifest.json` te verhogen, beide uitvoerbestanden te bouwen en te testen, de bijbehorende commit te taggen en de ZIP als update van het bestaande Chrome Web Store-item in te dienen. De Nederlandstalige winkeltekst staat in `winkel/beschrijving.txt`. [GitHub-releases](https://github.com/stighellemans/veilig-met-ai/releases) · [Google-documentatie over updates](https://developer.chrome.com/docs/webstore/update)

## Bijdragen

Een issue is het nuttigst met de versie, de browser, het bestandstype, de verwachte uitkomst en een fictief voorbeeld dat het gedrag herhaalt. Een pull request kan de relevante bronwijziging en de uitgevoerde controle bevatten. Houd echte leerlinglijsten, patiëntgegevens en browserprofielen op je eigen toestel.
