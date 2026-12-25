# 📦 Änderungen

## 2.1.11 · Discord-Ausgabepuffer

- Eine größere Reserve fängt kurze Staus am Discord-Ausgang ab. Warnungen geben die gesamte verworfene Audiodauer in Millisekunden an.

## 2.1.10 · YouTube-Audiostart

- Direkte YouTube-Titel verwenden den geöffneten yt-dlp- und FFmpeg-Prozess auch für die Wiedergabe.
- Die Vorbereitung speichert für YouTube die stabile Video-URL. Die tatsächliche Audioquelle öffnet beim Start.

## 2.1.9 · Audiopuffer bei Quellenfehlern

- Bereits dekodiertes Audio wird bei Quellenfehlern zu Ende abgespielt.
- Zeitüberschreitungen behalten bestätigte Spotify-Zuordnungen und werden als vorübergehende Fehler behandelt.

## 2.1.8 · Titelwechsel und Spotify-Zuordnung

- Gepufferte Folgetitel bleiben auch nach dem Crossfade-Fenster für den direkten Übergang verfügbar.
- Titel mit Gastkünstlerangaben in Klammern werden beim Abgleich erkannt.
- Allgemeine Fehler einzelner YouTube-Videos lösen keine globale Schutzpause aus.

## 2.1.7 · Gepufferte Titelwechsel

- Der Player übernimmt einen bereits gepufferten Folgetitel beim regulären Ende und beim Skip.
- Wenn der aktive Audiopuffer knapp wird, wartet die Vorbereitung weiterer Online-Titel.

## 2.1.6 · Schnellerer Start von Spotify-Titeln

- Der gestartete yt-dlp- und FFmpeg-Prozess liefert die geprüften Videodaten und das Audio. Der Bot gibt den Prozess nach erfolgreicher Prüfung direkt an den Player weiter.
- Spotify-Folgetitel werden früher für den Crossfade vorbereitet. Scheitert der Versuch, bleiben die gefundenen Treffer für den regulären Übergang verfügbar.

## 2.1.5 · Spotify-Aufnahmen und YouTube-Audiostreams

- Passende YouTube-Music-Treffer ohne Künstlerdaten werden anhand der vollständigen Videometadaten geprüft.
- Spotify-Wiedergabe kann bei Fehlern am direkten Audiostream auf einen von yt-dlp an FFmpeg übergebenen Stream wechseln.

## 2.1.4 · Spotify-Suche und Wiedergabestart

- YouTube Music und YouTube werden früh abwechselnd durchsucht. Gezielte Remix- und Topic-Anfragen haben Vorrang vor breiteren Varianten.
- Der Bot bereitet Video-IDs für den Folgetitel vor und öffnet die Medienadresse erst zur Wiedergabe oder beim Crossfade.
- Die FFmpeg-Audioprüfung verwendet die verbleibende Zeit des Resolvers.

## 2.1.3 · Automatische Titelwechsel und Versionszuordnung

- **Weniger blockierende Suchpausen:** Ein noch nicht gestarteter automatischer Titel gibt bei einer Suchzeitüberschreitung den nächsten Warteschlangenplatz frei, sofern weitere Titel vorhanden sind. Manuelle Anfragen, laufende Titel und YouTube-Zugriffssperren behalten ihren Wiederholungsmechanismus.
- **Folgetitel früher prüfen:** Definitiv nicht zuordenbare automatische Folgetitel werden bereits während des laufenden Lieds entfernt. Anschließend wird der nächste Wartetitel vorbereitet.
- **Topic-Titel richtig einlesen:** Titel wie „POKER FACE HARDTEKK - SLOWED“ und „Gabber Madness - N-XD Remix“ verwenden den belegten Künstler statt den Songnamen als Künstler zu übernehmen.
- **Gezieltere Suche:** Nach einer vorhandenen ISRC wird zuerst Künstler plus Song gesucht. Streng zitierte kombinierte Künstlerangaben folgen später; Aufnahme-, Versions- und Laufzeitprüfungen bleiben aktiv.

## 2.1.2 · Suchzeit repariert und Warteschlange geschützt

