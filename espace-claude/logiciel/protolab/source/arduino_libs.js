// ================================================================ BIBLIOTHÈQUES ARDUINO SIMULÉES
// Constantes reprises des en-têtes des bibliothèques d'origine (LiquidCrystal, LiquidCrystal_I2C, rgb_lcd,
// Adafruit_SSD1306/GFX, DHT, dht, OneWire, DallasTemperature, DS18B20, AHT10) ; police 5×7 d'Adafruit-GFX (licence BSD).
(function (A) {
  'use strict';
  var HDR = {"LiquidCrystal":{"LCD_CLEARDISPLAY":1,"LCD_RETURNHOME":2,"LCD_ENTRYMODESET":4,"LCD_DISPLAYCONTROL":8,"LCD_CURSORSHIFT":16,"LCD_FUNCTIONSET":32,"LCD_SETCGRAMADDR":64,"LCD_SETDDRAMADDR":128,"LCD_ENTRYRIGHT":0,"LCD_ENTRYLEFT":2,"LCD_ENTRYSHIFTINCREMENT":1,"LCD_ENTRYSHIFTDECREMENT":0,"LCD_DISPLAYON":4,"LCD_DISPLAYOFF":0,"LCD_CURSORON":2,"LCD_CURSOROFF":0,"LCD_BLINKON":1,"LCD_BLINKOFF":0,"LCD_DISPLAYMOVE":8,"LCD_CURSORMOVE":0,"LCD_MOVERIGHT":4,"LCD_MOVELEFT":0,"LCD_8BITMODE":16,"LCD_4BITMODE":0,"LCD_2LINE":8,"LCD_1LINE":0,"LCD_5x10DOTS":4,"LCD_5x8DOTS":0},"LiquidCrystal_I2C":{"LCD_CLEARDISPLAY":1,"LCD_RETURNHOME":2,"LCD_ENTRYMODESET":4,"LCD_DISPLAYCONTROL":8,"LCD_CURSORSHIFT":16,"LCD_FUNCTIONSET":32,"LCD_SETCGRAMADDR":64,"LCD_SETDDRAMADDR":128,"LCD_ENTRYRIGHT":0,"LCD_ENTRYLEFT":2,"LCD_ENTRYSHIFTINCREMENT":1,"LCD_ENTRYSHIFTDECREMENT":0,"LCD_DISPLAYON":4,"LCD_DISPLAYOFF":0,"LCD_CURSORON":2,"LCD_CURSOROFF":0,"LCD_BLINKON":1,"LCD_BLINKOFF":0,"LCD_DISPLAYMOVE":8,"LCD_CURSORMOVE":0,"LCD_MOVERIGHT":4,"LCD_MOVELEFT":0,"LCD_8BITMODE":16,"LCD_4BITMODE":0,"LCD_2LINE":8,"LCD_1LINE":0,"LCD_5x10DOTS":4,"LCD_5x8DOTS":0,"LCD_BACKLIGHT":8,"LCD_NOBACKLIGHT":0,"En":4,"Rw":2,"Rs":1},"rgb_lcd":{"LCD_ADDRESS":62,"RGB_ADDRESS":98,"RGB_ADDRESS_V5":48,"WHITE":0,"RED":1,"GREEN":2,"BLUE":3,"REG_MODE1":0,"REG_MODE2":1,"REG_OUTPUT":8,"LCD_CLEARDISPLAY":1,"LCD_RETURNHOME":2,"LCD_ENTRYMODESET":4,"LCD_DISPLAYCONTROL":8,"LCD_CURSORSHIFT":16,"LCD_FUNCTIONSET":32,"LCD_SETCGRAMADDR":64,"LCD_SETDDRAMADDR":128,"LCD_ENTRYRIGHT":0,"LCD_ENTRYLEFT":2,"LCD_ENTRYSHIFTINCREMENT":1,"LCD_ENTRYSHIFTDECREMENT":0,"LCD_DISPLAYON":4,"LCD_DISPLAYOFF":0,"LCD_CURSORON":2,"LCD_CURSOROFF":0,"LCD_BLINKON":1,"LCD_BLINKOFF":0,"LCD_DISPLAYMOVE":8,"LCD_CURSORMOVE":0,"LCD_MOVERIGHT":4,"LCD_MOVELEFT":0,"LCD_8BITMODE":16,"LCD_4BITMODE":0,"LCD_2LINE":8,"LCD_1LINE":0,"LCD_5x10DOTS":4,"LCD_5x8DOTS":0},"Adafruit_SSD1306":{"SSD1306_BLACK":0,"SSD1306_WHITE":1,"SSD1306_INVERSE":2,"SSD1306_MEMORYMODE":32,"SSD1306_COLUMNADDR":33,"SSD1306_PAGEADDR":34,"SSD1306_SETCONTRAST":129,"SSD1306_CHARGEPUMP":141,"SSD1306_SEGREMAP":160,"SSD1306_DISPLAYALLON_RESUME":164,"SSD1306_DISPLAYALLON":165,"SSD1306_NORMALDISPLAY":166,"SSD1306_INVERTDISPLAY":167,"SSD1306_SETMULTIPLEX":168,"SSD1306_DISPLAYOFF":174,"SSD1306_DISPLAYON":175,"SSD1306_COMSCANINC":192,"SSD1306_COMSCANDEC":200,"SSD1306_SETDISPLAYOFFSET":211,"SSD1306_SETDISPLAYCLOCKDIV":213,"SSD1306_SETPRECHARGE":217,"SSD1306_SETCOMPINS":218,"SSD1306_SETVCOMDETECT":219,"SSD1306_SETLOWCOLUMN":0,"SSD1306_SETHIGHCOLUMN":16,"SSD1306_SETSTARTLINE":64,"SSD1306_EXTERNALVCC":1,"SSD1306_SWITCHCAPVCC":2,"SSD1306_RIGHT_HORIZONTAL_SCROLL":38,"SSD1306_LEFT_HORIZONTAL_SCROLL":39,"SSD1306_VERTICAL_AND_RIGHT_HORIZONTAL_SCROLL":41,"SSD1306_VERTICAL_AND_LEFT_HORIZONTAL_SCROLL":42,"SSD1306_DEACTIVATE_SCROLL":46,"SSD1306_ACTIVATE_SCROLL":47,"SSD1306_SET_VERTICAL_SCROLL_AREA":163,"SSD1306_LCDWIDTH":96,"SSD1306_LCDHEIGHT":16},"Adafruit_GFX":{},"DHT":{},"dht":{"DHT_LIB_VERSION":"0.1.20","DHTLIB_OK":0,"DHTLIB_ERROR_CHECKSUM":-1,"DHTLIB_ERROR_TIMEOUT":-2,"DHTLIB_ERROR_CONNECT":-3,"DHTLIB_ERROR_ACK_L":-4,"DHTLIB_ERROR_ACK_H":-5,"DHTLIB_DHT11_WAKEUP":18,"DHTLIB_DHT_WAKEUP":1,"DHTLIB_DHT11_LEADING_ZEROS":1,"DHTLIB_DHT_LEADING_ZEROS":6,"DHTLIB_TIMEOUT":400},"OneWire":{"ONEWIRE_SEARCH":1,"ONEWIRE_CRC":1,"ONEWIRE_CRC8_TABLE":1,"ONEWIRE_CRC16":1},"DallasTemperature":{"DALLASTEMPLIBVERSION":"4.0.5","REQUIRESNEW":0,"REQUIRESALARMS":1,"DS18S20MODEL":16,"DS18B20MODEL":40,"DS1822MODEL":34,"DS1825MODEL":59,"DS28EA00MODEL":66,"DEVICE_DISCONNECTED_C":-127,"DEVICE_DISCONNECTED_F":-196.6,"DEVICE_DISCONNECTED_RAW":-7040,"DEVICE_FAULT_OPEN_C":-254,"DEVICE_FAULT_OPEN_F":-425.199982,"DEVICE_FAULT_OPEN_RAW":-32512,"DEVICE_FAULT_SHORTGND_C":-253,"DEVICE_FAULT_SHORTGND_F":-423.399994,"DEVICE_FAULT_SHORTGND_RAW":-32384,"DEVICE_FAULT_SHORTVDD_C":-252,"DEVICE_FAULT_SHORTVDD_F":-421.599976,"DEVICE_FAULT_SHORTVDD_RAW":-32256,"DEVICE_POWER_ON_RESET_C":-251,"DEVICE_POWER_ON_RESET_F":-419.799988,"DEVICE_POWER_ON_RESET_RAW":-32128,"DEVICE_INSUFFICIENT_POWER_C":-250,"DEVICE_INSUFFICIENT_POWER_F":-418.0,"DEVICE_INSUFFICIENT_POWER_RAW":-32000,"MAX_CONVERSION_TIMEOUT":750,"MAX_INITIALIZATION_RETRIES":3,"INITIALIZATION_DELAY_MS":50},"DS18B20":{"SEARCH_ROM":240,"READ_ROM":51,"MATCH_ROM":85,"SKIP_ROM":204,"ALARM_SEARCH":236,"CONVERT_T":68,"WRITE_SCRATCHPAD":78,"READ_SCRATCHPAD":190,"COPY_SCRATCHPAD":72,"RECALL":184,"READ_POWER_SUPPLY":180,"MODEL_DS1820":16,"MODEL_DS18S20":16,"MODEL_DS1822":34,"MODEL_DS18B20":40,"SIZE_SCRATCHPAD":9,"TEMP_LSB":0,"TEMP_MSB":1,"ALARM_HIGH":2,"ALARM_LOW":3,"CONFIGURATION":4,"CRC8":8,"RES_9_BIT":31,"RES_10_BIT":63,"RES_11_BIT":95,"RES_12_BIT":127,"CONV_TIME_9_BIT":94,"CONV_TIME_10_BIT":188,"CONV_TIME_11_BIT":375,"CONV_TIME_12_BIT":750},"AHT10":{"AHT10_ADDRESS_0X38":56,"AHT10_ADDRESS_0X39":57,"AHT10_INIT_CMD":225,"AHT20_INIT_CMD":190,"AHT10_START_MEASURMENT_CMD":172,"AHT10_NORMAL_CMD":168,"AHT10_SOFT_RESET_CMD":186,"AHT10_INIT_NORMAL_MODE":0,"AHT10_INIT_CYCLE_MODE":32,"AHT10_INIT_CMD_MODE":64,"AHT10_INIT_CAL_ENABLE":8,"AHT10_DATA_MEASURMENT_CMD":51,"AHT10_DATA_NOP":0,"AHT10_MEASURMENT_DELAY":80,"AHT10_POWER_ON_DELAY":40,"AHT10_CMD_DELAY":350,"AHT10_SOFT_RESET_DELAY":20,"AHT10_FORCE_READ_DATA":1,"AHT10_USE_READ_DATA":0,"AHT10_ERROR":255}};
  var FONT = [0,0,0,0,0,62,91,79,91,62,62,107,79,107,62,28,62,124,62,28,24,60,126,60,24,28,87,125,87,28,28,94,127,94,28,0,24,60,24,0,255,231,195,231,255,0,24,36,24,0,255,231,219,231,255,48,72,58,6,14,38,41,121,41,38,64,127,5,5,7,64,127,5,37,63,90,60,231,60,90,127,62,28,28,8,8,28,28,62,127,20,34,127,34,20,95,95,0,95,95,6,9,127,1,127,0,102,137,149,106,96,96,96,96,96,148,162,255,162,148,8,4,126,4,8,16,32,126,32,16,8,8,42,28,8,8,28,42,8,8,30,16,16,16,16,12,30,12,30,12,48,56,62,56,48,6,14,62,14,6,0,0,0,0,0,0,0,95,0,0,0,7,0,7,0,20,127,20,127,20,36,42,127,42,18,35,19,8,100,98,54,73,86,32,80,0,8,7,3,0,0,28,34,65,0,0,65,34,28,0,42,28,127,28,42,8,8,62,8,8,0,128,112,48,0,8,8,8,8,8,0,0,96,96,0,32,16,8,4,2,62,81,73,69,62,0,66,127,64,0,114,73,73,73,70,33,65,73,77,51,24,20,18,127,16,39,69,69,69,57,60,74,73,73,49,65,33,17,9,7,54,73,73,73,54,70,73,73,41,30,0,0,20,0,0,0,64,52,0,0,0,8,20,34,65,20,20,20,20,20,0,65,34,20,8,2,1,89,9,6,62,65,93,89,78,124,18,17,18,124,127,73,73,73,54,62,65,65,65,34,127,65,65,65,62,127,73,73,73,65,127,9,9,9,1,62,65,65,81,115,127,8,8,8,127,0,65,127,65,0,32,64,65,63,1,127,8,20,34,65,127,64,64,64,64,127,2,28,2,127,127,4,8,16,127,62,65,65,65,62,127,9,9,9,6,62,65,81,33,94,127,9,25,41,70,38,73,73,73,50,3,1,127,1,3,63,64,64,64,63,31,32,64,32,31,63,64,56,64,63,99,20,8,20,99,3,4,120,4,3,97,89,73,77,67,0,127,65,65,65,2,4,8,16,32,0,65,65,65,127,4,2,1,2,4,64,64,64,64,64,0,3,7,8,0,32,84,84,120,64,127,40,68,68,56,56,68,68,68,40,56,68,68,40,127,56,84,84,84,24,0,8,126,9,2,24,164,164,156,120,127,8,4,4,120,0,68,125,64,0,32,64,64,61,0,127,16,40,68,0,0,65,127,64,0,124,4,120,4,120,124,8,4,4,120,56,68,68,68,56,252,24,36,36,24,24,36,36,24,252,124,8,4,4,8,72,84,84,84,36,4,4,63,68,36,60,64,64,32,124,28,32,64,32,28,60,64,48,64,60,68,40,16,40,68,76,144,144,144,124,68,100,84,76,68,0,8,54,65,0,0,0,119,0,0,0,65,54,8,0,2,1,2,4,2,60,38,35,38,60,30,161,161,97,18,58,64,64,32,122,56,84,84,85,89,33,85,85,121,65,34,84,84,120,66,33,85,84,120,64,32,84,85,121,64,12,30,82,114,18,57,85,85,85,89,57,84,84,84,89,57,85,84,84,88,0,0,69,124,65,0,2,69,125,66,0,1,69,124,64,125,18,17,18,125,240,40,37,40,240,124,84,85,69,0,32,84,84,124,84,124,10,9,127,73,50,73,73,73,50,58,68,68,68,58,50,74,72,72,48,58,65,65,33,122,58,66,64,32,120,0,157,160,160,125,61,66,66,66,61,61,64,64,64,61,60,36,255,36,36,72,126,73,67,102,43,47,252,47,43,255,9,41,246,32,192,136,126,9,3,32,84,84,121,65,0,0,68,125,65,48,72,72,74,50,56,64,64,34,122,0,122,10,10,114,125,13,25,49,125,38,41,41,47,40,38,41,41,41,38,48,72,77,64,32,56,8,8,8,8,8,8,8,8,56,47,16,200,172,186,47,16,40,52,250,0,0,123,0,0,8,20,42,20,34,34,20,42,20,8,85,0,85,0,85,170,85,170,85,170,255,85,255,85,255,0,0,0,255,0,16,16,16,255,0,20,20,20,255,0,16,16,255,0,255,16,16,240,16,240,20,20,20,252,0,20,20,247,0,255,0,0,255,0,255,20,20,244,4,252,20,20,23,16,31,16,16,31,16,31,20,20,20,31,0,16,16,16,240,0,0,0,0,31,16,16,16,16,31,16,16,16,16,240,16,0,0,0,255,16,16,16,16,16,16,16,16,16,255,16,0,0,0,255,20,0,0,255,0,255,0,0,31,16,23,0,0,252,4,244,20,20,23,16,23,20,20,244,4,244,0,0,255,0,247,20,20,20,20,20,20,20,247,0,247,20,20,20,23,20,16,16,31,16,31,20,20,20,244,20,16,16,240,16,240,0,0,31,16,31,0,0,0,31,20,0,0,0,252,20,0,0,240,16,240,16,16,255,16,255,20,20,20,255,20,16,16,16,31,0,0,0,0,240,16,255,255,255,255,255,240,240,240,240,240,255,255,255,0,0,0,0,0,255,255,15,15,15,15,15,56,68,68,56,68,252,74,74,74,52,126,2,2,6,6,2,126,2,126,2,99,85,73,65,99,56,68,68,60,4,64,126,32,30,32,6,2,126,2,2,153,165,231,165,153,28,42,73,42,28,76,114,1,114,76,48,74,77,77,48,48,72,120,72,48,188,98,90,70,61,62,73,73,73,0,126,1,1,1,126,42,42,42,42,42,68,68,95,68,68,64,81,74,68,64,64,68,74,81,64,0,0,255,1,3,224,128,255,0,0,8,8,107,107,8,54,18,54,36,54,6,15,9,15,6,0,0,24,24,0,0,0,16,16,0,48,64,255,1,1,0,31,1,1,30,0,25,29,23,18,0,60,60,60,60,0,0,0,0,0];

  // ------------------------------------------------------------ outils
  function warn(R, k, m) { R.warnOnce(k, m); }
  function hex(a) { return '0x' + (a >>> 0).toString(16).toUpperCase(); }
  function nanWarn(R, k, m) { warn(R, k, m); return NaN; }
  function crc8(bytes, n) { var crc = 0; for (var i = 0; i < n; i++) { var b = bytes[i] & 255; for (var j = 0; j < 8; j++) { var mix = (crc ^ b) & 1; crc >>= 1; if (mix) crc ^= 0x8C; b >>= 1; } } return crc; }

  // ------------------------------------------------------------ écran LCD (contrôleur HD44780)
  function lcdState(dev) { var st = dev.st; if (!st.lcd) st.lcd = { cols: 16, rows: 2, buf: [], cg: [], cx: 0, cy: 0, disp: 1, cur: 0, blink: 0, bl: 1, shift: 0, ltr: 1, auto: 0, ver: 0, rgb: null }; return st.lcd; }
  function lcdClear(L) { L.buf = []; for (var r = 0; r < 4; r++) { L.buf[r] = []; for (var c = 0; c < 40; c++) L.buf[r][c] = 32; } L.cx = 0; L.cy = 0; L.shift = 0; L.ver++; }
  function makeLcd(R, kind, args) {
    var o = { dev: null, cols: 16, rows: 2, kind: kind, args: args, warnedNl: false };
    function L() { if (!o.dev) return null; if (!o.dev.powered()) return null; return lcdState(o.dev); }
    o.bind = function () {
      var d = null;
      if (kind === 'parallel') {
        var a = args, rs, en, data;
        if (a.length === 6) { rs = a[0]; en = a[1]; data = a.slice(2); }
        else if (a.length === 7) { rs = a[0]; en = a[2]; data = a.slice(3); }
        else if (a.length === 10) { rs = a[0]; en = a[1]; data = a.slice(6); }
        else { rs = a[0]; en = a[2]; data = a.slice(7); }
        d = R.pinDev(rs, ['lcd'], 'rs');
        if (!d) { warn(R, 'lcdrs', 'LiquidCrystal : aucun écran LCD dont la broche RS est reliée à la broche ' + rs + ' de la carte (vérifiez le câblage et l’ordre des paramètres : RS, E, D4, D5, D6, D7)'); return; }
        if (d.node('e') !== R.pinNode(en)) { warn(R, 'lcde', 'LiquidCrystal : la broche E (Enable) de l’écran n’est pas reliée à la broche ' + en + ' indiquée'); return; }
        var names = ['d4', 'd5', 'd6', 'd7'];
        for (var i = 0; i < 4; i++) if (d.node(names[i]) !== R.pinNode(data[i])) { warn(R, 'lcdd' + i, 'LiquidCrystal : la broche ' + names[i].toUpperCase() + ' de l’écran n’est pas reliée à la broche ' + data[i] + ' indiquée : l’écran affichera n’importe quoi'); d.st.garbled = 1; break; }
      } else {
        var addr = kind === 'grove' ? 0x3E : args[0];
        d = R.i2cDev(addr, ['lcd']);
        if (!d) {
          var any = R.i2cAny(['lcd']);
          if (any) warn(R, 'lcdad', (kind === 'grove' ? 'rgb_lcd' : 'LiquidCrystal_I2C') + ' : aucun écran à l’adresse ' + hex(addr) + ' — l’écran relié est à l’adresse ' + hex(any.addr()) + ' (changez l’adresse dans le programme ou dans l’inspecteur de l’écran)');
          else warn(R, 'lcdi2c', 'écran LCD I2C introuvable : reliez SDA à ' + (R.B.esp ? 'GPIO21' : 'A4') + ' et SCL à ' + (R.B.esp ? 'GPIO22' : 'A5') + ', VCC et GND');
          return;
        }
        if (kind !== 'grove' && d.iface() !== 'i2c') { warn(R, 'lcdif', 'l’écran relié n’a pas de module I2C : choisissez « I2C (PCF8574) » dans son inspecteur'); }
      }
      o.dev = d;
      var s = lcdState(d); s.cols = o.cols; s.rows = o.rows; lcdClear(s);
    };
    o.begin = function (c, r) { if (c) o.cols = c; if (r) o.rows = r; o.bind(); var s = L(); if (s) { s.cols = o.cols; s.rows = o.rows; if (o.dev && o.dev.size && (o.dev.size()[0] !== o.cols || o.dev.size()[1] !== o.rows)) warn(R, 'lcdsz', 'lcd.begin(' + o.cols + ', ' + o.rows + ') mais l’écran relié fait ' + o.dev.size().join(' × ')); } };
    o.init = function () { o.bind(); };
    o.clear = function () { var s = L(); if (s) lcdClear(s); };
    o.home = function () { var s = L(); if (s) { s.cx = 0; s.cy = 0; s.shift = 0; s.ver++; } };
    o.setCursor = function (c, r) { var s = L(); if (s) { s.cx = Math.max(0, Math.min(39, c | 0)); s.cy = Math.max(0, Math.min(3, r | 0)); if (r >= o.rows) warn(R, 'lcdrow', 'setCursor(' + c + ', ' + r + ') : la ligne ' + r + ' n’existe pas (lignes 0 à ' + (o.rows - 1) + ')'); s.ver++; } };
    o.write = function (ch) {
      var s = L(); if (!s) return 1;
      if (typeof ch === 'string') { for (var i = 0; i < ch.length; i++) o.write(ch.charCodeAt(i) & 255); return ch.length; }
      ch &= 255; if (ch === 13 || ch === 10) { if (!o.warnedNl) { o.warnedNl = true; warn(R, 'lcdnl', 'println() sur un écran LCD affiche des caractères parasites (comme sur le vrai) : utilisez print() puis setCursor()'); } }
      if (s.cy < 4 && s.cx < 40) s.buf[s.cy][s.cx] = ch;
      if (s.ltr) s.cx++; else s.cx--;
      if (s.auto) s.shift += s.ltr ? 1 : -1;
      if (s.cx > 39) { s.cx = 0; s.cy = (s.cy + 1) % Math.max(1, o.rows); } if (s.cx < 0) s.cx = 39;
      s.ver++; return 1;
    };
    o.print = function (str) { o.write(String(str)); return String(str).length; };
    o.println = function (str) { o.write(String(str === undefined ? '' : str) + '\r\n'); return 0; };
    o.printstr = o.print;
    o.createChar = function (n, arr) { var s = L(); if (!s) return; var a = []; for (var i = 0; i < 8; i++) a.push(arr && arr[i] !== undefined ? arr[i] & 31 : 0); s.cg[n & 7] = a; s.ver++; };
    o.load_custom_character = o.createChar;
    function flag(k, v) { return function () { var s = L(); if (s) { s[k] = v; s.ver++; } }; }
    o.display = flag('disp', 1); o.noDisplay = flag('disp', 0); o.cursor = flag('cur', 1); o.noCursor = flag('cur', 0);
    o.blink = flag('blink', 1); o.noBlink = flag('blink', 0); o.leftToRight = flag('ltr', 1); o.rightToLeft = flag('ltr', 0);
    o.autoscroll = flag('auto', 1); o.noAutoscroll = flag('auto', 0);
    o.cursor_on = o.cursor; o.cursor_off = o.noCursor; o.blink_on = o.blink; o.blink_off = o.noBlink;
    o.backlight = flag('bl', 1); o.noBacklight = flag('bl', 0); o.setBacklight = function (v) { var s = L(); if (s) { s.bl = v ? 1 : 0; s.ver++; } };
    o.scrollDisplayLeft = function () { var s = L(); if (s) { s.shift++; s.ver++; } };
    o.scrollDisplayRight = function () { var s = L(); if (s) { s.shift--; s.ver++; } };
    o.command = function () { }; o.setContrast = function () { }; o.off = o.noDisplay; o.on = o.display;
    // Grove RGB
    o.setRGB = function (r, g, b) { var s = L(); if (s) { s.rgb = [r & 255, g & 255, b & 255]; s.ver++; } };
    o.setColor = function (c) { var C = [[255, 255, 255], [255, 0, 0], [0, 255, 0], [0, 0, 255]][c] || [255, 255, 255]; o.setRGB(C[0], C[1], C[2]); };
    o.setColorAll = function () { o.setRGB(0, 0, 0); }; o.setColorWhite = function () { o.setRGB(255, 255, 255); };
    o.blinkLED = function () { }; o.noBlinkLED = function () { }; o.setPWM = function () { };
    return o;
  }
  var LCD_M = { begin: [0, 4, 'v'], init: [0, 0, 'v'], clear: [0, 0, 'v'], home: [0, 0, 'v'], setCursor: [2, 2, 'v'], print: [0, 2, 'u16', 'p'], println: [0, 2, 'u16', 'p'], write: [1, 1, 'u16'],
    printstr: [1, 1, 'v', 'p'], createChar: [2, 2, 'v'], load_custom_character: [2, 2, 'v'], display: [0, 0, 'v'], noDisplay: [0, 0, 'v'], cursor: [0, 0, 'v'], noCursor: [0, 0, 'v'],
    blink: [0, 0, 'v'], noBlink: [0, 0, 'v'], leftToRight: [0, 0, 'v'], rightToLeft: [0, 0, 'v'], autoscroll: [0, 0, 'v'], noAutoscroll: [0, 0, 'v'], scrollDisplayLeft: [0, 0, 'v'], scrollDisplayRight: [0, 0, 'v'],
    command: [1, 1, 'v'], cursor_on: [0, 0, 'v'], cursor_off: [0, 0, 'v'], blink_on: [0, 0, 'v'], blink_off: [0, 0, 'v'], on: [0, 0, 'v'], off: [0, 0, 'v'], setContrast: [1, 1, 'v'] };
  function ext(a, b) { var r = {}; Object.keys(a).forEach(function (k) { r[k] = a[k]; }); Object.keys(b).forEach(function (k) { r[k] = b[k]; }); return r; }

  // ------------------------------------------------------------ OLED SSD1306 + Adafruit GFX
  function makeOled(R, args) {
    var o = { W: 128, H: 64, buf: new Uint8Array(128 * 64), dev: null, cx: 0, cy: 0, ts: 1, tsy: 1, fg: 1, bg: -1, wrap: true, rot: 0 };
    if (args.length >= 2 && args[0] > 8) { o.W = args[0]; o.H = args[1]; o.buf = new Uint8Array(o.W * o.H); }
    o.spi = args.length >= 5 || (args.length === 3 && args[0] < 8);
    function px(x, y, c) {
      x = Math.round(x); y = Math.round(y);
      var w = o.W, h = o.H, t;
      switch (o.rot) { case 1: t = x; x = w - 1 - y; y = t; break; case 2: x = w - 1 - x; y = h - 1 - y; break; case 3: t = x; x = y; y = h - 1 - t; break; }
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      var i = y * w + x; if (c === 2) o.buf[i] ^= 1; else o.buf[i] = c ? 1 : 0;
    }
    function rw() { return (o.rot & 1) ? o.H : o.W; } function rh() { return (o.rot & 1) ? o.W : o.H; }
    o.begin = function (vcc, addr) {
      if (o.spi) { warn(R, 'oledspi', 'SSD1306 en liaison SPI : seul l’écran OLED en I2C (4 broches GND, VCC, SCL, SDA) est simulé'); return 0; }
      addr = addr || (o.H === 32 ? 0x3C : 0x3D);
      o.dev = R.i2cDev(addr, ['oled']);
      if (!o.dev) { var any = R.i2cAny(['oled']); warn(R, 'oled', any ? 'SSD1306 : aucun écran à l’adresse ' + hex(addr) + ' — l’écran relié est à ' + hex(any.addr()) + ' (display.begin(SSD1306_SWITCHCAPVCC, ' + hex(any.addr()) + '))' : 'SSD1306 : écran OLED introuvable — reliez SDA à ' + (R.B.esp ? 'GPIO21' : 'A4') + ', SCL à ' + (R.B.esp ? 'GPIO22' : 'A5') + ', VCC et GND'); return 0; }
      if (!o.dev.powered()) return 0;
      // écran d'accueil Adafruit (logo) comme le vrai : on le remplace par un cadre simple
      o.buf.fill(0); for (var x = 40; x < 88; x++) { px(x, 20, 1); px(x, 43, 1); } for (var y = 20; y < 44; y++) { px(40, y, 1); px(87, y, 1); }
      return 1;
    };
    o.display = function () { if (!o.dev || !o.dev.powered()) return; var s = o.dev.st; s.fb = o.buf.slice(); s.fw = o.W; s.fh = o.H; s.ver = (s.ver || 0) + 1; };
    o.clearDisplay = function () { o.buf.fill(0); };
    o.fillScreen = function (c) { o.buf.fill(c ? 1 : 0); };
    o.invertDisplay = function (i) { if (o.dev) { o.dev.st.inv = i ? 1 : 0; o.dev.st.ver = (o.dev.st.ver || 0) + 1; } };
    o.dim = function (d) { if (o.dev) { o.dev.st.dim = d ? 1 : 0; } };
    o.drawPixel = function (x, y, c) { px(x, y, c); };
    o.getPixel = function (x, y) { return o.buf[(y | 0) * o.W + (x | 0)] || 0; };
    o.drawFastHLine = function (x, y, w, c) { for (var i = 0; i < w; i++) px(x + i, y, c); };
    o.drawFastVLine = function (x, y, h, c) { for (var i = 0; i < h; i++) px(x, y + i, c); };
    o.drawLine = function (x0, y0, x1, y1, c) {
      var dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1, e = dx + dy, n = 0;
      while (n++ < 4000) { px(x0, y0, c); if (x0 === x1 && y0 === y1) break; var e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
    };
    o.drawRect = function (x, y, w, h, c) { o.drawFastHLine(x, y, w, c); o.drawFastHLine(x, y + h - 1, w, c); o.drawFastVLine(x, y, h, c); o.drawFastVLine(x + w - 1, y, h, c); };
    o.fillRect = function (x, y, w, h, c) { for (var j = 0; j < h; j++) o.drawFastHLine(x, y + j, w, c); };
    function circ(x0, y0, r, c, fill, corners) {
      var f = 1 - r, ddx = 1, ddy = -2 * r, x = 0, y = r;
      if (!fill) { px(x0, y0 + r, c); px(x0, y0 - r, c); px(x0 + r, y0, c); px(x0 - r, y0, c); } else o.drawFastVLine(x0, y0 - r, 2 * r + 1, c);
      while (x < y) {
        if (f >= 0) { y--; ddy += 2; f += ddy; } x++; ddx += 2; f += ddx;
        if (fill) { o.drawFastVLine(x0 + x, y0 - y, 2 * y + 1, c); o.drawFastVLine(x0 - x, y0 - y, 2 * y + 1, c); o.drawFastVLine(x0 + y, y0 - x, 2 * x + 1, c); o.drawFastVLine(x0 - y, y0 - x, 2 * x + 1, c); }
        else { px(x0 + x, y0 + y, c); px(x0 - x, y0 + y, c); px(x0 + x, y0 - y, c); px(x0 - x, y0 - y, c); px(x0 + y, y0 + x, c); px(x0 - y, y0 + x, c); px(x0 + y, y0 - x, c); px(x0 - y, y0 - x, c); }
      }
    }
    o.drawCircle = function (x, y, r, c) { circ(x, y, r, c, false); };
    o.fillCircle = function (x, y, r, c) { circ(x, y, r, c, true); };
    o.drawRoundRect = function (x, y, w, h, r, c) { o.drawFastHLine(x + r, y, w - 2 * r, c); o.drawFastHLine(x + r, y + h - 1, w - 2 * r, c); o.drawFastVLine(x, y + r, h - 2 * r, c); o.drawFastVLine(x + w - 1, y + r, h - 2 * r, c);
      for (var a = 0; a <= 90; a += 3) { var q = a * Math.PI / 180, dx = Math.round(r * Math.cos(q)), dy = Math.round(r * Math.sin(q)); px(x + r - dx, y + r - dy, c); px(x + w - 1 - r + dx, y + r - dy, c); px(x + r - dx, y + h - 1 - r + dy, c); px(x + w - 1 - r + dx, y + h - 1 - r + dy, c); } };
    o.fillRoundRect = function (x, y, w, h, r, c) { o.fillRect(x + r, y, w - 2 * r, h, c); for (var j = 0; j < h; j++) { var yy = j < r ? r - j : (j > h - 1 - r ? j - (h - 1 - r) : 0), dx = r - Math.round(Math.sqrt(Math.max(0, r * r - yy * yy))); o.drawFastHLine(x + dx, y + j, r - dx, c); o.drawFastHLine(x + w - r, y + j, r - dx, c); } };
    o.drawTriangle = function (x0, y0, x1, y1, x2, y2, c) { o.drawLine(x0, y0, x1, y1, c); o.drawLine(x1, y1, x2, y2, c); o.drawLine(x2, y2, x0, y0, c); };
    o.fillTriangle = function (x0, y0, x1, y1, x2, y2, c) {
      var minY = Math.min(y0, y1, y2), maxY = Math.max(y0, y1, y2);
      for (var y = minY; y <= maxY; y++) { var xs = []; [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]].forEach(function (e) { if ((y >= e[1] && y <= e[3]) || (y >= e[3] && y <= e[1])) { if (e[1] === e[3]) { xs.push(e[0], e[2]); } else xs.push(e[0] + (y - e[1]) * (e[2] - e[0]) / (e[3] - e[1])); } }); if (xs.length) { var a = Math.round(Math.min.apply(null, xs)), b = Math.round(Math.max.apply(null, xs)); o.drawFastHLine(a, y, b - a + 1, c); } }
    };
    o.drawBitmap = function (x, y, bmp, w, h, c, bg) {
      var bw = (w + 7) >> 3;
      for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) { var byte = bmp[j * bw + (i >> 3)] || 0; if (byte & (0x80 >> (i & 7))) px(x + i, y + j, c); else if (bg !== undefined) px(x + i, y + j, bg); }
    };
    o.drawXBitmap = function (x, y, bmp, w, h, c) { var bw = (w + 7) >> 3; for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) { var byte = bmp[j * bw + (i >> 3)] || 0; if (byte & (1 << (i & 7))) px(x + i, y + j, c); } };
    o.drawChar = function (x, y, ch, c, bg, sz, szy) {
      sz = sz || 1; szy = szy || sz; ch &= 255;
      for (var i = 0; i < 6; i++) {
        var line = i < 5 ? FONT[ch * 5 + i] : 0;
        for (var j = 0; j < 8; j++, line >>= 1) {
          if (line & 1) { if (sz === 1 && szy === 1) px(x + i, y + j, c); else o.fillRect(x + i * sz, y + j * szy, sz, szy, c); }
          else if (bg !== undefined && bg >= 0 && bg !== c) { if (sz === 1 && szy === 1) px(x + i, y + j, bg); else o.fillRect(x + i * sz, y + j * szy, sz, szy, bg); }
        }
      }
    };
    o.write = function (ch) {
      if (typeof ch === 'string') { for (var i = 0; i < ch.length; i++) o.write(ch.charCodeAt(i) & 255); return ch.length; }
      if (ch === 10) { o.cx = 0; o.cy += o.tsy * 8; }
      else if (ch !== 13) { if (o.wrap && o.cx + o.ts * 6 > rw()) { o.cx = 0; o.cy += o.tsy * 8; } o.drawChar(o.cx, o.cy, ch, o.fg, o.bg, o.ts, o.tsy); o.cx += o.ts * 6; }
      return 1;
    };
    o.print = function (s) { o.write(String(s)); return String(s).length; };
    o.println = function (s) { o.write(String(s === undefined ? '' : s) + '\n'); return 0; };
    o.setCursor = function (x, y) { o.cx = x; o.cy = y; };
    o.getCursorX = function () { return o.cx; }; o.getCursorY = function () { return o.cy; };
    o.setTextSize = function (s, sy) { o.ts = Math.max(1, s | 0); o.tsy = Math.max(1, (sy === undefined ? s : sy) | 0); };
    o.setTextColor = function (c, bg) { o.fg = c; o.bg = bg === undefined ? -1 : bg; };
    o.setTextWrap = function (w) { o.wrap = !!w; };
    o.cp437 = function () { }; o.setFont = function () { warn(R, 'font', 'setFont : seule la police par défaut est simulée'); };
    o.setRotation = function (r) { o.rot = r & 3; }; o.getRotation = function () { return o.rot; };
    o.width = function () { return rw(); }; o.height = function () { return rh(); };
    o.startscrollright = function () { if (o.dev) o.dev.st.scroll = 1; }; o.startscrollleft = function () { if (o.dev) o.dev.st.scroll = -1; };
    o.startscrolldiagright = o.startscrollright; o.startscrolldiagleft = o.startscrollleft; o.stopscroll = function () { if (o.dev) o.dev.st.scroll = 0; };
    o.ssd1306_command = function () { };
    return o;
  }
  var GFX_M = { begin: [0, 4, 'b'], display: [0, 0, 'v'], clearDisplay: [0, 0, 'v'], fillScreen: [1, 1, 'v'], invertDisplay: [1, 1, 'v'], dim: [1, 1, 'v'], drawPixel: [3, 3, 'v'], getPixel: [2, 2, 'b'],
    drawFastHLine: [4, 4, 'v'], drawFastVLine: [4, 4, 'v'], drawLine: [5, 5, 'v'], drawRect: [5, 5, 'v'], fillRect: [5, 5, 'v'], drawCircle: [4, 4, 'v'], fillCircle: [4, 4, 'v'],
    drawRoundRect: [6, 6, 'v'], fillRoundRect: [6, 6, 'v'], drawTriangle: [7, 7, 'v'], fillTriangle: [7, 7, 'v'], drawBitmap: [6, 7, 'v'], drawXBitmap: [6, 6, 'v'], drawChar: [6, 7, 'v'],
    write: [1, 1, 'u16'], print: [0, 2, 'u16', 'p'], println: [0, 2, 'u16', 'p'], setCursor: [2, 2, 'v'], getCursorX: [0, 0, 'i16'], getCursorY: [0, 0, 'i16'], setTextSize: [1, 2, 'v'], setTextColor: [1, 2, 'v'],
    setTextWrap: [1, 1, 'v'], cp437: [0, 1, 'v'], setFont: [0, 1, 'v'], setRotation: [1, 1, 'v'], getRotation: [0, 0, 'u8'], width: [0, 0, 'i16'], height: [0, 0, 'i16'],
    startscrollright: [2, 2, 'v'], startscrollleft: [2, 2, 'v'], startscrolldiagright: [2, 2, 'v'], startscrolldiagleft: [2, 2, 'v'], stopscroll: [0, 0, 'v'], ssd1306_command: [1, 1, 'v'] };

  // ------------------------------------------------------------ capteurs
  function makeDht(R, args) {
    var o = { pin: args[0], type: args[1] || 22, last: -10, t: NaN, h: NaN };
    function dev() { var d = R.pinDev(o.pin, ['dht']); if (!d) { warn(R, 'dht' + o.pin, 'DHT : aucun capteur DHT relié à la broche ' + o.pin + ' (broche DATA)'); return null; } if (!d.powered()) { warn(R, 'dhtp', 'DHT : le capteur n’est pas alimenté (VCC et GND)'); return null; } return d; }
    o.begin = function () { };
    o.read = function (force) {
      if (!force && R.t - o.last < 2 && o.last >= 0) return !isNaN(o.t);
      o.last = R.t; var d = dev(); if (!d) { o.t = o.h = NaN; return 0; }
      var real = d.type();
      if ((real === 11) !== (o.type === 11)) { warn(R, 'dhtty', 'DHT : le programme attend un DHT' + o.type + ' mais le capteur est un DHT' + real + ' : valeurs fausses'); o.t = d.temp() / 3.7; o.h = d.hum() * 2.1 % 100; return 1; }
      if (R.t < 1) { warn(R, 'dht1s', 'DHT : la première mesure n’est fiable qu’après 1 à 2 secondes (ajoutez delay(2000) dans setup)'); }
      var q = real === 11 ? 1 : 0.1; o.t = Math.round(d.temp() / q) * q; o.h = Math.round(d.hum() / q) * q;
      if (real === 11 && (o.t < 0 || o.t > 50)) o.t = Math.max(0, Math.min(50, o.t));
      return 1;
    };
    o.readTemperature = function (isF, force) { o.read(force); return isF ? o.t * 1.8 + 32 : o.t; };
    o.readHumidity = function (force) { o.read(force); return o.h; };
    o.convertCtoF = function (c) { return c * 1.8 + 32; }; o.convertFtoC = function (f) { return (f - 32) / 1.8; };
    o.computeHeatIndex = function (t, h, isF) {
      if (h === undefined) { isF = t === undefined ? true : !!t; t = isF ? o.t * 1.8 + 32 : o.t; h = o.h; } else if (isF === undefined) isF = true;
      var T = isF ? t : t * 1.8 + 32, hi = 0.5 * (T + 61 + ((T - 68) * 1.2) + h * 0.094);
      if (hi > 79) { hi = -42.379 + 2.04901523 * T + 10.14333127 * h - 0.22475541 * T * h - 0.00683783 * T * T - 0.05481717 * h * h + 0.00122874 * T * T * h + 0.00085282 * T * h * h - 0.00000199 * T * T * h * h; if (h < 13 && T >= 80 && T <= 112) hi -= ((13 - h) * 0.25) * Math.sqrt((17 - Math.abs(T - 95)) * 0.05882); else if (h > 85 && T >= 80 && T <= 87) hi += ((h - 85) * 0.1) * ((87 - T) * 0.2); }
      return isF ? hi : (hi - 32) / 1.8;
    };
    return o;
  }
  function makeDhtTill(R) { // bibliothèque « dht » (Rob Tillaart) : DHT.read11(pin), DHT.temperature
    var o = { temperature: 0, humidity: 0 };
    function rd(pin, t11) { var d = R.pinDev(pin, ['dht']); if (!d || !d.powered()) { warn(R, 'dhtt' + pin, 'dht : aucun capteur DHT alimenté sur la broche ' + pin); return -2; } var q = d.type() === 11 ? 1 : 0.1; o.temperature = Math.round(d.temp() / q) * q; o.humidity = Math.round(d.hum() / q) * q; return 0; }
    o.read11 = function (p) { return rd(p, 1); }; o.read = function (p) { return rd(p, 0); }; o.read21 = o.read; o.read22 = o.read; o.read33 = o.read; o.read44 = o.read;
    return o;
  }
  function dsRom(d) { if (!d.st.rom) { var id = String(d.part.id), h = 0; for (var i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0; var r = [0x28, h & 255, (h >> 8) & 255, (h >> 16) & 255, (h >> 24) & 255, 0x16, 0x03]; r.push(crc8(r, 7)); d.st.rom = r; } return d.st.rom; }
  function dsScratch(d, res) { var bits = res || d.st.res || 12, step = 1 / (1 << (bits - 9 + 1)), t = Math.round(d.temp() / step) * step, raw = Math.round(t * 16) & 0xFFFF; var b = [raw & 255, raw >> 8, 0x4B, 0x46, ((bits - 9) << 5) | 0x1F, 0xFF, 0x0C, 0x10]; b.push(crc8(b, 8)); return b; }
  function makeOneWire(R, args) {
    var o = { pin: args[0] === undefined ? -1 : args[0], q: [], sel: null, srch: 0, pendingCmd: null };
    o.begin = function (p) { o.pin = p; };
    o.devs = function () { return R.pinDevs(o.pin, ['ds18b20'], 'dq').filter(function (d) { return d.powered(); }); };
    o.busOk = function () {
      var ds = R.pinDevs(o.pin, ['ds18b20'], 'dq'); if (!ds.length) { warn(R, 'ow' + o.pin, '1-Wire : aucun capteur DS18B20 relié à la broche ' + o.pin + ' (broche DQ)'); return false; }
      if (!ds.some(function (d) { return d.powered(); })) { warn(R, 'owp', 'DS18B20 : capteur non alimenté (VDD et GND)'); return false; }
      if (R.mode[o.pin] !== 1 && !(R.v[o.pin] > 0.6 * R.B.vcc) && R.mode[o.pin] !== 2) { warn(R, 'owpu', 'bus 1-Wire sans résistance de tirage : ajoutez 4,7 kΩ entre DQ et +' + (R.B.esp ? '3,3' : '5') + ' V (sinon le capteur ne répond pas : −127 °C)'); return false; }
      return true;
    };
    o.reset = function () { o.q = []; o.sel = null; o.state = 'rom'; return o.busOk() && o.devs().length ? 1 : 0; };
    o.reset_search = function () { o.srch = 0; };
    o.target_search = function () { };
    o.search = function (addr) { var ds = o.busOk() ? o.devs() : []; if (o.srch >= ds.length) { o.srch = 0; return 0; } var r = dsRom(ds[o.srch++]); for (var i = 0; i < 8; i++) addr[i] = r[i]; return 1; };
    o.select = function (addr) { var ds = o.devs(); o.sel = ds.filter(function (d) { var r = dsRom(d); for (var i = 0; i < 8; i++) if (r[i] !== addr[i]) return false; return true; }); o.state = 'fn'; };
    o.skip = function () { o.sel = o.devs(); o.state = 'fn'; };
    o.write = function (b) {
      b &= 255;
      if (o.state === 'rom') { if (b === 0xCC) return o.skip(); if (b === 0x33) { var d0 = o.devs()[0]; if (d0) o.q = dsRom(d0).slice(); return; } if (b === 0x55) { o.state = 'match'; o.mbuf = []; return; } return; }
      if (o.state === 'match') { o.mbuf.push(b); if (o.mbuf.length === 8) o.select(o.mbuf); return; }
      if (o.state === 'fn') {
        var sel = o.sel || [];
        if (b === 0x44) { sel.forEach(function (d) { d.st.convEnd = R.t + 0.094 * (1 << ((d.st.res || 12) - 9)); }); o.state = 'conv'; return; }
        if (b === 0xBE) { if (sel.length > 1) warn(R, 'owcol', '1-Wire : lecture de plusieurs capteurs en même temps (utilisez select(adresse))'); o.q = sel.length ? dsScratch(sel[0]) : [255, 255, 255, 255, 255, 255, 255, 255, 255]; return; }
        if (b === 0x4E) { o.state = 'wsp'; o.wbuf = []; return; }
        if (b === 0xB4) { o.q = [255]; return; }
        return;
      }
      if (o.state === 'wsp') { o.wbuf.push(b); if (o.wbuf.length === 3) { (o.sel || []).forEach(function (d) { d.st.res = ((o.wbuf[2] >> 5) & 3) + 9; }); o.state = 'fn'; } }
    };
    o.write_bytes = function (arr, n) { for (var i = 0; i < n; i++) o.write(arr[i]); };
    o.read = function () { if (o.state === 'conv') { var sel = o.sel || []; return sel.every(function (d) { return R.t >= (d.st.convEnd || 0); }) ? 1 : 0; } return o.q.length ? o.q.shift() : 255; };
    o.read_bytes = function (arr, n) { for (var i = 0; i < n; i++) arr[i] = o.read(); };
    o.depower = function () { }; o.power = function () { };
    o.crc8 = function (a, n) { return crc8(a, n); };
    return o;
  }
  function makeDallas(R, args) {
    var ow = args[0], o = { res: 12, wait: true, devs: [] };
    o.setOneWire = function (w) { ow = w; };
    function list() { if (!ow || !ow.devs) { warn(R, 'dtow', 'DallasTemperature sans bus OneWire : DallasTemperature capteurs(&oneWire);'); return []; } return ow.busOk() ? ow.devs() : []; }
    o.begin = function () { o.devs = list(); };
    o.getDeviceCount = function () { return list().length; }; o.getDS18Count = o.getDeviceCount;
    o.isParasitePowerMode = function () { return 0; };
    o.setResolution = function (a, b) { var bits = b === undefined ? a : b; o.res = Math.max(9, Math.min(12, bits | 0)); list().forEach(function (d) { d.st.res = o.res; }); return 1; };
    o.getResolution = function () { return o.res; };
    o.setWaitForConversion = function (w) { o.wait = !!w; }; o.getWaitForConversion = function () { return o.wait ? 1 : 0; };
    o.setCheckForConversion = function () { };
    o.requestTemperatures = function* () { var ms = 94 * (1 << (o.res - 9)); list().forEach(function (d) { d.st.convEnd = R.t + ms / 1000; }); if (o.wait) yield ms / 1000; return 1; };
    o.requestTemperaturesByIndex = o.requestTemperatures; o.requestTemperaturesByAddress = o.requestTemperatures;
    o.isConversionComplete = function () { return list().every(function (d) { return R.t >= (d.st.convEnd || 0); }) ? 1 : 0; };
    function tempOf(d) { if (!d) return -127; if (R.t < (d.st.convEnd || 0) - 1e-9 && !o.wait) return d.st.lastT !== undefined ? d.st.lastT : 85; var s = dsScratch(d, o.res), raw = (s[1] << 8 | s[0]); if (raw & 0x8000) raw -= 0x10000; d.st.lastT = raw / 16; return raw / 16; }
    o.getTempCByIndex = function (i) { return tempOf(list()[i | 0]); };
    o.getTempFByIndex = function (i) { var c = o.getTempCByIndex(i); return c === -127 ? -196.6 : c * 1.8 + 32; };
    function byAddr(a) { return list().filter(function (d) { var r = dsRom(d); for (var i = 0; i < 8; i++) if (r[i] !== a[i]) return false; return true; })[0]; }
    o.getTempC = function (a) { return tempOf(byAddr(a)); }; o.getTempF = function (a) { var c = o.getTempC(a); return c === -127 ? -196.6 : c * 1.8 + 32; };
    o.getAddress = function (a, i) { var d = list()[i | 0]; if (!d) return 0; var r = dsRom(d); for (var k = 0; k < 8; k++) a[k] = r[k]; return 1; };
    o.isConnected = function (a) { return byAddr(a) ? 1 : 0; };
    o.validAddress = function (a) { return crc8(a, 7) === a[7] ? 1 : 0; };
    o.toFahrenheit = function (c) { return c * 1.8 + 32; }; o.toCelsius = function (f) { return (f - 32) / 1.8; };
    return o;
  }
  function makeDs18b20(R, args) { // bibliothèque DS18B20 (matmunk)
    var ow = makeOneWire(R, [args[0]]), o = { i: -1, sel: null, res: 12 };
    function list() { return ow.busOk() ? ow.devs() : []; }
    o.getNumberOfDevices = function () { return list().length; };
    o.selectNext = function () { var l = list(); o.i++; if (o.i >= l.length) { o.i = -1; o.sel = null; return 0; } o.sel = l[o.i]; return 1; };
    o.selectNextAlarm = function () { return 0; };
    o.resetSearch = function () { o.i = -1; };
    o.select = function (a) { o.sel = list().filter(function (d) { var r = dsRom(d); for (var i = 0; i < 8; i++) if (r[i] !== a[i]) return false; return true; })[0] || null; return o.sel ? 1 : 0; };
    o.getTempC = function () { if (!o.sel && !o.selectNext()) return NaN; var s = dsScratch(o.sel, o.res), raw = (s[1] << 8 | s[0]); if (raw & 0x8000) raw -= 0x10000; return raw / 16; };
    o.getTempF = function () { return o.getTempC() * 1.8 + 32; };
    o.getResolution = function () { return o.res; }; o.setResolution = function (r) { o.res = Math.max(9, Math.min(12, r | 0)); };
    o.getPowerMode = function () { return 1; }; o.getFamilyCode = function () { return o.sel ? 0x28 : 0; };
    o.getAddress = function (a) { if (!o.sel) return; var r = dsRom(o.sel); for (var i = 0; i < 8; i++) a[i] = r[i]; };
    o.doConversion = function* () { yield 0.094 * (1 << (o.res - 9)); };
    o.hasAlarm = function () { return 0; }; o.setAlarms = function () { }; o.getAlarmLow = function () { return -55; }; o.getAlarmHigh = function () { return 125; };
    return o;
  }
  function makeAht(R, args) {
    var o = { addr: args[0] === undefined ? 0x38 : args[0], dev: null };
    function dv() { var d = R.i2cDev(o.addr, ['aht10']); if (!d) { var any = R.i2cAny(['aht10']); warn(R, 'aht', any ? 'AHT10 : aucun capteur à ' + hex(o.addr) + ' (le capteur relié est à ' + hex(any.addr()) + ')' : 'AHT10 : capteur introuvable sur le bus I2C (SDA ' + (R.B.esp ? 'GPIO21' : 'A4') + ', SCL ' + (R.B.esp ? 'GPIO22' : 'A5') + ')'); return null; } return d.powered() ? d : null; }
    o.begin = function () { o.dev = dv(); return o.dev ? 1 : 0; };
    o.readRawData = function () { return dv() ? 0 : 255; };
    o.readTemperature = function () { var d = dv(); return d ? Math.round(d.temp() * 100) / 100 : 255; };
    o.readHumidity = function () { var d = dv(); return d ? Math.round(d.hum() * 100) / 100 : 255; };
    o.softReset = function () { return 1; }; o.setNormalMode = function () { return 1; }; o.setCycleMode = function () { return 1; };
    return o;
  }
  function makeServo(R) {
    var o = { pin: -1, us: 1500, min: 544, max: 2400 };
    function dev() { return o.pin >= 0 ? R.pinDev(o.pin, ['servo'], 'sig') : null; }
    function push() { if (o.pin < 0) return; R.mode[o.pin] = 1; R.servo[o.pin] = { us: o.us }; var d = dev(); if (d) d.st.cmdUs = o.us; else warn(R, 'srv' + o.pin, 'Servo : aucun servomoteur relié à la broche ' + o.pin + ' (fil de commande orange/jaune)'); }
    o.attach = function (p, mn, mx) { if (R.B.pins.indexOf(p | 0) < 0) { warn(R, 'srvp', 'Servo.attach(' + p + ') : broche inexistante'); return 0; } o.pin = p | 0; if (mn) o.min = mn; if (mx) o.max = mx; push(); return 1; };
    o.write = function (v) { if (v < 200) { v = Math.max(0, Math.min(180, v)); o.us = Math.round(o.min + (o.max - o.min) * v / 180); } else o.us = Math.max(o.min, Math.min(o.max, v)); if (o.pin < 0) { warn(R, 'srva', 'Servo : write() avant attach(broche)'); return; } push(); };
    o.writeMicroseconds = function (us) { o.us = Math.max(o.min, Math.min(o.max, us | 0)); push(); };
    o.read = function () { return Math.round((o.us - o.min) * 180 / (o.max - o.min)); };
    o.readMicroseconds = function () { return o.us; };
    o.attached = function () { return o.pin >= 0 ? 1 : 0; };
    o.detach = function () { if (o.pin >= 0) { R.servo[o.pin] = null; R.mode[o.pin] = 0; var d = dev(); if (d) d.st.cmdUs = null; } o.pin = -1; };
    o.setPeriodHertz = function () { };
    return o;
  }
  function makeWire(R) {
    var o = { tx: null, rx: [] };
    o.begin = function (sda, scl) { if (sda !== undefined && typeof sda === 'number' && scl !== undefined) { R.sdaPin = sda; R.sclPin = scl; } return 1; };
    o.setClock = function () { }; o.setPins = function (a, b) { R.sdaPin = a; R.sclPin = b; };
    o.beginTransmission = function (a) { o.tx = a; };
    o.write = function () { return 1; };
    o.endTransmission = function () { var a = o.tx; o.tx = null; return R.i2cDev(a) ? 0 : 2; };
    o.requestFrom = function (a, n) { o.rx = []; if (R.i2cDev(a)) for (var i = 0; i < n; i++) o.rx.push(0); return o.rx.length; };
    o.available = function () { return o.rx.length; }; o.read = function () { return o.rx.length ? o.rx.shift() : -1; };
    return o;
  }
  function IP(a, b, c, d) { this.o = [a | 0, b | 0, c | 0, d | 0]; }
  IP.prototype.toString = function () { return this.o.join('.'); };
  IP.prototype.valueOf = function () { return this.o[0] || this.o[1] || this.o[2] || this.o[3] ? 1 : 0; };
  function makeWifi(R) {
    var o = { ssid: '', t0: -1, mode_: 1, ap: false };
    warn(R, 'wifi', 'WiFi simulé : la connexion est fictive (aucun accès au réseau réel). Adresse IP simulée : 192.168.1.42');
    o.begin = function (ssid) { o.ssid = String(ssid || ''); o.t0 = R.t; return o.status(); };
    o.status = function () { if (o.t0 < 0) return 6; if (!o.ssid) return 1; return R.t - o.t0 > 1.5 ? 3 : 6; };
    o.isConnected = function () { return o.status() === 3 ? 1 : 0; };
    o.localIP = function () { return o.status() === 3 ? new IP(192, 168, 1, 42) : new IP(0, 0, 0, 0); };
    o.gatewayIP = function () { return new IP(192, 168, 1, 1); }; o.subnetMask = function () { return new IP(255, 255, 255, 0); }; o.dnsIP = o.gatewayIP;
    o.macAddress = function () { return '24:6F:28:3A:7C:10'; };
    o.RSSI = function (i) { return i === undefined ? -58 : [-48, -63, -71, -80][i | 0] || -90; };
    o.SSID = function (i) { return i === undefined ? o.ssid : ['Lycee-CIEL', 'Livebox-4A2C', 'Freebox-7781', 'Atelier-IoT'][i | 0] || ''; };
    o.encryptionType = function () { return 3; };
    o.scanNetworks = function* () { yield 2; return 4; };
    o.scanDelete = function () { };
    o.disconnect = function () { o.t0 = -1; return 1; };
    o.mode = function (m) { o.mode_ = m; return 1; }; o.getMode = function () { return o.mode_; };
    o.setHostname = function () { return 1; }; o.getHostname = function () { return 'esp32-protolab'; };
    o.config = function () { return 1; }; o.setAutoReconnect = function () { }; o.setSleep = function () { };
    o.softAP = function () { o.ap = true; return 1; }; o.softAPIP = function () { return new IP(192, 168, 4, 1); }; o.softAPgetStationNum = function () { return 0; };
    return o;
  }
  function makeEsp(R) {
    return { getChipModel: function () { return 'ESP32-D0WDQ6'; }, getChipRevision: function () { return 3; }, getChipCores: function () { return 2; }, getCpuFreqMHz: function () { return 240; },
      getFreeHeap: function () { return 296000 - (R.serial.length % 1000); }, getHeapSize: function () { return 327680; }, getFlashChipSize: function () { return 4194304; },
      getEfuseMac: function () { return 0x103A7C286F24; }, getSdkVersion: function () { return 'v4.4.7'; }, restart: function () { throw new Error('ESP.restart() : la carte redémarre (relancez la simulation)'); } };
  }

  // ------------------------------------------------------------ déclaration des classes (compilation + exécution)
  A.CLASSES = {
    LiquidCrystal: { ctor: [6, 11], ctorHelp: 'LiquidCrystal lcd(RS, E, D4, D5, D6, D7);', m: LCD_M, make: function (R, a) { return makeLcd(R, 'parallel', a); } },
    LiquidCrystal_I2C: { ctor: [1, 13], ctorHelp: 'LiquidCrystal_I2C lcd(0x27, 16, 2);', m: ext(LCD_M, { backlight: [0, 0, 'v'], noBacklight: [0, 0, 'v'], setBacklight: [1, 1, 'v'] }), make: function (R, a) { var o = makeLcd(R, 'i2c', a); if (a.length === 3) { o.cols = a[1]; o.rows = a[2]; } return o; } },
    rgb_lcd: { ctor: [0, 0], m: ext(LCD_M, { setRGB: [3, 3, 'v'], setColor: [1, 1, 'v'], setColorAll: [0, 0, 'v'], setColorWhite: [0, 0, 'v'], blinkLED: [0, 0, 'v'], noBlinkLED: [0, 0, 'v'], setPWM: [2, 2, 'v'] }), make: function (R, a) { return makeLcd(R, 'grove', a); } },
    Adafruit_SSD1306: { ctor: [0, 7], ctorHelp: 'Adafruit_SSD1306 display(128, 64, &Wire, -1);', m: GFX_M, make: makeOled },
    DHT: { ctor: [2, 3], ctorHelp: 'DHT dht(broche, DHT22);', m: { begin: [0, 1, 'v'], read: [0, 1, 'b'], readTemperature: [0, 2, 'f'], readHumidity: [0, 1, 'f'], computeHeatIndex: [0, 3, 'f'], convertCtoF: [1, 1, 'f'], convertFtoC: [1, 1, 'f'] }, make: makeDht },
    dht: { ctor: [0, 0], m: { read11: [1, 1, 'i8'], read: [1, 1, 'i8'], read21: [1, 1, 'i8'], read22: [1, 1, 'i8'], read33: [1, 1, 'i8'], read44: [1, 1, 'i8'] }, f: { temperature: 'f', humidity: 'f' }, make: makeDhtTill },
    OneWire: { ctor: [0, 1], ctorHelp: 'OneWire oneWire(broche);', m: { begin: [1, 1, 'v'], reset: [0, 0, 'u8'], reset_search: [0, 0, 'v'], target_search: [1, 1, 'v'], search: [1, 2, 'u8'], select: [1, 1, 'v'], skip: [0, 0, 'v'], write: [1, 2, 'v'], write_bytes: [2, 3, 'v'], read: [0, 0, 'u8'], read_bytes: [2, 2, 'v'], depower: [0, 0, 'v'], crc8: [2, 2, 'u8'] }, s: { crc8: [2, 2, 'u8', function (a, n) { return crc8(a, n); }] }, make: makeOneWire },
    DallasTemperature: { ctor: [0, 2], s: { toFahrenheit: [1, 1, 'f', function (c) { return c * 1.8 + 32; }], toCelsius: [1, 1, 'f', function (f) { return (f - 32) / 1.8; }], rawToCelsius: [1, 1, 'f', function (r) { return r / 128; }] }, ctorHelp: 'DallasTemperature capteurs(&oneWire);', m: { setOneWire: [1, 1, 'v'], begin: [0, 0, 'v'], getDeviceCount: [0, 0, 'u8'], getDS18Count: [0, 0, 'u8'], isParasitePowerMode: [0, 0, 'b'], setResolution: [1, 3, 'b'], getResolution: [0, 1, 'u8'], setWaitForConversion: [1, 1, 'v'], getWaitForConversion: [0, 0, 'b'], setCheckForConversion: [1, 1, 'v'],
      requestTemperatures: [0, 0, 'b', 'g'], requestTemperaturesByIndex: [1, 1, 'b', 'g'], requestTemperaturesByAddress: [1, 1, 'b', 'g'], isConversionComplete: [0, 0, 'b'], getTempCByIndex: [1, 1, 'f'], getTempFByIndex: [1, 1, 'f'], getTempC: [1, 2, 'f'], getTempF: [1, 2, 'f'],
      getAddress: [2, 2, 'b'], isConnected: [1, 2, 'b'], validAddress: [1, 1, 'b'], toFahrenheit: [1, 1, 'f'], toCelsius: [1, 1, 'f'] }, make: makeDallas },
    DS18B20: { ctor: [1, 1], m: { getNumberOfDevices: [0, 0, 'u8'], selectNext: [0, 0, 'u8'], selectNextAlarm: [0, 0, 'u8'], resetSearch: [0, 0, 'v'], select: [1, 1, 'u8'], getTempC: [0, 0, 'f'], getTempF: [0, 0, 'f'], getResolution: [0, 0, 'u8'], setResolution: [1, 1, 'v'],
      getPowerMode: [0, 0, 'u8'], getFamilyCode: [0, 0, 'u8'], getAddress: [1, 1, 'v'], doConversion: [0, 0, 'v', 'g'], hasAlarm: [0, 0, 'u8'], setAlarms: [2, 2, 'v'], getAlarmLow: [0, 0, 'i8'], getAlarmHigh: [0, 0, 'i8'] }, make: makeDs18b20 },
    AHT10: { ctor: [0, 2], m: { begin: [0, 2, 'b'], readRawData: [0, 0, 'u8'], readTemperature: [0, 1, 'f'], readHumidity: [0, 1, 'f'], softReset: [0, 0, 'b'], setNormalMode: [0, 0, 'b'], setCycleMode: [0, 0, 'b'] }, make: makeAht },
    Servo: { ctor: [0, 0], m: { attach: [1, 3, 'u8'], write: [1, 1, 'v'], writeMicroseconds: [1, 1, 'v'], read: [0, 0, 'i16'], readMicroseconds: [0, 0, 'i16'], attached: [0, 0, 'b'], detach: [0, 0, 'v'], setPeriodHertz: [1, 1, 'v'] }, make: makeServo },
    TwoWire: { ctor: [0, 1], m: { begin: [0, 3, 'b'], setClock: [1, 1, 'v'], setPins: [2, 2, 'b'], beginTransmission: [1, 1, 'v'], write: [1, 2, 'u16'], endTransmission: [0, 1, 'u8'], requestFrom: [2, 3, 'u8'], available: [0, 0, 'i16'], read: [0, 0, 'i16'] }, make: makeWire },
    WiFiClass: { ctor: [0, 0], m: { begin: [1, 3, 'i16'], status: [0, 0, 'i16'], isConnected: [0, 0, 'b'], localIP: [0, 0, 'o'], gatewayIP: [0, 0, 'o'], subnetMask: [0, 0, 'o'], dnsIP: [0, 1, 'o'], macAddress: [0, 0, 's'], RSSI: [0, 1, 'i32'], SSID: [0, 1, 's'], encryptionType: [1, 1, 'i16'],
      scanNetworks: [0, 2, 'i16', 'g'], scanDelete: [0, 0, 'v'], disconnect: [0, 2, 'b'], mode: [1, 1, 'b'], getMode: [0, 0, 'i16'], setHostname: [1, 1, 'b'], getHostname: [0, 0, 's'], config: [1, 5, 'b'], setAutoReconnect: [1, 1, 'v'], setSleep: [1, 1, 'v'], softAP: [1, 5, 'b'], softAPIP: [0, 0, 'o'], softAPgetStationNum: [0, 0, 'u8'] }, make: makeWifi },
    IPAddress: { ctor: [0, 4], m: { toString: [0, 0, 's'] }, make: function (R, a) { return new IP(a[0], a[1], a[2], a[3]); } },
    EspClass: { ctor: [0, 0], m: { getChipModel: [0, 0, 's'], getChipRevision: [0, 0, 'u8'], getChipCores: [0, 0, 'u8'], getCpuFreqMHz: [0, 0, 'u32'], getFreeHeap: [0, 0, 'u32'], getHeapSize: [0, 0, 'u32'], getFlashChipSize: [0, 0, 'u32'], getEfuseMac: [0, 0, 'u32'], getSdkVersion: [0, 0, 's'], restart: [0, 0, 'v'] }, make: makeEsp }
  };
  // en-têtes reconnus
  function H(lib, extra) { var c = {}; Object.keys(HDR[lib] || {}).forEach(function (k) { c[k] = HDR[lib][k]; }); Object.keys(extra || {}).forEach(function (k) { c[k] = extra[k]; }); return c; }
  var GFXC = { WHITE: 1, BLACK: 0, INVERSE: 2, SSD1306_WHITE: 1, SSD1306_BLACK: 0, SSD1306_INVERSE: 2, SSD1306_SWITCHCAPVCC: 2, SSD1306_EXTERNALVCC: 1 };
  A.LIBS = {
    Arduino: { hidden: true }, math: { hidden: true }, stdlib: { hidden: true }, stdio: { hidden: true }, string: { hidden: true }, stdint: { hidden: true }, SPI: { hidden: true }, pgmspace: { hidden: true },
    Adafruit_Sensor: { name: 'Adafruit_Sensor', hidden: true }, Adafruit_I2CDevice: { hidden: true }, Print: { hidden: true },
    Wire: { name: 'Wire', objs: { Wire: 'TwoWire' } },
    LiquidCrystal: { name: 'LiquidCrystal', classes: ['LiquidCrystal'], consts: H('LiquidCrystal') },
    LiquidCrystal_I2C: { name: 'LiquidCrystal_I2C', classes: ['LiquidCrystal_I2C'], consts: H('LiquidCrystal_I2C', { POSITIVE: 1, NEGATIVE: 0, PCF8574_ADDR_A21_A11_A01: 0x27, PCF8574A_ADDR_A21_A11_A01: 0x3F }) },
    rgb_lcd: { name: 'rgb_lcd (Grove)', classes: ['rgb_lcd'], consts: H('rgb_lcd') },
    Adafruit_GFX: { name: 'Adafruit_GFX', consts: GFXC },
    Adafruit_SSD1306: { name: 'Adafruit_SSD1306', classes: ['Adafruit_SSD1306'], consts: H('Adafruit_SSD1306', GFXC), macros: { SSD1306_128_64: 1, SSD1306_LCDHEIGHT: 64, SSD1306_LCDWIDTH: 128 }, objs: { Wire: 'TwoWire' } },
    DHT: { name: 'DHT', classes: ['DHT'], consts: { DHT11: 11, DHT12: 12, DHT21: 21, DHT22: 22, AM2301: 21 } },
    DHT_U: { hidden: true, name: 'DHT', classes: ['DHT'], consts: { DHT11: 11, DHT22: 22, DHT21: 21 } },
    dht: { name: 'dht (Rob Tillaart)', classes: ['dht'], consts: H('dht') },
    OneWire: { name: 'OneWire', classes: ['OneWire'], consts: H('OneWire') },
    DallasTemperature: { name: 'DallasTemperature', classes: ['DallasTemperature', 'OneWire'], consts: H('DallasTemperature'), typedefs: { DeviceAddress: { k: 'u8', dims: [8] } } },
    DS18B20: { name: 'DS18B20', classes: ['DS18B20'], consts: H('DS18B20') },
    AHT10: { name: 'AHT10', classes: ['AHT10'], consts: H('AHT10', { AHT10_ADDRESS_0X38: 0x38, AHT10_ADDRESS_0X39: 0x39, AHT10_SENSOR: 0, AHT15_SENSOR: 1, AHT20_SENSOR: 2, AHT10_FORCE_READ_DATA: 1, AHT10_USE_READ_DATA: 0 }) },
    Servo: { name: 'Servo', classes: ['Servo'] },
    ESP32Servo: { name: 'ESP32Servo', classes: ['Servo'], boards: ['esp32'] },
    WiFi: { name: 'WiFi (simulé)', objs: { WiFi: 'WiFiClass' }, classes: ['IPAddress'], boards: ['esp32'], consts: { WL_IDLE_STATUS: 0, WL_NO_SSID_AVAIL: 1, WL_SCAN_COMPLETED: 2, WL_CONNECTED: 3, WL_CONNECT_FAILED: 4, WL_CONNECTION_LOST: 5, WL_DISCONNECTED: 6, WIFI_OFF: 0, WIFI_STA: 1, WIFI_AP: 2, WIFI_AP_STA: 3, WIFI_AUTH_OPEN: 0 } }
  };
  A.LIB_LIST = ['LiquidCrystal', 'LiquidCrystal_I2C', 'rgb_lcd', 'Adafruit_SSD1306', 'Adafruit_GFX', 'DHT', 'dht', 'OneWire', 'DallasTemperature', 'DS18B20', 'AHT10', 'Servo', 'Wire', 'WiFi'];
  A.FONT = FONT;
})(PL.Arduino);
