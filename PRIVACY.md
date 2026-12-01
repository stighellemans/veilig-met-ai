# Privacy bij Veilig met AI

Dit document beschrijft versie 2.3.1 van de Chrome-extensie en de bijbehorende zelfstandige HTML.

## Tijdens het nakijken

Veilig met AI leest de tekst, bestanden en bestandsnamen die je zelf toevoegt, de zoekgegevens die je invult en je markeringen. De herkenning, OCR, voorvertoning en documentbewerking gebeuren lokaal. De uitgever ontvangt deze gegevens niet. De tool bevat geen analytics, advertenties of tracking.

Bij gebruik vanuit een AI-website houdt het oorspronkelijke tabblad de gekozen invoer tijdelijk vast tot de overdracht of het sluiten van de koppeling. Documenten en uitvoer staan tijdens de bewerking in het werkgeheugen. Technische verwijzingen naar het juiste tabblad en document staan in de sessieopslag van de extensie. Ingevulde zoekvelden kunnen na invoegen voor hetzelfde gesprek beschikbaar blijven. De gekozen detectie- en bestandsnaaminstellingen worden lokaal in het browserprofiel bewaard.

## De Namenlijst in de extensie

Na **Toepassen** staat de lijst standaard in de sessieopslag van de extensie. Je kunt haar in een andere werkruimte binnen dezelfde browsersessie opnieuw gebruiken. Het sluiten van één tabblad of leegmaken van één werkruimte wist die sessielijst niet.

**Bewaar voor volgende keer** is een uitdrukkelijke keuze. De extensie leidt via de PRF-functie van een geschikte passkey een sleutel af en versleutelt de lijst met AES-GCM. Het versleutelde pakket, de identificatie van de passkey, de salt en de IV staan in de lokale opslag van de extensie. Na ontgrendeling is de lijst tijdens die browsersessie leesbaar voor de werkruimte. Een gebruiker van hetzelfde ontgrendelde browserprofiel kan haar opnieuw openen. De extensie synchroniseert de lijst niet met een account of server. Je passkeybeheerder bepaalt zelf waar de passkey beschikbaar is.

Om de bewaarde lijst te verwijderen, open je de Namenlijst, maak je het veld leeg en kies je **Toepassen**. Om alleen naar sessiegebruik terug te keren, schakel je **Bewaar voor volgende keer** uit en kies je **Toepassen**. Gedownloade documenten, klembordgeschiedenis en eventuele systeem- of profielback-ups hebben hun eigen bewaartermijn.

## Delen

**Invoegen** draagt het gecontroleerde resultaat over aan de gekozen website. Bijlagen kunnen vanaf dat moment al worden geüpload. **Skip anonimisatie** draagt de oorspronkelijke tekst en bestanden over, met de oorspronkelijke bestandsnamen. Gewoon typen in een chat valt onder de website zelf. Ontvangen gegevens vallen onder het beleid van die dienst. Kijk ook de resterende context en beelden na.

**Feedback** opent je e-mailprogramma met het contactadres van de uitgever. Je bepaalt zelf wat je in het bericht opneemt. **Bouw verder voor je organisatie** opent de publieke GitHub-repository. Beide links versturen geen werkdocumenten of namenlijst.

Vragen over privacy kun je sturen naar stighellemans@gmail.com. Gebruik bij een foutmelding een fictief voorbeeld. [Publieke broncode](https://github.com/stighellemans/veilig-met-ai)