- **Zeitlimit korrigiert:** Die in 2.1.1 zu knapp gesetzten 4,5 Sekunden wurden durch ein realistisches 12-Sekunden-Fenster ersetzt. Normales YouTube verwendet jetzt den offiziellen `ytsearch`-Extractor von yt-dlp; YouTube Music bleibt der erste Suchweg.
- **Unabhängiger Rückfall:** Antwortet YouTube Music zu langsam, wird genau einmal die normale YouTube-Suche versucht. Antwortet auch sie nicht, gilt das als vorübergehender Dienstausfall statt als „Titel nicht gefunden“.
- **Keine geleerte Warteschlange:** Bei einer langsamen YouTube-Suche bleiben der aktuelle Titel und alle folgenden Titel erhalten. Der Bot wartet 30 Sekunden und versucht denselben Titel erneut, statt alle 16 Sekunden den nächsten Eintrag zu verwerfen.
- **Weniger Serverlast:** Automix-Radio, YouTube-Music-Suche und YouTube-Suche starten nicht mehr gleichzeitig mehrere yt-dlp-Prozesse. Sie laufen nacheinander und nur so weit, wie für genügend Vorschläge nötig.
- **Strenges Matching bleibt:** ISRC, Version, Remix-Künstler, Laufzeit, Topic-Kanäle, Cache und die Trennung von Original/Remix/Slowed/Sped-up bleiben unverändert aktiv.

## 2.1.1 · Schneller Resolver und begrenzte Clientwechsel

- **Treffer startet sofort:** Der Resolver beendet die Suche nach dem ersten streng passenden und tatsächlich abspielbaren Treffer. Weitere ISRC-, Künstler- und Titelsuchen laufen nur noch als echte Rückfälle statt immer vollständig im Voraus.
- **Festes Zeitbudget:** Eine Spotify-Auflösung ist insgesamt auf 20 Sekunden begrenzt; einzelne Suchanfragen und Kandidaten besitzen deutlich kleinere Budgets. Ein gestörter Suchweg kann sich dadurch nicht mehr minutenlang über viele Abfragen aufsummieren.
- **Echte Clientwechsel:** `mweb`, `web_safari` und `web_embedded` werden einzeln vom Player versucht. Ein gemeldeter Wechsel enthält nicht mehr unbemerkt mehrere weitere lange Clientversuche.
- **Bewährte Reihenfolge:** Wie bei LavaSrc und spotDL bleibt ISRC der erste Weg, danach folgen exakt bewertete Titel-/Künstlerabfragen. YouTube Music bleibt vor normalem YouTube, und Cache sowie strenge Versionsprüfung bleiben erhalten.

## 2.1.0 · Exakter Resolver und persönlicher 5+5-Mix

- **Aufnahme statt Suchtreffer:** Spotify-Titel werden als strukturierte Aufnahme mit ISRC, Basistitel, allen beteiligten Künstlern, Remix-Künstlern, Album, Version und Laufzeit behandelt. Original, Remix, Extended, Live, Acoustic, Instrumental, Slowed, Sped-up, Radio Edit, Karaoke, Nightcore, Rework und Bootleg bleiben voneinander getrennt.
- **YouTube Music zuerst:** Der Resolver sammelt Kandidaten aus mehreren ISRC-, Künstler-, Titel-, Album- und Versionssuchen auf YouTube Music. Erst danach folgt normales YouTube. Topic-Kanäle sind erlaubt, Suchbegriffe gelten aber nie als Beweis für den Künstler.
- **Geprüft und selbstheilend:** Kandidaten brauchen passende Identität, Version, Remix-Künstler und eine enge Laufzeit. Erfolgreiche Mappings werden über Neustarts gespeichert; verschwundene oder veränderte Video-IDs werden verworfen und automatisch neu aufgelöst.
- **Automix getrennt:** YouTube Music Radio, YouTube-Music-Suche und YouTube-Suche liefern nur Vorschläge. Das gelernte Profil, Ausschlüsse und Stilbelege entscheiden weiterhin, was in die Warteschlange darf. Nicht gelernte Klassik-, Schlager- und Metal-Richtungen werden abgefangen.
- **Fünf plus fünf:** Bei zehn Wartetiteln zielt der persönliche Mix auf fünf gelernte Favoriten und fünf passende Neuentdeckungen. Passende Remixe, Edits, Slowed- und Sped-up-Fassungen können als eigene Entdeckungen vorkommen und werden anschließend exakt aufgelöst.
- **Regressionen:** Bekannte Mehrfachkünstler-, Remix-, Topic-, Laufzeit-, Cache- und kaputte-ID-Fälle sowie Provider-Ausfälle sind als End-to-End-Regressionen abgedeckt.

