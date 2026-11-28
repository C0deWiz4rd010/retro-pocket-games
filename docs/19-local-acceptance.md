# Lokale Abnahme von Retro Pocket

## Änderungen

- Launcher und Handheld-Oberfläche behalten die Retro-Optik. Alle 85 Karten verwenden eines von 36 Pixelmotiven aus einem gemeinsamen lokalen Sprite. Spielname, Laufzeit oder Bestwert und Favorit stehen darunter. Die Suche steht am Anfang, Bibliothek und Tages-Challenge haben eigene Links.
- Spielstart, Pause, Neustart und Zurücknavigation geben Timer, Eingabe und Anzeige an den jeweils aktuellen Lauf weiter. Gleichzeitige Eingabequellen bleiben unabhängig.
- Ein beendeter Lauf speichert Wertung und Belohnung in derselben IndexedDB-Transaktion. Die Tageswertung hat eigene Ergebnisse und gewährt den Tagesbonus einmal pro Kalendertag. Alte Sicherungen bleiben importierbar.
- Die Spieleprüfung hat zu konkreten Korrekturen geführt, darunter ausgeteilte Hände in Blackjack, die Startplattform in Charge Climb, die Erfassung gelöster Quick-Math-Aufgaben und die Eingabesperre von Hangman während der Pause. Die Punkteziele von Titeln mit deutlich abweichenden Punkteskalen sind neu abgestimmt.

## Verifikation

Die Unit-Tests vergleichen einen Lauf mit Eingabe und einen Leerlauf unter demselben Seed und mit denselben Simulationsschritten. Ein Spiel besteht seine Probe, wenn die Eingabe eine sichtbare Szene, die Statusanzeige, das Audio-Ereignis oder das Ergebnis verändert. Der Browser-Katalog prüft den Start, die Pause, den Neustart und das Verlassen jedes Titels.

