# Veilig met AI

Veilig met AI is een open-source Chrome-extensie waarmee je documenten en tekst lokaal op persoonsgegevens nakijkt voordat je ze aan een AI-chat toevoegt. Het schild opent ook een zelfstandige werkruimte. De zoekregels, PDF-engine en Nederlandse en Engelse tekstherkenning werken op je toestel.

## Uitproberen

- **In Chrome** — Gebruik Chrome 148 of hoger. Download de ZIP van de gewenste versie, pak ze uit, open `chrome://extensions`, zet **Ontwikkelaarsmodus** aan en kies **Uitgepakte extensie laden**. Selecteer de map waarin `manifest.json` staat. Vanuit een clone kun je meteen de map `extensie` laden. [Downloads](https://github.com/stighellemans/veilig-met-ai/releases)
- **Als los HTML-bestand** — Download `PDF-anonimiseerder.html` van de release en dubbelklik erop. De HTML werkt offline en heeft geen installatie nodig. De koppeling met een AI-chat en de Namenlijst zitten in de extensie. [Zelfstandige HTML downloaden](https://github.com/stighellemans/veilig-met-ai/releases/latest/download/PDF-anonimiseerder.html)

## Van document naar concept

1. Plak tekst in een ondersteund chatvak, sleep een bestand naar de pagina of gebruik de plaatselijke bestandskiezer van de chat. Veilig met AI opent de controle in een eigen tabblad. Tekst die je zelf in het chatvak typt gaat rechtstreeks naar de website.
2. Geef de te verwijderen gegevens op. Je kunt onder meer een naam, geboortedatum, adres en extra waarden invullen. E-mailadressen, Belgische IBAN’s, telefoonnummers en Belgische rijksregisternummers hebben afzonderlijke schakelaars. Elke wijziging start de analyse opnieuw.
3. Open **Bekijken en aanpassen** om de vindplaatsen te bekijken en waar nodig vakken te tekenen. Kies **Doorvoeren** voor je wijzigingen. In de zelfstandige werkruimte kun je per document downloaden, kopiëren of een batch als ZIP bewaren.
4. Is de inhoud nagekeken, kies dan **Ja** en daarna **Invoegen**. De website kan een bijlage bij die klik al uploaden. **Skip anonimisatie** geeft de oorspronkelijke tekst, bestanden en bestandsnamen door.

De extensie ondersteunt lokale PDF-, DOCX-, PPTX- en TXT-bestanden en stilstaande afbeeldingen. De koppelingen zitten in de webversies van ChatGPT, Claude, Gemini, NotebookLM, Grok, Copilot, Perplexity, Le Chat en DeepSeek. Beschikbare invoervelden en functies hangen af van de website en het account.

## Een namenlijst gebruiken

Klik bij **Gegevens om te verwijderen** op **Namenlijst**. Plak één persoon per regel, bijvoorbeeld `Proefveer, Mira`, of plak de kolommen Voornaam en Achternaam uit een spreadsheet. Kies **Toepassen**. De lijst geldt ook in een volgende werkruimte van dezelfde browsersessie. Voor bewaren tussen browsersessies zet je **Bewaar voor volgende keer** aan. Dat gebruikt een geschikte passkey met gebruikersverificatie en PRF-ondersteuning. [Gegevens en bewaartermijnen](PRIVACY.md)

## Verder bouwen voor je organisatie

De map `extensie/` kan rechtstreeks in Chrome worden geladen. Ontwikkelaars vinden hieronder de gegevensstroom, de belangrijkste bestanden, een uitgewerkt voorbeeld van een aanpassing, de tests en het bouwcommando. Meld problemen met fictieve tekst en vermeld je browserversie en bestandstype. [Ontwikkelhandleiding](docs/ontwikkeling.md) · [Probleem melden](https://github.com/stighellemans/veilig-met-ai/issues)

## Licentie

De applicatie is beschikbaar onder **AGPL-3.0-or-later**. De meegeleverde bibliotheken en taalmodellen hebben hun eigen licenties en kennisgevingen. [Licentie van de applicatie](LICENSE) · [Bronnen en licenties van onderdelen](extensie/bron/Lees%20mij.txt)