## 2.0.1 · Geprüftes Vorladen ohne Startpause

- **Folgetitel wirklich startbereit:** Der Bot löst den nächsten Warteschlangentitel weiterhin im Hintergrund auf, lässt FFmpeg jetzt aber zusätzlich ein echtes Audio-Frame lesen. Eine unbrauchbare oder mit HTTP 403 gesperrte Adresse wird dadurch vor dem Titelwechsel verworfen.
- **Aktuelle YouTube-Empfehlung:** Der token-gestützte `mweb`-Client wird zuerst verwendet. `web_safari` dient mit bevorzugtem HLS-Audio als unabhängiger Rückfall, `web_embedded` nur noch als letzte eingeschränkte Variante.
- **Spotify über ISRC:** Soweit Spotify den internationalen Aufnahme-Code liefert, wird zuerst nach dieser eindeutigen Kennung gesucht. Künstler-, Titel-, Versions- und Laufzeitprüfung bleiben als sichere Rückfälle erhalten.
- **Keine blinde Startverzögerung:** Die aufwendige Suche und Audio-Prüfung läuft beim bereits spielenden Titel. Beim normalen Übergang oder Skip wird die vorbereitete und verifizierte Quelle direkt übernommen.
- **Übergabe bleibt gefüllt:** Ein Crossfade beginnt nur noch, wenn nach der Überblendung mindestens 2,5 Sekunden des neuen Titels übrig bleiben. So kann der neue Song nicht kurz anlaufen und unmittelbar danach wieder in „Puffern“ fallen.

## 2.0.0 · Sauberer, reaktionsschneller Audiokern

- **Audioweg neu geordnet:** YouTube-Auflösung, Quellenwahl, kurzlebige Wiedergabesitzung und Fehlerstrategie liegen jetzt in klar getrennten Modulen statt in einer Kette aus sich widersprechenden Sonderfällen.
- **Sofortiges Spulen:** Vor- und Zurückspulen verwendet die bereits geprüfte aktive Audioquelle weiter. Der Bot startet dafür nicht mehr jedes Mal eine vollständige YouTube-/Spotify-Suche.
- **Spotify bleibt beim richtigen Titel:** Ein exakt zugeordneter Spotify-Titel wird nach einem vorübergehenden YouTube-403 nicht fälschlich als „kein Treffer“ verworfen. Die Quelle bleibt erhalten und wird begrenzt neu aufgebaut.
- **Gezielte Wiederherstellung:** Clientwechsel, gesperrte Quellen, abgebrochene Streams und echte Netzfehler besitzen eine gemeinsame, nachvollziehbare Strategie ohne endlose Wiederholung.
- **Persönlicher Mix korrigiert:** Der Suchbegriff allein gilt nicht mehr als Geschmacksbeweis. Fremde Vorschläge wie „Copper Alley – See You On The Outfield“ werden abgewiesen; gelernte Künstler sowie passende Remix-/Slowed-Entdeckungen bleiben möglich.
- **Repository bereinigt:** Alte zusammengeführte Arbeitszweige wurden entfernt, die bestehende Änderungshistorie bleibt vollständig erhalten und neue Regressionstests sichern Quellenwiederverwendung und Fehlerbehandlung ab.

## 1.9.1 · Abwechslungsreiche Varianten im persönlichen Mix

- **Remixe und Slowed wieder möglich:** Passende Remix-, Rework-, Edit-, Sped-up-, Nightcore- und Slowed-Versionen dürfen wieder als persönliche Entdeckung vorgeschlagen werden.
- **Keine Variantenflut:** Im laufenden persönlichen Mix befindet sich höchstens eine solche Variante gleichzeitig. Gelernte Favoriten und normale Originalfassungen bleiben klar in der Mehrheit.
- **Spotify bleibt exakt:** Ein Spotify-Original wird weiterhin nicht heimlich durch eine Slowed- oder andere unbestellte YouTube-Version ersetzt; die Freigabe gilt nur für eigenständige Automix-Entdeckungen.

## 1.9.0 · Neuer Audio- und Geschmackskern

