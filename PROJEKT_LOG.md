# Tower Clear – Projekt-Log

## Konzept
Comic-Koop-Shooter für 1–2 Spieler (online). Ihr wacht in Unterhosen im Penthouse des
MegaCorp-Towers auf (Stockwerk 10) und kämpft euch Stockwerk für Stockwerk nach unten
bis zur Lobby (Stockwerk 0), wo der Boss „Der CEO“ wartet.

- Start ohne Waffe (nur Fäuste). Waffen, Munition, Donuts (Leben) und Westen (Rüstung) liegen herum.
- Jedes Stockwerk wird zufällig erzeugt (Räume, Türen, Deckung).
- Treppe nach unten öffnet sich, wenn alle Gegner besiegt sind. Alle lebenden Spieler müssen auf die Treppe.
- Gegner werden mit jedem Stockwerk stärker und zahlreicher; neue Gegnertypen kommen dazu.
- Liegt ein Spieler am Boden, kann der Partner ihn wiederbeleben (30 s Zeit). Liegen alle → Stockwerk neu starten.

## Entscheidungen (2026-12-18)
| Thema | Entscheidung | Grund |
|---|---|---|
| Plattform | Browser-Spiel (HTML5/JavaScript) | keine Installation, Freund braucht nur einen Link |
| Grafik | Three.js, 3D Third-Person, Toon-Shading mit schwarzen Umrissen | Comic-Look ohne Grafik-Assets |
| Online | PeerJS (WebRTC, Peer-to-Peer), Einladungscode/Link | kein eigener Server, keine Portfreigabe |
| Netzmodell | Host simuliert Gegner/Projektile/Pickups; jeder Spieler steuert seine Figur selbst | flüssige Steuerung, Koop braucht keinen Cheat-Schutz |
| Gameplay-Ebene | Spiellogik auf 2D-Gitter (XZ), Darstellung 3D | einfach, robust, gute Performance |
| Steuerung | Controller zuerst (Xbox-Layout), Maus/Tastatur als Ausweich | Wunsch |
| Build | Vite | schneller Dev-Server, statischer Build für Hosting |

## Klassen
- **Bollwerk** (150 HP, langsamer): RB *Schildwand* (Energiewand blockiert Gegner und Gegnerkugeln, eigene Schüsse gehen durch), LB *Schildstoß* (Kegel-Stoß, Schaden, Betäubung).
- **Techniker** (100 HP, schneller, belebt schneller wieder): RB *Geschütz* (automatisches Turret), LB *Heilpaket* (Heilzone, belebt auch Partner am Boden).

## Gegner
Anzugträger (Nahkampf) · Security (schießt) ab St. 9 · Praktikant (Bomber, explodiert) ab St. 7 · Brocken (Tank, Stampfer) ab St. 5 · Der CEO (Boss, Lobby).

## Steuerung
| Aktion | Controller | Tastatur/Maus |
|---|---|---|
| Laufen | linker Stick | WASD |
| Kamera/Zielen | rechter Stick | Maus |
| Schießen | RT | linke Maustaste |
| Anvisieren (Zoom) | LT | rechte Maustaste |
| Fähigkeit 1 / 2 | RB / LB | E / Q |
| Springen / Doppelsprung mit Flip / Wandsprung | A | Leertaste |
| Dash (gehalten am Boden = Rutschen) | B | Shift |
| Nahkampf-Kombo (5 Schläge, mehrmals drücken) / Flugtritt in der Luft | R3 (mit Fäusten auch RT) | V (mit Fäusten auch LMB) |
| Zeitlupe (Fokus) | L3 | C / mittlere Maustaste |
| Aufheben / Wiederbeleben (halten) | X | F |
| Waffe wechseln | Y | R / Mausrad |
| Pause | Start | Esc |

## Starten / Spielen
- Lokal: `npm install` (einmalig), dann `npm run dev` → http://localhost:5173
- Für den Freund online: `npm run build` → Ordner `dist/` irgendwo statisch hosten
  (z. B. itch.io als HTML5-Spiel, Netlify Drop, GitHub Pages). Beide öffnen denselben Link.
- Host klickt „Online hosten“ → Code/Link an Freund schicken → Freund „Online beitreten“.
- Verbindung: PeerJS-Cloud nur zur Vermittlung, Spiel läuft direkt P2P. Bei sehr strengen
  Firewalls/Mobilfunk-NAT kann die Verbindung scheitern (dann bräuchte man einen TURN-Server).

## Log
- 2026-12-18: Projekt angelegt (Vite + three + peerjs), erste spielbare Version.
- 2026-12-18: Getestet im Browser (Solo + Online mit 2 Tabs): Bewegung, Aufheben, Schießen, Fähigkeiten,
  Gegner-KI/Pfadfindung, Wiederbeleben online, synchroner Stockwerkwechsel, Boss-Stockwerk. ~60 FPS.
  Nicht getestet: echter Controller (Gamepad-API), Verbindung über zwei verschiedene Internetanschlüsse.