- 217 Unit-Tests und 56 Chromium-Prüfungen bestanden, einschließlich des vollständigen Spielekatalogs, der Speicherprüfung, aller vier Konsolengehäuse und des Offline-Neustarts. Zehn optionale Screenshot-Fälle sind separat zuschaltbar.
- Firefox und WebKit haben die zentralen Online- und Layoutprüfungen bestanden. Der Offline-Start wurde in Chromium und in einem Firefox-Einzeltest bestätigt. In WebKit war die Übernahme der Seite durch den Service Worker auf dem Windows-Testrechner nicht durchgängig reproduzierbar.
- Der Produktionsbuild lädt 54.871 Byte JavaScript und 11.529 Byte CSS gzip auf dem Startpfad. Die PixiJS-Engine wird erst beim Spielstart geladen. Der Offline-Cache umfasst 122 Einträge.
- Der Paket-Audit meldet keine Befunde in Laufzeitabhängigkeiten. Im Workbox-Zweig der Build-Abhängigkeiten sind vier moderate Befunde offen.
- Die Karten wurden in Chromium bei 390 × 844 und 1320 × 900 Pixeln visuell kontrolliert. Eine teilbare Punktestand-Karte wurde aus einem Offline-Spiel als PNG gespeichert.
- Prüfkommandos und Browserwahl stehen in der [Projektübersicht](../README.md#verification).
- Physische Geräte für Messungen zu Bildrate, Touch-Latenz und nativer Installation wurden bei dieser Abnahme nicht eingesetzt.

## Spielekatalog

| Spiel-ID           | Überprüfte Eingabe oder Spielmechanik               |
| ------------------ | --------------------------------------------------- |
| `asteroids`        | Schuss auslösen                                     |
| `battleship`       | Ein Feld der gegnerischen Flotte beschießen         |
| `blackjack`        | Eine Hand über die sichtbare Schaltfläche austeilen |
| `blockcollapse`    | Benachbarte Blöcke auswählen und Gruppe abbauen     |
| `bomberman`        | Bombe legen                                         |
| `breakout`         | Ball vom Schläger starten                           |
| `brickbreaker`     | Schläger ziehen und Ball starten                    |
| `bubble`           | Blase in Zielrichtung abschießen                    |
| `centipede`        | Schießen                                            |
| `chainreaction`    | Zelle füllen und Reaktion starten                   |
| `checkers`         | Spielstein wählen und diagonal ziehen               |
| `colorclash`       | Eine Farbantwort wählen                             |
| `colorswitch`      | Spielfarbe wechseln                                 |
| `columns`          | Steinsatz fallen lassen                             |
| `cometputt`        | Den Ball in Zielrichtung schlagen                   |
| `cometsweep`       | Schuss auslösen und Hitze aufbauen                  |
| `connectfour`      | Stein in die aktuelle Spalte einwerfen              |
| `crystalvault`     | Kristallgruppe auswählen und entfernen              |
| `dodger`           | Figur mit dem Zeiger versetzen                      |
| `doodle`           | Schuss während des Sprungs auslösen                 |
| `dotcollector`     | Figur nach rechts durchs Labyrinth bewegen          |
| `driftracer`       | Fahrzeug lenken                                     |
| `dualoop`          | Zwischen den beiden Ringen wechseln                 |
| `echorunner`       | Nach der Vorschau ein Feld der Sequenz wählen       |
| `flappy`           | Flügelschlag auslösen                               |
| `flood`            | Eine Farbe wählen und Flut auslösen                 |
| `frogger`          | Einen Schritt vorwärts springen                     |
| `g2048`            | Zahlensteine in zwei Richtungen schieben            |
| `galacticinvaders` | Spiegelflotte auslösen                              |
| `galaga`           | Schießen                                            |
| `gearlock`         | Zeitfenster zum Öffnen testen                       |
| `hangman`          | Hinweis auslösen                                    |
| `helicopter`       | Aufstieg durch gehaltene Eingabe auslösen           |
| `higherlower`      | Auf eine höhere Karte setzen                        |
| `hotcold`          | Das Spielfeld nach einem versteckten Ziel abtasten  |
| `invaders`         | Schießen                                            |
| `jumpquest`        | Sprung aufladen und loslassen                       |
| `lander`           | Triebwerk aktivieren                                |
| `lasermaze`        | Die ersten Korridore betreten                       |
| `lightsout`        | Feld betätigen und Lichtmuster umschalten           |
| `lockpick`         | Timingversuch am Schloss auslösen                   |
| `mastermind`       | Farbe wählen und in die Kombination setzen          |
| `match3`           | Benachbarte Steine wählen und tauschen              |
| `maze`             | Labyrinthhinweis auslösen                           |
| `memory`           | Nach der Vorschau Karten aufdecken                  |
| `memorymatch`      | Kartencursor bewegen und Karte aufdecken            |
| `memorypath`       | Nach der Vorschau ein Wegfeld wählen                |
| `minesweeper`      | Feld aufdecken                                      |
| `missile`          | Rakete an eine Zielposition schicken                |
| `neonrider`        | In eine benachbarte Spur wechseln                   |
| `neonrush`         | Spur wechseln                                       |
| `numberhunt`       | Eine Zahl auf dem Feld wählen                       |
| `orbit`            | Figur im Orbit steuern                              |
| `pacman`           | Richtung im Labyrinth ändern                        |
| `pinball`          | Flipper während gehaltener Eingabe anheben          |
| `pixeldash`        | Die Schwerkraftrichtung wechseln                    |
| `polara`           | Polarität wechseln                                  |
| `pong`             | Schläger per Zeiger verschieben                     |
| `prismdash`        | Farbe wechseln                                      |
| `pulsecatch`       | Den Rhythmusimpuls abfangen                         |
| `qbert`            | Auf das benachbarte Feld springen                   |
| `quickmath`        | Eine Rechenantwort wählen                           |
| `reflex`           | Strafe bei zu frühem Tippen auslösen                |
| `retrosnake`       | Schlangenrichtung ändern                            |
| `reversi`          | Hinweis für einen erlaubten Zug auslösen            |
| `rps`              | Eine Geste auswählen                                |
| `runereactor`      | Rune auf dem Spielfeld wählen                       |
| `runner`           | Über ein Hindernis springen                         |
| `simon`            | Nach der Wiedergabe eine der Tasten drücken         |
| `sliding`          | Ein Feld neben der Lücke verschieben                |
| `snake`            | Schlangenrichtung ändern                            |
| `sokoban`          | Figur auf dem Raster bewegen                        |
| `spaceblaster`     | Spezialschuss abfeuern                              |
| `stacker`          | Den beweglichen Block setzen                        |
| `starforge`        | Auf einen gezeichneten Stern tippen                 |
| `sudoku`           | Hinweis für das Rätsel auslösen                     |
| `targettap`        | Zielscheibe treffen                                 |
| `tetris`           | Den Fallblock sofort absetzen                       |
| `tictactoe`        | Zeichen auf einem freien Feld setzen                |
| `tron`             | Fahrtrichtung ändern                                |
| `tunnel`           | Durch den Tunnel lenken                             |
| `turbodrift`       | Drift halten, lösen und in die Kurve lenken         |
| `whackamole`       | Auf einen sichtbaren Maulwurf tippen                |
| `wordmix`          | Worthinweis auslösen                                |
| `yahtzee`          | Würfeln                                             |