- **Spotify sauber zugeordnet:** Die gewachsene Sammlung aus Einzelfällen wurde durch eine kurze, bewertete Suche ersetzt. Titel, Hauptkünstler, Version und Laufzeit werden nachvollziehbar geprüft; mehrere erreichbare Quellen werden der Reihe nach versucht.
- **Weniger falsche Ausfälle:** Normale Abweichungen der Laufzeit und fehlende Dauerangaben von yt-dlp führen nicht mehr vorschnell zu „kein Audio gefunden“. Offensichtliche Fremdtitel, Remix-/Slowed-Versionen und Nicht-Musik-Videos bleiben gesperrt.
- **Automix nach Suchkontext:** Eine passende Genre-Suche darf wieder normale Songtitel liefern, ohne dass das Genre wörtlich im Titel stehen muss. Explizit widersprüchliche Genres, Blocklisten und falsche Künstlerzuordnungen werden weiterhin abgelehnt.
- **Aufgeräumte Struktur:** Spotify-Wiedergabe und Musikgeschmack liegen in getrennten, kleinen Modulen. Alte Release-Sonderfälle und doppelte Ausnahmeprüfungen wurden durch konzentrierte Verhaltenstests ersetzt.

## 1.8.45 · Begrenzte YouTube-403-Wiederherstellung

- **Exakte Zugriffsdaten:** Die von yt-dlp ermittelten Browser- und Sitzungsheader werden direkt an FFmpeg übergeben, damit signierte Medienadressen nicht ohne ihre erforderlichen Header geöffnet werden.
- **Schneller Clientwechsel:** Ein echter Medien-403 wechselt innerhalb von 250 ms gezielt von `web_embedded` zu `web_safari` und anschließend zu `mweb`, statt dieselbe gesperrte Adresse wiederholt zu starten.
- **Anderer Spotify-Treffer:** Nach ausgeschöpften Varianten verwirft der Bot nur den unbrauchbaren YouTube-Treffer und sucht eine andere geprüfte Version desselben Spotify-Titels. Direkte YouTube-Titel enden danach sauber ohne Endlosschleife.
- **Ein Wiedergabepfad:** Alte globale Prozess-Hooks und die widersprüchliche Achtfach-403-Wiederholung wurden entfernt. Auflösung, Header und Fehlerbehandlung liegen nun in einem einzigen nachvollziehbaren Pfad.

## 1.8.44 · Stabile Direktwiedergabe

- **Keine Abbrüche mitten im Titel:** Die in 1.8.43 eingeführte doppelte yt-dlp/FFmpeg-Streaming-Pipe wurde entfernt. yt-dlp ermittelt einmal die geprüfte Audioadresse und die Wiedergabe läuft anschließend direkt über einen einzelnen, wiederverbindungsfähigen FFmpeg-Prozess.
- **Keine HLS-Fragmentdateien:** Die Direktwiedergabe benötigt weiterhin keine temporären `--Frag`-Dateien und funktioniert im schreibgeschützten Dienstverzeichnis.
- **Exakte YouTube-Header:** Die bei der Auflösung gelieferten HTTP-Header bleiben an die signierte Medienadresse gebunden und werden beim direkten FFmpeg-Aufruf wiederverwendet.
- **Playlist-Treffer:** `WAZAAAA (OFFICIAL VIDEOCLIP)` wird bei passenden Künstlern und passender Dauer als Original erkannt. Exakte, künstlergebundene Suchen dürfen außerdem einen titelgleichen Upload auf dem Kanal des Hauptkünstlers akzeptieren, wenn Dauer und alle Suchkünstler stimmen.
- **Strenge Variantenprüfung:** Remix, falscher Kanal, abweichender Titel und unpassende Dauer bleiben abgelehnt.

## 1.8.43 · Reaktionsschnelle Wiedergabe