- 2026-12-18: Online gestellt über GitHub Pages: https://cfandl-stack.github.io/tower-clear/
  (Repo öffentlich: https://github.com/cfandl-stack/tower-clear). Jeder Push auf `main` baut und
  veröffentlicht automatisch (.github/workflows/deploy.yml). Einladungslink über die Live-Seite getestet.
- 2026-12-18: Neue Kostüme: Bollwerk = Wikinger-Hörnerhelm, Schnauzer, Herzchen-Boxershorts, Handtuch-Umhang; Techniker = Entchen-Schwimmring, Propellermütze, Taucherbrille + Schnorchel, Socken in Sandalen. Spieler 2 bekommt andere Farben.
- 2026-12-18: Eigener Look 'gedruckter Comic': Nachbearbeitungs-Shader (src/comic.js) mit Tusche-Linien (Tiefen- und Farbkanten), Ben-Day-Rasterpunkten in Schatten, Schraffur, Papierkörnung, Farbversatz, Impact-Frames bei Explosionen/K.O.; Comic-Himmel mit Rasterpunkten, warmer Horizont-Nebel, Panel-Rahmen, Speedlines beim Ausweichen. ~57 FPS.
- 2026-12-19: **Umbau auf Matrix-Thema** (Comic-Filter entfernt, src/comic.js gelöscht – bleibt in der Git-Historie).
  - Look: dunkel, grünstichig, Code-Regen-Himmel, Bloom/Glühen, Scanlines, Vignette, leuchtende Bodenraster und Wandleisten (src/render.js). Schrift Share Tech Mono, HUD im Terminal-Stil.
  - Figuren: schlank, lange schwarze Mäntel, Mini-Sonnenbrillen; Bollwerk glatzköpfig mit Kinnbart, Techniker mit Visier und Rucksack-Rechner. Arme per 2-Knochen-IK, Pistolen beidhändig, Gewehre korrekt angelegt.
  - Gegner: Agent (Anzug), SWAT, Virus (Bomber), Hüne, Boss „Der Administrator“.
  - Bewegung: Beschleunigung/Schwung, Sprung + Doppelsprung mit Flip (Richtung je nach Eingabe), Dash (Boden + Luft, Unverwundbarkeitsfenster), Rutschen, Wandlauf + Wandsprung, Flugtritt, auf Hindernisse springen. Springen lässt Kugeln unten durch, Rutschen oben drüber. Knappes Ausweichen gibt Fokus („AUSGEWICHEN“). Nachbilder bei Stunts.
  - Gemeinsame Zeitlupe: Fokus-Leiste (Treffer, Kills, Stunts laden sie); wer sie zündet, verlangsamt Gegner und Kugeln für beide, Spieler bleiben schnell. Ton wird tiefer und dumpfer.
  - Leistung: Phong- statt PBR-Materialien, kein MSAA, Bloom in halber Auflösung, Himmel nur wo sichtbar, automatische Auflösungsanpassung (Ziel ≥ 50 FPS). Gemessen auf Intel UHD (integriert): vorher ~35 FPS, mit den Änderungen ~57 FPS bei fester Auflösung (Test mit sichtbarem Fenster).
  - Getestet (Browser, Solo + Online mit 2 Tabs): Sprung/Flip/Dash/Rutschen/Wandlauf, Zeitlupe inkl. Synchronisation zum Partner, Flip wird beim Partner abgespielt, Schießen/Kills/Ausgang, Stockwerke 7/4/1/0 mit allen Gegnertypen ohne Fehler.
  - Nicht getestet: echter Controller, Spielgefühl der Bewegung über längere Zeit (Werte in src/config.js → MOVE anpassbar).

- 2026-12-19: **Look entschärft, Räume höher, Nahkampf-Kombos, neue Sounds** (Wunsch: Matrix-Look war zu übertrieben, Räume zu niedrig, unsichtbare Barrieren über den Wänden, Sounds zu künstlich).
  - Entscheidungen (per Rückfrage): Stimmung „film-realistisch, dezent“, HUD „schlicht und modern“, Sounds „bessere Klangsynthese“ (keine Dateien).
  - Räume: Höhe 6,2 m (vorher 3,4 m), Wände gehen bis zur Decke → keine unsichtbaren Barrieren mehr. Rasterdecke mit Leuchtpaneelen, raumhohe Fenster an der Fassade. Spieler und Kamera bleiben unter der Decke.
  - Böden/Wände prozedural: Holzdielen (Penthouse), Teppichfliesen (Büro), weiße Fliesen (Labor), Doppelboden (Serverraum), Marmor (Lobby). Möbel realistisch (Schreibtisch mit Stuhl, Kartons, Laborschrank, Serverschrank, Sofa, Liege). Ausgang = Treppe mit Warnstreifen und Notausgang-Schild.
  - Nachbearbeitung: nur noch leichter kühl-grüner Filmstich, schwaches Glühen, Vignette; kein Code-Regen, keine Scanlines. Tageshimmel, Stadt bei Tag. Figuren unverändert.
  - Wandlauf: länger (1,5 s) und steigt höher (bis knapp unter die Decke).
  - Nahkampf-Kombo am Boden: Gerade links → Gerade rechts → Ellbogen → Drehtritt → Doppel-Handballen (Finisher). Automatisches Ausrichten und Vorstoß zum nächsten Gegner, Trefferstopp, Schockwellen-Ringe, Speedlines, Nachbilder; Finisher mit kurzem Zeitlupen-Puls. Flugtritt prallt bei Treffer ab und erlaubt weitere Luftangriffe. Online synchronisiert (Nachricht `combo`, Effekte über `fx`/`shock`). Werte in src/config.js → COMBO.
  - Sounds: Raumhall (erzeugte Impulsantwort), Schüsse mehrschichtig (Knall, Körper, Druckwelle, Nachhall), Schläge, Luftzug, Schritte, Landungen, Kugel-Vorbeiflug; keine Piepser mehr im Kampf.
  - Getestet im Browser: alle 5 Raumthemen optisch, Wandlauf (über 12 m an der Wand), Kombo-Posen, Fäuste-Kombo besiegt alle Gegner auf St. 9/6/3 ohne Fehler, alle 33 Sound-Aufrufe ohne Fehler, Online: Kombo + Schaden des Gasts kommen beim Host an.
  - Nicht getestet: echter Controller, Klang mit Kopfhörern (Fenster war im Hintergrund), Bildrate der neuen Räume bei sichtbarem Fenster.
