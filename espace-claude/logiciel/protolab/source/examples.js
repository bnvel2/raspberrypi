/* ProtoLab — exemples de montages prêts à simuler */
'use strict';
PL.EXAMPLES = (function () {
  // trou de la plaque (origine de la plaque en 0,0) : 'a1' … 'j30'
  function H(s) { var r = 'abcdefghij'.indexOf(s[0]); var c = parseInt(s.slice(1), 10) - 1; return [c, r < 5 ? r : r + 2]; }
  var RAIL = { '+h': -3, '-h': -2, '+b': 13, '-b': 14 };
  function R(name, x) { return [x, RAIL[name]]; }
  var RED = '#e03131', BLK = '#222', BLU = '#2a7de1', YEL = '#f2c200', GRN = '#2f9e44', ORA = '#f08c00', WHT = '#dee2e6';

  function base(name, notes) {
    var p = PL.newProject(); p.name = name; p.notes = notes || '';
    PL.addPart(p, 'bb-half', null, [0, 0, 0]);
    PL.addPart(p, 'pcbboard', null, null, { pcb: [0, 0, 0] });
    return p;
  }
  function batt(p, kind) {
    var b = PL.addPart(p, 'battery', { kind: kind || '9V' }, [-6, -3, 0]);
    PL.addWire(p, 'bb', [[-6, -3], [-4, -6], [1, -6], [1, -3]], RED);
    PL.addWire(p, 'bb', [[-5, -3], [-3, -5], [2, -5], [2, -2]], BLK);
    return b;
  }
  function W(p, a, b, c) { return PL.addWire(p, 'bb', [a, b], c); }

  var ex = [];

  ex.push({ name: 'LED + résistance', desc: 'Le circuit de base : une pile 9 V, une résistance de 330 Ω et une LED rouge. Lancez la simulation puis changez la résistance (ex. 47 Ω) pour voir la LED griller.', build: function () {
    var p = base('LED et résistance', 'I = (9 − 1,9) / 330 ≈ 21 mA');
    batt(p);
    PL.addPart(p, 'resistor', { R: 330 }, [5, -3, 90]);
    PL.addPart(p, 'led', { color: 'rouge' }, [5, 3, 0]);
    W(p, [6, 0], [7, -2], BLK);
    return p;
  } });

  ex.push({ name: 'Diviseur de tension + multimètre', desc: 'Deux résistances en série : U2 = U × R2 / (R1 + R2). Le multimètre (voltmètre) mesure la tension aux bornes de R2.', build: function () {
    var p = base('Diviseur de tension');
    batt(p);
    PL.addPart(p, 'resistor', { R: 10000 }, [5, -3, 90]);
    PL.addPart(p, 'resistor', { R: 4700 }, [5, 3, 90]);
    W(p, [5, 11], [5, 14], BLK);
    W(p, [4, -2], [4, 14], BLK);
    PL.addPart(p, 'multimeter', { mode: 'V' }, [10, 24, 0]);
    W(p, [5, 4], [13, 24], RED);
    W(p, [7, 14], [10, 24], BLK);
    return p;
  } });

  ex.push({ name: 'Clignotant NE555', desc: 'Le NE555 en astable fait clignoter une LED (≈ 0,7 Hz avec R1 = 1 kΩ, R2 = 10 kΩ, C = 100 µF). L’oscilloscope montre la sortie (jaune) et la charge du condensateur (bleu).', build: function () {
    var p = base('Clignotant NE555', 'f = 1,44 / ((R1 + 2·R2)·C)');
    batt(p);
    W(p, [3, -3], [3, 13], RED); W(p, [4, -2], [4, 14], BLK);
    PL.addPart(p, 'ne555', null, [10, 7, 0]);
    W(p, [10, 0], [10, -3], RED);          // VCC
    W(p, [10, 11], [11, 14], BLK);         // GND
    W(p, [13, 11], [13, 13], RED);         // RESET -> +
    PL.addPart(p, 'resistor', { R: 1000 }, [11, -3, 90]);   // R1 : + -> DIS
    PL.addPart(p, 'resistor', { R: 10000 }, [11, 3, 0]);    // R2 : DIS -> col16
    W(p, [15, 2], [12, 2], YEL);                             // -> THR
    W(p, [12, 0], [11, 8], YEL);                             // THR -> TRIG
    PL.addPart(p, 'ecap', { C: 100e-6, Vmax: 16 }, [18, 9, 0]);
    W(p, [11, 9], [18, 10], YEL);
    W(p, [19, 11], [19, 14], BLK);
    PL.addPart(p, 'resistor', { R: 330 }, [12, 9, 0]);
    PL.addPart(p, 'led', { color: 'vert' }, [16, 10, 0]);
    W(p, [17, 11], [17, 14], BLK);
    PL.addPart(p, 'scope', { tdiv: 0.5, vdiv: 2 }, [24, 24, 0]);
    W(p, [12, 10], [24, 24], YEL);
    W(p, [18, 11], [26, 24], BLU);
    W(p, [23, 14], [28, 24], BLK);
    return p;
  } });

  ex.push({ name: 'Monostable NE555 + bouton (simulation puis typon)', desc: 'Le NE555 en monostable : un appui sur le bouton BP1 (broche 2 TRIG mise à la masse) allume la LED pendant T = 1,1 × R1 × C1 = 1,1 × 100 kΩ × 47 µF ≈ 5,2 s, puis elle s’éteint seule. 1) Lancez la simulation et cliquez sur le bouton. 2) Onglet Circuit imprimé : la carte est déjà routée, choisissez « Typon cuivre dessous » ou « Plan d’implantation » dans la liste Vue.', build: function () {
    var p = base('Monostable NE555', 'Monostable NE555 déclenché par bouton-poussoir.\nT = 1,1 × R1 × C1 = 1,1 × 100 kΩ × 47 µF ≈ 5,2 s.\nR2 (10 kΩ) maintient TRIG (broche 2) à +9 V au repos ; l’appui sur BP1 la met à 0 V : la sortie (broche 3) passe à l’état haut et C1 se charge à travers R1. Quand la tension de C1 atteint 2/3 de Vcc (6 V), la sortie retombe et DIS (broche 7) décharge C1.\nOscilloscope : voie 1 = sortie, voie 2 = tension de C1.\nC2 (10 nF) sur CTRL (broche 5) évite les déclenchements parasites.');
    batt(p);
    W(p, [3, -3], [3, 13], RED); W(p, [4, -2], [4, 14], BLK);
    PL.addPart(p, 'ne555', null, [10, 7, 0]);
    W(p, [10, 0], [10, -3], RED);          // VCC (8)
    W(p, [10, 11], [10, 14], BLK);         // GND (1)
    W(p, [13, 11], [13, 13], RED);         // RESET (4) -> +
    PL.addPart(p, 'resistor', { R: 100000 }, [11, -3, 90]);  // R1 : + -> DIS
    W(p, [11, 2], [12, 2], YEL);                             // DIS (7) - THR (6)
    PL.addPart(p, 'ecap', { C: 47e-6, Vmax: 16 }, [15, 2, 0]); // C1
    W(p, [12, 1], [15, 1], YEL);
    W(p, [16, 0], [16, -2], BLK);
    PL.addPart(p, 'cap', { C: 10e-9 }, [13, 0, 0]);          // C2 sur CTRL (5)
    W(p, [14, 1], [14, -2], BLK);
    PL.addPart(p, 'button', null, [6, 7, 0]);                // BP1 déclencheur
    W(p, [6, 11], [5, 14], BLK);
    W(p, [8, 10], [11, 10], ORA);                            // -> TRIG (2)
    PL.addPart(p, 'resistor', { R: 10000 }, [11, 13, 270]);  // R2 : rappel de TRIG au +
    PL.addPart(p, 'resistor', { R: 330 }, [12, 9, 0]);       // R3 : sortie -> LED
    PL.addPart(p, 'led', { color: 'rouge' }, [16, 10, 0]);
    W(p, [17, 11], [17, 14], BLK);
    PL.addPart(p, 'scope', { tdiv: 1, vdiv: 2 }, [22, 24, 0]);
    W(p, [12, 10], [22, 24], YEL);
    W(p, [15, 0], [24, 24], BLU);
    W(p, [20, 14], [26, 24], BLK);
    p.parts.filter(function (q) { return q.type === 'pcbboard'; })[0].props.layers = 1; // simple face : typon unique à insoler
    if (PL.Router) { try { PL.Router.place(p, 'pcb'); var o = PL.Router.auto(p, 'pcb'); if (o && o.prj) p = o.prj; } catch (e) {}
      try { PL.Router.place(p, 'sch'); var o2 = PL.Router.auto(p, 'sch'); if (o2 && o2.prj) p = o2.prj; } catch (e) {} }
    return p;
  } });

  ex.push({ name: 'Veilleuse automatique (LDR + transistor)', desc: 'Quand la lumière baisse, la résistance de la LDR augmente, la tension de base monte et le transistor BC547 allume la LED. Baissez l’éclairement de la LDR dans l’inspecteur pendant la simulation.', build: function () {
    var p = base('Veilleuse automatique');
    batt(p);
    W(p, [3, -3], [3, 13], RED); W(p, [4, -2], [4, 14], BLK);
    PL.addPart(p, 'resistor', { R: 47000 }, [5, -3, 90]);
    PL.addPart(p, 'ldr', { lux: 300 }, [5, 3, 0]);
    W(p, [6, 0], [7, -2], BLK);
    PL.addPart(p, 'npn547', null, [10, 7, 0]);
    W(p, [5, 2], [11, 8], ORA);
    W(p, [12, 11], [13, 14], BLK);
    PL.addPart(p, 'resistor', { R: 470 }, [16, 13, 270]);
    PL.addPart(p, 'led', { color: 'jaune' }, [16, 10, 0]);
    W(p, [17, 11], [10, 9], GRN);
    return p;
  } });

  ex.push({ name: 'Régulateur 7805', desc: 'Le 7805 transforme les 9 V de la pile en 5 V stables, avec ses condensateurs de découplage. Le multimètre mesure la sortie.', build: function () {
    var p = base('Alimentation 5 V régulée');
    batt(p);
    W(p, [4, -2], [4, 14], BLK);
    PL.addPart(p, 'lm7805', null, [10, 7, 0]);
    W(p, [10, -3], [10, 8], RED);
    W(p, [11, 11], [11, 14], BLK);
    PL.addPart(p, 'cap', { C: 330e-9 }, [10, 10, 0]);
    PL.addPart(p, 'cap', { C: 100e-9 }, [12, 10, 0]);
    W(p, [13, 11], [13, 14], BLK);
    PL.addPart(p, 'resistor', { R: 330 }, [12, 8, 0]);
    PL.addPart(p, 'led', { color: 'bleu' }, [16, 9, 0]);
    W(p, [17, 11], [17, 14], BLK);
    PL.addPart(p, 'multimeter', { mode: 'V' }, [20, 24, 0]);
    W(p, [19, 14], [20, 24], BLK);
    W(p, [12, 11], [23, 24], RED);
    return p;
  } });

  function SK(i) { return PL.Arduino.SKETCHES[i].code; }
  ex.push({ name: 'Arduino Nano « Blink » (programme)', desc: 'Le Nano exécute le programme Blink : la broche D13 (et la LED « L » de la carte) clignote et allume une LED externe à travers 220 Ω. Onglet « Programme Arduino » en bas : modifiez les delay() puis cliquez sur « Téléverser ».', build: function () {
    var p = base('Arduino Blink', 'Programme : onglet « Programme Arduino » en bas de l’écran.\nModifiez par exemple delay(1000) en delay(200), puis cliquez sur « Téléverser ».');
    PL.addPart(p, 'nano', { mode: 'prog', code: SK(0) }, [2, 9, 0]);
    PL.addPart(p, 'resistor', { R: 220 }, [16, 1, 0]);
    PL.addPart(p, 'led', { color: 'rouge' }, [20, 2, 0]);
    W(p, [21, 0], [21, -2], BLK);
    W(p, [3, 0], [2, -2], BLK);
    return p;
  } });
  ex.push({ name: 'Arduino Uno : LED clignotante', desc: 'Une carte Arduino Uno reliée à la plaque d’essai : D13 → 220 Ω → LED → GND. Le programme Blink est déjà téléversé ; ouvrez l’onglet « Programme Arduino » pour le modifier.', build: function () {
    var p = base('Arduino Uno Blink', 'D13 → résistance 220 Ω → LED → GND.\nProgramme : onglet « Programme Arduino » en bas.');
    PL.addPart(p, 'uno', { mode: 'prog', code: SK(0) }, [0, 18, 0]);
    PL.addPart(p, 'resistor', { R: 220 }, [15, 9, 0]);
    PL.addPart(p, 'led', { color: 'rouge' }, [19, 10, 0]);
    W(p, [20, 11], [20, 14], BLK);
    W(p, [12, 18], [15, 11], YEL);   // D13
    W(p, [11, 18], [11, 14], BLK);   // GND
    return p;
  } });
  ex.push({ name: 'Arduino Uno : feux tricolores', desc: 'Trois LED (rouge D4, orange D3, verte D2) avec leurs résistances de 220 Ω. Le programme utilise une fonction feu() et affiche la couleur dans le moniteur série.', build: function () {
    var p = base('Feux tricolores Arduino', 'Rouge : D4 · Orange : D3 · Vert : D2, chacune avec une résistance de 220 Ω vers GND.\nOuvrez le « Moniteur série » pendant la simulation.');
    PL.addPart(p, 'uno', { mode: 'prog', code: SK(3) }, [0, 18, 0]);
    [[19, 'rouge', 22], [22, 'orange', 23], [25, 'vert', 24]].forEach(function (q) {
      PL.addPart(p, 'led', { color: q[1] }, [q[0], 8, 0]);
      PL.addPart(p, 'resistor', { R: 220 }, [q[0] + 1, 14, 270]);
      W(p, [q[2], 18], [q[0], 11], q[1] === 'rouge' ? RED : q[1] === 'orange' ? ORA : GRN);
    });
    W(p, [11, 18], [11, 14], BLK);
    return p;
  } });
  ex.push({ name: 'Arduino Nano : potentiomètre → LED (MLI) + moniteur série', desc: 'Le potentiomètre (curseur sur A0) règle la luminosité de la LED sur D9 par analogWrite (MLI). La valeur lue et la tension sont affichées dans le moniteur série. Tournez le potentiomètre (molette ou inspecteur) pendant la simulation.', build: function () {
    var p = base('Potentiomètre et MLI', 'A0 = curseur du potentiomètre (0 … 5 V) → analogRead 0 … 1023.\nD9 (MLI) → 220 Ω → LED.\nOuvrez le « Moniteur série » pendant la simulation.');
    PL.addPart(p, 'nano', { mode: 'prog', code: SK(2) }, [2, 9, 0]);
    PL.addPart(p, 'pot', { R: 10000, pos: 0.5 }, [20, 1, 0]);
    W(p, [5, 0], [5, -3], RED);     // 5V → rail +
    W(p, [3, 0], [3, -2], BLK);     // GND → rail −
    W(p, [20, 0], [20, -3], RED);
    W(p, [22, 0], [22, -2], BLK);
    W(p, [21, 2], [13, 1], YEL);    // curseur → A0
    PL.addPart(p, 'resistor', { R: 220 }, [13, 11, 0]);
    PL.addPart(p, 'led', { color: 'vert' }, [17, 10, 0]);
    W(p, [18, 11], [19, 14], BLK);
    W(p, [1, -2], [1, 14], BLK);
    return p;
  } });
  function SKN(re) { return PL.Arduino.SKETCHES.filter(function (k) { return re.test(k.name); })[0].code; }
  ex.push({ name: 'Arduino Uno : station météo (DHT22 + écran LCD I2C)', desc: 'Le capteur DHT22 (broche D2) mesure la température et l’humidité, affichées sur l’écran LCD 16×2 I2C (SDA → A4, SCL → A5) et dans le moniteur série. Pendant la simulation, réglez la température et l’humidité du DHT22 dans l’inspecteur.', build: function () {
    var p = base('Station météo', 'DHT22 : VCC → +5 V, DATA → D2, GND → GND.\nLCD I2C (0x27) : GND, VCC → 5 V, SDA → A4, SCL → A5.\nBibliothèques : DHT.h et LiquidCrystal_I2C.h.');
    PL.addPart(p, 'uno', { mode: 'prog', code: SKN(/^DHT22/) }, [0, 18, 0]);
    PL.addPart(p, 'dht', { type: 22, T: 21.5, H: 48 }, [10, 7, 0]);
    PL.addPart(p, 'lcd', { iface: 'i2c', addr: 0x27, size: '16x2', color: 'bleu' }, [33, 12, 0]);
    W(p, [13, 37], [13, 13], RED); W(p, [14, 37], [14, 14], BLK);          // 5 V et GND de l'Uno → rails du bas
    W(p, [10, 11], [10, 13], RED); W(p, [13, 11], [11, 14], BLK);          // alimentation du DHT22
    W(p, [11, 10], [24, 18], YEL);                                          // DATA → D2
    W(p, [34, 12], [29, 13], RED); W(p, [33, 12], [28, 14], BLK);          // alimentation du LCD
    W(p, [35, 12], [22, 37], BLU); W(p, [36, 12], [23, 37], GRN);          // SDA → A4, SCL → A5
    return p;
  } });
  ex.push({ name: 'Arduino Uno : servomoteur commandé par un potentiomètre', desc: 'Le potentiomètre (curseur sur A0) règle l’angle du servomoteur SG90 (commande sur D9) de 0 à 180°. Tournez le potentiomètre pendant la simulation (molette ou inspecteur) ; le servo suit à sa vitesse réelle (0,1 s pour 60°).', build: function () {
    var p = base('Servo et potentiomètre', 'Servo SG90 : marron → GND, rouge → +5 V, orange → D9.\nPotentiomètre : extrémités sur +5 V et GND, curseur sur A0.\nBibliothèque : Servo.h');
    PL.addPart(p, 'uno', { mode: 'prog', code: SKN(/potentiom.*Servo|Servomoteur command/) }, [0, 18, 0]);
    PL.addPart(p, 'servo', null, [20, 8, 0]);
    PL.addPart(p, 'pot', { R: 10000, pos: 0.3 }, [5, 8, 0]);
    W(p, [13, 37], [13, 13], RED); W(p, [14, 37], [14, 14], BLK);
    W(p, [20, 11], [20, 14], BLK); W(p, [21, 11], [21, 13], RED); W(p, [22, 10], [16, 18], ORA);  // servo : GND, +5 V, D9
    W(p, [5, 10], [5, 13], RED); W(p, [7, 10], [7, 14], BLK); W(p, [6, 10], [18, 37], YEL);       // potentiomètre → A0
    return p;
  } });
  ex.push({ name: 'Arduino Nano : écran OLED SSD1306 (I2C)', desc: 'Le Nano affiche un texte, un compteur et une barre de progression sur l’écran OLED 128 × 64 (bibliothèques Adafruit_SSD1306 et Adafruit_GFX). SDA → A4, SCL → A5, adresse 0x3C.', build: function () {
    var p = base('Écran OLED', 'OLED SSD1306 I2C : GND, VCC → 5 V, SCL → A5, SDA → A4 (adresse 0x3C).');
    PL.addPart(p, 'nano', { mode: 'prog', code: SKN(/^OLED/) }, [2, 9, 0]);
    PL.addPart(p, 'oled', { addr: 0x3C, color: 'bleu' }, [20, 1, 0]);
    W(p, [5, 0], [5, -3], RED); W(p, [3, 0], [3, -2], BLK);
    W(p, [20, 0], [20, -2], BLK); W(p, [21, 0], [21, -3], RED);
    W(p, [22, 2], [8, 2], GRN); W(p, [23, 3], [9, 1], BLU);   // SCL → A5, SDA → A4
    return p;
  } });
  ex.push({ name: 'Arduino Uno : thermomètre DS18B20 (1-Wire)', desc: 'La sonde DS18B20 (DQ sur D4, résistance de tirage 4,7 kΩ vers +5 V) est lue avec les bibliothèques OneWire et DallasTemperature ; la température s’affiche dans le moniteur série. Supprimez la résistance de 4,7 kΩ pour voir l’erreur « −127 °C ».', build: function () {
    var p = base('Thermomètre DS18B20', 'DS18B20 (face plate vers soi) : GND, DQ, VDD.\nDQ → D4 et 4,7 kΩ entre DQ et +5 V.');
    PL.addPart(p, 'uno', { mode: 'prog', code: SKN(/^DS18B20/) }, [0, 18, 0]);
    PL.addPart(p, 'ds18b20', { T: 23.5 }, [14, 8, 0]);
    PL.addPart(p, 'resistor', { R: 4700 }, [15, 13, 270]);
    W(p, [13, 37], [13, 13], RED); W(p, [14, 37], [14, 14], BLK);
    W(p, [14, 10], [13, 14], BLK); W(p, [16, 10], [16, 13], RED); W(p, [15, 11], [22, 18], YEL);
    return p;
  } });
  ex.push({ name: 'ESP32 : potentiomètre (ADC) et variateur de LED (MLI ledc)', desc: 'Carte ESP32 DevKit : le potentiomètre sur GPIO34 est lu en 12 bits (0-4095) et règle la luminosité de la LED sur GPIO18 par MLI (ledcWrite). Valeurs affichées dans le moniteur série (115200 bauds, Serial.printf). Attention : l’ESP32 fonctionne en 3,3 V.', build: function () {
    var p = base('ESP32 variateur', 'Potentiomètre : 3,3 V, GND, curseur → GPIO34 (entrée analogique).\nGPIO18 → 220 Ω → LED → GND.\nRails : 3,3 V de l’ESP32 (pas 5 V !).');
    PL.addPart(p, 'esp32', { mode: 'prog', code: SKN(/^ESP32 : potentiom/) }, [2, 9, 0]);
    W(p, [2, 2], [2, -3], RED); W(p, [3, 2], [3, -2], BLK);          // 3V3 et GND → rails du haut
    W(p, [1, -3], [1, 13], RED); W(p, [26, -2], [26, 14], BLK);      // rails du bas
    W(p, [10, 3], [20, 3], YEL);                                      // GPIO18
    PL.addPart(p, 'resistor', { R: 220 }, [20, 1, 0]);
    PL.addPart(p, 'led', { color: 'vert' }, [24, 2, 0]);
    W(p, [25, 0], [25, -2], BLK);
    PL.addPart(p, 'pot', { R: 10000, pos: 0.6 }, [20, 8, 0]);
    W(p, [20, 10], [20, 13], RED); W(p, [22, 10], [22, 14], BLK); W(p, [21, 11], [13, 10], BLU);  // curseur → GPIO34
    return p;
  } });
  ex.push({ name: 'ESP32 : connexion WiFi (simulée)', desc: 'L’ESP32 se « connecte » au réseau WiFi (connexion simulée, sans accès réseau réel), affiche son adresse IP dans le moniteur série puis allume sa LED bleue (GPIO2).', build: function () {
    var p = base('ESP32 WiFi', 'Le WiFi est simulé : WiFi.begin(), WiFi.status(), WiFi.localIP(), WiFi.RSSI()…');
    PL.addPart(p, 'esp32', { mode: 'prog', code: SKN(/^ESP32 : connexion WiFi/) }, [2, 9, 0]);
    return p;
  } });
  ex.push({ name: 'Chenillard NE555 + CD4017', desc: 'Le NE555 produit une horloge (≈ 7 Hz) ; à chaque front, le compteur CD4017 allume la LED suivante. Une seule LED est allumée à la fois : une seule résistance de 470 Ω suffit, sur le rail du bas qui sert de cathode commune.', build: function () {
    var p = PL.newProject(); p.name = 'Chenillard 10 LED';
    PL.addPart(p, 'bb-full', null, [0, 0, 0]);
    PL.addPart(p, 'pcbboard', null, null, { pcb: [0, 0, 0] });
    batt(p);
    W(p, [3, -3], [3, 13], RED);
    // NE555 (broche 1 en f9)
    PL.addPart(p, 'ne555', null, [8, 7, 0]);
    W(p, [8, 0], [7, -3], RED);            // VCC
    W(p, [8, 10], [8, -2], BLK);           // GND -> rail − du haut
    W(p, [11, 11], [11, 13], RED);         // RESET
    PL.addPart(p, 'resistor', { R: 1000 }, [9, -3, 90]);
    PL.addPart(p, 'resistor', { R: 10000 }, [9, 3, 0]);
    W(p, [13, 2], [10, 2], YEL);
    W(p, [10, 0], [9, 8], YEL);
    PL.addPart(p, 'ecap', { C: 10e-6, Vmax: 16 }, [14, 10, 0]);
    W(p, [9, 9], [14, 9], YEL);
    W(p, [15, 11], [15, -2], BLK);
    // CD4017 (broche 1 en f21)
    PL.addPart(p, 'cd4017', null, [20, 7, 0]);
    W(p, [20, 0], [19, -3], RED);          // VDD
    W(p, [21, 0], [21, -2], BLK);          // RST
    W(p, [23, 0], [23, -2], BLK);          // EN
    W(p, [27, 10], [27, -2], BLK);         // VSS
    W(p, [10, 9], [22, 1], ORA);           // horloge
    var src = [[22, 8], [21, 8], [23, 8], [26, 8], [26, 2], [20, 8], [24, 8], [25, 8], [27, 2], [25, 2]];
    var cols = ['rouge', 'orange', 'jaune', 'vert', 'bleu', 'blanc', 'rouge', 'orange', 'jaune', 'vert'];
    var wc = [RED, ORA, YEL, GRN, BLU, WHT, RED, ORA, YEL, GRN];
    for (var k = 0; k < 10; k++) {
      var a = 30 + 2 * k;
      PL.addPart(p, 'led', { color: cols[k] }, [a, 10, 0]);
      W(p, src[k], [a, k % 2 ? 9 : 8], wc[k]);
      W(p, [a + 1, 11], [a + 1, 14], BLK);
    }
    PL.addPart(p, 'resistor', { R: 470 }, [59, 14, 270]);
    W(p, [59, 7], [59, -2], BLK);
    return p;
  } });

  ex.push({ name: 'Relais : un bouton commande un moteur', desc: 'Le bouton BP1 pilote un transistor qui alimente la bobine du relais. Au repos, le contact NC allume la LED verte ; bouton appuyé, le relais bascule sur NO, la LED s’éteint et le moteur tourne. Cliquez sur le bouton (Maj + clic : il reste enfoncé).', build: function () {
    var p = base('Relais et moteur', 'Commande : BP1 -> R1 (1 kΩ) -> base du BC547, qui met la bobine du relais à la masse.\nD1 (1N4007) est la diode de roue libre : elle absorbe la surtension de la bobine à l’ouverture.\nPuissance : le commun (COM) est au +. Repos : COM-NC, la LED verte est allumée. Travail : COM-NO, le moteur tourne.\nÀ essayer : comparer le courant de la base et celui du moteur.');
    batt(p, '4.5V');
    W(p, [3, -3], [3, 13], RED); W(p, [4, -2], [4, 14], BLK);
    PL.addPart(p, 'button', null, [6, 7, 0]);
    W(p, [6, 11], [7, 13], RED);
    PL.addPart(p, 'resistor', { R: 1000 }, [8, 9, 0]);        // R1 : bouton -> base
    PL.addPart(p, 'npn547', null, [11, 7, 0]);                // C = 11, B = 12, E = 13
    W(p, [13, 11], [13, 14], BLK);
    PL.addPart(p, 'relay', { Vn: 5 }, [14, 10, 0]);
    W(p, [14, 11], [14, 13], RED);                            // bobine 1 -> +
    W(p, [11, 8], [14, 2], ORA);                              // bobine 2 -> collecteur
    PL.addPart(p, 'd1n4007', null, [14, 1, 270]);             // roue libre : cathode au +
    W(p, [15, 11], [15, 13], RED);                            // COM -> +
    PL.addPart(p, 'motor', { Vn: 6 }, [25, -5, 0]);
    W(p, [21, 2], [25, -5], YEL);                             // NO -> moteur
    W(p, [26, -5], [26, -2], BLK);
    PL.addPart(p, 'resistor', { R: 150 }, [21, 11, 0]);       // NC -> LED verte
    PL.addPart(p, 'led', { color: 'vert' }, [25, 10, 0]);
    W(p, [26, 11], [26, 14], BLK);
    return p;
  } });

  return ex;
})();