- **Schneller Start und Skip:** Die Startpuffer für YouTube, Spotify und lokale Titel wurden auf eine kurze, kontrollierte Reserve verkleinert. Skip blendet nur noch sehr kurz aus und der nächste Titel wird nahezu sofort vorbereitet.
- **Direkte Lautstärke:** Der Discord-Audiopuffer hält nur noch einen kleinen Moment bereits skalierter Audiodaten vor. Lautstärkeänderungen werden dadurch hörbar zeitnah statt erst nach mehreren Sekunden wirksam.
- **YouTube-HLS repariert:** yt-dlp streamt HLS über FFmpeg direkt nach stdout und legt keine temporären `--Frag`-Dateien mehr im schreibgeschützten Dienstverzeichnis an.
- **Weniger doppelte Arbeit:** Direkte YouTube-Titel werden nur einmal beim tatsächlichen Start extrahiert. Ein fehlgeschlagenes Vorladen löst nicht mehr sofort dieselbe langsame Auflösung ein zweites Mal aus.
- **Schneller Client-Fallback:** Die Wiedergabe beginnt mit einem vom optionalen bgutil-Dienst unabhängigen YouTube-Client. Nicht verfügbare Audioformate wechseln in kurzen, begrenzten Schritten zu zwei Alternativen; erst danach wird der Titel sauber verworfen oder bei Spotify neu zugeordnet.
- **Request-Pacing:** Die künstliche Pause pro YouTube-Anfrage sinkt von zwei Sekunden auf 250 Millisekunden; Schutzpausen für echte 429-Sperren bleiben unverändert erhalten.

## 1.8.42 · Spotify-Zuordnung, persönlicher Mix und saubere Übergänge

- **Übergänge:** Ein vorbereitetes Deck startet erst am tatsächlichen Ende des laufenden Titels. Ein kleiner Puffer verkürzt den laufenden Titel nicht mehr vorzeitig.
- **Persönlicher Mix:** Zielverteilung von acht gelernten Favoriten und zwei passenden Neuentdeckungen bei zehn Wartetiteln; Oberfläche, Dokumentation und Regressionstests sind vereinheitlicht. Keine breite Exploration bei vorhandenem Lernprofil und kein fest eingebautes Suchjahr.
- **Reset:** Vollständiger Profil-Reset einschließlich Vorlieben, Sperrliste und Lernausschlüssen. Laufende Suchanfragen können nach dem Reset keine alten Vorschläge mehr übernehmen.
- **Wartung:** Unerreichbaren Suchpfad und unbenutzte Suchvariablen entfernt; Fastify, fast-uri und undici auf korrigierte Versionen aktualisiert.

- **Topic-Kanäle:** Der von YouTube-Suchergebnissen gesetzte Künstlername „Release“ bei „Release - Topic“-Uploads gilt nicht mehr als fremde Künstlerangabe. Der Treffer wird wie vorgesehen über die künstlerbezogene Suche, den exakten Titel und die passende Dauer akzeptiert.
- **Versionssuffix mit Bindestrich:** Titel wie „GodFall - Slowed“ werden als ein Song mit Versionszusatz gelesen und nicht mehr als Künstler „GodFall“ mit dem Song „Slowed“.
- **Unverändert streng:** Falsche Versionen (Super/Ultra Slowed, Sped Up, Remix), fremde Kanäle, fehlende künstlerbezogene Suche und abweichende Längen bleiben abgelehnt; neue Regressionstests sichern das ab.

## 1.8.41 · Persönlicher Automix-Lernfix

- **Explizit gelernte Tracks:** Tracks, die über das ausgewählte Lern-/Playlist-Signal ausdrücklich bestätigt wurden, erhalten auch ohne bisherige Wiedergabe ein positives persönliches Automix-Signal.
- **Legacy-Schutz:** Das ältere `tasteConfirmed`-Feld wird nicht pauschal als positives Geschmackssignal gewertet, damit reine Playlist-Zugehörigkeit oder alte Bestätigungszustände den Automix nicht verfälschen.
- **Regressionen:** Der neue Lernpfad ist gegen bestehende Listening-, Completion-, Skip- und Feedback-Gewichte abgesichert; Backend-, First-Run-, Player/Opus- und Browser-CI bleiben Bestandteil der Prüfung.

## 1.8.40 · Autoplay- und Spotify-Wiedergabe-Härtung

