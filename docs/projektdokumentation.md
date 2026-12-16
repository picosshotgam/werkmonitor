# WerkMonitor: Projektdokumentation

**Überwachung von Krankenhausgeräten durch Übersetzung der eigenen Datenschnittstelle jedes Geräts**

![Screenshot 1: Übersicht mit einem aktiven Alarm](images/overview.png)

*Screenshot 1: Übersicht mit einem aktiven Alarm*

---

## Inhalt

1. [Einleitung](#1-einleitung)
2. [Projektplanung](#2-projektplanung)
3. [Analysephase](#3-analysephase)
4. [Entwurfsphase](#4-entwurfsphase)
5. [Implementierung: die Übersetzungsschicht](#5-implementierung-die-übersetzungsschicht)
6. [Qualitätssicherung](#6-qualitätssicherung)
7. [Fazit und Ausblick](#7-fazit-und-ausblick)
8. [Quellen: Herstellerdokumentation](#8-quellen-herstellerdokumentation)

---

## 1. Einleitung

### 1.1 Ausgangssituation

Krankenhäuser lagern Blut, Impfstoffe und Neugeborene in Geräten, die einen engen Temperaturbereich einhalten müssen. Jedes Gerät hat einen eigenen Alarm, aber nur **direkt am Gerät**. Steht niemand daneben, kann ein zu warmer Blutkühlschrank stundenlang unbemerkt bleiben.

Die Geräte *können* ihre Daten melden, aber jeder Hersteller macht es anders: Register, serielle Telegramme, Textzeilen. Ein gemeinsames Format gibt es nicht.

### 1.2 Projektziel

Ein System, das:

- **jedes Gerät über seine eigene, echte Schnittstelle ausliest** und in ein gemeinsames Format übersetzt,
- die Werte mit den **Alarmgrenzen aus den Herstellerhandbüchern** vergleicht,
- alles live auf einem Dashboard zeigt und das Personal alarmiert, wenn eine Grenze verletzt wird.

### 1.3 Projektabgrenzung

| Gerät | ID | Verwendete echte Schnittstelle |
|---|---|---|
| Blutkühlschrank (Thermo Scientific TSX) | `BBR-001` | Modbus TCP *(eigener Entwurf: das echte Gerät hat nur Alarmkontakte)* |
| Ultratiefkühlschrank (Thermo Scientific TSX) | `ULT-001` | **Modbus ASCII** über die serielle Schnittstelle, nach der Registertabelle des Handbuchs |
| Inkubator für Neugeborene (GE Giraffe OmniBed) | `NICU-001` | **RS-232-Textzeile**, nach dem Servicehandbuch |

Die Geräte werden **simuliert**, aber die Simulatoren sprechen genau die Formate aus den echten Handbüchern. Es werden **keine Patientendaten** gespeichert.

---

## 2. Projektplanung

### 2.1 Projektphasen

| Phase | Ergebnis |
|---|---|
| Analyse | Anforderungen, Auswahl der Geräte, Handbücher gesammelt |
| Entwurf | Architektur, Datenbank, Alarmlogik, Übersetzung je Gerät |
| Implementierung | Simulatoren und Gateways (Python), Backend (Java), Dashboard (React) |
| Qualitätssicherung | 98 automatisierte Tests, End-to-End-Alarmtests |
| Dokumentation | Dieses Dokument, README, Architektur- und Entscheidungsdokumente |

### 2.2 Werkzeuge und Technologien

| Bereich | Technologie |
|---|---|
| Übersetzung (Gateways, Simulatoren) | Python 3.14, pymodbus, selbst geschriebene Modbus-ASCII- und RS-232-Parser |
| Backend | Java 17, Spring Boot 4.2, Spring Security, Flyway |
| Datenbank | PostgreSQL 18 |
| Dashboard | React 19, TypeScript, Vite, Server-Sent Events |
| Tests | JUnit 5, Mockito, Spring MockMvc, Vitest, Python unittest |

---

## 3. Analysephase

### 3.1 Das Kernproblem

![Abbildung 1: Kontextdiagramm](diagrams/1-context.png)

*Abbildung 1: Kontextdiagramm: drei Geräte, drei Datenformate*

Jedes Gerät spricht ein anderes Datenformat. Das Backend soll keines davon kennen müssen, deshalb liegt eine **Übersetzungsschicht** dazwischen.

### 3.2 Anforderungen

**Muss**
- Jedes Gerät über seine echte Schnittstelle auslesen und in benannte Werte mit Einheiten übersetzen
- Alarmgrenzen aus den Herstellerhandbüchern (jede Zahl mit Seitenangabe)
- Live-Dashboard; Alarme, die sich selbst öffnen, melden, eskalieren und schließen
- Anmeldung mit Rollen; jede Aktion wird protokolliert

**Darf nicht**
- Patientendaten speichern (die Inkubator-Zeile enthält SpO2 und Puls: sie werden verworfen)
- Werte erfinden, die die echte Schnittstelle nicht liefert

### 3.3 Wer das System nutzt

Jede Rolle kann alles, was die Rolle darüber kann, und mehr (die hohlen Pfeile bedeuten „ist eine Art von“).

![Abbildung 2: UML-Anwendungsfalldiagramm](diagrams/2-use-case.png)

*Abbildung 2: UML-Anwendungsfalldiagramm*

---

## 4. Entwurfsphase

### 4.1 Architektur

![Abbildung 3: Komponentendiagramm](diagrams/3-architecture.png)

*Abbildung 3: Komponentendiagramm (Systemarchitektur)*

**Grundidee:** Jedes Gerät behält seine eigene Schnittstelle. Ein kleines Gateway je Schnittstelle übersetzt sie in **ein JSON-Format** mit Namen und Einheiten. Das Backend sieht nie ein Register oder ein Telegramm. Für einen neuen Gerätetyp genügt ein neues Gateway.

### 4.2 Das gemeinsame Format

Egal was das Gerät sendet, das Backend erhält immer dieselbe Form:

```json
{
  "sequenceNumber": 1765836000123,
  "measurements": {
    "chamberTemperature": { "value": -80, "unit": "°C" },
    "doorOpen":           { "value": false },
    "powerSource":        { "value": "MAINS" }
  }
}
```

### 4.3 Der Weg eines Messwerts

![Abbildung 4: UML-Sequenzdiagramm](diagrams/4-sequence.png)

*Abbildung 4: UML-Sequenzdiagramm: der Weg eines Messwerts*

### 4.4 Live-Daten: wie oft und wie schnell

Das System überwacht die Geräte **live**, rund um die Uhr. Alle paar Sekunden kommt ein neuer Messwert:

| Gerät | Neuer Messwert alle | Wer ihn auslöst |
|---|---|---|
| Blutkühlschrank | **5 s** | das Gateway fragt das Gerät ab |
| Ultratiefkühlschrank | **2 s** | das Gateway fragt das Gerät ab |
| Inkubator | **2 s** | das Gerät sendet seine Zeile selbst |

Jeder Messwert durchläuft sofort dieselben Schritte:

1. Das Gateway übersetzt ihn und sendet ihn an das Backend.
2. Das Backend speichert ihn und prüft sofort jede Alarmregel.
3. Das Backend **schiebt** ihn über eine Live-Verbindung (Server-Sent Events) an jedes offene Dashboard. Niemand muss neu laden.
4. Karte, Trenddiagramm und Alarmliste aktualisieren sich. Ein neuer Alarm zeigt ein Pop-up.

**Wenn keine Daten mehr kommen:** Alle 5 Sekunden prüft das Backend, wann jedes Gerät zuletzt Daten gesendet hat. Kommt zu lange nichts, öffnet es einen Alarm **„Keine Daten empfangen“**: nach **30 s** beim Blutkühlschrank, nach **12 s** beim Ultratiefkühlschrank und beim Inkubator. Ein stummes Gerät gilt als Problem, nie als „alles in Ordnung“.

**Wenn die Verbindung abbricht:** Das Dashboard verbindet sich selbst neu und lädt den aktuellen Stand.

### 4.5 Der Lebenszyklus eines Alarms

Echte Alarmsysteme vermeiden „Alarmmüdigkeit“: Ein Alarm darf bei einem einzelnen schlechten Wert nicht an- und ausflackern. Jede Regel hat deshalb eine **Alarmverzögerung**, ein **Totband** und eine **Rückstellverzögerung**.

![Abbildung 5: UML-Zustandsdiagramm](diagrams/5-alarm-states.png)

*Abbildung 5: UML-Zustandsdiagramm: der Lebenszyklus eines Alarms*

### 4.6 Datenbank

![Abbildung 6: Entity-Relationship-Diagramm](diagrams/6-database.png)

*Abbildung 6: Entity-Relationship-Diagramm (Haupttabellen)*

Benutzer, Audit-Log und Benachrichtigungskontakte sind eigene Tabellen ohne Verbindung zu den Geräten. Messwerte werden als **JSONB** gespeichert, ein neues Gerät mit neuen Werten braucht also keine Datenbankänderung. Die Alarmhistorie wird **nur ergänzt**: nichts wird überschrieben.

---

## 5. Implementierung: die Übersetzungsschicht

Das ist das Herzstück des Projekts. Jedes Gateway macht aus Rohdaten des Geräts benannte Werte.

![Animation: Rohdaten des Geräts werden in benannte Werte übersetzt](images/translation.gif)

*Animation: die echten Beispieldaten jedes Geräts und was das Gateway daraus macht*

### 5.1 Blutkühlschrank: Modbus TCP

Der Kühlschrank hält seine Werte in nummerierten **Registern** (Zahlen) und **Coils** (Ein/Aus-Schalter). Das Gateway liest sie alle 5 Sekunden.

| Rohdaten | Bedeutung | Übersetzt in |
|---|---|---|
| Register 0 = `41` | Temperatur in Zehntelgrad | `internalTemperature: 4,1 °C` |
| Coil 0 = `1` | Türschalter | `doorStatus: OPEN` |
| Coil 2 = `0` | kein Netzstrom | `powerSource: BATTERY` |

![Screenshot 2: Blutkühlschrank mit aktivem Temperaturalarm](images/fridge.png)

*Screenshot 2: Blutkühlschrank mit aktivem Temperaturalarm*

### 5.2 Ultratiefkühlschrank: Modbus ASCII (echte Schnittstelle)

Das Handbuch des Ultratiefkühlschranks (Thermo Scientific TSX, Anhang D) beschreibt ein serielles Protokoll, bei dem jede Nachricht **Hex-Text mit Prüfsumme** ist:

```
Anfrage :  : 19 03 0530 0002 AD  ⏎      "Gerät 0x19, lies 2 Register ab 0x0530"
Antwort :  : 19 03 04 FFFFFCE0 06 ⏎
                       └──┬───┘ └ Prüfsumme (LRC)
                  -800 Zehntel = -80,0 °C
```

Das Gateway:
1. baut die Anfrage und ihre Prüfsumme (**LRC** = minus die Summe aller Bytes),
2. **verwirft** jede Antwort mit falscher Prüfsumme, falschem Gerät oder kaputtem Hex,
3. dekodiert vorzeichenbehaftete 32-Bit-Zahlen, Zehntelgrad und einzelne **Alarmbits** in Namen.

| Register (Handbuchseite) | Übersetzt in |
|---|---|
| `0x500` Kammertemperatur (S. 70) | `chamberTemperature` |
| `0x530 / 0x538 / 0x53C` Sollwerte (S. 63–64) | `setpointTemperature`, `warmAlarmSetpoint`, `coldAlarmSetpoint` |
| `0x514` Alarmbits (S. 71) | `batteryStatus`, `filterStatus`, `compressorHealth`, `deviceFault` |
| `0x670` Bit 9 (S. 73) | `doorOpen` |

![Screenshot 3: Ultratiefkühlschrank, Werte über Modbus ASCII gelesen](images/freezer.png)

*Screenshot 3: Ultratiefkühlschrank, Werte über Modbus ASCII gelesen*

### 5.3 Inkubator: RS-232-Textzeile (echte Schnittstelle)

Das Servicehandbuch des Inkubators (GE Giraffe OmniBed, Anhang C) zeigt eine Textzeile, die **alle 2 Sekunden** gesendet wird:

```
HYB_1.42,36.4,OPEN,36.8,36.8,36.5,050,N,N,C,70,070,D,L,02043,0000,30,30,000,000,00
```

![Abbildung 7: Datenflussdiagramm](diagrams/7-incubator-data-flow.png)

*Abbildung 7: Datenflussdiagramm: wie die Inkubator-Zeile übersetzt wird*

Das Gateway trennt die Zeile an den Kommas, prüft jedes Feld (Buchstaben, Zahlen, das abschließende `00`), wählt den richtigen Sollwert für den aktuellen Modus und **gibt nie Patientendaten weiter**.

![Screenshot 4: Inkubator, Werte aus der RS-232-Zeile gelesen](images/incubator.png)

*Screenshot 4: Inkubator, Werte aus der RS-232-Zeile gelesen*

### 5.4 Ehrlich bleiben: was die Schnittstelle **nicht** liefert

Werte, die eine echte Schnittstelle nicht liefert, wurden **entfernt, nicht erfunden**:

| Gerät | Nicht in der echten Schnittstelle | Was das System stattdessen tut |
|---|---|---|
| Ultratiefkühlschrank | Raumtemperatur, Akku in %, Türzeit | misst die Türzeit selbst (Alarm nach 180 s) |
| Inkubator | Tür, Stromquelle, Namen der Alarmcodes | Stromausfall = Daten bleiben aus → Alarm „Keine Daten empfangen“ |

### 5.5 Backend und Dashboard

- **Alarm-Engine:** vergleicht jeden Wert mit seiner Regel (größer als, kleiner als, Abweichung vom Sollwert, gleich, keine Daten), nur im passenden Modus (z. B. Luft- oder Hautregelung), mit Verzögerung und Totband.
- **Hintergrundjobs:** Benachrichtigung und Eskalation alle 2 s, Prüfung auf fehlende Daten alle 5 s.
- **Sicherheit:** Argon2id-Passwörter, Rollenprüfung bei jeder Anfrage, CSRF-Schutz, Kontosperre nach 5 falschen Passwörtern, Audit-Log.
- **Dashboard:** Live-Updates ohne Neuladen, ein Pop-up für jeden neuen Alarm, Trenddiagramme mit eingezeichneten Alarmgrenzen.

---

## 6. Qualitätssicherung

### 6.1 Automatisierte Tests: 98, alle bestanden

| Bereich | Tests | Beispiel für eine Prüfung |
|---|---:|---|
| Alarm-Engine | 16 | 5,6 °C öffnet den Kühlschrankalarm, 5,5 °C nicht |
| Anmeldung und Rollen | 16 | eine Pflegekraft kann die Benutzerseite nicht öffnen |
| Passwörter, Aktivierungslinks | 13 | gängige Passwörter werden abgelehnt |
| Dashboard-Berechnungen | 14 | der Normalbereich auf jeder Karte |
| **Ultratiefkühlschrank Modbus ASCII** | **21** | die Beispieltelegramme des Handbuchs, Byte für Byte nachgebaut |
| **Inkubator RS-232** | **18** | jedes Feld der Beispielzeile des Handbuchs; SpO2 wird nie gesendet |

### 6.2 Finden die Tests echte Fehler?

Jeder Bereich wurde geprüft, indem der Code **absichtlich kaputt gemacht** wurde:

| Absichtlich eingebauter Fehler | Fehlgeschlagene Tests |
|---|---:|
| Alarm bei **≥** 5,5 °C statt **>** 5,5 °C | 2 |
| Prüfsumme des Ultratiefkühlschranks falsch berechnet | 9 |
| Inkubator-Gateway gibt SpO2 weiter | 1 |
| Pflegekraft darf auf die Admin-Seite | 2 |

### 6.3 Fehler in den Herstellerhandbüchern

Weil die Übersetzung streng nach den Handbüchern gebaut wurde, fielen Fehler darin auf:

- **Handbuch Ultratiefkühlschrank:** Die abgedruckten 2-Register-Antworten haben eine falsche Prüfsumme; einer 1-Register-Antwort fehlt ein Byte; ein Alarmbit fehlt in der Liste.
- **Handbuch Inkubator:** Laut Handbuch gibt es die Sauerstofffelder erst ab Software 1.42, aber das eigene Beispiel (Software 1.40) enthält sie.

Die Gateways halten sich an die Spezifikation und verwerfen ungültige Daten, statt zu raten.

### 6.4 End-to-End-Tests

Jeder Alarm wurde auch mit dem laufenden Gesamtsystem getestet, zum Beispiel:

| Szenario | Erwartet | Beobachtet |
|---|---|---|
| Tür des Ultratiefkühlschranks bleibt offen | Alarm nach 180 s | geöffnet nach 181 s |
| Inkubator sendet Alarmcode 03 | sofortiger Alarm | sofort geöffnet, danach geschlossen |
| Inkubator verliert Strom | Daten bleiben aus → „Keine Daten“ | geöffnet nach etwa 12 s |

---

## 7. Fazit und Ausblick

### 7.1 Ergebnis

Alle Anforderungen sind erfüllt. Drei Geräte mit **drei verschiedenen echten Schnittstellen** werden in ein Format übersetzt, mit den Grenzwerten der Hersteller geprüft und live angezeigt.

![Screenshot 5: Alarmseite mit der vollständigen Historie](images/alerts.png)

*Screenshot 5: Alarmseite mit der vollständigen Historie*

![Screenshot 6: Benutzerseite mit Rollen](images/users.png)

*Screenshot 6: Benutzerseite mit Rollen*

### 7.2 Was ich gelernt habe

- Technische Handbücher genau lesen und erkennen, wo sie falsch sind
- Industrielle Protokolle (Modbus TCP, Modbus ASCII, RS-232) und Prüfsummen
- Wie Alarmsysteme Alarmmüdigkeit verhindern (Verzögerungen, Totbänder, Eskalation)
- Sichere Anmeldung und rollenbasierter Zugriff nach OWASP
- Tests schreiben, die nachweislich echte Fehler finden

### 7.3 Ausblick

- Ein echtes Gerät über einen Seriell-zu-Netzwerk-Adapter anschließen
- Echte SMS- oder Push-Benachrichtigungen (derzeit simuliert)
- HTTPS und ein eigener Schlüssel für jedes Gateway
- Namen für die Alarmcodes des Inkubators (nicht im Handbuch)

---

## 8. Quellen: Herstellerdokumentation

Jedes Register, jedes Feld und jede Alarmgrenze stammt aus diesen öffentlichen Handbüchern. Zum Lesen anklicken.

| Gerät | Dokument | Verwendet für |
|---|---|---|
| Blutkühlschrank | [Thermo Scientific TSX Blood Bank Refrigerators, Installation and Operation (327930H01 Rev. J)](https://documents.thermofisher.com/TFS-Assets/LPD/manuals/327930H01_RevJ_English.pdf) | Alarmgrenzen, Alarmarten |
| Ultratiefkühlschrank | [Thermo Scientific TSX Ultra-Low Freezers, Installation and Operation (328442H01 Rev. L)](https://documents.thermofisher.com/TFS-Assets/LPD/manuals/TSX%20User%20Manual%20EN_revL%20(current).pdf) | Modbus-ASCII-Protokoll und Register (Anhang D), Alarmgrenzen |
| Inkubator | [GE Giraffe OmniBed Service Manual (6600-0343-000)](https://usme.com/wp-content/uploads/2022/06/GE_Giraffe_OmniBed_Technical_Manual.pdf) | RS-232-Datenzeile (Anhang C, S. 249–251) |
| Inkubator | [GE Giraffe OmniBed Operator's Manual (6600-0342-011)](https://www.1usedmedicalequipment.com/wp-content/uploads/2019/02/GE-Ohmeda-Giraffe-Infant-Incubator-Operator-Manual.pdf) | Alarmgrenzen (S. 1-11 bis 1-16) |
| Inkubator | [Dräger Isolette 8000 plus, Gebrauchsanweisung (MU25944)](https://www.draeger.com/Content/Documents/Content/isolette-8000-plus-sw-5n-ifu-mu25944-en.pdf) | Sauerstoff-Alarmgrenze |

Die Handbücher gehören ihren Herstellern, deshalb sind sie hier verlinkt und nicht ins Repository kopiert. Jede verwendete Zahl steht mit Seitenangabe in [sources.md](sources.md), zusammen mit den Normen und Leitlinien (Alarmmanagement, OWASP, Regeln zur Blutlagerung).