- **Spotify-Wiedergabe:** Exakte Original-Mix-/Original-Version-Treffer werden nicht mehr als abweichende Titel verworfen; Extended, Remix, Slowed, Sped Up und andere echte Varianten bleiben getrennt.
- **Kollaborationen:** Artist-scoped Topic-Treffer mit vollständiger Spotify-Künstlerabdeckung werden über eine gezielte Kollaboratoren-Suche wiedergefunden; ein echter „Release - Topic“-Kanal eines beteiligten Spotify-Künstlers darf bei exaktem Titel und verifizierter Dauer ebenfalls als Quelle dienen.
- **Aktuelle Logfälle:** Die Regeln decken insbesondere specialsadism (hardstyle), BASS DOWN LOW - DOWNTEMPO, Retsen Detsen, Detonation, Jamaican (Bam Bam) und mehr sauberer ab, ohne fremde Gleichnamige als Ersatz zu akzeptieren.
- **Persönlicher Musikmix:** Das Lernprofil wertet Playlist-Zugehörigkeit allein nicht mehr als positive Geschmacksspur; eine Playlist wird nur durch bestätigtes Lernen, echtes Hören oder Feedback relevant.
- **Genrefilter:** Klassik wird als eigene Stilrichtung erkannt und kann bei Hardstyle/Uptempo/Hardtekk-Profilen nicht mehr als unpassender Suchtreffer durchrutschen. Die Suchanfragen schließen zusätzlich typische Klassik-/Schlager-Suchartefakte aus.
- **Metadaten-Lernen:** Vorhandene Genre-/Style-Metadaten werden beim Erkennen des persönlichen Musikprofils mit ausgewertet.
- **Geprüft:** Neue Regressionen für Topic-/Kollaborationsfälle, Original Mix, Klassik-Filter und Lernsignal sowie die bestehende Test-/Browser-/Performance-Prüfung.

## 1.8.39 · Spotify-YouTube-Matching-Release

- **Persistente Logfälle abgesichert:** Regressionen für Pat B, Franky Dux, The Mindplayer – What's a Girl to Do - Radio Edit, GPF, Unicorn on K – Lucky Lucky, 1HXSX, wnorg17 – Revenge - Extended, HUGEL, SOLTO (FR) – Jamaican (Bam Bam), HXLLGANG, VLNCRSH – WAITING FOR TONIGHT (HARDTEKK) und N-Vitral, BOMBSQUAD, Barber – Game Of Hate.
- **Radio-Varianten:** Radio Edit, Radio Mix und Radio Version bleiben untereinander kompatibel; Extended, Remix, Slowed, Sped Up und andere abweichende Versionen werden weiterhin getrennt behandelt.
- **Kollaborationen:** Explizite YouTube-Künstlerblöcke dürfen zusätzliche Credits enthalten, solange alle Spotify-Künstler eindeutig enthalten sind; presents/pres. und ausgeschriebene Kollaboratornamen werden berücksichtigt.
- **Topic-Uploads:** Titelgleiche Release - Topic-Treffer werden nur bei artist-gebundener Suche, exaktem Titel und kompatibler verifizierter Dauer akzeptiert. Slowed/Sped-Up-Varianten bleiben ausgeschlossen.
- **Keine Ersatzsongs:** Ein nicht passender Treffer wird weiterhin übersprungen, statt durch ein ähnliches Lied ersetzt zu werden.
- **Geprüft:** Neue Release-Regressionen plus bestehende Backend-, First-Run-, Performance/Opus- und Browser-Prüfungen.
- **Abhängigkeiten gehärtet:** Fastify auf 5.12.5 sowie gepatchte `fast-uri`, `undici` und `brace-expansion`-Stände aktualisiert, damit die CI-Sicherheitsprüfung wieder ohne bekannte High-Severity-Funde durchläuft.


## 1.8.38 · Spotify-YouTube-Künstlerabgleich

- **Zusätzliche Co-Künstler erlaubt:** Ein YouTube-Titel darf mehr Künstler nennen als Spotify, solange alle im Spotify-Titel geforderten Künstler im expliziten YouTube-Künstlerblock vorkommen.
- **Strenge Versionsprüfung bleibt:** Remix, Edit, Slowed, Mashup, Bootleg, Blend, Medley sowie offensichtliche „x …“-Mashups werden weiterhin getrennt erkannt und abgelehnt.
- **Movin' To The Sun:** Der gültige YouTube-Treffer mit HUGEL, Ultra Naté und Imael Angel bei rund 142–143 Sekunden wird nicht mehr als falscher Künstler verworfen.
- **Geprüft:** 272 Tests sowie First-Run, Performance/Opus und Browser-CI erfolgreich.

## 1.8.37 · YouTube-Altersgate, Schutzpausen und schonendere Auflösung

- **Altersbeschränkte Quellen sauber erkennen:** „Sign in to confirm your age“ wird nicht mehr als allgemeiner Bot-/429-Fehler behandelt. Bei Spotify wird die betroffene YouTube-Quelle als **altersbeschränkt** diagnostiziert und der nächste bereits gefundene, unabhängig verifizierte Kandidat geprüft. Es wird kein fremder Titel als Ersatz akzeptiert.
- **Direkte YouTube-Titel:** Eine altersbeschränkte Quelle wird als erwartbar nicht abspielbar protokolliert statt als generischer harter Player-Fehler. Eine Authentifizierung ist nur möglich, wenn der Server sie ausdrücklich über YOUTUBE_COOKIES_FILE und optional YOUTUBE_USER_AGENT bereitstellt.
- **Aktuellere yt-dlp-Strategie:** Neben dem Standard-Client wird mweb,default als begrenzter Fallback versucht; web_embedded bleibt als weiterer, nicht automatisch authentifizierter Fallback erhalten. web_safari wird nicht mehr als fest verdrahteter Zwischenversuch erzwungen.
- **Weniger YouTube-Rate-Limits:** yt-dlp erhält zwei Sekunden Abstand zwischen Extraktionsanfragen. Reine Audiodownloads verwenden zusätzlich eine begrenzte Wartezeit vor dem Download. Damit werden die in den Logs sichtbaren 429-/Schutzpausen nicht durch unnötige Request-Bursts verschärft.
- **Authentifizierung ohne Geheimnisse im Code:** Cookie-Datei und User-Agent werden ausschließlich über Umgebungsvariablen eingebunden. Die Werte werden nicht in Diagnosemeldungen geschrieben.
- **bgutil bleibt getrennt:** Ein nicht erreichbarer PO-Token-Dienst wird weiterhin als Infrastrukturstörung behandelt und nicht als falscher Song. Die erfolgreiche Wiederaufnahme nach dem NEEK – WAR-Fehler bleibt erhalten.
- **Geprüft:** Regressionstests für Altersgate, PO-Token-Fehler, aktuelle Clientstrategie, Request-Pacing, optionale Cookies und Spotify-Fallback-Diagnose ergänzt.

## 1.8.11 · Sanfte Übergänge zwischen Titeln

- **Echter Crossfade:** Normale Titelwechsel blenden über drei Sekunden mit einer Equal-Power-Kurve ineinander, statt den laufenden Song hart abzuschneiden.
- **Zweiter Audio-Deck:** Der Folgetitel wird parallel aufgelöst und als PCM gepuffert. Der Übergang startet erst, wenn genügend Audiodaten bereitstehen.
- **Sicherer Rückfall:** Ist der nächste Titel nicht rechtzeitig bereit, läuft der aktuelle Titel vollständig aus und der Player wechselt anschließend normal weiter.
- **Manuelles Weiter:** Skip und „jetzt abspielen“ verwenden einen kurzen Übergang von rund 800 Millisekunden, damit Bedienung direkt bleibt, aber nicht mehr abrupt klingt.
- **Reconnect bleibt getrennt:** Seek, Pause/Resume und technische YouTube-/Netzwerk-Wiederverbindungen desselben Titels lösen keinen Song-Crossfade aus. Die 403-Schutzpause und positionsgenaue Wiederaufnahme bleiben erhalten.
- **Updatefähig:** Versionsanzeige und Updateerkennung stehen auf 1.8.11, sodass bestehende 1.8.10-Installationen das Update über **System → Update** erkennen.
- **Geprüft:** Backendtests, Player-Performance-/Opus-Smoke-Test, First-Run-Prüfung, Installer-Syntax und vollständiger Dashboard-Browsertest liefen in GitHub CI erfolgreich.

## 1.8.10 · YouTube-Schutzpause und zuverlässige Wiederverbindung

- **Warteschlange erhalten:** Bei YouTube-Bot-Prüfung oder Zugriffslimit pausieren Suche, Vorladen und Medienauflösung gemeinsam. Erneute Versuche erfolgen nach einer Minute, bei fortgesetzter Sperre mit steigenden Abständen bis zehn Minuten. Lokale Dateien und Radio bleiben unabhängig nutzbar.
- **Richtiger Titel:** Wiederverbindung und Spulen setzen auch im Zufallsmodus denselben Titel fort, statt einen anderen Song an dessen Abspielposition zu starten.
- **403-Fehler:** Bei abgewiesenen Online-Audioadressen löst der Player die Quelle neu auf. Veraltete Vorladedaten werden verworfen; Radios behalten ihre bisherige Wiederverbindung.
- **Ehrliche Meldungen:** „Wiederhergestellt“ erscheint erst, wenn tatsächlich Audiodaten ausgegeben werden. Nicht jeder Auflösungsfehler wird als 60-Sekunden-Zeitüberschreitung bezeichnet.
- **Datenschutz:** Vollständige Medienadressen werden aus Player-Diagnosen entfernt, damit Signaturen und Adressparameter nicht in neuen Protokolleinträgen landen.
- **Grenze:** Eine externe YouTube-Sperre wird dadurch nicht aufgehoben. Der Bot wartet schonend und verliert dabei keine Wartetitel; Zugangsdaten oder Cookies werden nicht automatisch übernommen.

## 1.8.9 · Mehr Künstlerwechsel, keine Slowed-Vorschläge

- **Normales Tempo:** Der persönliche Mix nimmt keine ausdrücklich als „Slowed“, „Super Slowed“, „Slow Version“ oder „verlangsamt“ bezeichneten Varianten auf. Das gilt auch für gelernte Favoriten und wiederhergestellte Autoplay-Titel. Manuelle Auswahl und der reine Playlist-Modus bleiben unverändert.
- **Auch bei Spotify:** Für persönliche Autoplay-Titel werden verlangsamte YouTube-Ersatzquellen nicht verwendet, auch nicht aus dem Auflösungscache.
- **Gemeinsame Künstlerverteilung:** Laufender Titel, vorhandene Warteschlange, gelernte Favoriten und Neuentdeckungen werden zusammen berücksichtigt. Ziel sind höchstens zwei Titel je Künstler bei zehn Wartetiteln und keine direkten Künstlerwiederholungen, sofern passende Alternativen vorliegen. Gemeinsame Künstler-Credits zählen mit.
- **Kein Suchpuffer-Stau:** Ein Vorrat voller bereits häufig vertretener Künstler verhindert neue Suchen nicht mehr. Auch spätere Treffer der begrenzten Suchseite bleiben verfügbar; der Vorrat ist weiterhin begrenzt.
- **Kleine Profile bleiben nutzbar:** Wenn beide Vorräte keine Künstleralternative bieten, wird nur die Künstlerhäufigkeit gelockert. Stilprüfung, Slowed-Filter und Sechs-Minuten-Grenze bleiben bestehen.
- **Geprüft:** Zusätzliche Regressionstests für verlangsamte Varianten, Zusammenarbeit mehrerer Künstler, stark einseitige Suchergebnisse, wiederholtes Nachfüllen und Neustart.

## 1.8.8 · Persönlicher Autoplay-Mix

- **Fünf bekannte + fünf neue:** Die Warteschlange mischt gelernte Songs direkt aus dem eigenen Musikprofil mit neuen passenden Titeln. Bei unzureichenden neuen Treffern werden verfügbare gelernte Favoriten verwendet.
- **Strengere Auswahl:** Suchpositionen und Uploadkanäle gelten nicht mehr als Nachweis für passende Künstler oder Musikrichtungen. Erkennbare Stilkonflikte werden abgewiesen.
- **Kein selbst erzeugter Geschmack:** Automatische Vorschläge erweitern das Profil erst nach bewusster Bestätigung. Alte, ausschließlich durch automatische Wiedergabe entstandene Einträge erhalten keinen positiven Geschmackseinfluss.
- **Abwechslung:** Favoriten rotieren durch die gelernte Bibliothek; neue Titel bleiben auch nach einem Neustart gegen kurzfristige Wiederholung geschützt.
- **Stilerkennung:** Up-Tempo-Schreibweisen und Hardtekk ergänzt.
- **Updates:** Versionsanzeige und Updateerkennung auf 1.8.8, Installer mit erneuter Abfrage des aktuellen Hauptzweigs und Rollback auch nach fehlgeschlagener Startprüfung.
- **Übersicht:** GitHub-Startseite neu geordnet, Funktionen und Grenzen aktualisiert, alte Audit- und Releaseberichte als Archiv gekennzeichnet.

Die Auswahl basiert auf Titel- und Künstlerangaben. Bei zehn Wartetiteln gilt die 5+5-Verteilung, wenn genügend passende, unterschiedliche Titel verfügbar sind.

Frühere Ergebnisse: [Release-Archiv 1.8.7](docs/release-v1.8.7.md).
