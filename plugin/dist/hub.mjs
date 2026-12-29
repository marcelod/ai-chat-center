import { createRequire as __acc_createRequire } from 'node:module';
const require = __acc_createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/@xterm/headless/lib-headless/xterm-headless.js
var require_xterm_headless = __commonJS({
  "node_modules/@xterm/headless/lib-headless/xterm-headless.js"(exports) {
    (() => {
      "use strict";
      var e = { 5639: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.CircularList = void 0;
        const i2 = s2(7150), r2 = s2(802);
        class n2 extends i2.Disposable {
          constructor(e3) {
            super(), this._maxLength = e3, this.onDeleteEmitter = this._register(new r2.Emitter()), this.onDelete = this.onDeleteEmitter.event, this.onInsertEmitter = this._register(new r2.Emitter()), this.onInsert = this.onInsertEmitter.event, this.onTrimEmitter = this._register(new r2.Emitter()), this.onTrim = this.onTrimEmitter.event, this._array = new Array(this._maxLength), this._startIndex = 0, this._length = 0;
          }
          get maxLength() {
            return this._maxLength;
          }
          set maxLength(e3) {
            if (this._maxLength === e3) return;
            const t3 = new Array(e3);
            for (let s3 = 0; s3 < Math.min(e3, this.length); s3++) t3[s3] = this._array[this._getCyclicIndex(s3)];
            this._array = t3, this._maxLength = e3, this._startIndex = 0;
          }
          get length() {
            return this._length;
          }
          set length(e3) {
            if (e3 > this._length) for (let t3 = this._length; t3 < e3; t3++) this._array[t3] = void 0;
            this._length = e3;
          }
          get(e3) {
            return this._array[this._getCyclicIndex(e3)];
          }
          set(e3, t3) {
            this._array[this._getCyclicIndex(e3)] = t3;
          }
          push(e3) {
            this._array[this._getCyclicIndex(this._length)] = e3, this._length === this._maxLength ? (this._startIndex = ++this._startIndex % this._maxLength, this.onTrimEmitter.fire(1)) : this._length++;
          }
          recycle() {
            if (this._length !== this._maxLength) throw new Error("Can only recycle when the buffer is full");
            return this._startIndex = ++this._startIndex % this._maxLength, this.onTrimEmitter.fire(1), this._array[this._getCyclicIndex(this._length - 1)];
          }
          get isFull() {
            return this._length === this._maxLength;
          }
          pop() {
            return this._array[this._getCyclicIndex(this._length-- - 1)];
          }
          splice(e3, t3, ...s3) {
            if (t3) {
              for (let s4 = e3; s4 < this._length - t3; s4++) this._array[this._getCyclicIndex(s4)] = this._array[this._getCyclicIndex(s4 + t3)];
              this._length -= t3, this.onDeleteEmitter.fire({ index: e3, amount: t3 });
            }
            for (let t4 = this._length - 1; t4 >= e3; t4--) this._array[this._getCyclicIndex(t4 + s3.length)] = this._array[this._getCyclicIndex(t4)];
            for (let t4 = 0; t4 < s3.length; t4++) this._array[this._getCyclicIndex(e3 + t4)] = s3[t4];
            if (s3.length && this.onInsertEmitter.fire({ index: e3, amount: s3.length }), this._length + s3.length > this._maxLength) {
              const e4 = this._length + s3.length - this._maxLength;
              this._startIndex += e4, this._length = this._maxLength, this.onTrimEmitter.fire(e4);
            } else this._length += s3.length;
          }
          trimStart(e3) {
            e3 > this._length && (e3 = this._length), this._startIndex += e3, this._length -= e3, this.onTrimEmitter.fire(e3);
          }
          shiftElements(e3, t3, s3) {
            if (!(t3 <= 0)) {
              if (e3 < 0 || e3 >= this._length) throw new Error("start argument out of range");
              if (e3 + s3 < 0) throw new Error("Cannot shift elements in list beyond index 0");
              if (s3 > 0) {
                for (let i4 = t3 - 1; i4 >= 0; i4--) this.set(e3 + i4 + s3, this.get(e3 + i4));
                const i3 = e3 + t3 + s3 - this._length;
                if (i3 > 0) for (this._length += i3; this._length > this._maxLength; ) this._length--, this._startIndex++, this.onTrimEmitter.fire(1);
              } else for (let i3 = 0; i3 < t3; i3++) this.set(e3 + i3 + s3, this.get(e3 + i3));
            }
          }
          _getCyclicIndex(e3) {
            return (this._startIndex + e3) % this._maxLength;
          }
        }
        t2.CircularList = n2;
      }, 7453: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.clone = function e3(t3, s2 = 5) {
          if ("object" != typeof t3) return t3;
          const i2 = Array.isArray(t3) ? [] : {};
          for (const r2 in t3) i2[r2] = s2 <= 1 ? t3[r2] : t3[r2] && e3(t3[r2], s2 - 1);
          return i2;
        };
      }, 5777: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.CoreTerminal = void 0;
        const i2 = s2(6501), r2 = s2(6025), n2 = s2(7276), o = s2(9640), a = s2(56), h = s2(4071), c = s2(7792), l = s2(6415), u = s2(5746), d = s2(5882), f = s2(2486), _ = s2(3562), p = s2(8811), g = s2(802), v = s2(7150);
        let m = false;
        class b extends v.Disposable {
          get onScroll() {
            return this._onScrollApi || (this._onScrollApi = this._register(new g.Emitter()), this._onScroll.event(((e3) => {
              this._onScrollApi?.fire(e3.position);
            }))), this._onScrollApi.event;
          }
          get cols() {
            return this._bufferService.cols;
          }
          get rows() {
            return this._bufferService.rows;
          }
          get buffers() {
            return this._bufferService.buffers;
          }
          get options() {
            return this.optionsService.options;
          }
          set options(e3) {
            for (const t3 in e3) this.optionsService.options[t3] = e3[t3];
          }
          constructor(e3) {
            super(), this._windowsWrappingHeuristics = this._register(new v.MutableDisposable()), this._onBinary = this._register(new g.Emitter()), this.onBinary = this._onBinary.event, this._onData = this._register(new g.Emitter()), this.onData = this._onData.event, this._onLineFeed = this._register(new g.Emitter()), this.onLineFeed = this._onLineFeed.event, this._onResize = this._register(new g.Emitter()), this.onResize = this._onResize.event, this._onWriteParsed = this._register(new g.Emitter()), this.onWriteParsed = this._onWriteParsed.event, this._onScroll = this._register(new g.Emitter()), this._instantiationService = new r2.InstantiationService(), this.optionsService = this._register(new a.OptionsService(e3)), this._instantiationService.setService(i2.IOptionsService, this.optionsService), this._bufferService = this._register(this._instantiationService.createInstance(o.BufferService)), this._instantiationService.setService(i2.IBufferService, this._bufferService), this._logService = this._register(this._instantiationService.createInstance(n2.LogService)), this._instantiationService.setService(i2.ILogService, this._logService), this.coreService = this._register(this._instantiationService.createInstance(h.CoreService)), this._instantiationService.setService(i2.ICoreService, this.coreService), this.coreMouseService = this._register(this._instantiationService.createInstance(c.CoreMouseService)), this._instantiationService.setService(i2.ICoreMouseService, this.coreMouseService), this.unicodeService = this._register(this._instantiationService.createInstance(l.UnicodeService)), this._instantiationService.setService(i2.IUnicodeService, this.unicodeService), this._charsetService = this._instantiationService.createInstance(u.CharsetService), this._instantiationService.setService(i2.ICharsetService, this._charsetService), this._oscLinkService = this._instantiationService.createInstance(p.OscLinkService), this._instantiationService.setService(i2.IOscLinkService, this._oscLinkService), this._inputHandler = this._register(new f.InputHandler(this._bufferService, this._charsetService, this.coreService, this._logService, this.optionsService, this._oscLinkService, this.coreMouseService, this.unicodeService)), this._register(g.Event.forward(this._inputHandler.onLineFeed, this._onLineFeed)), this._register(this._inputHandler), this._register(g.Event.forward(this._bufferService.onResize, this._onResize)), this._register(g.Event.forward(this.coreService.onData, this._onData)), this._register(g.Event.forward(this.coreService.onBinary, this._onBinary)), this._register(this.coreService.onRequestScrollToBottom((() => this.scrollToBottom(true)))), this._register(this.coreService.onUserInput((() => this._writeBuffer.handleUserInput()))), this._register(this.optionsService.onMultipleOptionChange(["windowsMode", "windowsPty"], (() => this._handleWindowsPtyOptionChange()))), this._register(this._bufferService.onScroll((() => {
              this._onScroll.fire({ position: this._bufferService.buffer.ydisp }), this._inputHandler.markRangeDirty(this._bufferService.buffer.scrollTop, this._bufferService.buffer.scrollBottom);
            }))), this._writeBuffer = this._register(new _.WriteBuffer(((e4, t3) => this._inputHandler.parse(e4, t3)))), this._register(g.Event.forward(this._writeBuffer.onWriteParsed, this._onWriteParsed));
          }
          write(e3, t3) {
            this._writeBuffer.write(e3, t3);
          }
          writeSync(e3, t3) {
            this._logService.logLevel <= i2.LogLevelEnum.WARN && !m && (this._logService.warn("writeSync is unreliable and will be removed soon."), m = true), this._writeBuffer.writeSync(e3, t3);
          }
          input(e3, t3 = true) {
            this.coreService.triggerDataEvent(e3, t3);
          }
          resize(e3, t3) {
            isNaN(e3) || isNaN(t3) || (e3 = Math.max(e3, o.MINIMUM_COLS), t3 = Math.max(t3, o.MINIMUM_ROWS), this._bufferService.resize(e3, t3));
          }
          scroll(e3, t3 = false) {
            this._bufferService.scroll(e3, t3);
          }
          scrollLines(e3, t3) {
            this._bufferService.scrollLines(e3, t3);
          }
          scrollPages(e3) {
            this.scrollLines(e3 * (this.rows - 1));
          }
          scrollToTop() {
            this.scrollLines(-this._bufferService.buffer.ydisp);
          }
          scrollToBottom(e3) {
            this.scrollLines(this._bufferService.buffer.ybase - this._bufferService.buffer.ydisp);
          }
          scrollToLine(e3) {
            const t3 = e3 - this._bufferService.buffer.ydisp;
            0 !== t3 && this.scrollLines(t3);
          }
          registerEscHandler(e3, t3) {
            return this._inputHandler.registerEscHandler(e3, t3);
          }
          registerDcsHandler(e3, t3) {
            return this._inputHandler.registerDcsHandler(e3, t3);
          }
          registerCsiHandler(e3, t3) {
            return this._inputHandler.registerCsiHandler(e3, t3);
          }
          registerOscHandler(e3, t3) {
            return this._inputHandler.registerOscHandler(e3, t3);
          }
          _setup() {
            this._handleWindowsPtyOptionChange();
          }
          reset() {
            this._inputHandler.reset(), this._bufferService.reset(), this._charsetService.reset(), this.coreService.reset(), this.coreMouseService.reset();
          }
          _handleWindowsPtyOptionChange() {
            let e3 = false;
            const t3 = this.optionsService.rawOptions.windowsPty;
            t3 && void 0 !== t3.buildNumber && void 0 !== t3.buildNumber ? e3 = !!("conpty" === t3.backend && t3.buildNumber < 21376) : this.optionsService.rawOptions.windowsMode && (e3 = true), e3 ? this._enableWindowsWrappingHeuristics() : this._windowsWrappingHeuristics.clear();
          }
          _enableWindowsWrappingHeuristics() {
            if (!this._windowsWrappingHeuristics.value) {
              const e3 = [];
              e3.push(this.onLineFeed(d.updateWindowsModeWrappedState.bind(null, this._bufferService))), e3.push(this.registerCsiHandler({ final: "H" }, (() => ((0, d.updateWindowsModeWrappedState)(this._bufferService), false)))), this._windowsWrappingHeuristics.value = (0, v.toDisposable)((() => {
                for (const t3 of e3) t3.dispose();
              }));
            }
          }
        }
        t2.CoreTerminal = b;
      }, 2486: function(e2, t2, s2) {
        var i2 = this && this.__decorate || function(e3, t3, s3, i3) {
          var r3, n3 = arguments.length, o2 = n3 < 3 ? t3 : null === i3 ? i3 = Object.getOwnPropertyDescriptor(t3, s3) : i3;
          if ("object" == typeof Reflect && "function" == typeof Reflect.decorate) o2 = Reflect.decorate(e3, t3, s3, i3);
          else for (var a2 = e3.length - 1; a2 >= 0; a2--) (r3 = e3[a2]) && (o2 = (n3 < 3 ? r3(o2) : n3 > 3 ? r3(t3, s3, o2) : r3(t3, s3)) || o2);
          return n3 > 3 && o2 && Object.defineProperty(t3, s3, o2), o2;
        }, r2 = this && this.__param || function(e3, t3) {
          return function(s3, i3) {
            t3(s3, i3, e3);
          };
        };
        Object.defineProperty(t2, "__esModule", { value: true }), t2.InputHandler = t2.WindowsOptionsReportType = void 0, t2.isValidColorIndex = k;
        const n2 = s2(3534), o = s2(6760), a = s2(6717), h = s2(7150), c = s2(726), l = s2(6107), u = s2(8938), d = s2(3055), f = s2(5451), _ = s2(6501), p = s2(6415), g = s2(1346), v = s2(9823), m = s2(8693), b = s2(802), S = { "(": 0, ")": 1, "*": 2, "+": 3, "-": 1, ".": 2 }, y = 131072;
        function C(e3, t3) {
          if (e3 > 24) return t3.setWinLines || false;
          switch (e3) {
            case 1:
              return !!t3.restoreWin;
            case 2:
              return !!t3.minimizeWin;
            case 3:
              return !!t3.setWinPosition;
            case 4:
              return !!t3.setWinSizePixels;
            case 5:
              return !!t3.raiseWin;
            case 6:
              return !!t3.lowerWin;
            case 7:
              return !!t3.refreshWin;
            case 8:
              return !!t3.setWinSizeChars;
            case 9:
              return !!t3.maximizeWin;
            case 10:
              return !!t3.fullscreenWin;
            case 11:
              return !!t3.getWinState;
            case 13:
              return !!t3.getWinPosition;
            case 14:
              return !!t3.getWinSizePixels;
            case 15:
              return !!t3.getScreenSizePixels;
            case 16:
              return !!t3.getCellSizePixels;
            case 18:
              return !!t3.getWinSizeChars;
            case 19:
              return !!t3.getScreenSizeChars;
            case 20:
              return !!t3.getIconTitle;
            case 21:
              return !!t3.getWinTitle;
            case 22:
              return !!t3.pushTitle;
            case 23:
              return !!t3.popTitle;
            case 24:
              return !!t3.setWinLines;
          }
          return false;
        }
        var w;
        !(function(e3) {
          e3[e3.GET_WIN_SIZE_PIXELS = 0] = "GET_WIN_SIZE_PIXELS", e3[e3.GET_CELL_SIZE_PIXELS = 1] = "GET_CELL_SIZE_PIXELS";
        })(w || (t2.WindowsOptionsReportType = w = {}));
        let E = 0;
        class A extends h.Disposable {
          getAttrData() {
            return this._curAttrData;
          }
          constructor(e3, t3, s3, i3, r3, h2, u2, d2, f2 = new a.EscapeSequenceParser()) {
            super(), this._bufferService = e3, this._charsetService = t3, this._coreService = s3, this._logService = i3, this._optionsService = r3, this._oscLinkService = h2, this._coreMouseService = u2, this._unicodeService = d2, this._parser = f2, this._parseBuffer = new Uint32Array(4096), this._stringDecoder = new c.StringToUtf32(), this._utf8Decoder = new c.Utf8ToUtf32(), this._windowTitle = "", this._iconName = "", this._windowTitleStack = [], this._iconNameStack = [], this._curAttrData = l.DEFAULT_ATTR_DATA.clone(), this._eraseAttrDataInternal = l.DEFAULT_ATTR_DATA.clone(), this._onRequestBell = this._register(new b.Emitter()), this.onRequestBell = this._onRequestBell.event, this._onRequestRefreshRows = this._register(new b.Emitter()), this.onRequestRefreshRows = this._onRequestRefreshRows.event, this._onRequestReset = this._register(new b.Emitter()), this.onRequestReset = this._onRequestReset.event, this._onRequestSendFocus = this._register(new b.Emitter()), this.onRequestSendFocus = this._onRequestSendFocus.event, this._onRequestSyncScrollBar = this._register(new b.Emitter()), this.onRequestSyncScrollBar = this._onRequestSyncScrollBar.event, this._onRequestWindowsOptionsReport = this._register(new b.Emitter()), this.onRequestWindowsOptionsReport = this._onRequestWindowsOptionsReport.event, this._onA11yChar = this._register(new b.Emitter()), this.onA11yChar = this._onA11yChar.event, this._onA11yTab = this._register(new b.Emitter()), this.onA11yTab = this._onA11yTab.event, this._onCursorMove = this._register(new b.Emitter()), this.onCursorMove = this._onCursorMove.event, this._onLineFeed = this._register(new b.Emitter()), this.onLineFeed = this._onLineFeed.event, this._onScroll = this._register(new b.Emitter()), this.onScroll = this._onScroll.event, this._onTitleChange = this._register(new b.Emitter()), this.onTitleChange = this._onTitleChange.event, this._onColor = this._register(new b.Emitter()), this.onColor = this._onColor.event, this._parseStack = { paused: false, cursorStartX: 0, cursorStartY: 0, decodedLength: 0, position: 0 }, this._specialColors = [256, 257, 258], this._register(this._parser), this._dirtyRowTracker = new L(this._bufferService), this._activeBuffer = this._bufferService.buffer, this._register(this._bufferService.buffers.onBufferActivate(((e4) => this._activeBuffer = e4.activeBuffer))), this._parser.setCsiHandlerFallback(((e4, t4) => {
              this._logService.debug("Unknown CSI code: ", { identifier: this._parser.identToString(e4), params: t4.toArray() });
            })), this._parser.setEscHandlerFallback(((e4) => {
              this._logService.debug("Unknown ESC code: ", { identifier: this._parser.identToString(e4) });
            })), this._parser.setExecuteHandlerFallback(((e4) => {
              this._logService.debug("Unknown EXECUTE code: ", { code: e4 });
            })), this._parser.setOscHandlerFallback(((e4, t4, s4) => {
              this._logService.debug("Unknown OSC code: ", { identifier: e4, action: t4, data: s4 });
            })), this._parser.setDcsHandlerFallback(((e4, t4, s4) => {
              "HOOK" === t4 && (s4 = s4.toArray()), this._logService.debug("Unknown DCS code: ", { identifier: this._parser.identToString(e4), action: t4, payload: s4 });
            })), this._parser.setPrintHandler(((e4, t4, s4) => this.print(e4, t4, s4))), this._parser.registerCsiHandler({ final: "@" }, ((e4) => this.insertChars(e4))), this._parser.registerCsiHandler({ intermediates: " ", final: "@" }, ((e4) => this.scrollLeft(e4))), this._parser.registerCsiHandler({ final: "A" }, ((e4) => this.cursorUp(e4))), this._parser.registerCsiHandler({ intermediates: " ", final: "A" }, ((e4) => this.scrollRight(e4))), this._parser.registerCsiHandler({ final: "B" }, ((e4) => this.cursorDown(e4))), this._parser.registerCsiHandler({ final: "C" }, ((e4) => this.cursorForward(e4))), this._parser.registerCsiHandler({ final: "D" }, ((e4) => this.cursorBackward(e4))), this._parser.registerCsiHandler({ final: "E" }, ((e4) => this.cursorNextLine(e4))), this._parser.registerCsiHandler({ final: "F" }, ((e4) => this.cursorPrecedingLine(e4))), this._parser.registerCsiHandler({ final: "G" }, ((e4) => this.cursorCharAbsolute(e4))), this._parser.registerCsiHandler({ final: "H" }, ((e4) => this.cursorPosition(e4))), this._parser.registerCsiHandler({ final: "I" }, ((e4) => this.cursorForwardTab(e4))), this._parser.registerCsiHandler({ final: "J" }, ((e4) => this.eraseInDisplay(e4, false))), this._parser.registerCsiHandler({ prefix: "?", final: "J" }, ((e4) => this.eraseInDisplay(e4, true))), this._parser.registerCsiHandler({ final: "K" }, ((e4) => this.eraseInLine(e4, false))), this._parser.registerCsiHandler({ prefix: "?", final: "K" }, ((e4) => this.eraseInLine(e4, true))), this._parser.registerCsiHandler({ final: "L" }, ((e4) => this.insertLines(e4))), this._parser.registerCsiHandler({ final: "M" }, ((e4) => this.deleteLines(e4))), this._parser.registerCsiHandler({ final: "P" }, ((e4) => this.deleteChars(e4))), this._parser.registerCsiHandler({ final: "S" }, ((e4) => this.scrollUp(e4))), this._parser.registerCsiHandler({ final: "T" }, ((e4) => this.scrollDown(e4))), this._parser.registerCsiHandler({ final: "X" }, ((e4) => this.eraseChars(e4))), this._parser.registerCsiHandler({ final: "Z" }, ((e4) => this.cursorBackwardTab(e4))), this._parser.registerCsiHandler({ final: "`" }, ((e4) => this.charPosAbsolute(e4))), this._parser.registerCsiHandler({ final: "a" }, ((e4) => this.hPositionRelative(e4))), this._parser.registerCsiHandler({ final: "b" }, ((e4) => this.repeatPrecedingCharacter(e4))), this._parser.registerCsiHandler({ final: "c" }, ((e4) => this.sendDeviceAttributesPrimary(e4))), this._parser.registerCsiHandler({ prefix: ">", final: "c" }, ((e4) => this.sendDeviceAttributesSecondary(e4))), this._parser.registerCsiHandler({ final: "d" }, ((e4) => this.linePosAbsolute(e4))), this._parser.registerCsiHandler({ final: "e" }, ((e4) => this.vPositionRelative(e4))), this._parser.registerCsiHandler({ final: "f" }, ((e4) => this.hVPosition(e4))), this._parser.registerCsiHandler({ final: "g" }, ((e4) => this.tabClear(e4))), this._parser.registerCsiHandler({ final: "h" }, ((e4) => this.setMode(e4))), this._parser.registerCsiHandler({ prefix: "?", final: "h" }, ((e4) => this.setModePrivate(e4))), this._parser.registerCsiHandler({ final: "l" }, ((e4) => this.resetMode(e4))), this._parser.registerCsiHandler({ prefix: "?", final: "l" }, ((e4) => this.resetModePrivate(e4))), this._parser.registerCsiHandler({ final: "m" }, ((e4) => this.charAttributes(e4))), this._parser.registerCsiHandler({ final: "n" }, ((e4) => this.deviceStatus(e4))), this._parser.registerCsiHandler({ prefix: "?", final: "n" }, ((e4) => this.deviceStatusPrivate(e4))), this._parser.registerCsiHandler({ intermediates: "!", final: "p" }, ((e4) => this.softReset(e4))), this._parser.registerCsiHandler({ intermediates: " ", final: "q" }, ((e4) => this.setCursorStyle(e4))), this._parser.registerCsiHandler({ final: "r" }, ((e4) => this.setScrollRegion(e4))), this._parser.registerCsiHandler({ final: "s" }, ((e4) => this.saveCursor(e4))), this._parser.registerCsiHandler({ final: "t" }, ((e4) => this.windowOptions(e4))), this._parser.registerCsiHandler({ final: "u" }, ((e4) => this.restoreCursor(e4))), this._parser.registerCsiHandler({ intermediates: "'", final: "}" }, ((e4) => this.insertColumns(e4))), this._parser.registerCsiHandler({ intermediates: "'", final: "~" }, ((e4) => this.deleteColumns(e4))), this._parser.registerCsiHandler({ intermediates: '"', final: "q" }, ((e4) => this.selectProtected(e4))), this._parser.registerCsiHandler({ intermediates: "$", final: "p" }, ((e4) => this.requestMode(e4, true))), this._parser.registerCsiHandler({ prefix: "?", intermediates: "$", final: "p" }, ((e4) => this.requestMode(e4, false))), this._parser.setExecuteHandler(n2.C0.BEL, (() => this.bell())), this._parser.setExecuteHandler(n2.C0.LF, (() => this.lineFeed())), this._parser.setExecuteHandler(n2.C0.VT, (() => this.lineFeed())), this._parser.setExecuteHandler(n2.C0.FF, (() => this.lineFeed())), this._parser.setExecuteHandler(n2.C0.CR, (() => this.carriageReturn())), this._parser.setExecuteHandler(n2.C0.BS, (() => this.backspace())), this._parser.setExecuteHandler(n2.C0.HT, (() => this.tab())), this._parser.setExecuteHandler(n2.C0.SO, (() => this.shiftOut())), this._parser.setExecuteHandler(n2.C0.SI, (() => this.shiftIn())), this._parser.setExecuteHandler(n2.C1.IND, (() => this.index())), this._parser.setExecuteHandler(n2.C1.NEL, (() => this.nextLine())), this._parser.setExecuteHandler(n2.C1.HTS, (() => this.tabSet())), this._parser.registerOscHandler(0, new g.OscHandler(((e4) => (this.setTitle(e4), this.setIconName(e4), true)))), this._parser.registerOscHandler(1, new g.OscHandler(((e4) => this.setIconName(e4)))), this._parser.registerOscHandler(2, new g.OscHandler(((e4) => this.setTitle(e4)))), this._parser.registerOscHandler(4, new g.OscHandler(((e4) => this.setOrReportIndexedColor(e4)))), this._parser.registerOscHandler(8, new g.OscHandler(((e4) => this.setHyperlink(e4)))), this._parser.registerOscHandler(10, new g.OscHandler(((e4) => this.setOrReportFgColor(e4)))), this._parser.registerOscHandler(11, new g.OscHandler(((e4) => this.setOrReportBgColor(e4)))), this._parser.registerOscHandler(12, new g.OscHandler(((e4) => this.setOrReportCursorColor(e4)))), this._parser.registerOscHandler(104, new g.OscHandler(((e4) => this.restoreIndexedColor(e4)))), this._parser.registerOscHandler(110, new g.OscHandler(((e4) => this.restoreFgColor(e4)))), this._parser.registerOscHandler(111, new g.OscHandler(((e4) => this.restoreBgColor(e4)))), this._parser.registerOscHandler(112, new g.OscHandler(((e4) => this.restoreCursorColor(e4)))), this._parser.registerEscHandler({ final: "7" }, (() => this.saveCursor())), this._parser.registerEscHandler({ final: "8" }, (() => this.restoreCursor())), this._parser.registerEscHandler({ final: "D" }, (() => this.index())), this._parser.registerEscHandler({ final: "E" }, (() => this.nextLine())), this._parser.registerEscHandler({ final: "H" }, (() => this.tabSet())), this._parser.registerEscHandler({ final: "M" }, (() => this.reverseIndex())), this._parser.registerEscHandler({ final: "=" }, (() => this.keypadApplicationMode())), this._parser.registerEscHandler({ final: ">" }, (() => this.keypadNumericMode())), this._parser.registerEscHandler({ final: "c" }, (() => this.fullReset())), this._parser.registerEscHandler({ final: "n" }, (() => this.setgLevel(2))), this._parser.registerEscHandler({ final: "o" }, (() => this.setgLevel(3))), this._parser.registerEscHandler({ final: "|" }, (() => this.setgLevel(3))), this._parser.registerEscHandler({ final: "}" }, (() => this.setgLevel(2))), this._parser.registerEscHandler({ final: "~" }, (() => this.setgLevel(1))), this._parser.registerEscHandler({ intermediates: "%", final: "@" }, (() => this.selectDefaultCharset())), this._parser.registerEscHandler({ intermediates: "%", final: "G" }, (() => this.selectDefaultCharset()));
            for (const e4 in o.CHARSETS) this._parser.registerEscHandler({ intermediates: "(", final: e4 }, (() => this.selectCharset("(" + e4))), this._parser.registerEscHandler({ intermediates: ")", final: e4 }, (() => this.selectCharset(")" + e4))), this._parser.registerEscHandler({ intermediates: "*", final: e4 }, (() => this.selectCharset("*" + e4))), this._parser.registerEscHandler({ intermediates: "+", final: e4 }, (() => this.selectCharset("+" + e4))), this._parser.registerEscHandler({ intermediates: "-", final: e4 }, (() => this.selectCharset("-" + e4))), this._parser.registerEscHandler({ intermediates: ".", final: e4 }, (() => this.selectCharset("." + e4))), this._parser.registerEscHandler({ intermediates: "/", final: e4 }, (() => this.selectCharset("/" + e4)));
            this._parser.registerEscHandler({ intermediates: "#", final: "8" }, (() => this.screenAlignmentPattern())), this._parser.setErrorHandler(((e4) => (this._logService.error("Parsing error: ", e4), e4))), this._parser.registerDcsHandler({ intermediates: "$", final: "q" }, new v.DcsHandler(((e4, t4) => this.requestStatusString(e4, t4))));
          }
          _preserveStack(e3, t3, s3, i3) {
            this._parseStack.paused = true, this._parseStack.cursorStartX = e3, this._parseStack.cursorStartY = t3, this._parseStack.decodedLength = s3, this._parseStack.position = i3;
          }
          _logSlowResolvingAsync(e3) {
            this._logService.logLevel <= _.LogLevelEnum.WARN && Promise.race([e3, new Promise(((e4, t3) => setTimeout((() => t3("#SLOW_TIMEOUT")), 5e3)))]).catch(((e4) => {
              if ("#SLOW_TIMEOUT" !== e4) throw e4;
              console.warn("async parser handler taking longer than 5000 ms");
            }));
          }
          _getCurrentLinkId() {
            return this._curAttrData.extended.urlId;
          }
          parse(e3, t3) {
            let s3, i3 = this._activeBuffer.x, r3 = this._activeBuffer.y, n3 = 0;
            const o2 = this._parseStack.paused;
            if (o2) {
              if (s3 = this._parser.parse(this._parseBuffer, this._parseStack.decodedLength, t3)) return this._logSlowResolvingAsync(s3), s3;
              i3 = this._parseStack.cursorStartX, r3 = this._parseStack.cursorStartY, this._parseStack.paused = false, e3.length > y && (n3 = this._parseStack.position + y);
            }
            if (this._logService.logLevel <= _.LogLevelEnum.DEBUG && this._logService.debug("parsing data " + ("string" == typeof e3 ? ` "${e3}"` : ` "${Array.prototype.map.call(e3, ((e4) => String.fromCharCode(e4))).join("")}"`)), this._logService.logLevel === _.LogLevelEnum.TRACE && this._logService.trace("parsing data (codes)", "string" == typeof e3 ? e3.split("").map(((e4) => e4.charCodeAt(0))) : e3), this._parseBuffer.length < e3.length && this._parseBuffer.length < y && (this._parseBuffer = new Uint32Array(Math.min(e3.length, y))), o2 || this._dirtyRowTracker.clearRange(), e3.length > y) for (let t4 = n3; t4 < e3.length; t4 += y) {
              const n4 = t4 + y < e3.length ? t4 + y : e3.length, o3 = "string" == typeof e3 ? this._stringDecoder.decode(e3.substring(t4, n4), this._parseBuffer) : this._utf8Decoder.decode(e3.subarray(t4, n4), this._parseBuffer);
              if (s3 = this._parser.parse(this._parseBuffer, o3)) return this._preserveStack(i3, r3, o3, t4), this._logSlowResolvingAsync(s3), s3;
            }
            else if (!o2) {
              const t4 = "string" == typeof e3 ? this._stringDecoder.decode(e3, this._parseBuffer) : this._utf8Decoder.decode(e3, this._parseBuffer);
              if (s3 = this._parser.parse(this._parseBuffer, t4)) return this._preserveStack(i3, r3, t4, 0), this._logSlowResolvingAsync(s3), s3;
            }
            this._activeBuffer.x === i3 && this._activeBuffer.y === r3 || this._onCursorMove.fire();
            const a2 = this._dirtyRowTracker.end + (this._bufferService.buffer.ybase - this._bufferService.buffer.ydisp), h2 = this._dirtyRowTracker.start + (this._bufferService.buffer.ybase - this._bufferService.buffer.ydisp);
            h2 < this._bufferService.rows && this._onRequestRefreshRows.fire({ start: Math.min(h2, this._bufferService.rows - 1), end: Math.min(a2, this._bufferService.rows - 1) });
          }
          print(e3, t3, s3) {
            let i3, r3;
            const n3 = this._charsetService.charset, o2 = this._optionsService.rawOptions.screenReaderMode, a2 = this._bufferService.cols, h2 = this._coreService.decPrivateModes.wraparound, d2 = this._coreService.modes.insertMode, f2 = this._curAttrData;
            let _2 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y);
            this._dirtyRowTracker.markDirty(this._activeBuffer.y), this._activeBuffer.x && s3 - t3 > 0 && 2 === _2.getWidth(this._activeBuffer.x - 1) && _2.setCellFromCodepoint(this._activeBuffer.x - 1, 0, 1, f2);
            let g2 = this._parser.precedingJoinState;
            for (let v2 = t3; v2 < s3; ++v2) {
              if (i3 = e3[v2], i3 < 127 && n3) {
                const e4 = n3[String.fromCharCode(i3)];
                e4 && (i3 = e4.charCodeAt(0));
              }
              const t4 = this._unicodeService.charProperties(i3, g2);
              r3 = p.UnicodeService.extractWidth(t4);
              const s4 = p.UnicodeService.extractShouldJoin(t4), m2 = s4 ? p.UnicodeService.extractWidth(g2) : 0;
              if (g2 = t4, o2 && this._onA11yChar.fire((0, c.stringFromCodePoint)(i3)), this._getCurrentLinkId() && this._oscLinkService.addLineToLink(this._getCurrentLinkId(), this._activeBuffer.ybase + this._activeBuffer.y), this._activeBuffer.x + r3 - m2 > a2) {
                if (h2) {
                  const e4 = _2;
                  let t5 = this._activeBuffer.x - m2;
                  for (this._activeBuffer.x = m2, this._activeBuffer.y++, this._activeBuffer.y === this._activeBuffer.scrollBottom + 1 ? (this._activeBuffer.y--, this._bufferService.scroll(this._eraseAttrData(), true)) : (this._activeBuffer.y >= this._bufferService.rows && (this._activeBuffer.y = this._bufferService.rows - 1), this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y).isWrapped = true), _2 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y), m2 > 0 && _2 instanceof l.BufferLine && _2.copyCellsFrom(e4, t5, 0, m2, false); t5 < a2; ) e4.setCellFromCodepoint(t5++, 0, 1, f2);
                } else if (this._activeBuffer.x = a2 - 1, 2 === r3) continue;
              }
              if (s4 && this._activeBuffer.x) {
                const e4 = _2.getWidth(this._activeBuffer.x - 1) ? 1 : 2;
                _2.addCodepointToCell(this._activeBuffer.x - e4, i3, r3);
                for (let e5 = r3 - m2; --e5 >= 0; ) _2.setCellFromCodepoint(this._activeBuffer.x++, 0, 0, f2);
              } else if (d2 && (_2.insertCells(this._activeBuffer.x, r3 - m2, this._activeBuffer.getNullCell(f2)), 2 === _2.getWidth(a2 - 1) && _2.setCellFromCodepoint(a2 - 1, u.NULL_CELL_CODE, u.NULL_CELL_WIDTH, f2)), _2.setCellFromCodepoint(this._activeBuffer.x++, i3, r3, f2), r3 > 0) for (; --r3; ) _2.setCellFromCodepoint(this._activeBuffer.x++, 0, 0, f2);
            }
            this._parser.precedingJoinState = g2, this._activeBuffer.x < a2 && s3 - t3 > 0 && 0 === _2.getWidth(this._activeBuffer.x) && !_2.hasContent(this._activeBuffer.x) && _2.setCellFromCodepoint(this._activeBuffer.x, 0, 1, f2), this._dirtyRowTracker.markDirty(this._activeBuffer.y);
          }
          registerCsiHandler(e3, t3) {
            return "t" !== e3.final || e3.prefix || e3.intermediates ? this._parser.registerCsiHandler(e3, t3) : this._parser.registerCsiHandler(e3, ((e4) => !C(e4.params[0], this._optionsService.rawOptions.windowOptions) || t3(e4)));
          }
          registerDcsHandler(e3, t3) {
            return this._parser.registerDcsHandler(e3, new v.DcsHandler(t3));
          }
          registerEscHandler(e3, t3) {
            return this._parser.registerEscHandler(e3, t3);
          }
          registerOscHandler(e3, t3) {
            return this._parser.registerOscHandler(e3, new g.OscHandler(t3));
          }
          bell() {
            return this._onRequestBell.fire(), true;
          }
          lineFeed() {
            return this._dirtyRowTracker.markDirty(this._activeBuffer.y), this._optionsService.rawOptions.convertEol && (this._activeBuffer.x = 0), this._activeBuffer.y++, this._activeBuffer.y === this._activeBuffer.scrollBottom + 1 ? (this._activeBuffer.y--, this._bufferService.scroll(this._eraseAttrData())) : this._activeBuffer.y >= this._bufferService.rows ? this._activeBuffer.y = this._bufferService.rows - 1 : this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y).isWrapped = false, this._activeBuffer.x >= this._bufferService.cols && this._activeBuffer.x--, this._dirtyRowTracker.markDirty(this._activeBuffer.y), this._onLineFeed.fire(), true;
          }
          carriageReturn() {
            return this._activeBuffer.x = 0, true;
          }
          backspace() {
            if (!this._coreService.decPrivateModes.reverseWraparound) return this._restrictCursor(), this._activeBuffer.x > 0 && this._activeBuffer.x--, true;
            if (this._restrictCursor(this._bufferService.cols), this._activeBuffer.x > 0) this._activeBuffer.x--;
            else if (0 === this._activeBuffer.x && this._activeBuffer.y > this._activeBuffer.scrollTop && this._activeBuffer.y <= this._activeBuffer.scrollBottom && this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y)?.isWrapped) {
              this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y).isWrapped = false, this._activeBuffer.y--, this._activeBuffer.x = this._bufferService.cols - 1;
              const e3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y);
              e3.hasWidth(this._activeBuffer.x) && !e3.hasContent(this._activeBuffer.x) && this._activeBuffer.x--;
            }
            return this._restrictCursor(), true;
          }
          tab() {
            if (this._activeBuffer.x >= this._bufferService.cols) return true;
            const e3 = this._activeBuffer.x;
            return this._activeBuffer.x = this._activeBuffer.nextStop(), this._optionsService.rawOptions.screenReaderMode && this._onA11yTab.fire(this._activeBuffer.x - e3), true;
          }
          shiftOut() {
            return this._charsetService.setgLevel(1), true;
          }
          shiftIn() {
            return this._charsetService.setgLevel(0), true;
          }
          _restrictCursor(e3 = this._bufferService.cols - 1) {
            this._activeBuffer.x = Math.min(e3, Math.max(0, this._activeBuffer.x)), this._activeBuffer.y = this._coreService.decPrivateModes.origin ? Math.min(this._activeBuffer.scrollBottom, Math.max(this._activeBuffer.scrollTop, this._activeBuffer.y)) : Math.min(this._bufferService.rows - 1, Math.max(0, this._activeBuffer.y)), this._dirtyRowTracker.markDirty(this._activeBuffer.y);
          }
          _setCursor(e3, t3) {
            this._dirtyRowTracker.markDirty(this._activeBuffer.y), this._coreService.decPrivateModes.origin ? (this._activeBuffer.x = e3, this._activeBuffer.y = this._activeBuffer.scrollTop + t3) : (this._activeBuffer.x = e3, this._activeBuffer.y = t3), this._restrictCursor(), this._dirtyRowTracker.markDirty(this._activeBuffer.y);
          }
          _moveCursor(e3, t3) {
            this._restrictCursor(), this._setCursor(this._activeBuffer.x + e3, this._activeBuffer.y + t3);
          }
          cursorUp(e3) {
            const t3 = this._activeBuffer.y - this._activeBuffer.scrollTop;
            return t3 >= 0 ? this._moveCursor(0, -Math.min(t3, e3.params[0] || 1)) : this._moveCursor(0, -(e3.params[0] || 1)), true;
          }
          cursorDown(e3) {
            const t3 = this._activeBuffer.scrollBottom - this._activeBuffer.y;
            return t3 >= 0 ? this._moveCursor(0, Math.min(t3, e3.params[0] || 1)) : this._moveCursor(0, e3.params[0] || 1), true;
          }
          cursorForward(e3) {
            return this._moveCursor(e3.params[0] || 1, 0), true;
          }
          cursorBackward(e3) {
            return this._moveCursor(-(e3.params[0] || 1), 0), true;
          }
          cursorNextLine(e3) {
            return this.cursorDown(e3), this._activeBuffer.x = 0, true;
          }
          cursorPrecedingLine(e3) {
            return this.cursorUp(e3), this._activeBuffer.x = 0, true;
          }
          cursorCharAbsolute(e3) {
            return this._setCursor((e3.params[0] || 1) - 1, this._activeBuffer.y), true;
          }
          cursorPosition(e3) {
            return this._setCursor(e3.length >= 2 ? (e3.params[1] || 1) - 1 : 0, (e3.params[0] || 1) - 1), true;
          }
          charPosAbsolute(e3) {
            return this._setCursor((e3.params[0] || 1) - 1, this._activeBuffer.y), true;
          }
          hPositionRelative(e3) {
            return this._moveCursor(e3.params[0] || 1, 0), true;
          }
          linePosAbsolute(e3) {
            return this._setCursor(this._activeBuffer.x, (e3.params[0] || 1) - 1), true;
          }
          vPositionRelative(e3) {
            return this._moveCursor(0, e3.params[0] || 1), true;
          }
          hVPosition(e3) {
            return this.cursorPosition(e3), true;
          }
          tabClear(e3) {
            const t3 = e3.params[0];
            return 0 === t3 ? delete this._activeBuffer.tabs[this._activeBuffer.x] : 3 === t3 && (this._activeBuffer.tabs = {}), true;
          }
          cursorForwardTab(e3) {
            if (this._activeBuffer.x >= this._bufferService.cols) return true;
            let t3 = e3.params[0] || 1;
            for (; t3--; ) this._activeBuffer.x = this._activeBuffer.nextStop();
            return true;
          }
          cursorBackwardTab(e3) {
            if (this._activeBuffer.x >= this._bufferService.cols) return true;
            let t3 = e3.params[0] || 1;
            for (; t3--; ) this._activeBuffer.x = this._activeBuffer.prevStop();
            return true;
          }
          selectProtected(e3) {
            const t3 = e3.params[0];
            return 1 === t3 && (this._curAttrData.bg |= 536870912), 2 !== t3 && 0 !== t3 || (this._curAttrData.bg &= -536870913), true;
          }
          _eraseInBufferLine(e3, t3, s3, i3 = false, r3 = false) {
            const n3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + e3);
            n3.replaceCells(t3, s3, this._activeBuffer.getNullCell(this._eraseAttrData()), r3), i3 && (n3.isWrapped = false);
          }
          _resetBufferLine(e3, t3 = false) {
            const s3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + e3);
            s3 && (s3.fill(this._activeBuffer.getNullCell(this._eraseAttrData()), t3), this._bufferService.buffer.clearMarkers(this._activeBuffer.ybase + e3), s3.isWrapped = false);
          }
          eraseInDisplay(e3, t3 = false) {
            let s3;
            switch (this._restrictCursor(this._bufferService.cols), e3.params[0]) {
              case 0:
                for (s3 = this._activeBuffer.y, this._dirtyRowTracker.markDirty(s3), this._eraseInBufferLine(s3++, this._activeBuffer.x, this._bufferService.cols, 0 === this._activeBuffer.x, t3); s3 < this._bufferService.rows; s3++) this._resetBufferLine(s3, t3);
                this._dirtyRowTracker.markDirty(s3);
                break;
              case 1:
                for (s3 = this._activeBuffer.y, this._dirtyRowTracker.markDirty(s3), this._eraseInBufferLine(s3, 0, this._activeBuffer.x + 1, true, t3), this._activeBuffer.x + 1 >= this._bufferService.cols && (this._activeBuffer.lines.get(s3 + 1).isWrapped = false); s3--; ) this._resetBufferLine(s3, t3);
                this._dirtyRowTracker.markDirty(0);
                break;
              case 2:
                if (this._optionsService.rawOptions.scrollOnEraseInDisplay) {
                  for (s3 = this._bufferService.rows, this._dirtyRowTracker.markRangeDirty(0, s3 - 1); s3--; ) {
                    const e5 = this._activeBuffer.lines.get(this._activeBuffer.ybase + s3);
                    if (e5?.getTrimmedLength()) break;
                  }
                  for (; s3 >= 0; s3--) this._bufferService.scroll(this._eraseAttrData());
                } else {
                  for (s3 = this._bufferService.rows, this._dirtyRowTracker.markDirty(s3 - 1); s3--; ) this._resetBufferLine(s3, t3);
                  this._dirtyRowTracker.markDirty(0);
                }
                break;
              case 3:
                const e4 = this._activeBuffer.lines.length - this._bufferService.rows;
                e4 > 0 && (this._activeBuffer.lines.trimStart(e4), this._activeBuffer.ybase = Math.max(this._activeBuffer.ybase - e4, 0), this._activeBuffer.ydisp = Math.max(this._activeBuffer.ydisp - e4, 0), this._onScroll.fire(0));
            }
            return true;
          }
          eraseInLine(e3, t3 = false) {
            switch (this._restrictCursor(this._bufferService.cols), e3.params[0]) {
              case 0:
                this._eraseInBufferLine(this._activeBuffer.y, this._activeBuffer.x, this._bufferService.cols, 0 === this._activeBuffer.x, t3);
                break;
              case 1:
                this._eraseInBufferLine(this._activeBuffer.y, 0, this._activeBuffer.x + 1, false, t3);
                break;
              case 2:
                this._eraseInBufferLine(this._activeBuffer.y, 0, this._bufferService.cols, true, t3);
            }
            return this._dirtyRowTracker.markDirty(this._activeBuffer.y), true;
          }
          insertLines(e3) {
            this._restrictCursor();
            let t3 = e3.params[0] || 1;
            if (this._activeBuffer.y > this._activeBuffer.scrollBottom || this._activeBuffer.y < this._activeBuffer.scrollTop) return true;
            const s3 = this._activeBuffer.ybase + this._activeBuffer.y, i3 = this._bufferService.rows - 1 - this._activeBuffer.scrollBottom, r3 = this._bufferService.rows - 1 + this._activeBuffer.ybase - i3 + 1;
            for (; t3--; ) this._activeBuffer.lines.splice(r3 - 1, 1), this._activeBuffer.lines.splice(s3, 0, this._activeBuffer.getBlankLine(this._eraseAttrData()));
            return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.y, this._activeBuffer.scrollBottom), this._activeBuffer.x = 0, true;
          }
          deleteLines(e3) {
            this._restrictCursor();
            let t3 = e3.params[0] || 1;
            if (this._activeBuffer.y > this._activeBuffer.scrollBottom || this._activeBuffer.y < this._activeBuffer.scrollTop) return true;
            const s3 = this._activeBuffer.ybase + this._activeBuffer.y;
            let i3;
            for (i3 = this._bufferService.rows - 1 - this._activeBuffer.scrollBottom, i3 = this._bufferService.rows - 1 + this._activeBuffer.ybase - i3; t3--; ) this._activeBuffer.lines.splice(s3, 1), this._activeBuffer.lines.splice(i3, 0, this._activeBuffer.getBlankLine(this._eraseAttrData()));
            return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.y, this._activeBuffer.scrollBottom), this._activeBuffer.x = 0, true;
          }
          insertChars(e3) {
            this._restrictCursor();
            const t3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y);
            return t3 && (t3.insertCells(this._activeBuffer.x, e3.params[0] || 1, this._activeBuffer.getNullCell(this._eraseAttrData())), this._dirtyRowTracker.markDirty(this._activeBuffer.y)), true;
          }
          deleteChars(e3) {
            this._restrictCursor();
            const t3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y);
            return t3 && (t3.deleteCells(this._activeBuffer.x, e3.params[0] || 1, this._activeBuffer.getNullCell(this._eraseAttrData())), this._dirtyRowTracker.markDirty(this._activeBuffer.y)), true;
          }
          scrollUp(e3) {
            let t3 = e3.params[0] || 1;
            for (; t3--; ) this._activeBuffer.lines.splice(this._activeBuffer.ybase + this._activeBuffer.scrollTop, 1), this._activeBuffer.lines.splice(this._activeBuffer.ybase + this._activeBuffer.scrollBottom, 0, this._activeBuffer.getBlankLine(this._eraseAttrData()));
            return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom), true;
          }
          scrollDown(e3) {
            let t3 = e3.params[0] || 1;
            for (; t3--; ) this._activeBuffer.lines.splice(this._activeBuffer.ybase + this._activeBuffer.scrollBottom, 1), this._activeBuffer.lines.splice(this._activeBuffer.ybase + this._activeBuffer.scrollTop, 0, this._activeBuffer.getBlankLine(l.DEFAULT_ATTR_DATA));
            return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom), true;
          }
          scrollLeft(e3) {
            if (this._activeBuffer.y > this._activeBuffer.scrollBottom || this._activeBuffer.y < this._activeBuffer.scrollTop) return true;
            const t3 = e3.params[0] || 1;
            for (let e4 = this._activeBuffer.scrollTop; e4 <= this._activeBuffer.scrollBottom; ++e4) {
              const s3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + e4);
              s3.deleteCells(0, t3, this._activeBuffer.getNullCell(this._eraseAttrData())), s3.isWrapped = false;
            }
            return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom), true;
          }
          scrollRight(e3) {
            if (this._activeBuffer.y > this._activeBuffer.scrollBottom || this._activeBuffer.y < this._activeBuffer.scrollTop) return true;
            const t3 = e3.params[0] || 1;
            for (let e4 = this._activeBuffer.scrollTop; e4 <= this._activeBuffer.scrollBottom; ++e4) {
              const s3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + e4);
              s3.insertCells(0, t3, this._activeBuffer.getNullCell(this._eraseAttrData())), s3.isWrapped = false;
            }
            return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom), true;
          }
          insertColumns(e3) {
            if (this._activeBuffer.y > this._activeBuffer.scrollBottom || this._activeBuffer.y < this._activeBuffer.scrollTop) return true;
            const t3 = e3.params[0] || 1;
            for (let e4 = this._activeBuffer.scrollTop; e4 <= this._activeBuffer.scrollBottom; ++e4) {
              const s3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + e4);
              s3.insertCells(this._activeBuffer.x, t3, this._activeBuffer.getNullCell(this._eraseAttrData())), s3.isWrapped = false;
            }
            return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom), true;
          }
          deleteColumns(e3) {
            if (this._activeBuffer.y > this._activeBuffer.scrollBottom || this._activeBuffer.y < this._activeBuffer.scrollTop) return true;
            const t3 = e3.params[0] || 1;
            for (let e4 = this._activeBuffer.scrollTop; e4 <= this._activeBuffer.scrollBottom; ++e4) {
              const s3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + e4);
              s3.deleteCells(this._activeBuffer.x, t3, this._activeBuffer.getNullCell(this._eraseAttrData())), s3.isWrapped = false;
            }
            return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom), true;
          }
          eraseChars(e3) {
            this._restrictCursor();
            const t3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y);
            return t3 && (t3.replaceCells(this._activeBuffer.x, this._activeBuffer.x + (e3.params[0] || 1), this._activeBuffer.getNullCell(this._eraseAttrData())), this._dirtyRowTracker.markDirty(this._activeBuffer.y)), true;
          }
          repeatPrecedingCharacter(e3) {
            const t3 = this._parser.precedingJoinState;
            if (!t3) return true;
            const s3 = e3.params[0] || 1, i3 = p.UnicodeService.extractWidth(t3), r3 = this._activeBuffer.x - i3, n3 = this._activeBuffer.lines.get(this._activeBuffer.ybase + this._activeBuffer.y).getString(r3), o2 = new Uint32Array(n3.length * s3);
            let a2 = 0;
            for (let e4 = 0; e4 < n3.length; ) {
              const t4 = n3.codePointAt(e4) || 0;
              o2[a2++] = t4, e4 += t4 > 65535 ? 2 : 1;
            }
            let h2 = a2;
            for (let e4 = 1; e4 < s3; ++e4) o2.copyWithin(h2, 0, a2), h2 += a2;
            return this.print(o2, 0, h2), true;
          }
          sendDeviceAttributesPrimary(e3) {
            return e3.params[0] > 0 || (this._is("xterm") || this._is("rxvt-unicode") || this._is("screen") ? this._coreService.triggerDataEvent(n2.C0.ESC + "[?1;2c") : this._is("linux") && this._coreService.triggerDataEvent(n2.C0.ESC + "[?6c")), true;
          }
          sendDeviceAttributesSecondary(e3) {
            return e3.params[0] > 0 || (this._is("xterm") ? this._coreService.triggerDataEvent(n2.C0.ESC + "[>0;276;0c") : this._is("rxvt-unicode") ? this._coreService.triggerDataEvent(n2.C0.ESC + "[>85;95;0c") : this._is("linux") ? this._coreService.triggerDataEvent(e3.params[0] + "c") : this._is("screen") && this._coreService.triggerDataEvent(n2.C0.ESC + "[>83;40003;0c")), true;
          }
          _is(e3) {
            return 0 === (this._optionsService.rawOptions.termName + "").indexOf(e3);
          }
          setMode(e3) {
            for (let t3 = 0; t3 < e3.length; t3++) switch (e3.params[t3]) {
              case 4:
                this._coreService.modes.insertMode = true;
                break;
              case 20:
                this._optionsService.options.convertEol = true;
            }
            return true;
          }
          setModePrivate(e3) {
            for (let t3 = 0; t3 < e3.length; t3++) switch (e3.params[t3]) {
              case 1:
                this._coreService.decPrivateModes.applicationCursorKeys = true;
                break;
              case 2:
                this._charsetService.setgCharset(0, o.DEFAULT_CHARSET), this._charsetService.setgCharset(1, o.DEFAULT_CHARSET), this._charsetService.setgCharset(2, o.DEFAULT_CHARSET), this._charsetService.setgCharset(3, o.DEFAULT_CHARSET);
                break;
              case 3:
                this._optionsService.rawOptions.windowOptions.setWinLines && (this._bufferService.resize(132, this._bufferService.rows), this._onRequestReset.fire());
                break;
              case 6:
                this._coreService.decPrivateModes.origin = true, this._setCursor(0, 0);
                break;
              case 7:
                this._coreService.decPrivateModes.wraparound = true;
                break;
              case 12:
                this._optionsService.options.cursorBlink = true;
                break;
              case 45:
                this._coreService.decPrivateModes.reverseWraparound = true;
                break;
              case 66:
                this._logService.debug("Serial port requested application keypad."), this._coreService.decPrivateModes.applicationKeypad = true, this._onRequestSyncScrollBar.fire();
                break;
              case 9:
                this._coreMouseService.activeProtocol = "X10";
                break;
              case 1e3:
                this._coreMouseService.activeProtocol = "VT200";
                break;
              case 1002:
                this._coreMouseService.activeProtocol = "DRAG";
                break;
              case 1003:
                this._coreMouseService.activeProtocol = "ANY";
                break;
              case 1004:
                this._coreService.decPrivateModes.sendFocus = true, this._onRequestSendFocus.fire();
                break;
              case 1005:
                this._logService.debug("DECSET 1005 not supported (see #2507)");
                break;
              case 1006:
                this._coreMouseService.activeEncoding = "SGR";
                break;
              case 1015:
                this._logService.debug("DECSET 1015 not supported (see #2507)");
                break;
              case 1016:
                this._coreMouseService.activeEncoding = "SGR_PIXELS";
                break;
              case 25:
                this._coreService.isCursorHidden = false;
                break;
              case 1048:
                this.saveCursor();
                break;
              case 1049:
                this.saveCursor();
              case 47:
              case 1047:
                this._bufferService.buffers.activateAltBuffer(this._eraseAttrData()), this._coreService.isCursorInitialized = true, this._onRequestRefreshRows.fire(void 0), this._onRequestSyncScrollBar.fire();
                break;
              case 2004:
                this._coreService.decPrivateModes.bracketedPasteMode = true;
                break;
              case 2026:
                this._coreService.decPrivateModes.synchronizedOutput = true;
            }
            return true;
          }
          resetMode(e3) {
            for (let t3 = 0; t3 < e3.length; t3++) switch (e3.params[t3]) {
              case 4:
                this._coreService.modes.insertMode = false;
                break;
              case 20:
                this._optionsService.options.convertEol = false;
            }
            return true;
          }
          resetModePrivate(e3) {
            for (let t3 = 0; t3 < e3.length; t3++) switch (e3.params[t3]) {
              case 1:
                this._coreService.decPrivateModes.applicationCursorKeys = false;
                break;
              case 3:
                this._optionsService.rawOptions.windowOptions.setWinLines && (this._bufferService.resize(80, this._bufferService.rows), this._onRequestReset.fire());
                break;
              case 6:
                this._coreService.decPrivateModes.origin = false, this._setCursor(0, 0);
                break;
              case 7:
                this._coreService.decPrivateModes.wraparound = false;
                break;
              case 12:
                this._optionsService.options.cursorBlink = false;
                break;
              case 45:
                this._coreService.decPrivateModes.reverseWraparound = false;
                break;
              case 66:
                this._logService.debug("Switching back to normal keypad."), this._coreService.decPrivateModes.applicationKeypad = false, this._onRequestSyncScrollBar.fire();
                break;
              case 9:
              case 1e3:
              case 1002:
              case 1003:
                this._coreMouseService.activeProtocol = "NONE";
                break;
              case 1004:
                this._coreService.decPrivateModes.sendFocus = false;
                break;
              case 1005:
                this._logService.debug("DECRST 1005 not supported (see #2507)");
                break;
              case 1006:
              case 1016:
                this._coreMouseService.activeEncoding = "DEFAULT";
                break;
              case 1015:
                this._logService.debug("DECRST 1015 not supported (see #2507)");
                break;
              case 25:
                this._coreService.isCursorHidden = true;
                break;
              case 1048:
                this.restoreCursor();
                break;
              case 1049:
              case 47:
              case 1047:
                this._bufferService.buffers.activateNormalBuffer(), 1049 === e3.params[t3] && this.restoreCursor(), this._coreService.isCursorInitialized = true, this._onRequestRefreshRows.fire(void 0), this._onRequestSyncScrollBar.fire();
                break;
              case 2004:
                this._coreService.decPrivateModes.bracketedPasteMode = false;
                break;
              case 2026:
                this._coreService.decPrivateModes.synchronizedOutput = false, this._onRequestRefreshRows.fire(void 0);
            }
            return true;
          }
          requestMode(e3, t3) {
            const s3 = this._coreService.decPrivateModes, { activeProtocol: i3, activeEncoding: r3 } = this._coreMouseService, o2 = this._coreService, { buffers: a2, cols: h2 } = this._bufferService, { active: c2, alt: l2 } = a2, u2 = this._optionsService.rawOptions, d2 = (e4) => e4 ? 1 : 2, f2 = e3.params[0];
            return _2 = f2, p2 = t3 ? 2 === f2 ? 4 : 4 === f2 ? d2(o2.modes.insertMode) : 12 === f2 ? 3 : 20 === f2 ? d2(u2.convertEol) : 0 : 1 === f2 ? d2(s3.applicationCursorKeys) : 3 === f2 ? u2.windowOptions.setWinLines ? 80 === h2 ? 2 : 132 === h2 ? 1 : 0 : 0 : 6 === f2 ? d2(s3.origin) : 7 === f2 ? d2(s3.wraparound) : 8 === f2 ? 3 : 9 === f2 ? d2("X10" === i3) : 12 === f2 ? d2(u2.cursorBlink) : 25 === f2 ? d2(!o2.isCursorHidden) : 45 === f2 ? d2(s3.reverseWraparound) : 66 === f2 ? d2(s3.applicationKeypad) : 67 === f2 ? 4 : 1e3 === f2 ? d2("VT200" === i3) : 1002 === f2 ? d2("DRAG" === i3) : 1003 === f2 ? d2("ANY" === i3) : 1004 === f2 ? d2(s3.sendFocus) : 1005 === f2 ? 4 : 1006 === f2 ? d2("SGR" === r3) : 1015 === f2 ? 4 : 1016 === f2 ? d2("SGR_PIXELS" === r3) : 1048 === f2 ? 1 : 47 === f2 || 1047 === f2 || 1049 === f2 ? d2(c2 === l2) : 2004 === f2 ? d2(s3.bracketedPasteMode) : 2026 === f2 ? d2(s3.synchronizedOutput) : 0, o2.triggerDataEvent(`${n2.C0.ESC}[${t3 ? "" : "?"}${_2};${p2}$y`), true;
            var _2, p2;
          }
          _updateAttrColor(e3, t3, s3, i3, r3) {
            return 2 === t3 ? (e3 |= 50331648, e3 &= -16777216, e3 |= f.AttributeData.fromColorRGB([s3, i3, r3])) : 5 === t3 && (e3 &= -50331904, e3 |= 33554432 | 255 & s3), e3;
          }
          _extractColor(e3, t3, s3) {
            const i3 = [0, 0, -1, 0, 0, 0];
            let r3 = 0, n3 = 0;
            do {
              if (i3[n3 + r3] = e3.params[t3 + n3], e3.hasSubParams(t3 + n3)) {
                const s4 = e3.getSubParams(t3 + n3);
                let o2 = 0;
                do {
                  5 === i3[1] && (r3 = 1), i3[n3 + o2 + 1 + r3] = s4[o2];
                } while (++o2 < s4.length && o2 + n3 + 1 + r3 < i3.length);
                break;
              }
              if (5 === i3[1] && n3 + r3 >= 2 || 2 === i3[1] && n3 + r3 >= 5) break;
              i3[1] && (r3 = 1);
            } while (++n3 + t3 < e3.length && n3 + r3 < i3.length);
            for (let e4 = 2; e4 < i3.length; ++e4) -1 === i3[e4] && (i3[e4] = 0);
            switch (i3[0]) {
              case 38:
                s3.fg = this._updateAttrColor(s3.fg, i3[1], i3[3], i3[4], i3[5]);
                break;
              case 48:
                s3.bg = this._updateAttrColor(s3.bg, i3[1], i3[3], i3[4], i3[5]);
                break;
              case 58:
                s3.extended = s3.extended.clone(), s3.extended.underlineColor = this._updateAttrColor(s3.extended.underlineColor, i3[1], i3[3], i3[4], i3[5]);
            }
            return n3;
          }
          _processUnderline(e3, t3) {
            t3.extended = t3.extended.clone(), (!~e3 || e3 > 5) && (e3 = 1), t3.extended.underlineStyle = e3, t3.fg |= 268435456, 0 === e3 && (t3.fg &= -268435457), t3.updateExtended();
          }
          _processSGR0(e3) {
            e3.fg = l.DEFAULT_ATTR_DATA.fg, e3.bg = l.DEFAULT_ATTR_DATA.bg, e3.extended = e3.extended.clone(), e3.extended.underlineStyle = 0, e3.extended.underlineColor &= -67108864, e3.updateExtended();
          }
          charAttributes(e3) {
            if (1 === e3.length && 0 === e3.params[0]) return this._processSGR0(this._curAttrData), true;
            const t3 = e3.length;
            let s3;
            const i3 = this._curAttrData;
            for (let r3 = 0; r3 < t3; r3++) s3 = e3.params[r3], s3 >= 30 && s3 <= 37 ? (i3.fg &= -50331904, i3.fg |= 16777216 | s3 - 30) : s3 >= 40 && s3 <= 47 ? (i3.bg &= -50331904, i3.bg |= 16777216 | s3 - 40) : s3 >= 90 && s3 <= 97 ? (i3.fg &= -50331904, i3.fg |= 16777224 | s3 - 90) : s3 >= 100 && s3 <= 107 ? (i3.bg &= -50331904, i3.bg |= 16777224 | s3 - 100) : 0 === s3 ? this._processSGR0(i3) : 1 === s3 ? i3.fg |= 134217728 : 3 === s3 ? i3.bg |= 67108864 : 4 === s3 ? (i3.fg |= 268435456, this._processUnderline(e3.hasSubParams(r3) ? e3.getSubParams(r3)[0] : 1, i3)) : 5 === s3 ? i3.fg |= 536870912 : 7 === s3 ? i3.fg |= 67108864 : 8 === s3 ? i3.fg |= 1073741824 : 9 === s3 ? i3.fg |= 2147483648 : 2 === s3 ? i3.bg |= 134217728 : 21 === s3 ? this._processUnderline(2, i3) : 22 === s3 ? (i3.fg &= -134217729, i3.bg &= -134217729) : 23 === s3 ? i3.bg &= -67108865 : 24 === s3 ? (i3.fg &= -268435457, this._processUnderline(0, i3)) : 25 === s3 ? i3.fg &= -536870913 : 27 === s3 ? i3.fg &= -67108865 : 28 === s3 ? i3.fg &= -1073741825 : 29 === s3 ? i3.fg &= 2147483647 : 39 === s3 ? (i3.fg &= -67108864, i3.fg |= 16777215 & l.DEFAULT_ATTR_DATA.fg) : 49 === s3 ? (i3.bg &= -67108864, i3.bg |= 16777215 & l.DEFAULT_ATTR_DATA.bg) : 38 === s3 || 48 === s3 || 58 === s3 ? r3 += this._extractColor(e3, r3, i3) : 53 === s3 ? i3.bg |= 1073741824 : 55 === s3 ? i3.bg &= -1073741825 : 59 === s3 ? (i3.extended = i3.extended.clone(), i3.extended.underlineColor = -1, i3.updateExtended()) : 100 === s3 ? (i3.fg &= -67108864, i3.fg |= 16777215 & l.DEFAULT_ATTR_DATA.fg, i3.bg &= -67108864, i3.bg |= 16777215 & l.DEFAULT_ATTR_DATA.bg) : this._logService.debug("Unknown SGR attribute: %d.", s3);
            return true;
          }
          deviceStatus(e3) {
            switch (e3.params[0]) {
              case 5:
                this._coreService.triggerDataEvent(`${n2.C0.ESC}[0n`);
                break;
              case 6:
                const e4 = this._activeBuffer.y + 1, t3 = this._activeBuffer.x + 1;
                this._coreService.triggerDataEvent(`${n2.C0.ESC}[${e4};${t3}R`);
            }
            return true;
          }
          deviceStatusPrivate(e3) {
            if (6 === e3.params[0]) {
              const e4 = this._activeBuffer.y + 1, t3 = this._activeBuffer.x + 1;
              this._coreService.triggerDataEvent(`${n2.C0.ESC}[?${e4};${t3}R`);
            }
            return true;
          }
          softReset(e3) {
            return this._coreService.isCursorHidden = false, this._onRequestSyncScrollBar.fire(), this._activeBuffer.scrollTop = 0, this._activeBuffer.scrollBottom = this._bufferService.rows - 1, this._curAttrData = l.DEFAULT_ATTR_DATA.clone(), this._coreService.reset(), this._charsetService.reset(), this._activeBuffer.savedX = 0, this._activeBuffer.savedY = this._activeBuffer.ybase, this._activeBuffer.savedCurAttrData.fg = this._curAttrData.fg, this._activeBuffer.savedCurAttrData.bg = this._curAttrData.bg, this._activeBuffer.savedCharset = this._charsetService.charset, this._coreService.decPrivateModes.origin = false, true;
          }
          setCursorStyle(e3) {
            const t3 = 0 === e3.length ? 1 : e3.params[0];
            if (0 === t3) this._coreService.decPrivateModes.cursorStyle = void 0, this._coreService.decPrivateModes.cursorBlink = void 0;
            else {
              switch (t3) {
                case 1:
                case 2:
                  this._coreService.decPrivateModes.cursorStyle = "block";
                  break;
                case 3:
                case 4:
                  this._coreService.decPrivateModes.cursorStyle = "underline";
                  break;
                case 5:
                case 6:
                  this._coreService.decPrivateModes.cursorStyle = "bar";
              }
              const e4 = t3 % 2 == 1;
              this._coreService.decPrivateModes.cursorBlink = e4;
            }
            return true;
          }
          setScrollRegion(e3) {
            const t3 = e3.params[0] || 1;
            let s3;
            return (e3.length < 2 || (s3 = e3.params[1]) > this._bufferService.rows || 0 === s3) && (s3 = this._bufferService.rows), s3 > t3 && (this._activeBuffer.scrollTop = t3 - 1, this._activeBuffer.scrollBottom = s3 - 1, this._setCursor(0, 0)), true;
          }
          windowOptions(e3) {
            if (!C(e3.params[0], this._optionsService.rawOptions.windowOptions)) return true;
            const t3 = e3.length > 1 ? e3.params[1] : 0;
            switch (e3.params[0]) {
              case 14:
                2 !== t3 && this._onRequestWindowsOptionsReport.fire(w.GET_WIN_SIZE_PIXELS);
                break;
              case 16:
                this._onRequestWindowsOptionsReport.fire(w.GET_CELL_SIZE_PIXELS);
                break;
              case 18:
                this._bufferService && this._coreService.triggerDataEvent(`${n2.C0.ESC}[8;${this._bufferService.rows};${this._bufferService.cols}t`);
                break;
              case 22:
                0 !== t3 && 2 !== t3 || (this._windowTitleStack.push(this._windowTitle), this._windowTitleStack.length > 10 && this._windowTitleStack.shift()), 0 !== t3 && 1 !== t3 || (this._iconNameStack.push(this._iconName), this._iconNameStack.length > 10 && this._iconNameStack.shift());
                break;
              case 23:
                0 !== t3 && 2 !== t3 || this._windowTitleStack.length && this.setTitle(this._windowTitleStack.pop()), 0 !== t3 && 1 !== t3 || this._iconNameStack.length && this.setIconName(this._iconNameStack.pop());
            }
            return true;
          }
          saveCursor(e3) {
            return this._activeBuffer.savedX = this._activeBuffer.x, this._activeBuffer.savedY = this._activeBuffer.ybase + this._activeBuffer.y, this._activeBuffer.savedCurAttrData.fg = this._curAttrData.fg, this._activeBuffer.savedCurAttrData.bg = this._curAttrData.bg, this._activeBuffer.savedCharset = this._charsetService.charset, true;
          }
          restoreCursor(e3) {
            return this._activeBuffer.x = this._activeBuffer.savedX || 0, this._activeBuffer.y = Math.max(this._activeBuffer.savedY - this._activeBuffer.ybase, 0), this._curAttrData.fg = this._activeBuffer.savedCurAttrData.fg, this._curAttrData.bg = this._activeBuffer.savedCurAttrData.bg, this._charsetService.charset = this._savedCharset, this._activeBuffer.savedCharset && (this._charsetService.charset = this._activeBuffer.savedCharset), this._restrictCursor(), true;
          }
          setTitle(e3) {
            return this._windowTitle = e3, this._onTitleChange.fire(e3), true;
          }
          setIconName(e3) {
            return this._iconName = e3, true;
          }
          setOrReportIndexedColor(e3) {
            const t3 = [], s3 = e3.split(";");
            for (; s3.length > 1; ) {
              const e4 = s3.shift(), i3 = s3.shift();
              if (/^\d+$/.exec(e4)) {
                const s4 = parseInt(e4);
                if (k(s4)) if ("?" === i3) t3.push({ type: 0, index: s4 });
                else {
                  const e5 = (0, m.parseColor)(i3);
                  e5 && t3.push({ type: 1, index: s4, color: e5 });
                }
              }
            }
            return t3.length && this._onColor.fire(t3), true;
          }
          setHyperlink(e3) {
            const t3 = e3.indexOf(";");
            if (-1 === t3) return true;
            const s3 = e3.slice(0, t3).trim(), i3 = e3.slice(t3 + 1);
            return i3 ? this._createHyperlink(s3, i3) : !s3.trim() && this._finishHyperlink();
          }
          _createHyperlink(e3, t3) {
            this._getCurrentLinkId() && this._finishHyperlink();
            const s3 = e3.split(":");
            let i3;
            const r3 = s3.findIndex(((e4) => e4.startsWith("id=")));
            return -1 !== r3 && (i3 = s3[r3].slice(3) || void 0), this._curAttrData.extended = this._curAttrData.extended.clone(), this._curAttrData.extended.urlId = this._oscLinkService.registerLink({ id: i3, uri: t3 }), this._curAttrData.updateExtended(), true;
          }
          _finishHyperlink() {
            return this._curAttrData.extended = this._curAttrData.extended.clone(), this._curAttrData.extended.urlId = 0, this._curAttrData.updateExtended(), true;
          }
          _setOrReportSpecialColor(e3, t3) {
            const s3 = e3.split(";");
            for (let e4 = 0; e4 < s3.length && !(t3 >= this._specialColors.length); ++e4, ++t3) if ("?" === s3[e4]) this._onColor.fire([{ type: 0, index: this._specialColors[t3] }]);
            else {
              const i3 = (0, m.parseColor)(s3[e4]);
              i3 && this._onColor.fire([{ type: 1, index: this._specialColors[t3], color: i3 }]);
            }
            return true;
          }
          setOrReportFgColor(e3) {
            return this._setOrReportSpecialColor(e3, 0);
          }
          setOrReportBgColor(e3) {
            return this._setOrReportSpecialColor(e3, 1);
          }
          setOrReportCursorColor(e3) {
            return this._setOrReportSpecialColor(e3, 2);
          }
          restoreIndexedColor(e3) {
            if (!e3) return this._onColor.fire([{ type: 2 }]), true;
            const t3 = [], s3 = e3.split(";");
            for (let e4 = 0; e4 < s3.length; ++e4) if (/^\d+$/.exec(s3[e4])) {
              const i3 = parseInt(s3[e4]);
              k(i3) && t3.push({ type: 2, index: i3 });
            }
            return t3.length && this._onColor.fire(t3), true;
          }
          restoreFgColor(e3) {
            return this._onColor.fire([{ type: 2, index: 256 }]), true;
          }
          restoreBgColor(e3) {
            return this._onColor.fire([{ type: 2, index: 257 }]), true;
          }
          restoreCursorColor(e3) {
            return this._onColor.fire([{ type: 2, index: 258 }]), true;
          }
          nextLine() {
            return this._activeBuffer.x = 0, this.index(), true;
          }
          keypadApplicationMode() {
            return this._logService.debug("Serial port requested application keypad."), this._coreService.decPrivateModes.applicationKeypad = true, this._onRequestSyncScrollBar.fire(), true;
          }
          keypadNumericMode() {
            return this._logService.debug("Switching back to normal keypad."), this._coreService.decPrivateModes.applicationKeypad = false, this._onRequestSyncScrollBar.fire(), true;
          }
          selectDefaultCharset() {
            return this._charsetService.setgLevel(0), this._charsetService.setgCharset(0, o.DEFAULT_CHARSET), true;
          }
          selectCharset(e3) {
            return 2 !== e3.length ? (this.selectDefaultCharset(), true) : ("/" === e3[0] || this._charsetService.setgCharset(S[e3[0]], o.CHARSETS[e3[1]] || o.DEFAULT_CHARSET), true);
          }
          index() {
            return this._restrictCursor(), this._activeBuffer.y++, this._activeBuffer.y === this._activeBuffer.scrollBottom + 1 ? (this._activeBuffer.y--, this._bufferService.scroll(this._eraseAttrData())) : this._activeBuffer.y >= this._bufferService.rows && (this._activeBuffer.y = this._bufferService.rows - 1), this._restrictCursor(), true;
          }
          tabSet() {
            return this._activeBuffer.tabs[this._activeBuffer.x] = true, true;
          }
          reverseIndex() {
            if (this._restrictCursor(), this._activeBuffer.y === this._activeBuffer.scrollTop) {
              const e3 = this._activeBuffer.scrollBottom - this._activeBuffer.scrollTop;
              this._activeBuffer.lines.shiftElements(this._activeBuffer.ybase + this._activeBuffer.y, e3, 1), this._activeBuffer.lines.set(this._activeBuffer.ybase + this._activeBuffer.y, this._activeBuffer.getBlankLine(this._eraseAttrData())), this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop, this._activeBuffer.scrollBottom);
            } else this._activeBuffer.y--, this._restrictCursor();
            return true;
          }
          fullReset() {
            return this._parser.reset(), this._onRequestReset.fire(), true;
          }
          reset() {
            this._curAttrData = l.DEFAULT_ATTR_DATA.clone(), this._eraseAttrDataInternal = l.DEFAULT_ATTR_DATA.clone();
          }
          _eraseAttrData() {
            return this._eraseAttrDataInternal.bg &= -67108864, this._eraseAttrDataInternal.bg |= 67108863 & this._curAttrData.bg, this._eraseAttrDataInternal;
          }
          setgLevel(e3) {
            return this._charsetService.setgLevel(e3), true;
          }
          screenAlignmentPattern() {
            const e3 = new d.CellData();
            e3.content = 1 << 22 | "E".charCodeAt(0), e3.fg = this._curAttrData.fg, e3.bg = this._curAttrData.bg, this._setCursor(0, 0);
            for (let t3 = 0; t3 < this._bufferService.rows; ++t3) {
              const s3 = this._activeBuffer.ybase + this._activeBuffer.y + t3, i3 = this._activeBuffer.lines.get(s3);
              i3 && (i3.fill(e3), i3.isWrapped = false);
            }
            return this._dirtyRowTracker.markAllDirty(), this._setCursor(0, 0), true;
          }
          requestStatusString(e3, t3) {
            const s3 = this._bufferService.buffer, i3 = this._optionsService.rawOptions;
            return ((e4) => (this._coreService.triggerDataEvent(`${n2.C0.ESC}${e4}${n2.C0.ESC}\\`), true))('"q' === e3 ? `P1$r${this._curAttrData.isProtected() ? 1 : 0}"q` : '"p' === e3 ? 'P1$r61;1"p' : "r" === e3 ? `P1$r${s3.scrollTop + 1};${s3.scrollBottom + 1}r` : "m" === e3 ? "P1$r0m" : " q" === e3 ? `P1$r${{ block: 2, underline: 4, bar: 6 }[i3.cursorStyle] - (i3.cursorBlink ? 1 : 0)} q` : "P0$r");
          }
          markRangeDirty(e3, t3) {
            this._dirtyRowTracker.markRangeDirty(e3, t3);
          }
        }
        t2.InputHandler = A;
        let L = class {
          constructor(e3) {
            this._bufferService = e3, this.clearRange();
          }
          clearRange() {
            this.start = this._bufferService.buffer.y, this.end = this._bufferService.buffer.y;
          }
          markDirty(e3) {
            e3 < this.start ? this.start = e3 : e3 > this.end && (this.end = e3);
          }
          markRangeDirty(e3, t3) {
            e3 > t3 && (E = e3, e3 = t3, t3 = E), e3 < this.start && (this.start = e3), t3 > this.end && (this.end = t3);
          }
          markAllDirty() {
            this.markRangeDirty(0, this._bufferService.rows - 1);
          }
        };
        function k(e3) {
          return 0 <= e3 && e3 < 256;
        }
        L = i2([r2(0, _.IBufferService)], L);
      }, 701: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.isChromeOS = t2.isLinux = t2.isWindows = t2.isIphone = t2.isIpad = t2.isMac = t2.isSafari = t2.isLegacyEdge = t2.isFirefox = t2.isNode = void 0, t2.getSafariVersion = function() {
          if (!t2.isSafari) return 0;
          const e3 = s2.match(/Version\/(\d+)/);
          return null === e3 || e3.length < 2 ? 0 : parseInt(e3[1]);
        }, t2.isNode = "undefined" != typeof process && "title" in process;
        const s2 = t2.isNode ? "node" : navigator.userAgent, i2 = t2.isNode ? "node" : navigator.platform;
        t2.isFirefox = s2.includes("Firefox"), t2.isLegacyEdge = s2.includes("Edge"), t2.isSafari = /^((?!chrome|android).)*safari/i.test(s2), t2.isMac = ["Macintosh", "MacIntel", "MacPPC", "Mac68K"].includes(i2), t2.isIpad = "iPad" === i2, t2.isIphone = "iPhone" === i2, t2.isWindows = ["Windows", "Win16", "Win32", "WinCE"].includes(i2), t2.isLinux = i2.indexOf("Linux") >= 0, t2.isChromeOS = /\bCrOS\b/.test(s2);
      }, 6168: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.DebouncedIdleTask = t2.IdleTaskQueue = t2.PriorityTaskQueue = void 0;
        const i2 = s2(701);
        class r2 {
          constructor() {
            this._tasks = [], this._i = 0;
          }
          enqueue(e3) {
            this._tasks.push(e3), this._start();
          }
          flush() {
            for (; this._i < this._tasks.length; ) this._tasks[this._i]() || this._i++;
            this.clear();
          }
          clear() {
            this._idleCallback && (this._cancelCallback(this._idleCallback), this._idleCallback = void 0), this._i = 0, this._tasks.length = 0;
          }
          _start() {
            this._idleCallback || (this._idleCallback = this._requestCallback(this._process.bind(this)));
          }
          _process(e3) {
            this._idleCallback = void 0;
            let t3 = 0, s3 = 0, i3 = e3.timeRemaining(), r3 = 0;
            for (; this._i < this._tasks.length; ) {
              if (t3 = performance.now(), this._tasks[this._i]() || this._i++, t3 = Math.max(1, performance.now() - t3), s3 = Math.max(t3, s3), r3 = e3.timeRemaining(), 1.5 * s3 > r3) return i3 - t3 < -20 && console.warn(`task queue exceeded allotted deadline by ${Math.abs(Math.round(i3 - t3))}ms`), void this._start();
              i3 = r3;
            }
            this.clear();
          }
        }
        class n2 extends r2 {
          _requestCallback(e3) {
            return setTimeout((() => e3(this._createDeadline(16))));
          }
          _cancelCallback(e3) {
            clearTimeout(e3);
          }
          _createDeadline(e3) {
            const t3 = performance.now() + e3;
            return { timeRemaining: () => Math.max(0, t3 - performance.now()) };
          }
        }
        t2.PriorityTaskQueue = n2, t2.IdleTaskQueue = !i2.isNode && "requestIdleCallback" in window ? class extends r2 {
          _requestCallback(e3) {
            return requestIdleCallback(e3);
          }
          _cancelCallback(e3) {
            cancelIdleCallback(e3);
          }
        } : n2, t2.DebouncedIdleTask = class {
          constructor() {
            this._queue = new t2.IdleTaskQueue();
          }
          set(e3) {
            this._queue.clear(), this._queue.enqueue(e3);
          }
          flush() {
            this._queue.flush();
          }
        };
      }, 5882: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.updateWindowsModeWrappedState = function(e3) {
          const t3 = e3.buffer.lines.get(e3.buffer.ybase + e3.buffer.y - 1), s3 = t3?.get(e3.cols - 1), r2 = e3.buffer.lines.get(e3.buffer.ybase + e3.buffer.y);
          r2 && s3 && (r2.isWrapped = s3[i2.CHAR_DATA_CODE_INDEX] !== i2.NULL_CELL_CODE && s3[i2.CHAR_DATA_CODE_INDEX] !== i2.WHITESPACE_CELL_CODE);
        };
        const i2 = s2(8938);
      }, 5451: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.ExtendedAttrs = t2.AttributeData = void 0;
        class s2 {
          constructor() {
            this.fg = 0, this.bg = 0, this.extended = new i2();
          }
          static toColorRGB(e3) {
            return [e3 >>> 16 & 255, e3 >>> 8 & 255, 255 & e3];
          }
          static fromColorRGB(e3) {
            return (255 & e3[0]) << 16 | (255 & e3[1]) << 8 | 255 & e3[2];
          }
          clone() {
            const e3 = new s2();
            return e3.fg = this.fg, e3.bg = this.bg, e3.extended = this.extended.clone(), e3;
          }
          isInverse() {
            return 67108864 & this.fg;
          }
          isBold() {
            return 134217728 & this.fg;
          }
          isUnderline() {
            return this.hasExtendedAttrs() && 0 !== this.extended.underlineStyle ? 1 : 268435456 & this.fg;
          }
          isBlink() {
            return 536870912 & this.fg;
          }
          isInvisible() {
            return 1073741824 & this.fg;
          }
          isItalic() {
            return 67108864 & this.bg;
          }
          isDim() {
            return 134217728 & this.bg;
          }
          isStrikethrough() {
            return 2147483648 & this.fg;
          }
          isProtected() {
            return 536870912 & this.bg;
          }
          isOverline() {
            return 1073741824 & this.bg;
          }
          getFgColorMode() {
            return 50331648 & this.fg;
          }
          getBgColorMode() {
            return 50331648 & this.bg;
          }
          isFgRGB() {
            return !(50331648 & ~this.fg);
          }
          isBgRGB() {
            return !(50331648 & ~this.bg);
          }
          isFgPalette() {
            return 16777216 == (50331648 & this.fg) || 33554432 == (50331648 & this.fg);
          }
          isBgPalette() {
            return 16777216 == (50331648 & this.bg) || 33554432 == (50331648 & this.bg);
          }
          isFgDefault() {
            return !(50331648 & this.fg);
          }
          isBgDefault() {
            return !(50331648 & this.bg);
          }
          isAttributeDefault() {
            return 0 === this.fg && 0 === this.bg;
          }
          getFgColor() {
            switch (50331648 & this.fg) {
              case 16777216:
              case 33554432:
                return 255 & this.fg;
              case 50331648:
                return 16777215 & this.fg;
              default:
                return -1;
            }
          }
          getBgColor() {
            switch (50331648 & this.bg) {
              case 16777216:
              case 33554432:
                return 255 & this.bg;
              case 50331648:
                return 16777215 & this.bg;
              default:
                return -1;
            }
          }
          hasExtendedAttrs() {
            return 268435456 & this.bg;
          }
          updateExtended() {
            this.extended.isEmpty() ? this.bg &= -268435457 : this.bg |= 268435456;
          }
          getUnderlineColor() {
            if (268435456 & this.bg && ~this.extended.underlineColor) switch (50331648 & this.extended.underlineColor) {
              case 16777216:
              case 33554432:
                return 255 & this.extended.underlineColor;
              case 50331648:
                return 16777215 & this.extended.underlineColor;
              default:
                return this.getFgColor();
            }
            return this.getFgColor();
          }
          getUnderlineColorMode() {
            return 268435456 & this.bg && ~this.extended.underlineColor ? 50331648 & this.extended.underlineColor : this.getFgColorMode();
          }
          isUnderlineColorRGB() {
            return 268435456 & this.bg && ~this.extended.underlineColor ? !(50331648 & ~this.extended.underlineColor) : this.isFgRGB();
          }
          isUnderlineColorPalette() {
            return 268435456 & this.bg && ~this.extended.underlineColor ? 16777216 == (50331648 & this.extended.underlineColor) || 33554432 == (50331648 & this.extended.underlineColor) : this.isFgPalette();
          }
          isUnderlineColorDefault() {
            return 268435456 & this.bg && ~this.extended.underlineColor ? !(50331648 & this.extended.underlineColor) : this.isFgDefault();
          }
          getUnderlineStyle() {
            return 268435456 & this.fg ? 268435456 & this.bg ? this.extended.underlineStyle : 1 : 0;
          }
          getUnderlineVariantOffset() {
            return this.extended.underlineVariantOffset;
          }
        }
        t2.AttributeData = s2;
        class i2 {
          get ext() {
            return this._urlId ? -469762049 & this._ext | this.underlineStyle << 26 : this._ext;
          }
          set ext(e3) {
            this._ext = e3;
          }
          get underlineStyle() {
            return this._urlId ? 5 : (469762048 & this._ext) >> 26;
          }
          set underlineStyle(e3) {
            this._ext &= -469762049, this._ext |= e3 << 26 & 469762048;
          }
          get underlineColor() {
            return 67108863 & this._ext;
          }
          set underlineColor(e3) {
            this._ext &= -67108864, this._ext |= 67108863 & e3;
          }
          get urlId() {
            return this._urlId;
          }
          set urlId(e3) {
            this._urlId = e3;
          }
          get underlineVariantOffset() {
            const e3 = (3758096384 & this._ext) >> 29;
            return e3 < 0 ? 4294967288 ^ e3 : e3;
          }
          set underlineVariantOffset(e3) {
            this._ext &= 536870911, this._ext |= e3 << 29 & 3758096384;
          }
          constructor(e3 = 0, t3 = 0) {
            this._ext = 0, this._urlId = 0, this._ext = e3, this._urlId = t3;
          }
          clone() {
            return new i2(this._ext, this._urlId);
          }
          isEmpty() {
            return 0 === this.underlineStyle && 0 === this._urlId;
          }
        }
        t2.ExtendedAttrs = i2;
      }, 1073: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.Buffer = t2.MAX_BUFFER_SIZE = void 0;
        const i2 = s2(5639), r2 = s2(6168), n2 = s2(5451), o = s2(6107), a = s2(732), h = s2(3055), c = s2(8938), l = s2(8158), u = s2(6760);
        t2.MAX_BUFFER_SIZE = 4294967295, t2.Buffer = class {
          constructor(e3, t3, s3) {
            this._hasScrollback = e3, this._optionsService = t3, this._bufferService = s3, this.ydisp = 0, this.ybase = 0, this.y = 0, this.x = 0, this.tabs = {}, this.savedY = 0, this.savedX = 0, this.savedCurAttrData = o.DEFAULT_ATTR_DATA.clone(), this.savedCharset = u.DEFAULT_CHARSET, this.markers = [], this._nullCell = h.CellData.fromCharData([0, c.NULL_CELL_CHAR, c.NULL_CELL_WIDTH, c.NULL_CELL_CODE]), this._whitespaceCell = h.CellData.fromCharData([0, c.WHITESPACE_CELL_CHAR, c.WHITESPACE_CELL_WIDTH, c.WHITESPACE_CELL_CODE]), this._isClearing = false, this._memoryCleanupQueue = new r2.IdleTaskQueue(), this._memoryCleanupPosition = 0, this._cols = this._bufferService.cols, this._rows = this._bufferService.rows, this.lines = new i2.CircularList(this._getCorrectBufferLength(this._rows)), this.scrollTop = 0, this.scrollBottom = this._rows - 1, this.setupTabStops();
          }
          getNullCell(e3) {
            return e3 ? (this._nullCell.fg = e3.fg, this._nullCell.bg = e3.bg, this._nullCell.extended = e3.extended) : (this._nullCell.fg = 0, this._nullCell.bg = 0, this._nullCell.extended = new n2.ExtendedAttrs()), this._nullCell;
          }
          getWhitespaceCell(e3) {
            return e3 ? (this._whitespaceCell.fg = e3.fg, this._whitespaceCell.bg = e3.bg, this._whitespaceCell.extended = e3.extended) : (this._whitespaceCell.fg = 0, this._whitespaceCell.bg = 0, this._whitespaceCell.extended = new n2.ExtendedAttrs()), this._whitespaceCell;
          }
          getBlankLine(e3, t3) {
            return new o.BufferLine(this._bufferService.cols, this.getNullCell(e3), t3);
          }
          get hasScrollback() {
            return this._hasScrollback && this.lines.maxLength > this._rows;
          }
          get isCursorInViewport() {
            const e3 = this.ybase + this.y - this.ydisp;
            return e3 >= 0 && e3 < this._rows;
          }
          _getCorrectBufferLength(e3) {
            if (!this._hasScrollback) return e3;
            const s3 = e3 + this._optionsService.rawOptions.scrollback;
            return s3 > t2.MAX_BUFFER_SIZE ? t2.MAX_BUFFER_SIZE : s3;
          }
          fillViewportRows(e3) {
            if (0 === this.lines.length) {
              void 0 === e3 && (e3 = o.DEFAULT_ATTR_DATA);
              let t3 = this._rows;
              for (; t3--; ) this.lines.push(this.getBlankLine(e3));
            }
          }
          clear() {
            this.ydisp = 0, this.ybase = 0, this.y = 0, this.x = 0, this.lines = new i2.CircularList(this._getCorrectBufferLength(this._rows)), this.scrollTop = 0, this.scrollBottom = this._rows - 1, this.setupTabStops();
          }
          resize(e3, t3) {
            const s3 = this.getNullCell(o.DEFAULT_ATTR_DATA);
            let i3 = 0;
            const r3 = this._getCorrectBufferLength(t3);
            if (r3 > this.lines.maxLength && (this.lines.maxLength = r3), this.lines.length > 0) {
              if (this._cols < e3) for (let t4 = 0; t4 < this.lines.length; t4++) i3 += +this.lines.get(t4).resize(e3, s3);
              let n3 = 0;
              if (this._rows < t3) for (let i4 = this._rows; i4 < t3; i4++) this.lines.length < t3 + this.ybase && (this._optionsService.rawOptions.windowsMode || void 0 !== this._optionsService.rawOptions.windowsPty.backend || void 0 !== this._optionsService.rawOptions.windowsPty.buildNumber ? this.lines.push(new o.BufferLine(e3, s3)) : this.ybase > 0 && this.lines.length <= this.ybase + this.y + n3 + 1 ? (this.ybase--, n3++, this.ydisp > 0 && this.ydisp--) : this.lines.push(new o.BufferLine(e3, s3)));
              else for (let e4 = this._rows; e4 > t3; e4--) this.lines.length > t3 + this.ybase && (this.lines.length > this.ybase + this.y + 1 ? this.lines.pop() : (this.ybase++, this.ydisp++));
              if (r3 < this.lines.maxLength) {
                const e4 = this.lines.length - r3;
                e4 > 0 && (this.lines.trimStart(e4), this.ybase = Math.max(this.ybase - e4, 0), this.ydisp = Math.max(this.ydisp - e4, 0), this.savedY = Math.max(this.savedY - e4, 0)), this.lines.maxLength = r3;
              }
              this.x = Math.min(this.x, e3 - 1), this.y = Math.min(this.y, t3 - 1), n3 && (this.y += n3), this.savedX = Math.min(this.savedX, e3 - 1), this.scrollTop = 0;
            }
            if (this.scrollBottom = t3 - 1, this._isReflowEnabled && (this._reflow(e3, t3), this._cols > e3)) for (let t4 = 0; t4 < this.lines.length; t4++) i3 += +this.lines.get(t4).resize(e3, s3);
            this._cols = e3, this._rows = t3, this._memoryCleanupQueue.clear(), i3 > 0.1 * this.lines.length && (this._memoryCleanupPosition = 0, this._memoryCleanupQueue.enqueue((() => this._batchedMemoryCleanup())));
          }
          _batchedMemoryCleanup() {
            let e3 = true;
            this._memoryCleanupPosition >= this.lines.length && (this._memoryCleanupPosition = 0, e3 = false);
            let t3 = 0;
            for (; this._memoryCleanupPosition < this.lines.length; ) if (t3 += this.lines.get(this._memoryCleanupPosition++).cleanupMemory(), t3 > 100) return true;
            return e3;
          }
          get _isReflowEnabled() {
            const e3 = this._optionsService.rawOptions.windowsPty;
            return e3 && e3.buildNumber ? this._hasScrollback && "conpty" === e3.backend && e3.buildNumber >= 21376 : this._hasScrollback && !this._optionsService.rawOptions.windowsMode;
          }
          _reflow(e3, t3) {
            this._cols !== e3 && (e3 > this._cols ? this._reflowLarger(e3, t3) : this._reflowSmaller(e3, t3));
          }
          _reflowLarger(e3, t3) {
            const s3 = this._optionsService.rawOptions.reflowCursorLine, i3 = (0, a.reflowLargerGetLinesToRemove)(this.lines, this._cols, e3, this.ybase + this.y, this.getNullCell(o.DEFAULT_ATTR_DATA), s3);
            if (i3.length > 0) {
              const s4 = (0, a.reflowLargerCreateNewLayout)(this.lines, i3);
              (0, a.reflowLargerApplyNewLayout)(this.lines, s4.layout), this._reflowLargerAdjustViewport(e3, t3, s4.countRemoved);
            }
          }
          _reflowLargerAdjustViewport(e3, t3, s3) {
            const i3 = this.getNullCell(o.DEFAULT_ATTR_DATA);
            let r3 = s3;
            for (; r3-- > 0; ) 0 === this.ybase ? (this.y > 0 && this.y--, this.lines.length < t3 && this.lines.push(new o.BufferLine(e3, i3))) : (this.ydisp === this.ybase && this.ydisp--, this.ybase--);
            this.savedY = Math.max(this.savedY - s3, 0);
          }
          _reflowSmaller(e3, t3) {
            const s3 = this._optionsService.rawOptions.reflowCursorLine, i3 = this.getNullCell(o.DEFAULT_ATTR_DATA), r3 = [];
            let n3 = 0;
            for (let h2 = this.lines.length - 1; h2 >= 0; h2--) {
              let c2 = this.lines.get(h2);
              if (!c2 || !c2.isWrapped && c2.getTrimmedLength() <= e3) continue;
              const l2 = [c2];
              for (; c2.isWrapped && h2 > 0; ) c2 = this.lines.get(--h2), l2.unshift(c2);
              if (!s3) {
                const e4 = this.ybase + this.y;
                if (e4 >= h2 && e4 < h2 + l2.length) continue;
              }
              const u2 = l2[l2.length - 1].getTrimmedLength(), d = (0, a.reflowSmallerGetNewLineLengths)(l2, this._cols, e3), f = d.length - l2.length;
              let _;
              _ = 0 === this.ybase && this.y !== this.lines.length - 1 ? Math.max(0, this.y - this.lines.maxLength + f) : Math.max(0, this.lines.length - this.lines.maxLength + f);
              const p = [];
              for (let e4 = 0; e4 < f; e4++) {
                const e5 = this.getBlankLine(o.DEFAULT_ATTR_DATA, true);
                p.push(e5);
              }
              p.length > 0 && (r3.push({ start: h2 + l2.length + n3, newLines: p }), n3 += p.length), l2.push(...p);
              let g = d.length - 1, v = d[g];
              0 === v && (g--, v = d[g]);
              let m = l2.length - f - 1, b = u2;
              for (; m >= 0; ) {
                const e4 = Math.min(b, v);
                if (void 0 === l2[g]) break;
                if (l2[g].copyCellsFrom(l2[m], b - e4, v - e4, e4, true), v -= e4, 0 === v && (g--, v = d[g]), b -= e4, 0 === b) {
                  m--;
                  const e5 = Math.max(m, 0);
                  b = (0, a.getWrappedLineTrimmedLength)(l2, e5, this._cols);
                }
              }
              for (let t4 = 0; t4 < l2.length; t4++) d[t4] < e3 && l2[t4].setCell(d[t4], i3);
              let S = f - _;
              for (; S-- > 0; ) 0 === this.ybase ? this.y < t3 - 1 ? (this.y++, this.lines.pop()) : (this.ybase++, this.ydisp++) : this.ybase < Math.min(this.lines.maxLength, this.lines.length + n3) - t3 && (this.ybase === this.ydisp && this.ydisp++, this.ybase++);
              this.savedY = Math.min(this.savedY + f, this.ybase + t3 - 1);
            }
            if (r3.length > 0) {
              const e4 = [], t4 = [];
              for (let e5 = 0; e5 < this.lines.length; e5++) t4.push(this.lines.get(e5));
              const s4 = this.lines.length;
              let i4 = s4 - 1, o2 = 0, a2 = r3[o2];
              this.lines.length = Math.min(this.lines.maxLength, this.lines.length + n3);
              let h2 = 0;
              for (let c3 = Math.min(this.lines.maxLength - 1, s4 + n3 - 1); c3 >= 0; c3--) if (a2 && a2.start > i4 + h2) {
                for (let e5 = a2.newLines.length - 1; e5 >= 0; e5--) this.lines.set(c3--, a2.newLines[e5]);
                c3++, e4.push({ index: i4 + 1, amount: a2.newLines.length }), h2 += a2.newLines.length, a2 = r3[++o2];
              } else this.lines.set(c3, t4[i4--]);
              let c2 = 0;
              for (let t5 = e4.length - 1; t5 >= 0; t5--) e4[t5].index += c2, this.lines.onInsertEmitter.fire(e4[t5]), c2 += e4[t5].amount;
              const l2 = Math.max(0, s4 + n3 - this.lines.maxLength);
              l2 > 0 && this.lines.onTrimEmitter.fire(l2);
            }
          }
          translateBufferLineToString(e3, t3, s3 = 0, i3) {
            const r3 = this.lines.get(e3);
            return r3 ? r3.translateToString(t3, s3, i3) : "";
          }
          getWrappedRangeForLine(e3) {
            let t3 = e3, s3 = e3;
            for (; t3 > 0 && this.lines.get(t3).isWrapped; ) t3--;
            for (; s3 + 1 < this.lines.length && this.lines.get(s3 + 1).isWrapped; ) s3++;
            return { first: t3, last: s3 };
          }
          setupTabStops(e3) {
            for (null != e3 ? this.tabs[e3] || (e3 = this.prevStop(e3)) : (this.tabs = {}, e3 = 0); e3 < this._cols; e3 += this._optionsService.rawOptions.tabStopWidth) this.tabs[e3] = true;
          }
          prevStop(e3) {
            for (null == e3 && (e3 = this.x); !this.tabs[--e3] && e3 > 0; ) ;
            return e3 >= this._cols ? this._cols - 1 : e3 < 0 ? 0 : e3;
          }
          nextStop(e3) {
            for (null == e3 && (e3 = this.x); !this.tabs[++e3] && e3 < this._cols; ) ;
            return e3 >= this._cols ? this._cols - 1 : e3 < 0 ? 0 : e3;
          }
          clearMarkers(e3) {
            this._isClearing = true;
            for (let t3 = 0; t3 < this.markers.length; t3++) this.markers[t3].line === e3 && (this.markers[t3].dispose(), this.markers.splice(t3--, 1));
            this._isClearing = false;
          }
          clearAllMarkers() {
            this._isClearing = true;
            for (let e3 = 0; e3 < this.markers.length; e3++) this.markers[e3].dispose();
            this.markers.length = 0, this._isClearing = false;
          }
          addMarker(e3) {
            const t3 = new l.Marker(e3);
            return this.markers.push(t3), t3.register(this.lines.onTrim(((e4) => {
              t3.line -= e4, t3.line < 0 && t3.dispose();
            }))), t3.register(this.lines.onInsert(((e4) => {
              t3.line >= e4.index && (t3.line += e4.amount);
            }))), t3.register(this.lines.onDelete(((e4) => {
              t3.line >= e4.index && t3.line < e4.index + e4.amount && t3.dispose(), t3.line > e4.index && (t3.line -= e4.amount);
            }))), t3.register(t3.onDispose((() => this._removeMarker(t3)))), t3;
          }
          _removeMarker(e3) {
            this._isClearing || this.markers.splice(this.markers.indexOf(e3), 1);
          }
        };
      }, 6107: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.BufferLine = t2.DEFAULT_ATTR_DATA = void 0;
        const i2 = s2(5451), r2 = s2(3055), n2 = s2(8938), o = s2(726);
        t2.DEFAULT_ATTR_DATA = Object.freeze(new i2.AttributeData());
        let a = 0;
        class h {
          constructor(e3, t3, s3 = false) {
            this.isWrapped = s3, this._combined = {}, this._extendedAttrs = {}, this._data = new Uint32Array(3 * e3);
            const i3 = t3 || r2.CellData.fromCharData([0, n2.NULL_CELL_CHAR, n2.NULL_CELL_WIDTH, n2.NULL_CELL_CODE]);
            for (let t4 = 0; t4 < e3; ++t4) this.setCell(t4, i3);
            this.length = e3;
          }
          get(e3) {
            const t3 = this._data[3 * e3 + 0], s3 = 2097151 & t3;
            return [this._data[3 * e3 + 1], 2097152 & t3 ? this._combined[e3] : s3 ? (0, o.stringFromCodePoint)(s3) : "", t3 >> 22, 2097152 & t3 ? this._combined[e3].charCodeAt(this._combined[e3].length - 1) : s3];
          }
          set(e3, t3) {
            this._data[3 * e3 + 1] = t3[n2.CHAR_DATA_ATTR_INDEX], t3[n2.CHAR_DATA_CHAR_INDEX].length > 1 ? (this._combined[e3] = t3[1], this._data[3 * e3 + 0] = 2097152 | e3 | t3[n2.CHAR_DATA_WIDTH_INDEX] << 22) : this._data[3 * e3 + 0] = t3[n2.CHAR_DATA_CHAR_INDEX].charCodeAt(0) | t3[n2.CHAR_DATA_WIDTH_INDEX] << 22;
          }
          getWidth(e3) {
            return this._data[3 * e3 + 0] >> 22;
          }
          hasWidth(e3) {
            return 12582912 & this._data[3 * e3 + 0];
          }
          getFg(e3) {
            return this._data[3 * e3 + 1];
          }
          getBg(e3) {
            return this._data[3 * e3 + 2];
          }
          hasContent(e3) {
            return 4194303 & this._data[3 * e3 + 0];
          }
          getCodePoint(e3) {
            const t3 = this._data[3 * e3 + 0];
            return 2097152 & t3 ? this._combined[e3].charCodeAt(this._combined[e3].length - 1) : 2097151 & t3;
          }
          isCombined(e3) {
            return 2097152 & this._data[3 * e3 + 0];
          }
          getString(e3) {
            const t3 = this._data[3 * e3 + 0];
            return 2097152 & t3 ? this._combined[e3] : 2097151 & t3 ? (0, o.stringFromCodePoint)(2097151 & t3) : "";
          }
          isProtected(e3) {
            return 536870912 & this._data[3 * e3 + 2];
          }
          loadCell(e3, t3) {
            return a = 3 * e3, t3.content = this._data[a + 0], t3.fg = this._data[a + 1], t3.bg = this._data[a + 2], 2097152 & t3.content && (t3.combinedData = this._combined[e3]), 268435456 & t3.bg && (t3.extended = this._extendedAttrs[e3]), t3;
          }
          setCell(e3, t3) {
            2097152 & t3.content && (this._combined[e3] = t3.combinedData), 268435456 & t3.bg && (this._extendedAttrs[e3] = t3.extended), this._data[3 * e3 + 0] = t3.content, this._data[3 * e3 + 1] = t3.fg, this._data[3 * e3 + 2] = t3.bg;
          }
          setCellFromCodepoint(e3, t3, s3, i3) {
            268435456 & i3.bg && (this._extendedAttrs[e3] = i3.extended), this._data[3 * e3 + 0] = t3 | s3 << 22, this._data[3 * e3 + 1] = i3.fg, this._data[3 * e3 + 2] = i3.bg;
          }
          addCodepointToCell(e3, t3, s3) {
            let i3 = this._data[3 * e3 + 0];
            2097152 & i3 ? this._combined[e3] += (0, o.stringFromCodePoint)(t3) : 2097151 & i3 ? (this._combined[e3] = (0, o.stringFromCodePoint)(2097151 & i3) + (0, o.stringFromCodePoint)(t3), i3 &= -2097152, i3 |= 2097152) : i3 = t3 | 1 << 22, s3 && (i3 &= -12582913, i3 |= s3 << 22), this._data[3 * e3 + 0] = i3;
          }
          insertCells(e3, t3, s3) {
            if ((e3 %= this.length) && 2 === this.getWidth(e3 - 1) && this.setCellFromCodepoint(e3 - 1, 0, 1, s3), t3 < this.length - e3) {
              const i3 = new r2.CellData();
              for (let s4 = this.length - e3 - t3 - 1; s4 >= 0; --s4) this.setCell(e3 + t3 + s4, this.loadCell(e3 + s4, i3));
              for (let i4 = 0; i4 < t3; ++i4) this.setCell(e3 + i4, s3);
            } else for (let t4 = e3; t4 < this.length; ++t4) this.setCell(t4, s3);
            2 === this.getWidth(this.length - 1) && this.setCellFromCodepoint(this.length - 1, 0, 1, s3);
          }
          deleteCells(e3, t3, s3) {
            if (e3 %= this.length, t3 < this.length - e3) {
              const i3 = new r2.CellData();
              for (let s4 = 0; s4 < this.length - e3 - t3; ++s4) this.setCell(e3 + s4, this.loadCell(e3 + t3 + s4, i3));
              for (let e4 = this.length - t3; e4 < this.length; ++e4) this.setCell(e4, s3);
            } else for (let t4 = e3; t4 < this.length; ++t4) this.setCell(t4, s3);
            e3 && 2 === this.getWidth(e3 - 1) && this.setCellFromCodepoint(e3 - 1, 0, 1, s3), 0 !== this.getWidth(e3) || this.hasContent(e3) || this.setCellFromCodepoint(e3, 0, 1, s3);
          }
          replaceCells(e3, t3, s3, i3 = false) {
            if (i3) for (e3 && 2 === this.getWidth(e3 - 1) && !this.isProtected(e3 - 1) && this.setCellFromCodepoint(e3 - 1, 0, 1, s3), t3 < this.length && 2 === this.getWidth(t3 - 1) && !this.isProtected(t3) && this.setCellFromCodepoint(t3, 0, 1, s3); e3 < t3 && e3 < this.length; ) this.isProtected(e3) || this.setCell(e3, s3), e3++;
            else for (e3 && 2 === this.getWidth(e3 - 1) && this.setCellFromCodepoint(e3 - 1, 0, 1, s3), t3 < this.length && 2 === this.getWidth(t3 - 1) && this.setCellFromCodepoint(t3, 0, 1, s3); e3 < t3 && e3 < this.length; ) this.setCell(e3++, s3);
          }
          resize(e3, t3) {
            if (e3 === this.length) return 4 * this._data.length * 2 < this._data.buffer.byteLength;
            const s3 = 3 * e3;
            if (e3 > this.length) {
              if (this._data.buffer.byteLength >= 4 * s3) this._data = new Uint32Array(this._data.buffer, 0, s3);
              else {
                const e4 = new Uint32Array(s3);
                e4.set(this._data), this._data = e4;
              }
              for (let s4 = this.length; s4 < e3; ++s4) this.setCell(s4, t3);
            } else {
              this._data = this._data.subarray(0, s3);
              const t4 = Object.keys(this._combined);
              for (let s4 = 0; s4 < t4.length; s4++) {
                const i4 = parseInt(t4[s4], 10);
                i4 >= e3 && delete this._combined[i4];
              }
              const i3 = Object.keys(this._extendedAttrs);
              for (let t5 = 0; t5 < i3.length; t5++) {
                const s4 = parseInt(i3[t5], 10);
                s4 >= e3 && delete this._extendedAttrs[s4];
              }
            }
            return this.length = e3, 4 * s3 * 2 < this._data.buffer.byteLength;
          }
          cleanupMemory() {
            if (4 * this._data.length * 2 < this._data.buffer.byteLength) {
              const e3 = new Uint32Array(this._data.length);
              return e3.set(this._data), this._data = e3, 1;
            }
            return 0;
          }
          fill(e3, t3 = false) {
            if (t3) for (let t4 = 0; t4 < this.length; ++t4) this.isProtected(t4) || this.setCell(t4, e3);
            else {
              this._combined = {}, this._extendedAttrs = {};
              for (let t4 = 0; t4 < this.length; ++t4) this.setCell(t4, e3);
            }
          }
          copyFrom(e3) {
            this.length !== e3.length ? this._data = new Uint32Array(e3._data) : this._data.set(e3._data), this.length = e3.length, this._combined = {};
            for (const t3 in e3._combined) this._combined[t3] = e3._combined[t3];
            this._extendedAttrs = {};
            for (const t3 in e3._extendedAttrs) this._extendedAttrs[t3] = e3._extendedAttrs[t3];
            this.isWrapped = e3.isWrapped;
          }
          clone() {
            const e3 = new h(0);
            e3._data = new Uint32Array(this._data), e3.length = this.length;
            for (const t3 in this._combined) e3._combined[t3] = this._combined[t3];
            for (const t3 in this._extendedAttrs) e3._extendedAttrs[t3] = this._extendedAttrs[t3];
            return e3.isWrapped = this.isWrapped, e3;
          }
          getTrimmedLength() {
            for (let e3 = this.length - 1; e3 >= 0; --e3) if (4194303 & this._data[3 * e3 + 0]) return e3 + (this._data[3 * e3 + 0] >> 22);
            return 0;
          }
          getNoBgTrimmedLength() {
            for (let e3 = this.length - 1; e3 >= 0; --e3) if (4194303 & this._data[3 * e3 + 0] || 50331648 & this._data[3 * e3 + 2]) return e3 + (this._data[3 * e3 + 0] >> 22);
            return 0;
          }
          copyCellsFrom(e3, t3, s3, i3, r3) {
            const n3 = e3._data;
            if (r3) for (let r4 = i3 - 1; r4 >= 0; r4--) {
              for (let e4 = 0; e4 < 3; e4++) this._data[3 * (s3 + r4) + e4] = n3[3 * (t3 + r4) + e4];
              268435456 & n3[3 * (t3 + r4) + 2] && (this._extendedAttrs[s3 + r4] = e3._extendedAttrs[t3 + r4]);
            }
            else for (let r4 = 0; r4 < i3; r4++) {
              for (let e4 = 0; e4 < 3; e4++) this._data[3 * (s3 + r4) + e4] = n3[3 * (t3 + r4) + e4];
              268435456 & n3[3 * (t3 + r4) + 2] && (this._extendedAttrs[s3 + r4] = e3._extendedAttrs[t3 + r4]);
            }
            const o2 = Object.keys(e3._combined);
            for (let i4 = 0; i4 < o2.length; i4++) {
              const r4 = parseInt(o2[i4], 10);
              r4 >= t3 && (this._combined[r4 - t3 + s3] = e3._combined[r4]);
            }
          }
          translateToString(e3, t3, s3, i3) {
            t3 = t3 ?? 0, s3 = s3 ?? this.length, e3 && (s3 = Math.min(s3, this.getTrimmedLength())), i3 && (i3.length = 0);
            let r3 = "";
            for (; t3 < s3; ) {
              const e4 = this._data[3 * t3 + 0], s4 = 2097151 & e4, a2 = 2097152 & e4 ? this._combined[t3] : s4 ? (0, o.stringFromCodePoint)(s4) : n2.WHITESPACE_CELL_CHAR;
              if (r3 += a2, i3) for (let e5 = 0; e5 < a2.length; ++e5) i3.push(t3);
              t3 += e4 >> 22 || 1;
            }
            return i3 && i3.push(t3), r3;
          }
        }
        t2.BufferLine = h;
      }, 732: (e2, t2) => {
        function s2(e3, t3, s3) {
          if (t3 === e3.length - 1) return e3[t3].getTrimmedLength();
          const i2 = !e3[t3].hasContent(s3 - 1) && 1 === e3[t3].getWidth(s3 - 1), r2 = 2 === e3[t3 + 1].getWidth(0);
          return i2 && r2 ? s3 - 1 : s3;
        }
        Object.defineProperty(t2, "__esModule", { value: true }), t2.reflowLargerGetLinesToRemove = function(e3, t3, i2, r2, n2, o) {
          const a = [];
          for (let h = 0; h < e3.length - 1; h++) {
            let c = h, l = e3.get(++c);
            if (!l.isWrapped) continue;
            const u = [e3.get(h)];
            for (; c < e3.length && l.isWrapped; ) u.push(l), l = e3.get(++c);
            if (!o && r2 >= h && r2 < c) {
              h += u.length - 1;
              continue;
            }
            let d = 0, f = s2(u, d, t3), _ = 1, p = 0;
            for (; _ < u.length; ) {
              const e4 = s2(u, _, t3), r3 = e4 - p, o2 = i2 - f, a2 = Math.min(r3, o2);
              u[d].copyCellsFrom(u[_], p, f, a2, false), f += a2, f === i2 && (d++, f = 0), p += a2, p === e4 && (_++, p = 0), 0 === f && 0 !== d && 2 === u[d - 1].getWidth(i2 - 1) && (u[d].copyCellsFrom(u[d - 1], i2 - 1, f++, 1, false), u[d - 1].setCell(i2 - 1, n2));
            }
            u[d].replaceCells(f, i2, n2);
            let g = 0;
            for (let e4 = u.length - 1; e4 > 0 && (e4 > d || 0 === u[e4].getTrimmedLength()); e4--) g++;
            g > 0 && (a.push(h + u.length - g), a.push(g)), h += u.length - 1;
          }
          return a;
        }, t2.reflowLargerCreateNewLayout = function(e3, t3) {
          const s3 = [];
          let i2 = 0, r2 = t3[i2], n2 = 0;
          for (let o = 0; o < e3.length; o++) if (r2 === o) {
            const s4 = t3[++i2];
            e3.onDeleteEmitter.fire({ index: o - n2, amount: s4 }), o += s4 - 1, n2 += s4, r2 = t3[++i2];
          } else s3.push(o);
          return { layout: s3, countRemoved: n2 };
        }, t2.reflowLargerApplyNewLayout = function(e3, t3) {
          const s3 = [];
          for (let i2 = 0; i2 < t3.length; i2++) s3.push(e3.get(t3[i2]));
          for (let t4 = 0; t4 < s3.length; t4++) e3.set(t4, s3[t4]);
          e3.length = t3.length;
        }, t2.reflowSmallerGetNewLineLengths = function(e3, t3, i2) {
          const r2 = [], n2 = e3.map(((i3, r3) => s2(e3, r3, t3))).reduce(((e4, t4) => e4 + t4));
          let o = 0, a = 0, h = 0;
          for (; h < n2; ) {
            if (n2 - h < i2) {
              r2.push(n2 - h);
              break;
            }
            o += i2;
            const c = s2(e3, a, t3);
            o > c && (o -= c, a++);
            const l = 2 === e3[a].getWidth(o - 1);
            l && o--;
            const u = l ? i2 - 1 : i2;
            r2.push(u), h += u;
          }
          return r2;
        }, t2.getWrappedLineTrimmedLength = s2;
      }, 4097: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.BufferSet = void 0;
        const i2 = s2(7150), r2 = s2(1073), n2 = s2(802);
        class o extends i2.Disposable {
          constructor(e3, t3) {
            super(), this._optionsService = e3, this._bufferService = t3, this._onBufferActivate = this._register(new n2.Emitter()), this.onBufferActivate = this._onBufferActivate.event, this.reset(), this._register(this._optionsService.onSpecificOptionChange("scrollback", (() => this.resize(this._bufferService.cols, this._bufferService.rows)))), this._register(this._optionsService.onSpecificOptionChange("tabStopWidth", (() => this.setupTabStops())));
          }
          reset() {
            this._normal = new r2.Buffer(true, this._optionsService, this._bufferService), this._normal.fillViewportRows(), this._alt = new r2.Buffer(false, this._optionsService, this._bufferService), this._activeBuffer = this._normal, this._onBufferActivate.fire({ activeBuffer: this._normal, inactiveBuffer: this._alt }), this.setupTabStops();
          }
          get alt() {
            return this._alt;
          }
          get active() {
            return this._activeBuffer;
          }
          get normal() {
            return this._normal;
          }
          activateNormalBuffer() {
            this._activeBuffer !== this._normal && (this._normal.x = this._alt.x, this._normal.y = this._alt.y, this._alt.clearAllMarkers(), this._alt.clear(), this._activeBuffer = this._normal, this._onBufferActivate.fire({ activeBuffer: this._normal, inactiveBuffer: this._alt }));
          }
          activateAltBuffer(e3) {
            this._activeBuffer !== this._alt && (this._alt.fillViewportRows(e3), this._alt.x = this._normal.x, this._alt.y = this._normal.y, this._activeBuffer = this._alt, this._onBufferActivate.fire({ activeBuffer: this._alt, inactiveBuffer: this._normal }));
          }
          resize(e3, t3) {
            this._normal.resize(e3, t3), this._alt.resize(e3, t3), this.setupTabStops(e3);
          }
          setupTabStops(e3) {
            this._normal.setupTabStops(e3), this._alt.setupTabStops(e3);
          }
        }
        t2.BufferSet = o;
      }, 3055: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.CellData = void 0;
        const i2 = s2(726), r2 = s2(8938), n2 = s2(5451);
        class o extends n2.AttributeData {
          constructor() {
            super(...arguments), this.content = 0, this.fg = 0, this.bg = 0, this.extended = new n2.ExtendedAttrs(), this.combinedData = "";
          }
          static fromCharData(e3) {
            const t3 = new o();
            return t3.setFromCharData(e3), t3;
          }
          isCombined() {
            return 2097152 & this.content;
          }
          getWidth() {
            return this.content >> 22;
          }
          getChars() {
            return 2097152 & this.content ? this.combinedData : 2097151 & this.content ? (0, i2.stringFromCodePoint)(2097151 & this.content) : "";
          }
          getCode() {
            return this.isCombined() ? this.combinedData.charCodeAt(this.combinedData.length - 1) : 2097151 & this.content;
          }
          setFromCharData(e3) {
            this.fg = e3[r2.CHAR_DATA_ATTR_INDEX], this.bg = 0;
            let t3 = false;
            if (e3[r2.CHAR_DATA_CHAR_INDEX].length > 2) t3 = true;
            else if (2 === e3[r2.CHAR_DATA_CHAR_INDEX].length) {
              const s3 = e3[r2.CHAR_DATA_CHAR_INDEX].charCodeAt(0);
              if (55296 <= s3 && s3 <= 56319) {
                const i3 = e3[r2.CHAR_DATA_CHAR_INDEX].charCodeAt(1);
                56320 <= i3 && i3 <= 57343 ? this.content = 1024 * (s3 - 55296) + i3 - 56320 + 65536 | e3[r2.CHAR_DATA_WIDTH_INDEX] << 22 : t3 = true;
              } else t3 = true;
            } else this.content = e3[r2.CHAR_DATA_CHAR_INDEX].charCodeAt(0) | e3[r2.CHAR_DATA_WIDTH_INDEX] << 22;
            t3 && (this.combinedData = e3[r2.CHAR_DATA_CHAR_INDEX], this.content = 2097152 | e3[r2.CHAR_DATA_WIDTH_INDEX] << 22);
          }
          getAsCharData() {
            return [this.fg, this.getChars(), this.getWidth(), this.getCode()];
          }
        }
        t2.CellData = o;
      }, 8938: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.WHITESPACE_CELL_CODE = t2.WHITESPACE_CELL_WIDTH = t2.WHITESPACE_CELL_CHAR = t2.NULL_CELL_CODE = t2.NULL_CELL_WIDTH = t2.NULL_CELL_CHAR = t2.CHAR_DATA_CODE_INDEX = t2.CHAR_DATA_WIDTH_INDEX = t2.CHAR_DATA_CHAR_INDEX = t2.CHAR_DATA_ATTR_INDEX = t2.DEFAULT_EXT = t2.DEFAULT_ATTR = t2.DEFAULT_COLOR = void 0, t2.DEFAULT_COLOR = 0, t2.DEFAULT_ATTR = t2.DEFAULT_COLOR << 9 | 256, t2.DEFAULT_EXT = 0, t2.CHAR_DATA_ATTR_INDEX = 0, t2.CHAR_DATA_CHAR_INDEX = 1, t2.CHAR_DATA_WIDTH_INDEX = 2, t2.CHAR_DATA_CODE_INDEX = 3, t2.NULL_CELL_CHAR = "", t2.NULL_CELL_WIDTH = 1, t2.NULL_CELL_CODE = 0, t2.WHITESPACE_CELL_CHAR = " ", t2.WHITESPACE_CELL_WIDTH = 1, t2.WHITESPACE_CELL_CODE = 32;
      }, 8158: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.Marker = void 0;
        const i2 = s2(802), r2 = s2(7150);
        class n2 {
          get id() {
            return this._id;
          }
          constructor(e3) {
            this.line = e3, this.isDisposed = false, this._disposables = [], this._id = n2._nextId++, this._onDispose = this.register(new i2.Emitter()), this.onDispose = this._onDispose.event;
          }
          dispose() {
            this.isDisposed || (this.isDisposed = true, this.line = -1, this._onDispose.fire(), (0, r2.dispose)(this._disposables), this._disposables.length = 0);
          }
          register(e3) {
            return this._disposables.push(e3), e3;
          }
        }
        t2.Marker = n2, n2._nextId = 1;
      }, 6760: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.DEFAULT_CHARSET = t2.CHARSETS = void 0, t2.CHARSETS = {}, t2.DEFAULT_CHARSET = t2.CHARSETS.B, t2.CHARSETS[0] = { "`": "\u25C6", a: "\u2592", b: "\u2409", c: "\u240C", d: "\u240D", e: "\u240A", f: "\xB0", g: "\xB1", h: "\u2424", i: "\u240B", j: "\u2518", k: "\u2510", l: "\u250C", m: "\u2514", n: "\u253C", o: "\u23BA", p: "\u23BB", q: "\u2500", r: "\u23BC", s: "\u23BD", t: "\u251C", u: "\u2524", v: "\u2534", w: "\u252C", x: "\u2502", y: "\u2264", z: "\u2265", "{": "\u03C0", "|": "\u2260", "}": "\xA3", "~": "\xB7" }, t2.CHARSETS.A = { "#": "\xA3" }, t2.CHARSETS.B = void 0, t2.CHARSETS[4] = { "#": "\xA3", "@": "\xBE", "[": "ij", "\\": "\xBD", "]": "|", "{": "\xA8", "|": "f", "}": "\xBC", "~": "\xB4" }, t2.CHARSETS.C = t2.CHARSETS[5] = { "[": "\xC4", "\\": "\xD6", "]": "\xC5", "^": "\xDC", "`": "\xE9", "{": "\xE4", "|": "\xF6", "}": "\xE5", "~": "\xFC" }, t2.CHARSETS.R = { "#": "\xA3", "@": "\xE0", "[": "\xB0", "\\": "\xE7", "]": "\xA7", "{": "\xE9", "|": "\xF9", "}": "\xE8", "~": "\xA8" }, t2.CHARSETS.Q = { "@": "\xE0", "[": "\xE2", "\\": "\xE7", "]": "\xEA", "^": "\xEE", "`": "\xF4", "{": "\xE9", "|": "\xF9", "}": "\xE8", "~": "\xFB" }, t2.CHARSETS.K = { "@": "\xA7", "[": "\xC4", "\\": "\xD6", "]": "\xDC", "{": "\xE4", "|": "\xF6", "}": "\xFC", "~": "\xDF" }, t2.CHARSETS.Y = { "#": "\xA3", "@": "\xA7", "[": "\xB0", "\\": "\xE7", "]": "\xE9", "`": "\xF9", "{": "\xE0", "|": "\xF2", "}": "\xE8", "~": "\xEC" }, t2.CHARSETS.E = t2.CHARSETS[6] = { "@": "\xC4", "[": "\xC6", "\\": "\xD8", "]": "\xC5", "^": "\xDC", "`": "\xE4", "{": "\xE6", "|": "\xF8", "}": "\xE5", "~": "\xFC" }, t2.CHARSETS.Z = { "#": "\xA3", "@": "\xA7", "[": "\xA1", "\\": "\xD1", "]": "\xBF", "{": "\xB0", "|": "\xF1", "}": "\xE7" }, t2.CHARSETS.H = t2.CHARSETS[7] = { "@": "\xC9", "[": "\xC4", "\\": "\xD6", "]": "\xC5", "^": "\xDC", "`": "\xE9", "{": "\xE4", "|": "\xF6", "}": "\xE5", "~": "\xFC" }, t2.CHARSETS["="] = { "#": "\xF9", "@": "\xE0", "[": "\xE9", "\\": "\xE7", "]": "\xEA", "^": "\xEE", _: "\xE8", "`": "\xF4", "{": "\xE4", "|": "\xF6", "}": "\xFC", "~": "\xFB" };
      }, 3534: (e2, t2) => {
        var s2, i2, r2;
        Object.defineProperty(t2, "__esModule", { value: true }), t2.C1_ESCAPED = t2.C1 = t2.C0 = void 0, (function(e3) {
          e3.NUL = "\0", e3.SOH = "", e3.STX = "", e3.ETX = "", e3.EOT = "", e3.ENQ = "", e3.ACK = "", e3.BEL = "\x07", e3.BS = "\b", e3.HT = "	", e3.LF = "\n", e3.VT = "\v", e3.FF = "\f", e3.CR = "\r", e3.SO = "", e3.SI = "", e3.DLE = "", e3.DC1 = "", e3.DC2 = "", e3.DC3 = "", e3.DC4 = "", e3.NAK = "", e3.SYN = "", e3.ETB = "", e3.CAN = "", e3.EM = "", e3.SUB = "", e3.ESC = "\x1B", e3.FS = "", e3.GS = "", e3.RS = "", e3.US = "", e3.SP = " ", e3.DEL = "\x7F";
        })(s2 || (t2.C0 = s2 = {})), (function(e3) {
          e3.PAD = "\x80", e3.HOP = "\x81", e3.BPH = "\x82", e3.NBH = "\x83", e3.IND = "\x84", e3.NEL = "\x85", e3.SSA = "\x86", e3.ESA = "\x87", e3.HTS = "\x88", e3.HTJ = "\x89", e3.VTS = "\x8A", e3.PLD = "\x8B", e3.PLU = "\x8C", e3.RI = "\x8D", e3.SS2 = "\x8E", e3.SS3 = "\x8F", e3.DCS = "\x90", e3.PU1 = "\x91", e3.PU2 = "\x92", e3.STS = "\x93", e3.CCH = "\x94", e3.MW = "\x95", e3.SPA = "\x96", e3.EPA = "\x97", e3.SOS = "\x98", e3.SGCI = "\x99", e3.SCI = "\x9A", e3.CSI = "\x9B", e3.ST = "\x9C", e3.OSC = "\x9D", e3.PM = "\x9E", e3.APC = "\x9F";
        })(i2 || (t2.C1 = i2 = {})), (function(e3) {
          e3.ST = `${s2.ESC}\\`;
        })(r2 || (t2.C1_ESCAPED = r2 = {}));
      }, 726: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.Utf8ToUtf32 = t2.StringToUtf32 = void 0, t2.stringFromCodePoint = function(e3) {
          return e3 > 65535 ? (e3 -= 65536, String.fromCharCode(55296 + (e3 >> 10)) + String.fromCharCode(e3 % 1024 + 56320)) : String.fromCharCode(e3);
        }, t2.utf32ToString = function(e3, t3 = 0, s2 = e3.length) {
          let i2 = "";
          for (let r2 = t3; r2 < s2; ++r2) {
            let t4 = e3[r2];
            t4 > 65535 ? (t4 -= 65536, i2 += String.fromCharCode(55296 + (t4 >> 10)) + String.fromCharCode(t4 % 1024 + 56320)) : i2 += String.fromCharCode(t4);
          }
          return i2;
        }, t2.StringToUtf32 = class {
          constructor() {
            this._interim = 0;
          }
          clear() {
            this._interim = 0;
          }
          decode(e3, t3) {
            const s2 = e3.length;
            if (!s2) return 0;
            let i2 = 0, r2 = 0;
            if (this._interim) {
              const s3 = e3.charCodeAt(r2++);
              56320 <= s3 && s3 <= 57343 ? t3[i2++] = 1024 * (this._interim - 55296) + s3 - 56320 + 65536 : (t3[i2++] = this._interim, t3[i2++] = s3), this._interim = 0;
            }
            for (let n2 = r2; n2 < s2; ++n2) {
              const r3 = e3.charCodeAt(n2);
              if (55296 <= r3 && r3 <= 56319) {
                if (++n2 >= s2) return this._interim = r3, i2;
                const o = e3.charCodeAt(n2);
                56320 <= o && o <= 57343 ? t3[i2++] = 1024 * (r3 - 55296) + o - 56320 + 65536 : (t3[i2++] = r3, t3[i2++] = o);
              } else 65279 !== r3 && (t3[i2++] = r3);
            }
            return i2;
          }
        }, t2.Utf8ToUtf32 = class {
          constructor() {
            this.interim = new Uint8Array(3);
          }
          clear() {
            this.interim.fill(0);
          }
          decode(e3, t3) {
            const s2 = e3.length;
            if (!s2) return 0;
            let i2, r2, n2, o, a = 0, h = 0, c = 0;
            if (this.interim[0]) {
              let i3 = false, r3 = this.interim[0];
              r3 &= 192 == (224 & r3) ? 31 : 224 == (240 & r3) ? 15 : 7;
              let n3, o2 = 0;
              for (; (n3 = 63 & this.interim[++o2]) && o2 < 4; ) r3 <<= 6, r3 |= n3;
              const h2 = 192 == (224 & this.interim[0]) ? 2 : 224 == (240 & this.interim[0]) ? 3 : 4, l2 = h2 - o2;
              for (; c < l2; ) {
                if (c >= s2) return 0;
                if (n3 = e3[c++], 128 != (192 & n3)) {
                  c--, i3 = true;
                  break;
                }
                this.interim[o2++] = n3, r3 <<= 6, r3 |= 63 & n3;
              }
              i3 || (2 === h2 ? r3 < 128 ? c-- : t3[a++] = r3 : 3 === h2 ? r3 < 2048 || r3 >= 55296 && r3 <= 57343 || 65279 === r3 || (t3[a++] = r3) : r3 < 65536 || r3 > 1114111 || (t3[a++] = r3)), this.interim.fill(0);
            }
            const l = s2 - 4;
            let u = c;
            for (; u < s2; ) {
              for (; !(!(u < l) || 128 & (i2 = e3[u]) || 128 & (r2 = e3[u + 1]) || 128 & (n2 = e3[u + 2]) || 128 & (o = e3[u + 3])); ) t3[a++] = i2, t3[a++] = r2, t3[a++] = n2, t3[a++] = o, u += 4;
              if (i2 = e3[u++], i2 < 128) t3[a++] = i2;
              else if (192 == (224 & i2)) {
                if (u >= s2) return this.interim[0] = i2, a;
                if (r2 = e3[u++], 128 != (192 & r2)) {
                  u--;
                  continue;
                }
                if (h = (31 & i2) << 6 | 63 & r2, h < 128) {
                  u--;
                  continue;
                }
                t3[a++] = h;
              } else if (224 == (240 & i2)) {
                if (u >= s2) return this.interim[0] = i2, a;
                if (r2 = e3[u++], 128 != (192 & r2)) {
                  u--;
                  continue;
                }
                if (u >= s2) return this.interim[0] = i2, this.interim[1] = r2, a;
                if (n2 = e3[u++], 128 != (192 & n2)) {
                  u--;
                  continue;
                }
                if (h = (15 & i2) << 12 | (63 & r2) << 6 | 63 & n2, h < 2048 || h >= 55296 && h <= 57343 || 65279 === h) continue;
                t3[a++] = h;
              } else if (240 == (248 & i2)) {
                if (u >= s2) return this.interim[0] = i2, a;
                if (r2 = e3[u++], 128 != (192 & r2)) {
                  u--;
                  continue;
                }
                if (u >= s2) return this.interim[0] = i2, this.interim[1] = r2, a;
                if (n2 = e3[u++], 128 != (192 & n2)) {
                  u--;
                  continue;
                }
                if (u >= s2) return this.interim[0] = i2, this.interim[1] = r2, this.interim[2] = n2, a;
                if (o = e3[u++], 128 != (192 & o)) {
                  u--;
                  continue;
                }
                if (h = (7 & i2) << 18 | (63 & r2) << 12 | (63 & n2) << 6 | 63 & o, h < 65536 || h > 1114111) continue;
                t3[a++] = h;
              }
            }
            return a;
          }
        };
      }, 7428: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.UnicodeV6 = void 0;
        const i2 = s2(6415), r2 = [[768, 879], [1155, 1158], [1160, 1161], [1425, 1469], [1471, 1471], [1473, 1474], [1476, 1477], [1479, 1479], [1536, 1539], [1552, 1557], [1611, 1630], [1648, 1648], [1750, 1764], [1767, 1768], [1770, 1773], [1807, 1807], [1809, 1809], [1840, 1866], [1958, 1968], [2027, 2035], [2305, 2306], [2364, 2364], [2369, 2376], [2381, 2381], [2385, 2388], [2402, 2403], [2433, 2433], [2492, 2492], [2497, 2500], [2509, 2509], [2530, 2531], [2561, 2562], [2620, 2620], [2625, 2626], [2631, 2632], [2635, 2637], [2672, 2673], [2689, 2690], [2748, 2748], [2753, 2757], [2759, 2760], [2765, 2765], [2786, 2787], [2817, 2817], [2876, 2876], [2879, 2879], [2881, 2883], [2893, 2893], [2902, 2902], [2946, 2946], [3008, 3008], [3021, 3021], [3134, 3136], [3142, 3144], [3146, 3149], [3157, 3158], [3260, 3260], [3263, 3263], [3270, 3270], [3276, 3277], [3298, 3299], [3393, 3395], [3405, 3405], [3530, 3530], [3538, 3540], [3542, 3542], [3633, 3633], [3636, 3642], [3655, 3662], [3761, 3761], [3764, 3769], [3771, 3772], [3784, 3789], [3864, 3865], [3893, 3893], [3895, 3895], [3897, 3897], [3953, 3966], [3968, 3972], [3974, 3975], [3984, 3991], [3993, 4028], [4038, 4038], [4141, 4144], [4146, 4146], [4150, 4151], [4153, 4153], [4184, 4185], [4448, 4607], [4959, 4959], [5906, 5908], [5938, 5940], [5970, 5971], [6002, 6003], [6068, 6069], [6071, 6077], [6086, 6086], [6089, 6099], [6109, 6109], [6155, 6157], [6313, 6313], [6432, 6434], [6439, 6440], [6450, 6450], [6457, 6459], [6679, 6680], [6912, 6915], [6964, 6964], [6966, 6970], [6972, 6972], [6978, 6978], [7019, 7027], [7616, 7626], [7678, 7679], [8203, 8207], [8234, 8238], [8288, 8291], [8298, 8303], [8400, 8431], [12330, 12335], [12441, 12442], [43014, 43014], [43019, 43019], [43045, 43046], [64286, 64286], [65024, 65039], [65056, 65059], [65279, 65279], [65529, 65531]], n2 = [[68097, 68099], [68101, 68102], [68108, 68111], [68152, 68154], [68159, 68159], [119143, 119145], [119155, 119170], [119173, 119179], [119210, 119213], [119362, 119364], [917505, 917505], [917536, 917631], [917760, 917999]];
        let o;
        t2.UnicodeV6 = class {
          constructor() {
            if (this.version = "6", !o) {
              o = new Uint8Array(65536), o.fill(1), o[0] = 0, o.fill(0, 1, 32), o.fill(0, 127, 160), o.fill(2, 4352, 4448), o[9001] = 2, o[9002] = 2, o.fill(2, 11904, 42192), o[12351] = 1, o.fill(2, 44032, 55204), o.fill(2, 63744, 64256), o.fill(2, 65040, 65050), o.fill(2, 65072, 65136), o.fill(2, 65280, 65377), o.fill(2, 65504, 65511);
              for (let e3 = 0; e3 < r2.length; ++e3) o.fill(0, r2[e3][0], r2[e3][1] + 1);
            }
          }
          wcwidth(e3) {
            return e3 < 32 ? 0 : e3 < 127 ? 1 : e3 < 65536 ? o[e3] : (function(e4, t3) {
              let s3, i3 = 0, r3 = t3.length - 1;
              if (e4 < t3[0][0] || e4 > t3[r3][1]) return false;
              for (; r3 >= i3; ) if (s3 = i3 + r3 >> 1, e4 > t3[s3][1]) i3 = s3 + 1;
              else {
                if (!(e4 < t3[s3][0])) return true;
                r3 = s3 - 1;
              }
              return false;
            })(e3, n2) ? 0 : e3 >= 131072 && e3 <= 196605 || e3 >= 196608 && e3 <= 262141 ? 2 : 1;
          }
          charProperties(e3, t3) {
            let s3 = this.wcwidth(e3), r3 = 0 === s3 && 0 !== t3;
            if (r3) {
              const e4 = i2.UnicodeService.extractWidth(t3);
              0 === e4 ? r3 = false : e4 > s3 && (s3 = e4);
            }
            return i2.UnicodeService.createPropertyValue(0, s3, r3);
          }
        };
      }, 3562: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.WriteBuffer = void 0;
        const i2 = s2(7150), r2 = s2(802);
        class n2 extends i2.Disposable {
          constructor(e3) {
            super(), this._action = e3, this._writeBuffer = [], this._callbacks = [], this._pendingData = 0, this._bufferOffset = 0, this._isSyncWriting = false, this._syncCalls = 0, this._didUserInput = false, this._onWriteParsed = this._register(new r2.Emitter()), this.onWriteParsed = this._onWriteParsed.event;
          }
          handleUserInput() {
            this._didUserInput = true;
          }
          writeSync(e3, t3) {
            if (void 0 !== t3 && this._syncCalls > t3) return void (this._syncCalls = 0);
            if (this._pendingData += e3.length, this._writeBuffer.push(e3), this._callbacks.push(void 0), this._syncCalls++, this._isSyncWriting) return;
            let s3;
            for (this._isSyncWriting = true; s3 = this._writeBuffer.shift(); ) {
              this._action(s3);
              const e4 = this._callbacks.shift();
              e4 && e4();
            }
            this._pendingData = 0, this._bufferOffset = 2147483647, this._isSyncWriting = false, this._syncCalls = 0;
          }
          write(e3, t3) {
            if (this._pendingData > 5e7) throw new Error("write data discarded, use flow control to avoid losing data");
            if (!this._writeBuffer.length) {
              if (this._bufferOffset = 0, this._didUserInput) return this._didUserInput = false, this._pendingData += e3.length, this._writeBuffer.push(e3), this._callbacks.push(t3), void this._innerWrite();
              setTimeout((() => this._innerWrite()));
            }
            this._pendingData += e3.length, this._writeBuffer.push(e3), this._callbacks.push(t3);
          }
          _innerWrite(e3 = 0, t3 = true) {
            const s3 = e3 || performance.now();
            for (; this._writeBuffer.length > this._bufferOffset; ) {
              const e4 = this._writeBuffer[this._bufferOffset], i3 = this._action(e4, t3);
              if (i3) {
                const e5 = (e6) => performance.now() - s3 >= 12 ? setTimeout((() => this._innerWrite(0, e6))) : this._innerWrite(s3, e6);
                return void i3.catch(((e6) => (queueMicrotask((() => {
                  throw e6;
                })), Promise.resolve(false)))).then(e5);
              }
              const r3 = this._callbacks[this._bufferOffset];
              if (r3 && r3(), this._bufferOffset++, this._pendingData -= e4.length, performance.now() - s3 >= 12) break;
            }
            this._writeBuffer.length > this._bufferOffset ? (this._bufferOffset > 50 && (this._writeBuffer = this._writeBuffer.slice(this._bufferOffset), this._callbacks = this._callbacks.slice(this._bufferOffset), this._bufferOffset = 0), setTimeout((() => this._innerWrite()))) : (this._writeBuffer.length = 0, this._callbacks.length = 0, this._pendingData = 0, this._bufferOffset = 0), this._onWriteParsed.fire();
          }
        }
        t2.WriteBuffer = n2;
      }, 8693: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.parseColor = function(e3) {
          if (!e3) return;
          let t3 = e3.toLowerCase();
          if (0 === t3.indexOf("rgb:")) {
            t3 = t3.slice(4);
            const e4 = s2.exec(t3);
            if (e4) {
              const t4 = e4[1] ? 15 : e4[4] ? 255 : e4[7] ? 4095 : 65535;
              return [Math.round(parseInt(e4[1] || e4[4] || e4[7] || e4[10], 16) / t4 * 255), Math.round(parseInt(e4[2] || e4[5] || e4[8] || e4[11], 16) / t4 * 255), Math.round(parseInt(e4[3] || e4[6] || e4[9] || e4[12], 16) / t4 * 255)];
            }
          } else if (0 === t3.indexOf("#") && (t3 = t3.slice(1), i2.exec(t3) && [3, 6, 9, 12].includes(t3.length))) {
            const e4 = t3.length / 3, s3 = [0, 0, 0];
            for (let i3 = 0; i3 < 3; ++i3) {
              const r3 = parseInt(t3.slice(e4 * i3, e4 * i3 + e4), 16);
              s3[i3] = 1 === e4 ? r3 << 4 : 2 === e4 ? r3 : 3 === e4 ? r3 >> 4 : r3 >> 8;
            }
            return s3;
          }
        }, t2.toRgbString = function(e3, t3 = 16) {
          const [s3, i3, n2] = e3;
          return `rgb:${r2(s3, t3)}/${r2(i3, t3)}/${r2(n2, t3)}`;
        };
        const s2 = /^([\da-f])\/([\da-f])\/([\da-f])$|^([\da-f]{2})\/([\da-f]{2})\/([\da-f]{2})$|^([\da-f]{3})\/([\da-f]{3})\/([\da-f]{3})$|^([\da-f]{4})\/([\da-f]{4})\/([\da-f]{4})$/, i2 = /^[\da-f]+$/;
        function r2(e3, t3) {
          const s3 = e3.toString(16), i3 = s3.length < 2 ? "0" + s3 : s3;
          switch (t3) {
            case 4:
              return s3[0];
            case 8:
              return i3;
            case 12:
              return (i3 + i3).slice(0, 3);
            default:
              return i3 + i3;
          }
        }
      }, 1263: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.PAYLOAD_LIMIT = void 0, t2.PAYLOAD_LIMIT = 1e7;
      }, 9823: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.DcsHandler = t2.DcsParser = void 0;
        const i2 = s2(726), r2 = s2(7262), n2 = s2(1263), o = [];
        t2.DcsParser = class {
          constructor() {
            this._handlers = /* @__PURE__ */ Object.create(null), this._active = o, this._ident = 0, this._handlerFb = () => {
            }, this._stack = { paused: false, loopPosition: 0, fallThrough: false };
          }
          dispose() {
            this._handlers = /* @__PURE__ */ Object.create(null), this._handlerFb = () => {
            }, this._active = o;
          }
          registerHandler(e3, t3) {
            void 0 === this._handlers[e3] && (this._handlers[e3] = []);
            const s3 = this._handlers[e3];
            return s3.push(t3), { dispose: () => {
              const e4 = s3.indexOf(t3);
              -1 !== e4 && s3.splice(e4, 1);
            } };
          }
          clearHandler(e3) {
            this._handlers[e3] && delete this._handlers[e3];
          }
          setHandlerFallback(e3) {
            this._handlerFb = e3;
          }
          reset() {
            if (this._active.length) for (let e3 = this._stack.paused ? this._stack.loopPosition - 1 : this._active.length - 1; e3 >= 0; --e3) this._active[e3].unhook(false);
            this._stack.paused = false, this._active = o, this._ident = 0;
          }
          hook(e3, t3) {
            if (this.reset(), this._ident = e3, this._active = this._handlers[e3] || o, this._active.length) for (let e4 = this._active.length - 1; e4 >= 0; e4--) this._active[e4].hook(t3);
            else this._handlerFb(this._ident, "HOOK", t3);
          }
          put(e3, t3, s3) {
            if (this._active.length) for (let i3 = this._active.length - 1; i3 >= 0; i3--) this._active[i3].put(e3, t3, s3);
            else this._handlerFb(this._ident, "PUT", (0, i2.utf32ToString)(e3, t3, s3));
          }
          unhook(e3, t3 = true) {
            if (this._active.length) {
              let s3 = false, i3 = this._active.length - 1, r3 = false;
              if (this._stack.paused && (i3 = this._stack.loopPosition - 1, s3 = t3, r3 = this._stack.fallThrough, this._stack.paused = false), !r3 && false === s3) {
                for (; i3 >= 0 && (s3 = this._active[i3].unhook(e3), true !== s3); i3--) if (s3 instanceof Promise) return this._stack.paused = true, this._stack.loopPosition = i3, this._stack.fallThrough = false, s3;
                i3--;
              }
              for (; i3 >= 0; i3--) if (s3 = this._active[i3].unhook(false), s3 instanceof Promise) return this._stack.paused = true, this._stack.loopPosition = i3, this._stack.fallThrough = true, s3;
            } else this._handlerFb(this._ident, "UNHOOK", e3);
            this._active = o, this._ident = 0;
          }
        };
        const a = new r2.Params();
        a.addParam(0), t2.DcsHandler = class {
          constructor(e3) {
            this._handler = e3, this._data = "", this._params = a, this._hitLimit = false;
          }
          hook(e3) {
            this._params = e3.length > 1 || e3.params[0] ? e3.clone() : a, this._data = "", this._hitLimit = false;
          }
          put(e3, t3, s3) {
            this._hitLimit || (this._data += (0, i2.utf32ToString)(e3, t3, s3), this._data.length > n2.PAYLOAD_LIMIT && (this._data = "", this._hitLimit = true));
          }
          unhook(e3) {
            let t3 = false;
            if (this._hitLimit) t3 = false;
            else if (e3 && (t3 = this._handler(this._data, this._params), t3 instanceof Promise)) return t3.then(((e4) => (this._params = a, this._data = "", this._hitLimit = false, e4)));
            return this._params = a, this._data = "", this._hitLimit = false, t3;
          }
        };
      }, 6717: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.EscapeSequenceParser = t2.VT500_TRANSITION_TABLE = t2.TransitionTable = void 0;
        const i2 = s2(7150), r2 = s2(7262), n2 = s2(1346), o = s2(9823);
        class a {
          constructor(e3) {
            this.table = new Uint8Array(e3);
          }
          setDefault(e3, t3) {
            this.table.fill(e3 << 4 | t3);
          }
          add(e3, t3, s3, i3) {
            this.table[t3 << 8 | e3] = s3 << 4 | i3;
          }
          addMany(e3, t3, s3, i3) {
            for (let r3 = 0; r3 < e3.length; r3++) this.table[t3 << 8 | e3[r3]] = s3 << 4 | i3;
          }
        }
        t2.TransitionTable = a;
        const h = 160;
        t2.VT500_TRANSITION_TABLE = (function() {
          const e3 = new a(4095), t3 = Array.apply(null, Array(256)).map(((e4, t4) => t4)), s3 = (e4, s4) => t3.slice(e4, s4), i3 = s3(32, 127), r3 = s3(0, 24);
          r3.push(25), r3.push.apply(r3, s3(28, 32));
          const n3 = s3(0, 14);
          let o2;
          for (o2 in e3.setDefault(1, 0), e3.addMany(i3, 0, 2, 0), n3) e3.addMany([24, 26, 153, 154], o2, 3, 0), e3.addMany(s3(128, 144), o2, 3, 0), e3.addMany(s3(144, 152), o2, 3, 0), e3.add(156, o2, 0, 0), e3.add(27, o2, 11, 1), e3.add(157, o2, 4, 8), e3.addMany([152, 158, 159], o2, 0, 7), e3.add(155, o2, 11, 3), e3.add(144, o2, 11, 9);
          return e3.addMany(r3, 0, 3, 0), e3.addMany(r3, 1, 3, 1), e3.add(127, 1, 0, 1), e3.addMany(r3, 8, 0, 8), e3.addMany(r3, 3, 3, 3), e3.add(127, 3, 0, 3), e3.addMany(r3, 4, 3, 4), e3.add(127, 4, 0, 4), e3.addMany(r3, 6, 3, 6), e3.addMany(r3, 5, 3, 5), e3.add(127, 5, 0, 5), e3.addMany(r3, 2, 3, 2), e3.add(127, 2, 0, 2), e3.add(93, 1, 4, 8), e3.addMany(i3, 8, 5, 8), e3.add(127, 8, 5, 8), e3.addMany([156, 27, 24, 26, 7], 8, 6, 0), e3.addMany(s3(28, 32), 8, 0, 8), e3.addMany([88, 94, 95], 1, 0, 7), e3.addMany(i3, 7, 0, 7), e3.addMany(r3, 7, 0, 7), e3.add(156, 7, 0, 0), e3.add(127, 7, 0, 7), e3.add(91, 1, 11, 3), e3.addMany(s3(64, 127), 3, 7, 0), e3.addMany(s3(48, 60), 3, 8, 4), e3.addMany([60, 61, 62, 63], 3, 9, 4), e3.addMany(s3(48, 60), 4, 8, 4), e3.addMany(s3(64, 127), 4, 7, 0), e3.addMany([60, 61, 62, 63], 4, 0, 6), e3.addMany(s3(32, 64), 6, 0, 6), e3.add(127, 6, 0, 6), e3.addMany(s3(64, 127), 6, 0, 0), e3.addMany(s3(32, 48), 3, 9, 5), e3.addMany(s3(32, 48), 5, 9, 5), e3.addMany(s3(48, 64), 5, 0, 6), e3.addMany(s3(64, 127), 5, 7, 0), e3.addMany(s3(32, 48), 4, 9, 5), e3.addMany(s3(32, 48), 1, 9, 2), e3.addMany(s3(32, 48), 2, 9, 2), e3.addMany(s3(48, 127), 2, 10, 0), e3.addMany(s3(48, 80), 1, 10, 0), e3.addMany(s3(81, 88), 1, 10, 0), e3.addMany([89, 90, 92], 1, 10, 0), e3.addMany(s3(96, 127), 1, 10, 0), e3.add(80, 1, 11, 9), e3.addMany(r3, 9, 0, 9), e3.add(127, 9, 0, 9), e3.addMany(s3(28, 32), 9, 0, 9), e3.addMany(s3(32, 48), 9, 9, 12), e3.addMany(s3(48, 60), 9, 8, 10), e3.addMany([60, 61, 62, 63], 9, 9, 10), e3.addMany(r3, 11, 0, 11), e3.addMany(s3(32, 128), 11, 0, 11), e3.addMany(s3(28, 32), 11, 0, 11), e3.addMany(r3, 10, 0, 10), e3.add(127, 10, 0, 10), e3.addMany(s3(28, 32), 10, 0, 10), e3.addMany(s3(48, 60), 10, 8, 10), e3.addMany([60, 61, 62, 63], 10, 0, 11), e3.addMany(s3(32, 48), 10, 9, 12), e3.addMany(r3, 12, 0, 12), e3.add(127, 12, 0, 12), e3.addMany(s3(28, 32), 12, 0, 12), e3.addMany(s3(32, 48), 12, 9, 12), e3.addMany(s3(48, 64), 12, 0, 11), e3.addMany(s3(64, 127), 12, 12, 13), e3.addMany(s3(64, 127), 10, 12, 13), e3.addMany(s3(64, 127), 9, 12, 13), e3.addMany(r3, 13, 13, 13), e3.addMany(i3, 13, 13, 13), e3.add(127, 13, 0, 13), e3.addMany([27, 156, 24, 26], 13, 14, 0), e3.add(h, 0, 2, 0), e3.add(h, 8, 5, 8), e3.add(h, 6, 0, 6), e3.add(h, 11, 0, 11), e3.add(h, 13, 13, 13), e3;
        })();
        class c extends i2.Disposable {
          constructor(e3 = t2.VT500_TRANSITION_TABLE) {
            super(), this._transitions = e3, this._parseStack = { state: 0, handlers: [], handlerPos: 0, transition: 0, chunkPos: 0 }, this.initialState = 0, this.currentState = this.initialState, this._params = new r2.Params(), this._params.addParam(0), this._collect = 0, this.precedingJoinState = 0, this._printHandlerFb = (e4, t3, s3) => {
            }, this._executeHandlerFb = (e4) => {
            }, this._csiHandlerFb = (e4, t3) => {
            }, this._escHandlerFb = (e4) => {
            }, this._errorHandlerFb = (e4) => e4, this._printHandler = this._printHandlerFb, this._executeHandlers = /* @__PURE__ */ Object.create(null), this._csiHandlers = /* @__PURE__ */ Object.create(null), this._escHandlers = /* @__PURE__ */ Object.create(null), this._register((0, i2.toDisposable)((() => {
              this._csiHandlers = /* @__PURE__ */ Object.create(null), this._executeHandlers = /* @__PURE__ */ Object.create(null), this._escHandlers = /* @__PURE__ */ Object.create(null);
            }))), this._oscParser = this._register(new n2.OscParser()), this._dcsParser = this._register(new o.DcsParser()), this._errorHandler = this._errorHandlerFb, this.registerEscHandler({ final: "\\" }, (() => true));
          }
          _identifier(e3, t3 = [64, 126]) {
            let s3 = 0;
            if (e3.prefix) {
              if (e3.prefix.length > 1) throw new Error("only one byte as prefix supported");
              if (s3 = e3.prefix.charCodeAt(0), s3 && 60 > s3 || s3 > 63) throw new Error("prefix must be in range 0x3c .. 0x3f");
            }
            if (e3.intermediates) {
              if (e3.intermediates.length > 2) throw new Error("only two bytes as intermediates are supported");
              for (let t4 = 0; t4 < e3.intermediates.length; ++t4) {
                const i4 = e3.intermediates.charCodeAt(t4);
                if (32 > i4 || i4 > 47) throw new Error("intermediate must be in range 0x20 .. 0x2f");
                s3 <<= 8, s3 |= i4;
              }
            }
            if (1 !== e3.final.length) throw new Error("final must be a single byte");
            const i3 = e3.final.charCodeAt(0);
            if (t3[0] > i3 || i3 > t3[1]) throw new Error(`final must be in range ${t3[0]} .. ${t3[1]}`);
            return s3 <<= 8, s3 |= i3, s3;
          }
          identToString(e3) {
            const t3 = [];
            for (; e3; ) t3.push(String.fromCharCode(255 & e3)), e3 >>= 8;
            return t3.reverse().join("");
          }
          setPrintHandler(e3) {
            this._printHandler = e3;
          }
          clearPrintHandler() {
            this._printHandler = this._printHandlerFb;
          }
          registerEscHandler(e3, t3) {
            const s3 = this._identifier(e3, [48, 126]);
            void 0 === this._escHandlers[s3] && (this._escHandlers[s3] = []);
            const i3 = this._escHandlers[s3];
            return i3.push(t3), { dispose: () => {
              const e4 = i3.indexOf(t3);
              -1 !== e4 && i3.splice(e4, 1);
            } };
          }
          clearEscHandler(e3) {
            this._escHandlers[this._identifier(e3, [48, 126])] && delete this._escHandlers[this._identifier(e3, [48, 126])];
          }
          setEscHandlerFallback(e3) {
            this._escHandlerFb = e3;
          }
          setExecuteHandler(e3, t3) {
            this._executeHandlers[e3.charCodeAt(0)] = t3;
          }
          clearExecuteHandler(e3) {
            this._executeHandlers[e3.charCodeAt(0)] && delete this._executeHandlers[e3.charCodeAt(0)];
          }
          setExecuteHandlerFallback(e3) {
            this._executeHandlerFb = e3;
          }
          registerCsiHandler(e3, t3) {
            const s3 = this._identifier(e3);
            void 0 === this._csiHandlers[s3] && (this._csiHandlers[s3] = []);
            const i3 = this._csiHandlers[s3];
            return i3.push(t3), { dispose: () => {
              const e4 = i3.indexOf(t3);
              -1 !== e4 && i3.splice(e4, 1);
            } };
          }
          clearCsiHandler(e3) {
            this._csiHandlers[this._identifier(e3)] && delete this._csiHandlers[this._identifier(e3)];
          }
          setCsiHandlerFallback(e3) {
            this._csiHandlerFb = e3;
          }
          registerDcsHandler(e3, t3) {
            return this._dcsParser.registerHandler(this._identifier(e3), t3);
          }
          clearDcsHandler(e3) {
            this._dcsParser.clearHandler(this._identifier(e3));
          }
          setDcsHandlerFallback(e3) {
            this._dcsParser.setHandlerFallback(e3);
          }
          registerOscHandler(e3, t3) {
            return this._oscParser.registerHandler(e3, t3);
          }
          clearOscHandler(e3) {
            this._oscParser.clearHandler(e3);
          }
          setOscHandlerFallback(e3) {
            this._oscParser.setHandlerFallback(e3);
          }
          setErrorHandler(e3) {
            this._errorHandler = e3;
          }
          clearErrorHandler() {
            this._errorHandler = this._errorHandlerFb;
          }
          reset() {
            this.currentState = this.initialState, this._oscParser.reset(), this._dcsParser.reset(), this._params.reset(), this._params.addParam(0), this._collect = 0, this.precedingJoinState = 0, 0 !== this._parseStack.state && (this._parseStack.state = 2, this._parseStack.handlers = []);
          }
          _preserveStack(e3, t3, s3, i3, r3) {
            this._parseStack.state = e3, this._parseStack.handlers = t3, this._parseStack.handlerPos = s3, this._parseStack.transition = i3, this._parseStack.chunkPos = r3;
          }
          parse(e3, t3, s3) {
            let i3, r3 = 0, n3 = 0, o2 = 0;
            if (this._parseStack.state) if (2 === this._parseStack.state) this._parseStack.state = 0, o2 = this._parseStack.chunkPos + 1;
            else {
              if (void 0 === s3 || 1 === this._parseStack.state) throw this._parseStack.state = 1, new Error("improper continuation due to previous async handler, giving up parsing");
              const t4 = this._parseStack.handlers;
              let n4 = this._parseStack.handlerPos - 1;
              switch (this._parseStack.state) {
                case 3:
                  if (false === s3 && n4 > -1) {
                    for (; n4 >= 0 && (i3 = t4[n4](this._params), true !== i3); n4--) if (i3 instanceof Promise) return this._parseStack.handlerPos = n4, i3;
                  }
                  this._parseStack.handlers = [];
                  break;
                case 4:
                  if (false === s3 && n4 > -1) {
                    for (; n4 >= 0 && (i3 = t4[n4](), true !== i3); n4--) if (i3 instanceof Promise) return this._parseStack.handlerPos = n4, i3;
                  }
                  this._parseStack.handlers = [];
                  break;
                case 6:
                  if (r3 = e3[this._parseStack.chunkPos], i3 = this._dcsParser.unhook(24 !== r3 && 26 !== r3, s3), i3) return i3;
                  27 === r3 && (this._parseStack.transition |= 1), this._params.reset(), this._params.addParam(0), this._collect = 0;
                  break;
                case 5:
                  if (r3 = e3[this._parseStack.chunkPos], i3 = this._oscParser.end(24 !== r3 && 26 !== r3, s3), i3) return i3;
                  27 === r3 && (this._parseStack.transition |= 1), this._params.reset(), this._params.addParam(0), this._collect = 0;
              }
              this._parseStack.state = 0, o2 = this._parseStack.chunkPos + 1, this.precedingJoinState = 0, this.currentState = 15 & this._parseStack.transition;
            }
            for (let s4 = o2; s4 < t3; ++s4) {
              switch (r3 = e3[s4], n3 = this._transitions.table[this.currentState << 8 | (r3 < 160 ? r3 : h)], n3 >> 4) {
                case 2:
                  for (let i4 = s4 + 1; ; ++i4) {
                    if (i4 >= t3 || (r3 = e3[i4]) < 32 || r3 > 126 && r3 < h) {
                      this._printHandler(e3, s4, i4), s4 = i4 - 1;
                      break;
                    }
                    if (++i4 >= t3 || (r3 = e3[i4]) < 32 || r3 > 126 && r3 < h) {
                      this._printHandler(e3, s4, i4), s4 = i4 - 1;
                      break;
                    }
                    if (++i4 >= t3 || (r3 = e3[i4]) < 32 || r3 > 126 && r3 < h) {
                      this._printHandler(e3, s4, i4), s4 = i4 - 1;
                      break;
                    }
                    if (++i4 >= t3 || (r3 = e3[i4]) < 32 || r3 > 126 && r3 < h) {
                      this._printHandler(e3, s4, i4), s4 = i4 - 1;
                      break;
                    }
                  }
                  break;
                case 3:
                  this._executeHandlers[r3] ? this._executeHandlers[r3]() : this._executeHandlerFb(r3), this.precedingJoinState = 0;
                  break;
                case 0:
                  break;
                case 1:
                  if (this._errorHandler({ position: s4, code: r3, currentState: this.currentState, collect: this._collect, params: this._params, abort: false }).abort) return;
                  break;
                case 7:
                  const o3 = this._csiHandlers[this._collect << 8 | r3];
                  let a2 = o3 ? o3.length - 1 : -1;
                  for (; a2 >= 0 && (i3 = o3[a2](this._params), true !== i3); a2--) if (i3 instanceof Promise) return this._preserveStack(3, o3, a2, n3, s4), i3;
                  a2 < 0 && this._csiHandlerFb(this._collect << 8 | r3, this._params), this.precedingJoinState = 0;
                  break;
                case 8:
                  do {
                    switch (r3) {
                      case 59:
                        this._params.addParam(0);
                        break;
                      case 58:
                        this._params.addSubParam(-1);
                        break;
                      default:
                        this._params.addDigit(r3 - 48);
                    }
                  } while (++s4 < t3 && (r3 = e3[s4]) > 47 && r3 < 60);
                  s4--;
                  break;
                case 9:
                  this._collect <<= 8, this._collect |= r3;
                  break;
                case 10:
                  const c2 = this._escHandlers[this._collect << 8 | r3];
                  let l = c2 ? c2.length - 1 : -1;
                  for (; l >= 0 && (i3 = c2[l](), true !== i3); l--) if (i3 instanceof Promise) return this._preserveStack(4, c2, l, n3, s4), i3;
                  l < 0 && this._escHandlerFb(this._collect << 8 | r3), this.precedingJoinState = 0;
                  break;
                case 11:
                  this._params.reset(), this._params.addParam(0), this._collect = 0;
                  break;
                case 12:
                  this._dcsParser.hook(this._collect << 8 | r3, this._params);
                  break;
                case 13:
                  for (let i4 = s4 + 1; ; ++i4) if (i4 >= t3 || 24 === (r3 = e3[i4]) || 26 === r3 || 27 === r3 || r3 > 127 && r3 < h) {
                    this._dcsParser.put(e3, s4, i4), s4 = i4 - 1;
                    break;
                  }
                  break;
                case 14:
                  if (i3 = this._dcsParser.unhook(24 !== r3 && 26 !== r3), i3) return this._preserveStack(6, [], 0, n3, s4), i3;
                  27 === r3 && (n3 |= 1), this._params.reset(), this._params.addParam(0), this._collect = 0, this.precedingJoinState = 0;
                  break;
                case 4:
                  this._oscParser.start();
                  break;
                case 5:
                  for (let i4 = s4 + 1; ; i4++) if (i4 >= t3 || (r3 = e3[i4]) < 32 || r3 > 127 && r3 < h) {
                    this._oscParser.put(e3, s4, i4), s4 = i4 - 1;
                    break;
                  }
                  break;
                case 6:
                  if (i3 = this._oscParser.end(24 !== r3 && 26 !== r3), i3) return this._preserveStack(5, [], 0, n3, s4), i3;
                  27 === r3 && (n3 |= 1), this._params.reset(), this._params.addParam(0), this._collect = 0, this.precedingJoinState = 0;
              }
              this.currentState = 15 & n3;
            }
          }
        }
        t2.EscapeSequenceParser = c;
      }, 1346: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.OscHandler = t2.OscParser = void 0;
        const i2 = s2(1263), r2 = s2(726), n2 = [];
        t2.OscParser = class {
          constructor() {
            this._state = 0, this._active = n2, this._id = -1, this._handlers = /* @__PURE__ */ Object.create(null), this._handlerFb = () => {
            }, this._stack = { paused: false, loopPosition: 0, fallThrough: false };
          }
          registerHandler(e3, t3) {
            void 0 === this._handlers[e3] && (this._handlers[e3] = []);
            const s3 = this._handlers[e3];
            return s3.push(t3), { dispose: () => {
              const e4 = s3.indexOf(t3);
              -1 !== e4 && s3.splice(e4, 1);
            } };
          }
          clearHandler(e3) {
            this._handlers[e3] && delete this._handlers[e3];
          }
          setHandlerFallback(e3) {
            this._handlerFb = e3;
          }
          dispose() {
            this._handlers = /* @__PURE__ */ Object.create(null), this._handlerFb = () => {
            }, this._active = n2;
          }
          reset() {
            if (2 === this._state) for (let e3 = this._stack.paused ? this._stack.loopPosition - 1 : this._active.length - 1; e3 >= 0; --e3) this._active[e3].end(false);
            this._stack.paused = false, this._active = n2, this._id = -1, this._state = 0;
          }
          _start() {
            if (this._active = this._handlers[this._id] || n2, this._active.length) for (let e3 = this._active.length - 1; e3 >= 0; e3--) this._active[e3].start();
            else this._handlerFb(this._id, "START");
          }
          _put(e3, t3, s3) {
            if (this._active.length) for (let i3 = this._active.length - 1; i3 >= 0; i3--) this._active[i3].put(e3, t3, s3);
            else this._handlerFb(this._id, "PUT", (0, r2.utf32ToString)(e3, t3, s3));
          }
          start() {
            this.reset(), this._state = 1;
          }
          put(e3, t3, s3) {
            if (3 !== this._state) {
              if (1 === this._state) for (; t3 < s3; ) {
                const s4 = e3[t3++];
                if (59 === s4) {
                  this._state = 2, this._start();
                  break;
                }
                if (s4 < 48 || 57 < s4) return void (this._state = 3);
                -1 === this._id && (this._id = 0), this._id = 10 * this._id + s4 - 48;
              }
              2 === this._state && s3 - t3 > 0 && this._put(e3, t3, s3);
            }
          }
          end(e3, t3 = true) {
            if (0 !== this._state) {
              if (3 !== this._state) if (1 === this._state && this._start(), this._active.length) {
                let s3 = false, i3 = this._active.length - 1, r3 = false;
                if (this._stack.paused && (i3 = this._stack.loopPosition - 1, s3 = t3, r3 = this._stack.fallThrough, this._stack.paused = false), !r3 && false === s3) {
                  for (; i3 >= 0 && (s3 = this._active[i3].end(e3), true !== s3); i3--) if (s3 instanceof Promise) return this._stack.paused = true, this._stack.loopPosition = i3, this._stack.fallThrough = false, s3;
                  i3--;
                }
                for (; i3 >= 0; i3--) if (s3 = this._active[i3].end(false), s3 instanceof Promise) return this._stack.paused = true, this._stack.loopPosition = i3, this._stack.fallThrough = true, s3;
              } else this._handlerFb(this._id, "END", e3);
              this._active = n2, this._id = -1, this._state = 0;
            }
          }
        }, t2.OscHandler = class {
          constructor(e3) {
            this._handler = e3, this._data = "", this._hitLimit = false;
          }
          start() {
            this._data = "", this._hitLimit = false;
          }
          put(e3, t3, s3) {
            this._hitLimit || (this._data += (0, r2.utf32ToString)(e3, t3, s3), this._data.length > i2.PAYLOAD_LIMIT && (this._data = "", this._hitLimit = true));
          }
          end(e3) {
            let t3 = false;
            if (this._hitLimit) t3 = false;
            else if (e3 && (t3 = this._handler(this._data), t3 instanceof Promise)) return t3.then(((e4) => (this._data = "", this._hitLimit = false, e4)));
            return this._data = "", this._hitLimit = false, t3;
          }
        };
      }, 7262: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.Params = void 0;
        const s2 = 2147483647;
        class i2 {
          static fromArray(e3) {
            const t3 = new i2();
            if (!e3.length) return t3;
            for (let s3 = Array.isArray(e3[0]) ? 1 : 0; s3 < e3.length; ++s3) {
              const i3 = e3[s3];
              if (Array.isArray(i3)) for (let e4 = 0; e4 < i3.length; ++e4) t3.addSubParam(i3[e4]);
              else t3.addParam(i3);
            }
            return t3;
          }
          constructor(e3 = 32, t3 = 32) {
            if (this.maxLength = e3, this.maxSubParamsLength = t3, t3 > 256) throw new Error("maxSubParamsLength must not be greater than 256");
            this.params = new Int32Array(e3), this.length = 0, this._subParams = new Int32Array(t3), this._subParamsLength = 0, this._subParamsIdx = new Uint16Array(e3), this._rejectDigits = false, this._rejectSubDigits = false, this._digitIsSub = false;
          }
          clone() {
            const e3 = new i2(this.maxLength, this.maxSubParamsLength);
            return e3.params.set(this.params), e3.length = this.length, e3._subParams.set(this._subParams), e3._subParamsLength = this._subParamsLength, e3._subParamsIdx.set(this._subParamsIdx), e3._rejectDigits = this._rejectDigits, e3._rejectSubDigits = this._rejectSubDigits, e3._digitIsSub = this._digitIsSub, e3;
          }
          toArray() {
            const e3 = [];
            for (let t3 = 0; t3 < this.length; ++t3) {
              e3.push(this.params[t3]);
              const s3 = this._subParamsIdx[t3] >> 8, i3 = 255 & this._subParamsIdx[t3];
              i3 - s3 > 0 && e3.push(Array.prototype.slice.call(this._subParams, s3, i3));
            }
            return e3;
          }
          reset() {
            this.length = 0, this._subParamsLength = 0, this._rejectDigits = false, this._rejectSubDigits = false, this._digitIsSub = false;
          }
          addParam(e3) {
            if (this._digitIsSub = false, this.length >= this.maxLength) this._rejectDigits = true;
            else {
              if (e3 < -1) throw new Error("values lesser than -1 are not allowed");
              this._subParamsIdx[this.length] = this._subParamsLength << 8 | this._subParamsLength, this.params[this.length++] = e3 > s2 ? s2 : e3;
            }
          }
          addSubParam(e3) {
            if (this._digitIsSub = true, this.length) if (this._rejectDigits || this._subParamsLength >= this.maxSubParamsLength) this._rejectSubDigits = true;
            else {
              if (e3 < -1) throw new Error("values lesser than -1 are not allowed");
              this._subParams[this._subParamsLength++] = e3 > s2 ? s2 : e3, this._subParamsIdx[this.length - 1]++;
            }
          }
          hasSubParams(e3) {
            return (255 & this._subParamsIdx[e3]) - (this._subParamsIdx[e3] >> 8) > 0;
          }
          getSubParams(e3) {
            const t3 = this._subParamsIdx[e3] >> 8, s3 = 255 & this._subParamsIdx[e3];
            return s3 - t3 > 0 ? this._subParams.subarray(t3, s3) : null;
          }
          getSubParamsAll() {
            const e3 = {};
            for (let t3 = 0; t3 < this.length; ++t3) {
              const s3 = this._subParamsIdx[t3] >> 8, i3 = 255 & this._subParamsIdx[t3];
              i3 - s3 > 0 && (e3[t3] = this._subParams.slice(s3, i3));
            }
            return e3;
          }
          addDigit(e3) {
            let t3;
            if (this._rejectDigits || !(t3 = this._digitIsSub ? this._subParamsLength : this.length) || this._digitIsSub && this._rejectSubDigits) return;
            const i3 = this._digitIsSub ? this._subParams : this.params, r2 = i3[t3 - 1];
            i3[t3 - 1] = ~r2 ? Math.min(10 * r2 + e3, s2) : e3;
          }
        }
        t2.Params = i2;
      }, 3027: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.AddonManager = void 0, t2.AddonManager = class {
          constructor() {
            this._addons = [];
          }
          dispose() {
            for (let e3 = this._addons.length - 1; e3 >= 0; e3--) this._addons[e3].instance.dispose();
          }
          loadAddon(e3, t3) {
            const s2 = { instance: t3, dispose: t3.dispose, isDisposed: false };
            this._addons.push(s2), t3.dispose = () => this._wrappedAddonDispose(s2), t3.activate(e3);
          }
          _wrappedAddonDispose(e3) {
            if (e3.isDisposed) return;
            let t3 = -1;
            for (let s2 = 0; s2 < this._addons.length; s2++) if (this._addons[s2] === e3) {
              t3 = s2;
              break;
            }
            if (-1 === t3) throw new Error("Could not dispose an addon that has not been loaded");
            e3.isDisposed = true, e3.dispose.apply(e3.instance), this._addons.splice(t3, 1);
          }
        };
      }, 3235: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.BufferApiView = void 0;
        const i2 = s2(793), r2 = s2(3055);
        t2.BufferApiView = class {
          constructor(e3, t3) {
            this._buffer = e3, this.type = t3;
          }
          init(e3) {
            return this._buffer = e3, this;
          }
          get cursorY() {
            return this._buffer.y;
          }
          get cursorX() {
            return this._buffer.x;
          }
          get viewportY() {
            return this._buffer.ydisp;
          }
          get baseY() {
            return this._buffer.ybase;
          }
          get length() {
            return this._buffer.lines.length;
          }
          getLine(e3) {
            const t3 = this._buffer.lines.get(e3);
            if (t3) return new i2.BufferLineApiView(t3);
          }
          getNullCell() {
            return new r2.CellData();
          }
        };
      }, 793: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.BufferLineApiView = void 0;
        const i2 = s2(3055);
        t2.BufferLineApiView = class {
          constructor(e3) {
            this._line = e3;
          }
          get isWrapped() {
            return this._line.isWrapped;
          }
          get length() {
            return this._line.length;
          }
          getCell(e3, t3) {
            if (!(e3 < 0 || e3 >= this._line.length)) return t3 ? (this._line.loadCell(e3, t3), t3) : this._line.loadCell(e3, new i2.CellData());
          }
          translateToString(e3, t3, s3) {
            return this._line.translateToString(e3, t3, s3);
          }
        };
      }, 5101: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.BufferNamespaceApi = void 0;
        const i2 = s2(3235), r2 = s2(7150), n2 = s2(802);
        class o extends r2.Disposable {
          constructor(e3) {
            super(), this._core = e3, this._onBufferChange = this._register(new n2.Emitter()), this.onBufferChange = this._onBufferChange.event, this._normal = new i2.BufferApiView(this._core.buffers.normal, "normal"), this._alternate = new i2.BufferApiView(this._core.buffers.alt, "alternate"), this._core.buffers.onBufferActivate((() => this._onBufferChange.fire(this.active)));
          }
          get active() {
            if (this._core.buffers.active === this._core.buffers.normal) return this.normal;
            if (this._core.buffers.active === this._core.buffers.alt) return this.alternate;
            throw new Error("Active buffer is neither normal nor alternate");
          }
          get normal() {
            return this._normal.init(this._core.buffers.normal);
          }
          get alternate() {
            return this._alternate.init(this._core.buffers.alt);
          }
        }
        t2.BufferNamespaceApi = o;
      }, 6097: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.ParserApi = void 0, t2.ParserApi = class {
          constructor(e3) {
            this._core = e3;
          }
          registerCsiHandler(e3, t3) {
            return this._core.registerCsiHandler(e3, ((e4) => t3(e4.toArray())));
          }
          addCsiHandler(e3, t3) {
            return this.registerCsiHandler(e3, t3);
          }
          registerDcsHandler(e3, t3) {
            return this._core.registerDcsHandler(e3, ((e4, s2) => t3(e4, s2.toArray())));
          }
          addDcsHandler(e3, t3) {
            return this.registerDcsHandler(e3, t3);
          }
          registerEscHandler(e3, t3) {
            return this._core.registerEscHandler(e3, t3);
          }
          addEscHandler(e3, t3) {
            return this.registerEscHandler(e3, t3);
          }
          registerOscHandler(e3, t3) {
            return this._core.registerOscHandler(e3, t3);
          }
          addOscHandler(e3, t3) {
            return this.registerOscHandler(e3, t3);
          }
        };
      }, 4335: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.UnicodeApi = void 0, t2.UnicodeApi = class {
          constructor(e3) {
            this._core = e3;
          }
          register(e3) {
            this._core.unicodeService.register(e3);
          }
          get versions() {
            return this._core.unicodeService.versions;
          }
          get activeVersion() {
            return this._core.unicodeService.activeVersion;
          }
          set activeVersion(e3) {
            this._core.unicodeService.activeVersion = e3;
          }
        };
      }, 9640: function(e2, t2, s2) {
        var i2 = this && this.__decorate || function(e3, t3, s3, i3) {
          var r3, n3 = arguments.length, o2 = n3 < 3 ? t3 : null === i3 ? i3 = Object.getOwnPropertyDescriptor(t3, s3) : i3;
          if ("object" == typeof Reflect && "function" == typeof Reflect.decorate) o2 = Reflect.decorate(e3, t3, s3, i3);
          else for (var a2 = e3.length - 1; a2 >= 0; a2--) (r3 = e3[a2]) && (o2 = (n3 < 3 ? r3(o2) : n3 > 3 ? r3(t3, s3, o2) : r3(t3, s3)) || o2);
          return n3 > 3 && o2 && Object.defineProperty(t3, s3, o2), o2;
        }, r2 = this && this.__param || function(e3, t3) {
          return function(s3, i3) {
            t3(s3, i3, e3);
          };
        };
        Object.defineProperty(t2, "__esModule", { value: true }), t2.BufferService = t2.MINIMUM_ROWS = t2.MINIMUM_COLS = void 0;
        const n2 = s2(7150), o = s2(4097), a = s2(6501), h = s2(802);
        t2.MINIMUM_COLS = 2, t2.MINIMUM_ROWS = 1;
        let c = class extends n2.Disposable {
          get buffer() {
            return this.buffers.active;
          }
          constructor(e3) {
            super(), this.isUserScrolling = false, this._onResize = this._register(new h.Emitter()), this.onResize = this._onResize.event, this._onScroll = this._register(new h.Emitter()), this.onScroll = this._onScroll.event, this.cols = Math.max(e3.rawOptions.cols || 0, t2.MINIMUM_COLS), this.rows = Math.max(e3.rawOptions.rows || 0, t2.MINIMUM_ROWS), this.buffers = this._register(new o.BufferSet(e3, this)), this._register(this.buffers.onBufferActivate(((e4) => {
              this._onScroll.fire(e4.activeBuffer.ydisp);
            })));
          }
          resize(e3, t3) {
            const s3 = this.cols !== e3, i3 = this.rows !== t3;
            this.cols = e3, this.rows = t3, this.buffers.resize(e3, t3), this._onResize.fire({ cols: e3, rows: t3, colsChanged: s3, rowsChanged: i3 });
          }
          reset() {
            this.buffers.reset(), this.isUserScrolling = false;
          }
          scroll(e3, t3 = false) {
            const s3 = this.buffer;
            let i3;
            i3 = this._cachedBlankLine, i3 && i3.length === this.cols && i3.getFg(0) === e3.fg && i3.getBg(0) === e3.bg || (i3 = s3.getBlankLine(e3, t3), this._cachedBlankLine = i3), i3.isWrapped = t3;
            const r3 = s3.ybase + s3.scrollTop, n3 = s3.ybase + s3.scrollBottom;
            if (0 === s3.scrollTop) {
              const e4 = s3.lines.isFull;
              n3 === s3.lines.length - 1 ? e4 ? s3.lines.recycle().copyFrom(i3) : s3.lines.push(i3.clone()) : s3.lines.splice(n3 + 1, 0, i3.clone()), e4 ? this.isUserScrolling && (s3.ydisp = Math.max(s3.ydisp - 1, 0)) : (s3.ybase++, this.isUserScrolling || s3.ydisp++);
            } else {
              const e4 = n3 - r3 + 1;
              s3.lines.shiftElements(r3 + 1, e4 - 1, -1), s3.lines.set(n3, i3.clone());
            }
            this.isUserScrolling || (s3.ydisp = s3.ybase), this._onScroll.fire(s3.ydisp);
          }
          scrollLines(e3, t3) {
            const s3 = this.buffer;
            if (e3 < 0) {
              if (0 === s3.ydisp) return;
              this.isUserScrolling = true;
            } else e3 + s3.ydisp >= s3.ybase && (this.isUserScrolling = false);
            const i3 = s3.ydisp;
            s3.ydisp = Math.max(Math.min(s3.ydisp + e3, s3.ybase), 0), i3 !== s3.ydisp && (t3 || this._onScroll.fire(s3.ydisp));
          }
        };
        t2.BufferService = c, t2.BufferService = c = i2([r2(0, a.IOptionsService)], c);
      }, 5746: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.CharsetService = void 0, t2.CharsetService = class {
          constructor() {
            this.glevel = 0, this._charsets = [];
          }
          reset() {
            this.charset = void 0, this._charsets = [], this.glevel = 0;
          }
          setgLevel(e3) {
            this.glevel = e3, this.charset = this._charsets[e3];
          }
          setgCharset(e3, t3) {
            this._charsets[e3] = t3, this.glevel === e3 && (this.charset = t3);
          }
        };
      }, 7792: function(e2, t2, s2) {
        var i2 = this && this.__decorate || function(e3, t3, s3, i3) {
          var r3, n3 = arguments.length, o2 = n3 < 3 ? t3 : null === i3 ? i3 = Object.getOwnPropertyDescriptor(t3, s3) : i3;
          if ("object" == typeof Reflect && "function" == typeof Reflect.decorate) o2 = Reflect.decorate(e3, t3, s3, i3);
          else for (var a2 = e3.length - 1; a2 >= 0; a2--) (r3 = e3[a2]) && (o2 = (n3 < 3 ? r3(o2) : n3 > 3 ? r3(t3, s3, o2) : r3(t3, s3)) || o2);
          return n3 > 3 && o2 && Object.defineProperty(t3, s3, o2), o2;
        }, r2 = this && this.__param || function(e3, t3) {
          return function(s3, i3) {
            t3(s3, i3, e3);
          };
        };
        Object.defineProperty(t2, "__esModule", { value: true }), t2.CoreMouseService = void 0;
        const n2 = s2(6501), o = s2(7150), a = s2(802), h = { NONE: { events: 0, restrict: () => false }, X10: { events: 1, restrict: (e3) => 4 !== e3.button && 1 === e3.action && (e3.ctrl = false, e3.alt = false, e3.shift = false, true) }, VT200: { events: 19, restrict: (e3) => 32 !== e3.action }, DRAG: { events: 23, restrict: (e3) => 32 !== e3.action || 3 !== e3.button }, ANY: { events: 31, restrict: (e3) => true } };
        function c(e3, t3) {
          let s3 = (e3.ctrl ? 16 : 0) | (e3.shift ? 4 : 0) | (e3.alt ? 8 : 0);
          return 4 === e3.button ? (s3 |= 64, s3 |= e3.action) : (s3 |= 3 & e3.button, 4 & e3.button && (s3 |= 64), 8 & e3.button && (s3 |= 128), 32 === e3.action ? s3 |= 32 : 0 !== e3.action || t3 || (s3 |= 3)), s3;
        }
        const l = String.fromCharCode, u = { DEFAULT: (e3) => {
          const t3 = [c(e3, false) + 32, e3.col + 32, e3.row + 32];
          return t3[0] > 255 || t3[1] > 255 || t3[2] > 255 ? "" : `\x1B[M${l(t3[0])}${l(t3[1])}${l(t3[2])}`;
        }, SGR: (e3) => {
          const t3 = 0 === e3.action && 4 !== e3.button ? "m" : "M";
          return `\x1B[<${c(e3, true)};${e3.col};${e3.row}${t3}`;
        }, SGR_PIXELS: (e3) => {
          const t3 = 0 === e3.action && 4 !== e3.button ? "m" : "M";
          return `\x1B[<${c(e3, true)};${e3.x};${e3.y}${t3}`;
        } };
        let d = class extends o.Disposable {
          constructor(e3, t3, s3) {
            super(), this._bufferService = e3, this._coreService = t3, this._optionsService = s3, this._protocols = {}, this._encodings = {}, this._activeProtocol = "", this._activeEncoding = "", this._lastEvent = null, this._wheelPartialScroll = 0, this._onProtocolChange = this._register(new a.Emitter()), this.onProtocolChange = this._onProtocolChange.event;
            for (const e4 of Object.keys(h)) this.addProtocol(e4, h[e4]);
            for (const e4 of Object.keys(u)) this.addEncoding(e4, u[e4]);
            this.reset();
          }
          addProtocol(e3, t3) {
            this._protocols[e3] = t3;
          }
          addEncoding(e3, t3) {
            this._encodings[e3] = t3;
          }
          get activeProtocol() {
            return this._activeProtocol;
          }
          get areMouseEventsActive() {
            return 0 !== this._protocols[this._activeProtocol].events;
          }
          set activeProtocol(e3) {
            if (!this._protocols[e3]) throw new Error(`unknown protocol "${e3}"`);
            this._activeProtocol = e3, this._onProtocolChange.fire(this._protocols[e3].events);
          }
          get activeEncoding() {
            return this._activeEncoding;
          }
          set activeEncoding(e3) {
            if (!this._encodings[e3]) throw new Error(`unknown encoding "${e3}"`);
            this._activeEncoding = e3;
          }
          reset() {
            this.activeProtocol = "NONE", this.activeEncoding = "DEFAULT", this._lastEvent = null, this._wheelPartialScroll = 0;
          }
          consumeWheelEvent(e3, t3, s3) {
            if (0 === e3.deltaY || e3.shiftKey) return 0;
            if (void 0 === t3 || void 0 === s3) return 0;
            const i3 = t3 / s3;
            let r3 = this._applyScrollModifier(e3.deltaY, e3);
            return e3.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? (r3 /= i3 + 0, Math.abs(e3.deltaY) < 50 && (r3 *= 0.3), this._wheelPartialScroll += r3, r3 = Math.floor(Math.abs(this._wheelPartialScroll)) * (this._wheelPartialScroll > 0 ? 1 : -1), this._wheelPartialScroll %= 1) : e3.deltaMode === WheelEvent.DOM_DELTA_PAGE && (r3 *= this._bufferService.rows), r3;
          }
          _applyScrollModifier(e3, t3) {
            return t3.altKey || t3.ctrlKey || t3.shiftKey ? e3 * this._optionsService.rawOptions.fastScrollSensitivity * this._optionsService.rawOptions.scrollSensitivity : e3 * this._optionsService.rawOptions.scrollSensitivity;
          }
          triggerMouseEvent(e3) {
            if (e3.col < 0 || e3.col >= this._bufferService.cols || e3.row < 0 || e3.row >= this._bufferService.rows) return false;
            if (4 === e3.button && 32 === e3.action) return false;
            if (3 === e3.button && 32 !== e3.action) return false;
            if (4 !== e3.button && (2 === e3.action || 3 === e3.action)) return false;
            if (e3.col++, e3.row++, 32 === e3.action && this._lastEvent && this._equalEvents(this._lastEvent, e3, "SGR_PIXELS" === this._activeEncoding)) return false;
            if (!this._protocols[this._activeProtocol].restrict(e3)) return false;
            const t3 = this._encodings[this._activeEncoding](e3);
            return t3 && ("DEFAULT" === this._activeEncoding ? this._coreService.triggerBinaryEvent(t3) : this._coreService.triggerDataEvent(t3, true)), this._lastEvent = e3, true;
          }
          explainEvents(e3) {
            return { down: !!(1 & e3), up: !!(2 & e3), drag: !!(4 & e3), move: !!(8 & e3), wheel: !!(16 & e3) };
          }
          _equalEvents(e3, t3, s3) {
            if (s3) {
              if (e3.x !== t3.x) return false;
              if (e3.y !== t3.y) return false;
            } else {
              if (e3.col !== t3.col) return false;
              if (e3.row !== t3.row) return false;
            }
            return e3.button === t3.button && e3.action === t3.action && e3.ctrl === t3.ctrl && e3.alt === t3.alt && e3.shift === t3.shift;
          }
        };
        t2.CoreMouseService = d, t2.CoreMouseService = d = i2([r2(0, n2.IBufferService), r2(1, n2.ICoreService), r2(2, n2.IOptionsService)], d);
      }, 4071: function(e2, t2, s2) {
        var i2 = this && this.__decorate || function(e3, t3, s3, i3) {
          var r3, n3 = arguments.length, o2 = n3 < 3 ? t3 : null === i3 ? i3 = Object.getOwnPropertyDescriptor(t3, s3) : i3;
          if ("object" == typeof Reflect && "function" == typeof Reflect.decorate) o2 = Reflect.decorate(e3, t3, s3, i3);
          else for (var a2 = e3.length - 1; a2 >= 0; a2--) (r3 = e3[a2]) && (o2 = (n3 < 3 ? r3(o2) : n3 > 3 ? r3(t3, s3, o2) : r3(t3, s3)) || o2);
          return n3 > 3 && o2 && Object.defineProperty(t3, s3, o2), o2;
        }, r2 = this && this.__param || function(e3, t3) {
          return function(s3, i3) {
            t3(s3, i3, e3);
          };
        };
        Object.defineProperty(t2, "__esModule", { value: true }), t2.CoreService = void 0;
        const n2 = s2(7453), o = s2(7150), a = s2(6501), h = s2(802), c = Object.freeze({ insertMode: false }), l = Object.freeze({ applicationCursorKeys: false, applicationKeypad: false, bracketedPasteMode: false, cursorBlink: void 0, cursorStyle: void 0, origin: false, reverseWraparound: false, sendFocus: false, synchronizedOutput: false, wraparound: true });
        let u = class extends o.Disposable {
          constructor(e3, t3, s3) {
            super(), this._bufferService = e3, this._logService = t3, this._optionsService = s3, this.isCursorInitialized = false, this.isCursorHidden = false, this._onData = this._register(new h.Emitter()), this.onData = this._onData.event, this._onUserInput = this._register(new h.Emitter()), this.onUserInput = this._onUserInput.event, this._onBinary = this._register(new h.Emitter()), this.onBinary = this._onBinary.event, this._onRequestScrollToBottom = this._register(new h.Emitter()), this.onRequestScrollToBottom = this._onRequestScrollToBottom.event, this.modes = (0, n2.clone)(c), this.decPrivateModes = (0, n2.clone)(l);
          }
          reset() {
            this.modes = (0, n2.clone)(c), this.decPrivateModes = (0, n2.clone)(l);
          }
          triggerDataEvent(e3, t3 = false) {
            if (this._optionsService.rawOptions.disableStdin) return;
            const s3 = this._bufferService.buffer;
            t3 && this._optionsService.rawOptions.scrollOnUserInput && s3.ybase !== s3.ydisp && this._onRequestScrollToBottom.fire(), t3 && this._onUserInput.fire(), this._logService.debug(`sending data "${e3}"`), this._logService.trace("sending data (codes)", (() => e3.split("").map(((e4) => e4.charCodeAt(0))))), this._onData.fire(e3);
          }
          triggerBinaryEvent(e3) {
            this._optionsService.rawOptions.disableStdin || (this._logService.debug(`sending binary "${e3}"`), this._logService.trace("sending binary (codes)", (() => e3.split("").map(((e4) => e4.charCodeAt(0))))), this._onBinary.fire(e3));
          }
        };
        t2.CoreService = u, t2.CoreService = u = i2([r2(0, a.IBufferService), r2(1, a.ILogService), r2(2, a.IOptionsService)], u);
      }, 6025: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.InstantiationService = t2.ServiceCollection = void 0;
        const i2 = s2(6501), r2 = s2(6201);
        class n2 {
          constructor(...e3) {
            this._entries = /* @__PURE__ */ new Map();
            for (const [t3, s3] of e3) this.set(t3, s3);
          }
          set(e3, t3) {
            const s3 = this._entries.get(e3);
            return this._entries.set(e3, t3), s3;
          }
          forEach(e3) {
            for (const [t3, s3] of this._entries.entries()) e3(t3, s3);
          }
          has(e3) {
            return this._entries.has(e3);
          }
          get(e3) {
            return this._entries.get(e3);
          }
        }
        t2.ServiceCollection = n2, t2.InstantiationService = class {
          constructor() {
            this._services = new n2(), this._services.set(i2.IInstantiationService, this);
          }
          setService(e3, t3) {
            this._services.set(e3, t3);
          }
          getService(e3) {
            return this._services.get(e3);
          }
          createInstance(e3, ...t3) {
            const s3 = (0, r2.getServiceDependencies)(e3).sort(((e4, t4) => e4.index - t4.index)), i3 = [];
            for (const t4 of s3) {
              const s4 = this._services.get(t4.id);
              if (!s4) throw new Error(`[createInstance] ${e3.name} depends on UNKNOWN service ${t4.id._id}.`);
              i3.push(s4);
            }
            const n3 = s3.length > 0 ? s3[0].index : t3.length;
            if (t3.length !== n3) throw new Error(`[createInstance] First service dependency of ${e3.name} at position ${n3 + 1} conflicts with ${t3.length} static arguments`);
            return new e3(...[...t3, ...i3]);
          }
        };
      }, 7276: function(e2, t2, s2) {
        var i2 = this && this.__decorate || function(e3, t3, s3, i3) {
          var r3, n3 = arguments.length, o2 = n3 < 3 ? t3 : null === i3 ? i3 = Object.getOwnPropertyDescriptor(t3, s3) : i3;
          if ("object" == typeof Reflect && "function" == typeof Reflect.decorate) o2 = Reflect.decorate(e3, t3, s3, i3);
          else for (var a2 = e3.length - 1; a2 >= 0; a2--) (r3 = e3[a2]) && (o2 = (n3 < 3 ? r3(o2) : n3 > 3 ? r3(t3, s3, o2) : r3(t3, s3)) || o2);
          return n3 > 3 && o2 && Object.defineProperty(t3, s3, o2), o2;
        }, r2 = this && this.__param || function(e3, t3) {
          return function(s3, i3) {
            t3(s3, i3, e3);
          };
        };
        Object.defineProperty(t2, "__esModule", { value: true }), t2.LogService = void 0, t2.setTraceLogger = function(e3) {
          h = e3;
        }, t2.traceCall = function(e3, t3, s3) {
          if ("function" != typeof s3.value) throw new Error("not supported");
          const i3 = s3.value;
          s3.value = function(...e4) {
            if (h.logLevel !== o.LogLevelEnum.TRACE) return i3.apply(this, e4);
            h.trace(`GlyphRenderer#${i3.name}(${e4.map(((e5) => JSON.stringify(e5))).join(", ")})`);
            const t4 = i3.apply(this, e4);
            return h.trace(`GlyphRenderer#${i3.name} return`, t4), t4;
          };
        };
        const n2 = s2(7150), o = s2(6501), a = { trace: o.LogLevelEnum.TRACE, debug: o.LogLevelEnum.DEBUG, info: o.LogLevelEnum.INFO, warn: o.LogLevelEnum.WARN, error: o.LogLevelEnum.ERROR, off: o.LogLevelEnum.OFF };
        let h, c = class extends n2.Disposable {
          get logLevel() {
            return this._logLevel;
          }
          constructor(e3) {
            super(), this._optionsService = e3, this._logLevel = o.LogLevelEnum.OFF, this._updateLogLevel(), this._register(this._optionsService.onSpecificOptionChange("logLevel", (() => this._updateLogLevel()))), h = this;
          }
          _updateLogLevel() {
            this._logLevel = a[this._optionsService.rawOptions.logLevel];
          }
          _evalLazyOptionalParams(e3) {
            for (let t3 = 0; t3 < e3.length; t3++) "function" == typeof e3[t3] && (e3[t3] = e3[t3]());
          }
          _log(e3, t3, s3) {
            this._evalLazyOptionalParams(s3), e3.call(console, (this._optionsService.options.logger ? "" : "xterm.js: ") + t3, ...s3);
          }
          trace(e3, ...t3) {
            this._logLevel <= o.LogLevelEnum.TRACE && this._log(this._optionsService.options.logger?.trace.bind(this._optionsService.options.logger) ?? console.log, e3, t3);
          }
          debug(e3, ...t3) {
            this._logLevel <= o.LogLevelEnum.DEBUG && this._log(this._optionsService.options.logger?.debug.bind(this._optionsService.options.logger) ?? console.log, e3, t3);
          }
          info(e3, ...t3) {
            this._logLevel <= o.LogLevelEnum.INFO && this._log(this._optionsService.options.logger?.info.bind(this._optionsService.options.logger) ?? console.info, e3, t3);
          }
          warn(e3, ...t3) {
            this._logLevel <= o.LogLevelEnum.WARN && this._log(this._optionsService.options.logger?.warn.bind(this._optionsService.options.logger) ?? console.warn, e3, t3);
          }
          error(e3, ...t3) {
            this._logLevel <= o.LogLevelEnum.ERROR && this._log(this._optionsService.options.logger?.error.bind(this._optionsService.options.logger) ?? console.error, e3, t3);
          }
        };
        t2.LogService = c, t2.LogService = c = i2([r2(0, o.IOptionsService)], c);
      }, 56: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.OptionsService = t2.DEFAULT_OPTIONS = void 0;
        const i2 = s2(7150), r2 = s2(701), n2 = s2(802);
        t2.DEFAULT_OPTIONS = { cols: 80, rows: 24, cursorBlink: false, cursorStyle: "block", cursorWidth: 1, cursorInactiveStyle: "outline", customGlyphs: true, drawBoldTextInBrightColors: true, documentOverride: null, fastScrollModifier: "alt", fastScrollSensitivity: 5, fontFamily: "monospace", fontSize: 15, fontWeight: "normal", fontWeightBold: "bold", ignoreBracketedPasteMode: false, lineHeight: 1, letterSpacing: 0, linkHandler: null, logLevel: "info", logger: null, scrollback: 1e3, scrollOnEraseInDisplay: false, scrollOnUserInput: true, scrollSensitivity: 1, screenReaderMode: false, smoothScrollDuration: 0, macOptionIsMeta: false, macOptionClickForcesSelection: false, minimumContrastRatio: 1, disableStdin: false, allowProposedApi: false, allowTransparency: false, tabStopWidth: 8, theme: {}, reflowCursorLine: false, rescaleOverlappingGlyphs: false, rightClickSelectsWord: r2.isMac, windowOptions: {}, windowsMode: false, windowsPty: {}, wordSeparator: " ()[]{}',\"`", altClickMovesCursor: true, convertEol: false, termName: "xterm", cancelEvents: false, overviewRuler: {} };
        const o = ["normal", "bold", "100", "200", "300", "400", "500", "600", "700", "800", "900"];
        class a extends i2.Disposable {
          constructor(e3) {
            super(), this._onOptionChange = this._register(new n2.Emitter()), this.onOptionChange = this._onOptionChange.event;
            const s3 = { ...t2.DEFAULT_OPTIONS };
            for (const t3 in e3) if (t3 in s3) try {
              const i3 = e3[t3];
              s3[t3] = this._sanitizeAndValidateOption(t3, i3);
            } catch (e4) {
              console.error(e4);
            }
            this.rawOptions = s3, this.options = { ...s3 }, this._setupOptions(), this._register((0, i2.toDisposable)((() => {
              this.rawOptions.linkHandler = null, this.rawOptions.documentOverride = null;
            })));
          }
          onSpecificOptionChange(e3, t3) {
            return this.onOptionChange(((s3) => {
              s3 === e3 && t3(this.rawOptions[e3]);
            }));
          }
          onMultipleOptionChange(e3, t3) {
            return this.onOptionChange(((s3) => {
              -1 !== e3.indexOf(s3) && t3();
            }));
          }
          _setupOptions() {
            const e3 = (e4) => {
              if (!(e4 in t2.DEFAULT_OPTIONS)) throw new Error(`No option with key "${e4}"`);
              return this.rawOptions[e4];
            }, s3 = (e4, s4) => {
              if (!(e4 in t2.DEFAULT_OPTIONS)) throw new Error(`No option with key "${e4}"`);
              s4 = this._sanitizeAndValidateOption(e4, s4), this.rawOptions[e4] !== s4 && (this.rawOptions[e4] = s4, this._onOptionChange.fire(e4));
            };
            for (const t3 in this.rawOptions) {
              const i3 = { get: e3.bind(this, t3), set: s3.bind(this, t3) };
              Object.defineProperty(this.options, t3, i3);
            }
          }
          _sanitizeAndValidateOption(e3, s3) {
            switch (e3) {
              case "cursorStyle":
                if (s3 || (s3 = t2.DEFAULT_OPTIONS[e3]), !/* @__PURE__ */ (function(e4) {
                  return "block" === e4 || "underline" === e4 || "bar" === e4;
                })(s3)) throw new Error(`"${s3}" is not a valid value for ${e3}`);
                break;
              case "wordSeparator":
                s3 || (s3 = t2.DEFAULT_OPTIONS[e3]);
                break;
              case "fontWeight":
              case "fontWeightBold":
                if ("number" == typeof s3 && 1 <= s3 && s3 <= 1e3) break;
                s3 = o.includes(s3) ? s3 : t2.DEFAULT_OPTIONS[e3];
                break;
              case "cursorWidth":
                s3 = Math.floor(s3);
              case "lineHeight":
              case "tabStopWidth":
                if (s3 < 1) throw new Error(`${e3} cannot be less than 1, value: ${s3}`);
                break;
              case "minimumContrastRatio":
                s3 = Math.max(1, Math.min(21, Math.round(10 * s3) / 10));
                break;
              case "scrollback":
                if ((s3 = Math.min(s3, 4294967295)) < 0) throw new Error(`${e3} cannot be less than 0, value: ${s3}`);
                break;
              case "fastScrollSensitivity":
              case "scrollSensitivity":
                if (s3 <= 0) throw new Error(`${e3} cannot be less than or equal to 0, value: ${s3}`);
                break;
              case "rows":
              case "cols":
                if (!s3 && 0 !== s3) throw new Error(`${e3} must be numeric, value: ${s3}`);
                break;
              case "windowsPty":
                s3 = s3 ?? {};
            }
            return s3;
          }
        }
        t2.OptionsService = a;
      }, 8811: function(e2, t2, s2) {
        var i2 = this && this.__decorate || function(e3, t3, s3, i3) {
          var r3, n3 = arguments.length, o2 = n3 < 3 ? t3 : null === i3 ? i3 = Object.getOwnPropertyDescriptor(t3, s3) : i3;
          if ("object" == typeof Reflect && "function" == typeof Reflect.decorate) o2 = Reflect.decorate(e3, t3, s3, i3);
          else for (var a = e3.length - 1; a >= 0; a--) (r3 = e3[a]) && (o2 = (n3 < 3 ? r3(o2) : n3 > 3 ? r3(t3, s3, o2) : r3(t3, s3)) || o2);
          return n3 > 3 && o2 && Object.defineProperty(t3, s3, o2), o2;
        }, r2 = this && this.__param || function(e3, t3) {
          return function(s3, i3) {
            t3(s3, i3, e3);
          };
        };
        Object.defineProperty(t2, "__esModule", { value: true }), t2.OscLinkService = void 0;
        const n2 = s2(6501);
        let o = class {
          constructor(e3) {
            this._bufferService = e3, this._nextId = 1, this._entriesWithId = /* @__PURE__ */ new Map(), this._dataByLinkId = /* @__PURE__ */ new Map();
          }
          registerLink(e3) {
            const t3 = this._bufferService.buffer;
            if (void 0 === e3.id) {
              const s4 = t3.addMarker(t3.ybase + t3.y), i4 = { data: e3, id: this._nextId++, lines: [s4] };
              return s4.onDispose((() => this._removeMarkerFromLink(i4, s4))), this._dataByLinkId.set(i4.id, i4), i4.id;
            }
            const s3 = e3, i3 = this._getEntryIdKey(s3), r3 = this._entriesWithId.get(i3);
            if (r3) return this.addLineToLink(r3.id, t3.ybase + t3.y), r3.id;
            const n3 = t3.addMarker(t3.ybase + t3.y), o2 = { id: this._nextId++, key: this._getEntryIdKey(s3), data: s3, lines: [n3] };
            return n3.onDispose((() => this._removeMarkerFromLink(o2, n3))), this._entriesWithId.set(o2.key, o2), this._dataByLinkId.set(o2.id, o2), o2.id;
          }
          addLineToLink(e3, t3) {
            const s3 = this._dataByLinkId.get(e3);
            if (s3 && s3.lines.every(((e4) => e4.line !== t3))) {
              const e4 = this._bufferService.buffer.addMarker(t3);
              s3.lines.push(e4), e4.onDispose((() => this._removeMarkerFromLink(s3, e4)));
            }
          }
          getLinkData(e3) {
            return this._dataByLinkId.get(e3)?.data;
          }
          _getEntryIdKey(e3) {
            return `${e3.id};;${e3.uri}`;
          }
          _removeMarkerFromLink(e3, t3) {
            const s3 = e3.lines.indexOf(t3);
            -1 !== s3 && (e3.lines.splice(s3, 1), 0 === e3.lines.length && (void 0 !== e3.data.id && this._entriesWithId.delete(e3.key), this._dataByLinkId.delete(e3.id)));
          }
        };
        t2.OscLinkService = o, t2.OscLinkService = o = i2([r2(0, n2.IBufferService)], o);
      }, 6201: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.serviceRegistry = void 0, t2.getServiceDependencies = function(e3) {
          return e3[i2] || [];
        }, t2.createDecorator = function(e3) {
          if (t2.serviceRegistry.has(e3)) return t2.serviceRegistry.get(e3);
          const r2 = function(e4, t3, n2) {
            if (3 !== arguments.length) throw new Error("@IServiceName-decorator can only be used to decorate a parameter");
            !(function(e5, t4, r3) {
              t4[s2] === t4 ? t4[i2].push({ id: e5, index: r3 }) : (t4[i2] = [{ id: e5, index: r3 }], t4[s2] = t4);
            })(r2, e4, n2);
          };
          return r2._id = e3, t2.serviceRegistry.set(e3, r2), r2;
        };
        const s2 = "di$target", i2 = "di$dependencies";
        t2.serviceRegistry = /* @__PURE__ */ new Map();
      }, 6501: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.IDecorationService = t2.IUnicodeService = t2.IOscLinkService = t2.IOptionsService = t2.ILogService = t2.LogLevelEnum = t2.IInstantiationService = t2.ICharsetService = t2.ICoreService = t2.ICoreMouseService = t2.IBufferService = void 0;
        const i2 = s2(6201);
        var r2;
        t2.IBufferService = (0, i2.createDecorator)("BufferService"), t2.ICoreMouseService = (0, i2.createDecorator)("CoreMouseService"), t2.ICoreService = (0, i2.createDecorator)("CoreService"), t2.ICharsetService = (0, i2.createDecorator)("CharsetService"), t2.IInstantiationService = (0, i2.createDecorator)("InstantiationService"), (function(e3) {
          e3[e3.TRACE = 0] = "TRACE", e3[e3.DEBUG = 1] = "DEBUG", e3[e3.INFO = 2] = "INFO", e3[e3.WARN = 3] = "WARN", e3[e3.ERROR = 4] = "ERROR", e3[e3.OFF = 5] = "OFF";
        })(r2 || (t2.LogLevelEnum = r2 = {})), t2.ILogService = (0, i2.createDecorator)("LogService"), t2.IOptionsService = (0, i2.createDecorator)("OptionsService"), t2.IOscLinkService = (0, i2.createDecorator)("OscLinkService"), t2.IUnicodeService = (0, i2.createDecorator)("UnicodeService"), t2.IDecorationService = (0, i2.createDecorator)("DecorationService");
      }, 6415: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.UnicodeService = void 0;
        const i2 = s2(7428), r2 = s2(802);
        class n2 {
          static extractShouldJoin(e3) {
            return !!(1 & e3);
          }
          static extractWidth(e3) {
            return e3 >> 1 & 3;
          }
          static extractCharKind(e3) {
            return e3 >> 3;
          }
          static createPropertyValue(e3, t3, s3 = false) {
            return (16777215 & e3) << 3 | (3 & t3) << 1 | (s3 ? 1 : 0);
          }
          constructor() {
            this._providers = /* @__PURE__ */ Object.create(null), this._active = "", this._onChange = new r2.Emitter(), this.onChange = this._onChange.event;
            const e3 = new i2.UnicodeV6();
            this.register(e3), this._active = e3.version, this._activeProvider = e3;
          }
          dispose() {
            this._onChange.dispose();
          }
          get versions() {
            return Object.keys(this._providers);
          }
          get activeVersion() {
            return this._active;
          }
          set activeVersion(e3) {
            if (!this._providers[e3]) throw new Error(`unknown Unicode version "${e3}"`);
            this._active = e3, this._activeProvider = this._providers[e3], this._onChange.fire(e3);
          }
          register(e3) {
            this._providers[e3.version] = e3;
          }
          wcwidth(e3) {
            return this._activeProvider.wcwidth(e3);
          }
          getStringCellWidth(e3) {
            let t3 = 0, s3 = 0;
            const i3 = e3.length;
            for (let r3 = 0; r3 < i3; ++r3) {
              let o = e3.charCodeAt(r3);
              if (55296 <= o && o <= 56319) {
                if (++r3 >= i3) return t3 + this.wcwidth(o);
                const s4 = e3.charCodeAt(r3);
                56320 <= s4 && s4 <= 57343 ? o = 1024 * (o - 55296) + s4 - 56320 + 65536 : t3 += this.wcwidth(s4);
              }
              const a = this.charProperties(o, s3);
              let h = n2.extractWidth(a);
              n2.extractShouldJoin(a) && (h -= n2.extractWidth(s3)), t3 += h, s3 = a;
            }
            return t3;
          }
          charProperties(e3, t3) {
            return this._activeProvider.charProperties(e3, t3);
          }
        }
        t2.UnicodeService = n2;
      }, 5856: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.Terminal = void 0;
        const i2 = s2(6107), r2 = s2(5777), n2 = s2(802);
        class o extends r2.CoreTerminal {
          constructor(e3 = {}) {
            super(e3), this._onBell = this._register(new n2.Emitter()), this.onBell = this._onBell.event, this._onCursorMove = this._register(new n2.Emitter()), this.onCursorMove = this._onCursorMove.event, this._onTitleChange = this._register(new n2.Emitter()), this.onTitleChange = this._onTitleChange.event, this._onA11yCharEmitter = this._register(new n2.Emitter()), this.onA11yChar = this._onA11yCharEmitter.event, this._onA11yTabEmitter = this._register(new n2.Emitter()), this.onA11yTab = this._onA11yTabEmitter.event, this._setup(), this._register(this._inputHandler.onRequestBell((() => this.bell()))), this._register(this._inputHandler.onRequestReset((() => this.reset()))), this._register(n2.Event.forward(this._inputHandler.onCursorMove, this._onCursorMove)), this._register(n2.Event.forward(this._inputHandler.onTitleChange, this._onTitleChange)), this._register(n2.Event.forward(this._inputHandler.onA11yChar, this._onA11yCharEmitter)), this._register(n2.Event.forward(this._inputHandler.onA11yTab, this._onA11yTabEmitter));
          }
          get buffer() {
            return this.buffers.active;
          }
          get markers() {
            return this.buffer.markers;
          }
          addMarker(e3) {
            if (this.buffer === this.buffers.normal) return this.buffer.addMarker(this.buffer.ybase + this.buffer.y + e3);
          }
          bell() {
            this._onBell.fire();
          }
          input(e3, t3 = true) {
            this.coreService.triggerDataEvent(e3, t3);
          }
          resize(e3, t3) {
            e3 === this.cols && t3 === this.rows || super.resize(e3, t3);
          }
          clear() {
            if (0 !== this.buffer.ybase || 0 !== this.buffer.y) {
              this.buffer.lines.set(0, this.buffer.lines.get(this.buffer.ybase + this.buffer.y)), this.buffer.lines.length = 1, this.buffer.ydisp = 0, this.buffer.ybase = 0, this.buffer.y = 0;
              for (let e3 = 1; e3 < this.rows; e3++) this.buffer.lines.push(this.buffer.getBlankLine(i2.DEFAULT_ATTR_DATA));
              this._onScroll.fire({ position: this.buffer.ydisp });
            }
          }
          reset() {
            this.options.rows = this.rows, this.options.cols = this.cols, this._setup(), super.reset();
          }
        }
        t2.Terminal = o;
      }, 3058: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.Permutation = t2.CallbackIterable = t2.ArrayQueue = t2.booleanComparator = t2.numberComparator = t2.CompareResult = void 0, t2.tail = function(e3, t3 = 0) {
          return e3[e3.length - (1 + t3)];
        }, t2.tail2 = function(e3) {
          if (0 === e3.length) throw new Error("Invalid tail call");
          return [e3.slice(0, e3.length - 1), e3[e3.length - 1]];
        }, t2.equals = function(e3, t3, s3 = (e4, t4) => e4 === t4) {
          if (e3 === t3) return true;
          if (!e3 || !t3) return false;
          if (e3.length !== t3.length) return false;
          for (let i3 = 0, r3 = e3.length; i3 < r3; i3++) if (!s3(e3[i3], t3[i3])) return false;
          return true;
        }, t2.removeFastWithoutKeepingOrder = function(e3, t3) {
          const s3 = e3.length - 1;
          t3 < s3 && (e3[t3] = e3[s3]), e3.pop();
        }, t2.binarySearch = function(e3, t3, s3) {
          return n2(e3.length, ((i3) => s3(e3[i3], t3)));
        }, t2.binarySearch2 = n2, t2.quickSelect = function e3(t3, s3, i3) {
          if ((t3 |= 0) >= s3.length) throw new TypeError("invalid index");
          const r3 = s3[Math.floor(s3.length * Math.random())], n3 = [], o2 = [], a2 = [];
          for (const e4 of s3) {
            const t4 = i3(e4, r3);
            t4 < 0 ? n3.push(e4) : t4 > 0 ? o2.push(e4) : a2.push(e4);
          }
          return t3 < n3.length ? e3(t3, n3, i3) : t3 < n3.length + a2.length ? a2[0] : e3(t3 - (n3.length + a2.length), o2, i3);
        }, t2.groupBy = function(e3, t3) {
          const s3 = [];
          let i3;
          for (const r3 of e3.slice(0).sort(t3)) i3 && 0 === t3(i3[0], r3) ? i3.push(r3) : (i3 = [r3], s3.push(i3));
          return s3;
        }, t2.groupAdjacentBy = function* (e3, t3) {
          let s3, i3;
          for (const r3 of e3) void 0 !== i3 && t3(i3, r3) ? s3.push(r3) : (s3 && (yield s3), s3 = [r3]), i3 = r3;
          s3 && (yield s3);
        }, t2.forEachAdjacent = function(e3, t3) {
          for (let s3 = 0; s3 <= e3.length; s3++) t3(0 === s3 ? void 0 : e3[s3 - 1], s3 === e3.length ? void 0 : e3[s3]);
        }, t2.forEachWithNeighbors = function(e3, t3) {
          for (let s3 = 0; s3 < e3.length; s3++) t3(0 === s3 ? void 0 : e3[s3 - 1], e3[s3], s3 + 1 === e3.length ? void 0 : e3[s3 + 1]);
        }, t2.sortedDiff = o, t2.delta = function(e3, t3, s3) {
          const i3 = o(e3, t3, s3), r3 = [], n3 = [];
          for (const t4 of i3) r3.push(...e3.slice(t4.start, t4.start + t4.deleteCount)), n3.push(...t4.toInsert);
          return { removed: r3, added: n3 };
        }, t2.top = function(e3, t3, s3) {
          if (0 === s3) return [];
          const i3 = e3.slice(0, s3).sort(t3);
          return a(e3, t3, i3, s3, e3.length), i3;
        }, t2.topAsync = function(e3, t3, s3, r3, n3) {
          return 0 === s3 ? Promise.resolve([]) : new Promise(((o2, h2) => {
            (async () => {
              const o3 = e3.length, h3 = e3.slice(0, s3).sort(t3);
              for (let c2 = s3, l2 = Math.min(s3 + r3, o3); c2 < o3; c2 = l2, l2 = Math.min(l2 + r3, o3)) {
                if (c2 > s3 && await new Promise(((e4) => setTimeout(e4))), n3 && n3.isCancellationRequested) throw new i2.CancellationError();
                a(e3, t3, h3, c2, l2);
              }
              return h3;
            })().then(o2, h2);
          }));
        }, t2.coalesce = function(e3) {
          return e3.filter(((e4) => !!e4));
        }, t2.coalesceInPlace = function(e3) {
          let t3 = 0;
          for (let s3 = 0; s3 < e3.length; s3++) e3[s3] && (e3[t3] = e3[s3], t3 += 1);
          e3.length = t3;
        }, t2.move = function(e3, t3, s3) {
          e3.splice(s3, 0, e3.splice(t3, 1)[0]);
        }, t2.isFalsyOrEmpty = function(e3) {
          return !Array.isArray(e3) || 0 === e3.length;
        }, t2.isNonEmptyArray = function(e3) {
          return Array.isArray(e3) && e3.length > 0;
        }, t2.distinct = function(e3, t3 = (e4) => e4) {
          const s3 = /* @__PURE__ */ new Set();
          return e3.filter(((e4) => {
            const i3 = t3(e4);
            return !s3.has(i3) && (s3.add(i3), true);
          }));
        }, t2.uniqueFilter = function(e3) {
          const t3 = /* @__PURE__ */ new Set();
          return (s3) => {
            const i3 = e3(s3);
            return !t3.has(i3) && (t3.add(i3), true);
          };
        }, t2.firstOrDefault = function(e3, t3) {
          return e3.length > 0 ? e3[0] : t3;
        }, t2.lastOrDefault = function(e3, t3) {
          return e3.length > 0 ? e3[e3.length - 1] : t3;
        }, t2.commonPrefixLength = function(e3, t3, s3 = (e4, t4) => e4 === t4) {
          let i3 = 0;
          for (let r3 = 0, n3 = Math.min(e3.length, t3.length); r3 < n3 && s3(e3[r3], t3[r3]); r3++) i3++;
          return i3;
        }, t2.range = function(e3, t3) {
          let s3 = "number" == typeof t3 ? e3 : 0;
          "number" == typeof t3 ? s3 = e3 : (s3 = 0, t3 = e3);
          const i3 = [];
          if (s3 <= t3) for (let e4 = s3; e4 < t3; e4++) i3.push(e4);
          else for (let e4 = s3; e4 > t3; e4--) i3.push(e4);
          return i3;
        }, t2.index = function(e3, t3, s3) {
          return e3.reduce(((e4, i3) => (e4[t3(i3)] = s3 ? s3(i3) : i3, e4)), /* @__PURE__ */ Object.create(null));
        }, t2.insert = function(e3, t3) {
          return e3.push(t3), () => h(e3, t3);
        }, t2.remove = h, t2.arrayInsert = function(e3, t3, s3) {
          const i3 = e3.slice(0, t3), r3 = e3.slice(t3);
          return i3.concat(s3, r3);
        }, t2.shuffle = function(e3, t3) {
          let s3;
          if ("number" == typeof t3) {
            let e4 = t3;
            s3 = () => {
              const t4 = 179426549 * Math.sin(e4++);
              return t4 - Math.floor(t4);
            };
          } else s3 = Math.random;
          for (let t4 = e3.length - 1; t4 > 0; t4 -= 1) {
            const i3 = Math.floor(s3() * (t4 + 1)), r3 = e3[t4];
            e3[t4] = e3[i3], e3[i3] = r3;
          }
        }, t2.pushToStart = function(e3, t3) {
          const s3 = e3.indexOf(t3);
          s3 > -1 && (e3.splice(s3, 1), e3.unshift(t3));
        }, t2.pushToEnd = function(e3, t3) {
          const s3 = e3.indexOf(t3);
          s3 > -1 && (e3.splice(s3, 1), e3.push(t3));
        }, t2.pushMany = function(e3, t3) {
          for (const s3 of t3) e3.push(s3);
        }, t2.mapArrayOrNot = function(e3, t3) {
          return Array.isArray(e3) ? e3.map(t3) : t3(e3);
        }, t2.asArray = function(e3) {
          return Array.isArray(e3) ? e3 : [e3];
        }, t2.getRandomElement = function(e3) {
          return e3[Math.floor(Math.random() * e3.length)];
        }, t2.insertInto = c, t2.splice = function(e3, t3, s3, i3) {
          const r3 = l(e3, t3);
          let n3 = e3.splice(r3, s3);
          return void 0 === n3 && (n3 = []), c(e3, r3, i3), n3;
        }, t2.compareBy = function(e3, t3) {
          return (s3, i3) => t3(e3(s3), e3(i3));
        }, t2.tieBreakComparators = function(...e3) {
          return (t3, s3) => {
            for (const i3 of e3) {
              const e4 = i3(t3, s3);
              if (!u.isNeitherLessOrGreaterThan(e4)) return e4;
            }
            return u.neitherLessOrGreaterThan;
          };
        }, t2.reverseOrder = function(e3) {
          return (t3, s3) => -e3(t3, s3);
        };
        const i2 = s2(9807), r2 = s2(8297);
        function n2(e3, t3) {
          let s3 = 0, i3 = e3 - 1;
          for (; s3 <= i3; ) {
            const e4 = (s3 + i3) / 2 | 0, r3 = t3(e4);
            if (r3 < 0) s3 = e4 + 1;
            else {
              if (!(r3 > 0)) return e4;
              i3 = e4 - 1;
            }
          }
          return -(s3 + 1);
        }
        function o(e3, t3, s3) {
          const i3 = [];
          function r3(e4, t4, s4) {
            if (0 === t4 && 0 === s4.length) return;
            const r4 = i3[i3.length - 1];
            r4 && r4.start + r4.deleteCount === e4 ? (r4.deleteCount += t4, r4.toInsert.push(...s4)) : i3.push({ start: e4, deleteCount: t4, toInsert: s4 });
          }
          let n3 = 0, o2 = 0;
          for (; ; ) {
            if (n3 === e3.length) {
              r3(n3, 0, t3.slice(o2));
              break;
            }
            if (o2 === t3.length) {
              r3(n3, e3.length - n3, []);
              break;
            }
            const i4 = e3[n3], a2 = t3[o2], h2 = s3(i4, a2);
            0 === h2 ? (n3 += 1, o2 += 1) : h2 < 0 ? (r3(n3, 1, []), n3 += 1) : h2 > 0 && (r3(n3, 0, [a2]), o2 += 1);
          }
          return i3;
        }
        function a(e3, t3, s3, i3, n3) {
          for (const o2 = s3.length; i3 < n3; i3++) {
            const n4 = e3[i3];
            if (t3(n4, s3[o2 - 1]) < 0) {
              s3.pop();
              const e4 = (0, r2.findFirstIdxMonotonousOrArrLen)(s3, ((e5) => t3(n4, e5) < 0));
              s3.splice(e4, 0, n4);
            }
          }
        }
        function h(e3, t3) {
          const s3 = e3.indexOf(t3);
          if (s3 > -1) return e3.splice(s3, 1), t3;
        }
        function c(e3, t3, s3) {
          const i3 = l(e3, t3), r3 = e3.length, n3 = s3.length;
          e3.length = r3 + n3;
          for (let t4 = r3 - 1; t4 >= i3; t4--) e3[t4 + n3] = e3[t4];
          for (let t4 = 0; t4 < n3; t4++) e3[t4 + i3] = s3[t4];
        }
        function l(e3, t3) {
          return t3 < 0 ? Math.max(t3 + e3.length, 0) : Math.min(t3, e3.length);
        }
        var u;
        !(function(e3) {
          e3.isLessThan = function(e4) {
            return e4 < 0;
          }, e3.isLessThanOrEqual = function(e4) {
            return e4 <= 0;
          }, e3.isGreaterThan = function(e4) {
            return e4 > 0;
          }, e3.isNeitherLessOrGreaterThan = function(e4) {
            return 0 === e4;
          }, e3.greaterThan = 1, e3.lessThan = -1, e3.neitherLessOrGreaterThan = 0;
        })(u || (t2.CompareResult = u = {})), t2.numberComparator = (e3, t3) => e3 - t3, t2.booleanComparator = (e3, s3) => (0, t2.numberComparator)(e3 ? 1 : 0, s3 ? 1 : 0), t2.ArrayQueue = class {
          constructor(e3) {
            this.items = e3, this.firstIdx = 0, this.lastIdx = this.items.length - 1;
          }
          get length() {
            return this.lastIdx - this.firstIdx + 1;
          }
          takeWhile(e3) {
            let t3 = this.firstIdx;
            for (; t3 < this.items.length && e3(this.items[t3]); ) t3++;
            const s3 = t3 === this.firstIdx ? null : this.items.slice(this.firstIdx, t3);
            return this.firstIdx = t3, s3;
          }
          takeFromEndWhile(e3) {
            let t3 = this.lastIdx;
            for (; t3 >= 0 && e3(this.items[t3]); ) t3--;
            const s3 = t3 === this.lastIdx ? null : this.items.slice(t3 + 1, this.lastIdx + 1);
            return this.lastIdx = t3, s3;
          }
          peek() {
            if (0 !== this.length) return this.items[this.firstIdx];
          }
          peekLast() {
            if (0 !== this.length) return this.items[this.lastIdx];
          }
          dequeue() {
            const e3 = this.items[this.firstIdx];
            return this.firstIdx++, e3;
          }
          removeLast() {
            const e3 = this.items[this.lastIdx];
            return this.lastIdx--, e3;
          }
          takeCount(e3) {
            const t3 = this.items.slice(this.firstIdx, this.firstIdx + e3);
            return this.firstIdx += e3, t3;
          }
        };
        class d {
          static {
            this.empty = new d(((e3) => {
            }));
          }
          constructor(e3) {
            this.iterate = e3;
          }
          forEach(e3) {
            this.iterate(((t3) => (e3(t3), true)));
          }
          toArray() {
            const e3 = [];
            return this.iterate(((t3) => (e3.push(t3), true))), e3;
          }
          filter(e3) {
            return new d(((t3) => this.iterate(((s3) => !e3(s3) || t3(s3)))));
          }
          map(e3) {
            return new d(((t3) => this.iterate(((s3) => t3(e3(s3))))));
          }
          some(e3) {
            let t3 = false;
            return this.iterate(((s3) => (t3 = e3(s3), !t3))), t3;
          }
          findFirst(e3) {
            let t3;
            return this.iterate(((s3) => !e3(s3) || (t3 = s3, false))), t3;
          }
          findLast(e3) {
            let t3;
            return this.iterate(((s3) => (e3(s3) && (t3 = s3), true))), t3;
          }
          findLastMaxBy(e3) {
            let t3, s3 = true;
            return this.iterate(((i3) => ((s3 || u.isGreaterThan(e3(i3, t3))) && (s3 = false, t3 = i3), true))), t3;
          }
        }
        t2.CallbackIterable = d;
        class f {
          constructor(e3) {
            this._indexMap = e3;
          }
          static createSortPermutation(e3, t3) {
            const s3 = Array.from(e3.keys()).sort(((s4, i3) => t3(e3[s4], e3[i3])));
            return new f(s3);
          }
          apply(e3) {
            return e3.map(((t3, s3) => e3[this._indexMap[s3]]));
          }
          inverse() {
            const e3 = this._indexMap.slice();
            for (let t3 = 0; t3 < this._indexMap.length; t3++) e3[this._indexMap[t3]] = t3;
            return new f(e3);
          }
        }
        t2.Permutation = f;
      }, 8297: (e2, t2) => {
        function s2(e3, t3, s3 = e3.length - 1) {
          for (let i3 = s3; i3 >= 0; i3--) if (t3(e3[i3])) return i3;
          return -1;
        }
        function i2(e3, t3, s3 = 0, i3 = e3.length) {
          let r3 = s3, n3 = i3;
          for (; r3 < n3; ) {
            const s4 = Math.floor((r3 + n3) / 2);
            t3(e3[s4]) ? r3 = s4 + 1 : n3 = s4;
          }
          return r3 - 1;
        }
        function r2(e3, t3, s3 = 0, i3 = e3.length) {
          let r3 = s3, n3 = i3;
          for (; r3 < n3; ) {
            const s4 = Math.floor((r3 + n3) / 2);
            t3(e3[s4]) ? n3 = s4 : r3 = s4 + 1;
          }
          return r3;
        }
        Object.defineProperty(t2, "__esModule", { value: true }), t2.MonotonousArray = void 0, t2.findLast = function(e3, t3) {
          const i3 = s2(e3, t3);
          if (-1 !== i3) return e3[i3];
        }, t2.findLastIdx = s2, t2.findLastMonotonous = function(e3, t3) {
          const s3 = i2(e3, t3);
          return -1 === s3 ? void 0 : e3[s3];
        }, t2.findLastIdxMonotonous = i2, t2.findFirstMonotonous = function(e3, t3) {
          const s3 = r2(e3, t3);
          return s3 === e3.length ? void 0 : e3[s3];
        }, t2.findFirstIdxMonotonousOrArrLen = r2, t2.findFirstIdxMonotonous = function(e3, t3, s3 = 0, i3 = e3.length) {
          const n3 = r2(e3, t3, s3, i3);
          return n3 === e3.length ? -1 : n3;
        }, t2.findFirstMax = o, t2.findLastMax = function(e3, t3) {
          if (0 === e3.length) return;
          let s3 = e3[0];
          for (let i3 = 1; i3 < e3.length; i3++) {
            const r3 = e3[i3];
            t3(r3, s3) >= 0 && (s3 = r3);
          }
          return s3;
        }, t2.findFirstMin = function(e3, t3) {
          return o(e3, ((e4, s3) => -t3(e4, s3)));
        }, t2.findMaxIdx = function(e3, t3) {
          if (0 === e3.length) return -1;
          let s3 = 0;
          for (let i3 = 1; i3 < e3.length; i3++) t3(e3[i3], e3[s3]) > 0 && (s3 = i3);
          return s3;
        }, t2.mapFindFirst = function(e3, t3) {
          for (const s3 of e3) {
            const e4 = t3(s3);
            if (void 0 !== e4) return e4;
          }
        };
        class n2 {
          static {
            this.assertInvariants = false;
          }
          constructor(e3) {
            this._array = e3, this._findLastMonotonousLastIdx = 0;
          }
          findLastMonotonous(e3) {
            if (n2.assertInvariants) {
              if (this._prevFindLastPredicate) {
                for (const t4 of this._array) if (this._prevFindLastPredicate(t4) && !e3(t4)) throw new Error("MonotonousArray: current predicate must be weaker than (or equal to) the previous predicate.");
              }
              this._prevFindLastPredicate = e3;
            }
            const t3 = i2(this._array, e3, this._findLastMonotonousLastIdx);
            return this._findLastMonotonousLastIdx = t3 + 1, -1 === t3 ? void 0 : this._array[t3];
          }
        }
        function o(e3, t3) {
          if (0 === e3.length) return;
          let s3 = e3[0];
          for (let i3 = 1; i3 < e3.length; i3++) {
            const r3 = e3[i3];
            t3(r3, s3) > 0 && (s3 = r3);
          }
          return s3;
        }
        t2.MonotonousArray = n2;
      }, 9087: (e2, t2) => {
        var s2;
        Object.defineProperty(t2, "__esModule", { value: true }), t2.SetWithKey = void 0, t2.groupBy = function(e3, t3) {
          const s3 = /* @__PURE__ */ Object.create(null);
          for (const i3 of e3) {
            const e4 = t3(i3);
            let r2 = s3[e4];
            r2 || (r2 = s3[e4] = []), r2.push(i3);
          }
          return s3;
        }, t2.diffSets = function(e3, t3) {
          const s3 = [], i3 = [];
          for (const i4 of e3) t3.has(i4) || s3.push(i4);
          for (const s4 of t3) e3.has(s4) || i3.push(s4);
          return { removed: s3, added: i3 };
        }, t2.diffMaps = function(e3, t3) {
          const s3 = [], i3 = [];
          for (const [i4, r2] of e3) t3.has(i4) || s3.push(r2);
          for (const [s4, r2] of t3) e3.has(s4) || i3.push(r2);
          return { removed: s3, added: i3 };
        }, t2.intersection = function(e3, t3) {
          const s3 = /* @__PURE__ */ new Set();
          for (const i3 of t3) e3.has(i3) && s3.add(i3);
          return s3;
        };
        class i2 {
          static {
            s2 = Symbol.toStringTag;
          }
          constructor(e3, t3) {
            this.toKey = t3, this._map = /* @__PURE__ */ new Map(), this[s2] = "SetWithKey";
            for (const t4 of e3) this.add(t4);
          }
          get size() {
            return this._map.size;
          }
          add(e3) {
            const t3 = this.toKey(e3);
            return this._map.set(t3, e3), this;
          }
          delete(e3) {
            return this._map.delete(this.toKey(e3));
          }
          has(e3) {
            return this._map.has(this.toKey(e3));
          }
          *entries() {
            for (const e3 of this._map.values()) yield [e3, e3];
          }
          keys() {
            return this.values();
          }
          *values() {
            for (const e3 of this._map.values()) yield e3;
          }
          clear() {
            this._map.clear();
          }
          forEach(e3, t3) {
            this._map.forEach(((s3) => e3.call(t3, s3, s3, this)));
          }
          [Symbol.iterator]() {
            return this.values();
          }
        }
        t2.SetWithKey = i2;
      }, 9807: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.BugIndicatingError = t2.ErrorNoTelemetry = t2.ExpectedError = t2.NotSupportedError = t2.NotImplementedError = t2.ReadonlyError = t2.CancellationError = t2.errorHandler = t2.ErrorHandler = void 0, t2.setUnexpectedErrorHandler = function(e3) {
          t2.errorHandler.setUnexpectedErrorHandler(e3);
        }, t2.isSigPipeError = function(e3) {
          if (!e3 || "object" != typeof e3) return false;
          const t3 = e3;
          return "EPIPE" === t3.code && "WRITE" === t3.syscall?.toUpperCase();
        }, t2.onUnexpectedError = function(e3) {
          r2(e3) || t2.errorHandler.onUnexpectedError(e3);
        }, t2.onUnexpectedExternalError = function(e3) {
          r2(e3) || t2.errorHandler.onUnexpectedExternalError(e3);
        }, t2.transformErrorForSerialization = function(e3) {
          if (e3 instanceof Error) {
            const { name: t3, message: s3 } = e3;
            return { $isError: true, name: t3, message: s3, stack: e3.stacktrace || e3.stack, noTelemetry: l.isErrorNoTelemetry(e3) };
          }
          return e3;
        }, t2.transformErrorFromSerialization = function(e3) {
          let t3;
          return e3.noTelemetry ? t3 = new l() : (t3 = new Error(), t3.name = e3.name), t3.message = e3.message, t3.stack = e3.stack, t3;
        }, t2.isCancellationError = r2, t2.canceled = function() {
          const e3 = new Error(i2);
          return e3.name = e3.message, e3;
        }, t2.illegalArgument = function(e3) {
          return e3 ? new Error(`Illegal argument: ${e3}`) : new Error("Illegal argument");
        }, t2.illegalState = function(e3) {
          return e3 ? new Error(`Illegal state: ${e3}`) : new Error("Illegal state");
        }, t2.getErrorMessage = function(e3) {
          return e3 ? e3.message ? e3.message : e3.stack ? e3.stack.split("\n")[0] : String(e3) : "Error";
        };
        class s2 {
          constructor() {
            this.listeners = [], this.unexpectedErrorHandler = function(e3) {
              setTimeout((() => {
                if (e3.stack) {
                  if (l.isErrorNoTelemetry(e3)) throw new l(e3.message + "\n\n" + e3.stack);
                  throw new Error(e3.message + "\n\n" + e3.stack);
                }
                throw e3;
              }), 0);
            };
          }
          addListener(e3) {
            return this.listeners.push(e3), () => {
              this._removeListener(e3);
            };
          }
          emit(e3) {
            this.listeners.forEach(((t3) => {
              t3(e3);
            }));
          }
          _removeListener(e3) {
            this.listeners.splice(this.listeners.indexOf(e3), 1);
          }
          setUnexpectedErrorHandler(e3) {
            this.unexpectedErrorHandler = e3;
          }
          getUnexpectedErrorHandler() {
            return this.unexpectedErrorHandler;
          }
          onUnexpectedError(e3) {
            this.unexpectedErrorHandler(e3), this.emit(e3);
          }
          onUnexpectedExternalError(e3) {
            this.unexpectedErrorHandler(e3);
          }
        }
        t2.ErrorHandler = s2, t2.errorHandler = new s2();
        const i2 = "Canceled";
        function r2(e3) {
          return e3 instanceof n2 || e3 instanceof Error && e3.name === i2 && e3.message === i2;
        }
        class n2 extends Error {
          constructor() {
            super(i2), this.name = this.message;
          }
        }
        t2.CancellationError = n2;
        class o extends TypeError {
          constructor(e3) {
            super(e3 ? `${e3} is read-only and cannot be changed` : "Cannot change read-only property");
          }
        }
        t2.ReadonlyError = o;
        class a extends Error {
          constructor(e3) {
            super("NotImplemented"), e3 && (this.message = e3);
          }
        }
        t2.NotImplementedError = a;
        class h extends Error {
          constructor(e3) {
            super("NotSupported"), e3 && (this.message = e3);
          }
        }
        t2.NotSupportedError = h;
        class c extends Error {
          constructor() {
            super(...arguments), this.isExpected = true;
          }
        }
        t2.ExpectedError = c;
        class l extends Error {
          constructor(e3) {
            super(e3), this.name = "CodeExpectedError";
          }
          static fromError(e3) {
            if (e3 instanceof l) return e3;
            const t3 = new l();
            return t3.message = e3.message, t3.stack = e3.stack, t3;
          }
          static isErrorNoTelemetry(e3) {
            return "CodeExpectedError" === e3.name;
          }
        }
        t2.ErrorNoTelemetry = l;
        class u extends Error {
          constructor(e3) {
            super(e3 || "An unexpected bug occurred."), Object.setPrototypeOf(this, u.prototype);
          }
        }
        t2.BugIndicatingError = u;
      }, 802: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.ValueWithChangeEvent = t2.Relay = t2.EventBufferer = t2.DynamicListEventMultiplexer = t2.EventMultiplexer = t2.MicrotaskEmitter = t2.DebounceEmitter = t2.PauseableEmitter = t2.AsyncEmitter = t2.createEventDeliveryQueue = t2.Emitter = t2.ListenerRefusalError = t2.ListenerLeakError = t2.EventProfiling = t2.Event = void 0, t2.setGlobalLeakWarningThreshold = function(e3) {
          const t3 = l;
          return l = e3, { dispose() {
            l = t3;
          } };
        };
        const i2 = s2(9807), r2 = s2(8841), n2 = s2(7150), o = s2(6317), a = s2(9725);
        var h;
        !(function(e3) {
          function t3(e4) {
            return (t4, s4 = null, i4) => {
              let r4, n3 = false;
              return r4 = e4(((e5) => {
                if (!n3) return r4 ? r4.dispose() : n3 = true, t4.call(s4, e5);
              }), null, i4), n3 && r4.dispose(), r4;
            };
          }
          function s3(e4, t4, s4) {
            return r3(((s5, i4 = null, r4) => e4(((e5) => s5.call(i4, t4(e5))), null, r4)), s4);
          }
          function i3(e4, t4, s4) {
            return r3(((s5, i4 = null, r4) => e4(((e5) => t4(e5) && s5.call(i4, e5)), null, r4)), s4);
          }
          function r3(e4, t4) {
            let s4;
            const i4 = new v({ onWillAddFirstListener() {
              s4 = e4(i4.fire, i4);
            }, onDidRemoveLastListener() {
              s4?.dispose();
            } });
            return t4?.add(i4), i4.event;
          }
          function o2(e4, t4, s4 = 100, i4 = false, r4 = false, n3, o3) {
            let a3, h3, c3, l2, u2 = 0;
            const d2 = new v({ leakWarningThreshold: n3, onWillAddFirstListener() {
              a3 = e4(((e5) => {
                u2++, h3 = t4(h3, e5), i4 && !c3 && (d2.fire(h3), h3 = void 0), l2 = () => {
                  const e6 = h3;
                  h3 = void 0, c3 = void 0, (!i4 || u2 > 1) && d2.fire(e6), u2 = 0;
                }, "number" == typeof s4 ? (clearTimeout(c3), c3 = setTimeout(l2, s4)) : void 0 === c3 && (c3 = 0, queueMicrotask(l2));
              }));
            }, onWillRemoveListener() {
              r4 && u2 > 0 && l2?.();
            }, onDidRemoveLastListener() {
              l2 = void 0, a3.dispose();
            } });
            return o3?.add(d2), d2.event;
          }
          e3.None = () => n2.Disposable.None, e3.defer = function(e4, t4) {
            return o2(e4, (() => {
            }), 0, void 0, true, void 0, t4);
          }, e3.once = t3, e3.map = s3, e3.forEach = function(e4, t4, s4) {
            return r3(((s5, i4 = null, r4) => e4(((e5) => {
              t4(e5), s5.call(i4, e5);
            }), null, r4)), s4);
          }, e3.filter = i3, e3.signal = function(e4) {
            return e4;
          }, e3.any = function(...e4) {
            return (t4, s4 = null, i4) => {
              return r4 = (0, n2.combinedDisposable)(...e4.map(((e5) => e5(((e6) => t4.call(s4, e6)))))), (o3 = i4) instanceof Array ? o3.push(r4) : o3 && o3.add(r4), r4;
              var r4, o3;
            };
          }, e3.reduce = function(e4, t4, i4, r4) {
            let n3 = i4;
            return s3(e4, ((e5) => (n3 = t4(n3, e5), n3)), r4);
          }, e3.debounce = o2, e3.accumulate = function(t4, s4 = 0, i4) {
            return e3.debounce(t4, ((e4, t5) => e4 ? (e4.push(t5), e4) : [t5]), s4, void 0, true, void 0, i4);
          }, e3.latch = function(e4, t4 = (e5, t5) => e5 === t5, s4) {
            let r4, n3 = true;
            return i3(e4, ((e5) => {
              const s5 = n3 || !t4(e5, r4);
              return n3 = false, r4 = e5, s5;
            }), s4);
          }, e3.split = function(t4, s4, i4) {
            return [e3.filter(t4, s4, i4), e3.filter(t4, ((e4) => !s4(e4)), i4)];
          }, e3.buffer = function(e4, t4 = false, s4 = [], i4) {
            let r4 = s4.slice(), n3 = e4(((e5) => {
              r4 ? r4.push(e5) : a3.fire(e5);
            }));
            i4 && i4.add(n3);
            const o3 = () => {
              r4?.forEach(((e5) => a3.fire(e5))), r4 = null;
            }, a3 = new v({ onWillAddFirstListener() {
              n3 || (n3 = e4(((e5) => a3.fire(e5))), i4 && i4.add(n3));
            }, onDidAddFirstListener() {
              r4 && (t4 ? setTimeout(o3) : o3());
            }, onDidRemoveLastListener() {
              n3 && n3.dispose(), n3 = null;
            } });
            return i4 && i4.add(a3), a3.event;
          }, e3.chain = function(e4, t4) {
            return (s4, i4, r4) => {
              const n3 = t4(new h2());
              return e4((function(e5) {
                const t5 = n3.evaluate(e5);
                t5 !== a2 && s4.call(i4, t5);
              }), void 0, r4);
            };
          };
          const a2 = /* @__PURE__ */ Symbol("HaltChainable");
          class h2 {
            constructor() {
              this.steps = [];
            }
            map(e4) {
              return this.steps.push(e4), this;
            }
            forEach(e4) {
              return this.steps.push(((t4) => (e4(t4), t4))), this;
            }
            filter(e4) {
              return this.steps.push(((t4) => e4(t4) ? t4 : a2)), this;
            }
            reduce(e4, t4) {
              let s4 = t4;
              return this.steps.push(((t5) => (s4 = e4(s4, t5), s4))), this;
            }
            latch(e4 = (e5, t4) => e5 === t4) {
              let t4, s4 = true;
              return this.steps.push(((i4) => {
                const r4 = s4 || !e4(i4, t4);
                return s4 = false, t4 = i4, r4 ? i4 : a2;
              })), this;
            }
            evaluate(e4) {
              for (const t4 of this.steps) if ((e4 = t4(e4)) === a2) break;
              return e4;
            }
          }
          e3.fromNodeEventEmitter = function(e4, t4, s4 = (e5) => e5) {
            const i4 = (...e5) => r4.fire(s4(...e5)), r4 = new v({ onWillAddFirstListener: () => e4.on(t4, i4), onDidRemoveLastListener: () => e4.removeListener(t4, i4) });
            return r4.event;
          }, e3.fromDOMEventEmitter = function(e4, t4, s4 = (e5) => e5) {
            const i4 = (...e5) => r4.fire(s4(...e5)), r4 = new v({ onWillAddFirstListener: () => e4.addEventListener(t4, i4), onDidRemoveLastListener: () => e4.removeEventListener(t4, i4) });
            return r4.event;
          }, e3.toPromise = function(e4) {
            return new Promise(((s4) => t3(e4)(s4)));
          }, e3.fromPromise = function(e4) {
            const t4 = new v();
            return e4.then(((e5) => {
              t4.fire(e5);
            }), (() => {
              t4.fire(void 0);
            })).finally((() => {
              t4.dispose();
            })), t4.event;
          }, e3.forward = function(e4, t4) {
            return e4(((e5) => t4.fire(e5)));
          }, e3.runAndSubscribe = function(e4, t4, s4) {
            return t4(s4), e4(((e5) => t4(e5)));
          };
          class c2 {
            constructor(e4, t4) {
              this._observable = e4, this._counter = 0, this._hasChanged = false;
              const s4 = { onWillAddFirstListener: () => {
                e4.addObserver(this);
              }, onDidRemoveLastListener: () => {
                e4.removeObserver(this);
              } };
              this.emitter = new v(s4), t4 && t4.add(this.emitter);
            }
            beginUpdate(e4) {
              this._counter++;
            }
            handlePossibleChange(e4) {
            }
            handleChange(e4, t4) {
              this._hasChanged = true;
            }
            endUpdate(e4) {
              this._counter--, 0 === this._counter && (this._observable.reportChanges(), this._hasChanged && (this._hasChanged = false, this.emitter.fire(this._observable.get())));
            }
          }
          e3.fromObservable = function(e4, t4) {
            return new c2(e4, t4).emitter.event;
          }, e3.fromObservableLight = function(e4) {
            return (t4, s4, i4) => {
              let r4 = 0, o3 = false;
              const a3 = { beginUpdate() {
                r4++;
              }, endUpdate() {
                r4--, 0 === r4 && (e4.reportChanges(), o3 && (o3 = false, t4.call(s4)));
              }, handlePossibleChange() {
              }, handleChange() {
                o3 = true;
              } };
              e4.addObserver(a3), e4.reportChanges();
              const h3 = { dispose() {
                e4.removeObserver(a3);
              } };
              return i4 instanceof n2.DisposableStore ? i4.add(h3) : Array.isArray(i4) && i4.push(h3), h3;
            };
          };
        })(h || (t2.Event = h = {}));
        class c {
          static {
            this.all = /* @__PURE__ */ new Set();
          }
          static {
            this._idPool = 0;
          }
          constructor(e3) {
            this.listenerCount = 0, this.invocationCount = 0, this.elapsedOverall = 0, this.durations = [], this.name = `${e3}_${c._idPool++}`, c.all.add(this);
          }
          start(e3) {
            this._stopWatch = new a.StopWatch(), this.listenerCount = e3;
          }
          stop() {
            if (this._stopWatch) {
              const e3 = this._stopWatch.elapsed();
              this.durations.push(e3), this.elapsedOverall += e3, this.invocationCount += 1, this._stopWatch = void 0;
            }
          }
        }
        t2.EventProfiling = c;
        let l = -1;
        class u {
          static {
            this._idPool = 1;
          }
          constructor(e3, t3, s3 = (u._idPool++).toString(16).padStart(3, "0")) {
            this._errorHandler = e3, this.threshold = t3, this.name = s3, this._warnCountdown = 0;
          }
          dispose() {
            this._stacks?.clear();
          }
          check(e3, t3) {
            const s3 = this.threshold;
            if (s3 <= 0 || t3 < s3) return;
            this._stacks || (this._stacks = /* @__PURE__ */ new Map());
            const i3 = this._stacks.get(e3.value) || 0;
            if (this._stacks.set(e3.value, i3 + 1), this._warnCountdown -= 1, this._warnCountdown <= 0) {
              this._warnCountdown = 0.5 * s3;
              const [e4, i4] = this.getMostFrequentStack(), r3 = `[${this.name}] potential listener LEAK detected, having ${t3} listeners already. MOST frequent listener (${i4}):`;
              console.warn(r3), console.warn(e4);
              const n3 = new f(r3, e4);
              this._errorHandler(n3);
            }
            return () => {
              const t4 = this._stacks.get(e3.value) || 0;
              this._stacks.set(e3.value, t4 - 1);
            };
          }
          getMostFrequentStack() {
            if (!this._stacks) return;
            let e3, t3 = 0;
            for (const [s3, i3] of this._stacks) (!e3 || t3 < i3) && (e3 = [s3, i3], t3 = i3);
            return e3;
          }
        }
        class d {
          static create() {
            const e3 = new Error();
            return new d(e3.stack ?? "");
          }
          constructor(e3) {
            this.value = e3;
          }
          print() {
            console.warn(this.value.split("\n").slice(2).join("\n"));
          }
        }
        class f extends Error {
          constructor(e3, t3) {
            super(e3), this.name = "ListenerLeakError", this.stack = t3;
          }
        }
        t2.ListenerLeakError = f;
        class _ extends Error {
          constructor(e3, t3) {
            super(e3), this.name = "ListenerRefusalError", this.stack = t3;
          }
        }
        t2.ListenerRefusalError = _;
        let p = 0;
        class g {
          constructor(e3) {
            this.value = e3, this.id = p++;
          }
        }
        class v {
          constructor(e3) {
            this._size = 0, this._options = e3, this._leakageMon = l > 0 || this._options?.leakWarningThreshold ? new u(e3?.onListenerError ?? i2.onUnexpectedError, this._options?.leakWarningThreshold ?? l) : void 0, this._perfMon = this._options?._profName ? new c(this._options._profName) : void 0, this._deliveryQueue = this._options?.deliveryQueue;
          }
          dispose() {
            this._disposed || (this._disposed = true, this._deliveryQueue?.current === this && this._deliveryQueue.reset(), this._listeners && (this._listeners = void 0, this._size = 0), this._options?.onDidRemoveLastListener?.(), this._leakageMon?.dispose());
          }
          get event() {
            return this._event ??= (e3, t3, s3) => {
              if (this._leakageMon && this._size > this._leakageMon.threshold ** 2) {
                const e4 = `[${this._leakageMon.name}] REFUSES to accept new listeners because it exceeded its threshold by far (${this._size} vs ${this._leakageMon.threshold})`;
                console.warn(e4);
                const t4 = this._leakageMon.getMostFrequentStack() ?? ["UNKNOWN stack", -1], s4 = new _(`${e4}. HINT: Stack shows most frequent listener (${t4[1]}-times)`, t4[0]);
                return (this._options?.onListenerError || i2.onUnexpectedError)(s4), n2.Disposable.None;
              }
              if (this._disposed) return n2.Disposable.None;
              t3 && (e3 = e3.bind(t3));
              const r3 = new g(e3);
              let o2;
              this._leakageMon && this._size >= Math.ceil(0.2 * this._leakageMon.threshold) && (r3.stack = d.create(), o2 = this._leakageMon.check(r3.stack, this._size + 1)), this._listeners ? this._listeners instanceof g ? (this._deliveryQueue ??= new m(), this._listeners = [this._listeners, r3]) : this._listeners.push(r3) : (this._options?.onWillAddFirstListener?.(this), this._listeners = r3, this._options?.onDidAddFirstListener?.(this)), this._size++;
              const a2 = (0, n2.toDisposable)((() => {
                o2?.(), this._removeListener(r3);
              }));
              return s3 instanceof n2.DisposableStore ? s3.add(a2) : Array.isArray(s3) && s3.push(a2), a2;
            }, this._event;
          }
          _removeListener(e3) {
            if (this._options?.onWillRemoveListener?.(this), !this._listeners) return;
            if (1 === this._size) return this._listeners = void 0, this._options?.onDidRemoveLastListener?.(this), void (this._size = 0);
            const t3 = this._listeners, s3 = t3.indexOf(e3);
            if (-1 === s3) throw console.log("disposed?", this._disposed), console.log("size?", this._size), console.log("arr?", JSON.stringify(this._listeners)), new Error("Attempted to dispose unknown listener");
            this._size--, t3[s3] = void 0;
            const i3 = this._deliveryQueue.current === this;
            if (2 * this._size <= t3.length) {
              let e4 = 0;
              for (let s4 = 0; s4 < t3.length; s4++) t3[s4] ? t3[e4++] = t3[s4] : i3 && (this._deliveryQueue.end--, e4 < this._deliveryQueue.i && this._deliveryQueue.i--);
              t3.length = e4;
            }
          }
          _deliver(e3, t3) {
            if (!e3) return;
            const s3 = this._options?.onListenerError || i2.onUnexpectedError;
            if (s3) try {
              e3.value(t3);
            } catch (e4) {
              s3(e4);
            }
            else e3.value(t3);
          }
          _deliverQueue(e3) {
            const t3 = e3.current._listeners;
            for (; e3.i < e3.end; ) this._deliver(t3[e3.i++], e3.value);
            e3.reset();
          }
          fire(e3) {
            if (this._deliveryQueue?.current && (this._deliverQueue(this._deliveryQueue), this._perfMon?.stop()), this._perfMon?.start(this._size), this._listeners) if (this._listeners instanceof g) this._deliver(this._listeners, e3);
            else {
              const t3 = this._deliveryQueue;
              t3.enqueue(this, e3, this._listeners.length), this._deliverQueue(t3);
            }
            this._perfMon?.stop();
          }
          hasListeners() {
            return this._size > 0;
          }
        }
        t2.Emitter = v, t2.createEventDeliveryQueue = () => new m();
        class m {
          constructor() {
            this.i = -1, this.end = 0;
          }
          enqueue(e3, t3, s3) {
            this.i = 0, this.end = s3, this.current = e3, this.value = t3;
          }
          reset() {
            this.i = this.end, this.current = void 0, this.value = void 0;
          }
        }
        t2.AsyncEmitter = class extends v {
          async fireAsync(e3, t3, s3) {
            if (this._listeners) for (this._asyncDeliveryQueue || (this._asyncDeliveryQueue = new o.LinkedList()), ((e4, t4) => {
              if (e4 instanceof g) t4(e4);
              else for (let s4 = 0; s4 < e4.length; s4++) {
                const i3 = e4[s4];
                i3 && t4(i3);
              }
            })(this._listeners, ((t4) => this._asyncDeliveryQueue.push([t4.value, e3]))); this._asyncDeliveryQueue.size > 0 && !t3.isCancellationRequested; ) {
              const [e4, r3] = this._asyncDeliveryQueue.shift(), n3 = [], o2 = { ...r3, token: t3, waitUntil: (t4) => {
                if (Object.isFrozen(n3)) throw new Error("waitUntil can NOT be called asynchronous");
                s3 && (t4 = s3(t4, e4)), n3.push(t4);
              } };
              try {
                e4(o2);
              } catch (e5) {
                (0, i2.onUnexpectedError)(e5);
                continue;
              }
              Object.freeze(n3), await Promise.allSettled(n3).then(((e5) => {
                for (const t4 of e5) "rejected" === t4.status && (0, i2.onUnexpectedError)(t4.reason);
              }));
            }
          }
        };
        class b extends v {
          get isPaused() {
            return 0 !== this._isPaused;
          }
          constructor(e3) {
            super(e3), this._isPaused = 0, this._eventQueue = new o.LinkedList(), this._mergeFn = e3?.merge;
          }
          pause() {
            this._isPaused++;
          }
          resume() {
            if (0 !== this._isPaused && 0 == --this._isPaused) if (this._mergeFn) {
              if (this._eventQueue.size > 0) {
                const e3 = Array.from(this._eventQueue);
                this._eventQueue.clear(), super.fire(this._mergeFn(e3));
              }
            } else for (; !this._isPaused && 0 !== this._eventQueue.size; ) super.fire(this._eventQueue.shift());
          }
          fire(e3) {
            this._size && (0 !== this._isPaused ? this._eventQueue.push(e3) : super.fire(e3));
          }
        }
        t2.PauseableEmitter = b, t2.DebounceEmitter = class extends b {
          constructor(e3) {
            super(e3), this._delay = e3.delay ?? 100;
          }
          fire(e3) {
            this._handle || (this.pause(), this._handle = setTimeout((() => {
              this._handle = void 0, this.resume();
            }), this._delay)), super.fire(e3);
          }
        }, t2.MicrotaskEmitter = class extends v {
          constructor(e3) {
            super(e3), this._queuedEvents = [], this._mergeFn = e3?.merge;
          }
          fire(e3) {
            this.hasListeners() && (this._queuedEvents.push(e3), 1 === this._queuedEvents.length && queueMicrotask((() => {
              this._mergeFn ? super.fire(this._mergeFn(this._queuedEvents)) : this._queuedEvents.forEach(((e4) => super.fire(e4))), this._queuedEvents = [];
            })));
          }
        };
        class S {
          constructor() {
            this.hasListeners = false, this.events = [], this.emitter = new v({ onWillAddFirstListener: () => this.onFirstListenerAdd(), onDidRemoveLastListener: () => this.onLastListenerRemove() });
          }
          get event() {
            return this.emitter.event;
          }
          add(e3) {
            const t3 = { event: e3, listener: null };
            return this.events.push(t3), this.hasListeners && this.hook(t3), (0, n2.toDisposable)((0, r2.createSingleCallFunction)((() => {
              this.hasListeners && this.unhook(t3);
              const e4 = this.events.indexOf(t3);
              this.events.splice(e4, 1);
            })));
          }
          onFirstListenerAdd() {
            this.hasListeners = true, this.events.forEach(((e3) => this.hook(e3)));
          }
          onLastListenerRemove() {
            this.hasListeners = false, this.events.forEach(((e3) => this.unhook(e3)));
          }
          hook(e3) {
            e3.listener = e3.event(((e4) => this.emitter.fire(e4)));
          }
          unhook(e3) {
            e3.listener?.dispose(), e3.listener = null;
          }
          dispose() {
            this.emitter.dispose();
            for (const e3 of this.events) e3.listener?.dispose();
            this.events = [];
          }
        }
        t2.EventMultiplexer = S, t2.DynamicListEventMultiplexer = class {
          constructor(e3, t3, s3, i3) {
            this._store = new n2.DisposableStore();
            const r3 = this._store.add(new S()), o2 = this._store.add(new n2.DisposableMap());
            function a2(e4) {
              o2.set(e4, r3.add(i3(e4)));
            }
            for (const t4 of e3) a2(t4);
            this._store.add(t3(((e4) => {
              a2(e4);
            }))), this._store.add(s3(((e4) => {
              o2.deleteAndDispose(e4);
            }))), this.event = r3.event;
          }
          dispose() {
            this._store.dispose();
          }
        }, t2.EventBufferer = class {
          constructor() {
            this.data = [];
          }
          wrapEvent(e3, t3, s3) {
            return (i3, r3, n3) => e3(((e4) => {
              const n4 = this.data[this.data.length - 1];
              if (!t3) return void (n4 ? n4.buffers.push((() => i3.call(r3, e4))) : i3.call(r3, e4));
              const o2 = n4;
              o2 ? (o2.items ??= [], o2.items.push(e4), 0 === o2.buffers.length && n4.buffers.push((() => {
                o2.reducedResult ??= s3 ? o2.items.reduce(t3, s3) : o2.items.reduce(t3), i3.call(r3, o2.reducedResult);
              }))) : i3.call(r3, t3(s3, e4));
            }), void 0, n3);
          }
          bufferEvents(e3) {
            const t3 = { buffers: new Array() };
            this.data.push(t3);
            const s3 = e3();
            return this.data.pop(), t3.buffers.forEach(((e4) => e4())), s3;
          }
        }, t2.Relay = class {
          constructor() {
            this.listening = false, this.inputEvent = h.None, this.inputEventListener = n2.Disposable.None, this.emitter = new v({ onDidAddFirstListener: () => {
              this.listening = true, this.inputEventListener = this.inputEvent(this.emitter.fire, this.emitter);
            }, onDidRemoveLastListener: () => {
              this.listening = false, this.inputEventListener.dispose();
            } }), this.event = this.emitter.event;
          }
          set input(e3) {
            this.inputEvent = e3, this.listening && (this.inputEventListener.dispose(), this.inputEventListener = e3(this.emitter.fire, this.emitter));
          }
          dispose() {
            this.inputEventListener.dispose(), this.emitter.dispose();
          }
        }, t2.ValueWithChangeEvent = class {
          static const(e3) {
            return new y(e3);
          }
          constructor(e3) {
            this._value = e3, this._onDidChange = new v(), this.onDidChange = this._onDidChange.event;
          }
          get value() {
            return this._value;
          }
          set value(e3) {
            e3 !== this._value && (this._value = e3, this._onDidChange.fire(void 0));
          }
        };
        class y {
          constructor(e3) {
            this.value = e3, this.onDidChange = h.None;
          }
        }
      }, 8841: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.createSingleCallFunction = function(e3, t3) {
          const s2 = this;
          let i2, r2 = false;
          return function() {
            if (r2) return i2;
            if (r2 = true, t3) try {
              i2 = e3.apply(s2, arguments);
            } finally {
              t3();
            }
            else i2 = e3.apply(s2, arguments);
            return i2;
          };
        };
      }, 4218: (e2, t2) => {
        var s2;
        Object.defineProperty(t2, "__esModule", { value: true }), t2.Iterable = void 0, (function(e3) {
          function t3(e4) {
            return e4 && "object" == typeof e4 && "function" == typeof e4[Symbol.iterator];
          }
          e3.is = t3;
          const s3 = Object.freeze([]);
          function* i2(e4) {
            yield e4;
          }
          e3.empty = function() {
            return s3;
          }, e3.single = i2, e3.wrap = function(e4) {
            return t3(e4) ? e4 : i2(e4);
          }, e3.from = function(e4) {
            return e4 || s3;
          }, e3.reverse = function* (e4) {
            for (let t4 = e4.length - 1; t4 >= 0; t4--) yield e4[t4];
          }, e3.isEmpty = function(e4) {
            return !e4 || true === e4[Symbol.iterator]().next().done;
          }, e3.first = function(e4) {
            return e4[Symbol.iterator]().next().value;
          }, e3.some = function(e4, t4) {
            let s4 = 0;
            for (const i3 of e4) if (t4(i3, s4++)) return true;
            return false;
          }, e3.find = function(e4, t4) {
            for (const s4 of e4) if (t4(s4)) return s4;
          }, e3.filter = function* (e4, t4) {
            for (const s4 of e4) t4(s4) && (yield s4);
          }, e3.map = function* (e4, t4) {
            let s4 = 0;
            for (const i3 of e4) yield t4(i3, s4++);
          }, e3.flatMap = function* (e4, t4) {
            let s4 = 0;
            for (const i3 of e4) yield* t4(i3, s4++);
          }, e3.concat = function* (...e4) {
            for (const t4 of e4) yield* t4;
          }, e3.reduce = function(e4, t4, s4) {
            let i3 = s4;
            for (const s5 of e4) i3 = t4(i3, s5);
            return i3;
          }, e3.slice = function* (e4, t4, s4 = e4.length) {
            for (t4 < 0 && (t4 += e4.length), s4 < 0 ? s4 += e4.length : s4 > e4.length && (s4 = e4.length); t4 < s4; t4++) yield e4[t4];
          }, e3.consume = function(t4, s4 = Number.POSITIVE_INFINITY) {
            const i3 = [];
            if (0 === s4) return [i3, t4];
            const r2 = t4[Symbol.iterator]();
            for (let t5 = 0; t5 < s4; t5++) {
              const t6 = r2.next();
              if (t6.done) return [i3, e3.empty()];
              i3.push(t6.value);
            }
            return [i3, { [Symbol.iterator]: () => r2 }];
          }, e3.asyncToArray = async function(e4) {
            const t4 = [];
            for await (const s4 of e4) t4.push(s4);
            return Promise.resolve(t4);
          };
        })(s2 || (t2.Iterable = s2 = {}));
      }, 7150: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.DisposableMap = t2.ImmortalReference = t2.AsyncReferenceCollection = t2.ReferenceCollection = t2.SafeDisposable = t2.RefCountedDisposable = t2.MandatoryMutableDisposable = t2.MutableDisposable = t2.Disposable = t2.DisposableStore = t2.DisposableTracker = void 0, t2.setDisposableTracker = function(e3) {
          h = e3;
        }, t2.trackDisposable = l, t2.markAsDisposed = u, t2.markAsSingleton = function(e3) {
          return h?.markAsSingleton(e3), e3;
        }, t2.isDisposable = f, t2.dispose = _, t2.disposeIfDisposable = function(e3) {
          for (const t3 of e3) f(t3) && t3.dispose();
          return [];
        }, t2.combinedDisposable = function(...e3) {
          const t3 = p((() => _(e3)));
          return (function(e4, t4) {
            if (h) for (const s3 of e4) h.setParent(s3, t4);
          })(e3, t3), t3;
        }, t2.toDisposable = p, t2.disposeOnReturn = function(e3) {
          const t3 = new g();
          try {
            e3(t3);
          } finally {
            t3.dispose();
          }
        };
        const i2 = s2(3058), r2 = s2(9087), n2 = s2(2608), o = s2(8841), a = s2(4218);
        let h = null;
        class c {
          constructor() {
            this.livingDisposables = /* @__PURE__ */ new Map();
          }
          static {
            this.idx = 0;
          }
          getDisposableData(e3) {
            let t3 = this.livingDisposables.get(e3);
            return t3 || (t3 = { parent: null, source: null, isSingleton: false, value: e3, idx: c.idx++ }, this.livingDisposables.set(e3, t3)), t3;
          }
          trackDisposable(e3) {
            const t3 = this.getDisposableData(e3);
            t3.source || (t3.source = new Error().stack);
          }
          setParent(e3, t3) {
            this.getDisposableData(e3).parent = t3;
          }
          markAsDisposed(e3) {
            this.livingDisposables.delete(e3);
          }
          markAsSingleton(e3) {
            this.getDisposableData(e3).isSingleton = true;
          }
          getRootParent(e3, t3) {
            const s3 = t3.get(e3);
            if (s3) return s3;
            const i3 = e3.parent ? this.getRootParent(this.getDisposableData(e3.parent), t3) : e3;
            return t3.set(e3, i3), i3;
          }
          getTrackedDisposables() {
            const e3 = /* @__PURE__ */ new Map();
            return [...this.livingDisposables.entries()].filter((([, t3]) => null !== t3.source && !this.getRootParent(t3, e3).isSingleton)).flatMap((([e4]) => e4));
          }
          computeLeakingDisposables(e3 = 10, t3) {
            let s3;
            if (t3) s3 = t3;
            else {
              const e4 = /* @__PURE__ */ new Map(), t4 = [...this.livingDisposables.values()].filter(((t5) => null !== t5.source && !this.getRootParent(t5, e4).isSingleton));
              if (0 === t4.length) return;
              const i3 = new Set(t4.map(((e5) => e5.value)));
              if (s3 = t4.filter(((e5) => !(e5.parent && i3.has(e5.parent)))), 0 === s3.length) throw new Error("There are cyclic diposable chains!");
            }
            if (!s3) return;
            function o2(e4) {
              const t4 = e4.source.split("\n").map(((e5) => e5.trim().replace("at ", ""))).filter(((e5) => "" !== e5));
              return (function(e5, t5) {
                for (; e5.length > 0 && t5.some(((t6) => "string" == typeof t6 ? t6 === e5[0] : e5[0].match(t6))); ) e5.shift();
              })(t4, ["Error", /^trackDisposable \(.*\)$/, /^DisposableTracker.trackDisposable \(.*\)$/]), t4.reverse();
            }
            const a2 = new n2.SetMap();
            for (const e4 of s3) {
              const t4 = o2(e4);
              for (let s4 = 0; s4 <= t4.length; s4++) a2.add(t4.slice(0, s4).join("\n"), e4);
            }
            s3.sort((0, i2.compareBy)(((e4) => e4.idx), i2.numberComparator));
            let h2 = "", c2 = 0;
            for (const t4 of s3.slice(0, e3)) {
              c2++;
              const e4 = o2(t4), i3 = [];
              for (let t5 = 0; t5 < e4.length; t5++) {
                let n3 = e4[t5];
                n3 = `(shared with ${a2.get(e4.slice(0, t5 + 1).join("\n")).size}/${s3.length} leaks) at ${n3}`;
                const h3 = a2.get(e4.slice(0, t5).join("\n")), c3 = (0, r2.groupBy)([...h3].map(((e5) => o2(e5)[t5])), ((e5) => e5));
                delete c3[e4[t5]];
                for (const [e5, t6] of Object.entries(c3)) i3.unshift(`    - stacktraces of ${t6.length} other leaks continue with ${e5}`);
                i3.unshift(n3);
              }
              h2 += `


==================== Leaking disposable ${c2}/${s3.length}: ${t4.value.constructor.name} ====================
${i3.join("\n")}
============================================================

`;
            }
            return s3.length > e3 && (h2 += `


... and ${s3.length - e3} more leaking disposables

`), { leaks: s3, details: h2 };
          }
        }
        function l(e3) {
          return h?.trackDisposable(e3), e3;
        }
        function u(e3) {
          h?.markAsDisposed(e3);
        }
        function d(e3, t3) {
          h?.setParent(e3, t3);
        }
        function f(e3) {
          return "object" == typeof e3 && null !== e3 && "function" == typeof e3.dispose && 0 === e3.dispose.length;
        }
        function _(e3) {
          if (a.Iterable.is(e3)) {
            const t3 = [];
            for (const s3 of e3) if (s3) try {
              s3.dispose();
            } catch (e4) {
              t3.push(e4);
            }
            if (1 === t3.length) throw t3[0];
            if (t3.length > 1) throw new AggregateError(t3, "Encountered errors while disposing of store");
            return Array.isArray(e3) ? [] : e3;
          }
          if (e3) return e3.dispose(), e3;
        }
        function p(e3) {
          const t3 = l({ dispose: (0, o.createSingleCallFunction)((() => {
            u(t3), e3();
          })) });
          return t3;
        }
        t2.DisposableTracker = c;
        class g {
          static {
            this.DISABLE_DISPOSED_WARNING = false;
          }
          constructor() {
            this._toDispose = /* @__PURE__ */ new Set(), this._isDisposed = false, l(this);
          }
          dispose() {
            this._isDisposed || (u(this), this._isDisposed = true, this.clear());
          }
          get isDisposed() {
            return this._isDisposed;
          }
          clear() {
            if (0 !== this._toDispose.size) try {
              _(this._toDispose);
            } finally {
              this._toDispose.clear();
            }
          }
          add(e3) {
            if (!e3) return e3;
            if (e3 === this) throw new Error("Cannot register a disposable on itself!");
            return d(e3, this), this._isDisposed ? g.DISABLE_DISPOSED_WARNING || console.warn(new Error("Trying to add a disposable to a DisposableStore that has already been disposed of. The added object will be leaked!").stack) : this._toDispose.add(e3), e3;
          }
          delete(e3) {
            if (e3) {
              if (e3 === this) throw new Error("Cannot dispose a disposable on itself!");
              this._toDispose.delete(e3), e3.dispose();
            }
          }
          deleteAndLeak(e3) {
            e3 && this._toDispose.has(e3) && (this._toDispose.delete(e3), d(e3, null));
          }
        }
        t2.DisposableStore = g;
        class v {
          static {
            this.None = Object.freeze({ dispose() {
            } });
          }
          constructor() {
            this._store = new g(), l(this), d(this._store, this);
          }
          dispose() {
            u(this), this._store.dispose();
          }
          _register(e3) {
            if (e3 === this) throw new Error("Cannot register a disposable on itself!");
            return this._store.add(e3);
          }
        }
        t2.Disposable = v;
        class m {
          constructor() {
            this._isDisposed = false, l(this);
          }
          get value() {
            return this._isDisposed ? void 0 : this._value;
          }
          set value(e3) {
            this._isDisposed || e3 === this._value || (this._value?.dispose(), e3 && d(e3, this), this._value = e3);
          }
          clear() {
            this.value = void 0;
          }
          dispose() {
            this._isDisposed = true, u(this), this._value?.dispose(), this._value = void 0;
          }
          clearAndLeak() {
            const e3 = this._value;
            return this._value = void 0, e3 && d(e3, null), e3;
          }
        }
        t2.MutableDisposable = m, t2.MandatoryMutableDisposable = class {
          constructor(e3) {
            this._disposable = new m(), this._isDisposed = false, this._disposable.value = e3;
          }
          get value() {
            return this._disposable.value;
          }
          set value(e3) {
            this._isDisposed || e3 === this._disposable.value || (this._disposable.value = e3);
          }
          dispose() {
            this._isDisposed = true, this._disposable.dispose();
          }
        }, t2.RefCountedDisposable = class {
          constructor(e3) {
            this._disposable = e3, this._counter = 1;
          }
          acquire() {
            return this._counter++, this;
          }
          release() {
            return 0 == --this._counter && this._disposable.dispose(), this;
          }
        }, t2.SafeDisposable = class {
          constructor() {
            this.dispose = () => {
            }, this.unset = () => {
            }, this.isset = () => false, l(this);
          }
          set(e3) {
            let t3 = e3;
            return this.unset = () => t3 = void 0, this.isset = () => void 0 !== t3, this.dispose = () => {
              t3 && (t3(), t3 = void 0, u(this));
            }, this;
          }
        }, t2.ReferenceCollection = class {
          constructor() {
            this.references = /* @__PURE__ */ new Map();
          }
          acquire(e3, ...t3) {
            let s3 = this.references.get(e3);
            s3 || (s3 = { counter: 0, object: this.createReferencedObject(e3, ...t3) }, this.references.set(e3, s3));
            const { object: i3 } = s3, r3 = (0, o.createSingleCallFunction)((() => {
              0 == --s3.counter && (this.destroyReferencedObject(e3, s3.object), this.references.delete(e3));
            }));
            return s3.counter++, { object: i3, dispose: r3 };
          }
        }, t2.AsyncReferenceCollection = class {
          constructor(e3) {
            this.referenceCollection = e3;
          }
          async acquire(e3, ...t3) {
            const s3 = this.referenceCollection.acquire(e3, ...t3);
            try {
              return { object: await s3.object, dispose: () => s3.dispose() };
            } catch (e4) {
              throw s3.dispose(), e4;
            }
          }
        }, t2.ImmortalReference = class {
          constructor(e3) {
            this.object = e3;
          }
          dispose() {
          }
        };
        class b {
          constructor() {
            this._store = /* @__PURE__ */ new Map(), this._isDisposed = false, l(this);
          }
          dispose() {
            u(this), this._isDisposed = true, this.clearAndDisposeAll();
          }
          clearAndDisposeAll() {
            if (this._store.size) try {
              _(this._store.values());
            } finally {
              this._store.clear();
            }
          }
          has(e3) {
            return this._store.has(e3);
          }
          get size() {
            return this._store.size;
          }
          get(e3) {
            return this._store.get(e3);
          }
          set(e3, t3, s3 = false) {
            this._isDisposed && console.warn(new Error("Trying to add a disposable to a DisposableMap that has already been disposed of. The added object will be leaked!").stack), s3 || this._store.get(e3)?.dispose(), this._store.set(e3, t3);
          }
          deleteAndDispose(e3) {
            this._store.get(e3)?.dispose(), this._store.delete(e3);
          }
          deleteAndLeak(e3) {
            const t3 = this._store.get(e3);
            return this._store.delete(e3), t3;
          }
          keys() {
            return this._store.keys();
          }
          values() {
            return this._store.values();
          }
          [Symbol.iterator]() {
            return this._store[Symbol.iterator]();
          }
        }
        t2.DisposableMap = b;
      }, 6317: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.LinkedList = void 0;
        class s2 {
          static {
            this.Undefined = new s2(void 0);
          }
          constructor(e3) {
            this.element = e3, this.next = s2.Undefined, this.prev = s2.Undefined;
          }
        }
        class i2 {
          constructor() {
            this._first = s2.Undefined, this._last = s2.Undefined, this._size = 0;
          }
          get size() {
            return this._size;
          }
          isEmpty() {
            return this._first === s2.Undefined;
          }
          clear() {
            let e3 = this._first;
            for (; e3 !== s2.Undefined; ) {
              const t3 = e3.next;
              e3.prev = s2.Undefined, e3.next = s2.Undefined, e3 = t3;
            }
            this._first = s2.Undefined, this._last = s2.Undefined, this._size = 0;
          }
          unshift(e3) {
            return this._insert(e3, false);
          }
          push(e3) {
            return this._insert(e3, true);
          }
          _insert(e3, t3) {
            const i3 = new s2(e3);
            if (this._first === s2.Undefined) this._first = i3, this._last = i3;
            else if (t3) {
              const e4 = this._last;
              this._last = i3, i3.prev = e4, e4.next = i3;
            } else {
              const e4 = this._first;
              this._first = i3, i3.next = e4, e4.prev = i3;
            }
            this._size += 1;
            let r2 = false;
            return () => {
              r2 || (r2 = true, this._remove(i3));
            };
          }
          shift() {
            if (this._first !== s2.Undefined) {
              const e3 = this._first.element;
              return this._remove(this._first), e3;
            }
          }
          pop() {
            if (this._last !== s2.Undefined) {
              const e3 = this._last.element;
              return this._remove(this._last), e3;
            }
          }
          _remove(e3) {
            if (e3.prev !== s2.Undefined && e3.next !== s2.Undefined) {
              const t3 = e3.prev;
              t3.next = e3.next, e3.next.prev = t3;
            } else e3.prev === s2.Undefined && e3.next === s2.Undefined ? (this._first = s2.Undefined, this._last = s2.Undefined) : e3.next === s2.Undefined ? (this._last = this._last.prev, this._last.next = s2.Undefined) : e3.prev === s2.Undefined && (this._first = this._first.next, this._first.prev = s2.Undefined);
            this._size -= 1;
          }
          *[Symbol.iterator]() {
            let e3 = this._first;
            for (; e3 !== s2.Undefined; ) yield e3.element, e3 = e3.next;
          }
        }
        t2.LinkedList = i2;
      }, 2608: (e2, t2) => {
        var s2;
        Object.defineProperty(t2, "__esModule", { value: true }), t2.SetMap = t2.BidirectionalMap = t2.CounterSet = t2.Touch = void 0, t2.getOrSet = function(e3, t3, s3) {
          let i2 = e3.get(t3);
          return void 0 === i2 && (i2 = s3, e3.set(t3, i2)), i2;
        }, t2.mapToString = function(e3) {
          const t3 = [];
          return e3.forEach(((e4, s3) => {
            t3.push(`${s3} => ${e4}`);
          })), `Map(${e3.size}) {${t3.join(", ")}}`;
        }, t2.setToString = function(e3) {
          const t3 = [];
          return e3.forEach(((e4) => {
            t3.push(e4);
          })), `Set(${e3.size}) {${t3.join(", ")}}`;
        }, t2.mapsStrictEqualIgnoreOrder = function(e3, t3) {
          if (e3 === t3) return true;
          if (e3.size !== t3.size) return false;
          for (const [s3, i2] of e3) if (!t3.has(s3) || t3.get(s3) !== i2) return false;
          for (const [s3] of t3) if (!e3.has(s3)) return false;
          return true;
        }, (function(e3) {
          e3[e3.None = 0] = "None", e3[e3.AsOld = 1] = "AsOld", e3[e3.AsNew = 2] = "AsNew";
        })(s2 || (t2.Touch = s2 = {})), t2.CounterSet = class {
          constructor() {
            this.map = /* @__PURE__ */ new Map();
          }
          add(e3) {
            return this.map.set(e3, (this.map.get(e3) || 0) + 1), this;
          }
          delete(e3) {
            let t3 = this.map.get(e3) || 0;
            return 0 !== t3 && (t3--, 0 === t3 ? this.map.delete(e3) : this.map.set(e3, t3), true);
          }
          has(e3) {
            return this.map.has(e3);
          }
        }, t2.BidirectionalMap = class {
          constructor(e3) {
            if (this._m1 = /* @__PURE__ */ new Map(), this._m2 = /* @__PURE__ */ new Map(), e3) for (const [t3, s3] of e3) this.set(t3, s3);
          }
          clear() {
            this._m1.clear(), this._m2.clear();
          }
          set(e3, t3) {
            this._m1.set(e3, t3), this._m2.set(t3, e3);
          }
          get(e3) {
            return this._m1.get(e3);
          }
          getKey(e3) {
            return this._m2.get(e3);
          }
          delete(e3) {
            const t3 = this._m1.get(e3);
            return void 0 !== t3 && (this._m1.delete(e3), this._m2.delete(t3), true);
          }
          forEach(e3, t3) {
            this._m1.forEach(((s3, i2) => {
              e3.call(t3, s3, i2, this);
            }));
          }
          keys() {
            return this._m1.keys();
          }
          values() {
            return this._m1.values();
          }
        }, t2.SetMap = class {
          constructor() {
            this.map = /* @__PURE__ */ new Map();
          }
          add(e3, t3) {
            let s3 = this.map.get(e3);
            s3 || (s3 = /* @__PURE__ */ new Set(), this.map.set(e3, s3)), s3.add(t3);
          }
          delete(e3, t3) {
            const s3 = this.map.get(e3);
            s3 && (s3.delete(t3), 0 === s3.size && this.map.delete(e3));
          }
          forEach(e3, t3) {
            const s3 = this.map.get(e3);
            s3 && s3.forEach(t3);
          }
          get(e3) {
            return this.map.get(e3) || /* @__PURE__ */ new Set();
          }
        };
      }, 9725: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.StopWatch = void 0;
        const s2 = globalThis.performance && "function" == typeof globalThis.performance.now;
        class i2 {
          static create(e3) {
            return new i2(e3);
          }
          constructor(e3) {
            this._now = s2 && false === e3 ? Date.now : globalThis.performance.now.bind(globalThis.performance), this._startTime = this._now(), this._stopTime = -1;
          }
          stop() {
            this._stopTime = this._now();
          }
          reset() {
            this._startTime = this._now(), this._stopTime = -1;
          }
          elapsed() {
            return -1 !== this._stopTime ? this._stopTime - this._startTime : this._now() - this._startTime;
          }
        }
        t2.StopWatch = i2;
      } }, t = {};
      function s(i2) {
        var r2 = t[i2];
        if (void 0 !== r2) return r2.exports;
        var n2 = t[i2] = { exports: {} };
        return e[i2].call(n2.exports, n2, n2.exports, s), n2.exports;
      }
      var i = {};
      (() => {
        var e2 = i;
        Object.defineProperty(e2, "__esModule", { value: true }), e2.Terminal = void 0;
        const t2 = s(5101), r2 = s(6097), n2 = s(4335), o = s(5856), a = s(3027), h = s(7150), c = ["cols", "rows"];
        class l extends h.Disposable {
          constructor(e3) {
            super(), this._core = this._register(new o.Terminal(e3)), this._addonManager = this._register(new a.AddonManager()), this._publicOptions = { ...this._core.options };
            const t3 = (e4) => this._core.options[e4], s2 = (e4, t4) => {
              this._checkReadonlyOptions(e4), this._core.options[e4] = t4;
            };
            for (const e4 in this._core.options) {
              Object.defineProperty(this._publicOptions, e4, { get: () => this._core.options[e4], set: (t4) => {
                this._checkReadonlyOptions(e4), this._core.options[e4] = t4;
              } });
              const i2 = { get: t3.bind(this, e4), set: s2.bind(this, e4) };
              Object.defineProperty(this._publicOptions, e4, i2);
            }
          }
          _checkReadonlyOptions(e3) {
            if (c.includes(e3)) throw new Error(`Option "${e3}" can only be set in the constructor`);
          }
          _checkProposedApi() {
            if (!this._core.optionsService.options.allowProposedApi) throw new Error("You must set the allowProposedApi option to true to use proposed API");
          }
          get onBell() {
            return this._core.onBell;
          }
          get onBinary() {
            return this._core.onBinary;
          }
          get onCursorMove() {
            return this._core.onCursorMove;
          }
          get onData() {
            return this._core.onData;
          }
          get onLineFeed() {
            return this._core.onLineFeed;
          }
          get onResize() {
            return this._core.onResize;
          }
          get onScroll() {
            return this._core.onScroll;
          }
          get onTitleChange() {
            return this._core.onTitleChange;
          }
          get onWriteParsed() {
            return this._core.onWriteParsed;
          }
          get parser() {
            return this._checkProposedApi(), this._parser || (this._parser = new r2.ParserApi(this._core)), this._parser;
          }
          get unicode() {
            return this._checkProposedApi(), new n2.UnicodeApi(this._core);
          }
          get rows() {
            return this._core.rows;
          }
          get cols() {
            return this._core.cols;
          }
          get buffer() {
            return this._checkProposedApi(), this._buffer || (this._buffer = this._register(new t2.BufferNamespaceApi(this._core))), this._buffer;
          }
          get markers() {
            return this._checkProposedApi(), this._core.markers;
          }
          get modes() {
            const e3 = this._core.coreService.decPrivateModes;
            let t3 = "none";
            switch (this._core.coreMouseService.activeProtocol) {
              case "X10":
                t3 = "x10";
                break;
              case "VT200":
                t3 = "vt200";
                break;
              case "DRAG":
                t3 = "drag";
                break;
              case "ANY":
                t3 = "any";
            }
            return { applicationCursorKeysMode: e3.applicationCursorKeys, applicationKeypadMode: e3.applicationKeypad, bracketedPasteMode: e3.bracketedPasteMode, insertMode: this._core.coreService.modes.insertMode, mouseTrackingMode: t3, originMode: e3.origin, reverseWraparoundMode: e3.reverseWraparound, sendFocusMode: e3.sendFocus, synchronizedOutputMode: e3.synchronizedOutput, wraparoundMode: e3.wraparound };
          }
          get options() {
            return this._publicOptions;
          }
          set options(e3) {
            for (const t3 in e3) this._publicOptions[t3] = e3[t3];
          }
          input(e3, t3 = true) {
            this._core.input(e3, t3);
          }
          resize(e3, t3) {
            this._verifyIntegers(e3, t3), this._core.resize(e3, t3);
          }
          registerMarker(e3 = 0) {
            return this._checkProposedApi(), this._verifyIntegers(e3), this._core.addMarker(e3);
          }
          addMarker(e3) {
            return this.registerMarker(e3);
          }
          dispose() {
            super.dispose();
          }
          scrollLines(e3) {
            this._verifyIntegers(e3), this._core.scrollLines(e3);
          }
          scrollPages(e3) {
            this._verifyIntegers(e3), this._core.scrollPages(e3);
          }
          scrollToTop() {
            this._core.scrollToTop();
          }
          scrollToBottom() {
            this._core.scrollToBottom();
          }
          scrollToLine(e3) {
            this._verifyIntegers(e3), this._core.scrollToLine(e3);
          }
          clear() {
            this._core.clear();
          }
          write(e3, t3) {
            this._core.write(e3, t3);
          }
          writeln(e3, t3) {
            this._core.write(e3), this._core.write("\r\n", t3);
          }
          reset() {
            this._core.reset();
          }
          loadAddon(e3) {
            this._addonManager.loadAddon(this, e3);
          }
          _verifyIntegers(...e3) {
            for (const t3 of e3) if (t3 === 1 / 0 || isNaN(t3) || t3 % 1 != 0) throw new Error("This API only accepts integers");
          }
        }
        e2.Terminal = l;
      })();
      var r = exports;
      for (var n in i) r[n] = i[n];
      i.__esModule && Object.defineProperty(r, "__esModule", { value: true });
    })();
  }
});

// node_modules/@xterm/addon-unicode11/lib/addon-unicode11.js
var require_addon_unicode11 = __commonJS({
  "node_modules/@xterm/addon-unicode11/lib/addon-unicode11.js"(exports, module) {
    !(function(e, t) {
      "object" == typeof exports && "object" == typeof module ? module.exports = t() : "function" == typeof define && define.amd ? define([], t) : "object" == typeof exports ? exports.Unicode11Addon = t() : e.Unicode11Addon = t();
    })(globalThis, (() => (() => {
      "use strict";
      var e = { 384: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.UnicodeV11 = void 0;
        const r2 = s2(765), n = [[768, 879], [1155, 1161], [1425, 1469], [1471, 1471], [1473, 1474], [1476, 1477], [1479, 1479], [1536, 1541], [1552, 1562], [1564, 1564], [1611, 1631], [1648, 1648], [1750, 1757], [1759, 1764], [1767, 1768], [1770, 1773], [1807, 1807], [1809, 1809], [1840, 1866], [1958, 1968], [2027, 2035], [2045, 2045], [2070, 2073], [2075, 2083], [2085, 2087], [2089, 2093], [2137, 2139], [2259, 2306], [2362, 2362], [2364, 2364], [2369, 2376], [2381, 2381], [2385, 2391], [2402, 2403], [2433, 2433], [2492, 2492], [2497, 2500], [2509, 2509], [2530, 2531], [2558, 2558], [2561, 2562], [2620, 2620], [2625, 2626], [2631, 2632], [2635, 2637], [2641, 2641], [2672, 2673], [2677, 2677], [2689, 2690], [2748, 2748], [2753, 2757], [2759, 2760], [2765, 2765], [2786, 2787], [2810, 2815], [2817, 2817], [2876, 2876], [2879, 2879], [2881, 2884], [2893, 2893], [2902, 2902], [2914, 2915], [2946, 2946], [3008, 3008], [3021, 3021], [3072, 3072], [3076, 3076], [3134, 3136], [3142, 3144], [3146, 3149], [3157, 3158], [3170, 3171], [3201, 3201], [3260, 3260], [3263, 3263], [3270, 3270], [3276, 3277], [3298, 3299], [3328, 3329], [3387, 3388], [3393, 3396], [3405, 3405], [3426, 3427], [3530, 3530], [3538, 3540], [3542, 3542], [3633, 3633], [3636, 3642], [3655, 3662], [3761, 3761], [3764, 3772], [3784, 3789], [3864, 3865], [3893, 3893], [3895, 3895], [3897, 3897], [3953, 3966], [3968, 3972], [3974, 3975], [3981, 3991], [3993, 4028], [4038, 4038], [4141, 4144], [4146, 4151], [4153, 4154], [4157, 4158], [4184, 4185], [4190, 4192], [4209, 4212], [4226, 4226], [4229, 4230], [4237, 4237], [4253, 4253], [4448, 4607], [4957, 4959], [5906, 5908], [5938, 5940], [5970, 5971], [6002, 6003], [6068, 6069], [6071, 6077], [6086, 6086], [6089, 6099], [6109, 6109], [6155, 6158], [6277, 6278], [6313, 6313], [6432, 6434], [6439, 6440], [6450, 6450], [6457, 6459], [6679, 6680], [6683, 6683], [6742, 6742], [6744, 6750], [6752, 6752], [6754, 6754], [6757, 6764], [6771, 6780], [6783, 6783], [6832, 6846], [6912, 6915], [6964, 6964], [6966, 6970], [6972, 6972], [6978, 6978], [7019, 7027], [7040, 7041], [7074, 7077], [7080, 7081], [7083, 7085], [7142, 7142], [7144, 7145], [7149, 7149], [7151, 7153], [7212, 7219], [7222, 7223], [7376, 7378], [7380, 7392], [7394, 7400], [7405, 7405], [7412, 7412], [7416, 7417], [7616, 7673], [7675, 7679], [8203, 8207], [8234, 8238], [8288, 8292], [8294, 8303], [8400, 8432], [11503, 11505], [11647, 11647], [11744, 11775], [12330, 12333], [12441, 12442], [42607, 42610], [42612, 42621], [42654, 42655], [42736, 42737], [43010, 43010], [43014, 43014], [43019, 43019], [43045, 43046], [43204, 43205], [43232, 43249], [43263, 43263], [43302, 43309], [43335, 43345], [43392, 43394], [43443, 43443], [43446, 43449], [43452, 43453], [43493, 43493], [43561, 43566], [43569, 43570], [43573, 43574], [43587, 43587], [43596, 43596], [43644, 43644], [43696, 43696], [43698, 43700], [43703, 43704], [43710, 43711], [43713, 43713], [43756, 43757], [43766, 43766], [44005, 44005], [44008, 44008], [44013, 44013], [64286, 64286], [65024, 65039], [65056, 65071], [65279, 65279], [65529, 65531]], i = [[66045, 66045], [66272, 66272], [66422, 66426], [68097, 68099], [68101, 68102], [68108, 68111], [68152, 68154], [68159, 68159], [68325, 68326], [68900, 68903], [69446, 69456], [69633, 69633], [69688, 69702], [69759, 69761], [69811, 69814], [69817, 69818], [69821, 69821], [69837, 69837], [69888, 69890], [69927, 69931], [69933, 69940], [70003, 70003], [70016, 70017], [70070, 70078], [70089, 70092], [70191, 70193], [70196, 70196], [70198, 70199], [70206, 70206], [70367, 70367], [70371, 70378], [70400, 70401], [70459, 70460], [70464, 70464], [70502, 70508], [70512, 70516], [70712, 70719], [70722, 70724], [70726, 70726], [70750, 70750], [70835, 70840], [70842, 70842], [70847, 70848], [70850, 70851], [71090, 71093], [71100, 71101], [71103, 71104], [71132, 71133], [71219, 71226], [71229, 71229], [71231, 71232], [71339, 71339], [71341, 71341], [71344, 71349], [71351, 71351], [71453, 71455], [71458, 71461], [71463, 71467], [71727, 71735], [71737, 71738], [72148, 72151], [72154, 72155], [72160, 72160], [72193, 72202], [72243, 72248], [72251, 72254], [72263, 72263], [72273, 72278], [72281, 72283], [72330, 72342], [72344, 72345], [72752, 72758], [72760, 72765], [72767, 72767], [72850, 72871], [72874, 72880], [72882, 72883], [72885, 72886], [73009, 73014], [73018, 73018], [73020, 73021], [73023, 73029], [73031, 73031], [73104, 73105], [73109, 73109], [73111, 73111], [73459, 73460], [78896, 78904], [92912, 92916], [92976, 92982], [94031, 94031], [94095, 94098], [113821, 113822], [113824, 113827], [119143, 119145], [119155, 119170], [119173, 119179], [119210, 119213], [119362, 119364], [121344, 121398], [121403, 121452], [121461, 121461], [121476, 121476], [121499, 121503], [121505, 121519], [122880, 122886], [122888, 122904], [122907, 122913], [122915, 122916], [122918, 122922], [123184, 123190], [123628, 123631], [125136, 125142], [125252, 125258], [917505, 917505], [917536, 917631], [917760, 917999]], o = [[4352, 4447], [8986, 8987], [9001, 9002], [9193, 9196], [9200, 9200], [9203, 9203], [9725, 9726], [9748, 9749], [9800, 9811], [9855, 9855], [9875, 9875], [9889, 9889], [9898, 9899], [9917, 9918], [9924, 9925], [9934, 9934], [9940, 9940], [9962, 9962], [9970, 9971], [9973, 9973], [9978, 9978], [9981, 9981], [9989, 9989], [9994, 9995], [10024, 10024], [10060, 10060], [10062, 10062], [10067, 10069], [10071, 10071], [10133, 10135], [10160, 10160], [10175, 10175], [11035, 11036], [11088, 11088], [11093, 11093], [11904, 11929], [11931, 12019], [12032, 12245], [12272, 12283], [12288, 12329], [12334, 12350], [12353, 12438], [12443, 12543], [12549, 12591], [12593, 12686], [12688, 12730], [12736, 12771], [12784, 12830], [12832, 12871], [12880, 19903], [19968, 42124], [42128, 42182], [43360, 43388], [44032, 55203], [63744, 64255], [65040, 65049], [65072, 65106], [65108, 65126], [65128, 65131], [65281, 65376], [65504, 65510]], a = [[94176, 94179], [94208, 100343], [100352, 101106], [110592, 110878], [110928, 110930], [110948, 110951], [110960, 111355], [126980, 126980], [127183, 127183], [127374, 127374], [127377, 127386], [127488, 127490], [127504, 127547], [127552, 127560], [127568, 127569], [127584, 127589], [127744, 127776], [127789, 127797], [127799, 127868], [127870, 127891], [127904, 127946], [127951, 127955], [127968, 127984], [127988, 127988], [127992, 128062], [128064, 128064], [128066, 128252], [128255, 128317], [128331, 128334], [128336, 128359], [128378, 128378], [128405, 128406], [128420, 128420], [128507, 128591], [128640, 128709], [128716, 128716], [128720, 128722], [128725, 128725], [128747, 128748], [128756, 128762], [128992, 129003], [129293, 129393], [129395, 129398], [129402, 129442], [129445, 129450], [129454, 129482], [129485, 129535], [129648, 129651], [129656, 129658], [129664, 129666], [129680, 129685], [131072, 196605], [196608, 262141]];
        let l;
        function c(e3, t3) {
          let s3, r3 = 0, n2 = t3.length - 1;
          if (e3 < t3[0][0] || e3 > t3[n2][1]) return false;
          for (; n2 >= r3; ) if (s3 = r3 + n2 >> 1, e3 > t3[s3][1]) r3 = s3 + 1;
          else {
            if (!(e3 < t3[s3][0])) return true;
            n2 = s3 - 1;
          }
          return false;
        }
        t2.UnicodeV11 = class {
          constructor() {
            if (this.version = "11", !l) {
              l = new Uint8Array(65536), l.fill(1), l[0] = 0, l.fill(0, 1, 32), l.fill(0, 127, 160);
              for (let e3 = 0; e3 < n.length; ++e3) l.fill(0, n[e3][0], n[e3][1] + 1);
              for (let e3 = 0; e3 < o.length; ++e3) l.fill(2, o[e3][0], o[e3][1] + 1);
            }
          }
          wcwidth(e3) {
            return e3 < 32 ? 0 : e3 < 127 ? 1 : e3 < 65536 ? l[e3] : c(e3, i) ? 0 : c(e3, a) ? 2 : 1;
          }
          charProperties(e3, t3) {
            let s3 = this.wcwidth(e3), n2 = 0 === s3 && 0 !== t3;
            if (n2) {
              const e4 = r2.UnicodeService.extractWidth(t3);
              0 === e4 ? n2 = false : e4 > s3 && (s3 = e4);
            }
            return r2.UnicodeService.createPropertyValue(0, s3, n2);
          }
        };
      }, 546: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.UnicodeV6 = void 0;
        const r2 = s2(765), n = [[768, 879], [1155, 1158], [1160, 1161], [1425, 1469], [1471, 1471], [1473, 1474], [1476, 1477], [1479, 1479], [1536, 1539], [1552, 1557], [1611, 1630], [1648, 1648], [1750, 1764], [1767, 1768], [1770, 1773], [1807, 1807], [1809, 1809], [1840, 1866], [1958, 1968], [2027, 2035], [2305, 2306], [2364, 2364], [2369, 2376], [2381, 2381], [2385, 2388], [2402, 2403], [2433, 2433], [2492, 2492], [2497, 2500], [2509, 2509], [2530, 2531], [2561, 2562], [2620, 2620], [2625, 2626], [2631, 2632], [2635, 2637], [2672, 2673], [2689, 2690], [2748, 2748], [2753, 2757], [2759, 2760], [2765, 2765], [2786, 2787], [2817, 2817], [2876, 2876], [2879, 2879], [2881, 2883], [2893, 2893], [2902, 2902], [2946, 2946], [3008, 3008], [3021, 3021], [3134, 3136], [3142, 3144], [3146, 3149], [3157, 3158], [3260, 3260], [3263, 3263], [3270, 3270], [3276, 3277], [3298, 3299], [3393, 3395], [3405, 3405], [3530, 3530], [3538, 3540], [3542, 3542], [3633, 3633], [3636, 3642], [3655, 3662], [3761, 3761], [3764, 3769], [3771, 3772], [3784, 3789], [3864, 3865], [3893, 3893], [3895, 3895], [3897, 3897], [3953, 3966], [3968, 3972], [3974, 3975], [3984, 3991], [3993, 4028], [4038, 4038], [4141, 4144], [4146, 4146], [4150, 4151], [4153, 4153], [4184, 4185], [4448, 4607], [4959, 4959], [5906, 5908], [5938, 5940], [5970, 5971], [6002, 6003], [6068, 6069], [6071, 6077], [6086, 6086], [6089, 6099], [6109, 6109], [6155, 6157], [6313, 6313], [6432, 6434], [6439, 6440], [6450, 6450], [6457, 6459], [6679, 6680], [6912, 6915], [6964, 6964], [6966, 6970], [6972, 6972], [6978, 6978], [7019, 7027], [7616, 7626], [7678, 7679], [8203, 8207], [8234, 8238], [8288, 8291], [8298, 8303], [8400, 8431], [12330, 12335], [12441, 12442], [43014, 43014], [43019, 43019], [43045, 43046], [64286, 64286], [65024, 65039], [65056, 65059], [65279, 65279], [65529, 65531]], i = [[68097, 68099], [68101, 68102], [68108, 68111], [68152, 68154], [68159, 68159], [119143, 119145], [119155, 119170], [119173, 119179], [119210, 119213], [119362, 119364], [917505, 917505], [917536, 917631], [917760, 917999]];
        let o;
        t2.UnicodeV6 = class {
          constructor() {
            if (this.version = "6", !o) {
              o = new Uint8Array(65536), o.fill(1), o[0] = 0, o.fill(0, 1, 32), o.fill(0, 127, 160), o.fill(2, 4352, 4448), o[9001] = 2, o[9002] = 2, o.fill(2, 11904, 42192), o[12351] = 1, o.fill(2, 44032, 55204), o.fill(2, 63744, 64256), o.fill(2, 65040, 65050), o.fill(2, 65072, 65136), o.fill(2, 65280, 65377), o.fill(2, 65504, 65511);
              for (let e3 = 0; e3 < n.length; ++e3) o.fill(0, n[e3][0], n[e3][1] + 1);
            }
          }
          wcwidth(e3) {
            return e3 < 32 ? 0 : e3 < 127 ? 1 : e3 < 65536 ? o[e3] : (function(e4, t3) {
              let s3, r3 = 0, n2 = t3.length - 1;
              if (e4 < t3[0][0] || e4 > t3[n2][1]) return false;
              for (; n2 >= r3; ) if (s3 = r3 + n2 >> 1, e4 > t3[s3][1]) r3 = s3 + 1;
              else {
                if (!(e4 < t3[s3][0])) return true;
                n2 = s3 - 1;
              }
              return false;
            })(e3, i) ? 0 : e3 >= 131072 && e3 <= 196605 || e3 >= 196608 && e3 <= 262141 ? 2 : 1;
          }
          charProperties(e3, t3) {
            let s3 = this.wcwidth(e3), n2 = 0 === s3 && 0 !== t3;
            if (n2) {
              const e4 = r2.UnicodeService.extractWidth(t3);
              0 === e4 ? n2 = false : e4 > s3 && (s3 = e4);
            }
            return r2.UnicodeService.createPropertyValue(0, s3, n2);
          }
        };
      }, 765: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.UnicodeService = void 0;
        const r2 = s2(546), n = s2(276);
        class i {
          static extractShouldJoin(e3) {
            return !!(1 & e3);
          }
          static extractWidth(e3) {
            return e3 >> 1 & 3;
          }
          static extractCharKind(e3) {
            return e3 >> 3;
          }
          static createPropertyValue(e3, t3, s3 = false) {
            return (16777215 & e3) << 3 | (3 & t3) << 1 | (s3 ? 1 : 0);
          }
          constructor() {
            this._providers = /* @__PURE__ */ Object.create(null), this._active = "", this._onChange = new n.Emitter(), this.onChange = this._onChange.event;
            const e3 = new r2.UnicodeV6();
            this.register(e3), this._active = e3.version, this._activeProvider = e3;
          }
          dispose() {
            this._onChange.dispose();
          }
          get versions() {
            return Object.keys(this._providers);
          }
          get activeVersion() {
            return this._active;
          }
          set activeVersion(e3) {
            if (!this._providers[e3]) throw new Error(`unknown Unicode version "${e3}"`);
            this._active = e3, this._activeProvider = this._providers[e3], this._onChange.fire(e3);
          }
          register(e3) {
            this._providers[e3.version] = e3;
          }
          wcwidth(e3) {
            return this._activeProvider.wcwidth(e3);
          }
          getStringCellWidth(e3) {
            let t3 = 0, s3 = 0;
            const r3 = e3.length;
            for (let n2 = 0; n2 < r3; ++n2) {
              let o = e3.charCodeAt(n2);
              if (55296 <= o && o <= 56319) {
                if (++n2 >= r3) return t3 + this.wcwidth(o);
                const s4 = e3.charCodeAt(n2);
                56320 <= s4 && s4 <= 57343 ? o = 1024 * (o - 55296) + s4 - 56320 + 65536 : t3 += this.wcwidth(s4);
              }
              const a = this.charProperties(o, s3);
              let l = i.extractWidth(a);
              i.extractShouldJoin(a) && (l -= i.extractWidth(s3)), t3 += l, s3 = a;
            }
            return t3;
          }
          charProperties(e3, t3) {
            return this._activeProvider.charProperties(e3, t3);
          }
        }
        t2.UnicodeService = i;
      }, 732: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.Permutation = t2.CallbackIterable = t2.ArrayQueue = t2.booleanComparator = t2.numberComparator = t2.CompareResult = void 0, t2.tail = function(e3, t3 = 0) {
          return e3[e3.length - (1 + t3)];
        }, t2.tail2 = function(e3) {
          if (0 === e3.length) throw new Error("Invalid tail call");
          return [e3.slice(0, e3.length - 1), e3[e3.length - 1]];
        }, t2.equals = function(e3, t3, s3 = (e4, t4) => e4 === t4) {
          if (e3 === t3) return true;
          if (!e3 || !t3) return false;
          if (e3.length !== t3.length) return false;
          for (let r3 = 0, n2 = e3.length; r3 < n2; r3++) if (!s3(e3[r3], t3[r3])) return false;
          return true;
        }, t2.removeFastWithoutKeepingOrder = function(e3, t3) {
          const s3 = e3.length - 1;
          t3 < s3 && (e3[t3] = e3[s3]), e3.pop();
        }, t2.binarySearch = function(e3, t3, s3) {
          return i(e3.length, ((r3) => s3(e3[r3], t3)));
        }, t2.binarySearch2 = i, t2.quickSelect = function e3(t3, s3, r3) {
          if ((t3 |= 0) >= s3.length) throw new TypeError("invalid index");
          const n2 = s3[Math.floor(s3.length * Math.random())], i2 = [], o2 = [], a2 = [];
          for (const e4 of s3) {
            const t4 = r3(e4, n2);
            t4 < 0 ? i2.push(e4) : t4 > 0 ? o2.push(e4) : a2.push(e4);
          }
          return t3 < i2.length ? e3(t3, i2, r3) : t3 < i2.length + a2.length ? a2[0] : e3(t3 - (i2.length + a2.length), o2, r3);
        }, t2.groupBy = function(e3, t3) {
          const s3 = [];
          let r3;
          for (const n2 of e3.slice(0).sort(t3)) r3 && 0 === t3(r3[0], n2) ? r3.push(n2) : (r3 = [n2], s3.push(r3));
          return s3;
        }, t2.groupAdjacentBy = function* (e3, t3) {
          let s3, r3;
          for (const n2 of e3) void 0 !== r3 && t3(r3, n2) ? s3.push(n2) : (s3 && (yield s3), s3 = [n2]), r3 = n2;
          s3 && (yield s3);
        }, t2.forEachAdjacent = function(e3, t3) {
          for (let s3 = 0; s3 <= e3.length; s3++) t3(0 === s3 ? void 0 : e3[s3 - 1], s3 === e3.length ? void 0 : e3[s3]);
        }, t2.forEachWithNeighbors = function(e3, t3) {
          for (let s3 = 0; s3 < e3.length; s3++) t3(0 === s3 ? void 0 : e3[s3 - 1], e3[s3], s3 + 1 === e3.length ? void 0 : e3[s3 + 1]);
        }, t2.sortedDiff = o, t2.delta = function(e3, t3, s3) {
          const r3 = o(e3, t3, s3), n2 = [], i2 = [];
          for (const t4 of r3) n2.push(...e3.slice(t4.start, t4.start + t4.deleteCount)), i2.push(...t4.toInsert);
          return { removed: n2, added: i2 };
        }, t2.top = function(e3, t3, s3) {
          if (0 === s3) return [];
          const r3 = e3.slice(0, s3).sort(t3);
          return a(e3, t3, r3, s3, e3.length), r3;
        }, t2.topAsync = function(e3, t3, s3, n2, i2) {
          return 0 === s3 ? Promise.resolve([]) : new Promise(((o2, l2) => {
            (async () => {
              const o3 = e3.length, l3 = e3.slice(0, s3).sort(t3);
              for (let c2 = s3, h2 = Math.min(s3 + n2, o3); c2 < o3; c2 = h2, h2 = Math.min(h2 + n2, o3)) {
                if (c2 > s3 && await new Promise(((e4) => setTimeout(e4))), i2 && i2.isCancellationRequested) throw new r2.CancellationError();
                a(e3, t3, l3, c2, h2);
              }
              return l3;
            })().then(o2, l2);
          }));
        }, t2.coalesce = function(e3) {
          return e3.filter(((e4) => !!e4));
        }, t2.coalesceInPlace = function(e3) {
          let t3 = 0;
          for (let s3 = 0; s3 < e3.length; s3++) e3[s3] && (e3[t3] = e3[s3], t3 += 1);
          e3.length = t3;
        }, t2.move = function(e3, t3, s3) {
          e3.splice(s3, 0, e3.splice(t3, 1)[0]);
        }, t2.isFalsyOrEmpty = function(e3) {
          return !Array.isArray(e3) || 0 === e3.length;
        }, t2.isNonEmptyArray = function(e3) {
          return Array.isArray(e3) && e3.length > 0;
        }, t2.distinct = function(e3, t3 = (e4) => e4) {
          const s3 = /* @__PURE__ */ new Set();
          return e3.filter(((e4) => {
            const r3 = t3(e4);
            return !s3.has(r3) && (s3.add(r3), true);
          }));
        }, t2.uniqueFilter = function(e3) {
          const t3 = /* @__PURE__ */ new Set();
          return (s3) => {
            const r3 = e3(s3);
            return !t3.has(r3) && (t3.add(r3), true);
          };
        }, t2.firstOrDefault = function(e3, t3) {
          return e3.length > 0 ? e3[0] : t3;
        }, t2.lastOrDefault = function(e3, t3) {
          return e3.length > 0 ? e3[e3.length - 1] : t3;
        }, t2.commonPrefixLength = function(e3, t3, s3 = (e4, t4) => e4 === t4) {
          let r3 = 0;
          for (let n2 = 0, i2 = Math.min(e3.length, t3.length); n2 < i2 && s3(e3[n2], t3[n2]); n2++) r3++;
          return r3;
        }, t2.range = function(e3, t3) {
          let s3 = "number" == typeof t3 ? e3 : 0;
          "number" == typeof t3 ? s3 = e3 : (s3 = 0, t3 = e3);
          const r3 = [];
          if (s3 <= t3) for (let e4 = s3; e4 < t3; e4++) r3.push(e4);
          else for (let e4 = s3; e4 > t3; e4--) r3.push(e4);
          return r3;
        }, t2.index = function(e3, t3, s3) {
          return e3.reduce(((e4, r3) => (e4[t3(r3)] = s3 ? s3(r3) : r3, e4)), /* @__PURE__ */ Object.create(null));
        }, t2.insert = function(e3, t3) {
          return e3.push(t3), () => l(e3, t3);
        }, t2.remove = l, t2.arrayInsert = function(e3, t3, s3) {
          const r3 = e3.slice(0, t3), n2 = e3.slice(t3);
          return r3.concat(s3, n2);
        }, t2.shuffle = function(e3, t3) {
          let s3;
          if ("number" == typeof t3) {
            let e4 = t3;
            s3 = () => {
              const t4 = 179426549 * Math.sin(e4++);
              return t4 - Math.floor(t4);
            };
          } else s3 = Math.random;
          for (let t4 = e3.length - 1; t4 > 0; t4 -= 1) {
            const r3 = Math.floor(s3() * (t4 + 1)), n2 = e3[t4];
            e3[t4] = e3[r3], e3[r3] = n2;
          }
        }, t2.pushToStart = function(e3, t3) {
          const s3 = e3.indexOf(t3);
          s3 > -1 && (e3.splice(s3, 1), e3.unshift(t3));
        }, t2.pushToEnd = function(e3, t3) {
          const s3 = e3.indexOf(t3);
          s3 > -1 && (e3.splice(s3, 1), e3.push(t3));
        }, t2.pushMany = function(e3, t3) {
          for (const s3 of t3) e3.push(s3);
        }, t2.mapArrayOrNot = function(e3, t3) {
          return Array.isArray(e3) ? e3.map(t3) : t3(e3);
        }, t2.asArray = function(e3) {
          return Array.isArray(e3) ? e3 : [e3];
        }, t2.getRandomElement = function(e3) {
          return e3[Math.floor(Math.random() * e3.length)];
        }, t2.insertInto = c, t2.splice = function(e3, t3, s3, r3) {
          const n2 = h(e3, t3);
          let i2 = e3.splice(n2, s3);
          return void 0 === i2 && (i2 = []), c(e3, n2, r3), i2;
        }, t2.compareBy = function(e3, t3) {
          return (s3, r3) => t3(e3(s3), e3(r3));
        }, t2.tieBreakComparators = function(...e3) {
          return (t3, s3) => {
            for (const r3 of e3) {
              const e4 = r3(t3, s3);
              if (!u.isNeitherLessOrGreaterThan(e4)) return e4;
            }
            return u.neitherLessOrGreaterThan;
          };
        }, t2.reverseOrder = function(e3) {
          return (t3, s3) => -e3(t3, s3);
        };
        const r2 = s2(577), n = s2(411);
        function i(e3, t3) {
          let s3 = 0, r3 = e3 - 1;
          for (; s3 <= r3; ) {
            const e4 = (s3 + r3) / 2 | 0, n2 = t3(e4);
            if (n2 < 0) s3 = e4 + 1;
            else {
              if (!(n2 > 0)) return e4;
              r3 = e4 - 1;
            }
          }
          return -(s3 + 1);
        }
        function o(e3, t3, s3) {
          const r3 = [];
          function n2(e4, t4, s4) {
            if (0 === t4 && 0 === s4.length) return;
            const n3 = r3[r3.length - 1];
            n3 && n3.start + n3.deleteCount === e4 ? (n3.deleteCount += t4, n3.toInsert.push(...s4)) : r3.push({ start: e4, deleteCount: t4, toInsert: s4 });
          }
          let i2 = 0, o2 = 0;
          for (; ; ) {
            if (i2 === e3.length) {
              n2(i2, 0, t3.slice(o2));
              break;
            }
            if (o2 === t3.length) {
              n2(i2, e3.length - i2, []);
              break;
            }
            const r4 = e3[i2], a2 = t3[o2], l2 = s3(r4, a2);
            0 === l2 ? (i2 += 1, o2 += 1) : l2 < 0 ? (n2(i2, 1, []), i2 += 1) : l2 > 0 && (n2(i2, 0, [a2]), o2 += 1);
          }
          return r3;
        }
        function a(e3, t3, s3, r3, i2) {
          for (const o2 = s3.length; r3 < i2; r3++) {
            const i3 = e3[r3];
            if (t3(i3, s3[o2 - 1]) < 0) {
              s3.pop();
              const e4 = (0, n.findFirstIdxMonotonousOrArrLen)(s3, ((e5) => t3(i3, e5) < 0));
              s3.splice(e4, 0, i3);
            }
          }
        }
        function l(e3, t3) {
          const s3 = e3.indexOf(t3);
          if (s3 > -1) return e3.splice(s3, 1), t3;
        }
        function c(e3, t3, s3) {
          const r3 = h(e3, t3), n2 = e3.length, i2 = s3.length;
          e3.length = n2 + i2;
          for (let t4 = n2 - 1; t4 >= r3; t4--) e3[t4 + i2] = e3[t4];
          for (let t4 = 0; t4 < i2; t4++) e3[t4 + r3] = s3[t4];
        }
        function h(e3, t3) {
          return t3 < 0 ? Math.max(t3 + e3.length, 0) : Math.min(t3, e3.length);
        }
        var u;
        !(function(e3) {
          e3.isLessThan = function(e4) {
            return e4 < 0;
          }, e3.isLessThanOrEqual = function(e4) {
            return e4 <= 0;
          }, e3.isGreaterThan = function(e4) {
            return e4 > 0;
          }, e3.isNeitherLessOrGreaterThan = function(e4) {
            return 0 === e4;
          }, e3.greaterThan = 1, e3.lessThan = -1, e3.neitherLessOrGreaterThan = 0;
        })(u || (t2.CompareResult = u = {})), t2.numberComparator = (e3, t3) => e3 - t3, t2.booleanComparator = (e3, s3) => (0, t2.numberComparator)(e3 ? 1 : 0, s3 ? 1 : 0), t2.ArrayQueue = class {
          constructor(e3) {
            this.items = e3, this.firstIdx = 0, this.lastIdx = this.items.length - 1;
          }
          get length() {
            return this.lastIdx - this.firstIdx + 1;
          }
          takeWhile(e3) {
            let t3 = this.firstIdx;
            for (; t3 < this.items.length && e3(this.items[t3]); ) t3++;
            const s3 = t3 === this.firstIdx ? null : this.items.slice(this.firstIdx, t3);
            return this.firstIdx = t3, s3;
          }
          takeFromEndWhile(e3) {
            let t3 = this.lastIdx;
            for (; t3 >= 0 && e3(this.items[t3]); ) t3--;
            const s3 = t3 === this.lastIdx ? null : this.items.slice(t3 + 1, this.lastIdx + 1);
            return this.lastIdx = t3, s3;
          }
          peek() {
            if (0 !== this.length) return this.items[this.firstIdx];
          }
          peekLast() {
            if (0 !== this.length) return this.items[this.lastIdx];
          }
          dequeue() {
            const e3 = this.items[this.firstIdx];
            return this.firstIdx++, e3;
          }
          removeLast() {
            const e3 = this.items[this.lastIdx];
            return this.lastIdx--, e3;
          }
          takeCount(e3) {
            const t3 = this.items.slice(this.firstIdx, this.firstIdx + e3);
            return this.firstIdx += e3, t3;
          }
        };
        class d {
          static {
            this.empty = new d(((e3) => {
            }));
          }
          constructor(e3) {
            this.iterate = e3;
          }
          forEach(e3) {
            this.iterate(((t3) => (e3(t3), true)));
          }
          toArray() {
            const e3 = [];
            return this.iterate(((t3) => (e3.push(t3), true))), e3;
          }
          filter(e3) {
            return new d(((t3) => this.iterate(((s3) => !e3(s3) || t3(s3)))));
          }
          map(e3) {
            return new d(((t3) => this.iterate(((s3) => t3(e3(s3))))));
          }
          some(e3) {
            let t3 = false;
            return this.iterate(((s3) => (t3 = e3(s3), !t3))), t3;
          }
          findFirst(e3) {
            let t3;
            return this.iterate(((s3) => !e3(s3) || (t3 = s3, false))), t3;
          }
          findLast(e3) {
            let t3;
            return this.iterate(((s3) => (e3(s3) && (t3 = s3), true))), t3;
          }
          findLastMaxBy(e3) {
            let t3, s3 = true;
            return this.iterate(((r3) => ((s3 || u.isGreaterThan(e3(r3, t3))) && (s3 = false, t3 = r3), true))), t3;
          }
        }
        t2.CallbackIterable = d;
        class f {
          constructor(e3) {
            this._indexMap = e3;
          }
          static createSortPermutation(e3, t3) {
            const s3 = Array.from(e3.keys()).sort(((s4, r3) => t3(e3[s4], e3[r3])));
            return new f(s3);
          }
          apply(e3) {
            return e3.map(((t3, s3) => e3[this._indexMap[s3]]));
          }
          inverse() {
            const e3 = this._indexMap.slice();
            for (let t3 = 0; t3 < this._indexMap.length; t3++) e3[this._indexMap[t3]] = t3;
            return new f(e3);
          }
        }
        t2.Permutation = f;
      }, 411: (e2, t2) => {
        function s2(e3, t3, s3 = e3.length - 1) {
          for (let r3 = s3; r3 >= 0; r3--) if (t3(e3[r3])) return r3;
          return -1;
        }
        function r2(e3, t3, s3 = 0, r3 = e3.length) {
          let n2 = s3, i2 = r3;
          for (; n2 < i2; ) {
            const s4 = Math.floor((n2 + i2) / 2);
            t3(e3[s4]) ? n2 = s4 + 1 : i2 = s4;
          }
          return n2 - 1;
        }
        function n(e3, t3, s3 = 0, r3 = e3.length) {
          let n2 = s3, i2 = r3;
          for (; n2 < i2; ) {
            const s4 = Math.floor((n2 + i2) / 2);
            t3(e3[s4]) ? i2 = s4 : n2 = s4 + 1;
          }
          return n2;
        }
        Object.defineProperty(t2, "__esModule", { value: true }), t2.MonotonousArray = void 0, t2.findLast = function(e3, t3) {
          const r3 = s2(e3, t3);
          if (-1 !== r3) return e3[r3];
        }, t2.findLastIdx = s2, t2.findLastMonotonous = function(e3, t3) {
          const s3 = r2(e3, t3);
          return -1 === s3 ? void 0 : e3[s3];
        }, t2.findLastIdxMonotonous = r2, t2.findFirstMonotonous = function(e3, t3) {
          const s3 = n(e3, t3);
          return s3 === e3.length ? void 0 : e3[s3];
        }, t2.findFirstIdxMonotonousOrArrLen = n, t2.findFirstIdxMonotonous = function(e3, t3, s3 = 0, r3 = e3.length) {
          const i2 = n(e3, t3, s3, r3);
          return i2 === e3.length ? -1 : i2;
        }, t2.findFirstMax = o, t2.findLastMax = function(e3, t3) {
          if (0 === e3.length) return;
          let s3 = e3[0];
          for (let r3 = 1; r3 < e3.length; r3++) {
            const n2 = e3[r3];
            t3(n2, s3) >= 0 && (s3 = n2);
          }
          return s3;
        }, t2.findFirstMin = function(e3, t3) {
          return o(e3, ((e4, s3) => -t3(e4, s3)));
        }, t2.findMaxIdx = function(e3, t3) {
          if (0 === e3.length) return -1;
          let s3 = 0;
          for (let r3 = 1; r3 < e3.length; r3++) t3(e3[r3], e3[s3]) > 0 && (s3 = r3);
          return s3;
        }, t2.mapFindFirst = function(e3, t3) {
          for (const s3 of e3) {
            const e4 = t3(s3);
            if (void 0 !== e4) return e4;
          }
        };
        class i {
          static {
            this.assertInvariants = false;
          }
          constructor(e3) {
            this._array = e3, this._findLastMonotonousLastIdx = 0;
          }
          findLastMonotonous(e3) {
            if (i.assertInvariants) {
              if (this._prevFindLastPredicate) {
                for (const t4 of this._array) if (this._prevFindLastPredicate(t4) && !e3(t4)) throw new Error("MonotonousArray: current predicate must be weaker than (or equal to) the previous predicate.");
              }
              this._prevFindLastPredicate = e3;
            }
            const t3 = r2(this._array, e3, this._findLastMonotonousLastIdx);
            return this._findLastMonotonousLastIdx = t3 + 1, -1 === t3 ? void 0 : this._array[t3];
          }
        }
        function o(e3, t3) {
          if (0 === e3.length) return;
          let s3 = e3[0];
          for (let r3 = 1; r3 < e3.length; r3++) {
            const n2 = e3[r3];
            t3(n2, s3) > 0 && (s3 = n2);
          }
          return s3;
        }
        t2.MonotonousArray = i;
      }, 33: (e2, t2) => {
        var s2;
        Object.defineProperty(t2, "__esModule", { value: true }), t2.SetWithKey = void 0, t2.groupBy = function(e3, t3) {
          const s3 = /* @__PURE__ */ Object.create(null);
          for (const r3 of e3) {
            const e4 = t3(r3);
            let n = s3[e4];
            n || (n = s3[e4] = []), n.push(r3);
          }
          return s3;
        }, t2.diffSets = function(e3, t3) {
          const s3 = [], r3 = [];
          for (const r4 of e3) t3.has(r4) || s3.push(r4);
          for (const s4 of t3) e3.has(s4) || r3.push(s4);
          return { removed: s3, added: r3 };
        }, t2.diffMaps = function(e3, t3) {
          const s3 = [], r3 = [];
          for (const [r4, n] of e3) t3.has(r4) || s3.push(n);
          for (const [s4, n] of t3) e3.has(s4) || r3.push(n);
          return { removed: s3, added: r3 };
        }, t2.intersection = function(e3, t3) {
          const s3 = /* @__PURE__ */ new Set();
          for (const r3 of t3) e3.has(r3) && s3.add(r3);
          return s3;
        };
        class r2 {
          static {
            s2 = Symbol.toStringTag;
          }
          constructor(e3, t3) {
            this.toKey = t3, this._map = /* @__PURE__ */ new Map(), this[s2] = "SetWithKey";
            for (const t4 of e3) this.add(t4);
          }
          get size() {
            return this._map.size;
          }
          add(e3) {
            const t3 = this.toKey(e3);
            return this._map.set(t3, e3), this;
          }
          delete(e3) {
            return this._map.delete(this.toKey(e3));
          }
          has(e3) {
            return this._map.has(this.toKey(e3));
          }
          *entries() {
            for (const e3 of this._map.values()) yield [e3, e3];
          }
          keys() {
            return this.values();
          }
          *values() {
            for (const e3 of this._map.values()) yield e3;
          }
          clear() {
            this._map.clear();
          }
          forEach(e3, t3) {
            this._map.forEach(((s3) => e3.call(t3, s3, s3, this)));
          }
          [Symbol.iterator]() {
            return this.values();
          }
        }
        t2.SetWithKey = r2;
      }, 577: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.BugIndicatingError = t2.ErrorNoTelemetry = t2.ExpectedError = t2.NotSupportedError = t2.NotImplementedError = t2.ReadonlyError = t2.CancellationError = t2.errorHandler = t2.ErrorHandler = void 0, t2.setUnexpectedErrorHandler = function(e3) {
          t2.errorHandler.setUnexpectedErrorHandler(e3);
        }, t2.isSigPipeError = function(e3) {
          if (!e3 || "object" != typeof e3) return false;
          const t3 = e3;
          return "EPIPE" === t3.code && "WRITE" === t3.syscall?.toUpperCase();
        }, t2.onUnexpectedError = function(e3) {
          n(e3) || t2.errorHandler.onUnexpectedError(e3);
        }, t2.onUnexpectedExternalError = function(e3) {
          n(e3) || t2.errorHandler.onUnexpectedExternalError(e3);
        }, t2.transformErrorForSerialization = function(e3) {
          if (e3 instanceof Error) {
            const { name: t3, message: s3 } = e3;
            return { $isError: true, name: t3, message: s3, stack: e3.stacktrace || e3.stack, noTelemetry: h.isErrorNoTelemetry(e3) };
          }
          return e3;
        }, t2.transformErrorFromSerialization = function(e3) {
          let t3;
          return e3.noTelemetry ? t3 = new h() : (t3 = new Error(), t3.name = e3.name), t3.message = e3.message, t3.stack = e3.stack, t3;
        }, t2.isCancellationError = n, t2.canceled = function() {
          const e3 = new Error(r2);
          return e3.name = e3.message, e3;
        }, t2.illegalArgument = function(e3) {
          return e3 ? new Error(`Illegal argument: ${e3}`) : new Error("Illegal argument");
        }, t2.illegalState = function(e3) {
          return e3 ? new Error(`Illegal state: ${e3}`) : new Error("Illegal state");
        }, t2.getErrorMessage = function(e3) {
          return e3 ? e3.message ? e3.message : e3.stack ? e3.stack.split("\n")[0] : String(e3) : "Error";
        };
        class s2 {
          constructor() {
            this.listeners = [], this.unexpectedErrorHandler = function(e3) {
              setTimeout((() => {
                if (e3.stack) {
                  if (h.isErrorNoTelemetry(e3)) throw new h(e3.message + "\n\n" + e3.stack);
                  throw new Error(e3.message + "\n\n" + e3.stack);
                }
                throw e3;
              }), 0);
            };
          }
          addListener(e3) {
            return this.listeners.push(e3), () => {
              this._removeListener(e3);
            };
          }
          emit(e3) {
            this.listeners.forEach(((t3) => {
              t3(e3);
            }));
          }
          _removeListener(e3) {
            this.listeners.splice(this.listeners.indexOf(e3), 1);
          }
          setUnexpectedErrorHandler(e3) {
            this.unexpectedErrorHandler = e3;
          }
          getUnexpectedErrorHandler() {
            return this.unexpectedErrorHandler;
          }
          onUnexpectedError(e3) {
            this.unexpectedErrorHandler(e3), this.emit(e3);
          }
          onUnexpectedExternalError(e3) {
            this.unexpectedErrorHandler(e3);
          }
        }
        t2.ErrorHandler = s2, t2.errorHandler = new s2();
        const r2 = "Canceled";
        function n(e3) {
          return e3 instanceof i || e3 instanceof Error && e3.name === r2 && e3.message === r2;
        }
        class i extends Error {
          constructor() {
            super(r2), this.name = this.message;
          }
        }
        t2.CancellationError = i;
        class o extends TypeError {
          constructor(e3) {
            super(e3 ? `${e3} is read-only and cannot be changed` : "Cannot change read-only property");
          }
        }
        t2.ReadonlyError = o;
        class a extends Error {
          constructor(e3) {
            super("NotImplemented"), e3 && (this.message = e3);
          }
        }
        t2.NotImplementedError = a;
        class l extends Error {
          constructor(e3) {
            super("NotSupported"), e3 && (this.message = e3);
          }
        }
        t2.NotSupportedError = l;
        class c extends Error {
          constructor() {
            super(...arguments), this.isExpected = true;
          }
        }
        t2.ExpectedError = c;
        class h extends Error {
          constructor(e3) {
            super(e3), this.name = "CodeExpectedError";
          }
          static fromError(e3) {
            if (e3 instanceof h) return e3;
            const t3 = new h();
            return t3.message = e3.message, t3.stack = e3.stack, t3;
          }
          static isErrorNoTelemetry(e3) {
            return "CodeExpectedError" === e3.name;
          }
        }
        t2.ErrorNoTelemetry = h;
        class u extends Error {
          constructor(e3) {
            super(e3 || "An unexpected bug occurred."), Object.setPrototypeOf(this, u.prototype);
          }
        }
        t2.BugIndicatingError = u;
      }, 276: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.ValueWithChangeEvent = t2.Relay = t2.EventBufferer = t2.DynamicListEventMultiplexer = t2.EventMultiplexer = t2.MicrotaskEmitter = t2.DebounceEmitter = t2.PauseableEmitter = t2.AsyncEmitter = t2.createEventDeliveryQueue = t2.Emitter = t2.ListenerRefusalError = t2.ListenerLeakError = t2.EventProfiling = t2.Event = void 0, t2.setGlobalLeakWarningThreshold = function(e3) {
          const t3 = h;
          return h = e3, { dispose() {
            h = t3;
          } };
        };
        const r2 = s2(577), n = s2(355), i = s2(540), o = s2(711), a = s2(79);
        var l;
        !(function(e3) {
          function t3(e4) {
            return (t4, s4 = null, r4) => {
              let n3, i2 = false;
              return n3 = e4(((e5) => {
                if (!i2) return n3 ? n3.dispose() : i2 = true, t4.call(s4, e5);
              }), null, r4), i2 && n3.dispose(), n3;
            };
          }
          function s3(e4, t4, s4) {
            return n2(((s5, r4 = null, n3) => e4(((e5) => s5.call(r4, t4(e5))), null, n3)), s4);
          }
          function r3(e4, t4, s4) {
            return n2(((s5, r4 = null, n3) => e4(((e5) => t4(e5) && s5.call(r4, e5)), null, n3)), s4);
          }
          function n2(e4, t4) {
            let s4;
            const r4 = new m({ onWillAddFirstListener() {
              s4 = e4(r4.fire, r4);
            }, onDidRemoveLastListener() {
              s4?.dispose();
            } });
            return t4?.add(r4), r4.event;
          }
          function o2(e4, t4, s4 = 100, r4 = false, n3 = false, i2, o3) {
            let a3, l3, c3, h2, u2 = 0;
            const d2 = new m({ leakWarningThreshold: i2, onWillAddFirstListener() {
              a3 = e4(((e5) => {
                u2++, l3 = t4(l3, e5), r4 && !c3 && (d2.fire(l3), l3 = void 0), h2 = () => {
                  const e6 = l3;
                  l3 = void 0, c3 = void 0, (!r4 || u2 > 1) && d2.fire(e6), u2 = 0;
                }, "number" == typeof s4 ? (clearTimeout(c3), c3 = setTimeout(h2, s4)) : void 0 === c3 && (c3 = 0, queueMicrotask(h2));
              }));
            }, onWillRemoveListener() {
              n3 && u2 > 0 && h2?.();
            }, onDidRemoveLastListener() {
              h2 = void 0, a3.dispose();
            } });
            return o3?.add(d2), d2.event;
          }
          e3.None = () => i.Disposable.None, e3.defer = function(e4, t4) {
            return o2(e4, (() => {
            }), 0, void 0, true, void 0, t4);
          }, e3.once = t3, e3.map = s3, e3.forEach = function(e4, t4, s4) {
            return n2(((s5, r4 = null, n3) => e4(((e5) => {
              t4(e5), s5.call(r4, e5);
            }), null, n3)), s4);
          }, e3.filter = r3, e3.signal = function(e4) {
            return e4;
          }, e3.any = function(...e4) {
            return (t4, s4 = null, r4) => {
              return n3 = (0, i.combinedDisposable)(...e4.map(((e5) => e5(((e6) => t4.call(s4, e6)))))), (o3 = r4) instanceof Array ? o3.push(n3) : o3 && o3.add(n3), n3;
              var n3, o3;
            };
          }, e3.reduce = function(e4, t4, r4, n3) {
            let i2 = r4;
            return s3(e4, ((e5) => (i2 = t4(i2, e5), i2)), n3);
          }, e3.debounce = o2, e3.accumulate = function(t4, s4 = 0, r4) {
            return e3.debounce(t4, ((e4, t5) => e4 ? (e4.push(t5), e4) : [t5]), s4, void 0, true, void 0, r4);
          }, e3.latch = function(e4, t4 = (e5, t5) => e5 === t5, s4) {
            let n3, i2 = true;
            return r3(e4, ((e5) => {
              const s5 = i2 || !t4(e5, n3);
              return i2 = false, n3 = e5, s5;
            }), s4);
          }, e3.split = function(t4, s4, r4) {
            return [e3.filter(t4, s4, r4), e3.filter(t4, ((e4) => !s4(e4)), r4)];
          }, e3.buffer = function(e4, t4 = false, s4 = [], r4) {
            let n3 = s4.slice(), i2 = e4(((e5) => {
              n3 ? n3.push(e5) : a3.fire(e5);
            }));
            r4 && r4.add(i2);
            const o3 = () => {
              n3?.forEach(((e5) => a3.fire(e5))), n3 = null;
            }, a3 = new m({ onWillAddFirstListener() {
              i2 || (i2 = e4(((e5) => a3.fire(e5))), r4 && r4.add(i2));
            }, onDidAddFirstListener() {
              n3 && (t4 ? setTimeout(o3) : o3());
            }, onDidRemoveLastListener() {
              i2 && i2.dispose(), i2 = null;
            } });
            return r4 && r4.add(a3), a3.event;
          }, e3.chain = function(e4, t4) {
            return (s4, r4, n3) => {
              const i2 = t4(new l2());
              return e4((function(e5) {
                const t5 = i2.evaluate(e5);
                t5 !== a2 && s4.call(r4, t5);
              }), void 0, n3);
            };
          };
          const a2 = /* @__PURE__ */ Symbol("HaltChainable");
          class l2 {
            constructor() {
              this.steps = [];
            }
            map(e4) {
              return this.steps.push(e4), this;
            }
            forEach(e4) {
              return this.steps.push(((t4) => (e4(t4), t4))), this;
            }
            filter(e4) {
              return this.steps.push(((t4) => e4(t4) ? t4 : a2)), this;
            }
            reduce(e4, t4) {
              let s4 = t4;
              return this.steps.push(((t5) => (s4 = e4(s4, t5), s4))), this;
            }
            latch(e4 = (e5, t4) => e5 === t4) {
              let t4, s4 = true;
              return this.steps.push(((r4) => {
                const n3 = s4 || !e4(r4, t4);
                return s4 = false, t4 = r4, n3 ? r4 : a2;
              })), this;
            }
            evaluate(e4) {
              for (const t4 of this.steps) if ((e4 = t4(e4)) === a2) break;
              return e4;
            }
          }
          e3.fromNodeEventEmitter = function(e4, t4, s4 = (e5) => e5) {
            const r4 = (...e5) => n3.fire(s4(...e5)), n3 = new m({ onWillAddFirstListener: () => e4.on(t4, r4), onDidRemoveLastListener: () => e4.removeListener(t4, r4) });
            return n3.event;
          }, e3.fromDOMEventEmitter = function(e4, t4, s4 = (e5) => e5) {
            const r4 = (...e5) => n3.fire(s4(...e5)), n3 = new m({ onWillAddFirstListener: () => e4.addEventListener(t4, r4), onDidRemoveLastListener: () => e4.removeEventListener(t4, r4) });
            return n3.event;
          }, e3.toPromise = function(e4) {
            return new Promise(((s4) => t3(e4)(s4)));
          }, e3.fromPromise = function(e4) {
            const t4 = new m();
            return e4.then(((e5) => {
              t4.fire(e5);
            }), (() => {
              t4.fire(void 0);
            })).finally((() => {
              t4.dispose();
            })), t4.event;
          }, e3.forward = function(e4, t4) {
            return e4(((e5) => t4.fire(e5)));
          }, e3.runAndSubscribe = function(e4, t4, s4) {
            return t4(s4), e4(((e5) => t4(e5)));
          };
          class c2 {
            constructor(e4, t4) {
              this._observable = e4, this._counter = 0, this._hasChanged = false;
              const s4 = { onWillAddFirstListener: () => {
                e4.addObserver(this);
              }, onDidRemoveLastListener: () => {
                e4.removeObserver(this);
              } };
              this.emitter = new m(s4), t4 && t4.add(this.emitter);
            }
            beginUpdate(e4) {
              this._counter++;
            }
            handlePossibleChange(e4) {
            }
            handleChange(e4, t4) {
              this._hasChanged = true;
            }
            endUpdate(e4) {
              this._counter--, 0 === this._counter && (this._observable.reportChanges(), this._hasChanged && (this._hasChanged = false, this.emitter.fire(this._observable.get())));
            }
          }
          e3.fromObservable = function(e4, t4) {
            return new c2(e4, t4).emitter.event;
          }, e3.fromObservableLight = function(e4) {
            return (t4, s4, r4) => {
              let n3 = 0, o3 = false;
              const a3 = { beginUpdate() {
                n3++;
              }, endUpdate() {
                n3--, 0 === n3 && (e4.reportChanges(), o3 && (o3 = false, t4.call(s4)));
              }, handlePossibleChange() {
              }, handleChange() {
                o3 = true;
              } };
              e4.addObserver(a3), e4.reportChanges();
              const l3 = { dispose() {
                e4.removeObserver(a3);
              } };
              return r4 instanceof i.DisposableStore ? r4.add(l3) : Array.isArray(r4) && r4.push(l3), l3;
            };
          };
        })(l || (t2.Event = l = {}));
        class c {
          static {
            this.all = /* @__PURE__ */ new Set();
          }
          static {
            this._idPool = 0;
          }
          constructor(e3) {
            this.listenerCount = 0, this.invocationCount = 0, this.elapsedOverall = 0, this.durations = [], this.name = `${e3}_${c._idPool++}`, c.all.add(this);
          }
          start(e3) {
            this._stopWatch = new a.StopWatch(), this.listenerCount = e3;
          }
          stop() {
            if (this._stopWatch) {
              const e3 = this._stopWatch.elapsed();
              this.durations.push(e3), this.elapsedOverall += e3, this.invocationCount += 1, this._stopWatch = void 0;
            }
          }
        }
        t2.EventProfiling = c;
        let h = -1;
        class u {
          static {
            this._idPool = 1;
          }
          constructor(e3, t3, s3 = (u._idPool++).toString(16).padStart(3, "0")) {
            this._errorHandler = e3, this.threshold = t3, this.name = s3, this._warnCountdown = 0;
          }
          dispose() {
            this._stacks?.clear();
          }
          check(e3, t3) {
            const s3 = this.threshold;
            if (s3 <= 0 || t3 < s3) return;
            this._stacks || (this._stacks = /* @__PURE__ */ new Map());
            const r3 = this._stacks.get(e3.value) || 0;
            if (this._stacks.set(e3.value, r3 + 1), this._warnCountdown -= 1, this._warnCountdown <= 0) {
              this._warnCountdown = 0.5 * s3;
              const [e4, r4] = this.getMostFrequentStack(), n2 = `[${this.name}] potential listener LEAK detected, having ${t3} listeners already. MOST frequent listener (${r4}):`;
              console.warn(n2), console.warn(e4);
              const i2 = new f(n2, e4);
              this._errorHandler(i2);
            }
            return () => {
              const t4 = this._stacks.get(e3.value) || 0;
              this._stacks.set(e3.value, t4 - 1);
            };
          }
          getMostFrequentStack() {
            if (!this._stacks) return;
            let e3, t3 = 0;
            for (const [s3, r3] of this._stacks) (!e3 || t3 < r3) && (e3 = [s3, r3], t3 = r3);
            return e3;
          }
        }
        class d {
          static create() {
            const e3 = new Error();
            return new d(e3.stack ?? "");
          }
          constructor(e3) {
            this.value = e3;
          }
          print() {
            console.warn(this.value.split("\n").slice(2).join("\n"));
          }
        }
        class f extends Error {
          constructor(e3, t3) {
            super(e3), this.name = "ListenerLeakError", this.stack = t3;
          }
        }
        t2.ListenerLeakError = f;
        class p extends Error {
          constructor(e3, t3) {
            super(e3), this.name = "ListenerRefusalError", this.stack = t3;
          }
        }
        t2.ListenerRefusalError = p;
        let _ = 0;
        class v {
          constructor(e3) {
            this.value = e3, this.id = _++;
          }
        }
        class m {
          constructor(e3) {
            this._size = 0, this._options = e3, this._leakageMon = h > 0 || this._options?.leakWarningThreshold ? new u(e3?.onListenerError ?? r2.onUnexpectedError, this._options?.leakWarningThreshold ?? h) : void 0, this._perfMon = this._options?._profName ? new c(this._options._profName) : void 0, this._deliveryQueue = this._options?.deliveryQueue;
          }
          dispose() {
            this._disposed || (this._disposed = true, this._deliveryQueue?.current === this && this._deliveryQueue.reset(), this._listeners && (this._listeners = void 0, this._size = 0), this._options?.onDidRemoveLastListener?.(), this._leakageMon?.dispose());
          }
          get event() {
            return this._event ??= (e3, t3, s3) => {
              if (this._leakageMon && this._size > this._leakageMon.threshold ** 2) {
                const e4 = `[${this._leakageMon.name}] REFUSES to accept new listeners because it exceeded its threshold by far (${this._size} vs ${this._leakageMon.threshold})`;
                console.warn(e4);
                const t4 = this._leakageMon.getMostFrequentStack() ?? ["UNKNOWN stack", -1], s4 = new p(`${e4}. HINT: Stack shows most frequent listener (${t4[1]}-times)`, t4[0]);
                return (this._options?.onListenerError || r2.onUnexpectedError)(s4), i.Disposable.None;
              }
              if (this._disposed) return i.Disposable.None;
              t3 && (e3 = e3.bind(t3));
              const n2 = new v(e3);
              let o2;
              this._leakageMon && this._size >= Math.ceil(0.2 * this._leakageMon.threshold) && (n2.stack = d.create(), o2 = this._leakageMon.check(n2.stack, this._size + 1)), this._listeners ? this._listeners instanceof v ? (this._deliveryQueue ??= new g(), this._listeners = [this._listeners, n2]) : this._listeners.push(n2) : (this._options?.onWillAddFirstListener?.(this), this._listeners = n2, this._options?.onDidAddFirstListener?.(this)), this._size++;
              const a2 = (0, i.toDisposable)((() => {
                o2?.(), this._removeListener(n2);
              }));
              return s3 instanceof i.DisposableStore ? s3.add(a2) : Array.isArray(s3) && s3.push(a2), a2;
            }, this._event;
          }
          _removeListener(e3) {
            if (this._options?.onWillRemoveListener?.(this), !this._listeners) return;
            if (1 === this._size) return this._listeners = void 0, this._options?.onDidRemoveLastListener?.(this), void (this._size = 0);
            const t3 = this._listeners, s3 = t3.indexOf(e3);
            if (-1 === s3) throw console.log("disposed?", this._disposed), console.log("size?", this._size), console.log("arr?", JSON.stringify(this._listeners)), new Error("Attempted to dispose unknown listener");
            this._size--, t3[s3] = void 0;
            const r3 = this._deliveryQueue.current === this;
            if (2 * this._size <= t3.length) {
              let e4 = 0;
              for (let s4 = 0; s4 < t3.length; s4++) t3[s4] ? t3[e4++] = t3[s4] : r3 && (this._deliveryQueue.end--, e4 < this._deliveryQueue.i && this._deliveryQueue.i--);
              t3.length = e4;
            }
          }
          _deliver(e3, t3) {
            if (!e3) return;
            const s3 = this._options?.onListenerError || r2.onUnexpectedError;
            if (s3) try {
              e3.value(t3);
            } catch (e4) {
              s3(e4);
            }
            else e3.value(t3);
          }
          _deliverQueue(e3) {
            const t3 = e3.current._listeners;
            for (; e3.i < e3.end; ) this._deliver(t3[e3.i++], e3.value);
            e3.reset();
          }
          fire(e3) {
            if (this._deliveryQueue?.current && (this._deliverQueue(this._deliveryQueue), this._perfMon?.stop()), this._perfMon?.start(this._size), this._listeners) if (this._listeners instanceof v) this._deliver(this._listeners, e3);
            else {
              const t3 = this._deliveryQueue;
              t3.enqueue(this, e3, this._listeners.length), this._deliverQueue(t3);
            }
            this._perfMon?.stop();
          }
          hasListeners() {
            return this._size > 0;
          }
        }
        t2.Emitter = m, t2.createEventDeliveryQueue = () => new g();
        class g {
          constructor() {
            this.i = -1, this.end = 0;
          }
          enqueue(e3, t3, s3) {
            this.i = 0, this.end = s3, this.current = e3, this.value = t3;
          }
          reset() {
            this.i = this.end, this.current = void 0, this.value = void 0;
          }
        }
        t2.AsyncEmitter = class extends m {
          async fireAsync(e3, t3, s3) {
            if (this._listeners) for (this._asyncDeliveryQueue || (this._asyncDeliveryQueue = new o.LinkedList()), ((e4, t4) => {
              if (e4 instanceof v) t4(e4);
              else for (let s4 = 0; s4 < e4.length; s4++) {
                const r3 = e4[s4];
                r3 && t4(r3);
              }
            })(this._listeners, ((t4) => this._asyncDeliveryQueue.push([t4.value, e3]))); this._asyncDeliveryQueue.size > 0 && !t3.isCancellationRequested; ) {
              const [e4, n2] = this._asyncDeliveryQueue.shift(), i2 = [], o2 = { ...n2, token: t3, waitUntil: (t4) => {
                if (Object.isFrozen(i2)) throw new Error("waitUntil can NOT be called asynchronous");
                s3 && (t4 = s3(t4, e4)), i2.push(t4);
              } };
              try {
                e4(o2);
              } catch (e5) {
                (0, r2.onUnexpectedError)(e5);
                continue;
              }
              Object.freeze(i2), await Promise.allSettled(i2).then(((e5) => {
                for (const t4 of e5) "rejected" === t4.status && (0, r2.onUnexpectedError)(t4.reason);
              }));
            }
          }
        };
        class y extends m {
          get isPaused() {
            return 0 !== this._isPaused;
          }
          constructor(e3) {
            super(e3), this._isPaused = 0, this._eventQueue = new o.LinkedList(), this._mergeFn = e3?.merge;
          }
          pause() {
            this._isPaused++;
          }
          resume() {
            if (0 !== this._isPaused && 0 == --this._isPaused) if (this._mergeFn) {
              if (this._eventQueue.size > 0) {
                const e3 = Array.from(this._eventQueue);
                this._eventQueue.clear(), super.fire(this._mergeFn(e3));
              }
            } else for (; !this._isPaused && 0 !== this._eventQueue.size; ) super.fire(this._eventQueue.shift());
          }
          fire(e3) {
            this._size && (0 !== this._isPaused ? this._eventQueue.push(e3) : super.fire(e3));
          }
        }
        t2.PauseableEmitter = y, t2.DebounceEmitter = class extends y {
          constructor(e3) {
            super(e3), this._delay = e3.delay ?? 100;
          }
          fire(e3) {
            this._handle || (this.pause(), this._handle = setTimeout((() => {
              this._handle = void 0, this.resume();
            }), this._delay)), super.fire(e3);
          }
        }, t2.MicrotaskEmitter = class extends m {
          constructor(e3) {
            super(e3), this._queuedEvents = [], this._mergeFn = e3?.merge;
          }
          fire(e3) {
            this.hasListeners() && (this._queuedEvents.push(e3), 1 === this._queuedEvents.length && queueMicrotask((() => {
              this._mergeFn ? super.fire(this._mergeFn(this._queuedEvents)) : this._queuedEvents.forEach(((e4) => super.fire(e4))), this._queuedEvents = [];
            })));
          }
        };
        class b {
          constructor() {
            this.hasListeners = false, this.events = [], this.emitter = new m({ onWillAddFirstListener: () => this.onFirstListenerAdd(), onDidRemoveLastListener: () => this.onLastListenerRemove() });
          }
          get event() {
            return this.emitter.event;
          }
          add(e3) {
            const t3 = { event: e3, listener: null };
            return this.events.push(t3), this.hasListeners && this.hook(t3), (0, i.toDisposable)((0, n.createSingleCallFunction)((() => {
              this.hasListeners && this.unhook(t3);
              const e4 = this.events.indexOf(t3);
              this.events.splice(e4, 1);
            })));
          }
          onFirstListenerAdd() {
            this.hasListeners = true, this.events.forEach(((e3) => this.hook(e3)));
          }
          onLastListenerRemove() {
            this.hasListeners = false, this.events.forEach(((e3) => this.unhook(e3)));
          }
          hook(e3) {
            e3.listener = e3.event(((e4) => this.emitter.fire(e4)));
          }
          unhook(e3) {
            e3.listener?.dispose(), e3.listener = null;
          }
          dispose() {
            this.emitter.dispose();
            for (const e3 of this.events) e3.listener?.dispose();
            this.events = [];
          }
        }
        t2.EventMultiplexer = b, t2.DynamicListEventMultiplexer = class {
          constructor(e3, t3, s3, r3) {
            this._store = new i.DisposableStore();
            const n2 = this._store.add(new b()), o2 = this._store.add(new i.DisposableMap());
            function a2(e4) {
              o2.set(e4, n2.add(r3(e4)));
            }
            for (const t4 of e3) a2(t4);
            this._store.add(t3(((e4) => {
              a2(e4);
            }))), this._store.add(s3(((e4) => {
              o2.deleteAndDispose(e4);
            }))), this.event = n2.event;
          }
          dispose() {
            this._store.dispose();
          }
        }, t2.EventBufferer = class {
          constructor() {
            this.data = [];
          }
          wrapEvent(e3, t3, s3) {
            return (r3, n2, i2) => e3(((e4) => {
              const i3 = this.data[this.data.length - 1];
              if (!t3) return void (i3 ? i3.buffers.push((() => r3.call(n2, e4))) : r3.call(n2, e4));
              const o2 = i3;
              o2 ? (o2.items ??= [], o2.items.push(e4), 0 === o2.buffers.length && i3.buffers.push((() => {
                o2.reducedResult ??= s3 ? o2.items.reduce(t3, s3) : o2.items.reduce(t3), r3.call(n2, o2.reducedResult);
              }))) : r3.call(n2, t3(s3, e4));
            }), void 0, i2);
          }
          bufferEvents(e3) {
            const t3 = { buffers: new Array() };
            this.data.push(t3);
            const s3 = e3();
            return this.data.pop(), t3.buffers.forEach(((e4) => e4())), s3;
          }
        }, t2.Relay = class {
          constructor() {
            this.listening = false, this.inputEvent = l.None, this.inputEventListener = i.Disposable.None, this.emitter = new m({ onDidAddFirstListener: () => {
              this.listening = true, this.inputEventListener = this.inputEvent(this.emitter.fire, this.emitter);
            }, onDidRemoveLastListener: () => {
              this.listening = false, this.inputEventListener.dispose();
            } }), this.event = this.emitter.event;
          }
          set input(e3) {
            this.inputEvent = e3, this.listening && (this.inputEventListener.dispose(), this.inputEventListener = e3(this.emitter.fire, this.emitter));
          }
          dispose() {
            this.inputEventListener.dispose(), this.emitter.dispose();
          }
        }, t2.ValueWithChangeEvent = class {
          static const(e3) {
            return new E(e3);
          }
          constructor(e3) {
            this._value = e3, this._onDidChange = new m(), this.onDidChange = this._onDidChange.event;
          }
          get value() {
            return this._value;
          }
          set value(e3) {
            e3 !== this._value && (this._value = e3, this._onDidChange.fire(void 0));
          }
        };
        class E {
          constructor(e3) {
            this.value = e3, this.onDidChange = l.None;
          }
        }
      }, 355: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.createSingleCallFunction = function(e3, t3) {
          const s2 = this;
          let r2, n = false;
          return function() {
            if (n) return r2;
            if (n = true, t3) try {
              r2 = e3.apply(s2, arguments);
            } finally {
              t3();
            }
            else r2 = e3.apply(s2, arguments);
            return r2;
          };
        };
      }, 956: (e2, t2) => {
        var s2;
        Object.defineProperty(t2, "__esModule", { value: true }), t2.Iterable = void 0, (function(e3) {
          function t3(e4) {
            return e4 && "object" == typeof e4 && "function" == typeof e4[Symbol.iterator];
          }
          e3.is = t3;
          const s3 = Object.freeze([]);
          function* r2(e4) {
            yield e4;
          }
          e3.empty = function() {
            return s3;
          }, e3.single = r2, e3.wrap = function(e4) {
            return t3(e4) ? e4 : r2(e4);
          }, e3.from = function(e4) {
            return e4 || s3;
          }, e3.reverse = function* (e4) {
            for (let t4 = e4.length - 1; t4 >= 0; t4--) yield e4[t4];
          }, e3.isEmpty = function(e4) {
            return !e4 || true === e4[Symbol.iterator]().next().done;
          }, e3.first = function(e4) {
            return e4[Symbol.iterator]().next().value;
          }, e3.some = function(e4, t4) {
            let s4 = 0;
            for (const r3 of e4) if (t4(r3, s4++)) return true;
            return false;
          }, e3.find = function(e4, t4) {
            for (const s4 of e4) if (t4(s4)) return s4;
          }, e3.filter = function* (e4, t4) {
            for (const s4 of e4) t4(s4) && (yield s4);
          }, e3.map = function* (e4, t4) {
            let s4 = 0;
            for (const r3 of e4) yield t4(r3, s4++);
          }, e3.flatMap = function* (e4, t4) {
            let s4 = 0;
            for (const r3 of e4) yield* t4(r3, s4++);
          }, e3.concat = function* (...e4) {
            for (const t4 of e4) yield* t4;
          }, e3.reduce = function(e4, t4, s4) {
            let r3 = s4;
            for (const s5 of e4) r3 = t4(r3, s5);
            return r3;
          }, e3.slice = function* (e4, t4, s4 = e4.length) {
            for (t4 < 0 && (t4 += e4.length), s4 < 0 ? s4 += e4.length : s4 > e4.length && (s4 = e4.length); t4 < s4; t4++) yield e4[t4];
          }, e3.consume = function(t4, s4 = Number.POSITIVE_INFINITY) {
            const r3 = [];
            if (0 === s4) return [r3, t4];
            const n = t4[Symbol.iterator]();
            for (let t5 = 0; t5 < s4; t5++) {
              const t6 = n.next();
              if (t6.done) return [r3, e3.empty()];
              r3.push(t6.value);
            }
            return [r3, { [Symbol.iterator]: () => n }];
          }, e3.asyncToArray = async function(e4) {
            const t4 = [];
            for await (const s4 of e4) t4.push(s4);
            return Promise.resolve(t4);
          };
        })(s2 || (t2.Iterable = s2 = {}));
      }, 540: (e2, t2, s2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.DisposableMap = t2.ImmortalReference = t2.AsyncReferenceCollection = t2.ReferenceCollection = t2.SafeDisposable = t2.RefCountedDisposable = t2.MandatoryMutableDisposable = t2.MutableDisposable = t2.Disposable = t2.DisposableStore = t2.DisposableTracker = void 0, t2.setDisposableTracker = function(e3) {
          l = e3;
        }, t2.trackDisposable = h, t2.markAsDisposed = u, t2.markAsSingleton = function(e3) {
          return l?.markAsSingleton(e3), e3;
        }, t2.isDisposable = f, t2.dispose = p, t2.disposeIfDisposable = function(e3) {
          for (const t3 of e3) f(t3) && t3.dispose();
          return [];
        }, t2.combinedDisposable = function(...e3) {
          const t3 = _((() => p(e3)));
          return (function(e4, t4) {
            if (l) for (const s3 of e4) l.setParent(s3, t4);
          })(e3, t3), t3;
        }, t2.toDisposable = _, t2.disposeOnReturn = function(e3) {
          const t3 = new v();
          try {
            e3(t3);
          } finally {
            t3.dispose();
          }
        };
        const r2 = s2(732), n = s2(33), i = s2(714), o = s2(355), a = s2(956);
        let l = null;
        class c {
          constructor() {
            this.livingDisposables = /* @__PURE__ */ new Map();
          }
          static {
            this.idx = 0;
          }
          getDisposableData(e3) {
            let t3 = this.livingDisposables.get(e3);
            return t3 || (t3 = { parent: null, source: null, isSingleton: false, value: e3, idx: c.idx++ }, this.livingDisposables.set(e3, t3)), t3;
          }
          trackDisposable(e3) {
            const t3 = this.getDisposableData(e3);
            t3.source || (t3.source = new Error().stack);
          }
          setParent(e3, t3) {
            this.getDisposableData(e3).parent = t3;
          }
          markAsDisposed(e3) {
            this.livingDisposables.delete(e3);
          }
          markAsSingleton(e3) {
            this.getDisposableData(e3).isSingleton = true;
          }
          getRootParent(e3, t3) {
            const s3 = t3.get(e3);
            if (s3) return s3;
            const r3 = e3.parent ? this.getRootParent(this.getDisposableData(e3.parent), t3) : e3;
            return t3.set(e3, r3), r3;
          }
          getTrackedDisposables() {
            const e3 = /* @__PURE__ */ new Map();
            return [...this.livingDisposables.entries()].filter((([, t3]) => null !== t3.source && !this.getRootParent(t3, e3).isSingleton)).flatMap((([e4]) => e4));
          }
          computeLeakingDisposables(e3 = 10, t3) {
            let s3;
            if (t3) s3 = t3;
            else {
              const e4 = /* @__PURE__ */ new Map(), t4 = [...this.livingDisposables.values()].filter(((t5) => null !== t5.source && !this.getRootParent(t5, e4).isSingleton));
              if (0 === t4.length) return;
              const r3 = new Set(t4.map(((e5) => e5.value)));
              if (s3 = t4.filter(((e5) => !(e5.parent && r3.has(e5.parent)))), 0 === s3.length) throw new Error("There are cyclic diposable chains!");
            }
            if (!s3) return;
            function o2(e4) {
              const t4 = e4.source.split("\n").map(((e5) => e5.trim().replace("at ", ""))).filter(((e5) => "" !== e5));
              return (function(e5, t5) {
                for (; e5.length > 0 && t5.some(((t6) => "string" == typeof t6 ? t6 === e5[0] : e5[0].match(t6))); ) e5.shift();
              })(t4, ["Error", /^trackDisposable \(.*\)$/, /^DisposableTracker.trackDisposable \(.*\)$/]), t4.reverse();
            }
            const a2 = new i.SetMap();
            for (const e4 of s3) {
              const t4 = o2(e4);
              for (let s4 = 0; s4 <= t4.length; s4++) a2.add(t4.slice(0, s4).join("\n"), e4);
            }
            s3.sort((0, r2.compareBy)(((e4) => e4.idx), r2.numberComparator));
            let l2 = "", c2 = 0;
            for (const t4 of s3.slice(0, e3)) {
              c2++;
              const e4 = o2(t4), r3 = [];
              for (let t5 = 0; t5 < e4.length; t5++) {
                let i2 = e4[t5];
                i2 = `(shared with ${a2.get(e4.slice(0, t5 + 1).join("\n")).size}/${s3.length} leaks) at ${i2}`;
                const l3 = a2.get(e4.slice(0, t5).join("\n")), c3 = (0, n.groupBy)([...l3].map(((e5) => o2(e5)[t5])), ((e5) => e5));
                delete c3[e4[t5]];
                for (const [e5, t6] of Object.entries(c3)) r3.unshift(`    - stacktraces of ${t6.length} other leaks continue with ${e5}`);
                r3.unshift(i2);
              }
              l2 += `


==================== Leaking disposable ${c2}/${s3.length}: ${t4.value.constructor.name} ====================
${r3.join("\n")}
============================================================

`;
            }
            return s3.length > e3 && (l2 += `


... and ${s3.length - e3} more leaking disposables

`), { leaks: s3, details: l2 };
          }
        }
        function h(e3) {
          return l?.trackDisposable(e3), e3;
        }
        function u(e3) {
          l?.markAsDisposed(e3);
        }
        function d(e3, t3) {
          l?.setParent(e3, t3);
        }
        function f(e3) {
          return "object" == typeof e3 && null !== e3 && "function" == typeof e3.dispose && 0 === e3.dispose.length;
        }
        function p(e3) {
          if (a.Iterable.is(e3)) {
            const t3 = [];
            for (const s3 of e3) if (s3) try {
              s3.dispose();
            } catch (e4) {
              t3.push(e4);
            }
            if (1 === t3.length) throw t3[0];
            if (t3.length > 1) throw new AggregateError(t3, "Encountered errors while disposing of store");
            return Array.isArray(e3) ? [] : e3;
          }
          if (e3) return e3.dispose(), e3;
        }
        function _(e3) {
          const t3 = h({ dispose: (0, o.createSingleCallFunction)((() => {
            u(t3), e3();
          })) });
          return t3;
        }
        t2.DisposableTracker = c;
        class v {
          static {
            this.DISABLE_DISPOSED_WARNING = false;
          }
          constructor() {
            this._toDispose = /* @__PURE__ */ new Set(), this._isDisposed = false, h(this);
          }
          dispose() {
            this._isDisposed || (u(this), this._isDisposed = true, this.clear());
          }
          get isDisposed() {
            return this._isDisposed;
          }
          clear() {
            if (0 !== this._toDispose.size) try {
              p(this._toDispose);
            } finally {
              this._toDispose.clear();
            }
          }
          add(e3) {
            if (!e3) return e3;
            if (e3 === this) throw new Error("Cannot register a disposable on itself!");
            return d(e3, this), this._isDisposed ? v.DISABLE_DISPOSED_WARNING || console.warn(new Error("Trying to add a disposable to a DisposableStore that has already been disposed of. The added object will be leaked!").stack) : this._toDispose.add(e3), e3;
          }
          delete(e3) {
            if (e3) {
              if (e3 === this) throw new Error("Cannot dispose a disposable on itself!");
              this._toDispose.delete(e3), e3.dispose();
            }
          }
          deleteAndLeak(e3) {
            e3 && this._toDispose.has(e3) && (this._toDispose.delete(e3), d(e3, null));
          }
        }
        t2.DisposableStore = v;
        class m {
          static {
            this.None = Object.freeze({ dispose() {
            } });
          }
          constructor() {
            this._store = new v(), h(this), d(this._store, this);
          }
          dispose() {
            u(this), this._store.dispose();
          }
          _register(e3) {
            if (e3 === this) throw new Error("Cannot register a disposable on itself!");
            return this._store.add(e3);
          }
        }
        t2.Disposable = m;
        class g {
          constructor() {
            this._isDisposed = false, h(this);
          }
          get value() {
            return this._isDisposed ? void 0 : this._value;
          }
          set value(e3) {
            this._isDisposed || e3 === this._value || (this._value?.dispose(), e3 && d(e3, this), this._value = e3);
          }
          clear() {
            this.value = void 0;
          }
          dispose() {
            this._isDisposed = true, u(this), this._value?.dispose(), this._value = void 0;
          }
          clearAndLeak() {
            const e3 = this._value;
            return this._value = void 0, e3 && d(e3, null), e3;
          }
        }
        t2.MutableDisposable = g, t2.MandatoryMutableDisposable = class {
          constructor(e3) {
            this._disposable = new g(), this._isDisposed = false, this._disposable.value = e3;
          }
          get value() {
            return this._disposable.value;
          }
          set value(e3) {
            this._isDisposed || e3 === this._disposable.value || (this._disposable.value = e3);
          }
          dispose() {
            this._isDisposed = true, this._disposable.dispose();
          }
        }, t2.RefCountedDisposable = class {
          constructor(e3) {
            this._disposable = e3, this._counter = 1;
          }
          acquire() {
            return this._counter++, this;
          }
          release() {
            return 0 == --this._counter && this._disposable.dispose(), this;
          }
        }, t2.SafeDisposable = class {
          constructor() {
            this.dispose = () => {
            }, this.unset = () => {
            }, this.isset = () => false, h(this);
          }
          set(e3) {
            let t3 = e3;
            return this.unset = () => t3 = void 0, this.isset = () => void 0 !== t3, this.dispose = () => {
              t3 && (t3(), t3 = void 0, u(this));
            }, this;
          }
        }, t2.ReferenceCollection = class {
          constructor() {
            this.references = /* @__PURE__ */ new Map();
          }
          acquire(e3, ...t3) {
            let s3 = this.references.get(e3);
            s3 || (s3 = { counter: 0, object: this.createReferencedObject(e3, ...t3) }, this.references.set(e3, s3));
            const { object: r3 } = s3, n2 = (0, o.createSingleCallFunction)((() => {
              0 == --s3.counter && (this.destroyReferencedObject(e3, s3.object), this.references.delete(e3));
            }));
            return s3.counter++, { object: r3, dispose: n2 };
          }
        }, t2.AsyncReferenceCollection = class {
          constructor(e3) {
            this.referenceCollection = e3;
          }
          async acquire(e3, ...t3) {
            const s3 = this.referenceCollection.acquire(e3, ...t3);
            try {
              return { object: await s3.object, dispose: () => s3.dispose() };
            } catch (e4) {
              throw s3.dispose(), e4;
            }
          }
        }, t2.ImmortalReference = class {
          constructor(e3) {
            this.object = e3;
          }
          dispose() {
          }
        };
        class y {
          constructor() {
            this._store = /* @__PURE__ */ new Map(), this._isDisposed = false, h(this);
          }
          dispose() {
            u(this), this._isDisposed = true, this.clearAndDisposeAll();
          }
          clearAndDisposeAll() {
            if (this._store.size) try {
              p(this._store.values());
            } finally {
              this._store.clear();
            }
          }
          has(e3) {
            return this._store.has(e3);
          }
          get size() {
            return this._store.size;
          }
          get(e3) {
            return this._store.get(e3);
          }
          set(e3, t3, s3 = false) {
            this._isDisposed && console.warn(new Error("Trying to add a disposable to a DisposableMap that has already been disposed of. The added object will be leaked!").stack), s3 || this._store.get(e3)?.dispose(), this._store.set(e3, t3);
          }
          deleteAndDispose(e3) {
            this._store.get(e3)?.dispose(), this._store.delete(e3);
          }
          deleteAndLeak(e3) {
            const t3 = this._store.get(e3);
            return this._store.delete(e3), t3;
          }
          keys() {
            return this._store.keys();
          }
          values() {
            return this._store.values();
          }
          [Symbol.iterator]() {
            return this._store[Symbol.iterator]();
          }
        }
        t2.DisposableMap = y;
      }, 711: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.LinkedList = void 0;
        class s2 {
          static {
            this.Undefined = new s2(void 0);
          }
          constructor(e3) {
            this.element = e3, this.next = s2.Undefined, this.prev = s2.Undefined;
          }
        }
        class r2 {
          constructor() {
            this._first = s2.Undefined, this._last = s2.Undefined, this._size = 0;
          }
          get size() {
            return this._size;
          }
          isEmpty() {
            return this._first === s2.Undefined;
          }
          clear() {
            let e3 = this._first;
            for (; e3 !== s2.Undefined; ) {
              const t3 = e3.next;
              e3.prev = s2.Undefined, e3.next = s2.Undefined, e3 = t3;
            }
            this._first = s2.Undefined, this._last = s2.Undefined, this._size = 0;
          }
          unshift(e3) {
            return this._insert(e3, false);
          }
          push(e3) {
            return this._insert(e3, true);
          }
          _insert(e3, t3) {
            const r3 = new s2(e3);
            if (this._first === s2.Undefined) this._first = r3, this._last = r3;
            else if (t3) {
              const e4 = this._last;
              this._last = r3, r3.prev = e4, e4.next = r3;
            } else {
              const e4 = this._first;
              this._first = r3, r3.next = e4, e4.prev = r3;
            }
            this._size += 1;
            let n = false;
            return () => {
              n || (n = true, this._remove(r3));
            };
          }
          shift() {
            if (this._first !== s2.Undefined) {
              const e3 = this._first.element;
              return this._remove(this._first), e3;
            }
          }
          pop() {
            if (this._last !== s2.Undefined) {
              const e3 = this._last.element;
              return this._remove(this._last), e3;
            }
          }
          _remove(e3) {
            if (e3.prev !== s2.Undefined && e3.next !== s2.Undefined) {
              const t3 = e3.prev;
              t3.next = e3.next, e3.next.prev = t3;
            } else e3.prev === s2.Undefined && e3.next === s2.Undefined ? (this._first = s2.Undefined, this._last = s2.Undefined) : e3.next === s2.Undefined ? (this._last = this._last.prev, this._last.next = s2.Undefined) : e3.prev === s2.Undefined && (this._first = this._first.next, this._first.prev = s2.Undefined);
            this._size -= 1;
          }
          *[Symbol.iterator]() {
            let e3 = this._first;
            for (; e3 !== s2.Undefined; ) yield e3.element, e3 = e3.next;
          }
        }
        t2.LinkedList = r2;
      }, 714: (e2, t2) => {
        var s2;
        Object.defineProperty(t2, "__esModule", { value: true }), t2.SetMap = t2.BidirectionalMap = t2.CounterSet = t2.Touch = void 0, t2.getOrSet = function(e3, t3, s3) {
          let r2 = e3.get(t3);
          return void 0 === r2 && (r2 = s3, e3.set(t3, r2)), r2;
        }, t2.mapToString = function(e3) {
          const t3 = [];
          return e3.forEach(((e4, s3) => {
            t3.push(`${s3} => ${e4}`);
          })), `Map(${e3.size}) {${t3.join(", ")}}`;
        }, t2.setToString = function(e3) {
          const t3 = [];
          return e3.forEach(((e4) => {
            t3.push(e4);
          })), `Set(${e3.size}) {${t3.join(", ")}}`;
        }, t2.mapsStrictEqualIgnoreOrder = function(e3, t3) {
          if (e3 === t3) return true;
          if (e3.size !== t3.size) return false;
          for (const [s3, r2] of e3) if (!t3.has(s3) || t3.get(s3) !== r2) return false;
          for (const [s3] of t3) if (!e3.has(s3)) return false;
          return true;
        }, (function(e3) {
          e3[e3.None = 0] = "None", e3[e3.AsOld = 1] = "AsOld", e3[e3.AsNew = 2] = "AsNew";
        })(s2 || (t2.Touch = s2 = {})), t2.CounterSet = class {
          constructor() {
            this.map = /* @__PURE__ */ new Map();
          }
          add(e3) {
            return this.map.set(e3, (this.map.get(e3) || 0) + 1), this;
          }
          delete(e3) {
            let t3 = this.map.get(e3) || 0;
            return 0 !== t3 && (t3--, 0 === t3 ? this.map.delete(e3) : this.map.set(e3, t3), true);
          }
          has(e3) {
            return this.map.has(e3);
          }
        }, t2.BidirectionalMap = class {
          constructor(e3) {
            if (this._m1 = /* @__PURE__ */ new Map(), this._m2 = /* @__PURE__ */ new Map(), e3) for (const [t3, s3] of e3) this.set(t3, s3);
          }
          clear() {
            this._m1.clear(), this._m2.clear();
          }
          set(e3, t3) {
            this._m1.set(e3, t3), this._m2.set(t3, e3);
          }
          get(e3) {
            return this._m1.get(e3);
          }
          getKey(e3) {
            return this._m2.get(e3);
          }
          delete(e3) {
            const t3 = this._m1.get(e3);
            return void 0 !== t3 && (this._m1.delete(e3), this._m2.delete(t3), true);
          }
          forEach(e3, t3) {
            this._m1.forEach(((s3, r2) => {
              e3.call(t3, s3, r2, this);
            }));
          }
          keys() {
            return this._m1.keys();
          }
          values() {
            return this._m1.values();
          }
        }, t2.SetMap = class {
          constructor() {
            this.map = /* @__PURE__ */ new Map();
          }
          add(e3, t3) {
            let s3 = this.map.get(e3);
            s3 || (s3 = /* @__PURE__ */ new Set(), this.map.set(e3, s3)), s3.add(t3);
          }
          delete(e3, t3) {
            const s3 = this.map.get(e3);
            s3 && (s3.delete(t3), 0 === s3.size && this.map.delete(e3));
          }
          forEach(e3, t3) {
            const s3 = this.map.get(e3);
            s3 && s3.forEach(t3);
          }
          get(e3) {
            return this.map.get(e3) || /* @__PURE__ */ new Set();
          }
        };
      }, 79: (e2, t2) => {
        Object.defineProperty(t2, "__esModule", { value: true }), t2.StopWatch = void 0;
        const s2 = globalThis.performance && "function" == typeof globalThis.performance.now;
        class r2 {
          static create(e3) {
            return new r2(e3);
          }
          constructor(e3) {
            this._now = s2 && false === e3 ? Date.now : globalThis.performance.now.bind(globalThis.performance), this._startTime = this._now(), this._stopTime = -1;
          }
          stop() {
            this._stopTime = this._now();
          }
          reset() {
            this._startTime = this._now(), this._stopTime = -1;
          }
          elapsed() {
            return -1 !== this._stopTime ? this._stopTime - this._startTime : this._now() - this._startTime;
          }
        }
        t2.StopWatch = r2;
      } }, t = {};
      function s(r2) {
        var n = t[r2];
        if (void 0 !== n) return n.exports;
        var i = t[r2] = { exports: {} };
        return e[r2](i, i.exports, s), i.exports;
      }
      var r = {};
      return (() => {
        var e2 = r;
        Object.defineProperty(e2, "__esModule", { value: true }), e2.Unicode11Addon = void 0;
        const t2 = s(384);
        e2.Unicode11Addon = class {
          activate(e3) {
            e3.unicode.register(new t2.UnicodeV11());
          }
          dispose() {
          }
        };
      })(), r;
    })()));
  }
});

// src/hub/main.ts
import fs47 from "node:fs/promises";
import fsSync from "node:fs";
import path45 from "node:path";
import crypto14 from "node:crypto";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// src/core/paths.ts
import os from "node:os";
import path from "node:path";
var SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
function assertSessionId(sid) {
  if (typeof sid !== "string" || !SESSION_ID_RE.test(sid)) {
    throw new Error(`Invalid session id: ${JSON.stringify(sid)}`);
  }
}
var memo = null;
function paths() {
  const raw = process.env.AI_CHAT_CENTER_HOME ?? path.join(os.homedir(), ".ai-chat-center");
  const from = path.isAbsolute(raw) ? raw : `${process.cwd()}\0${raw}`;
  if (memo?.from === from) return memo.value;
  const value = build(path.resolve(raw));
  memo = { from, value };
  return value;
}
function build(home) {
  return {
    home,
    token: path.join(home, "token"),
    secret: path.join(home, "install-secret"),
    hubJson: path.join(home, "hub.json"),
    config: path.join(home, "config.json"),
    sessionsDir: path.join(home, "sessions"),
    inboxDir: (sid) => (assertSessionId(sid), path.join(home, "inbox", sid)),
    sessionLock: (sid) => (assertSessionId(sid), path.join(home, "sessions", `${sid}.lock`)),
    waiterLock: (sid) => (assertSessionId(sid), path.join(home, "waiters", `${sid}.lock`)),
    waitingFile: (sid) => (assertSessionId(sid), path.join(home, "waiting", `${sid}.json`)),
    busyFile: (sid) => (assertSessionId(sid), path.join(home, "busy", sid)),
    turnFile: (sid) => (assertSessionId(sid), path.join(home, "turns", `${sid}.json`)),
    deliveredFile: (sid) => (assertSessionId(sid), path.join(home, "delivered", `${sid}.json`)),
    questionsDir: (sid) => (assertSessionId(sid), path.join(home, "questions", sid)),
    namesFile: (sid) => (assertSessionId(sid), path.join(home, "names", `${sid}.json`)),
    pinsFile: (sid) => (assertSessionId(sid), path.join(home, "pins", `${sid}.json`)),
    metaFile: (sid) => (assertSessionId(sid), path.join(home, "meta", `${sid}.json`)),
    suggestionFile: (sid) => (assertSessionId(sid), path.join(home, "suggestions", `${sid}.json`)),
    sideQuestionsFile: (sid) => (assertSessionId(sid), path.join(home, "side-questions", `${sid}.json`)),
    skillsFile: (sid) => (assertSessionId(sid), path.join(home, "skills", `${sid}.json`)),
    sideAnswersDir: (sid) => (assertSessionId(sid), path.join(home, "side-answers", sid)),
    backgroundsDir: path.join(home, "backgrounds"),
    backgroundFile: (sid) => (assertSessionId(sid), path.join(home, "backgrounds", `${sid}.json`)),
    presenceFile: path.join(home, "app-presence.json"),
    attachmentsDir: path.join(home, "attachments"),
    usageFile: path.join(home, "usage.json"),
    statuslineFile: path.join(home, "statusline.json"),
    statuslineScript: path.join(home, "bin", "statusline.mjs"),
    logDir: path.join(home, "logs"),
    /** Pids of the hub's open terminals (terminal mode), reaped by the next hub. */
    terminalsFile: path.join(home, "terminals.json")
  };
}

// src/core/fsAtomic.ts
import fs from "node:fs/promises";
import path2 from "node:path";
import crypto from "node:crypto";
var DIR_MODE = 448;
var FILE_MODE = 384;
async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true, mode: DIR_MODE });
}
var TRANSIENT = /* @__PURE__ */ new Set(["EPERM", "EBUSY", "EACCES"]);
var RETRIES = 5;
async function withFsRetry(op) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await op();
    } catch (e) {
      if (attempt >= RETRIES || !TRANSIENT.has(e.code ?? "")) throw e;
      await new Promise((r) => setTimeout(r, 20 + Math.floor(Math.random() * 31)));
    }
  }
}
function removeFile(file) {
  return withFsRetry(() => fs.rm(file, { force: true }));
}
async function writeJsonAtomic(file, data) {
  await ensureDir(path2.dirname(file));
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  try {
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), { encoding: "utf8", mode: FILE_MODE });
    await withFsRetry(() => fs.rename(tmp, file));
  } catch (e) {
    await fs.rm(tmp, { force: true });
    throw e;
  }
}
async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return null;
  }
}
var plainReader = {
  json: readJson,
  text: (file) => fs.readFile(file, "utf8").catch(() => null),
  dir: (dir) => fs.readdir(dir)
};

// src/core/logFile.ts
import fs2 from "node:fs";

// src/shared/redact.ts
var ANSI = [
  // OSC, DCS, PM, APC end at the next ESC: a lazy match across ESCs rescanned the rest of the text from every
  // opener without a terminator (quadratic). An opener left alone is removed by the two-byte rule below.
  /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g,
  // OSC (window title, hyperlinks)
  /\x1b[P^_][^\x1b]*\x1b\\/g,
  // DCS, PM, APC
  /\x1b\[[0-?]*[ -/]*[@-~]/g,
  // CSI (colours, cursor)
  /\x1b[()*+][0-9A-Za-z]/g,
  // character sets
  /\x1b[@-Z\\-_=>78]/g
  // other two-byte escapes
];
var CONTROL = /[\x00-\x08\x0b-\x1f\x7f]/g;
var SECRET_SHAPES = [
  /([#?&](?:token|pair)=)([0-9a-fA-F]{64})(?![0-9A-Za-z_-])/g,
  /(AI Chat Center key: *)(\S+)/g,
  /(\[AI Chat Center message id=[^\]\s]+ key=)(?!\[redacted\])([^\]\s]+)/g
];
var LINK_VALUE_LEN = 64;
var CUT_LINK_VALUE = /[#?&](?:token|pair)=([0-9a-fA-F]{1,63})$/i;
var HEX_HEAD = /^[0-9a-fA-F]+/;
function cutLinkRest(prev, line, indent = 0) {
  const cut2 = CUT_LINK_VALUE.exec(prev.trimEnd());
  if (!cut2) return 0;
  const head = HEX_HEAD.exec(line.slice(indent));
  return head && cut2[1].length + head[0].length === LINK_VALUE_LEN ? head[0].length : 0;
}
function cutLinkHead(line, next, nextIndent = 0) {
  return cutLinkRest(line, next, nextIndent) > 0 ? CUT_LINK_VALUE.exec(line.trimEnd())?.[1].length ?? 0 : 0;
}
function cutLinkRuns(lines2) {
  const out = /* @__PURE__ */ new Map();
  for (let i = 0; i < lines2.length; i++) {
    const end = lines2[i].trimEnd();
    const cut2 = CUT_LINK_VALUE.exec(end);
    if (!cut2) continue;
    const found = [[i, [end.length - cut2[1].length, end.length]]];
    let total = cut2[1].length;
    for (let j = i + 1; j < lines2.length && total < LINK_VALUE_LEN; j++) {
      const indent = lines2[j].length - lines2[j].trimStart().length;
      const head = HEX_HEAD.exec(lines2[j].slice(indent));
      if (!head) break;
      total += head[0].length;
      found.push([j, [indent, indent + head[0].length]]);
      if (indent + head[0].length < lines2[j].trimEnd().length) break;
    }
    if (total !== LINK_VALUE_LEN || found.length < 3) continue;
    for (const [k, r] of found) out.set(k, [...out.get(k) ?? [], r]);
  }
  return out;
}
function secretShapeRanges(text) {
  const out = [];
  for (const re of SECRET_SHAPES) {
    for (const m of text.matchAll(new RegExp(re.source, re.flags))) {
      const start = m.index + m[1].length;
      out.push([start, start + m[2].length]);
    }
  }
  return out;
}
function stripTerminalCodes(raw) {
  let s = raw;
  for (const re of ANSI) s = s.replace(re, "");
  return s.replace(/\r\n?/g, "\n").replace(CONTROL, "");
}
var LINK_VALUE_MASK = "\u2022\u2022\u2022\u2022";
function redactSecretShapes(text) {
  let s = text;
  if (/[#?&](?:token|pair)=/i.test(s)) {
    const lines2 = s.split("\n");
    const cuts = [];
    for (let i = 1; i < lines2.length; i++) {
      const indent = lines2[i].length - lines2[i].trimStart().length;
      const rest = cutLinkRest(lines2[i - 1], lines2[i], indent);
      if (rest > 0) cuts.push({ i, head: cutLinkHead(lines2[i - 1], lines2[i], indent), rest, indent });
    }
    for (const { i, head, rest, indent } of cuts) {
      lines2[i] = lines2[i].slice(0, indent) + LINK_VALUE_MASK + lines2[i].slice(indent + rest);
      const prev = lines2[i - 1].trimEnd();
      lines2[i - 1] = prev.slice(0, prev.length - head) + LINK_VALUE_MASK;
    }
    for (const [i, ranges] of cutLinkRuns(lines2)) {
      for (const [a, b] of [...ranges].sort((x, y) => y[0] - x[0])) lines2[i] = lines2[i].slice(0, a) + LINK_VALUE_MASK + lines2[i].slice(b);
    }
    s = lines2.join("\n");
  }
  const [link2, ...keys] = SECRET_SHAPES;
  s = s.replace(link2, `$1${LINK_VALUE_MASK}`);
  for (const re of keys) s = s.replace(re, "$1[redacted]");
  return s;
}
function redactAppSecrets(text, secrets = []) {
  let s = redactSecretShapes(text);
  for (const secret of secrets) if (secret && secret.length >= 8) s = s.split(secret).join("[redacted]");
  return s;
}
var APP_BLOCK = /\[AI Chat Center message id=[^\]\s]+(?: key=[^\]\s]+)?\]\n([\s\S]*?)\n\[\/AI Chat Center message\]|\[AI Chat Center message(?: [^\]\n]*)?\]|\[\/AI Chat Center message\]/g;
var unescapeBody = (t) => t.replace(/\[(\\*)\\\/AI Chat Center message\]/g, "[$1/AI Chat Center message]");
function stripAppBlocks(text) {
  if (!text.includes("AI Chat Center message")) return text;
  return text.replace(APP_BLOCK, (_m, body2) => body2 === void 0 ? "" : unescapeBody(body2)).trim();
}

// src/core/logFile.ts
var LOG_MAX_BYTES = 5 * 1024 * 1024;
var LOG_CHECK_EVERY = 200;
function sizeOf(file) {
  try {
    return fs2.statSync(file).size;
  } catch {
    return 0;
  }
}
function createLogWriter(file, opts = {}) {
  const maxBytes = opts.maxBytes ?? LOG_MAX_BYTES;
  const checkEvery = opts.checkEvery ?? LOG_CHECK_EVERY;
  const now = opts.now ?? (() => /* @__PURE__ */ new Date());
  let size = null;
  let writes = 0;
  const rotateIfDue = () => {
    if (size === null || size >= maxBytes || writes >= checkEvery) {
      size = sizeOf(file);
      writes = 0;
    }
    if (size < maxBytes) return;
    try {
      fs2.renameSync(file, `${file}.1`);
    } catch {
    }
    size = sizeOf(file);
  };
  return (line) => {
    try {
      rotateIfDue();
      const text = `${now().toISOString()} ${redactSecretShapes(line)}
`;
      fs2.appendFileSync(file, text, { mode: FILE_MODE });
      size = (size ?? 0) + Buffer.byteLength(text);
      writes++;
    } catch {
    }
  };
}
function repeatFilter(log, opts = {}) {
  const everyMs = opts.everyMs ?? 6e4;
  const now = opts.now ?? Date.now;
  let last = null;
  let held = 0;
  let notedAt = 0;
  const note = () => {
    if (held > 0) log(`(previous line repeated ${held} more times)`);
    held = 0;
  };
  return (m) => {
    const t = now();
    if (m === last) {
      held++;
      if (t - notedAt >= everyMs) {
        note();
        notedAt = t;
      }
      return;
    }
    note();
    log(m);
    last = m;
    notedAt = t;
  };
}

// src/core/healthProof.ts
import crypto2 from "node:crypto";
var CHALLENGE_RE = /^[0-9a-f]{32}$/;
var newChallenge = () => crypto2.randomBytes(16).toString("hex");
function healthProof(token, challenge, port, pid, version) {
  return crypto2.createHmac("sha256", token).update(`${challenge}|${port}|${pid}|${version}`).digest("hex");
}
function proofMatches(token, challenge, port, answer) {
  const want = Buffer.from(healthProof(token, challenge, port, answer.pid, answer.version));
  const got = Buffer.from(String(answer.proof));
  return want.length === got.length && crypto2.timingSafeEqual(want, got);
}

// src/core/pins.ts
async function isPinned(sid, read2 = plainReader) {
  const d = await read2.json(paths().pinsFile(sid));
  return d?.pinned === true;
}
async function setPinned(sid, pinned) {
  const file = paths().pinsFile(sid);
  if (pinned) await writeJsonAtomic(file, { pinned: true });
  else await removeFile(file);
}

// src/core/names.ts
var MAX_DISPLAY_NAME = 80;
function validDisplayName(v) {
  if (typeof v !== "string") return null;
  if (v === "") return "";
  if (v !== v.trim() || v.length > MAX_DISPLAY_NAME) return null;
  return v;
}
async function getDisplayName(sid, read2 = plainReader) {
  const d = await read2.json(paths().namesFile(sid));
  return d && typeof d.name === "string" && validDisplayName(d.name) ? d.name : null;
}
async function setDisplayName(sid, name) {
  const file = paths().namesFile(sid);
  if (name === "") await removeFile(file);
  else await writeJsonAtomic(file, { name });
}

// src/core/sideQuestions.ts
import fs3 from "node:fs/promises";
import path3 from "node:path";

// src/shared/sideQuestions.ts
var MAX_SIDE_QUESTION = 1e3;
var MAX_SIDE_QUESTIONS = 50;
function sideQuestionOf(text) {
  const m = /^\s*\/btw(?:\s+([\s\S]*))?$/i.exec(text);
  return m ? (m[1] ?? "").trim() : null;
}
var UNSAFE = /[\x00-\x1f\x7f-\x9f\u2028\u2029]+|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
var INVISIBLE = new RegExp("(?!\\u200d)\\p{Cf}", "gu");
function cleanSideQuestion(v) {
  if (typeof v !== "string") return null;
  const s = v.replace(UNSAFE, " ").replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
  return s && s.length <= MAX_SIDE_QUESTION ? s : null;
}

// src/core/sideQuestions.ts
var MAX_SIDE_ANSWER = 2e5;
var activeSides = /* @__PURE__ */ new Set();
var PANEL_GRACE_MS = 5e3;
var panels = /* @__PURE__ */ new Map();
var markSidePanel = (sid, open4, now = Date.now()) => void panels.set(sid, open4 ? Infinity : now + PANEL_GRACE_MS);
var sidePanelOpen = (sid, now = Date.now()) => (panels.get(sid) ?? 0) > now;
var isEntry = (e) => {
  const q = e;
  return !!q && typeof q === "object" && typeof q.id === "string" && typeof q.at === "string" && typeof q.question === "string" && (q.status === "asking" || q.status === "answered" || q.status === "failed");
};
async function listSides(sid, read2 = plainReader) {
  const d = await read2.json(paths().sideQuestionsFile(sid));
  if (!Array.isArray(d?.items)) return [];
  return d.items.filter(isEntry).map((q) => q.status === "asking" && !activeSides.has(q.id) ? { ...q, status: "failed", reason: "interrupted" } : q);
}
async function sideSummary(sid, read2 = plainReader) {
  const list = await listSides(sid, read2);
  const last = list[list.length - 1];
  return last ? { n: list.length, rev: `${last.id}:${last.status}` } : null;
}
var chains = /* @__PURE__ */ new Map();
function change(sid, fn) {
  const file = paths().sideQuestionsFile(sid);
  const run2 = (chains.get(sid) ?? Promise.resolve()).then(async () => {
    const next = fn(await listSides(sid)).slice(-MAX_SIDE_QUESTIONS);
    if (next.length) await writeJsonAtomic(file, { items: next });
    else await removeFile(file);
  });
  const tail = run2.catch(() => {
  }).finally(() => {
    if (chains.get(sid) === tail) chains.delete(sid);
  });
  chains.set(sid, tail);
  return run2;
}
var addSide = (sid, q) => change(sid, (l) => [...l, q]);
var updateSide = (sid, id, p) => change(sid, (l) => l.map((q) => q.id === id ? { ...q, ...p } : q));
var deleteSide = (sid, id) => change(sid, (l) => l.filter((q) => q.id !== id));
var deleteSides = (sid) => change(sid, () => []);
async function copySides(from, to) {
  const old = await listSides(from);
  if (!old.length) return;
  await change(to, (l) => [...old.filter((q) => !l.some((x) => x.id === q.id)), ...l].sort((a, b) => a.at.localeCompare(b.at)));
}
var askFile = (sid) => path3.join(paths().sideAnswersDir(sid), "ask.json");
async function openAsk(sid, until2) {
  await closeAsk(sid);
  await writeJsonAtomic(askFile(sid), { until: until2 });
}
async function closeAsk(sid) {
  await fs3.rm(paths().sideAnswersDir(sid), { recursive: true, force: true });
}
async function candidates(sid) {
  const dir = paths().sideAnswersDir(sid);
  const out = [];
  for (const n of await fs3.readdir(dir).catch(() => [])) {
    if (n === "ask.json" || !n.endsWith(".json")) continue;
    const c = await readJson(path3.join(dir, n));
    if (typeof c?.text === "string") out.push(c.text);
  }
  return out;
}

// src/shared/skills.ts
var shortSkillName = (name) => name.slice(name.lastIndexOf(":") + 1) || name;
var isSkillName = (v) => typeof v === "string" && v.length <= 100 && /^[\p{L}\p{N}][\p{L}\p{N}_.:/-]*$/u.test(v);
var isAgentName = (v) => typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9_:-]{0,128}$/.test(v);
var MAX_SKILLS = 30;

// src/core/sessionSkills.ts
var RULES = 2;
var time = (iso) => iso ? Date.parse(iso) : NaN;
function summarize(facts, base) {
  const uses = new Map((base?.uses ?? []).map((u) => [u.name, { ...u }]));
  let main2 = base?.main;
  let until2 = base?.until;
  const incomplete = base ? base.incomplete === true : facts.incomplete;
  const after = time(base?.until);
  for (const l of facts.loads) {
    if (time(l.at) <= after) continue;
    let u = uses.get(l.name);
    if (!u) {
      if (uses.size >= MAX_SKILLS) {
        if (l.by === "claude" || main2) continue;
        uses.delete([...uses.keys()].at(-1));
      }
      u = { name: l.name, ...l.origin ? { origin: l.origin } : {}, firstAt: l.at, you: 0, claude: 0 };
      uses.set(l.name, u);
    }
    u[l.by]++;
    if (l.by === "you") main2 ??= l.name;
    if (!(time(l.at) <= time(until2))) until2 = l.at;
  }
  const agent = facts.agent ?? base?.agent;
  return { ...agent ? { agent } : {}, ...main2 ? { main: main2 } : {}, uses: [...uses.values()], ...until2 ? { until: until2 } : {}, ...incomplete ? { incomplete: true } : {} };
}
function roleOf(s) {
  if (s.agent) return { kind: "agent", name: s.agent };
  if (!s.main || s.incomplete) return void 0;
  const origin = s.uses.find((u) => u.name === s.main)?.origin;
  return { kind: "skill", name: s.main, ...origin ? { origin } : {} };
}
var ORIGINS = ["user", "project", "plugin", "builtin"];
var isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var isTime = (v) => typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v));
var isCount = (v) => Number.isSafeInteger(v) && v >= 0;
function checked(v) {
  if (!isRecord(v) || !Array.isArray(v.uses)) return null;
  const uses = /* @__PURE__ */ new Map();
  for (const u of v.uses) {
    if (uses.size >= MAX_SKILLS) break;
    if (!isRecord(u) || !isSkillName(u.name) || !isTime(u.firstAt) || !isCount(u.you) || !isCount(u.claude)) continue;
    uses.set(u.name, { name: u.name, ...ORIGINS.includes(u.origin) ? { origin: u.origin } : {}, firstAt: u.firstAt, you: u.you, claude: u.claude });
  }
  return {
    ...isAgentName(v.agent) ? { agent: v.agent } : {},
    ...isSkillName(v.main) && uses.has(v.main) ? { main: v.main } : {},
    uses: [...uses.values()],
    ...isTime(v.until) ? { until: v.until } : {},
    ...v.incomplete === true ? { incomplete: true } : {}
  };
}
async function read(sid, reader) {
  const d = await reader.json(paths().skillsFile(sid));
  const summary = isRecord(d) ? checked(d.summary) : null;
  if (!summary) return null;
  const base = checked(d.base);
  return { summary, ...base ? { base } : {}, current: d.rules === RULES };
}
var keptSkills = (sid) => read(sid, plainReader);
var chains2 = /* @__PURE__ */ new Map();
function change2(sid, fn) {
  const run2 = (chains2.get(sid) ?? Promise.resolve()).then(async () => {
    const next = fn(await read(sid, plainReader));
    if (!next) return;
    const { current, ...kept } = next;
    await writeJsonAtomic(paths().skillsFile(sid), { ...current ? { rules: RULES } : {}, ...kept });
  });
  const tail = run2.catch(() => {
  }).finally(() => {
    if (chains2.get(sid) === tail) chains2.delete(sid);
  });
  chains2.set(sid, tail);
  return run2;
}
var rebuilt = (facts, cur) => ({
  ...cur?.base ? { base: cur.base } : {},
  summary: summarize(facts, cur?.base),
  current: !cur?.base || cur.current
});
var rebuildSkills = (sid, facts) => change2(sid, (cur) => rebuilt(facts, cur));
async function currentSkills(sid, facts, reader = plainReader) {
  const kept = await read(sid, reader);
  if (!facts) return kept?.summary ?? null;
  const summary = summarize(facts, kept?.base);
  const same2 = (a) => JSON.stringify(a) === JSON.stringify(summary);
  if (kept ? !same2(kept.summary) : summary.agent || summary.uses.length > 0) {
    await change2(sid, (cur) => rebuilt(facts, cur)).catch(() => {
    });
  }
  return summary;
}
var carrySkills = (to, from, own) => change2(to, () => ({ base: from, summary: own ? summarize(own, from) : from, current: true }));

// src/shared/context.ts
var DEFAULT_CONTEXT_WINDOW = 2e5;
var LARGE_CONTEXT_WINDOW = 1e6;
var MIN_CONTEXT_WINDOW = 1e3;
var MAX_CONTEXT_WINDOW = 1e8;
var isContextWindow = (n) => typeof n === "number" && Number.isInteger(n) && n >= MIN_CONTEXT_WINDOW && n <= MAX_CONTEXT_WINDOW;
var ONE_MILLION = /\[1m\]|(?:^|[-_])1m$/i;
var NATIVE_1M_MODELS = /* @__PURE__ */ new Set([
  "fable-5",
  "fable-5-1",
  "fable-5-2",
  "opus-4-7",
  "opus-4-8",
  "opus-5",
  "opus-5-5",
  "opus-5-6",
  "sonnet-5",
  "sonnet-5-5",
  "sonnet-5-6",
  "haiku-5-5"
]);
var MODEL_ID = /^(?:.*[./])?claude-([a-z]+-\d+(?:-\d{1,2})?)(?:[-@]\d{8})?(?:-v\d+(?::\d+)?)?$/i;
var MODEL_NAME = /^([a-z]+) (\d+)(?:\.(\d{1,2}))?(?: \(.*\))?$/i;
function hasNative1M(model) {
  const name = MODEL_NAME.exec(model);
  const key = MODEL_ID.exec(model)?.[1] ?? (name && [name[1], name[2], name[3]].filter(Boolean).join("-"));
  return !!key && NATIVE_1M_MODELS.has(key.toLowerCase());
}
function contextWindowSize(model, used, reported) {
  if (isContextWindow(reported) && reported >= used) return { size: reported, exact: true };
  if (model && (ONE_MILLION.test(model) || hasNative1M(model)) || used > DEFAULT_CONTEXT_WINDOW) return { size: LARGE_CONTEXT_WINDOW, exact: false };
  return { size: DEFAULT_CONTEXT_WINDOW, exact: false };
}
var AUTO_COMPACT_1M = 4e5;
function compactLimit(size, used, reported) {
  if (isContextWindow(reported) && reported <= size && reported >= used) return { limit: reported, exact: true };
  if (size >= LARGE_CONTEXT_WINDOW && used <= AUTO_COMPACT_1M) return { limit: AUTO_COMPACT_1M, exact: false };
  return { limit: size, exact: false };
}

// src/shared/promptCache.ts
var isCacheTtl = (v) => v === "5m" || v === "1h";
var COLD_CACHE_MIN_TOKENS = 1e5;
var DEFAULT_CACHE_TTL = "1h";
var ttlMs = (ttl) => ttl === "1h" ? 36e5 : 3e5;
var RECORD_SLACK_MS = 6e4;
function coldCacheTokens(opts) {
  const { record, transcript = {}, now } = opts;
  const last = transcript.lastActivityAt ? Date.parse(transcript.lastActivityAt) : NaN;
  if (record && (Number.isNaN(last) || record.at >= last - RECORD_SLACK_MS)) {
    if (!record.observed) return null;
    const warm = record.warm && record.expiresAt !== null && now <= record.expiresAt;
    if (warm) return null;
    return worthWarning(record.recacheTokens ?? transcript.tokens);
  }
  if (transcript.tokens === void 0) return null;
  const ttl = ttlMs(transcript.ttl ?? DEFAULT_CACHE_TTL);
  const cold = Number.isNaN(last) || now - last > ttl;
  return cold ? worthWarning(transcript.tokens) : null;
}
var worthWarning = (tokens) => tokens !== void 0 && tokens > COLD_CACHE_MIN_TOKENS ? tokens : null;

// src/core/meta.ts
var EFFORT_RE = /^[a-z]{1,16}$/;
var MODE_RE = /^[a-zA-Z]{1,24}$/;
async function readMeta(sid, read2 = plainReader) {
  const d = await read2.json(paths().metaFile(sid));
  return d && typeof d === "object" && !Array.isArray(d) ? d : {};
}
async function setField(sid, key, value, re) {
  paths().metaFile(sid);
  if (typeof value === "string" && re.test(value)) await writeField(sid, key, value);
}
async function writeField(sid, key, value) {
  const file = paths().metaFile(sid);
  const meta = await readMeta(sid);
  if (meta[key] === value) return;
  await writeJsonAtomic(file, { ...meta, [key]: value });
}
async function getSessionMeta(sid, read2) {
  const { effort, mode, contextWindow, compactWindow, promptCache } = await readMeta(sid, read2);
  return {
    effort: typeof effort === "string" && EFFORT_RE.test(effort) ? effort : null,
    mode: typeof mode === "string" && MODE_RE.test(mode) ? mode : null,
    contextWindow: isContextWindow(contextWindow) ? contextWindow : null,
    compactWindow: isContextWindow(compactWindow) ? compactWindow : null,
    promptCache: validPromptCache(promptCache)
  };
}
async function setMode(sid, mode) {
  await setField(sid, "mode", mode, MODE_RE);
}
var isTime2 = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;
var isTokens = (v) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1e8;
function validPromptCache(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const r = v;
  if (typeof r.warm !== "boolean" || typeof r.observed !== "boolean" || !isTime2(r.at)) return null;
  if (r.expiresAt !== null && !isTime2(r.expiresAt)) return null;
  if (r.recacheTokens !== null && !isTokens(r.recacheTokens)) return null;
  if (r.ttl !== null && !isCacheTtl(r.ttl)) return null;
  return { warm: r.warm, observed: r.observed, ttl: r.ttl, expiresAt: r.expiresAt, recacheTokens: r.recacheTokens, at: r.at };
}
var MODEL_RE = /^claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/;
function shortModel(id) {
  const m = MODEL_RE.exec(id);
  if (!m) return id;
  return `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
}

// src/core/usage.ts
function isWrapperStatusLine(sl) {
  return !!sl && typeof sl === "object" && typeof sl.command === "string" && sl.command.includes(paths().statuslineScript.replace(/\\/g, "/"));
}
async function statuslineDetached(settingsFile, read2 = plainReader) {
  const s = await read2.json(settingsFile);
  return !!s && typeof s === "object" && !isWrapperStatusLine(s.statusLine);
}
async function readUsage(read2 = plainReader) {
  const d = await read2.json(paths().usageFile);
  if (!d || typeof d !== "object" || typeof d.updatedAt !== "string" || Number.isNaN(Date.parse(d.updatedAt))) return null;
  const valid = (w) => {
    if (!w || typeof w !== "object") return void 0;
    const { usedPercentage, resetsAt } = w;
    if (typeof usedPercentage !== "number" || !Number.isFinite(usedPercentage) || usedPercentage < 0 || usedPercentage > 100) return void 0;
    if (typeof resetsAt !== "string" || Number.isNaN(Date.parse(resetsAt))) return void 0;
    return { usedPercentage, resetsAt: new Date(resetsAt).toISOString() };
  };
  const fiveHour = valid(d.fiveHour);
  const sevenDay = valid(d.sevenDay);
  if (!fiveHour && !sevenDay) return null;
  return { ...fiveHour ? { fiveHour } : {}, ...sevenDay ? { sevenDay } : {}, updatedAt: new Date(d.updatedAt).toISOString() };
}

// src/core/background.ts
import fs4 from "node:fs/promises";
import path4 from "node:path";
import crypto3 from "node:crypto";

// src/shared/background.ts
var BACKGROUND_COLORS = ["rose", "peach", "sand", "mint", "teal", "sky", "lavender", "slate"];
var BACKGROUND_GRADIENTS = ["sunrise", "ocean", "meadow", "dusk", "aurora", "ember"];
var BACKGROUND_SCENES = ["weather", "city", "desk", "aquarium", "office", "mine"];
var BACKGROUND_IMAGE_MAX = 5 * 1024 * 1024;

// src/core/background.ts
var MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
var imageRe = (sid) => new RegExp(`^${sid}-[0-9a-f]{16}\\.(png|jpg|webp|gif)$`);
var chains3 = /* @__PURE__ */ new Map();
function serial(sid, fn) {
  const run2 = (chains3.get(sid) ?? Promise.resolve()).then(fn, fn);
  const tail = run2.catch(() => {
  });
  chains3.set(sid, tail);
  void tail.then(() => {
    if (chains3.get(sid) === tail) chains3.delete(sid);
  });
  return run2;
}
var isPlainObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function validBackgroundPreset(v) {
  if (v === null) return { ok: true, value: null };
  if (!isPlainObject(v) || Object.keys(v).length !== 2) return { ok: false };
  if (v.kind === "color" && BACKGROUND_COLORS.includes(v.value)) return { ok: true, value: v };
  if (v.kind === "gradient" && BACKGROUND_GRADIENTS.includes(v.value)) return { ok: true, value: v };
  if (v.kind === "scene" && BACKGROUND_SCENES.includes(v.value)) return { ok: true, value: v };
  return { ok: false };
}
function sniffImage(b) {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255) return "jpg";
  if (b.length >= 6 && /^GIF8[79]a$/.test(b.toString("latin1", 0, 6))) return "gif";
  if (b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}
async function getBackground(sid, read2 = plainReader) {
  const d = await read2.json(paths().backgroundFile(sid));
  if (isPlainObject(d) && d.kind === "image") {
    return typeof d.file === "string" && imageRe(sid).test(d.file) && Object.keys(d).length === 2 ? { kind: "image", file: d.file } : null;
  }
  const p = validBackgroundPreset(d);
  return p.ok ? p.value : null;
}
async function removeImages(sid, keep) {
  let names;
  try {
    names = await fs4.readdir(paths().backgroundsDir);
  } catch {
    return;
  }
  const re = imageRe(sid);
  for (const n of names) if (n !== keep && re.test(n)) await removeFile(path4.join(paths().backgroundsDir, n)).catch(() => {
  });
}
async function setBackground(sid, bg) {
  const file = paths().backgroundFile(sid);
  await serial(sid, async () => {
    if (bg === null) await removeFile(file);
    else await writeJsonAtomic(file, bg);
    await removeImages(sid);
  });
}
async function saveBackgroundImage(sid, data) {
  const file = paths().backgroundFile(sid);
  const ext = sniffImage(data);
  if (!ext) return null;
  return serial(sid, async () => {
    const name = `${sid}-${crypto3.randomBytes(8).toString("hex")}.${ext}`;
    const target = path4.join(paths().backgroundsDir, name);
    await ensureDir(paths().backgroundsDir);
    const tmp = `${target}.${crypto3.randomUUID()}.tmp`;
    try {
      await fs4.writeFile(tmp, data, { mode: FILE_MODE });
      await withFsRetry(() => fs4.rename(tmp, target));
    } catch (e) {
      await fs4.rm(tmp, { force: true });
      throw e;
    }
    const bg = { kind: "image", file: name };
    await writeJsonAtomic(file, bg);
    await removeImages(sid, name);
    return bg;
  });
}
async function readBackgroundImage(sid) {
  const bg = await getBackground(sid);
  if (bg?.kind !== "image") return null;
  const ext = path4.extname(bg.file).slice(1);
  try {
    return { data: await fs4.readFile(path4.join(paths().backgroundsDir, bg.file)), type: MIME[ext] };
  } catch {
    return null;
  }
}
async function copyBackground(from, to) {
  const bg = await getBackground(from);
  if (!bg) return;
  if (bg.kind !== "image") return setBackground(to, bg);
  const img = await readBackgroundImage(from);
  if (img) await saveBackgroundImage(to, img.data);
}
async function clearBackground(sid) {
  assertSessionId(sid);
  await serial(sid, async () => {
    await removeFile(paths().backgroundFile(sid));
    await removeImages(sid);
  });
}

// src/hub/provider.ts
import fs23 from "node:fs/promises";
import path21 from "node:path";

// src/core/registry.ts
import fs10 from "node:fs/promises";
import os2 from "node:os";
import path8 from "node:path";

// src/core/inbox.ts
import fs7 from "node:fs/promises";
import path6 from "node:path";
import crypto6 from "node:crypto";

// src/core/secret.ts
import fs5 from "node:fs/promises";
import crypto4 from "node:crypto";
var SECRET_RE = /^[0-9a-f]{64}$/;
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function readOnce() {
  try {
    const s = (await fs5.readFile(paths().secret, "utf8")).trim();
    return SECRET_RE.test(s) ? { ok: true, secret: s } : { ok: false, reason: "malformed" };
  } catch (e) {
    return { ok: false, reason: e.code === "ENOENT" ? "missing" : "unreadable" };
  }
}
async function loadSecret(opts = {}) {
  const tries = opts.tries ?? 5;
  const delayMs = opts.delayMs ?? 250;
  let r = { ok: false, reason: "unreadable" };
  for (let i = 0; i < tries; i++) {
    r = await readOnce();
    if (r.ok || r.reason === "missing") return r;
    if (i < tries - 1) await sleep(delayMs);
  }
  return r;
}
async function installSecret() {
  const have = await loadSecret({ tries: 5, delayMs: 40 });
  if (have.ok) return have.secret;
  if (have.reason === "unreadable") throw new Error("the install secret cannot be read right now");
  const file = paths().secret;
  await ensureDir(paths().home);
  const fresh = crypto4.randomBytes(32).toString("hex");
  if (have.reason === "missing") {
    try {
      await fs5.writeFile(file, fresh, { flag: "wx", mode: FILE_MODE });
      return fresh;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    for (let i = 0; i < 20; i++) {
      const s = await readOnce();
      if (s.ok) return s.secret;
      if (s.reason === "unreadable") throw new Error("the install secret cannot be read right now");
      await sleep(10);
    }
  }
  const tmp = `${file}.${crypto4.randomUUID()}.tmp`;
  await fs5.writeFile(tmp, fresh, { mode: FILE_MODE });
  await withFsRetry(() => fs5.rename(tmp, file));
  const after = await readOnce();
  return after.ok ? after.secret : fresh;
}
var mac = (secret, sid, m) => crypto4.createHmac("sha256", secret).update(`v2|${sid}|${m.id}|${m.createdAt}|${m.text}`).digest("hex");
var separatorFree = (m) => typeof m.id === "string" && typeof m.createdAt === "string" && !m.id.includes("|") && !m.createdAt.includes("|");
async function signMessage(sid, m) {
  if (!separatorFree(m) || sid.includes("|")) throw new Error("invalid message id or time");
  return { ...m, sig: mac(await installSecret(), sid, m) };
}

// src/core/lock.ts
import fs6 from "node:fs/promises";
import path5 from "node:path";
import crypto5 from "node:crypto";
var EMPTY_GRACE_MS = 1e4;
var LOCK_STALE_MS = 9e4;
function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}
var code = (e) => e.code;
function lockPid(content) {
  const t = content.trim();
  let pid = null;
  if (/^\d+$/.test(t)) pid = parseInt(t, 10);
  else {
    try {
      pid = JSON.parse(t)?.pid;
    } catch {
    }
  }
  return typeof pid === "number" && Number.isInteger(pid) && pid > 0 ? pid : null;
}
var NO_LINKS = ["ENOTSUP", "EOPNOTSUPP", "ENOSYS"];
var exists = async (p) => {
  try {
    await fs6.lstat(p);
    return true;
  } catch {
    return false;
  }
};
async function publish(file) {
  const tmp = `${file}.${crypto5.randomUUID()}.tmp`;
  const content = JSON.stringify({ pid: process.pid, ts: (/* @__PURE__ */ new Date()).toISOString() });
  let noLinks = false;
  try {
    await fs6.writeFile(tmp, content, { flag: "wx" });
    await fs6.link(tmp, file);
    return content;
  } catch (e) {
    const c = code(e) ?? "";
    if (NO_LINKS.includes(c) || c === "EPERM" && !await exists(file)) noLinks = true;
    else if (["EEXIST", "EPERM", "EBUSY"].includes(c)) return null;
    else throw e;
  } finally {
    await fs6.rm(tmp, { force: true });
  }
  return noLinks ? publishExclusive(file, content) : null;
}
async function publishExclusive(file, content) {
  let fh;
  try {
    fh = await fs6.open(file, "wx");
  } catch (e) {
    if (["EEXIST", "EPERM", "EBUSY"].includes(code(e) ?? "")) return null;
    throw e;
  }
  try {
    await fh.writeFile(content);
  } finally {
    await fh.close();
  }
  return content;
}
async function staleContent(file) {
  let content;
  let mtimeMs;
  try {
    content = await fs6.readFile(file, "utf8");
  } catch (e) {
    if (code(e) === "ENOENT") return null;
    content = "";
  }
  try {
    mtimeMs = (await fs6.stat(file)).mtimeMs;
  } catch {
    return null;
  }
  const age = Date.now() - mtimeMs;
  const pid = lockPid(content);
  if (pid !== null) return !isAlive(pid) || age > LOCK_STALE_MS ? content : null;
  return age > EMPTY_GRACE_MS ? content : null;
}
var GUARD_STALE_MS = 1e4;
var contention = (e) => ["EEXIST", "EPERM", "EBUSY"].includes(code(e) ?? "");
async function underGuard(file, fn) {
  const guard = `${file}.reclaim`;
  if (await publish(guard) === null) {
    try {
      const st = await fs6.stat(guard);
      if (Date.now() - st.mtimeMs > GUARD_STALE_MS) await fs6.rm(guard, { force: true });
    } catch {
    }
    return null;
  }
  try {
    return await fn();
  } finally {
    try {
      if (lockPid(await fs6.readFile(guard, "utf8")) === process.pid) await fs6.rm(guard, { force: true });
    } catch {
    }
  }
}
async function unlinkIfStill(file, seen) {
  if (await staleContent(file) !== seen) return false;
  try {
    await fs6.unlink(file);
  } catch (e) {
    if (code(e) !== "ENOENT") {
      if (contention(e)) return false;
      throw e;
    }
  }
  return true;
}
async function reclaim(file, seen) {
  return underGuard(file, async () => await unlinkIfStill(file, seen) ? publish(file) : null);
}
async function removeStaleLock(file) {
  const seen = await staleContent(file);
  if (seen === null) return false;
  return await underGuard(file, async () => await unlinkIfStill(file, seen) ? true : null) === true;
}
async function acquireLock(file) {
  return await acquireLockContent(file) !== null;
}
async function acquireLockContent(file) {
  await ensureDir(path5.dirname(file));
  const mine = await publish(file);
  if (mine !== null) return mine;
  const seen = await staleContent(file);
  if (seen === null) return null;
  return reclaim(file, seen);
}
async function releaseLock(file) {
  try {
    if (lockPid(await fs6.readFile(file, "utf8")) !== process.pid) return;
  } catch {
    return;
  }
  await fs6.rm(file, { force: true });
}
async function withLock(file, waitMs, fn) {
  const deadline = Date.now() + waitMs;
  let held = false;
  for (; ; ) {
    if (await acquireLock(file)) {
      held = true;
      break;
    }
    if (Date.now() >= deadline) break;
    await new Promise((r) => setTimeout(r, 10 + Math.floor(Math.random() * 15)));
  }
  try {
    return await fn();
  } finally {
    if (held) await releaseLock(file);
  }
}

// src/core/inbox.ts
var counter = 0;
var isRace = (e) => ["ENOENT", "EPERM", "EBUSY"].includes(e.code ?? "");
async function enqueue(sid, text, opts = {}) {
  const dir = paths().inboxDir(sid);
  await ensureDir(dir);
  const now = Date.now();
  const msg = await signMessage(sid, { id: crypto6.randomUUID(), text, createdAt: new Date(now).toISOString() });
  counter = (counter + 1) % 1e6;
  const name = `${String(now).padStart(15, "0")}-${String(counter).padStart(6, "0")}-${msg.id}.msg`;
  const tmp = path6.join(dir, `.${msg.id}.tmp`);
  const mark = path6.join(dir, `${name}${NOW_MARK}`);
  try {
    if (opts.now) await fs7.writeFile(mark, "", { mode: FILE_MODE });
    await fs7.writeFile(tmp, JSON.stringify(msg), { encoding: "utf8", mode: FILE_MODE });
    await withFsRetry(() => fs7.rename(tmp, path6.join(dir, name)));
  } catch (e) {
    await fs7.rm(tmp, { force: true });
    if (opts.now) await fs7.rm(mark, { force: true }).catch(() => {
    });
    throw e;
  }
  return msg;
}
var NOW_MARK = ".now";
var CLAIM_MARK = ".claim";
async function removeMarker(marker) {
  try {
    await withFsRetry(() => fs7.rm(marker, { force: true }));
  } catch {
  }
}
var UNSIGNED = ".unsigned";
async function clearInbox(sid) {
  const dir = paths().inboxDir(sid);
  let names;
  try {
    names = await fs7.readdir(dir);
  } catch (e) {
    if (e.code === "ENOENT") return;
    throw e;
  }
  for (const n of names) {
    if (!n.endsWith(".msg") && !n.endsWith(".tmp") && !n.includes(".msg.claimed-") && !n.endsWith(`.msg${CLAIM_MARK}`) && !n.endsWith(`.msg${UNSIGNED}`) && !n.endsWith(EDITING_SUFFIX) && !n.endsWith(`.msg${NOW_MARK}`)) continue;
    try {
      await withFsRetry(() => fs7.rm(path6.join(dir, n), { force: true }));
    } catch (e) {
      if (!isRace(e)) throw e;
    }
  }
}
var EDITING_SUFFIX = ".msg.editing";
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var isMessageId = (id) => UUID_RE.test(id);
var GONE = { ok: false, reason: "gone" };
async function findById(sid, id, suffix) {
  if (!isMessageId(id)) return null;
  const dir = paths().inboxDir(sid);
  const tail = `-${id}${suffix}`;
  try {
    const n = (await fs7.readdir(dir)).find((x) => x.endsWith(tail));
    return n ? path6.join(dir, n) : null;
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}
async function withClaim(sid, id, act) {
  const file = await findById(sid, id, ".msg");
  if (!file) return GONE;
  const marker = `${file}${CLAIM_MARK}`;
  try {
    await fs7.writeFile(marker, String(process.pid), { flag: "wx", mode: FILE_MODE });
  } catch (e) {
    const code2 = e.code;
    if (code2 === "EEXIST" || code2 === "EACCES" || isRace(e)) return GONE;
    throw e;
  }
  try {
    return { ok: true, value: await act(file) };
  } catch (e) {
    if (isRace(e)) return GONE;
    throw e;
  } finally {
    await removeMarker(marker);
  }
}
var readStrict = async (file) => JSON.parse(await fs7.readFile(file, "utf8"));
async function beginEdit(sid, id) {
  const editing = await findById(sid, id, EDITING_SUFFIX);
  if (editing) {
    try {
      return { ok: true, value: await readStrict(editing) };
    } catch (e) {
      if (isRace(e)) return GONE;
      throw e;
    }
  }
  return withClaim(sid, id, async (file) => {
    await withFsRetry(() => fs7.rename(file, `${file}.editing`));
    return readStrict(`${file}.editing`);
  });
}
async function cancelQueued(sid, id) {
  const editing = await findById(sid, id, EDITING_SUFFIX);
  if (editing) {
    try {
      await withFsRetry(() => fs7.unlink(editing));
      await removeMarker(`${editing.slice(0, -".editing".length)}${NOW_MARK}`);
      return { ok: true, value: void 0 };
    } catch (e) {
      if (isRace(e)) return GONE;
      throw e;
    }
  }
  return withClaim(sid, id, async (file) => {
    await withFsRetry(() => fs7.unlink(file));
    await removeMarker(`${file}${NOW_MARK}`);
  });
}
async function markNow(sid, id) {
  if (await findById(sid, id, EDITING_SUFFIX)) return { ok: false, reason: "editing" };
  return withClaim(sid, id, async (file) => {
    await fs7.access(file);
    await fs7.writeFile(`${file}${NOW_MARK}`, "", { mode: FILE_MODE });
  });
}
async function restoreEdited(sid, id) {
  const editing = await findById(sid, id, EDITING_SUFFIX);
  if (!editing) return GONE;
  try {
    await withFsRetry(() => fs7.rename(editing, editing.slice(0, -".editing".length)));
    return { ok: true, value: void 0 };
  } catch (e) {
    if (isRace(e)) return GONE;
    throw e;
  }
}
async function resendEdited(sid, id, text, opts = {}) {
  const editing = await findById(sid, id, EDITING_SUFFIX);
  if (!editing) return GONE;
  const msg = await signMessage(sid, { id, text, createdAt: (/* @__PURE__ */ new Date()).toISOString() });
  const tmp = path6.join(path6.dirname(editing), `.${id}-${crypto6.randomUUID()}.tmp`);
  const mark = `${editing.slice(0, -".editing".length)}${NOW_MARK}`;
  try {
    await fs7.writeFile(tmp, JSON.stringify(msg), { encoding: "utf8", mode: FILE_MODE });
    await fs7.access(editing);
    if (opts.now) await fs7.writeFile(mark, "", { mode: FILE_MODE });
    else await removeMarker(mark);
    await withFsRetry(() => fs7.rename(tmp, editing));
    await withFsRetry(() => fs7.rename(editing, editing.slice(0, -".editing".length)));
    return { ok: true, value: msg };
  } catch (e) {
    if (isRace(e)) return GONE;
    throw e;
  } finally {
    await fs7.rm(tmp, { force: true }).catch(() => {
    });
  }
}
async function inboxState(sid, read2) {
  const dir = paths().inboxDir(sid);
  let names;
  try {
    names = (await read2.dir(dir)).sort();
  } catch {
    return { queued: [], editing: [], unsigned: 0 };
  }
  const marked = new Set(names.filter((n) => n.endsWith(`.msg${NOW_MARK}`)).map((n) => n.slice(0, -NOW_MARK.length)));
  const load = async (suffix) => {
    const out = [];
    for (const n of names) {
      if (!n.endsWith(suffix)) continue;
      const m = await read2.json(path6.join(dir, n));
      if (m) out.push(suffix === ".msg" && marked.has(n) ? { ...m, now: true } : m);
    }
    return out;
  };
  return {
    queued: await load(".msg"),
    editing: await load(EDITING_SUFFIX),
    unsigned: names.filter((n) => n.endsWith(`.msg${UNSIGNED}`)).length
  };
}

// src/core/busy.ts
import fs8 from "node:fs/promises";
async function clearBusy(sid) {
  await removeFile(paths().busyFile(sid));
}
async function isBusy(sid) {
  try {
    await fs8.access(paths().busyFile(sid));
    return true;
  } catch {
    return false;
  }
}
async function busyAge(sid, now = Date.now()) {
  const at = await busySince(sid);
  return at === null ? null : now - at;
}
async function busySince(sid) {
  try {
    return (await fs8.stat(paths().busyFile(sid))).mtimeMs;
  } catch {
    return null;
  }
}

// src/core/waiting.ts
async function clearWaiting(sid) {
  await removeFile(paths().waitingFile(sid));
}
async function getWaiting(sid, read2 = plainReader) {
  return read2.json(paths().waitingFile(sid));
}

// src/core/delivered.ts
async function clearDelivered(sid) {
  await removeFile(paths().deliveredFile(sid));
}

// src/core/attachments.ts
import fs9 from "node:fs/promises";
import path7 from "node:path";
import crypto7 from "node:crypto";
var ATTACHMENT_MAX_AGE_MS = 30 * 864e5;
var NAME_MAX_BYTES = 200;
var EXT_MAX_BYTES = 20;
var AttachmentTooLargeError = class extends Error {
  constructor() {
    super("attachment too large");
    this.name = "AttachmentTooLargeError";
  }
};
function sessionAttachmentsDir(sid) {
  assertSessionId(sid);
  return path7.join(paths().attachmentsDir, sid);
}
function sanitizeFileName(raw) {
  const base = (raw.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, "").replace(/[:*?"<>|]/g, "_").trim().replace(/^\.+/, "").trim();
  if (!base) return "file";
  if (Buffer.byteLength(base) <= NAME_MAX_BYTES) return base;
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 && Buffer.byteLength(base.slice(dot)) <= EXT_MAX_BYTES ? base.slice(dot) : "";
  return truncateUtf8(base.slice(0, base.length - ext.length), NAME_MAX_BYTES - Buffer.byteLength(ext)) + ext;
}
function truncateUtf8(s, max) {
  let out = "";
  let bytes = 0;
  for (const ch of s) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > max) break;
    out += ch;
    bytes += n;
  }
  return out;
}
async function storeAttachment(sid, rawName, src, max) {
  const dir = sessionAttachmentsDir(sid);
  await ensureDir(dir);
  await fs9.chmod(paths().attachmentsDir, DIR_MODE).catch(() => {
  });
  await fs9.chmod(dir, DIR_MODE).catch(() => {
  });
  const file = path7.join(dir, `${crypto7.randomBytes(8).toString("hex")}-${sanitizeFileName(rawName)}`);
  const fh = await fs9.open(file, "wx", FILE_MODE);
  let ok = false;
  try {
    await new Promise((resolve2, reject) => {
      let size = 0;
      let tooBig = false;
      let failed = null;
      let chain2 = Promise.resolve();
      src.on("data", (c) => {
        if (tooBig || failed) return;
        size += c.length;
        if (size > max) {
          tooBig = true;
          return;
        }
        src.pause();
        chain2 = chain2.then(async () => {
          await fh.write(c);
        }).catch((e) => {
          failed = e;
        }).finally(() => src.resume());
      });
      src.on("end", () => {
        void chain2.then(() => tooBig ? reject(new AttachmentTooLargeError()) : failed ? reject(failed) : resolve2());
      });
      src.on("error", reject);
    });
    ok = true;
  } finally {
    await fh.close().catch(() => {
    });
    if (!ok) await fs9.rm(file, { force: true }).catch(() => {
    });
  }
  return file;
}
async function cleanupAttachments(alive, now = Date.now(), maxAgeMs = ATTACHMENT_MAX_AGE_MS, stillAlive) {
  const root = paths().attachmentsDir;
  let entries2;
  try {
    entries2 = await fs9.readdir(root);
  } catch {
    return;
  }
  for (const name of entries2) {
    const dir = path7.join(root, name);
    let valid = true;
    try {
      assertSessionId(name);
    } catch {
      valid = false;
    }
    if (!valid || !alive.has(name) && !(stillAlive && await stillAlive(name).catch(() => true))) {
      await fs9.rm(dir, { recursive: true, force: true }).catch(() => {
      });
      continue;
    }
    let files;
    try {
      files = await fs9.readdir(dir);
    } catch {
      continue;
    }
    for (const f of files) {
      const file = path7.join(dir, f);
      try {
        const st = await fs9.lstat(file);
        if (now - st.mtimeMs > maxAgeMs) await fs9.rm(file, { recursive: true, force: true });
      } catch {
      }
    }
  }
}

// src/core/version.ts
var VERSION = "0.11.20";
var PROTOCOL = 2;

// src/core/registry.ts
var SESSION_LOCK_WAIT_MS = 2e3;
var locked = (sid, fn) => withLock(paths().sessionLock(sid), SESSION_LOCK_WAIT_MS, fn);
function regFile(sid) {
  assertSessionId(sid);
  return path8.join(paths().sessionsDir, `${sid}.json`);
}
var isActive = (r) => !r.disconnectedAt;
var isRemoved = (r) => !!r.removedAt;
function claudeConfigDir() {
  const raw = process.env.CLAUDE_CONFIG_DIR;
  return path8.resolve(raw && raw.trim() ? raw : path8.join(os2.homedir(), ".claude"));
}
function sameConfigDir(r, mine = claudeConfigDir()) {
  if (!r.configDir) return true;
  const a = path8.resolve(r.configDir);
  return process.platform === "win32" ? a.toLowerCase() === mine.toLowerCase() : a === mine;
}
var trustedKeys = (r) => [...r.previousKeys ?? [], ...r.key ? [r.key] : []];
async function updateRegistration(sid, patch, opts = {}) {
  if (!await getRegistration(sid)) return null;
  return locked(sid, async () => {
    const r = await getRegistration(sid);
    if (!r) return null;
    if (opts.ifConnectedAt !== void 0 && (!isActive(r) || r.connectedAt !== opts.ifConnectedAt)) return null;
    const next = { ...r, ...patch };
    await writeJsonAtomic(regFile(sid), next);
    return next;
  });
}
async function getRegistration(sid) {
  return readJson(regFile(sid));
}
async function listRegistrations(read2 = plainReader) {
  let names;
  try {
    names = await read2.dir(paths().sessionsDir);
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
  const out = [];
  for (const n of names) {
    if (!n.endsWith(".json")) continue;
    const r = await read2.json(path8.join(paths().sessionsDir, n));
    if (r) out.push(r);
  }
  return out;
}
async function markDisconnected(sid, reason) {
  const done = await locked(sid, async () => {
    const r = await getRegistration(sid);
    if (!r) return false;
    if (isActive(r)) await writeJsonAtomic(regFile(sid), { ...r, disconnectedAt: (/* @__PURE__ */ new Date()).toISOString(), disconnectReason: reason });
    return true;
  });
  if (!done) return;
  await clearInbox(sid);
  await clearBusy(sid);
}
async function markRemoved(sid) {
  const done = await locked(sid, async () => {
    const r = await getRegistration(sid);
    if (!r) return false;
    const at = (/* @__PURE__ */ new Date()).toISOString();
    const next = isActive(r) ? { ...r, disconnectedAt: at, disconnectReason: "removed" } : { ...r };
    next.removedAt = r.removedAt ?? at;
    await writeJsonAtomic(regFile(sid), next);
    return true;
  });
  if (!done) return false;
  await clearInbox(sid);
  await clearBusy(sid);
  return true;
}
async function pruneRegistrations(maxAgeMs, now = Date.now()) {
  const pruned = [];
  for (const r of await listRegistrations()) {
    if (isActive(r)) continue;
    const at = Date.parse(r.disconnectedAt ?? "");
    if (Number.isNaN(at) || now - at <= maxAgeMs) continue;
    const sid = r.sessionId;
    try {
      assertSessionId(sid);
    } catch {
      continue;
    }
    await locked(sid, async () => {
      const cur = await getRegistration(sid);
      if (!cur || isActive(cur) || cur.disconnectedAt !== r.disconnectedAt) return;
      await removeFile(regFile(sid));
      pruned.push(sid);
    });
    if (!pruned.includes(sid)) continue;
    await clearInbox(sid);
    await fs10.rm(paths().inboxDir(sid), { recursive: true, force: true }).catch(() => {
    });
    await clearBusy(sid);
    await clearWaiting(sid);
    await clearDelivered(sid);
    await removeFile(paths().pinsFile(sid)).catch(() => {
    });
    await clearBackground(sid).catch(() => {
    });
    for (const f of [paths().metaFile(sid), paths().turnFile(sid), paths().namesFile(sid), paths().suggestionFile(sid), paths().sideQuestionsFile(sid), paths().skillsFile(sid)]) await removeFile(f).catch(() => {
    });
    await fs10.rm(paths().questionsDir(sid), { recursive: true, force: true }).catch(() => {
    });
    await fs10.rm(paths().sideAnswersDir(sid), { recursive: true, force: true }).catch(() => {
    });
    await removeStaleLock(paths().waiterLock(sid)).catch(() => {
    });
  }
  const alive = new Set((await listRegistrations()).map((r) => r.sessionId));
  await cleanupAttachments(alive, now, void 0, async (sid) => await getRegistration(sid) !== null);
  return pruned;
}

// src/core/questions.ts
import fs11 from "node:fs/promises";
import crypto8 from "node:crypto";
import path9 from "node:path";
var TOOL_USE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
function assertToolUseId(id) {
  if (typeof id !== "string" || !TOOL_USE_ID_RE.test(id)) {
    throw new Error(`Invalid tool use id: ${JSON.stringify(id)}`);
  }
}
var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var nonEmpty = (v) => typeof v === "string" && v.length > 0;
function parseQuestions(input) {
  if (!isObj(input) || !Array.isArray(input.questions)) return null;
  const raw = input.questions;
  if (raw.length < 1 || raw.length > 4) return null;
  const out = [];
  for (const q of raw) {
    if (!isObj(q) || !nonEmpty(q.question) || !Array.isArray(q.options)) return null;
    if (q.options.length < 2 || q.options.length > 4) return null;
    const options = [];
    for (const o of q.options) {
      if (!isObj(o) || !nonEmpty(o.label)) return null;
      options.push(typeof o.description === "string" ? { label: o.label, description: o.description } : { label: o.label });
    }
    const question = { question: q.question, options };
    if (typeof q.header === "string") question.header = q.header;
    if (typeof q.multiSelect === "boolean") question.multiSelect = q.multiSelect;
    out.push(question);
  }
  return out;
}
var pendingFile = (sid, id) => (assertToolUseId(id), path9.join(paths().questionsDir(sid), `${id}.json`));
var answerFile = (sid, id) => (assertToolUseId(id), path9.join(paths().questionsDir(sid), `${id}.answer.json`));
async function getPending(sid, read2 = plainReader) {
  let names;
  try {
    names = await read2.dir(paths().questionsDir(sid));
  } catch {
    return null;
  }
  let best = null;
  let removedStale = false;
  for (const n of names) {
    if (!n.endsWith(".json") || n.endsWith(".answer.json")) continue;
    const p = await read2.json(path9.join(paths().questionsDir(sid), n));
    if (p && typeof p.pid === "number" && !isAlive(p.pid)) {
      if (typeof p.toolUseId === "string" && `${p.toolUseId}.json` === n) await removePending(sid, p.toolUseId);
      else await removeFile(path9.join(paths().questionsDir(sid), n));
      removedStale = true;
      continue;
    }
    if (p && typeof p.createdAt === "string" && (!best || p.createdAt > best.createdAt)) best = p;
  }
  if (removedStale && !best && (await getWaiting(sid, read2))?.kind === "question") await clearWaiting(sid);
  return best;
}
async function removePending(sid, toolUseId) {
  await removeFile(pendingFile(sid, toolUseId));
  await removeFile(answerFile(sid, toolUseId));
}
var payloadOf = (a) => "release" in a ? "release" : `answers:${JSON.stringify(Object.keys(a.answers).sort().map((k) => [k, a.answers[k]]))}`;
var answerMac = (secret, sid, toolUseId, createdAt, a) => crypto8.createHmac("sha256", secret).update(`ask1|${sid}|${toolUseId}|${createdAt}|${payloadOf(a)}`).digest("hex");
function signAnswer(sid, toolUseId, a, secret, createdAt = (/* @__PURE__ */ new Date()).toISOString()) {
  if (sid.includes("|") || toolUseId.includes("|") || createdAt.includes("|")) throw new Error("invalid answer id or time");
  const answer = "release" in a ? { release: true } : { answers: a.answers };
  return { ...answer, createdAt, sig: answerMac(secret, sid, toolUseId, createdAt, answer) };
}
async function writeAnswer(sid, toolUseId, a) {
  if (await readJson(pendingFile(sid, toolUseId)) === null) return "not-found";
  const signed = signAnswer(sid, toolUseId, a, await installSecret());
  await ensureDir(paths().questionsDir(sid));
  try {
    await fs11.writeFile(answerFile(sid, toolUseId), JSON.stringify(signed, null, 2), { encoding: "utf8", flag: "wx", mode: FILE_MODE });
    return "ok";
  } catch (e) {
    if (e.code === "EEXIST") return "conflict";
    throw e;
  }
}
function validAnswers(questions, answers) {
  if (!isObj(answers)) return null;
  const keys = Object.keys(answers);
  const want = questions.map((q) => q.question);
  if (keys.length !== want.length || !want.every((k) => Object.hasOwn(answers, k))) return null;
  const out = {};
  for (const k of want) {
    const v = answers[k];
    if (typeof v !== "string" || v.length < 1 || v.length > 2e3 || v !== v.trim()) return null;
    out[k] = v;
  }
  return out;
}

// src/hub/transcript/reader.ts
import { open as open3, stat } from "node:fs/promises";
import { StringDecoder } from "node:string_decoder";

// src/core/protocol.ts
var unescapeBody2 = (t) => t.replace(/\[(\\*)\\\/AI Chat Center message\]/g, "[$1/AI Chat Center message]");
function unwrapMessages(text, keys) {
  const trusted = keys === void 0 ? null : new Set((Array.isArray(keys) ? keys : [keys]).filter(Boolean));
  const re = /\[AI Chat Center message id=([^\]\s]+)(?: key=([^\]\s]+))?\]\n([\s\S]*?)\n\[\/AI Chat Center message\]/g;
  const out = [];
  for (const m of text.matchAll(re)) {
    if (trusted && trusted.size > 0 && !(m[2] && trusted.has(m[2]))) continue;
    out.push({ id: m[1], text: unescapeBody2(m[3]) });
  }
  return out;
}

// src/core/ccCommand.ts
var CC_RE = /^\s*\/(?:ai-chat-center:)?cc(?:\s+(\S[\s\S]*?))?\s*$/i;
function isCcCommand(prompt) {
  if (typeof prompt !== "string") return null;
  const m = CC_RE.exec(prompt);
  if (!m) return null;
  if (m[1] === void 0) return "on";
  const arg = m[1].toLowerCase().split(/\s+/).join(" ");
  if (arg === "off") return "off";
  if (arg === "answers on") return "answers-on";
  if (arg === "answers off") return "answers-off";
  if (arg === "window on") return "window-on";
  if (arg === "window off") return "window-off";
  if (arg === "usage on") return "usage-on";
  if (arg === "usage off") return "usage-off";
  if (arg === "terminal on") return "terminal-on";
  if (arg === "terminal off") return "terminal-off";
  if (arg === "updates on") return "updates-on";
  if (arg === "updates off") return "updates-off";
  return "unknown";
}

// src/shared/attachments.ts
var MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
var LINE_RE = /^\[Attachment: ((?:\/|[A-Za-z]:[\\/]).*)\]$/;
function attachmentDisplayName(absPath) {
  const base = absPath.split(/[\\/]/).pop() ?? absPath;
  return base.replace(/^[0-9a-f]{16}-/, "") || base;
}
function splitAttachments(text) {
  const attachments = [];
  const kept = [];
  for (const line of text.split("\n")) {
    const m = LINE_RE.exec(line.replace(/\r$/, ""));
    if (m) attachments.push(attachmentDisplayName(m[1]));
    else kept.push(line);
  }
  if (attachments.length === 0) return { text, attachments };
  return { text: kept.join("\n").trim(), attachments };
}
function attachmentPaths(text) {
  const out = [];
  for (const line of text.split("\n")) {
    const m = LINE_RE.exec(line.replace(/\r$/, ""));
    if (m) out.push(m[1]);
  }
  return out;
}

// src/shared/diff.ts
var DIFF_MAX_LINES = 400;
var SIDE_MAX_CHARS = 2e5;
var LCS_MAX_CELLS = 1e6;
var DIFF_LINE_MAX_CHARS = 500;
var DIFF_MAX_CHARS = 32 * 1024;
var CONTEXT = 2;
var lines = (s) => s === "" ? [] : s.replace(/\r\n/g, "\n").split("\n");
function diffLines(oldText, newText) {
  const a = lines(oldText);
  const b = lines(newText);
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const am = a.slice(head, a.length - tail);
  const bm = b.slice(head, b.length - tail);
  const mid = [];
  if (am.length * bm.length > LCS_MAX_CELLS) {
    for (const s of am) mid.push({ op: "-", text: s });
    for (const s of bm) mid.push({ op: "+", text: s });
  } else {
    const w = bm.length + 1;
    const t = new Uint32Array((am.length + 1) * w);
    for (let i2 = am.length - 1; i2 >= 0; i2--) {
      for (let j2 = bm.length - 1; j2 >= 0; j2--) {
        t[i2 * w + j2] = am[i2] === bm[j2] ? t[(i2 + 1) * w + j2 + 1] + 1 : Math.max(t[(i2 + 1) * w + j2], t[i2 * w + j2 + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < am.length && j < bm.length) {
      if (am[i] === bm[j]) {
        mid.push({ op: " ", text: am[i] });
        i++;
        j++;
      } else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) mid.push({ op: "-", text: am[i++] });
      else mid.push({ op: "+", text: bm[j++] });
    }
    while (i < am.length) mid.push({ op: "-", text: am[i++] });
    while (j < bm.length) mid.push({ op: "+", text: bm[j++] });
  }
  const before = a.slice(Math.max(0, head - CONTEXT), head).map((text) => ({ op: " ", text }));
  const after = a.slice(a.length - tail, a.length - tail + CONTEXT).map((text) => ({ op: " ", text }));
  return [...before, ...mid, ...after];
}
var cut = (s) => s.length > SIDE_MAX_CHARS ? s.slice(0, SIDE_MAX_CHARS) : s;
function toolDiff(edits) {
  const all = [];
  let tooBig = false;
  edits.forEach((e, k) => {
    if (e.oldText.length > SIDE_MAX_CHARS || e.newText.length > SIDE_MAX_CHARS) tooBig = true;
    if (k > 0 && all.length) all.push({ op: "~", text: "" });
    all.push(...diffLines(cut(e.oldText), cut(e.newText)));
  });
  const added = all.filter((l) => l.op === "+").length;
  const removed = all.filter((l) => l.op === "-").length;
  if (added === 0 && removed === 0) return null;
  let truncated = tooBig || all.length > DIFF_MAX_LINES;
  const kept = [];
  let chars = 0;
  for (const l of all.slice(0, DIFF_MAX_LINES)) {
    let text = l.text;
    if (text.length > DIFF_LINE_MAX_CHARS) {
      text = text.slice(0, DIFF_LINE_MAX_CHARS);
      truncated = true;
    }
    if (chars + text.length > DIFF_MAX_CHARS) {
      truncated = true;
      break;
    }
    chars += text.length;
    kept.push(text === l.text ? l : { op: l.op, text });
  }
  return { lines: kept, added, removed, ...truncated ? { truncated: true } : {} };
}

// src/hub/transcript/skills.ts
import { open } from "node:fs/promises";
var MAX_LOADS = 500;
var isRecord2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function originOf(p) {
  if (typeof p !== "string") return void 0;
  if (p.startsWith("userSettings:")) return "user";
  if (p.startsWith("projectSettings:") || p.startsWith("localSettings:")) return "project";
  if (p.startsWith("plugin:")) return "plugin";
  if (p.startsWith("bundled:")) return "builtin";
  return void 0;
}
var COMMAND = /^\s*(?:<command-message>[^<]*<\/command-message>\s*)?<command-name>\s*\/([^<\s]+)\s*<\/command-name>/;
var isCc = (name) => isCcCommand(`/${name}`) !== null;
function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content) || content.some((b) => isRecord2(b) && b.type === "tool_result")) return null;
  return content.map((b) => isRecord2(b) && typeof b.text === "string" ? b.text : "").join("");
}
function skillSignal(entry) {
  if (!isRecord2(entry) || entry.isSidechain === true) return null;
  if (entry.type === "agent-setting") return isAgentName(entry.agentSetting) ? { t: "agent", name: entry.agentSetting } : null;
  const { uuid, timestamp: at } = entry;
  if (typeof uuid !== "string" || typeof at !== "string" || Number.isNaN(Date.parse(at))) return null;
  if (entry.type === "system") return entry.subtype === "compact_boundary" ? { t: "compact" } : null;
  if (!isRecord2(entry.message)) return null;
  if (entry.type === "assistant") {
    const c = entry.message.content;
    if (Array.isArray(c) && c.some((b) => isRecord2(b) && b.type === "tool_use" && b.name === "Skill")) return { t: "talk" };
    return isSkillName(entry.attributionSkill) ? { t: "reply", name: entry.attributionSkill, plugin: typeof entry.attributionPlugin === "string" } : { t: "talk" };
  }
  if (entry.type !== "user") return null;
  if (isRecord2(entry.invokedSkill)) {
    const { name: name2, path: path46 } = entry.invokedSkill;
    if (!isSkillName(name2)) return null;
    const origin = originOf(path46);
    return {
      t: "loaded",
      id: uuid,
      name: name2,
      at,
      tool: typeof entry.sourceToolUseID === "string",
      ...typeof entry.parentUuid === "string" ? { parent: entry.parentUuid } : {},
      ...origin ? { origin } : {}
    };
  }
  if (entry.isMeta === true || entry.isCompactSummary === true) return null;
  const text = textOf(entry.message.content);
  if (text === null) return null;
  const name = COMMAND.exec(text)?.[1];
  if (name === void 0) return text.trimStart().startsWith("<local-command-") ? null : { t: "talk" };
  if (name === "clear") return { t: "clear" };
  if (!isRecord2(entry.origin) || entry.origin.kind !== "human" || !isSkillName(name)) return { t: "talk" };
  return { t: "command", id: uuid, name, at };
}
function sameSkill(a, b) {
  return a === b || shortSkillName(a) === shortSkillName(b) && (!a.includes(":") || !b.includes(":"));
}
var SkillTracker = class {
  loads = [];
  agent;
  incomplete = false;
  /** The command the person typed last, until a row says which skill it loaded, or that it loaded none. */
  typed = null;
  /** Rows already counted: a repeated one counts once. */
  seen = /* @__PURE__ */ new Set();
  /** Something of the conversation was seen. */
  began = false;
  /** While true every entry matters; otherwise only those that may hold a skill (see readSkills). */
  get needsAll() {
    return this.typed !== null || !this.began;
  }
  state() {
    return { loads: this.loads, ...this.agent ? { agent: this.agent } : {}, incomplete: this.incomplete };
  }
  push(s) {
    if (s.t === "agent") {
      this.agent = s.name === "claude" ? void 0 : s.name;
      return;
    }
    if (s.t === "clear") {
      this.loads = [];
      this.typed = null;
      this.incomplete = false;
      this.began = true;
      return;
    }
    if (s.t === "compact") {
      if (!this.began) this.incomplete = true;
      this.began = true;
      this.typed = null;
      return;
    }
    this.began = true;
    const typed2 = this.typed;
    if (s.t === "command") {
      this.typed = s;
      return;
    }
    if (s.t === "loaded") {
      if (s.tool) this.add(s.id, { name: s.name, by: "claude", at: s.at, ...s.origin ? { origin: s.origin } : {} });
      else if (typed2 && s.parent === typed2.id && sameSkill(typed2.name, s.name)) {
        this.add(s.id, { name: s.name, by: "you", at: s.at, ...s.origin ? { origin: s.origin } : {} });
      }
      this.typed = null;
      return;
    }
    if (s.t === "reply" && typed2 && sameSkill(typed2.name, s.name)) {
      const name = s.name.includes(":") ? s.name : typed2.name;
      this.add(typed2.id, { name, by: "you", at: typed2.at, ...s.plugin ? { origin: "plugin" } : {} });
    }
    this.typed = null;
  }
  add(id, load) {
    if (isCc(load.name) || this.seen.has(id) || this.loads.length >= MAX_LOADS) return;
    this.seen.add(id);
    this.loads = [...this.loads, load];
  }
};
var SkillLog = class {
  tracker = new SkillTracker();
  held = null;
  /** The beginning of the transcript was not read. */
  hold() {
    this.held = [];
  }
  push(entry) {
    const s = skillSignal(entry);
    if (!s) return;
    if (!this.held) return this.tracker.push(s);
    const last = this.held[this.held.length - 1];
    if (last && (s.t === "talk" && last.t === "talk" || s.t === "reply" && last.t === "reply" && s.name === last.name)) return;
    this.held.push(s);
  }
  /** `head`: the tracker fed with everything before this parser's first entry. */
  join(head) {
    for (const s of this.held ?? []) head.push(s);
    this.held = null;
    this.tracker = head;
  }
  /** Undefined while the beginning is not read. */
  state() {
    return this.held ? void 0 : this.tracker.state();
  }
};
var MARKERS = ['"invokedSkill"', "<command-name>", '"attributionSkill"', '"agent-setting"', '"compact_boundary"'].map((s) => Buffer.from(s));
var CHUNK = 1024 * 1024;
async function readSkills(file, end = Infinity) {
  const tracker = new SkillTracker();
  const fh = await open(file, "r");
  try {
    const size = Math.min(end, (await fh.stat()).size);
    let offset = 0;
    let rest = [];
    while (offset < size) {
      const chunk = Buffer.allocUnsafe(Math.min(CHUNK, size - offset));
      const { bytesRead } = await fh.read(chunk, 0, chunk.length, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
      const got = chunk.subarray(0, bytesRead);
      const cut2 = got.lastIndexOf(10) + 1;
      if (cut2 === 0) {
        rest.push(got);
        continue;
      }
      scanLines(Buffer.concat([...rest, got.subarray(0, cut2)]), tracker);
      rest = cut2 < got.length ? [got.subarray(cut2)] : [];
    }
  } finally {
    await fh.close();
  }
  return tracker;
}
function scanLines(buf, tracker) {
  const next = MARKERS.map((m) => buf.indexOf(m));
  let pos = 0;
  while (pos < buf.length) {
    if (!tracker.needsAll) {
      let at = -1;
      MARKERS.forEach((m, i) => {
        if (next[i] !== -1 && next[i] < pos) next[i] = buf.indexOf(m, pos);
        if (next[i] !== -1 && (at === -1 || next[i] < at)) at = next[i];
      });
      if (at === -1) return;
      pos = Math.max(pos, buf.lastIndexOf(10, at) + 1);
    }
    const nl = buf.indexOf(10, pos);
    const lineEnd = nl === -1 ? buf.length : nl;
    try {
      const s = skillSignal(JSON.parse(buf.toString("utf8", pos, lineEnd)));
      if (s) tracker.push(s);
    } catch {
    }
    pos = lineEnd + 1;
  }
}

// src/hub/transcript/parse.ts
var RESULT_MAX = 2e3;
var QUEUED_DEDUP_MS = 30 * 6e4;
var INTERRUPTED = "[Request interrupted by user";
function endsTurn(entry) {
  if (entry.type === "assistant") return entry.isApiErrorMessage === true;
  if (entry.type !== "user" || !isRecord3(entry.message)) return false;
  const c = entry.message.content;
  const text = typeof c === "string" ? c : Array.isArray(c) ? c.map((b) => isRecord3(b) && b.type === "text" && typeof b.text === "string" ? b.text : "").join("") : "";
  return text.startsWith(INTERRUPTED);
}
var tag = (content, name) => new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(content)?.[1];
var EFFORT_LEVEL = /^[a-z]{1,16}$/;
var SUMMARY_MAX = 120;
var truncate = (s, max) => s.length > max ? s.slice(0, max) : s;
function actionResult(full, isError, secrets = []) {
  const clean2 = redactAppSecrets(full, [...secrets]);
  if (!isError || clean2.length <= RESULT_MAX) return { result: truncate(clean2, RESULT_MAX) };
  let end = clean2.slice(clean2.length - RESULT_MAX);
  const nl = end.indexOf("\n");
  if (nl !== -1 && nl < end.length - 1) end = end.slice(nl + 1);
  return { result: end, resultTruncated: true };
}
var WRAPPER_TAGS = /<\/?(?:pasted_content|teammate-message)(?:\s+[\w-]+="[^"]*")*\s*>/g;
var unwrapPrompt = (text) => text.replace(WRAPPER_TAGS, "");
function body(text) {
  const r = splitAttachments(text);
  return r.attachments.length ? { ...r, attachmentPaths: attachmentPaths(text) } : { text };
}
var AGENT_MESSAGE_PREFIX = "Another Claude session sent a message:";
var AGENT_BLOCK = /<(teammate-message|agent-message)((?:\s+[\w-]+="[^"]*")*)\s*>\n?([\s\S]*?)<\/\1>/g;
function attr(attrs, name) {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(attrs)?.[1];
}
function agentMessages(content, names = /* @__PURE__ */ new Map()) {
  const out = [];
  for (const m of content.matchAll(AGENT_BLOCK)) {
    const [, tag2, attrs, rawBody] = m;
    let text = rawBody.trim();
    let from;
    if (tag2 === "teammate-message") {
      from = attr(attrs, "teammate_id") ?? "";
      if (text.startsWith("{")) {
        try {
          const j = JSON.parse(text);
          const said = [j.result, j.message, j.content].find((v) => typeof v === "string" && v.trim() !== "");
          text = typeof said === "string" ? said.trim() : "";
          if (!from && typeof j.from === "string") from = j.from;
        } catch {
        }
      }
    } else {
      const id = attr(attrs, "from") ?? "";
      from = names.get(id) ?? "";
      const marker = "The report follows:";
      const at = rawBody.indexOf(marker);
      if (at >= 0) {
        text = rawBody.slice(at + marker.length).replace(/^\n/, "").split("\n").map((l) => l.startsWith("  ") ? l.slice(2) : l).join("\n").trim();
      }
    }
    if (text) out.push({ from, text: truncate(text, RESULT_MAX * 4) });
  }
  return out;
}
function toAgentMessage(name, input) {
  if (!isRecord3(input)) return null;
  const str3 = (v) => typeof v === "string" ? v.trim() : "";
  if (name === "Agent" || name === "Task") {
    const text = str3(input.prompt);
    if (!text) return null;
    return { to: str3(input.name) || str3(input.description), text: truncate(text, RESULT_MAX * 4) };
  }
  if (name === "SendMessage") {
    const text = str3(input.message);
    if (!text) return null;
    return { to: str3(input.to), text: truncate(text, RESULT_MAX * 4) };
  }
  return null;
}
var BLOCKED_REASON_MAX = 200;
var PATH_RE = /(?<=^|[\s"'`(=:,])(?:~|[A-Za-z]:)?[\\/][^\s"'`),;]+/g;
function blockedReason(full) {
  const line = full.replace(/<\/?[\w-]+>/g, "\n").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  const clean2 = line.replace(PATH_RE, "\u2026");
  return clean2.length > BLOCKED_REASON_MAX ? `${clean2.slice(0, BLOCKED_REASON_MAX - 1).trimEnd()}\u2026` : clean2;
}
function isRecord3(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function unknownShape(entry) {
  if (entry.type !== "user" && entry.type !== "assistant") return false;
  if (typeof entry.uuid !== "string" || typeof entry.timestamp !== "string" || !isRecord3(entry.message)) return true;
  const c = entry.message.content;
  return typeof c !== "string" && !Array.isArray(c);
}
var isTokenCount = (v) => typeof v === "number" && Number.isInteger(v) && v >= 0;
function contextTokens(usage) {
  if (!isRecord3(usage)) return void 0;
  const parts = [usage.input_tokens, usage.cache_read_input_tokens, usage.cache_creation_input_tokens];
  if (parts.some((v) => v !== void 0 && v !== null && !isTokenCount(v))) return void 0;
  const sum = parts.reduce((a, v) => a + (isTokenCount(v) ? v : 0), 0);
  return sum > 0 ? sum : void 0;
}
function cacheTtl(usage) {
  const c = isRecord3(usage) && isRecord3(usage.cache_creation) ? usage.cache_creation : void 0;
  if (!c) return void 0;
  const positive = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;
  if (positive(c.ephemeral_1h_input_tokens)) return "1h";
  if (positive(c.ephemeral_5m_input_tokens)) return "5m";
  return void 0;
}
function summarize2(name, input) {
  if (!isRecord3(input)) return "";
  let value;
  if (name === "Bash") value = input.command;
  else if (name === "Read" || name === "Edit" || name === "MultiEdit" || name === "Write") value = input.file_path;
  else value = Object.values(input).find((v) => typeof v === "string");
  return typeof value === "string" ? truncate(value, SUMMARY_MAX) : "";
}
function actionDiff(name, input) {
  if (!isRecord3(input)) return void 0;
  const str3 = (v) => typeof v === "string" ? v : void 0;
  const edits = [];
  if (name === "Edit") {
    const o = str3(input.old_string);
    const n = str3(input.new_string);
    if (o !== void 0 && n !== void 0) edits.push({ oldText: o, newText: n });
  } else if (name === "MultiEdit" && Array.isArray(input.edits)) {
    for (const e of input.edits) {
      if (!isRecord3(e)) continue;
      const o = str3(e.old_string);
      const n = str3(e.new_string);
      if (o !== void 0 && n !== void 0) edits.push({ oldText: o, newText: n });
    }
  } else if (name === "Write") {
    const c = str3(input.content);
    if (c !== void 0) edits.push({ oldText: "", newText: c });
  }
  return edits.length && toolDiff(edits) || void 0;
}
function cleanRecap(content) {
  return content.replace(/\s*\(\s*disable\s+recaps?\s+in\s+\/config\s*\)\s*\.?\s*$/i, "").trim();
}
function resultText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((b) => isRecord3(b) && typeof b.text === "string" ? b.text : "").filter(Boolean).join("\n");
  }
  return "";
}
function promptParts(prompt) {
  if (typeof prompt === "string") return { text: prompt, images: 0 };
  if (!Array.isArray(prompt)) return { text: "", images: 0 };
  const texts = [];
  let images = 0;
  for (const b of prompt) {
    if (!isRecord3(b)) continue;
    if (b.type === "text" && typeof b.text === "string") texts.push(b.text);
    else if (b.type === "image") images++;
  }
  return { text: texts.join("\n"), images };
}
function snapshot(ev) {
  return { ...ev, items: ev.items.map((i) => ({ ...i })) };
}
function withIndex(events, uuid) {
  if (events.length > 1) events.forEach((e, i) => e.id = `${uuid}#${i}`);
  return events;
}
var UNKNOWN_COMMAND = /^Unknown command: (\/\S+?)(?:\. Did you mean (\/\S+?)\?)?\.?$/;
var TranscriptParser = class {
  /** @param keys trusted marker keys of the session; when given, other app-message blocks are ignored. */
  constructor(keys, opts = {}) {
    this.keys = keys;
    this.opts = opts;
  }
  keys;
  opts;
  open = null;
  byToolUse = /* @__PURE__ */ new Map();
  questions = /* @__PURE__ */ new Map();
  /** Subagent id → its description (from the Agent tool result), to name a subagent's hand-back. */
  agentNames = /* @__PURE__ */ new Map();
  /** Agent tool_use id → the name shown for that agent, until its result gives the agent id. */
  agentCalls = /* @__PURE__ */ new Map();
  /** Agent/SendMessage tool_use id → its toAgent event, until its result says whether it ran. */
  toAgentCalls = /* @__PURE__ */ new Map();
  /** Queued prompts already shown, to skip a later identical user entry. */
  queued = [];
  /**
   * Ids of the app messages already shown. A delivery can be recorded more than once: as the queued
   * task-notification and as the user entry of the turn it then starts (spec 2026-12-02-send-now).
   */
  appShown = /* @__PURE__ */ new Set();
  /** The last `!` command, for the output entry that follows it. */
  lastShell = null;
  /** `message.model` of the latest main-thread assistant entry (synthetic ones ignored). */
  model;
  /**
   * Effort level set by the latest `/effort` (its local-command output), until a reply says which level it ran at
   * (`effort` below). When the latest reply says none (an older Claude Code, a model without effort levels), until
   * the next prompt typed in the terminal: from then on the level the prompt hook recorded (meta) wins, if any.
   */
  effortCommand;
  /**
   * The level the latest main-thread reply ran at (its top-level `effort`; synthetic replies ignored): the only
   * trace of a change made with Shift+↑/↓, which writes nothing itself (seen on Claude Code 2.1.355). Undefined when
   * that reply says none. `perTurnEffort` beside it had the same value in every reply seen that has both.
   */
  effort;
  /** In a turn with `ultrathink`: its replies run at a level of their own, which is not the session's. */
  oneTurnEffort = false;
  /**
   * When the latest main-thread turn ended by Esc ("[Request interrupted by user…]") or an API error
   * reply. Neither fires the Stop hook, so the hub uses this to drop the turn's busy marker (review 0.6.11).
   */
  turnEndedAt;
  /** `version` (Claude Code) of the latest main-thread entry that carries one. */
  claudeVersion;
  /**
   * The latest `custom-title` entry: the name the person gave the conversation (`claude -n` or `/rename`). Claude
   * Code keeps it in the transcript, so it outlives the process; its `agent-name` may be an automatic title.
   */
  customTitle;
  /** Tokens in the context at the latest main-thread reply, or left by the latest compaction (unknown when it did not say). */
  contextTokens;
  /**
   * When the prompt cache was last used: the latest main-thread reply, or a compaction after it (the context it
   * left is written to the cache anew by the next request anyway). See shared/promptCache.ts.
   */
  lastActivityAt;
  /** The lifetime of the latest main-thread cache write ('5m' or '1h'), once one was seen. */
  cacheTtl;
  /** The latest compaction (`compact_boundary`): when, and whether `/compact` or automatic. */
  lastCompact;
  /** The latest command Claude Code rejected as unknown (a `system` entry; see UNKNOWN_COMMAND). */
  rejectedCommand;
  /** The skills loaded in the conversation and its agent (see skills.ts). */
  skills = new SkillLog();
  /**
   * User and assistant entries dropped for their shape (no uuid or timestamp, no message, content neither text
   * nor blocks): a sign that Claude Code changed its transcript format. Other entry types are not counted: Claude
   * Code adds bookkeeping types often, and the parser ignores them on purpose.
   */
  unrecognized = 0;
  /**
   * Subagent hand-backs shown without a name because the Agent call that names them was not seen. A full read
   * may know the name: a reader of the end of the file reads more when this grows (see tail.ts).
   */
  agentNameMisses = 0;
  /** The values hidden in action outputs: the session's trusted keys and the hub's secrets (opts.secrets). */
  secrets() {
    return [...this.keys ?? [], ...this.opts.secrets?.() ?? []];
  }
  /** Returns new or updated events (same id = replace). */
  push(entry) {
    if (!isRecord3(entry)) return [];
    if (!this.opts.sidechain) this.skills.push(entry);
    if (entry.type === "custom-title") {
      const title = typeof entry.customTitle === "string" ? entry.customTitle.trim() : "";
      if (title) this.customTitle = title;
      return [];
    }
    if (unknownShape(entry)) this.unrecognized++;
    const uuid = entry.uuid;
    const ts = entry.timestamp;
    if (typeof uuid !== "string" || typeof ts !== "string") return [];
    if (entry.isSidechain === true && !this.opts.sidechain) return [];
    if (typeof entry.version === "string" && entry.version) this.claudeVersion = entry.version;
    if (entry.type === "system" && entry.subtype === "away_summary" && typeof entry.content === "string") {
      const text = cleanRecap(entry.content);
      if (!text) return [];
      this.open = null;
      return [{ kind: "recap", id: uuid, ts, text }];
    }
    if (endsTurn(entry) || entry.type === "system" && entry.subtype === "turn_duration") this.oneTurnEffort = false;
    if (endsTurn(entry)) this.turnEndedAt = ts;
    else if (entry.type === "assistant") this.turnEndedAt = void 0;
    if (entry.type === "system" && entry.subtype === "compact_boundary") {
      this.compacted(ts, entry.compactMetadata);
      return [];
    }
    if (entry.type === "system" && entry.subtype === "informational" && typeof entry.content === "string") {
      const m = UNKNOWN_COMMAND.exec(entry.content.trim());
      if (m) this.rejectedCommand = { cmd: m[1], ...m[2] ? { suggestion: m[2] } : {}, at: ts };
      return [];
    }
    if (entry.type === "attachment") return this.attachment(uuid, ts, entry.attachment);
    const message = isRecord3(entry.message) ? entry.message : void 0;
    if (!message) return [];
    if (entry.type === "assistant") {
      const model = message.model;
      if (typeof model === "string" && model && model !== "<synthetic>") {
        this.model = model;
        const used = contextTokens(message.usage);
        if (used !== void 0) {
          this.contextTokens = used;
          this.lastActivityAt = ts;
        }
        const ttl = cacheTtl(message.usage);
        if (ttl) this.cacheTtl = ttl;
        if (!this.oneTurnEffort) {
          this.effort = typeof entry.effort === "string" && EFFORT_LEVEL.test(entry.effort) ? entry.effort : void 0;
          if (this.effort) this.effortCommand = void 0;
        }
      }
      return this.assistant(uuid, ts, message.content);
    }
    if (entry.type === "user") {
      const fromAgent = this.peer(uuid, ts, entry.origin, message.content);
      if (fromAgent) return fromAgent;
    }
    if (entry.type === "user" && entry.isMeta !== true) {
      if (entry.isCompactSummary === true) return [{ kind: "notice", id: uuid, ts, code: "compacted" }];
      const evs = this.user(uuid, ts, message.content, entry.toolUseResult);
      if (entry.promptSource !== "suggestion_accepted") return evs;
      return evs.map((e) => e.kind === "user" && e.origin === "terminal" && !e.shell ? { ...e, fromSuggestion: true } : e);
    }
    return [];
  }
  /** A compaction: the context now holds what it left (`postTokens`), until the next reply says otherwise. */
  compacted(ts, meta) {
    const m = isRecord3(meta) ? meta : {};
    const trigger = m.trigger === "manual" || m.trigger === "auto" ? m.trigger : void 0;
    this.lastCompact = { at: ts, ...trigger ? { trigger } : {} };
    this.contextTokens = isTokenCount(m.postTokens) ? m.postTokens : void 0;
    this.lastActivityAt = ts;
  }
  /**
   * A prompt the user typed while Claude was busy is recorded only as a queued_command attachment. So is an app
   * message the waiter delivered during the turn ("send now", spec 2026-12-02-send-now): hook feedback queued
   * as a task-notification, with the same keyed blocks as the end-of-turn delivery.
   */
  attachment(uuid, ts, a) {
    if (isRecord3(a) && a.type === "ultrathink_effort") {
      this.oneTurnEffort = true;
      return [];
    }
    if (isRecord3(a) && a.type === "queued_command" && a.commandMode === "task-notification" && typeof a.prompt === "string") {
      return this.opts.sidechain ? [] : this.appMessages(uuid, ts, a.prompt);
    }
    if (!isRecord3(a) || a.type !== "queued_command" || a.commandMode !== "prompt") return [];
    if (a.isMeta === true || a.humanTurn !== true) return [];
    const parts = promptParts(a.prompt);
    const text = unwrapPrompt(parts.text);
    const images = parts.images;
    const pasted = Array.isArray(a.imagePasteIds) ? a.imagePasteIds.length : 0;
    if (!text.trim() && !images && !pasted) return [];
    this.open = null;
    this.queued.push({ text: text.trim(), at: Date.parse(ts) || 0 });
    const n = Math.max(images, pasted);
    return [{ kind: "user", id: uuid, ts, ...body(text), origin: "terminal", ...n ? { images: n } : {} }];
  }
  /** The app messages (keyed blocks) in `content`, each shown once. */
  appMessages(uuid, ts, content) {
    const msgs = unwrapMessages(content, this.keys).filter((m) => !this.appShown.has(m.id));
    if (msgs.length === 0) return [];
    for (const m of msgs) this.appShown.add(m.id);
    this.open = null;
    return withIndex(
      msgs.map((m) => ({
        kind: "user",
        id: uuid,
        ts,
        ...body(m.text),
        origin: "app",
        appMessageId: m.id
      })),
      uuid
    );
  }
  takeQueued(text, ts) {
    const at = Date.parse(ts) || 0;
    this.queued = this.queued.filter((q) => at - q.at <= QUEUED_DEDUP_MS);
    const want = text.trim();
    const i = this.queued.findIndex((q) => q.text === want);
    if (i < 0) return false;
    this.queued.splice(i, 1);
    return true;
  }
  assistant(uuid, ts, content) {
    if (!Array.isArray(content)) return [];
    const created = [];
    const updated = [];
    let assistantEv;
    for (const block of content) {
      if (!isRecord3(block)) continue;
      if (block.type === "text" && typeof block.text === "string") {
        if (!block.text.trim()) continue;
        this.open = null;
        if (assistantEv) assistantEv.text += block.text;
        else {
          assistantEv = { kind: "assistant", id: uuid, ts, text: block.text };
          created.push(assistantEv);
        }
      } else if (block.type === "tool_use" && typeof block.id === "string") {
        const name = typeof block.name === "string" ? block.name : "";
        const questions = name === "AskUserQuestion" ? parseQuestions(block.input) : null;
        if (questions) {
          this.open = null;
          const q = { kind: "question", id: uuid, ts, toolUseId: block.id, questions };
          this.questions.set(block.id, q);
          created.push(q);
          continue;
        }
        const toAgent = toAgentMessage(name, block.input);
        if (toAgent) {
          this.open = null;
          const ev = { kind: "toAgent", id: uuid, ts, ...toAgent };
          created.push(ev);
          this.toAgentCalls.set(block.id, ev);
          if (name !== "SendMessage") this.agentCalls.set(block.id, toAgent.to);
          continue;
        }
        const action = { toolUseId: block.id, name, summary: summarize2(name, block.input) };
        const diff = this.opts.diffs === false ? void 0 : actionDiff(name, block.input);
        if (diff) action.diff = diff;
        if (!this.open) {
          this.open = { kind: "actions", id: uuid, ts, items: [] };
          created.push(this.open);
        } else if (!created.includes(this.open) && !updated.includes(this.open)) {
          updated.push(this.open);
        }
        this.open.items.push(action);
        this.byToolUse.set(block.id, this.open);
      }
    }
    if (created.length > 1) created.forEach((e, i) => e.id = `${uuid}#${i}`);
    return [...updated, ...created].map((e) => e.kind === "actions" ? snapshot(e) : e);
  }
  user(uuid, ts, input, toolUseResult) {
    const content = this.opts.sidechain && typeof input === "string" ? stripAppBlocks(input) : input;
    if (Array.isArray(content)) {
      const out = this.toolResults(content, toolUseResult);
      const parts = promptParts(content);
      const text2 = unwrapPrompt(parts.text);
      const images = parts.images;
      if ((text2.trim() || images) && !text2.startsWith(INTERRUPTED) && !this.takeQueued(text2, ts)) {
        this.open = null;
        this.promptTyped();
        out.push({ kind: "user", id: uuid, ts, ...body(text2), origin: "terminal", ...images ? { images } : {} });
      }
      return out;
    }
    if (typeof content !== "string") return [];
    if (!this.opts.sidechain && unwrapMessages(content, this.keys).length > 0) return this.appMessages(uuid, ts, content);
    const cmd = /<command-name>\s*(\/[^<\s]+)\s*<\/command-name>/.exec(content)?.[1];
    if (cmd) {
      const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(content)?.[1]?.trim();
      const cc = isCcCommand(args ? `${cmd} ${args}` : cmd);
      if (cc === "on" || cc === "off") return [{ kind: "notice", id: uuid, ts, code: cc === "on" ? "connected" : "disconnected" }];
      if (cc === "unknown" || cc === "answers-on" || cc === "answers-off" || cc === "window-on" || cc === "window-off") return [];
    }
    const shellIn = tag(content, "bash-input");
    if (shellIn !== void 0) {
      this.open = null;
      this.lastShell = shellIn;
      return [{ kind: "user", id: uuid, ts, text: shellIn, origin: "terminal", shell: true }];
    }
    const stdout = tag(content, "bash-stdout");
    const stderr = tag(content, "bash-stderr");
    if (stdout !== void 0 || stderr !== void 0) {
      const err = (stderr ?? "").trim();
      const result = [stdout ?? "", stderr ?? ""].filter((x) => x.trim()).join("\n");
      const item = { toolUseId: uuid, name: "Shell", summary: truncate(this.lastShell ?? "", SUMMARY_MAX), ...actionResult(result, !!err, this.secrets()) };
      if (err) item.isError = true;
      this.lastShell = null;
      this.open = null;
      return [{ kind: "actions", id: uuid, ts, items: [item] }];
    }
    const t = content.trimStart();
    if (t.startsWith("<local-command-stdout>")) this.localCommand(tag(t, "local-command-stdout") ?? "");
    if (t.startsWith("<command-") || t.startsWith("<local-command-") || t.startsWith("<task-notification>") || t.startsWith("<system-reminder>")) {
      return [];
    }
    const text = unwrapPrompt(content);
    if (!text.trim()) return [];
    if (this.takeQueued(text, ts)) return [];
    this.open = null;
    this.promptTyped();
    return [{ kind: "user", id: uuid, ts, ...body(text), origin: "terminal" }];
  }
  /** A new prompt: `ultrathink` was for the turn before, and a hook-fed effort takes over (see effortCommand). */
  promptTyped() {
    this.oneTurnEffort = false;
    if (!this.effort) this.effortCommand = void 0;
  }
  /**
   * The output of `/model` and `/effort` (typed in the terminal, in the app or sent by the chip), so the
   * model and effort shown change as soon as the command runs, not at the next reply. Claude Code 2.1.332:
   * "Set model to `Opus 5.5` and saved as …", "Set effort level to max (this session only): …",
   * "Effort level set to auto".
   */
  localCommand(out) {
    const model = /^Set model to `([^`\n]{1,60})`/.exec(out)?.[1]?.trim();
    if (model) this.model = model;
    const effort = /^(?:Set effort level to|Effort level set to) ([a-z]{1,16})\b/.exec(out)?.[1];
    if (effort) this.effortCommand = effort;
  }
  /**
   * A teammate's or subagent's message (agent teams, SendMessage, a subagent's hand-back): Claude Code
   * stores it as a user entry (older versions without `isMeta`), but the user did not type it. Shown as the
   * agent's, with only what it said. Newer versions add `origin: {kind: 'peer', name, handbackReportText}`.
   * Null when the entry is not one.
   */
  peer(uuid, ts, origin, content) {
    const text = typeof content === "string" ? content : promptParts(content).text;
    const isPeer = isRecord3(origin) && origin.kind === "peer";
    if (!isPeer && !text.trimStart().startsWith(AGENT_MESSAGE_PREFIX)) return null;
    let msgs = agentMessages(text, this.agentNames);
    if (isPeer) {
      const name = typeof origin.name === "string" && origin.name ? origin.name : void 0;
      const report2 = typeof origin.handbackReportText === "string" ? origin.handbackReportText.trim() : "";
      if (msgs.length === 0 && report2) msgs = [{ from: "", text: truncate(report2, RESULT_MAX * 4) }];
      if (msgs.length === 1) {
        if (report2) msgs[0].text = truncate(report2, RESULT_MAX * 4);
        if (name && !msgs[0].from) msgs[0].from = name;
      }
    }
    for (const m of text.matchAll(AGENT_BLOCK)) {
      const id = m[1] === "agent-message" ? attr(m[2], "from") : void 0;
      if (id && !this.agentNames.has(id)) this.agentNameMisses++;
    }
    this.open = null;
    return msgs.map((m, i, all) => ({ kind: "agent", id: all.length > 1 ? `${uuid}#${i}` : uuid, ts, ...m }));
  }
  toolResults(blocks, toolUseResult) {
    const out = /* @__PURE__ */ new Map();
    for (const block of blocks) {
      if (!isRecord3(block) || block.type !== "tool_result" || typeof block.tool_use_id !== "string") continue;
      const q = this.questions.get(block.tool_use_id);
      if (q) {
        const a = isRecord3(toolUseResult) && isRecord3(toolUseResult.answers) ? toolUseResult.answers : void 0;
        const values = a ? Object.values(a) : [];
        if (block.is_error === true) {
          q.error = true;
          q.answerText = truncate(resultText(block.content), RESULT_MAX);
        } else if (a && values.length > 0 && values.every((v) => typeof v === "string")) q.answers = { ...a };
        else q.answerText = truncate(resultText(block.content), RESULT_MAX);
        this.questions.delete(block.tool_use_id);
        out.set(q.id, { ...q });
        continue;
      }
      const sent = this.toAgentCalls.get(block.tool_use_id);
      if (sent) {
        this.toAgentCalls.delete(block.tool_use_id);
        if (block.is_error === true) {
          sent.blocked = true;
          const reason = blockedReason(resultText(block.content));
          if (reason) sent.blockedReason = reason;
          out.set(sent.id, { ...sent });
        }
      }
      const call = this.agentCalls.get(block.tool_use_id);
      if (call !== void 0) {
        const id = /agentId:\s*([\w-]+)/.exec(resultText(block.content))?.[1];
        if (id && call) this.agentNames.set(id, call);
        this.agentCalls.delete(block.tool_use_id);
        continue;
      }
      const ev = this.byToolUse.get(block.tool_use_id);
      const item = ev?.items.find((i) => i.toolUseId === block.tool_use_id);
      if (!ev || !item) continue;
      const full = resultText(block.content);
      if (item.name === "Agent" || item.name === "Task") {
        const id = /agentId:\s*([\w-]+)/.exec(full)?.[1];
        if (id && item.summary) this.agentNames.set(id, item.summary);
      }
      const failed = block.is_error === true;
      Object.assign(item, actionResult(full, failed, this.secrets()));
      if (failed) item.isError = true;
      this.byToolUse.delete(block.tool_use_id);
      out.set(ev.id, snapshot(ev));
    }
    return [...out.values()];
  }
};
function cacheOf(p) {
  return {
    ...p.contextTokens !== void 0 ? { tokens: p.contextTokens } : {},
    ...p.lastActivityAt ? { lastActivityAt: p.lastActivityAt } : {},
    ...p.cacheTtl ? { ttl: p.cacheTtl } : {}
  };
}

// src/hub/transcript/tail.ts
import { open as open2 } from "node:fs/promises";
var TAIL_BYTES = 64 * 1024;
function syncs(ev) {
  if (ev.kind === "user") return ev.origin === "app" || ev.shell === true;
  return ev.kind === "assistant" || ev.kind === "recap" || ev.kind === "question" || ev.kind === "toAgent";
}
var MAX_TAIL_BYTES = 4 * 1024 * 1024;
async function scanTail(file, keys, first, max = Infinity, everyEvent = false, secrets) {
  let fh;
  try {
    fh = await open2(file, "r");
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
  try {
    const { size } = await fh.stat();
    for (let len = Math.min(first, size); ; len = Math.min(size, len * 4)) {
      const start = size - len;
      if (len > max && start > 0) return { r: { settled: false, from: 0, hidden: /* @__PURE__ */ new Set(), firstTs: NaN }, start: 0, bytes: 0 };
      const buf = Buffer.allocUnsafe(len);
      let got = 0;
      while (got < len) {
        const { bytesRead } = await fh.read(buf, got, len - got, start + got);
        if (bytesRead === 0) break;
        got += bytesRead;
      }
      const r = parseTail(buf.subarray(0, got), start === 0, keys, everyEvent, secrets);
      if (r.settled || start === 0) return { r, start: start + r.from, bytes: got };
    }
  } finally {
    await fh.close();
  }
}
async function readTranscriptTail(file, keys, first = TAIL_BYTES, secrets) {
  const found = await scanTail(file, keys, first, Infinity, false, secrets);
  if (!found) return { bytes: 0 };
  const { r, bytes } = found;
  const cache2 = r.cache && Object.keys(r.cache).length > 0 ? { cache: r.cache } : {};
  return { ...r.last ? { last: r.last } : {}, ...r.model ? { model: r.model } : {}, ...r.title ? { title: r.title } : {}, ...cache2, ...r.skills ? { skills: r.skills } : {}, bytes, ...r.unrecognized ? { unrecognized: true } : {} };
}
async function findTailStart(file, keys, first = TAIL_BYTES, max = MAX_TAIL_BYTES) {
  const found = await scanTail(file, keys, first, max, true);
  if (!found) return null;
  return found.start === 0 ? { start: 0, hidden: /* @__PURE__ */ new Set(), firstTs: NaN } : { start: found.start, hidden: found.r.hidden, firstTs: found.r.firstTs };
}
function parseTail(buf, whole, keys, everyEvent = false, secrets) {
  let from = 0;
  if (!whole) {
    const nl = buf.indexOf(10);
    if (nl === -1) return { settled: false, from: 0, hidden: /* @__PURE__ */ new Set(), firstTs: NaN };
    from = nl + 1;
  }
  const end = buf.lastIndexOf(10) + 1;
  const lines2 = end > from ? buf.toString("utf8", from, end).split("\n") : [];
  const parser = new TranscriptParser(keys, secrets ? { secrets } : {});
  const events = /* @__PURE__ */ new Map();
  const createdAt = /* @__PURE__ */ new Map();
  let sync = -1;
  let missesAtSync = 0;
  let firstTs = NaN;
  let entry = 0;
  let skipped = 0;
  for (const raw of lines2) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (!line.trim()) continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      skipped++;
      continue;
    }
    entry++;
    if (Number.isNaN(firstTs)) {
      const ts = parsed?.timestamp;
      if (typeof ts === "string") firstTs = Date.parse(ts);
    }
    for (const ev of parser.push(parsed)) {
      if (!events.has(ev.id)) {
        createdAt.set(ev.id, entry);
        if (sync === -1 && syncs(ev)) {
          sync = entry;
          missesAtSync = parser.agentNameMisses;
        }
      }
      events.set(ev.id, ev);
    }
  }
  const last = [...events.values()].at(-1);
  const model = parser.model;
  const title = parser.customTitle;
  const cache2 = cacheOf(parser);
  const hidden = new Set([...createdAt].filter(([, at]) => sync === -1 || at < sync).map(([id]) => id));
  const base = { from, hidden, firstTs };
  const no = { ...base, settled: false };
  if (whole) return { ...base, last, model, title, cache: cache2, skills: parser.skills.state(), settled: true, unrecognized: events.size === 0 && skipped + parser.unrecognized > 0 };
  if (!last || model === void 0 || sync === -1 || createdAt.get(last.id) <= sync) return no;
  if (last.kind === "agent" || parser.agentNameMisses > missesAtSync) return no;
  for (const ev of events.values()) {
    if (ev.kind !== "user" || ev.shell || createdAt.get(ev.id) < sync) continue;
    if (ev.origin === "app" && !everyEvent) continue;
    if (!(Date.parse(ev.ts) - QUEUED_DEDUP_MS >= firstTs)) return no;
  }
  return { ...base, last, model, title, cache: cache2, settled: true };
}

// src/hub/transcript/reader.ts
var CHUNK2 = 64 * 1024;
var TranscriptReader = class _TranscriptReader {
  /**
   * @param opts.tail when the transcript is larger than this many bytes, the first read parses only its end (from
   * a point where the result is the full read's, see findTailStart) and `readAll` reads the rest when the
   * conversation is opened. Without it the whole file is read.
   */
  constructor(path46, keys, opts = {}) {
    this.path = path46;
    this.keys = keys;
    this.opts = opts;
    this.parser = new TranscriptParser(keys, opts);
  }
  path;
  keys;
  opts;
  offset = 0;
  /** Pieces of the current incomplete line (joined only once its newline arrives: linear time). */
  partial = [];
  decoder = new StringDecoder("utf8");
  parser;
  events = /* @__PURE__ */ new Map();
  // insertion order = first appearance (replaced by readAll)
  chain = Promise.resolve();
  /** Number of non-empty lines that were not valid JSON. */
  skipped = 0;
  /** The first read may start near the end (opts.tail); done once per reader. */
  tailTried = false;
  /** Offset where reading started: the bytes before it (the head) are not read yet. */
  headEnd = 0;
  /** Ids of events that the entries of the tail before its sync point create or update (see findTailStart). */
  hidden = /* @__PURE__ */ new Set();
  /** Epoch ms of the first entry of the tail (NaN: unknown), while the head is not read. */
  tailFirstTs = NaN;
  /** Bytes read from the file so far, the head included once read (for tests and measures). */
  read = 0;
  /** The beginning of the transcript is not read yet (a tail start): `all()` holds only the latest events. */
  headUnread() {
    return this.headEnd > 0;
  }
  /** Epoch ms before which every unread event lies, while partial; undefined otherwise. */
  unreadBefore() {
    return this.headEnd > 0 && !Number.isNaN(this.tailFirstTs) ? this.tailFirstTs : void 0;
  }
  /** Bytes read so far. */
  bytesRead() {
    return this.read;
  }
  /**
   * Reads the beginning left out by a tail start, so that `all()` and the session details are the full read's.
   * Emits nothing: the events it finds are older than those already given (the next `readNew` goes on from where
   * reading stopped). Runs in turn with readNew.
   */
  readAll() {
    const run2 = this.chain.then(() => this.doReadAll());
    this.chain = run2.catch(() => void 0);
    return run2;
  }
  async doReadAll() {
    if (this.headEnd === 0) return;
    const fresh = new _TranscriptReader(this.path, this.keys, { diffs: this.opts.diffs, sidechain: this.opts.sidechain, secrets: this.opts.secrets });
    await fresh.doRead(this.offset);
    if (fresh.offset !== this.offset) return;
    this.partial = fresh.partial;
    this.decoder = fresh.decoder;
    this.parser = fresh.parser;
    this.events = fresh.events;
    this.skipped = fresh.skipped;
    this.read += fresh.read;
    this.headEnd = 0;
    this.hidden = /* @__PURE__ */ new Set();
    this.tailFirstTs = NaN;
  }
  /** Events produced since the last call (updated events keep their id). */
  readNew() {
    const run2 = this.chain.then(() => this.doRead());
    this.chain = run2.catch(() => void 0);
    return run2;
  }
  /** Consolidated list: first-appearance order, latest version of each id. */
  all() {
    return [...this.events.values()];
  }
  /** Raw model id of the latest assistant reply, if any. */
  model() {
    return this.parser.model;
  }
  /** When the latest turn ended by Esc or an API error, if any. */
  turnEndedAt() {
    return this.parser.turnEndedAt;
  }
  /** Effort level of the latest `/effort`, while no reply came after it (see TranscriptParser.effortCommand). */
  effortCommand() {
    return this.parser.effortCommand;
  }
  /** Effort level the latest reply ran at, when it says so (see TranscriptParser.effort). */
  effort() {
    return this.parser.effort;
  }
  /** The latest command Claude Code rejected as unknown, if any. */
  rejectedCommand() {
    return this.parser.rejectedCommand;
  }
  /** The name the person gave the conversation in Claude Code (`-n`, `/rename`), if any (see TranscriptParser). */
  customTitle() {
    return this.parser.customTitle;
  }
  /** Claude Code version recorded in the latest transcript lines, if any. */
  claudeVersion() {
    return this.parser.claudeVersion;
  }
  /**
   * Nothing could be shown and some lines were of a shape the parser does not know (not JSON, or user and
   * assistant entries it cannot read): most likely a newer Claude Code transcript format. The app says so
   * instead of showing an empty chat. Bookkeeping lines alone (a new session) do not count.
   */
  unrecognized() {
    return this.events.size === 0 && this.skipped + this.parser.unrecognized > 0;
  }
  /** What the prompt cache warning needs (see shared/promptCache.ts). */
  cache() {
    return cacheOf(this.parser);
  }
  /** The skills loaded and the agent; undefined while the beginning is not read (see readSkills). */
  skills() {
    return this.parser.skills.state();
  }
  /** Reads only the skills of the part left out by a tail start (one light pass, see transcript/skills.ts). */
  async readHeadSkills() {
    if (this.skills()) return;
    const { parser, headEnd } = this;
    const head = await readSkills(this.path, headEnd);
    if (this.parser === parser && !parser.skills.state()) parser.skills.join(head);
  }
  /** Tokens in the context now, and the last compaction (see TranscriptParser). */
  context() {
    const { contextTokens: tokens, lastCompact } = this.parser;
    return { ...tokens !== void 0 ? { tokens } : {}, ...lastCompact ? { lastCompactAt: lastCompact.at } : {} };
  }
  reset() {
    this.offset = 0;
    this.partial = [];
    this.decoder = new StringDecoder("utf8");
    this.parser = new TranscriptParser(this.keys, this.opts);
    this.events.clear();
    this.skipped = 0;
    this.headEnd = 0;
    this.hidden.clear();
    this.tailFirstTs = NaN;
  }
  /** On the first read of a large transcript (opts.tail), where to start instead of 0. */
  async startTail() {
    this.tailTried = true;
    const limit = this.opts.tail;
    if (limit === void 0) return;
    try {
      if ((await stat(this.path)).size <= limit) return;
    } catch {
      return;
    }
    const t = await findTailStart(this.path, this.keys, limit);
    if (!t || t.start === 0) return;
    this.offset = t.start;
    this.headEnd = t.start;
    this.parser.skills.hold();
    this.hidden = t.hidden;
    this.tailFirstTs = t.firstTs;
  }
  /** @param until read up to this offset only (readAll), not to the end of the file. */
  async doRead(until2) {
    if (!this.tailTried && this.offset === 0) await this.startTail();
    if (this.offset > 0 && until2 === void 0) {
      try {
        if ((await stat(this.path)).size === this.offset) return [];
      } catch (err) {
        if (err.code === "ENOENT") return [];
        throw err;
      }
    }
    let handle;
    try {
      handle = await open3(this.path, "r");
    } catch (err) {
      if (err.code === "ENOENT") return [];
      throw err;
    }
    const out = /* @__PURE__ */ new Map();
    try {
      const { size: fileSize } = await handle.stat();
      if (fileSize < this.offset) this.reset();
      const size = until2 === void 0 ? fileSize : Math.min(until2, fileSize);
      const buf = Buffer.allocUnsafe(CHUNK2);
      while (this.offset < size) {
        const { bytesRead } = await handle.read(buf, 0, Math.min(CHUNK2, size - this.offset), this.offset);
        if (bytesRead === 0) break;
        this.offset += bytesRead;
        this.read += bytesRead;
        const text = this.decoder.write(buf.subarray(0, bytesRead));
        let start = 0;
        for (let nl = text.indexOf("\n"); nl !== -1; nl = text.indexOf("\n", start)) {
          this.partial.push(text.slice(start, nl));
          const raw = this.partial.join("");
          this.partial = [];
          this.consume(raw, out);
          start = nl + 1;
        }
        if (start < text.length) this.partial.push(text.slice(start));
      }
    } finally {
      await handle.close();
    }
    return [...out.values()];
  }
  consume(raw, out) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (!line.trim()) return;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      this.skipped++;
      return;
    }
    for (const ev of this.parser.push(entry)) {
      if (this.hidden.has(ev.id)) continue;
      this.events.set(ev.id, ev);
      out.delete(ev.id);
      out.set(ev.id, ev);
    }
  }
};

// src/hub/fileCache.ts
import fs12 from "node:fs/promises";
import path10 from "node:path";
var SETTLE_MS = 2e3;
var LISTING_MS = 200;
var VERIFY_MS = 1e4;
var keyOf = (st) => `${st.mtimeMs}:${st.ctimeMs}:${st.size}:${st.ino}`;
function same(a, b) {
  if (a instanceof Set && b instanceof Set) return a.size === b.size && [...a].every((x) => b.has(x));
  return JSON.stringify(a) === JSON.stringify(b);
}
function deepFreeze(v) {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v)) deepFreeze(x);
  }
  return v;
}
var FileCache = class {
  /**
   * `now`: the wall clock, compared with file times (never a test's fake clock). `home`: the state folder,
   * whose files are looked up in their folder's listing first.
   */
  constructor(now = Date.now, home = () => paths().home, onStale, platform = process.platform) {
    this.now = now;
    this.home = home;
    this.onStale = onStale;
    this.platform = platform;
    this.verifiedAt = now();
  }
  now;
  home;
  onStale;
  platform;
  entries = /* @__PURE__ */ new Map();
  listings = /* @__PURE__ */ new Map();
  gen = 0;
  /** This build reads everything again and compares (see VERIFY_MS). */
  verifying = false;
  verifiedAt;
  /** Set when a check found a change the stat did not show: from then on every lookup reads. */
  disabled = false;
  /** For tests: how many files or folders were actually read. */
  reads = 0;
  underHome(p) {
    return p.startsWith(this.home() + path10.sep);
  }
  /** `trustStat` false: read on every lookup, whatever the stat says (a folder on Windows). */
  async cached(k, file, read2, missing, trustStat = true) {
    let st;
    try {
      st = await fs12.stat(file);
    } catch {
      this.entries.delete(k);
      return missing;
    }
    const key = keyOf(st);
    const hit = this.entries.get(k);
    const trusted = trustStat && !!hit && hit.key === key && hit.readAt - hit.mtimeMs > SETTLE_MS;
    if (trusted && !this.verifying && !this.disabled) {
      hit.gen = this.gen;
      return hit.value;
    }
    const readAt = this.now();
    let value;
    try {
      value = await read2();
    } catch {
      this.entries.delete(k);
      return missing;
    }
    this.reads++;
    if (trusted && !this.disabled && !same(hit.value, value)) {
      const again = await fs12.stat(file).catch(() => null);
      if (again && keyOf(again) === key) {
        this.disabled = true;
        this.onStale?.(file);
      }
    }
    this.entries.set(k, { key, readAt, mtimeMs: st.mtimeMs, value, gen: this.gen });
    return value;
  }
  /** The names in `dir` (null: missing), checked at most every LISTING_MS. Under the state folder, a folder its parent does not list is missing. */
  listing(dir, parentCheck = true) {
    const t = this.now();
    const memo2 = this.listings.get(dir);
    if (memo2 && t >= memo2.at && t - memo2.at < LISTING_MS) return memo2.value;
    const value = (async () => {
      if (parentCheck && this.underHome(dir)) {
        const up = await this.listing(path10.dirname(dir), false);
        if (up !== null && !up.has(path10.basename(dir))) {
          this.entries.delete(`dir:${dir}`);
          return null;
        }
      }
      return this.cached(`dir:${dir}`, dir, async () => new Set(await fs12.readdir(dir)), null, this.platform !== "win32");
    })();
    this.listings.set(dir, { at: t, value });
    return value;
  }
  /** False when the file is surely missing (its folder under the state folder does not list it). */
  async has(file) {
    if (!this.underHome(file)) return true;
    const names = await this.listing(path10.dirname(file));
    return names !== null && names.has(path10.basename(file));
  }
  /** Parsed JSON (frozen: it is shared between lookups), or null when missing or invalid, like readJson. */
  async json(file) {
    const k = `json:${file}`;
    if (!await this.has(file)) {
      this.entries.delete(k);
      return null;
    }
    return this.cached(k, file, async () => deepFreeze(JSON.parse(await fs12.readFile(file, "utf8"))), null);
  }
  /** The file's text, or null when it cannot be read. */
  async text(file) {
    const k = `text:${file}`;
    if (!await this.has(file)) {
      this.entries.delete(k);
      return null;
    }
    return this.cached(k, file, () => fs12.readFile(file, "utf8"), null);
  }
  /** The names in a folder (a new array each time); throws ENOENT when it is missing, like fs.readdir. */
  async dir(dir) {
    const names = await this.listing(dir);
    if (names === null) throw Object.assign(new Error(`ENOENT: no such directory, scandir '${dir}'`), { code: "ENOENT" });
    return [...names];
  }
  /** Listings are checked again from now on (a lookup that took a while, like `claude agents`, ran in between). */
  forgetListings() {
    this.listings.clear();
  }
  /** Forgets the entries no lookup used since the previous sweep (removed sessions, delivered messages). */
  sweep() {
    for (const [k, e] of this.entries) if (e.gen !== this.gen) this.entries.delete(k);
    this.gen++;
    this.listings.clear();
    const t = this.now();
    this.verifying = !this.disabled && (t < this.verifiedAt || t - this.verifiedAt >= VERIFY_MS);
    if (this.verifying) this.verifiedAt = t;
  }
  /** For tests: the number of cached entries. */
  get size() {
    return this.entries.size;
  }
};

// src/core/claudeAgents.ts
import { execFile } from "node:child_process";
import os4 from "node:os";

// src/core/claudePath.ts
import { execFileSync } from "node:child_process";
import fs13 from "node:fs";
import os3 from "node:os";
import path11 from "node:path";
function claudeDirs(home, platform, execPath, env = process.env) {
  const dirs = [];
  if (platform === "win32") {
    dirs.push(path11.win32.join(home, ".local", "bin"));
    if (env.APPDATA) dirs.push(path11.win32.join(env.APPDATA, "npm"));
  } else {
    dirs.push(path11.join(home, ".local", "bin"), path11.join(home, ".claude", "local"), path11.join(home, ".npm-global", "bin"));
    dirs.push(path11.join(home, ".bun", "bin"), path11.join(home, ".volta", "bin"), path11.join(home, "bin"));
    dirs.push(path11.dirname(execPath));
    const nvm = path11.join(home, ".nvm", "versions", "node");
    try {
      const versions = fs13.readdirSync(nvm).filter((v) => /^v\d+\.\d+\.\d+$/.test(v)).sort((a, b) => {
        const pa = a.slice(1).split(".").map(Number);
        const pb = b.slice(1).split(".").map(Number);
        return pb[0] - pa[0] || pb[1] - pa[1] || pb[2] - pa[2];
      });
      for (const v of versions) dirs.push(path11.join(nvm, v, "bin"));
    } catch {
    }
    if (platform === "darwin") dirs.push("/opt/homebrew/bin");
    dirs.push("/usr/local/bin");
  }
  return dirs;
}
var isDirectory = (d) => {
  try {
    return fs13.statSync(d).isDirectory();
  } catch {
    return false;
  }
};
function withClaudeDirs(PATH, dirs, platform) {
  const sep = platform === "win32" ? ";" : ":";
  const have = (PATH ?? "").split(sep).filter(Boolean);
  const norm2 = (d) => platform === "win32" ? d.toLowerCase() : d;
  const seen = new Set(have.map(norm2));
  for (const d of dirs) {
    if (!path11.isAbsolute(d) || seen.has(norm2(d)) || !isDirectory(d)) continue;
    have.push(d);
    seen.add(norm2(d));
  }
  return have.join(sep);
}
var pathFor = (platform) => platform === "win32" ? path11.win32 : path11.posix;
function absolutePathEntries(PATH, platform) {
  const sep = platform === "win32" ? ";" : ":";
  const p = pathFor(platform);
  const kept = [];
  const dropped = [];
  for (const d of (PATH ?? "").split(sep)) {
    if (!d) continue;
    if (p.isAbsolute(d)) kept.push(d);
    else dropped.push(d);
  }
  return { PATH: kept.join(sep), dropped };
}
var realFs = { stat: (p) => fs13.statSync(p), access: (p) => fs13.accessSync(p, fs13.constants.X_OK) };
var CMD_QUOTED_UNSAFE = /[%!"\x00-\x1f]/;
var CMD_UNSAFE = /[&()^%!";<>|\x00-\x1f]/;
function isUsableExecutable(p, platform, xfs = realFs) {
  if (!p || !pathFor(platform).isAbsolute(p) || /[\x00-\x1f]/.test(p)) return false;
  if (platform === "win32") {
    const ext = path11.win32.extname(p).toLowerCase();
    if (p.includes('"')) return false;
    if (ext === ".cmd" || ext === ".bat") {
      if (CMD_QUOTED_UNSAFE.test(p)) return false;
    } else if (ext !== ".exe") return false;
  }
  try {
    if (!xfs.stat(p).isFile()) return false;
    if (platform !== "win32") xfs.access(p);
    return true;
  } catch {
    return false;
  }
}
function isClaudeExecutable(p, platform) {
  const pp = pathFor(platform);
  if (/^claude(\.exe)?$/i.test(pp.basename(p))) return true;
  const dir = pp.dirname(p);
  return pp.basename(dir) === "versions" && pp.basename(pp.dirname(dir)) === "claude";
}
function searchClaude(o) {
  const pp = pathFor(o.platform);
  const sep = o.platform === "win32" ? ";" : ":";
  const names = o.platform === "win32" ? ["claude.exe", "claude.cmd", "claude.bat"] : ["claude"];
  const inDirs = (dirs) => {
    for (const d of dirs) {
      if (!d || !pp.isAbsolute(d)) continue;
      for (const n of names) {
        const f = pp.join(d, n);
        if (isUsableExecutable(f, o.platform, o.fs)) return f;
      }
    }
    return null;
  };
  const onPath = inDirs((o.PATH ?? "").split(sep));
  if (onPath) return { path: onPath, source: "path" };
  const inFolder = inDirs(o.dirs);
  if (inFolder) return { path: inFolder, source: "install-folder" };
  for (const pid of o.livePids?.() ?? []) {
    let exe = null;
    try {
      exe = o.exeOf?.(pid) ?? null;
    } catch {
      exe = null;
    }
    if (exe && isClaudeExecutable(exe, o.platform) && isUsableExecutable(exe, o.platform, o.fs)) return { path: exe, source: "running-session" };
  }
  return null;
}
var CLAUDE_SEARCH_EVERY_MS = 5 * 6e4;
var ExecutableLocator = class {
  constructor(search, usable, now = Date.now, note = () => {
  }) {
    this.search = search;
    this.usable = usable;
    this.now = now;
    this.note = note;
  }
  search;
  usable;
  now;
  note;
  found = null;
  missAt = null;
  get() {
    if (this.found !== null) {
      if (this.usable(this.found)) return this.found;
      this.found = null;
      this.missAt = null;
    }
    const t = this.now();
    if (this.missAt !== null && t >= this.missAt && t - this.missAt < CLAUDE_SEARCH_EVERY_MS) return null;
    let r = null;
    try {
      r = this.search();
    } catch {
      r = null;
    }
    this.found = r?.path ?? null;
    this.missAt = r ? null : t;
    this.note(r);
    return this.found;
  }
};
function registeredPids() {
  const dir = paths().sessionsDir;
  const pids = [];
  let names;
  try {
    names = fs13.readdirSync(dir).filter((n) => n.endsWith(".json"));
  } catch {
    return pids;
  }
  for (const n of names.slice(0, 500)) {
    try {
      const r = JSON.parse(fs13.readFileSync(path11.join(dir, n), "utf8"));
      if (!r.disconnectedAt && Number.isInteger(r.pid) && r.pid > 1) pids.push(r.pid);
    } catch {
    }
  }
  return pids;
}
function processExe(pid, platform) {
  try {
    if (platform === "linux") return fs13.readlinkSync(`/proc/${pid}/exe`);
    if (platform === "darwin") {
      const out = execFileSync("/bin/ps", ["-o", "comm=", "-p", String(pid)], { encoding: "utf8", timeout: 2e3, stdio: ["ignore", "pipe", "ignore"] }).trim();
      return out || null;
    }
  } catch {
  }
  return null;
}
var claudeNote = () => {
};
function setClaudeLog(log) {
  claudeNote = log;
}
var defaultClaude = new ExecutableLocator(
  () => searchClaude({
    PATH: process.env.PATH,
    platform: process.platform,
    dirs: claudeDirs(os3.homedir(), process.platform, process.execPath),
    livePids: process.platform === "win32" ? void 0 : registeredPids,
    exeOf: (pid) => processExe(pid, process.platform)
  }),
  (p) => isUsableExecutable(p, process.platform),
  Date.now,
  (r) => claudeNote(
    r ? `claude: using ${r.path}${r.source === "running-session" ? " (the executable of a running session: not on the PATH nor in the usual install folders)" : ""}` : `claude not found in the absolute PATH entries, the usual install folders or a running session: background sessions and session status will not work (PATH=${process.env.PATH ?? ""})`
  )
);
var resolveClaude = () => defaultClaude.get();
function searchScript(PATH, platform, xfs = realFs) {
  if (platform === "win32") return null;
  const dirs = [...(PATH ?? "").split(":").filter((d) => path11.posix.isAbsolute(d)), "/usr/bin", "/bin"];
  for (const d of dirs) {
    const f = path11.posix.join(d, "script");
    if (isUsableExecutable(f, platform, xfs)) return f;
  }
  return null;
}
var defaultScript = new ExecutableLocator(
  () => {
    const p = searchScript(process.env.PATH, process.platform);
    return p ? { path: p } : null;
  },
  (p) => isUsableExecutable(p, process.platform),
  Date.now,
  (r) => {
    if (!r) claudeNote("script not found in the absolute PATH entries, /usr/bin or /bin: typing commands and terminal mode will not work");
  }
);
var resolveScript = () => defaultScript.get();
var CLAUDE_MISSING = "claude not found on the PATH";
var ClaudeMissingError = class extends Error {
  code = "claude-missing";
  constructor(what = "claude") {
    super(what === "claude" ? CLAUDE_MISSING : "script not found");
    this.name = "ClaudeMissingError";
  }
};
function winQuote(a) {
  return /^[\w:./-]+$/.test(a) ? a : `"${a}"`;
}
function winCmdExe(env) {
  const root = env.SystemRoot ?? env.SYSTEMROOT ?? env.windir;
  return root && path11.win32.isAbsolute(root) ? path11.win32.join(root, "System32", "cmd.exe") : null;
}
function claudeCommand(claude, argv, platform, env = process.env) {
  if (platform !== "win32" || path11.win32.extname(claude).toLowerCase() === ".exe") return { file: claude, args: argv, shell: false };
  const cmd = winCmdExe(env);
  if (!cmd) throw new Error("SystemRoot is not set: cmd.exe cannot be found");
  return { file: [`"${claude}"`, ...argv.map(winQuote)].join(" "), args: [], shell: cmd };
}

// src/core/claudeAgents.ts
function runClaudeAgentsJson(platform = process.platform, all = false, claude = resolveClaude) {
  const win = platform === "win32";
  const argv = all ? ["agents", "--json", "--all"] : ["agents", "--json"];
  return new Promise((resolve2, reject) => {
    const exe = claude();
    if (!exe) return reject(Object.assign(new Error("claude not found"), { code: "ENOENT" }));
    let c;
    try {
      c = claudeCommand(exe, argv, platform);
    } catch (e) {
      return reject(e);
    }
    execFile(
      c.file,
      c.args,
      {
        cwd: os4.homedir(),
        // Windows: never a claude.cmd from the current folder, even in what cmd.exe runs (see bgSessions.runClaude).
        ...win ? { env: { ...process.env, NoDefaultCurrentDirectoryInExePath: "1" } } : {},
        shell: c.shell,
        windowsHide: true,
        timeout: 5e3,
        maxBuffer: 10 * 1024 * 1024
      },
      (err, stdout) => err ? reject(err) : resolve2(String(stdout))
    );
  });
}

// src/hub/bgSessions.ts
import { spawn as nodeSpawn } from "node:child_process";
import fs14 from "node:fs";
import os5 from "node:os";
import path13 from "node:path";

// src/hooks/launcherMac.ts
import path12 from "node:path";

// src/hooks/launcherFiles.ts
var PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// src/hooks/launcherMac.ts
var EXECUTABLE = "ai-chat-center";
var shQuote = (s) => `'${s.replace(/'/g, "'\\''")}'`;
var OUR_DIRS = /* @__PURE__ */ new Set(["Contents", path12.join("Contents", "MacOS"), path12.join("Contents", "Resources")]);
var OUR_EXEC = path12.join("Contents", "MacOS", EXECUTABLE);
var OUR_ICON = path12.join("Contents", "Resources", "icon.icns");

// src/shared/permissionModes.ts
var PERMISSION_TARGETS = ["default", "acceptEdits", "plan", "auto", "bypassPermissions"];
var KNOWN_MODES = [...PERMISSION_TARGETS, "dontAsk"];
var NEW_SESSION_MODES = ["default", "acceptEdits", "plan", "auto"];
function toTarget(v) {
  const m = v === "manual" ? "default" : v;
  return typeof m === "string" && PERMISSION_TARGETS.includes(m) ? m : null;
}
function toNewSessionMode(v) {
  const m = v === "manual" ? "default" : v;
  return typeof m === "string" && NEW_SESSION_MODES.includes(m) ? m : null;
}

// src/hub/bgSessions.ts
var BG_ID_RE = /^[0-9a-f]{8}$/;
var isBgId = (id) => typeof id === "string" && BG_ID_RE.test(id);
var MAX_COMMAND = 200;
function isValidCommand(text) {
  if (typeof text !== "string" || text.length > MAX_COMMAND) return false;
  if (/[\x00-\x1f\x7f]/.test(text)) return false;
  return /^\/[A-Za-z0-9][\w:.-]*( .*)?$/.test(text);
}
var RELOAD_PLUGINS = "/reload-plugins";
var RESUME_PROMPT = "/ai-chat-center:cc";
function cleanEnv(env, configDir) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    if (k === "CLAUDECODE" || k.startsWith("CLAUDE_CODE_") || k === "CLAUDE_PID" || k === "CLAUDE_EFFORT" || k === "CLAUDE_CONFIG_DIR") continue;
    out[k] = v;
  }
  if (configDir) out.CLAUDE_CONFIG_DIR = configDir;
  return out;
}
function configDirFor(configDir, home = os5.homedir(), platform = process.platform) {
  if (!configDir) return void 0;
  const a = path13.resolve(configDir);
  const b = path13.resolve(home, ".claude");
  const same2 = platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
  return same2 ? void 0 : configDir;
}
function folderExists(p) {
  try {
    return fs14.statSync(p).isDirectory();
  } catch {
    return false;
  }
}
var FOLDER_MISSING = "the folder does not exist";
var isUncPath = (p) => /^[\\/]{2}[^\\/]/.test(p);
var UNC_ERROR = "Windows cannot start a session in a network folder (\\\\server\\share): map it to a drive letter and start the session there.";
var RESUME_TIMEOUT_MS = 6e4;
var MANAGE_TIMEOUT_MS = 3e4;
var MAX_ERROR = 500;
var MAX_STDOUT = 64 * 1024;
async function runBg(args, cwd, configDir, deps) {
  if ((deps.platform ?? process.platform) === "win32" && isUncPath(cwd)) return { ok: false, error: UNC_ERROR };
  return runClaude(["--bg", ...args], cwd, configDir, deps, RESUME_TIMEOUT_MS);
}
async function runClaude(argv, cwd, configDir, deps, timeoutMs) {
  const r = await runClaudeProcess(argv, cwd, configDir, deps, timeoutMs);
  if ("error" in r) return { ok: false, error: r.error, ...r.code ? { code: r.code } : {} };
  if (r.code === 0) return { ok: true, out: r.out };
  return { ok: false, error: r.out.trim().slice(0, MAX_ERROR) || `claude exited with code ${r.code}` };
}
function runClaudeProcess(argv, cwd, configDir, deps, timeoutMs) {
  const platform = deps.platform ?? process.platform;
  const win = platform === "win32";
  const spawn3 = deps.spawn ?? nodeSpawn;
  const exe = (deps.claude ?? resolveClaude)();
  if (!exe) return Promise.resolve({ error: CLAUDE_MISSING, code: "claude-missing" });
  const isDir2 = deps.isDir ?? folderExists;
  const label = `claude ${argv[0] ?? ""}`.trim();
  return new Promise((resolve2) => {
    let out = "";
    let stdout = "";
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve2(r);
    };
    let child;
    const env = cleanEnv(deps.env ?? process.env, configDirFor(configDir, deps.home, platform));
    if (win) env.NoDefaultCurrentDirectoryInExePath = "1";
    try {
      const c = claudeCommand(exe, argv, platform, env);
      child = spawn3(c.file, c.args, {
        cwd,
        env,
        shell: c.shell,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"]
      });
    } catch (e) {
      return resolve2({ error: e.message });
    }
    const timer = setTimeout(() => {
      child.kill();
      finish({ error: `${label} did not answer in ${Math.round(timeoutMs / 1e3)} s` });
    }, timeoutMs);
    const collect = (d) => {
      if (out.length < 4 * MAX_ERROR) out += String(d);
    };
    child.stdout?.on("data", (d) => {
      if (stdout.length < (deps.maxStdout ?? MAX_STDOUT)) stdout += String(d);
      collect(d);
    });
    child.stderr?.on("data", collect);
    child.on("error", (e) => {
      if (e.code !== "ENOENT") return finish({ error: e.message });
      finish(isDir2(cwd) ? { error: CLAUDE_MISSING, code: "claude-missing" } : { error: FOLDER_MISSING, code: "folder-missing" });
    });
    child.on("close", (code2) => finish({ code: code2, out: stripAnsi(out), stdout: stripAnsi(stdout) }));
  });
}
var BG_ACTIONS = ["stop", "respawn", "rm"];
var isBgAction = (v) => typeof v === "string" && BG_ACTIONS.includes(v);
async function manageBackground(action, id, configDir, deps = {}) {
  if (!isBgAction(action)) throw new Error("invalid action");
  if (!isBgId(id)) throw new Error("invalid background session id");
  const r = await runClaude([action, id], deps.home ?? os5.homedir(), configDir, deps, deps.timeoutMs ?? MANAGE_TIMEOUT_MS);
  return r.ok ? { ok: true } : r;
}
var COPY_RE = /started a (?:restricted )?copy (?:of that conversation )?as\s+([0-9a-f]{8})(?![0-9a-z])/i;
function copyIdFromOutput(out, sid) {
  const announced = COPY_RE.exec(out)?.[1]?.toLowerCase();
  if (announced) return announced !== sid.slice(0, 8) ? announced : void 0;
  const id = bgIdFromOutput(out);
  return id && id !== sid.slice(0, 8) ? id : void 0;
}
async function resumeInBackground(reg, deps = {}) {
  assertSessionId(reg.sessionId);
  const r = await runBg(["--resume", reg.sessionId, RESUME_PROMPT], reg.cwd, reg.configDir, deps);
  if (!r.ok) return r;
  const copyId = copyIdFromOutput(r.out, reg.sessionId);
  return copyId ? { ok: true, copyId } : { ok: true };
}
var EFFORTS = ["low", "medium", "high", "xhigh", "max"];
var isEffort = (v) => typeof v === "string" && EFFORTS.includes(v);
var isModel = (v) => typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}(\[1m\])?$/.test(v);
var MAX_NAME = 60;
var isSessionName = (v) => typeof v === "string" && v.length <= MAX_NAME && /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(v) && v.trim() === v;
var MAX_WORKTREE = 64;
var isWorktreeName = (v) => typeof v === "string" && v.length <= MAX_WORKTREE && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v) && !v.includes("..") && !v.endsWith(".") && !v.endsWith(".lock");
var PERMISSION_MODES = ["manual", "auto"];
var isPermissionMode = (v) => typeof v === "string" && PERMISSION_MODES.includes(v);
function bgIdFromOutput(out) {
  const all = out.match(/\b[0-9a-f]{8}\b/g);
  return all?.[all.length - 1];
}
async function startInBackground(s, deps = {}) {
  if (s.name !== void 0 && !isSessionName(s.name)) throw new Error("invalid session name");
  if (s.model !== void 0 && !isModel(s.model)) throw new Error("invalid model");
  if (s.effort !== void 0 && !isEffort(s.effort)) throw new Error("invalid effort");
  if (s.worktree !== void 0 && !isWorktreeName(s.worktree)) throw new Error("invalid worktree name");
  if (s.agent !== void 0 && !isAgentName(s.agent)) throw new Error("invalid agent");
  if (s.permissionMode !== void 0 && !isPermissionMode(s.permissionMode)) throw new Error("invalid permission mode");
  if (s.initialMode !== void 0 && toNewSessionMode(s.initialMode) === null) throw new Error("invalid permission mode");
  const unc = (deps.platform ?? process.platform) === "win32" && isUncPath(s.cwd);
  if (!unc && !(deps.isDir ?? folderExists)(s.cwd)) return { ok: false, error: FOLDER_MISSING, code: "folder-missing" };
  const mode = s.permissionMode ?? (s.initialMode === "default" ? "manual" : s.initialMode);
  const args = [
    ...s.name ? ["-n", s.name] : [],
    // One argument with `=`: `--worktree` takes an optional value, so a separate one could be read otherwise.
    ...s.worktree ? [`--worktree=${s.worktree}`] : [],
    ...s.model ? ["--model", s.model] : [],
    ...s.effort ? ["--effort", s.effort] : [],
    ...s.agent ? ["--agent", s.agent] : [],
    ...mode ? ["--permission-mode", mode] : [],
    RESUME_PROMPT
  ];
  const r = await runBg(args, s.cwd, s.configDir, deps);
  return r.ok ? { ok: true, bgId: bgIdFromOutput(r.out) } : r;
}
var stripAnsi = (s) => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "").replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, "");
var CommandUnsupportedError = class extends Error {
  constructor() {
    super("commands from the app are not available on Windows yet");
    this.name = "CommandUnsupportedError";
  }
};
function scriptArgs(id, platform, claude) {
  if (!isBgId(id)) throw new Error("invalid background session id");
  if (!path13.posix.isAbsolute(claude)) throw new Error("claude must be a full path");
  if (platform === "darwin") return ["-q", "/dev/null", claude, "attach", id];
  return ["-qfec", `${shQuote(claude)} attach ${id}`, "/dev/null"];
}
function attachCommand(id, platform, deps = {}) {
  const claude = (deps.claude ?? resolveClaude)();
  if (!claude) throw new ClaudeMissingError();
  const script = (deps.script ?? resolveScript)();
  if (!script) throw new ClaudeMissingError("script");
  return { file: script, args: scriptArgs(id, platform, claude) };
}
var sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
async function typeCommand(id, text, deps = {}) {
  const platform = deps.platform ?? process.platform;
  if (platform === "win32") throw new CommandUnsupportedError();
  if (!isValidCommand(text)) throw new Error("invalid command");
  const cmd = attachCommand(id, platform, deps);
  const spawn3 = deps.spawn ?? nodeSpawn;
  const child = spawn3(cmd.file, cmd.args, {
    cwd: os5.homedir(),
    env: { ...cleanEnv(deps.env ?? process.env), TERM: "xterm-256color", COLUMNS: "120", LINES: "40" },
    stdio: ["pipe", "pipe", "pipe"]
  });
  let exited = false;
  let exitError = null;
  const closed = new Promise((resolve2) => {
    child.on("error", (e) => {
      exitError = e;
      exited = true;
      resolve2();
    });
    child.on("close", () => {
      exited = true;
      resolve2();
    });
  });
  try {
    await new Promise((resolve2, reject) => {
      let seen = "";
      const timer = setTimeout(() => reject(new Error("the session prompt did not show")), deps.promptTimeoutMs ?? 1e4);
      const onData = (d) => {
        seen = (seen + String(d)).slice(-4096);
        if (seen.includes("\u276F")) {
          clearTimeout(timer);
          child.stdout?.off("data", onData);
          resolve2();
        }
      };
      child.stdout?.on("data", onData);
      void closed.then(() => {
        clearTimeout(timer);
        reject(exitError ?? new Error(`claude attach ended: ${stripAnsi(seen).trim().slice(0, MAX_ERROR)}`));
      });
    });
    child.stdout?.resume();
    await sleep2(deps.settleMs ?? 1e3);
    if (exited) throw new Error("claude attach ended");
    child.stdin?.write(text);
    await sleep2(deps.enterDelayMs ?? 300);
    child.stdin?.write("\r");
    await sleep2(deps.afterMs ?? 2e3);
  } finally {
    if (!exited) child.kill();
    child.stderr?.resume();
  }
}

// src/hub/status.ts
function toLive(x) {
  if (!x || typeof x !== "object") return null;
  const o = x;
  if (typeof o.sessionId !== "string" || !o.sessionId) return null;
  if (typeof o.pid !== "number" || typeof o.cwd !== "string") return null;
  if (o.kind !== "interactive" && o.kind !== "background") return null;
  const live = {
    pid: o.pid,
    cwd: o.cwd,
    kind: o.kind,
    sessionId: o.sessionId,
    name: typeof o.name === "string" ? o.name : "",
    // Presence never depends on status: unknown values degrade to idle.
    status: o.status === "busy" || o.status === "waiting" ? o.status : "idle"
  };
  if (o.kind === "background" && isBgId(o.id)) live.bgId = o.id;
  if (o.state === "done" || o.state === "working" || o.state === "blocked") live.state = o.state;
  return live;
}
function toParked(x) {
  if (!x || typeof x !== "object") return null;
  const o = x;
  if (o.kind !== "background" || o.state !== "blocked" || typeof o.pid === "number") return null;
  if (o.status === "busy" || o.status === "waiting") return null;
  if (typeof o.sessionId !== "string" || !o.sessionId || typeof o.cwd !== "string") return null;
  const p = { cwd: o.cwd, kind: "background", sessionId: o.sessionId, name: typeof o.name === "string" ? o.name : "", status: "idle", state: "blocked", stopped: true };
  if (isBgId(o.id)) p.bgId = o.id;
  return p;
}
function knownItem(x) {
  if (!x || typeof x !== "object") return false;
  const o = x;
  return typeof o.sessionId === "string" && !!o.sessionId && (o.kind === "interactive" || o.kind === "background");
}
function commandFailure(e) {
  const { code: code2, signal } = e ?? {};
  if (typeof code2 === "string" && /^E[A-Z0-9_]{1,30}$/.test(code2)) return `command failed (${code2})`;
  if (typeof code2 === "number" && Number.isInteger(code2)) return `command failed (exit ${code2})`;
  if (typeof signal === "string" && /^SIG[A-Z0-9]{1,10}$/.test(signal)) return `command failed (${signal})`;
  return "command failed";
}
async function queryLiveSessions(run2 = runClaudeAgentsJson, onFail) {
  let out;
  try {
    out = await run2();
  } catch (e) {
    onFail?.(commandFailure(e));
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(out);
  } catch {
    onFail?.("not JSON");
    return null;
  }
  if (!Array.isArray(parsed)) {
    onFail?.("not a list");
    return null;
  }
  const live = parsed.map(toLive).filter((s) => s !== null);
  if (parsed.length > 0 && !parsed.some(knownItem)) {
    onFail?.("unknown item shape");
    return null;
  }
  const running = new Set(live.map((l) => l.sessionId));
  const parked = parsed.map(toParked).filter((p) => p !== null && !running.has(p.sessionId));
  return parked.length > 0 ? Object.assign(live, { parked }) : live;
}
var FAILED_LOOKUP_LOG_MS = 5 * 6e4;
var LOOKUP_BACKOFF_MS = [5e3, 1e4, 2e4, 4e4, 6e4];
function loggedLiveLookup(log, opts = {}) {
  const everyMs = opts.everyMs ?? FAILED_LOOKUP_LOG_MS;
  const now = opts.now ?? Date.now;
  let lastAt = null;
  let held = 0;
  const note = (reason) => {
    const t = now();
    if (lastAt !== null && t - lastAt < everyMs) {
      held++;
      return;
    }
    log(`claude agents lookup failed: ${reason}${held ? ` (${held} more since the last note)` : ""}`);
    lastAt = t;
    held = 0;
  };
  let failures = 0;
  let retryAt = 0;
  let missing = false;
  const lookup = async () => {
    const t = now();
    if (failures > 0 && t < retryAt) return null;
    let reason = null;
    const r = await queryLiveSessions(opts.run, (why) => {
      reason = why;
      note(why);
    });
    if (r === null) {
      failures++;
      retryAt = t + LOOKUP_BACKOFF_MS[Math.min(failures, LOOKUP_BACKOFF_MS.length) - 1];
      missing = reason === "command failed (ENOENT)";
    } else {
      failures = 0;
      missing = false;
    }
    return r;
  };
  return Object.assign(lookup, { claudeMissing: () => missing });
}
function toStopped(x) {
  if (!x || typeof x !== "object") return null;
  const o = x;
  if (o.kind !== "background" || typeof o.pid === "number") return null;
  if (!isBgId(o.id) || typeof o.sessionId !== "string" || !o.sessionId || typeof o.cwd !== "string") return null;
  const s = { bgId: o.id, sessionId: o.sessionId, cwd: o.cwd, name: typeof o.name === "string" ? o.name : "" };
  if (typeof o.state === "string" && /^[a-z_-]{1,20}$/.test(o.state)) s.state = o.state;
  if (typeof o.startedAt === "number" && Number.isFinite(o.startedAt)) s.startedAt = o.startedAt;
  return s;
}
async function queryStoppedBackground(run2 = () => runClaudeAgentsJson(process.platform, true)) {
  try {
    const parsed = JSON.parse(await run2());
    if (!Array.isArray(parsed)) return null;
    return parsed.map(toStopped).filter((s) => s !== null);
  } catch {
    return null;
  }
}

// src/hub/liveCache.ts
var LIVE_TTL_MS = 5e3;
var LIVE_IDLE_TTL_MS = 3e4;
var LIVE_CHANGE_MS = 3e4;
var LiveCache = class {
  constructor(listLive, now) {
    this.listLive = listLive;
    this.now = now;
  }
  listLive;
  now;
  liveCache = null;
  /** Until when the short lookup TTL holds (expectLiveChange). */
  liveChangeUntil = 0;
  lastGood = null;
  async live(force = false, ttl = LIVE_TTL_MS) {
    const t = this.now();
    if (!force && this.liveCache && t >= this.liveCache.at && t - this.liveCache.at < ttl) {
      return { list: this.liveCache.value, parked: this.liveCache.value.parked ?? [], ok: true, fresh: false };
    }
    const value = await this.listLive();
    if (value === null) return { list: this.lastGood ?? [], parked: this.lastGood?.parked ?? [], ok: false, fresh: false };
    this.liveCache = { at: t, value };
    this.lastGood = value;
    return { list: value, parked: value.parked ?? [], ok: true, fresh: true };
  }
  /** The last lookup kept and when it ran; null before the first one and after expectChange. */
  cached() {
    return this.liveCache;
  }
  /** Something not connected was restarted: drop the cached answer and look up often for LIVE_CHANGE_MS. */
  expectChange() {
    this.liveCache = null;
    this.liveChangeUntil = this.now() + LIVE_CHANGE_MS;
  }
  /** Within LIVE_CHANGE_MS of expectChange. */
  changing() {
    return this.now() < this.liveChangeUntil;
  }
  /** The lookup says it cannot find the `claude` command. */
  claudeMissing() {
    return this.listLive.claudeMissing?.() === true;
  }
};

// src/hub/exitDetection.ts
var GRACE_MS = 15e3;
var MISSES_TO_EXIT = 3;
var RESTART_GRACE_MS = 9e4;
var ExitTracker = class {
  /** `restarting`: sessions being restarted (`claude respawn`), until when their absence is not an exit. */
  constructor(now, alive, restarting) {
    this.now = now;
    this.alive = alive;
    this.restarting = restarting;
  }
  now;
  alive;
  restarting;
  misses = /* @__PURE__ */ new Map();
  shouldMarkExited(reg, live) {
    const { sessionId: sid, connectedAt } = reg;
    if (!sameConfigDir(reg)) return false;
    let m = this.misses.get(sid);
    if (!m || m.connectedAt !== connectedAt) {
      m = { connectedAt, count: 0 };
      this.misses.set(sid, m);
    }
    if (!live.ok) return false;
    const until2 = this.restarting.get(sid);
    if (until2 !== void 0) {
      if (this.now() < until2 && !live.list.some((l) => l.sessionId === sid)) {
        m.count = 0;
        return false;
      }
      this.restarting.delete(sid);
    }
    if (reg.pid !== null && this.alive(reg.pid) && !live.list.some((l) => l.pid === reg.pid)) {
      m.count = 0;
      return false;
    }
    if (live.fresh) m.count++;
    const age = this.now() - (Date.parse(connectedAt) || 0);
    return m.count >= MISSES_TO_EXIT && age > GRACE_MS;
  }
  /** Listed again, or just marked exited: its misses start over. */
  forget(sid) {
    this.misses.delete(sid);
  }
  expectRestart(sid) {
    this.restarting.set(sid, this.now() + RESTART_GRACE_MS);
    this.misses.delete(sid);
  }
  /** Forgets the sessions no longer registered; a restart mark also ends with its grace. */
  prune(known) {
    for (const sid of [...this.misses.keys()]) if (!known.has(sid)) this.misses.delete(sid);
    for (const [sid, until2] of [...this.restarting]) if (!known.has(sid) || this.now() >= until2) this.restarting.delete(sid);
  }
};

// src/hub/transcriptLocation.ts
import fs19 from "node:fs/promises";
import os6 from "node:os";
import path18 from "node:path";

// src/hub/relocateTranscript.ts
import fs15 from "node:fs/promises";
import path14 from "node:path";
var CWD_TAIL_BYTES = 64 * 1024;
async function regularFile(p) {
  try {
    const st = await fs15.lstat(p);
    return st.isFile() ? st.mtimeMs : null;
  } catch {
    return null;
  }
}
async function newest(dirs, projectsDir, name) {
  let best = null;
  for (const d of dirs) {
    const p = path14.join(projectsDir, d, name);
    const m = await regularFile(p);
    if (m !== null && (!best || m > best.m)) best = { p, m };
  }
  return best?.p ?? null;
}
async function findMovedTranscript(oldPath, sid, projectsDir) {
  assertSessionId(sid);
  let dirs;
  try {
    dirs = (await fs15.readdir(projectsDir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return null;
  }
  const project = path14.basename(path14.dirname(oldPath));
  const name = `${sid}.jsonl`;
  const prefix = `${project}--claude-worktrees-`;
  const own = dirs.filter((d) => d.startsWith(prefix));
  return await newest(own, projectsDir, name) ?? await newest(dirs.filter((d) => d !== project && !d.startsWith(prefix)), projectsDir, name);
}
async function transcriptCwd(file) {
  let fh;
  try {
    fh = await fs15.open(file, "r");
    const { size } = await fh.stat();
    const len = Math.min(size, CWD_TAIL_BYTES);
    const buf = Buffer.alloc(len);
    await fh.read(buf, 0, len, size - len);
    const lines2 = buf.toString("utf8").split("\n");
    for (let i = lines2.length - 1; i >= 0; i--) {
      try {
        const cwd = JSON.parse(lines2[i])?.cwd;
        if (typeof cwd === "string" && cwd) return cwd;
      } catch {
      }
    }
    return void 0;
  } catch {
    return void 0;
  } finally {
    await fh?.close();
  }
}

// src/hub/sessionFolder.ts
import fs18 from "node:fs/promises";
import path17 from "node:path";

// src/hub/folders.ts
import fs17 from "node:fs/promises";
import path16 from "node:path";

// src/core/gitBranch.ts
import fs16 from "node:fs/promises";
import path15 from "node:path";
var HASH_RE = /^[0-9a-f]{40,64}$/i;
function parseHead(head) {
  const text = head.trim();
  const ref = /^ref:\s*(\S+)$/.exec(text)?.[1];
  if (ref) return ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) || null : ref;
  return HASH_RE.test(text) ? text.slice(0, 7) : null;
}
async function findDotGit(cwd, read2 = plainReader) {
  try {
    if (typeof cwd !== "string" || !path15.isAbsolute(cwd)) return null;
    let dir = path15.resolve(cwd);
    for (; ; ) {
      const dotGit = path15.join(dir, ".git");
      let st;
      try {
        st = await fs16.stat(dotGit);
      } catch {
        st = null;
      }
      if (st) {
        if (!st.isFile()) return { top: dir, gitDir: dotGit, linked: false };
        const target = /^gitdir:\s*(.+?)\s*$/m.exec(await read2.text(dotGit) ?? "")?.[1];
        if (!target) return null;
        return { top: dir, gitDir: path15.resolve(dir, target), linked: true };
      }
      const parent = path15.dirname(dir);
      if (parent === dir) return null;
      dir = parent;
    }
  } catch {
    return null;
  }
}
async function gitHeadFile(cwd, read2 = plainReader) {
  const found = await findDotGit(cwd, read2);
  return found === null ? null : path15.join(found.gitDir, "HEAD");
}
function normalizeFolder(dir, p = path15) {
  const r = p.resolve(dir);
  return p.sep === "\\" ? r.replace(/^[a-z]:/, (d) => d.toUpperCase()) : r;
}
function projectOf(found, p = path15) {
  const top = normalizeFolder(found.top, p);
  if (found.linked) {
    const wtDir = p.dirname(p.resolve(found.gitDir));
    const dotGit = p.dirname(wtDir);
    if (p.basename(wtDir) === "worktrees" && p.basename(dotGit) === ".git") {
      const root = normalizeFolder(p.dirname(dotGit), p);
      return root === top ? { root } : { root, worktree: top };
    }
  }
  return { root: top };
}
async function readProjectRoot(cwd, read2 = plainReader) {
  const found = await findDotGit(cwd, read2);
  return found === null ? null : projectOf(found);
}
async function branchOfHead(headFile, read2 = plainReader) {
  const head = await read2.text(headFile);
  return head === null ? null : parseHead(head);
}

// src/hub/folders.ts
var isGitFolder = async (cwd) => await gitHeadFile(cwd) !== null;
var MAX_FOLDERS = 50;
var isDir = async (p) => {
  try {
    return (await fs17.stat(p)).isDirectory();
  } catch {
    return false;
  }
};
function sameFolder(a, b, platform = process.platform) {
  return platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}
async function knownFolders(regs, live, exists2 = isDir, isGit = isGitFolder, platform = process.platform) {
  const win = platform === "win32";
  const isAbs = win ? path16.win32.isAbsolute : path16.posix.isAbsolute;
  const seen = /* @__PURE__ */ new Map();
  const add = (cwd, at) => {
    if (!cwd || !isAbs(cwd)) return;
    const key = win ? cwd.toLowerCase() : cwd;
    const prev = seen.get(key);
    if (!prev || prev.lastUsed < at) seen.set(key, { cwd, lastUsed: at });
  };
  for (const r of regs) add(r.cwd, r.disconnectedAt ?? r.connectedAt ?? "");
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  for (const l of live ?? []) add(l.cwd, nowIso);
  const all = [...seen.values()].sort((a, b) => a.lastUsed < b.lastUsed ? 1 : a.lastUsed > b.lastUsed ? -1 : 0);
  const out = [];
  for (const f of all) {
    if (out.length >= MAX_FOLDERS) break;
    if (await exists2(f.cwd)) out.push({ ...f, git: await isGit(f.cwd).catch(() => false) });
  }
  return out;
}
function configDirOf(regs, cwd, platform = process.platform) {
  const inDir = regs.filter((r) => sameFolder(r.cwd, cwd, platform)).sort((a, b) => a.connectedAt < b.connectedAt ? 1 : -1);
  return inDir[0]?.configDir;
}

// src/hub/sessionFolder.ts
var isFolder = async (p) => {
  try {
    return (await fs18.stat(p)).isDirectory();
  } catch {
    return false;
  }
};
function mainCheckoutOf(p, platform = process.platform) {
  const pp = platform === "win32" ? path17.win32 : path17.posix;
  if (!pp.isAbsolute(p)) return null;
  const parts = pp.normalize(p).split(pp.sep);
  for (let i = parts.length - 3; i >= 1; i--) {
    if (parts[i] === ".claude" && parts[i + 1] === "worktrees" && parts[i + 2]) {
      const repo = parts.slice(0, i).join(pp.sep);
      return repo === "" || /^[A-Za-z]:$/.test(repo) ? repo + pp.sep : repo;
    }
  }
  return null;
}
async function walkBackToCheckout(p, isDir2, home, platform = process.platform) {
  let c = mainCheckoutOf(p, platform);
  for (let n = 0; c && n < 8; n++) {
    if (!sameFolder(c, home, platform) && await isDir2(c)) return c;
    c = mainCheckoutOf(c, platform);
  }
  return null;
}
async function resumeFolder(registered, transcriptCwd2, o) {
  const platform = o.platform ?? process.platform;
  const isAbs = platform === "win32" ? path17.win32.isAbsolute : path17.posix.isAbsolute;
  if (await o.isDir(registered)) return { cwd: registered, from: "registered" };
  const last = await transcriptCwd2().catch(() => void 0);
  const fromTranscript = last && isAbs(last) && !sameFolder(last, o.home, platform) ? last : void 0;
  if (fromTranscript && !sameFolder(fromTranscript, registered, platform) && await o.isDir(fromTranscript)) return { cwd: fromTranscript, from: "transcript" };
  for (const p of [registered, fromTranscript]) {
    if (!p) continue;
    const c = await walkBackToCheckout(p, o.isDir, o.home, platform);
    if (c) return { cwd: c, from: "main-checkout" };
  }
  return null;
}

// src/hub/transcriptLocation.ts
var TRANSCRIPT_MISSING_AFTER_MS = 15e3;
var RELOCATE_RETRY_MS = 1e4;
var RELOCATE_RETRY_MAX_MS = 60 * 6e4;
var TranscriptLocator = class {
  constructor(now, o = {}) {
    this.now = now;
    this.isDir = o.isDir ?? isFolder;
    this.home = o.home ?? os6.homedir();
    this.platform = o.platform ?? process.platform;
  }
  now;
  /** Per session: when the last search for its moved transcript ran, and how long to wait before the next. */
  relocateTries = /* @__PURE__ */ new Map();
  /**
   * Per connected session whose transcript was just followed: its size then. Its folder is read once the file has
   * grown, not at once: the line written last before the move may still be from the folder it left (a worktree
   * being exited, then deleted), and that folder was recorded for good (backlog 2026-12-04).
   */
  followed = /* @__PURE__ */ new Map();
  isDir;
  home;
  platform;
  /**
   * The registered transcript is gone: Claude Code moved it (a session that entered a worktree writes under
   * <project>--claude-worktrees-<name>). Finds <id>.jsonl in the other project folders of its Claude config
   * dir and records the new path, so reading (and the subagents beside it) goes on, and the folder of the
   * transcript's last line once it has grown (see followed). Searched at
   * most every RELOCATE_RETRY_MS per connected session; for an ended one (whose transcript may simply have
   * been deleted) the wait doubles after each miss, up to RELOCATE_RETRY_MAX_MS.
   */
  async relocated(reg) {
    return (await this.locate(reg)).reg;
  }
  /** relocated, also telling whether the transcript is there (one stat serves both, see transcriptMissing). */
  async locate(reg) {
    try {
      const st = await fs19.stat(reg.transcriptPath);
      this.relocateTries.delete(reg.sessionId);
      const size = this.followed.get(reg.sessionId);
      if (size !== void 0 && (st.size > size || !isActive(reg))) {
        this.followed.delete(reg.sessionId);
        return { reg: await this.recordFolder(reg), exists: true };
      }
      return { reg, exists: true };
    } catch (err) {
      if (err.code !== "ENOENT") return { reg, exists: null };
    }
    const sid = reg.sessionId;
    const t = this.now();
    const last = this.relocateTries.get(sid);
    if (last !== void 0 && t >= last.at && t - last.at < last.wait) return { reg, exists: false };
    const wait = !isActive(reg) && last ? Math.min(last.wait * 2, RELOCATE_RETRY_MAX_MS) : RELOCATE_RETRY_MS;
    this.relocateTries.set(sid, { at: t, wait });
    const projects = path18.join(reg.configDir ? path18.resolve(reg.configDir) : claudeConfigDir(), "projects");
    const found = await findMovedTranscript(reg.transcriptPath, sid, projects).catch(() => null);
    if (!found) return { reg, exists: false };
    this.relocateTries.delete(sid);
    const patch = { transcriptPath: found };
    const next = await updateRegistration(sid, patch, isActive(reg) ? { ifConnectedAt: reg.connectedAt } : {}) ?? { ...reg, ...patch };
    if (!isActive(reg)) return { reg: await this.recordFolder(next), exists: true };
    this.followed.set(sid, (await fs19.stat(found).catch(() => null))?.size ?? 0);
    return { reg: next, exists: true };
  }
  /**
   * Records the folder of the transcript's last line as the session's folder. When that folder no longer exists (a
   * worktree deleted since), the main checkout it was in, walking back (never the home folder); when none exists,
   * the registered folder stays.
   */
  async recordFolder(reg) {
    const cwd = await transcriptCwd(reg.transcriptPath);
    if (!cwd) return reg;
    const folder = await this.isDir(cwd) ? cwd : await walkBackToCheckout(cwd, this.isDir, this.home, this.platform);
    if (!folder || sameFolder(folder, reg.cwd, this.platform)) return reg;
    const next = await updateRegistration(reg.sessionId, { cwd: folder }, isActive(reg) ? { ifConnectedAt: reg.connectedAt } : {});
    return next ?? reg;
  }
  /**
   * The session's transcript does not exist some time after it connected: Claude Code is not writing it
   * (a claude started from a terminal that inherited another session's CLAUDE_CODE_* variables runs as a
   * child session and keeps no transcript). Messages are still delivered, but the app sees neither them nor
   * the replies, so it says why instead of showing them as not delivered.
   */
  transcriptMissing(exists2, connectedAt) {
    return exists2 === false && this.now() - (Date.parse(connectedAt) || 0) >= TRANSCRIPT_MISSING_AFTER_MS;
  }
  /** Forgets the sessions no longer registered. */
  prune(known) {
    for (const sid of [...this.relocateTries.keys()]) if (!known.has(sid)) this.relocateTries.delete(sid);
    for (const sid of [...this.followed.keys()]) if (!known.has(sid)) this.followed.delete(sid);
  }
};

// src/hub/transcriptState.ts
var TranscriptState = class {
  /** @param secrets the hub's secrets hidden in action outputs by value (the token, the install secret). */
  constructor(secrets) {
    this.secrets = secrets;
  }
  secrets;
  readers = /* @__PURE__ */ new Map();
  // active sessions only
  pending = /* @__PURE__ */ new Map();
  // read but not yet emitted by poll
  lastEvents = /* @__PURE__ */ new Map();
  // disconnected sessions
  lastModels = /* @__PURE__ */ new Map();
  // disconnected sessions
  lastTitles = /* @__PURE__ */ new Map();
  // disconnected sessions
  lastCaches = /* @__PURE__ */ new Map();
  // disconnected sessions
  lastSkills = /* @__PURE__ */ new Map();
  // disconnected sessions
  /** Light passes over the beginning of transcripts read from their end, one at a time (see skills). */
  skillScans = Promise.resolve();
  toScan = [];
  scanned = /* @__PURE__ */ new WeakSet();
  /** Disconnected sessions whose transcript gave nothing and has lines the hub cannot read. */
  unrecognizedEnded = /* @__PURE__ */ new Map();
  /** Cached reader of an active session; replaced when its transcript (resume) or keys change. */
  entry(reg) {
    const sid = reg.sessionId;
    const keys = trustedKeys(reg);
    let e = this.readers.get(sid);
    let seen;
    if (e && (e.reader.path !== reg.transcriptPath || (e.reader.keys ?? []).join() !== keys.join())) {
      if ((e.reader.keys ?? []).join() === keys.join()) seen = new Set(e.reader.all().map((ev) => ev.id));
      else this.pending.delete(sid);
      this.readers.delete(sid);
      e = void 0;
    }
    if (!e) {
      e = { reader: new TranscriptReader(reg.transcriptPath, keys, { tail: TAIL_BYTES, ...this.secrets ? { secrets: this.secrets } : {} }), read: false, ...seen ? { seen } : {} };
      this.readers.set(sid, e);
    }
    return e;
  }
  /** Read new events, buffering them for the next poll so no consumer steals them. */
  async refresh(sid, e) {
    let evs = await e.reader.readNew();
    e.read = true;
    if (e.seen) {
      const seen = e.seen;
      const pendingIds = new Set((this.pending.get(sid) ?? []).map((ev) => ev.id));
      evs = evs.filter((ev) => !seen.has(ev.id) && !pendingIds.has(ev.id));
      delete e.seen;
    }
    if (evs.length) this.pending.set(sid, [...this.pending.get(sid) ?? [], ...evs]);
  }
  async lastEventOf(reg) {
    const sid = reg.sessionId;
    if (this.lastEvents.has(sid)) return this.lastEvents.get(sid);
    const existing = this.readers.get(sid);
    if (existing) {
      await this.refresh(sid, existing);
      return existing.reader.all().at(-1);
    }
    const { last, model, title, cache: cache2, skills, unrecognized } = await readTranscriptTail(reg.transcriptPath, trustedKeys(reg), void 0, this.secrets);
    this.lastEvents.set(sid, last);
    this.lastModels.set(sid, model);
    this.lastTitles.set(sid, title);
    this.lastCaches.set(sid, cache2);
    this.lastSkills.set(sid, skills);
    this.unrecognizedEnded.set(sid, unrecognized === true);
    return last;
  }
  /** The cached reader of a session, if it has one (active, or ended since the last poll). */
  reader(sid) {
    return this.readers.get(sid)?.reader;
  }
  /** The model of an ended session (its tail, or the reader not yet evicted). */
  endedModel(sid) {
    return this.lastModels.get(sid) ?? this.readers.get(sid)?.reader.model();
  }
  /** The name given in Claude Code (`-n`, `/rename`) of an ended session, if its transcript holds one. */
  endedTitle(sid) {
    return this.lastTitles.get(sid) ?? this.readers.get(sid)?.reader.customTitle();
  }
  /** The prompt cache facts of an ended session's transcript (see shared/promptCache.ts). */
  endedCache(sid) {
    return this.lastCaches.get(sid) ?? this.readers.get(sid)?.reader.cache();
  }
  /**
   * The skills and the agent of a session's transcript; undefined when they are not known without reading more. For
   * an active session read from its end, that reading is asked for here, once, and done by scanSkills: the answer
   * comes with a later list. An ended one is never read for this.
   */
  skills(sid, ended) {
    const reader = this.readers.get(sid)?.reader;
    if (ended) return this.lastSkills.get(sid) ?? reader?.skills();
    const known = reader?.skills();
    if (reader && !known && !this.scanned.has(reader)) {
      this.scanned.add(reader);
      this.toScan.push({ sid, reader });
    }
    return known;
  }
  /**
   * Starts the readings skills() asked for, in the background: called once a list is built, so none delays it. `then`
   * runs after them, in the same queue (see SkillRecovery).
   */
  scanSkills(then) {
    for (const { sid, reader } of this.toScan.splice(0)) {
      this.skillScans = this.skillScans.then(() => this.readers.get(sid)?.reader === reader ? reader.readHeadSkills() : void 0).catch(() => {
      });
    }
    if (then) this.skillScans = this.skillScans.then(then).catch(() => {
    });
  }
  /** Whether an ended session's transcript has lines the hub cannot read. */
  endedUnrecognized(sid) {
    return this.unrecognizedEnded.get(sid) ?? this.readers.get(sid)?.reader.unrecognized() ?? false;
  }
  /** Whether the session has a cached reader. */
  hasReader(sid) {
    return this.readers.has(sid);
  }
  /**
   * A session that just disconnected (it has a reader): its final read, then its reader is evicted (its last
   * event, model and unreadable lines are kept).
   */
  async evict(sid) {
    const e = this.readers.get(sid);
    await this.refresh(sid, e);
    this.lastEvents.set(sid, e.reader.all().at(-1));
    this.lastModels.set(sid, e.reader.model());
    this.lastTitles.set(sid, e.reader.customTitle());
    this.lastCaches.set(sid, e.reader.cache());
    this.lastSkills.set(sid, e.reader.skills());
    this.unrecognizedEnded.set(sid, e.reader.unrecognized());
    this.readers.delete(sid);
  }
  /** The events read since the last poll, taken (the next call gets only newer ones). */
  takePending(sid) {
    const events = this.pending.get(sid);
    this.pending.delete(sid);
    return events;
  }
  /** Forgets the sessions no longer registered. */
  prune(known) {
    for (const m of [this.readers, this.pending, this.lastEvents, this.lastModels, this.lastTitles, this.lastCaches, this.lastSkills, this.unrecognizedEnded]) {
      for (const sid of [...m.keys()]) if (!known.has(sid)) m.delete(sid);
    }
  }
};

// src/hub/sessionStatus.ts
import fs20 from "node:fs/promises";
var STALE_BUSY_MS = 1e4;
var WAITER_HEARTBEAT_STALE_MS = 3e4;
var STALLED_AFTER_MS = 15e3;
function lastUserTime(events) {
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    if (ev.kind !== "user") continue;
    const t = Date.parse(ev.ts);
    if (Number.isFinite(t)) return t;
  }
  return void 0;
}
function deriveState(o) {
  const { disconnected, l, busy, waiting, pendingQuestion } = o;
  let state;
  let waitingKind;
  if (disconnected) state = "disconnected";
  else if (o.liveOk && l) {
    state = l.status === "busy" && busy === null ? "idle" : l.status;
    if (l.status === "waiting") waitingKind = waiting?.kind ?? "permission";
  } else if (waiting) {
    state = "waiting";
    waitingKind = waiting.kind;
  } else state = l?.status ?? "idle";
  if (pendingQuestion) {
    state = "waiting";
    waitingKind = "question";
  }
  return { state, waitingKind };
}
var TurnMarkers = class {
  constructor(files, now) {
    this.files = files;
    this.now = now;
  }
  files;
  now;
  /** The turn marker's age (busy.ts), null when absent; its folder's listing spares a failed stat per idle session. */
  async busyAge(sid) {
    const at = await this.busyStart(sid);
    return at === null ? null : this.now() - at;
  }
  /** When the turn marker was written (epoch ms), null when absent; one stat, as busyAge. */
  async busyStart(sid) {
    return await this.files.has(paths().busyFile(sid)) ? busySince(sid) : null;
  }
  /**
   * A turn ended by Esc or an error fires no Stop hook, so its busy marker stays; with a background task
   * still running, `claude agents` keeps saying busy and the session showed "working" for good. The
   * transcript shows the end: a marker written before it is dropped (one written after is the next turn).
   * `age`: the marker's age just read (null: none). Returns the age left (null once dropped).
   */
  async dropEndedBusy(sid, endedAt, age) {
    const ended = Date.parse(endedAt);
    if (!Number.isFinite(ended) || age === null) return age;
    if (this.now() - age < ended) {
      await clearBusy(sid);
      return null;
    }
    return age;
  }
  /** `age`: the marker's age read earlier in the cycle; checked again right before the drop (a new turn may have begun). */
  async dropStaleBusy(sid, age) {
    if (age === null || age <= STALE_BUSY_MS) return;
    const now = await busyAge(sid, this.now());
    if (now !== null && now > STALE_BUSY_MS) await clearBusy(sid);
  }
  /**
   * Messages have waited a while for an idle session and no waiter holds a fresh lock: nothing will
   * deliver them until the next turn (a waiter that hit its 24 h budget, or one that died). The app then
   * tells the user to send any prompt in the terminal.
   */
  async deliveryStalled(sid, queued) {
    const oldest = Math.min(...queued.map((m) => Date.parse(m.createdAt)).filter((n) => !Number.isNaN(n)));
    if (!Number.isFinite(oldest) || this.now() - oldest < STALLED_AFTER_MS) return false;
    try {
      return this.now() - (await fs20.stat(paths().waiterLock(sid))).mtimeMs > WAITER_HEARTBEAT_STALE_MS;
    } catch {
      return true;
    }
  }
};
function sessionsSignature({ connected, others, usage }) {
  return JSON.stringify({
    others,
    // updatedAt left out: an unchanged value refreshed every minute is not a change worth a refetch.
    usage: usage ? [usage.fiveHour ?? null, usage.sevenDay ?? null] : null,
    connected: connected.map((s) => [
      s.sessionId,
      s.state,
      s.waitingKind ?? null,
      s.needsInput ?? false,
      s.liveBusy ?? false,
      s.busySince ?? null,
      s.pendingQuestion?.toolUseId ?? null,
      s.name,
      s.originalName ?? null,
      s.lastEvent?.id ?? null,
      s.pendingAppMessageIds,
      (s.pendingAppMessages ?? []).filter((m) => m.now).map((m) => m.id),
      (s.editingAppMessages ?? []).map((m) => m.id),
      s.deliveryStalled ?? false,
      s.transcriptMissing ?? false,
      s.transcriptUnrecognized ?? false,
      s.undeliveredUnsigned ?? 0,
      s.branch ?? null,
      s.projectRoot ?? null,
      s.worktreeRoot ?? null,
      s.model ?? null,
      s.effort ?? null,
      s.mode ?? null,
      s.background ?? null,
      s.pinned ?? false,
      s.bgId ?? null,
      s.context ?? null,
      s.resuming ?? false,
      s.resumeError ?? null,
      s.resumeErrorCode ?? null,
      s.continuedAs ?? null,
      s.continuedFrom ?? null,
      s.agentsWorking ?? 0,
      s.suggestion ?? null,
      s.coldCache?.tokens ?? null,
      s.scheduleId ?? null,
      s.rejectedCommand ?? null,
      s.sideQuestions ?? null,
      s.role ?? null,
      s.skills ?? null
    ])
  });
}

// src/hub/subagents.ts
import fs21 from "node:fs/promises";
import path19 from "node:path";
var STALE_MS = 10 * 6e4;
var MAX_LIST = 50;
var HEAD_BYTES = 16 * 1024;
var TAIL_BYTES2 = 256 * 1024;
var MAX_META = 64 * 1024;
var AGENT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
var isAgentId = (v) => typeof v === "string" && AGENT_ID_RE.test(v);
function subagentsDir(transcriptPath, sid) {
  assertSessionId(sid);
  return path19.join(path19.dirname(transcriptPath), sid, "subagents");
}
var cache = /* @__PURE__ */ new Map();
var MAX_CACHE = 2e3;
var cacheLimit = MAX_CACHE;
function remember(key, e) {
  cache.delete(key);
  cache.set(key, e);
  for (const k of cache.keys()) {
    if (cache.size <= cacheLimit) break;
    cache.delete(k);
  }
}
var str = (v, max = 300) => typeof v === "string" ? v.slice(0, max) : void 0;
function parseMeta(raw) {
  let j;
  try {
    j = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!j || typeof j !== "object" || Array.isArray(j)) return null;
  const m = j;
  return {
    description: str(m.description) ?? "",
    agentType: str(m.agentType, 100) ?? "",
    model: str(m.model, 100) ? shortModel(str(m.model, 100)) : void 0,
    background: m.requestShape === "background",
    finished: m.finished === true || m.stoppedByUser === true,
    stopped: m.stoppedByUser === true
  };
}
async function readRange(file, start, length) {
  const fh = await fs21.open(file, "r");
  try {
    const buf = Buffer.alloc(length);
    const { bytesRead } = await fh.read(buf, 0, length, start);
    return buf.subarray(0, bytesRead).toString("utf8");
  } finally {
    await fh.close();
  }
}
function jsonLines(text, cutStart) {
  const lines2 = text.split("\n");
  if (cutStart) lines2.shift();
  const out = [];
  for (const l of lines2) {
    if (!l.trim()) continue;
    try {
      const j = JSON.parse(l);
      if (j && typeof j === "object" && !Array.isArray(j)) out.push(j);
    } catch {
    }
  }
  return out;
}
function lastToolOf(lines2) {
  for (let i = lines2.length - 1; i >= 0; i--) {
    const l = lines2[i];
    if (l.type !== "assistant") continue;
    const content = l.message?.content;
    if (!Array.isArray(content)) continue;
    for (let k = content.length - 1; k >= 0; k--) {
      const b = content[k];
      if (b && b.type === "tool_use" && typeof b.name === "string") return b.name.slice(0, 100);
    }
  }
  return void 0;
}
var NOTIFIED_RE = /<tool-use-id>([^<\s]{1,200})<\/tool-use-id>/g;
function userText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((b) => b && typeof b === "object" && b.type === "text" ? String(b.text ?? "") : "").join("\n");
}
function pendingTasks(lines2) {
  const launched = /* @__PURE__ */ new Set();
  for (const l of lines2) {
    const content = l.message?.content;
    if (l.type === "assistant" && Array.isArray(content)) {
      for (const b of content) {
        const u = b;
        if (u?.type === "tool_use" && typeof u.id === "string" && u.input?.run_in_background === true) launched.add(u.id);
      }
    } else if (l.type === "user") {
      if (Array.isArray(content)) {
        for (const b of content) {
          const r = b;
          if (r?.type !== "tool_result" || typeof r.tool_use_id !== "string") continue;
          const refused = r.is_error === true || typeof r.content === "string" && r.content.startsWith("<tool_use_error>");
          if (refused) launched.delete(r.tool_use_id);
        }
      }
      const text = userText(content);
      if (text.includes("<task-notification>")) for (const m of text.matchAll(NOTIFIED_RE)) launched.delete(m[1]);
    }
  }
  return launched.size;
}
async function readTail(file, size, prev, onRead) {
  onRead?.(file);
  let startedAt = prev?.startedAt;
  if (!startedAt) {
    const head = jsonLines(await readRange(file, 0, Math.min(size, HEAD_BYTES)), false);
    startedAt = head.map((l) => str(l.timestamp, 40)).find(Boolean);
  }
  const from = Math.max(0, size - TAIL_BYTES2);
  const tail = jsonLines(await readRange(file, from, size - from), from > 0);
  let lastAt;
  for (let i = tail.length - 1; i >= 0 && !lastAt; i--) lastAt = str(tail[i].timestamp, 40);
  return { startedAt, lastAt: lastAt ?? prev?.lastAt, lastTool: lastToolOf(tail) ?? prev?.lastTool, pending: pendingTasks(tail) };
}
async function readAgent(dir, id, onRead) {
  const metaFile = path19.join(dir, `agent-${id}.meta.json`);
  const logFile = path19.join(dir, `agent-${id}.jsonl`);
  let metaSt;
  try {
    metaSt = await fs21.stat(metaFile);
  } catch {
    return null;
  }
  const logSt = await fs21.stat(logFile).catch(() => null);
  const metaKey = `${metaSt.size}:${metaSt.mtimeMs}`;
  const logKey = logSt ? `${logSt.size}:${logSt.mtimeMs}` : "";
  const prev = cache.get(metaFile);
  if (prev && prev.metaKey === metaKey && prev.logKey === logKey) {
    remember(metaFile, prev);
    return prev;
  }
  let meta = prev?.meta ?? null;
  if (!prev || prev.metaKey !== metaKey) {
    meta = null;
    if (metaSt.size <= MAX_META) {
      onRead?.(metaFile);
      meta = parseMeta(await fs21.readFile(metaFile, "utf8").catch(() => ""));
    }
  }
  let tail = prev?.tail ?? {};
  if (logSt && (!prev || prev.logKey !== logKey)) tail = await readTail(logFile, logSt.size, prev?.tail, onRead).catch(() => tail);
  if (!tail.startedAt && logSt && logSt.birthtimeMs > 0) tail = { ...tail, startedAt: new Date(logSt.birthtimeMs).toISOString() };
  const entry = { metaKey, meta, logKey, tail, mtimeMs: logSt?.mtimeMs ?? metaSt.mtimeMs };
  remember(metaFile, entry);
  return entry;
}
function info(id, e, now) {
  if (!e.meta) return null;
  const lineAt = e.tail.lastAt ? Date.parse(e.tail.lastAt) : NaN;
  const last = Math.max(Number.isFinite(lineAt) ? lineAt : 0, e.mtimeMs);
  const fresh = now - last < STALE_MS;
  const waiting = e.meta.finished && !e.meta.stopped && (e.tail.pending ?? 0) > 0 && fresh;
  const status = waiting ? "waiting" : e.meta.finished ? "finished" : fresh ? "running" : "stale";
  const out = { id, description: e.meta.description, agentType: e.meta.agentType, background: e.meta.background, status };
  if (e.meta.model) out.model = e.meta.model;
  if (e.tail.startedAt) out.startedAt = e.tail.startedAt;
  if (last > 0) out.lastActivityAt = new Date(last).toISOString();
  if (e.tail.lastTool) out.lastTool = e.tail.lastTool;
  return out;
}
async function agentIds(dir) {
  let names;
  try {
    names = await fs21.readdir(dir);
  } catch {
    return [];
  }
  const ids = [];
  for (const n of names) {
    const m = /^agent-(.+)\.meta\.json$/.exec(n);
    if (m && isAgentId(m[1])) ids.push(m[1]);
  }
  return ids;
}
async function listSubagents(dir, opts = {}) {
  const now = (opts.now ?? Date.now)();
  const out = [];
  for (const id of await agentIds(dir)) {
    const e = await readAgent(dir, id, opts.onRead).catch(() => null);
    const i = e && info(id, e, now);
    if (i) out.push(i);
  }
  const at = (a) => a.lastActivityAt ? Date.parse(a.lastActivityAt) : 0;
  out.sort((a, b) => at(b) - at(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return out.slice(0, opts.limit ?? MAX_LIST);
}
async function runningSubagents(dir, now = Date.now) {
  const t = now();
  let n = 0;
  for (const id of await agentIds(dir)) {
    const known = cache.get(path19.join(dir, `agent-${id}.meta.json`));
    if (known?.meta?.finished && (known.meta.stopped || !known.tail.pending)) continue;
    const e = await readAgent(dir, id).catch(() => null);
    const status = e && info(id, e, t)?.status;
    if (status === "running" || status === "waiting") n++;
  }
  return n;
}
async function subagentEvents(dir, id, secrets) {
  if (!isAgentId(id)) throw new Error("invalid agent id");
  const file = path19.join(dir, `agent-${id}.jsonl`);
  try {
    await fs21.stat(file);
  } catch {
    return null;
  }
  const r = new TranscriptReader(file, void 0, { diffs: false, sidechain: true, ...secrets ? { secrets } : {} });
  await r.readNew();
  return r.all();
}

// src/hub/sessionCaches.ts
var AGENTS_TTL_MS = 5e3;
var GIT_HEAD_TTL_MS = 1e4;
var GitBranches = class {
  constructor(files, now) {
    this.files = files;
    this.now = now;
  }
  files;
  now;
  /** Per folder: its git HEAD file, found at `at` (see branch). */
  gitHeads = /* @__PURE__ */ new Map();
  /**
   * The git branch of `cwd`. Finding the HEAD file walks up the folders (a stat each, plus the `.git` file
   * of a worktree): done every GIT_HEAD_TTL_MS. The HEAD file itself is checked on every build, so a
   * checkout shows at once.
   */
  async branch(cwd) {
    const t = this.now();
    let g = this.gitHeads.get(cwd);
    if (!g || t < g.at || t - g.at >= GIT_HEAD_TTL_MS) {
      g = { at: t, head: await gitHeadFile(cwd, this.files) };
      if (this.gitHeads.size > 500) this.gitHeads.clear();
      this.gitHeads.set(cwd, g);
    }
    if (g.head === null) return null;
    const branch = await branchOfHead(g.head, this.files);
    if (branch === null) this.gitHeads.delete(cwd);
    return branch;
  }
};
var PROJECT_ROOT_TTL_MS = 6e4;
var ProjectRoots = class {
  constructor(files, now) {
    this.files = files;
    this.now = now;
  }
  files;
  now;
  roots = /* @__PURE__ */ new Map();
  /** The project of `cwd` (see readProjectRoot): searched at most every PROJECT_ROOT_TTL_MS per folder. */
  async project(cwd) {
    const t = this.now();
    const c = this.roots.get(cwd);
    if (c && t >= c.at && t - c.at < PROJECT_ROOT_TTL_MS) return c.project;
    const project = await readProjectRoot(cwd, this.files);
    if (this.roots.size > 500) this.roots.clear();
    this.roots.set(cwd, { at: t, project });
    return project;
  }
};
var WorkingAgents = class {
  constructor(now) {
    this.now = now;
  }
  now;
  agentCounts = /* @__PURE__ */ new Map();
  /**
   * Subagents of an active session still working (spec 2026-11-26-side-panel): not finished, with a new line
   * in their transcript in the last STALE_MS (an orphan never holds the state). Looked up at most every
   * AGENTS_TTL_MS per session.
   */
  async count(reg) {
    const t = this.now();
    const c = this.agentCounts.get(reg.sessionId);
    if (c && t >= c.at && t - c.at < AGENTS_TTL_MS) return c.n;
    const n = await runningSubagents(subagentsDir(reg.transcriptPath, reg.sessionId), this.now).catch(() => 0);
    this.agentCounts.set(reg.sessionId, { at: t, n });
    return n;
  }
  /** Forgets the sessions no longer registered. */
  prune(known) {
    for (const sid of [...this.agentCounts.keys()]) if (!known.has(sid)) this.agentCounts.delete(sid);
  }
};

// src/hub/providerApi.ts
var SessionDisconnectedError = class extends Error {
  constructor(sessionId) {
    super(`Session ${sessionId} is disconnected`);
    this.sessionId = sessionId;
    this.name = "SessionDisconnectedError";
  }
  sessionId;
};
var SessionProtocolError = class extends Error {
  constructor(sessionId, direction) {
    super(`Session ${sessionId} runs a ${direction} version of AI Chat Center`);
    this.sessionId = sessionId;
    this.direction = direction;
    this.name = "SessionProtocolError";
  }
  sessionId;
  direction;
};
function assertSameProtocol(reg) {
  if (reg.protocol !== PROTOCOL) {
    throw new SessionProtocolError(reg.sessionId, typeof reg.protocol === "number" && reg.protocol > PROTOCOL ? "newer" : "older");
  }
}

// src/hooks/parentClaude.ts
import fs22 from "node:fs";
import { execFileSync as execFileSync2 } from "node:child_process";
function isClaudeArgv(argv) {
  const base = (s) => s.split(/[\\/]/).pop() ?? "";
  if (/^claude(\.exe)?$/i.test(base(argv[0] ?? ""))) return true;
  return /^node(\.exe)?$/i.test(base(argv[0] ?? "")) && /[\\/]@anthropic-ai[\\/]claude-code[\\/]/.test(argv[1] ?? "");
}
function macPsArgv(comm, args) {
  const exe = comm.trim();
  const line = args.trim();
  const rest = exe && line.startsWith(exe) ? line.slice(exe.length).trim() : line.replace(/^\S+\s*/, "");
  return rest ? [exe, rest] : [exe];
}
function readProcessArgv(pid, platform) {
  try {
    if (platform === "linux") {
      return fs22.readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").filter(Boolean);
    }
    const ps = (field2) => execFileSync2("ps", ["-o", field2, "-p", String(pid)], { encoding: "utf8", timeout: 2e3, stdio: ["ignore", "pipe", "ignore"] });
    const comm = ps("comm=");
    if (!comm.trim()) return null;
    return macPsArgv(comm, ps("args="));
  } catch {
    return null;
  }
}
function createClaudeProcessCheck(platform = process.platform, readArgv = (p) => readProcessArgv(p, platform), now = Date.now, ttlMs2 = 1e4) {
  const cache2 = /* @__PURE__ */ new Map();
  return (pid) => {
    if (!Number.isInteger(pid) || pid <= 1 || platform === "win32") return false;
    const t = now();
    const hit = cache2.get(pid);
    if (hit && t - hit.at < ttlMs2) return hit.ok;
    const argv = readArgv(pid);
    const ok = argv !== null && isClaudeArgv(argv);
    if (cache2.size > 256) cache2.clear();
    cache2.set(pid, { at: t, ok });
    return ok;
  };
}

// src/hub/resumeState.ts
var RESUME_WAIT_MS = 6e4;
var RESUME_ERROR_MS = 5 * 6e4;
var states = /* @__PURE__ */ new Map();
function startResume(sid, now = Date.now()) {
  states.set(sid, { at: now });
}
function failResume(sid, error, now = Date.now(), code2) {
  const s = states.get(sid);
  if (s) states.set(sid, { ...s, error, errorAt: now, ...code2 ? { errorCode: code2 } : {} });
}
function noteResumeCopy(sid, copy) {
  const s = states.get(sid);
  if (s && s.error === void 0) s.copy = copy;
}
function endResume(sid) {
  states.delete(sid);
}
function isResuming(sid) {
  const s = states.get(sid);
  return !!s && s.error === void 0;
}
function resumeView(sid, connectedAt, now = Date.now()) {
  const s = states.get(sid);
  if (!s) return {};
  if (connectedAt !== null && (Date.parse(connectedAt) || 0) >= s.at - 1e3) {
    states.delete(sid);
    return {};
  }
  if (s.error === void 0 && now - s.at > RESUME_WAIT_MS) {
    s.error = s.copy ? `Claude Code started a copy of the conversation (${s.copy}), which did not connect within 60 s` : "the session did not reconnect within 60 s";
    s.errorAt = now;
  }
  if (s.error !== void 0) {
    if (now - (s.errorAt ?? s.at) > RESUME_ERROR_MS) {
      states.delete(sid);
      return {};
    }
    return { resumeError: s.error, ...s.errorCode ? { resumeErrorCode: s.errorCode } : {} };
  }
  return { resuming: true };
}

// src/hub/skillRecovery.ts
var readFacts = async (reg) => {
  const now = await getRegistration(reg.sessionId) ?? reg;
  return readSkills(now.transcriptPath).then((t) => t.state(), () => null);
};
async function inheritedSkills(from, read2 = readFacts, copy) {
  const kept = await keptSkills(from.sessionId);
  const facts = await read2(from);
  if (!facts) return kept?.summary ?? null;
  const id = (l) => `${l.at} ${l.name}`;
  const known = new Set(facts.loads.map(id));
  const own = (await copy?.())?.loads.find((l) => !known.has(id(l)));
  const loads = own ? facts.loads.filter((l) => Date.parse(l.at) < Date.parse(own.at)) : facts.loads;
  return summarize({ ...facts, loads }, kept?.base);
}
var SkillRecovery = class {
  tried = /* @__PURE__ */ new Set();
  /** Undefined when there is no session not looked at yet. `known`: facts the hub already has, not read again. */
  next(regs, known) {
    const todo = regs.filter((r) => !isRemoved(r) && !this.tried.has(r.sessionId));
    if (todo.length === 0) return void 0;
    for (const r of todo) this.tried.add(r.sessionId);
    return async () => {
      const originals = new Map(regs.flatMap((r) => r.continuedAs ? [[r.continuedAs, r]] : []));
      const facts = /* @__PURE__ */ new Map();
      const read2 = (reg) => {
        const sid = reg.sessionId;
        if (!facts.has(sid)) facts.set(sid, Promise.resolve(known(sid) ?? readFacts(reg)));
        return facts.get(sid);
      };
      const settled = /* @__PURE__ */ new Map();
      const settle = (reg) => {
        const sid = reg.sessionId;
        const seen = settled.get(sid);
        if (seen) return seen;
        settled.set(sid, Promise.resolve(false));
        const run2 = this.settle(reg, originals.get(sid), read2, settle).catch(() => false);
        settled.set(sid, run2);
        return run2;
      };
      for (const r of todo) await settle(r);
    };
  }
  async settle(reg, from, read2, settle) {
    const sid = reg.sessionId;
    const above = from ? await settle(from) : false;
    const kept = await keptSkills(sid);
    if (from && (above || !kept?.base || !kept.current)) {
      const base = await inheritedSkills(from, read2, () => read2(reg));
      if (base) {
        const own2 = await read2(reg);
        if (!own2 && kept) return false;
        await carrySkills(sid, base, own2 ?? void 0);
        return true;
      }
    }
    if (!kept || kept.current) return false;
    const own = await read2(reg);
    if (!own) return false;
    await rebuildSkills(sid, own);
    return true;
  }
};

// src/hub/continuations.ts
var isPendingCopy = (continuedAs) => !!continuedAs && /^[0-9a-f]{8}$/.test(continuedAs);
function findCopy(regs, from, short) {
  return regs.find((r) => r.sessionId !== from.sessionId && r.sessionId.startsWith(short));
}
async function carryOver(from, to) {
  const name = await getDisplayName(from);
  if (name && !await getDisplayName(to)) await setDisplayName(to, name);
  if (!await getBackground(to)) await copyBackground(from, to);
  await copySides(from, to);
  if (await isPinned(from)) {
    await setPinned(to, true);
    await setPinned(from, false);
  }
}
var chain = Promise.resolve();
function linkContinuations(regs, log) {
  if (!regs.some((r) => isPendingCopy(r.continuedAs))) return Promise.resolve(regs);
  const run2 = chain.then(() => link(regs, log));
  chain = run2.catch(() => {
  });
  return run2;
}
async function link(regs, log) {
  let out = regs;
  for (const old of regs) {
    const short = old.continuedAs;
    if (!isPendingCopy(short) || isActive(old)) continue;
    const copy = findCopy(regs, old, short);
    if (!copy || isRemoved(copy)) continue;
    try {
      const cur = await getRegistration(old.sessionId);
      if (!cur) continue;
      if (cur.continuedAs !== short || isActive(cur)) {
        out = out.map((r) => r.sessionId === cur.sessionId ? cur : r);
        continue;
      }
      await carryOver(old.sessionId, copy.sessionId);
      await inheritedSkills(cur).then((s) => s ? carrySkills(copy.sessionId, s) : void 0).catch(() => {
      });
      const next = await updateRegistration(old.sessionId, { continuedAs: copy.sessionId });
      if (!next) continue;
      endResume(old.sessionId);
      out = out.map((r) => r.sessionId === old.sessionId ? next : r);
      log?.(`resume of ${old.sessionId} continued in ${copy.sessionId}`);
    } catch (e) {
      log?.(`linking the copy of ${old.sessionId} failed: ${e.message}`);
    }
  }
  return out;
}

// src/hub/nextSuggestion.ts
import path20 from "node:path";

// src/shared/nextSuggestion.ts
var SUGGESTION_MAX_LENGTH = 1e3;
function cleanSuggestion(text) {
  if (typeof text !== "string") return null;
  const t = text.replace(/\r\n?/g, "\n").replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, (c) => c === "\n" || c === "	" ? c : " ").trim();
  if (!t || [...t].length > SUGGESTION_MAX_LENGTH) return null;
  return t;
}
function parseSuggestionFile(d, sid) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  const o = d;
  if (o.v !== 1 || o.sessionId !== sid || typeof o.at !== "string") return null;
  const at = Date.parse(o.at);
  const text = cleanSuggestion(o.text);
  if (!Number.isFinite(at) || text === null) return null;
  return { text, at };
}

// src/hub/nextSuggestion.ts
async function jobSuggestion(q, read2) {
  if (!isBgId(q.bgId)) return null;
  const d = await read2.json(path20.join(q.configDir, "jobs", q.bgId, "state.json"));
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  if (d.sessionId !== void 0 && d.sessionId !== q.sessionId) return null;
  if (d.tempo === "active") return null;
  const text = cleanSuggestion(d.suggestedReply);
  const at = typeof d.updatedAt === "string" ? Date.parse(d.updatedAt) : NaN;
  return text !== null && Number.isFinite(at) ? { text, at } : null;
}
async function currentSuggestion(q, read2) {
  const fresh = (s) => s !== null && (q.lastUserAt === void 0 || s.at > q.lastUserAt);
  const mine = parseSuggestionFile(await read2.json(paths().suggestionFile(q.sessionId)), q.sessionId);
  const job = await jobSuggestion(q, read2);
  const best = [mine, job].filter(fresh).sort((a, b) => b.at - a.at)[0];
  return best?.text;
}

// src/hub/provider.ts
var SNAPSHOT_MS = 1e3;
var ClaudeCodeProvider = class {
  /** The transcripts read so far. */
  transcripts;
  secrets;
  /** Sessions being restarted (`claude respawn`): until when their absence is not an exit (kept by `exits`). */
  restarting = /* @__PURE__ */ new Map();
  exits;
  /** Where each transcript is (moved by a worktree, or never written). */
  locator;
  /** The `claude agents` lookup. */
  lives;
  /** How many subagents of each session are working. */
  agents;
  /** The turn markers and waiter locks. */
  markers;
  /** The git branch of each session folder. */
  branches;
  /** The project (git main checkout) of each session folder. */
  projects;
  lastSignature = null;
  /** The small state files, read again only when they change. */
  files;
  /** The last list built, for GET /api/sessions (see SNAPSHOT_MS). */
  snapshot = null;
  /** Bumped by invalidateSessions: a list whose build started before is not kept as the snapshot. */
  snapshotGen = 0;
  skillRecovery = new SkillRecovery();
  now;
  alive;
  log;
  scheduled;
  constructor(listLive = queryLiveSessions, opts = {}) {
    this.now = opts.now ?? Date.now;
    this.alive = opts.isAlive ?? createClaudeProcessCheck();
    this.secrets = opts.secrets;
    this.transcripts = new TranscriptState(opts.secrets);
    this.lives = new LiveCache(listLive, this.now);
    this.exits = new ExitTracker(this.now, this.alive, this.restarting);
    this.locator = new TranscriptLocator(this.now);
    const log = opts.log;
    this.log = log;
    this.scheduled = opts.scheduled;
    this.files = new FileCache(Date.now, void 0, (file) => log?.(`state file changed without a new file time (${path21.basename(file)}): file cache off`));
    this.agents = new WorkingAgents(this.now);
    this.markers = new TurnMarkers(this.files, this.now);
    this.branches = new GitBranches(this.files, this.now);
    this.projects = new ProjectRoots(this.files, this.now);
  }
  /** The project fields of a folder (see SessionView.projectRoot); none outside a repository. */
  async projectFields(cwd) {
    const p = await this.projects.project(cwd);
    if (!p) return {};
    return { projectRoot: p.root, ...p.worktree ? { worktreeRoot: p.worktree } : {} };
  }
  /**
   * Exit detection on its own, for the hub's background check (no browser needed). Same rules as
   * listSessions: a failed lookup marks nothing; a session is marked exited only after the grace period
   * and 3 fresh lookups in a row that do not list it. Always a fresh lookup (it runs every few minutes).
   * Returns the sessions marked exited.
   */
  async detectExits() {
    const live = await this.lives.live(true);
    if (!live.ok) return [];
    const listed = new Set(live.list.map((l) => l.sessionId));
    const gone = [];
    for (const reg of await listRegistrations()) {
      const sid = reg.sessionId;
      if (!isActive(reg)) continue;
      if (listed.has(sid)) {
        this.exits.forget(sid);
      } else if (this.exits.shouldMarkExited(reg, live)) {
        await markDisconnected(sid, "exited");
        this.exits.forget(sid);
        gone.push(sid);
      }
    }
    return gone;
  }
  /** The lookup age to accept now: short while anything may change soon, long when all is idle (see LIVE_IDLE_TTL_MS). */
  async liveTtl(regs) {
    const cached = this.lives.cached();
    const last = cached?.value;
    if (!last || this.lives.changing()) return LIVE_TTL_MS;
    const byId = new Map(last.map((l) => [l.sessionId, l]));
    for (const reg of regs) {
      if (!isActive(reg)) continue;
      const sid = reg.sessionId;
      const l = byId.get(sid);
      if ((Date.parse(reg.connectedAt) || 0) > cached.at) return LIVE_TTL_MS;
      if (l) {
        if (l.status === "waiting" || reg.pid !== null && !this.alive(reg.pid)) return LIVE_TTL_MS;
      } else if (sameConfigDir(reg) && !(reg.pid !== null && this.alive(reg.pid) && !last.some((x) => x.pid === reg.pid))) {
        return LIVE_TTL_MS;
      }
      if (await this.markers.busyAge(sid) !== null || await getWaiting(sid, this.files) || await getPending(sid, this.files)) return LIVE_TTL_MS;
    }
    return LIVE_IDLE_TTL_MS;
  }
  expectLiveChange() {
    this.lives.expectChange();
    this.invalidateSessions();
  }
  expectRestart(sid) {
    this.exits.expectRestart(sid);
  }
  async listSessions() {
    return this.buildList(await linkContinuations(await listRegistrations(this.files), this.log));
  }
  async currentSessions() {
    const s = this.snapshot;
    const t = this.now();
    if (s && t >= s.at && t - s.at < SNAPSHOT_MS) return s.value;
    return this.listSessions();
  }
  invalidateSessions() {
    this.snapshotGen++;
    this.snapshot = null;
  }
  /**
   * The session list from registrations already read. `located`: the moved-transcript check poll() already
   * made for the active ones this cycle (spec 2026-12-01-perf-hub: one build and one check per cycle).
   */
  async buildList(regs, located = /* @__PURE__ */ new Map()) {
    const gen = this.snapshotGen;
    try {
      return await this.build(regs, located, gen);
    } finally {
      this.files.sweep();
      this.transcripts.scanSkills(this.skillRecovery.next(regs, (sid) => this.transcripts.reader(sid)?.skills()));
    }
  }
  async build(regs, located, gen) {
    const live = await this.lives.live(false, await this.liveTtl(regs));
    this.files.forgetListings();
    const liveById = new Map(live.list.map((l) => [l.sessionId, l]));
    const parkedIds = new Set(live.parked.map((p) => p.sessionId));
    const connected = [];
    const sched = this.scheduled?.();
    const scheduleOf = (sid, bgId) => sched?.bySession.get(sid) ?? (bgId ? sched?.byBg.get(bgId) : void 0);
    const activeIds = /* @__PURE__ */ new Set();
    const listed = new Set(regs.filter((r) => !isRemoved(r)).map((r) => r.sessionId));
    const continuedFrom = /* @__PURE__ */ new Map();
    for (const r of regs) {
      if (!isRemoved(r) && r.continuedAs && !isPendingCopy(r.continuedAs) && listed.has(r.continuedAs)) continuedFrom.set(r.continuedAs, r.sessionId);
    }
    for (let reg of regs) {
      if (isRemoved(reg)) continue;
      const loc = located.get(reg.sessionId) ?? await this.locator.locate(reg);
      reg = loc.reg;
      const sid = reg.sessionId;
      let l = liveById.get(sid);
      let disconnected = !isActive(reg);
      if (!disconnected) {
        if (l) this.exits.forget(sid);
        else if (this.exits.shouldMarkExited(reg, live)) {
          await markDisconnected(sid, "exited");
          this.exits.forget(sid);
          disconnected = true;
        }
      }
      if (!disconnected) activeIds.add(sid);
      let lastEvent;
      let rawModel;
      let transcriptEffort;
      let turnEndedAt;
      let lastUserAt;
      let unrecognized;
      let title;
      if (disconnected) {
        lastEvent = await this.transcripts.lastEventOf(reg);
        rawModel = this.transcripts.endedModel(sid);
        title = this.transcripts.endedTitle(sid);
        unrecognized = this.transcripts.endedUnrecognized(sid);
      } else {
        const e = this.transcripts.entry(reg);
        if (!e.read) await this.transcripts.refresh(sid, e);
        lastEvent = e.reader.all().at(-1);
        rawModel = e.reader.model();
        title = e.reader.customTitle();
        transcriptEffort = e.reader.effortCommand() ?? e.reader.effort();
        turnEndedAt = e.reader.turnEndedAt();
        lastUserAt = lastUserTime(e.reader.all()) ?? e.reader.unreadBefore();
        unrecognized = e.reader.unrecognized();
      }
      const busyAt = disconnected ? null : await this.markers.busyStart(sid);
      let busy = busyAt === null ? null : this.now() - busyAt;
      if (turnEndedAt !== void 0) busy = await this.markers.dropEndedBusy(sid, turnEndedAt, busy);
      const waiting = disconnected ? null : await getWaiting(sid, this.files);
      const pendingQuestion = disconnected ? null : await getPending(sid, this.files);
      if (l?.status === "waiting" && !waiting && sidePanelOpen(sid)) l = { ...l, status: busy === null ? "idle" : "busy" };
      const { state, waitingKind } = deriveState({ disconnected, liveOk: live.ok, l, busy, waiting, pendingQuestion });
      if (!disconnected && live.ok && l?.status === "idle") await this.markers.dropStaleBusy(sid, busy);
      const cwd = l?.cwd ?? reg.cwd;
      const inbox = disconnected ? { queued: [], editing: [], unsigned: 0 } : await inboxState(sid, this.files);
      const { queued, editing } = inbox;
      const originalName = title || l?.name || path21.basename(cwd);
      const custom = await getDisplayName(sid, this.files);
      const view = {
        sessionId: sid,
        name: custom ?? originalName,
        cwd,
        state,
        pendingAppMessageIds: queued.map((m) => m.id),
        pendingAppMessages: queued.map(({ id, text, createdAt, now }) => ({ id, text, createdAt, ...now ? { now } : {} })),
        _sort: Date.parse(reg.connectedAt) || 0
      };
      if (custom) view.originalName = originalName;
      if (await isPinned(sid, this.files)) view.pinned = true;
      if (waitingKind) view.waitingKind = waitingKind;
      if (state === "idle" && l?.kind === "background" && l.state === "blocked" && l.status === "idle") view.needsInput = true;
      if (!l && parkedIds.has(sid) && (state === "idle" || state === "disconnected")) view.needsInput = true;
      if (state === "idle" && live.ok && l?.status === "busy") view.liveBusy = true;
      if (state === "busy" && busy !== null && busyAt !== null) view.busySince = new Date(Math.floor(busyAt / 1e3) * 1e3).toISOString();
      if (pendingQuestion) view.pendingQuestion = pendingQuestion;
      if (editing.length > 0) view.editingAppMessages = editing.map(({ id, text, createdAt }) => ({ id, text, createdAt }));
      if (state === "idle" && await this.markers.deliveryStalled(sid, queued)) view.deliveryStalled = true;
      if (!disconnected && this.locator.transcriptMissing(loc.exists, reg.connectedAt)) view.transcriptMissing = true;
      else if (unrecognized) view.transcriptUnrecognized = true;
      if (inbox.unsigned > 0) view.undeliveredUnsigned = inbox.unsigned;
      if (lastEvent) view.lastEvent = lastEvent;
      const branch = await this.branches.branch(cwd);
      if (branch) view.branch = branch;
      Object.assign(view, await this.projectFields(cwd));
      if (rawModel) view.model = shortModel(rawModel);
      const meta = await getSessionMeta(sid, this.files);
      const effort = transcriptEffort ?? meta.effort;
      if (effort) view.effort = effort;
      if (meta.mode && !disconnected) view.mode = meta.mode;
      const background = await getBackground(sid, this.files);
      if (background) view.background = background;
      const sides = await sideSummary(sid, this.files);
      if (sides) view.sideQuestions = sides;
      const skills = await currentSkills(sid, this.transcripts.skills(sid, disconnected), this.files);
      const role = skills && roleOf(skills);
      if (role) view.role = role;
      if (skills?.uses.length) view.skills = skills.uses;
      if (!disconnected && reg.version) view.pluginVersion = reg.version;
      const claudeVersion = disconnected ? void 0 : this.transcripts.reader(sid)?.claudeVersion();
      if (claudeVersion) view.claudeVersion = claudeVersion;
      const rejected = disconnected ? void 0 : this.transcripts.reader(sid)?.rejectedCommand();
      if (rejected) view.rejectedCommand = rejected;
      if (!disconnected && l?.bgId) view.bgId = l.bgId;
      const ctx = disconnected ? void 0 : this.transcripts.reader(sid)?.context();
      if (ctx?.tokens !== void 0) {
        const { size, exact } = contextWindowSize(rawModel, ctx.tokens, meta.contextWindow);
        const { limit, exact: limitExact } = compactLimit(size, ctx.tokens, meta.compactWindow);
        view.context = {
          used: ctx.tokens,
          size,
          ...exact ? { exact: true } : {},
          ...ctx.lastCompactAt ? { lastCompactAt: ctx.lastCompactAt } : {},
          ...limit < size ? { limit } : {},
          ...limitExact ? { limitExact: true } : {}
        };
      }
      if (state === "disconnected" || state === "idle") {
        const transcript = disconnected ? this.transcripts.endedCache(sid) : this.transcripts.reader(sid)?.cache();
        const tokens = coldCacheTokens({ record: meta.promptCache, transcript, now: this.now() });
        if (tokens !== null) view.coldCache = { tokens };
      }
      if (!disconnected) {
        const n = await this.agents.count(reg);
        if (n > 0) view.agentsWorking = n;
      }
      if (state === "idle" && queued.length === 0 && editing.length === 0) {
        const configDir = reg.configDir ? path21.resolve(reg.configDir) : claudeConfigDir();
        const suggestion = await currentSuggestion({ sessionId: sid, lastUserAt, configDir, ...view.bgId ? { bgId: view.bgId } : {} }, this.files);
        if (suggestion) view.suggestion = suggestion;
      }
      Object.assign(view, resumeView(sid, disconnected ? null : reg.connectedAt, this.now()));
      if (disconnected && reg.continuedAs && continuedFrom.get(reg.continuedAs) === sid) view.continuedAs = reg.continuedAs;
      const from = continuedFrom.get(sid);
      if (from) view.continuedFrom = from;
      const scheduleId = scheduleOf(sid, l?.bgId);
      if (scheduleId) view.scheduleId = scheduleId;
      connected.push(view);
    }
    connected.sort((a, b) => {
      const ta = a.lastEvent ? Date.parse(a.lastEvent.ts) : NaN;
      const tb = b.lastEvent ? Date.parse(b.lastEvent.ts) : NaN;
      const ha = !Number.isNaN(ta);
      const hb = !Number.isNaN(tb);
      if (ha && hb) return tb - ta;
      if (ha) return -1;
      if (hb) return 1;
      return b._sort - a._sort;
    });
    const shown = new Set(connected.map((s) => s.sessionId));
    const others = await Promise.all(
      [...live.list.filter((l) => !activeIds.has(l.sessionId)), ...live.parked.filter((p) => !shown.has(p.sessionId))].map(
        async (o) => {
          const scheduleId = scheduleOf(o.sessionId, o.bgId);
          return { ...o, ...await this.projectFields(o.cwd), ...scheduleId ? { scheduleId } : {} };
        }
      )
    );
    const recorded = await readUsage(this.files);
    const usage = recorded && await statuslineDetached(path21.join(claudeConfigDir(), "settings.json"), this.files) ? { ...recorded, detached: true } : recorded;
    const missing = this.lives.claudeMissing();
    const value = { connected: connected.map(({ _sort, ...v }) => v), others, hubVersion: VERSION, ...usage ? { usage } : {}, ...missing ? { claudeMissing: true } : {} };
    if (gen === this.snapshotGen) this.snapshot = { at: this.now(), value };
    return value;
  }
  async events(sid, opts = {}) {
    const found = await getRegistration(sid);
    if (!found) return [];
    const reg = await this.locator.relocated(found);
    if (!isActive(reg)) {
      const tmp = new TranscriptReader(reg.transcriptPath, trustedKeys(reg), { ...opts, ...this.secrets ? { secrets: this.secrets } : {} });
      await tmp.readNew();
      return tmp.all();
    }
    const e = this.transcripts.entry(reg);
    await this.transcripts.refresh(sid, e);
    if (e.reader.headUnread()) await e.reader.readAll();
    return e.reader.all();
  }
  async poll() {
    const changes = [];
    const regs = await linkContinuations(await listRegistrations(this.files), this.log);
    const known = new Set(regs.map((r) => r.sessionId));
    const located = /* @__PURE__ */ new Map();
    for (const r of regs) {
      const sid = r.sessionId;
      if (isActive(r)) {
        const loc = await this.locator.locate(r);
        located.set(sid, loc);
        await this.transcripts.refresh(sid, this.transcripts.entry(loc.reg));
      } else if (this.transcripts.hasReader(sid)) {
        await this.transcripts.evict(sid);
      } else {
        this.transcripts.takePending(sid);
        continue;
      }
      const events = this.transcripts.takePending(sid);
      if (events?.length) changes.push({ type: "events", sessionId: sid, events });
    }
    this.transcripts.prune(known);
    this.agents.prune(known);
    this.exits.prune(known);
    this.locator.prune(known);
    const list = await this.buildList(regs, located);
    const signature = sessionsSignature(list);
    if (signature !== this.lastSignature) {
      this.lastSignature = signature;
      changes.push({ type: "sessions" });
    }
    return changes;
  }
  async send(sid, text, opts = {}) {
    const reg = await getRegistration(sid);
    if (!reg || !isActive(reg)) throw new SessionDisconnectedError(sid);
    assertSameProtocol(reg);
    const msg = await enqueue(sid, text, { now: opts.now === true });
    const again = await getRegistration(sid);
    if (!again || !isActive(again)) {
      const dir = paths().inboxDir(sid);
      try {
        for (const n of await fs23.readdir(dir)) {
          if (n.endsWith(`-${msg.id}.msg`) || n.endsWith(`-${msg.id}.msg${NOW_MARK}`)) await fs23.rm(path21.join(dir, n), { force: true });
        }
      } catch {
      }
      throw new SessionDisconnectedError(sid);
    }
    return { id: msg.id };
  }
  /** One edit, cancel, restore or resend at a time per session (two tabs acting on the same message). */
  queueOps = /* @__PURE__ */ new Map();
  serial(sid, op) {
    const prev = this.queueOps.get(sid) ?? Promise.resolve();
    const next = prev.then(op, op);
    const tail = next.catch(() => {
    });
    this.queueOps.set(sid, tail);
    void tail.then(() => {
      if (this.queueOps.get(sid) === tail) this.queueOps.delete(sid);
    });
    return next;
  }
  /** Takes queued message `id` out of delivery for an edit (spec 2026-12-01-queue-edit). 'gone': delivered first. */
  editQueued(sid, id) {
    return this.serial(sid, () => beginEdit(sid, id));
  }
  /** Removes queued (or in edit) message `id`. 'gone': delivered first. */
  cancelQueued(sid, id) {
    return this.serial(sid, () => cancelQueued(sid, id));
  }
  /** Puts message `id` back in the queue unchanged. 'gone': it is no longer in edit. */
  restoreQueued(sid, id) {
    return this.serial(sid, () => restoreEdited(sid, id));
  }
  /** Queues message `id` again with the edited text, at its old place. Only for a connected session, like send. */
  async resendQueued(sid, id, text, opts = {}) {
    const reg = await getRegistration(sid);
    if (!reg || !isActive(reg)) throw new SessionDisconnectedError(sid);
    assertSameProtocol(reg);
    return this.serial(sid, () => resendEdited(sid, id, text, { now: opts.now === true }));
  }
  /**
   * Marks queued message `id` "send now" (spec 2026-12-02-send-now): the waiter delivers it into the running
   * turn. 'gone': delivered (or being delivered) first; 'editing': in edit.
   */
  sendQueuedNow(sid, id) {
    return this.serial(sid, () => markNow(sid, id));
  }
};

// src/hub/server.ts
import http from "node:http";

// src/core/presence.ts
async function writePresence(clients) {
  await writeJsonAtomic(paths().presenceFile, { clients, pid: process.pid, at: Date.now() });
}

// src/hub/pairing.ts
import crypto9 from "node:crypto";
var PAIR_TTL_MS = 6e4;
var MAX_PENDING = 5;
var CODE_RE = /^[0-9a-f]{64}$/;
function createPairing(now = Date.now) {
  const pending = /* @__PURE__ */ new Map();
  const prune2 = () => {
    const t = now();
    for (const [c, exp] of pending) if (exp <= t) pending.delete(c);
  };
  return {
    issue() {
      prune2();
      while (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value);
      const code2 = crypto9.randomBytes(32).toString("hex");
      pending.set(code2, now() + PAIR_TTL_MS);
      return code2;
    },
    redeem(code2) {
      prune2();
      if (typeof code2 !== "string" || !CODE_RE.test(code2)) return false;
      const given = Buffer.from(code2);
      let match = null;
      for (const c of pending.keys()) {
        if (crypto9.timingSafeEqual(given, Buffer.from(c))) match = c;
      }
      if (match === null) return false;
      pending.delete(match);
      return true;
    }
  };
}

// src/hub/peerUid.ts
import fsp from "node:fs/promises";
import os7 from "node:os";

// src/core/wsl.ts
import fs24 from "node:fs";
function isWsl(env = process.env, procVersion = () => fs24.readFileSync("/proc/version", "utf8")) {
  if (env.WSL_DISTRO_NAME || env.WSL_INTEROP) return true;
  try {
    return /microsoft/i.test(procVersion());
  } catch {
    return false;
  }
}

// src/hub/peerUid.ts
var PROC_FILES = ["/proc/net/tcp", "/proc/net/tcp6"];
var LIVE_STATES = /* @__PURE__ */ new Set(["01", "02", "05"]);
var hostLittleEndian = os7.endianness() === "LE";
function ipv4Key(bytes) {
  return "00000000000000000000ffff" + bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
}
function addressKey(addr) {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(addr);
  if (v4) {
    const bytes = v4.slice(1).map(Number);
    return bytes.every((b) => b <= 255) ? ipv4Key(bytes) : null;
  }
  let text = addr.replace(/%.*$/, "");
  const tail = /^(.*:)(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(text);
  if (tail) {
    const k = addressKey(tail[2]);
    if (!k) return null;
    text = `${tail[1]}${k.slice(24, 28)}:${k.slice(28)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const groups = (s) => s === "" ? [] : s.split(":");
  const head = groups(halves[0]);
  const rest = halves.length === 2 ? groups(halves[1]) : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const all = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...rest];
  if (!all.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g))) return null;
  return all.map((g) => g.toLowerCase().padStart(4, "0")).join("");
}
function procAddressKey(hex, littleEndian = hostLittleEndian) {
  if (!/^[0-9A-Fa-f]+$/.test(hex) || hex.length !== 8 && hex.length !== 32) return null;
  const bytes = [];
  for (let w = 0; w < hex.length; w += 8) {
    const word = [0, 2, 4, 6].map((i) => parseInt(hex.slice(w + i, w + i + 2), 16));
    bytes.push(...littleEndian ? word.reverse() : word);
  }
  if (bytes.length === 4) return ipv4Key(bytes);
  return bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
}
function procEndpoint(field2, littleEndian) {
  const i = field2.lastIndexOf(":");
  if (i < 0) return null;
  const key = procAddressKey(field2.slice(0, i), littleEndian);
  const portHex = field2.slice(i + 1);
  if (!key || !/^[0-9A-Fa-f]{4}$/.test(portHex)) return null;
  return [key, parseInt(portHex, 16)];
}
function matchingUids(text, local, remote, littleEndian = hostLittleEndian) {
  const uids = [];
  for (const line of text.split("\n").slice(1)) {
    const f = line.trim().split(/\s+/);
    if (f.length < 10) continue;
    if (!LIVE_STATES.has(f[3].toUpperCase())) continue;
    if (f[9] === "0") continue;
    const l = procEndpoint(f[1], littleEndian);
    const r = procEndpoint(f[2], littleEndian);
    if (!l || !r) continue;
    if (l[0] !== local[0] || l[1] !== local[1] || r[0] !== remote[0] || r[1] !== remote[1]) continue;
    const uid = Number(f[7]);
    if (Number.isInteger(uid) && uid >= 0) uids.push(uid);
  }
  return uids;
}
async function lookupPeerUid(conn, read2 = (f) => fsp.readFile(f, "utf8"), littleEndian = hostLittleEndian) {
  const { remoteAddress, remotePort, localAddress, localPort } = conn;
  const clientKey = remoteAddress ? addressKey(remoteAddress) : null;
  const hubKey = localAddress ? addressKey(localAddress) : null;
  let readAny = false;
  const uids = /* @__PURE__ */ new Set();
  for (const file of PROC_FILES) {
    let text;
    try {
      text = await read2(file);
    } catch {
      continue;
    }
    readAny = true;
    if (!clientKey || !hubKey || !remotePort || !localPort) continue;
    for (const uid of matchingUids(text, [clientKey, remotePort], [hubKey, localPort], littleEndian)) uids.add(uid);
  }
  if (!readAny) return { status: "unreadable" };
  if (uids.size !== 1) return { status: "not-found" };
  return { status: "found", uid: [...uids][0] };
}
var MAX_REFUSAL_LINES = 20;
function createPeerCheck(o = {}) {
  const platform = o.platform ?? process.platform;
  const log = o.log ?? (() => {
  });
  let wsl;
  let warnedUnreadable = false;
  const refusals = /* @__PURE__ */ new Set();
  const refuse = (reason) => {
    if (!refusals.has(reason) && refusals.size < MAX_REFUSAL_LINES) {
      refusals.add(reason);
      log(`pairing refused: ${reason}`);
    }
    return "refused";
  };
  return async (conn) => {
    if (platform !== "linux") return "unchecked";
    wsl ??= (o.wsl ?? (() => isWsl()))();
    if (wsl) return "unchecked";
    const mine = (o.uid ?? (() => process.getuid?.()))();
    if (mine === void 0) return "unchecked";
    const lookup = () => lookupPeerUid(conn, o.read, o.littleEndian);
    let r = await lookup();
    if (r.status === "not-found") r = await lookup();
    if (r.status === "unreadable") {
      if (!warnedUnreadable) {
        warnedUnreadable = true;
        log("pairing: /proc/net/tcp cannot be read, so the pairing code is not limited to this account");
      }
      return "unchecked";
    }
    if (r.status === "not-found") return refuse("the connection was not found in /proc/net/tcp");
    if (r.uid !== mine) return refuse(`the connection belongs to another account (uid ${r.uid})`);
    return "allowed";
  };
}

// src/hub/staticFiles.ts
import fs25 from "node:fs/promises";
import path22 from "node:path";

// src/hub/http.ts
import crypto10 from "node:crypto";
var MAX_BODY = 64 * 1024;
var HttpError = class extends Error {
  /** `extra`: more fields of the JSON answer (never a secret; a path only where the app already shows it). */
  constructor(status, message, code2, extra) {
    super(message);
    this.status = status;
    this.code = code2;
    this.extra = extra;
  }
  status;
  code;
  extra;
};
var FOLDER_STATUS = { invalid: 400, outside: 403, "not-found": 404, denied: 403 };
var folderHttpError = (e, status = FOLDER_STATUS[e.code]) => new HttpError(status, e.message, `folder-${e.code}`);
var FILE_STATUS = { invalid: 400, type: 415, outside: 403, "not-found": 404, "too-large": 413, denied: 403, private: 403 };
var fileHttpError = (e) => new HttpError(FILE_STATUS[e.code], e.message, `file-${e.code}`);
function tokenOk(given, expected) {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto10.timingSafeEqual(a, b);
}
var sendJson = (res, status, body2) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body2));
  return true;
};
function readRawBody(req, max) {
  return new Promise((resolve2, reject) => {
    const declared2 = Number(req.headers["content-length"]);
    if (Number.isFinite(declared2) && declared2 > max) {
      req.resume();
      return reject(new HttpError(413, "body too large"));
    }
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on("data", (c) => {
      if (tooBig) return;
      size += c.length;
      if (size > max) {
        tooBig = true;
        chunks.length = 0;
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => tooBig ? reject(new HttpError(413, "body too large")) : resolve2(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
async function readBody(req, max) {
  return (await readRawBody(req, max)).toString("utf8");
}
async function readJsonBody(req, max = MAX_BODY) {
  const ct = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (ct !== "application/json") {
    req.resume();
    throw new HttpError(415, "content-type must be application/json");
  }
  const raw = await readBody(req, max);
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, "invalid JSON");
  }
}

// src/hub/staticFiles.ts
var CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-src blob:; object-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
var MIME2 = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8"
};
var FALLBACK_PAGE = '<!doctype html><html><head><meta charset="utf-8"><title>AI Chat Center</title></head><body><h1>UI not built</h1><p>Run the build to generate the web UI.</p></body></html>';
function createStaticHandler(staticDir) {
  return async (req, res, pathname) => {
    if (req.method !== "GET" && req.method !== "HEAD") return sendJson(res, 404, { error: "not found" });
    let rel;
    try {
      rel = decodeURIComponent(pathname);
    } catch {
      return sendJson(res, 404, { error: "not found" });
    }
    if (rel.includes("\0")) return sendJson(res, 404, { error: "not found" });
    const root = path22.resolve(staticDir);
    const target = path22.resolve(root, "." + path22.sep + rel);
    if (target !== root && !target.startsWith(root + path22.sep)) return sendJson(res, 404, { error: "not found" });
    const send = async (file) => {
      try {
        const st = await fs25.stat(file);
        if (!st.isFile()) return false;
        const data = await fs25.readFile(file);
        const ext = path22.extname(file).toLowerCase();
        const type = MIME2[ext] ?? "application/octet-stream";
        const headers = { "Content-Type": type, "Content-Length": data.length };
        if (ext === ".html") headers["Content-Security-Policy"] = CSP;
        res.writeHead(200, headers);
        res.end(req.method === "HEAD" ? void 0 : data);
        return true;
      } catch {
        return false;
      }
    };
    let rootExists = true;
    try {
      rootExists = (await fs25.stat(root)).isDirectory();
    } catch {
      rootExists = false;
    }
    const accepts = String(req.headers.accept ?? "").includes("text/html");
    const spaEligible = req.method === "GET" && accepts && path22.extname(pathname) === "";
    const isRoot = pathname === "/";
    if (!rootExists) {
      if (isRoot || spaEligible) {
        res.writeHead(200, { "Content-Type": MIME2[".html"], "Content-Security-Policy": CSP });
        return void res.end(FALLBACK_PAGE);
      }
      return sendJson(res, 404, { error: "not found" });
    }
    if (target !== root && await send(target)) return;
    if (isRoot || spaEligible) {
      if (await send(path22.join(root, "index.html"))) return;
    }
    sendJson(res, 404, { error: "not found" });
  };
}

// src/hub/eventStream.ts
var HEARTBEAT_MS = 15e3;
function createEventStream(o) {
  const { provider, pollMs, pollTimeoutMs, log } = o;
  const clients = /* @__PURE__ */ new Set();
  let pollTimer = null;
  let heartbeat = null;
  let closed = false;
  const publishPresence = () => {
    writePresence(clients.size).catch((e) => log(`presence write failed: ${e.message}`));
  };
  const fanOut = (c) => {
    const frame = `event: ${c.type}
data: ${JSON.stringify(c)}

`;
    for (const r of clients) r.write(frame);
  };
  let pollGen = 0;
  let inFlight = null;
  const pollLog = repeatFilter(log);
  const schedulePoll = (gen) => {
    pollTimer = setTimeout(async () => {
      if (gen !== pollGen) return;
      while (inFlight) {
        await inFlight;
        if (gen !== pollGen) return;
      }
      let changes = [];
      let timer;
      let settled = false;
      let timedOut = false;
      try {
        const real = Promise.resolve().then(() => provider.poll());
        const tracked = real.then(
          (late) => {
            settled = true;
            if (!timedOut || closed || gen !== pollGen) return;
            pollLog(`late poll ended with ${late.length} change(s)`);
            for (const c of late) fanOut(c);
          },
          (e) => {
            settled = true;
            if (timedOut) pollLog(`late poll failed: ${e.message}`);
          }
        ).finally(() => {
          if (inFlight === tracked) inFlight = null;
        });
        inFlight = tracked;
        const timeout = new Promise((resolve2) => {
          timer = setTimeout(() => {
            if (settled) return;
            timedOut = true;
            resolve2(null);
          }, pollTimeoutMs);
        });
        const r = await Promise.race([real, timeout]);
        if (timedOut) pollLog("poll timed out");
        else if (r) changes = r;
      } catch (e) {
        pollLog(`poll failed: ${e.message}`);
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (gen !== pollGen) return;
      for (const c of changes) fanOut(c);
      if (clients.size > 0 && !closed) schedulePoll(gen);
      else pollTimer = null;
    }, pollMs);
  };
  const startTimers = () => {
    if (pollTimer || heartbeat) return;
    schedulePoll(++pollGen);
    heartbeat = setInterval(() => {
      for (const r of clients) r.write(": heartbeat\n\n");
      publishPresence();
    }, HEARTBEAT_MS);
  };
  const stopTimers = () => {
    pollGen++;
    if (pollTimer) clearTimeout(pollTimer);
    if (heartbeat) clearInterval(heartbeat);
    pollTimer = heartbeat = null;
  };
  return {
    size: () => clients.size,
    open(res) {
      res.writeHead(200, { "Content-Type": "text/event-stream", Connection: "keep-alive" });
      res.write("retry: 3000\n\n");
      clients.add(res);
      startTimers();
      publishPresence();
      res.on("close", () => {
        clients.delete(res);
        if (!closed) publishPresence();
        if (clients.size === 0) stopTimers();
      });
    },
    fanOut,
    writeAll(frame) {
      for (const r of clients) r.write(frame);
    },
    stop() {
      closed = true;
      stopTimers();
    },
    sayBye() {
      for (const r of clients) r.end('event: bye\ndata: {"reason":"stopped"}\n\n');
      clients.clear();
    }
  };
}

// src/hub/routes/context.ts
var claudeMissingHttp = () => new HttpError(503, "claude not found on the PATH", "claude-missing");
function createHubContext(opts, fanOut) {
  const { provider, token } = opts;
  const log = opts.log ?? (() => {
  });
  const listLive = opts.bg?.listLive ?? (() => queryLiveSessions());
  const liveFailed = () => listLive.claudeMissing?.() ? claudeMissingHttp() : new HttpError(503, "could not list running sessions");
  const claude = opts.bg?.claude ?? resolveClaude;
  const requireClaude = () => {
    if (!claude()) throw claudeMissingHttp();
  };
  const isGit = opts.bg?.isGitFolder ?? isGitFolder;
  const bgPlatform = opts.bg?.platform ?? process.platform;
  const folders = async () => knownFolders(await listRegistrations(), await listLive(), opts.bg?.folderExists, isGit, bgPlatform);
  const typing = /* @__PURE__ */ new Set();
  const now = opts.now ?? Date.now;
  return { opts, provider, token, log, now, bgPlatform, listLive, liveFailed, requireClaude, isGit, folders, fanOut, typing };
}

// src/hub/routes/public.ts
function createPublicRoutes(ctx, pairing, port, peerCheck) {
  const { token } = ctx;
  return async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? "GET";
    if (p === "/api/health" && method === "GET") {
      const challenge = url.searchParams.get("challenge");
      if (challenge === null) return sendJson(res, 200, { ok: true, version: VERSION });
      if (!CHALLENGE_RE.test(challenge)) throw new HttpError(400, "invalid challenge");
      const proof = healthProof(token, challenge, port(), process.pid, VERSION);
      return sendJson(res, 200, { ok: true, version: VERSION, pid: process.pid, proof });
    }
    if (p === "/api/pair" && method === "POST") {
      const s = req.socket;
      const peer = await peerCheck({ remoteAddress: s.remoteAddress, remotePort: s.remotePort, localAddress: s.localAddress, localPort: s.localPort });
      if (peer === "refused") throw new HttpError(403, "forbidden");
      const body2 = await readJsonBody(req);
      const code2 = body2 && typeof body2 === "object" && !Array.isArray(body2) ? body2.code : void 0;
      if (typeof code2 !== "string" || !pairing.redeem(code2)) throw new HttpError(400, "invalid code");
      return sendJson(res, 200, { token });
    }
    return false;
  };
}

// src/hub/routes/windows.ts
var WINDOW_FRESH_MS = 15e4;
var MAX_WINDOWS = 20;
var WINDOW_ID_RE = /^[0-9a-f]{32}$/;
function createWindowRoutes(ctx, stream, pairing) {
  const { now } = ctx;
  const windows = /* @__PURE__ */ new Map();
  let focus = null;
  const liveWindows = () => {
    const t = now();
    for (const [id, at] of windows) if (t - at >= WINDOW_FRESH_MS) windows.delete(id);
    return windows.size;
  };
  const route = async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? "GET";
    if (p === "/api/stream" && method === "GET") {
      stream.open(res);
      return;
    }
    if (p === "/api/pair-code" && method === "POST") {
      const json = String(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json");
      const body2 = json ? await readJsonBody(req) : (req.resume(), null);
      const sid = body2 && typeof body2 === "object" && !Array.isArray(body2) ? body2.sessionId : void 0;
      if (liveWindows() > 0) {
        if (typeof sid === "string") {
          try {
            assertSessionId(sid);
            focus = { seq: (focus?.seq ?? 0) + 1, sessionId: sid };
            stream.writeAll("event: focus\ndata: {}\n\n");
          } catch {
          }
        }
        return sendJson(res, 200, { live: true });
      }
      return sendJson(res, 200, { code: pairing.issue() });
    }
    if (p === "/api/window" && method === "POST") {
      const body2 = await readJsonBody(req);
      const id = body2 && typeof body2 === "object" && !Array.isArray(body2) ? body2.id : void 0;
      if (typeof id !== "string" || !WINDOW_ID_RE.test(id)) throw new HttpError(400, "invalid window id");
      windows.delete(id);
      if (body2.closing !== true) {
        liveWindows();
        while (windows.size >= MAX_WINDOWS) windows.delete(windows.keys().next().value);
        windows.set(id, now());
      }
      return sendJson(res, 200, { focus });
    }
    return false;
  };
  return { route, liveWindows };
}

// src/hub/routes/folders.ts
import path25 from "node:path";

// src/hub/folderBrowse.ts
import fs26 from "node:fs/promises";
import os8 from "node:os";
import path23 from "node:path";
var MESSAGES = {
  invalid: "invalid folder path",
  outside: "folder outside the home folder",
  "not-found": "no such folder",
  denied: "permission denied"
};
var FolderError = class extends Error {
  constructor(code2) {
    super(MESSAGES[code2]);
    this.code = code2;
    this.name = "FolderError";
  }
  code;
};
var MAX_ENTRIES = 500;
var MAX_PATH = 4096;
function isInside(root, p) {
  const rel = path23.relative(root, p);
  return rel === "" || rel !== ".." && !rel.startsWith(".." + path23.sep) && !path23.isAbsolute(rel);
}
var errCode = (e) => e?.code;
async function realHome(home) {
  try {
    return { given: path23.resolve(home), real: await fs26.realpath(home) };
  } catch {
    throw new FolderError("not-found");
  }
}
async function assertAncestorInside(given, home) {
  let dir = path23.dirname(given);
  for (; ; ) {
    try {
      const real = await fs26.realpath(dir);
      if (!isInside(home.real, real)) throw new FolderError("outside");
      return;
    } catch (e) {
      if (e instanceof FolderError) throw e;
      const parent = path23.dirname(dir);
      if (parent === dir) return;
      dir = parent;
    }
  }
}
async function resolveIn(p, home) {
  if (typeof p !== "string" || !p || p.length > MAX_PATH || p.includes("\0") || !path23.isAbsolute(p)) throw new FolderError("invalid");
  const given = path23.resolve(p);
  if (!isInside(home.given, given) && !isInside(home.real, given)) throw new FolderError("outside");
  let real;
  try {
    real = await fs26.realpath(given);
  } catch (e) {
    if (errCode(e) === "EACCES" || errCode(e) === "EPERM") throw new FolderError("denied");
    if (errCode(e) === "ENOENT" || errCode(e) === "ENOTDIR") await assertAncestorInside(given, home);
    throw new FolderError("not-found");
  }
  if (!isInside(home.real, real)) throw new FolderError("outside");
  try {
    if (!(await fs26.stat(real)).isDirectory()) throw new FolderError("not-found");
  } catch (e) {
    if (e instanceof FolderError) throw e;
    throw new FolderError(errCode(e) === "EACCES" ? "denied" : "not-found");
  }
  return real;
}
async function resolveHomeFolder(p, home = os8.homedir()) {
  return resolveIn(p, await realHome(home));
}
var byName = (a, b) => {
  const x = a.name.toLowerCase();
  const y = b.name.toLowerCase();
  return x < y ? -1 : x > y ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
};
async function browseFolder(p, opts = {}) {
  const home = await realHome(opts.home ?? os8.homedir());
  const homeReal = home.real;
  const dir = p === void 0 ? homeReal : await resolveIn(p, home);
  let dirents;
  try {
    dirents = await fs26.readdir(dir, { withFileTypes: true });
  } catch (e) {
    throw new FolderError(errCode(e) === "EACCES" || errCode(e) === "EPERM" ? "denied" : "not-found");
  }
  const entries2 = [];
  for (const d of dirents) {
    if (!opts.hidden && d.name.startsWith(".")) continue;
    const full = path23.join(dir, d.name);
    if (d.isDirectory()) entries2.push({ name: d.name, path: full });
    else if (d.isSymbolicLink()) {
      try {
        const target = await fs26.realpath(full);
        if (isInside(homeReal, target) && (await fs26.stat(target)).isDirectory()) entries2.push({ name: d.name, path: full });
      } catch {
      }
    }
  }
  entries2.sort(byName);
  const limit = opts.limit ?? MAX_ENTRIES;
  return {
    path: dir,
    parent: dir === homeReal ? null : path23.dirname(dir),
    entries: entries2.slice(0, limit),
    truncated: entries2.length > limit
  };
}

// src/hub/search.ts
import fs27 from "node:fs/promises";

// src/shared/search.ts
var MIN_QUERY = 2;
var MAX_QUERY = 100;
function fold(s) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}
function snippet(text, q, width = 120) {
  const flat = text.replace(/\s+/g, " ").trim();
  const at = fold(flat).indexOf(fold(q.trim()));
  if (at < 0 || flat.length <= width) return flat.length <= width ? flat : `${flat.slice(0, width)}\u2026`;
  const start = Math.max(0, at - Math.floor((width - q.length) / 2));
  const end = Math.min(flat.length, start + width);
  return `${start > 0 ? "\u2026" : ""}${flat.slice(start, end)}${end < flat.length ? "\u2026" : ""}`;
}

// src/hub/search.ts
var MAX_HITS = 50;
var MAX_PER_SESSION = 5;
var SEARCH_CACHE_BYTES = 64 * 1024 * 1024;
var HIT_KINDS = /* @__PURE__ */ new Set(["user", "assistant", "agent", "toAgent"]);
var DOC_OVERHEAD = 120;
var SearchCache = class {
  constructor(maxBytes = SEARCH_CACHE_BYTES) {
    this.maxBytes = maxBytes;
  }
  maxBytes;
  entries = /* @__PURE__ */ new Map();
  // insertion order = least recently used first
  total = 0;
  get(sid, sig) {
    const e = this.entries.get(sid);
    if (!e) return void 0;
    if (e.sig !== sig) {
      this.delete(sid);
      return void 0;
    }
    this.entries.delete(sid);
    this.entries.set(sid, e);
    return e.docs;
  }
  set(sid, sig, docs) {
    this.delete(sid);
    const bytes = docs.reduce((n, d) => n + d.text.length * 4 + DOC_OVERHEAD, 0);
    if (bytes > this.maxBytes) return;
    this.entries.set(sid, { sig, docs, bytes });
    this.total += bytes;
    for (const [old, e] of this.entries) {
      if (this.total <= this.maxBytes) break;
      this.entries.delete(old);
      this.total -= e.bytes;
    }
  }
  delete(sid) {
    const e = this.entries.get(sid);
    if (!e) return;
    this.entries.delete(sid);
    this.total -= e.bytes;
  }
  /** Drop the conversations no longer in the list. */
  retain(sids) {
    for (const sid of [...this.entries.keys()]) if (!sids.has(sid)) this.delete(sid);
  }
  stats() {
    return { sessions: this.entries.size, bytes: this.total };
  }
};
var docOf = /* @__PURE__ */ new WeakMap();
function toDocs(events, remember2) {
  const docs = [];
  for (const e of events) {
    if (!HIT_KINDS.has(e.kind)) continue;
    const text = e.text;
    if (typeof text !== "string") continue;
    const known = remember2 ? docOf.get(e) : void 0;
    if (known && known.text === text && known.ts === e.ts) {
      docs.push(known);
      continue;
    }
    const d = { id: e.id, ts: e.ts, kind: e.kind, text };
    if (remember2) docOf.set(e, d);
    docs.push(d);
  }
  return docs;
}
async function endedSignature(sid) {
  const reg = await getRegistration(sid).catch(() => null);
  if (!reg || isActive(reg)) return null;
  try {
    const st = await fs27.stat(reg.transcriptPath);
    return [reg.transcriptPath, st.size, st.mtimeMs, trustedKeys(reg).join(",")].join("\0");
  } catch {
    return null;
  }
}
async function docsOf(provider, sid, cache2) {
  const sig = await endedSignature(sid);
  if (sig !== null) {
    const hit = cache2.get(sid, sig);
    if (hit) return hit;
  }
  const events = await provider.events(sid, { diffs: false });
  if (sig === null) return toDocs(events, true);
  const docs = toDocs(events, false);
  if (await endedSignature(sid) === sig) cache2.set(sid, sig, docs);
  return docs;
}
var defaultCache = new SearchCache();
async function searchAll(provider, q, cache2 = defaultCache) {
  const { connected } = await provider.listSessions();
  cache2.retain(new Set(connected.map((s) => s.sessionId)));
  const needle = fold(q.trim());
  const hits = [];
  for (const s of connected) {
    let docs;
    try {
      docs = await docsOf(provider, s.sessionId, cache2);
    } catch {
      continue;
    }
    let n = 0;
    for (let i = docs.length - 1; i >= 0 && n < MAX_PER_SESSION; i--) {
      const d = docs[i];
      if (!(d.folded ??= fold(d.text)).includes(needle)) continue;
      hits.push({ sessionId: s.sessionId, name: s.name, eventId: d.id, ts: d.ts, kind: d.kind, snippet: snippet(d.text, q) });
      n++;
    }
  }
  hits.sort((a, b) => a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0);
  return hits.slice(0, MAX_HITS);
}

// src/hub/suggestions.ts
import fs28 from "node:fs";
import fsp2 from "node:fs/promises";
import path24 from "node:path";
import readline from "node:readline";

// src/shared/quickReplies.ts
function normalizeReply(s) {
  return fold(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// src/hub/suggestions.ts
var SUGGEST_MIN_COUNT = 3;
var SUGGEST_WINDOW_MS = 30 * 864e5;
var SUGGEST_MAX_LENGTH = 80;
var SUGGEST_LIMIT = 10;
var SUGGEST_TTL_MS = 10 * 6e4;
var SUGGEST_MAX_BYTES = 8 * 1024 * 1024;
var SUGGEST_MAX_FILES = 200;
var MAX_LINE = 64 * 1024;
var QUEUED_DEDUP_MS2 = 30 * 6e4;
var APP_MARK = "[AI Chat Center message";
var APP_CLOSE = "[/AI Chat Center message]";
var AGENT_MESSAGE_PREFIX2 = "Another Claude session sent a message:";
var INTERRUPTED2 = "[Request interrupted by user";
var SYSTEM_TEXT = /<\/?(?:command-|local-command-|system-reminder|task-notification|bash-|pasted_content|teammate-message|agent-message)/;
var isRecord4 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function promptText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content) || content.length === 0) return null;
  const texts = [];
  for (const b of content) {
    if (!isRecord4(b) || b.type !== "text" || typeof b.text !== "string") return null;
    texts.push(b.text);
  }
  return texts.join("\n");
}
function typed(text) {
  const t = text.trim();
  if (!t || t.startsWith(INTERRUPTED2) || t.startsWith(AGENT_MESSAGE_PREFIX2)) return null;
  if (SYSTEM_TEXT.test(t) || t.includes(APP_MARK) || t.includes(APP_CLOSE)) return null;
  return t;
}
function userTexts(line, keys) {
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    return [];
  }
  if (!isRecord4(entry) || entry.isSidechain === true || entry.isMeta === true) return [];
  const ts = typeof entry.timestamp === "string" ? Date.parse(entry.timestamp) : NaN;
  if (!Number.isFinite(ts)) return [];
  if (entry.type === "attachment") {
    const a = entry.attachment;
    if (isRecord4(a) && a.type === "queued_command" && a.commandMode === "task-notification" && typeof a.prompt === "string" && a.prompt.includes(APP_MARK)) {
      return unwrapMessages(a.prompt, keys).map((m) => typed(m.text)).filter((t3) => t3 !== null).map((text) => ({ text, ts, queued: true }));
    }
    if (!isRecord4(a) || a.type !== "queued_command" || a.commandMode !== "prompt" || a.humanTurn !== true || a.isMeta === true) return [];
    const raw2 = promptText(a.prompt);
    const t2 = raw2 === null ? null : typed(raw2);
    return t2 ? [{ text: t2, ts, queued: true }] : [];
  }
  if (entry.type !== "user" || entry.isCompactSummary === true) return [];
  if (isRecord4(entry.origin) && entry.origin.kind === "peer") return [];
  const message = isRecord4(entry.message) ? entry.message : void 0;
  const raw = message ? promptText(message.content) : null;
  if (raw === null) return [];
  if (raw.includes(APP_MARK)) {
    return unwrapMessages(raw, keys).map((m) => typed(m.text)).filter((t2) => t2 !== null).map((text) => ({ text, ts }));
  }
  const t = typed(raw);
  return t ? [{ text: t, ts }] : [];
}
function candidate(text) {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat || flat.length > SUGGEST_MAX_LENGTH || flat.startsWith("/") || flat.startsWith("!")) return null;
  if (text.includes("[Attachment:")) return null;
  return normalizeReply(flat) ? flat : null;
}
async function safePath(src) {
  try {
    const real = await fsp2.realpath(src.path);
    const root = await fsp2.realpath(src.projects);
    if (path24.extname(real).toLowerCase() !== ".jsonl" || !isInside(root, real) || real === root) return null;
    return real;
  } catch {
    return null;
  }
}
async function scanFile(file, size, keys, since, maxBytes, tally) {
  const start = Math.max(0, size - maxBytes);
  const stream = fs28.createReadStream(file, { start, end: Math.max(start, size - 1), encoding: "utf8" });
  const lines2 = readline.createInterface({ input: stream, crlfDelay: Infinity });
  let first = start > 0;
  const queued = [];
  try {
    for await (const line of lines2) {
      if (first) {
        first = false;
        continue;
      }
      if (line.length > MAX_LINE || !line.includes('"user"') && !line.includes("queued_command")) continue;
      for (const u of userTexts(line, keys)) {
        if (u.ts < since) continue;
        const text = candidate(u.text);
        if (!text) continue;
        const norm2 = normalizeReply(text);
        if (u.queued) queued.push({ norm: norm2, at: u.ts });
        else {
          const i = queued.findIndex((q) => q.norm === norm2 && u.ts - q.at >= 0 && u.ts - q.at <= QUEUED_DEDUP_MS2);
          if (i >= 0) {
            queued.splice(i, 1);
            continue;
          }
        }
        const t = tally.get(norm2);
        if (!t) tally.set(norm2, { count: 1, text, last: u.ts });
        else {
          t.count++;
          if (u.ts >= t.last) {
            t.last = u.ts;
            t.text = text;
          }
        }
      }
    }
  } finally {
    lines2.close();
    stream.destroy();
  }
}
async function suggestReplies(sources, opts = {}) {
  const now = (opts.now ?? Date.now)();
  const since = now - SUGGEST_WINDOW_MS;
  const maxBytes = opts.maxBytes ?? SUGGEST_MAX_BYTES;
  const files = [];
  const seen = /* @__PURE__ */ new Set();
  for (const src of sources) {
    const file = await safePath(src);
    if (!file || seen.has(file)) continue;
    seen.add(file);
    try {
      const st = await fsp2.stat(file);
      if (!st.isFile() || st.mtimeMs < since) continue;
      files.push({ file, size: st.size, mtime: st.mtimeMs, keys: src.keys });
    } catch {
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  const tally = /* @__PURE__ */ new Map();
  for (const f of files.slice(0, opts.maxFiles ?? SUGGEST_MAX_FILES)) {
    if (f.size === 0) continue;
    try {
      await scanFile(f.file, f.size, f.keys, since, maxBytes, tally);
    } catch {
    }
  }
  return [...tally.values()].filter((t) => t.count >= SUGGEST_MIN_COUNT).sort((a, b) => b.count - a.count || b.last - a.last).slice(0, opts.limit ?? SUGGEST_LIMIT).map((t) => ({ text: t.text, count: t.count }));
}
function createSuggestionCache(scan, opts = {}) {
  const ttl = opts.ttlMs ?? SUGGEST_TTL_MS;
  const now = opts.now ?? Date.now;
  let kept;
  let running;
  return {
    get() {
      if (kept && now() - kept.at < ttl) return Promise.resolve(kept.value);
      if (!running) {
        running = scan().then((value) => {
          kept = { at: now(), value };
          return value;
        }).finally(() => {
          running = void 0;
        });
      }
      return running;
    }
  };
}

// src/hub/routes/folders.ts
function createFolderRoutes(ctx) {
  const { opts, provider, folders } = ctx;
  const suggestions = createSuggestionCache(
    async () => suggestReplies(
      (await listRegistrations()).filter((r) => !isRemoved(r)).map((r) => ({ path: r.transcriptPath, keys: trustedKeys(r), projects: path25.join(r.configDir ? path25.resolve(r.configDir) : claudeConfigDir(), "projects") }))
    )
  );
  return async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? "GET";
    if (p === "/api/folders" && method === "GET") return sendJson(res, 200, { folders: await folders() });
    if (p === "/api/folders/browse" && method === "GET") {
      const at = url.searchParams.get("path");
      try {
        return sendJson(res, 200, await browseFolder(at === null || at === "" ? void 0 : at, { home: opts.bg?.home, hidden: url.searchParams.get("hidden") === "1" }));
      } catch (e) {
        if (e instanceof FolderError) throw folderHttpError(e);
        throw e;
      }
    }
    if (p === "/api/search" && method === "GET") {
      const q = (url.searchParams.get("q") ?? "").trim();
      if (q.length < MIN_QUERY || q.length > MAX_QUERY) throw new HttpError(400, "invalid query");
      return sendJson(res, 200, { hits: await searchAll(provider, q) });
    }
    if (p === "/api/quick-replies/suggestions" && method === "GET") return sendJson(res, 200, { suggestions: await suggestions.get() });
    return false;
  };
}

// src/hub/routes/config.ts
import fs31 from "node:fs/promises";

// src/shared/windowSize.ts
var MIN_WINDOW_SIZE = { width: 480, height: 480 };
var MAX_WINDOW_SIZE = { width: 8192, height: 8192 };
var clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Math.round(n)));
var finite = (n) => typeof n === "number" && Number.isFinite(n);
function normalizeWindowSize(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const { width, height } = v;
  if (!finite(width) || !finite(height)) return null;
  return {
    width: clamp(width, MIN_WINDOW_SIZE.width, MAX_WINDOW_SIZE.width),
    height: clamp(height, MIN_WINDOW_SIZE.height, MAX_WINDOW_SIZE.height)
  };
}

// src/core/config.ts
var LANGS = ["en", "pt-BR"];
async function loadConfig() {
  const c = await readJson(paths().config);
  const language = LANGS.includes(c?.language) ? c.language : "en";
  const windowSize = normalizeWindowSize(c?.windowSize);
  return { language, answersFromApp: c?.answersFromApp === true, openWindow: c?.openWindow !== false, terminalMode: c?.terminalMode !== false, checkUpdates: c?.checkUpdates !== false, ...windowSize ? { windowSize } : {} };
}
async function saveConfig(patch) {
  const next = { ...await loadConfig(), ...patch };
  await writeJsonAtomic(paths().config, next);
  return next;
}

// src/shared/version.ts
function compareVersions(a, b) {
  const parse = (v) => /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(v.trim());
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return NaN;
  for (let i = 1; i <= 3; i++) {
    const d = Number(x[i]) - Number(y[i]);
    if (d !== 0) return Math.sign(d);
  }
  if (x[4] === y[4]) return 0;
  if (x[4] === void 0) return 1;
  if (y[4] === void 0) return -1;
  return x[4] < y[4] ? -1 : 1;
}

// src/shared/changelog.ts
function parseChangelog(text) {
  const out = [];
  let cur = null;
  const flush = () => {
    if (cur) out.push({ version: cur.version, body: cur.lines.join("\n").trim() });
  };
  for (const line of text.split(/\r?\n/)) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) {
      flush();
      cur = { version: h[1], lines: [] };
    } else if (cur) cur.lines.push(line);
  }
  flush();
  return out;
}

// src/hub/pluginOptions.ts
import fs30 from "node:fs/promises";
import path28 from "node:path";

// src/core/statuslineState.ts
import crypto11 from "node:crypto";
var mac2 = (secret, original) => crypto11.createHmac("sha256", secret).update(`statusline-v1|${JSON.stringify(original)}`).digest("hex");
async function readStatuslineState() {
  const d = await readJson(paths().statuslineFile);
  if (!d || typeof d !== "object" || !("original" in d)) return null;
  const o = d.original;
  const original = o && typeof o === "object" && !Array.isArray(o) ? o : null;
  let signed = false;
  if (typeof d.sig === "string") {
    const s = await loadSecret({ tries: 2, delayMs: 50 });
    if (s.ok) {
      const want = Buffer.from(mac2(s.secret, d.original));
      const got = Buffer.from(d.sig);
      signed = want.length === got.length && crypto11.timingSafeEqual(want, got);
    }
  }
  return { original, signed };
}

// src/hub/updateCheck/index.ts
import os9 from "node:os";
import path27 from "node:path";
import { spawn } from "node:child_process";

// src/hub/updateCheck/git.ts
import { spawn as nodeSpawn2 } from "node:child_process";
import fs29 from "node:fs/promises";
import path26 from "node:path";
var OUTPUT_CAP = 64 * 1024;
var CONFIG_TIMEOUT_MS = 5e3;
var NETWORK_COMMANDS = /* @__PURE__ */ new Set(["fetch", "ls-remote", "pull", "clone", "push"]);
var REPO_ENV = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_COMMON_DIR", "GIT_NAMESPACE", "GIT_PREFIX"];
var BATCH_SSH = "ssh -o BatchMode=yes -o ConnectTimeout=15";
function isSafeRefName(s) {
  return typeof s === "string" && /^[A-Za-z0-9._/-]+$/.test(s) && !s.includes("..") && !s.startsWith("-") && !s.startsWith("/") && !s.endsWith("/") && !s.includes("//") && !s.endsWith(".lock");
}
function isCommitHash(s) {
  return typeof s === "string" && /^[0-9a-f]{40,64}$/.test(s);
}
function isPlainVersion(s) {
  return typeof s === "string" && /^\d+\.\d+\.\d+$/.test(s);
}
function repoRelativePath(top, target) {
  const rel = path26.relative(top, target);
  if (path26.isAbsolute(rel) || rel === ".." || rel.startsWith(`..${path26.sep}`)) return null;
  const posix = rel.split(path26.sep).join("/");
  if (posix.split("/").some((seg) => seg === "..") || posix.includes("\0")) return null;
  return posix;
}
function stripUserInfo(text) {
  return text.replace(/([a-z][a-z0-9+.-]*:\/\/)[^/\s]*@/gi, "$1");
}
function emptyHooksDir() {
  return path26.join(paths().home, "git-no-hooks");
}
function failingAskpass(platform) {
  return platform === "win32" ? path26.join(paths().home, "git-askpass-fail.cmd") : "/bin/false";
}
function gitEnv(base, platform, batchSsh) {
  const env = { ...base };
  delete env.SSH_ASKPASS;
  for (const k of REPO_ENV) delete env[k];
  env.GIT_TERMINAL_PROMPT = "0";
  env.GIT_ASKPASS = failingAskpass(platform);
  env.SSH_ASKPASS_REQUIRE = "never";
  env.GCM_INTERACTIVE = "never";
  env.GIT_MERGE_AUTOEDIT = "no";
  env.LC_ALL = "C";
  if (batchSsh) env.GIT_SSH_COMMAND = BATCH_SSH;
  return env;
}
function envHasSshCommand(env) {
  return Boolean(env.GIT_SSH_COMMAND || env.GIT_SSH);
}
function gitConfigArgs(hooksDir) {
  return ["-c", `core.hooksPath=${hooksDir}`, "-c", "gc.auto=0", "-c", "maintenance.auto=false", "-c", "fetch.recurseSubmodules=false"];
}
function subcommand(args) {
  return args.find((a) => !a.startsWith("-"));
}
function defaultKillGroup(platform, spawn3) {
  return (pid) => {
    try {
      if (platform === "win32") {
        const k = spawn3("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true, shell: false });
        k.on("error", () => {
        });
      } else {
        process.kill(-pid, "SIGKILL");
      }
    } catch {
    }
  };
}
async function defaultPrepare(platform) {
  const dir = emptyHooksDir();
  await fs29.mkdir(dir, { recursive: true, mode: DIR_MODE });
  if (platform === "win32") {
    const askpass = failingAskpass(platform);
    await fs29.writeFile(askpass, "@exit /b 1\r\n", { flag: "wx" }).catch((e) => {
      if (e.code !== "EEXIST") throw e;
    });
  }
  return dir;
}
function spawnGit(args, opts, spawn3, killGroup) {
  return new Promise((resolve2) => {
    let settled = false;
    let timer;
    const done = (r) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve2(r);
    };
    let child;
    try {
      child = spawn3("git", args, {
        cwd: opts.cwd,
        env: opts.env,
        shell: false,
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
        windowsHide: true
      });
    } catch {
      done({ error: "missing" });
      return;
    }
    const out = { stdout: "", stderr: "" };
    const collect = (key) => (chunk) => {
      if (out[key].length >= OUTPUT_CAP) return;
      out[key] = (out[key] + chunk.toString()).slice(0, OUTPUT_CAP);
    };
    child.stdout?.on("data", collect("stdout"));
    child.stderr?.on("data", collect("stderr"));
    timer = setTimeout(() => {
      if (child.pid !== void 0) killGroup(child.pid);
      else child.kill("SIGKILL");
      done({ error: "timeout" });
    }, opts.timeoutMs);
    child.on("error", () => done({ error: "missing" }));
    child.on("close", (code2) => done({ code: code2 ?? -1, stdout: out.stdout, stderr: out.stderr }));
  });
}
function makeRunGit(deps = {}) {
  const platform = deps.platform ?? process.platform;
  const spawn3 = deps.spawn ?? nodeSpawn2;
  const killGroup = deps.killGroup ?? defaultKillGroup(platform, spawn3);
  const prepare = deps.prepare ?? (() => defaultPrepare(platform));
  return async (args, opts) => {
    let hooksDir;
    try {
      hooksDir = await prepare();
    } catch {
      return { error: "missing" };
    }
    const base = deps.env ? deps.env() : process.env;
    let batchSsh = false;
    if (NETWORK_COMMANDS.has(subcommand(args) ?? "") && !envHasSshCommand(base)) {
      const r = await spawnGit(
        [...gitConfigArgs(hooksDir), "config", "--get", "core.sshCommand"],
        { cwd: opts.cwd, timeoutMs: CONFIG_TIMEOUT_MS, env: gitEnv(base, platform, false) },
        spawn3,
        killGroup
      );
      if ("error" in r && r.error === "missing") return r;
      batchSsh = !("code" in r && r.code === 0 && r.stdout.trim() !== "");
    }
    return spawnGit([...gitConfigArgs(hooksDir), ...args], { cwd: opts.cwd, timeoutMs: opts.timeoutMs, env: gitEnv(base, platform, batchSsh) }, spawn3, killGroup);
  };
}
var runGit = makeRunGit();

// src/hub/updateCheck/index.ts
var HOUR = 36e5;
var DAY = 24 * HOUR;
var CHECK_INTERVAL_MS = DAY;
var FIRST_TICK_MS = 6e4;
var MAX_TICK_MS = HOUR;
var BACKOFF_AFTER = 3;
var MAX_BACKOFF_MS = 7 * DAY;
var CLOCK_SLACK_MS = 5 * 6e4;
var VERSION_RE = /^\d+\.\d+\.\d+$/;
var isPlainVersion2 = (v) => typeof v === "string" && VERSION_RE.test(v);
function intervalAfter(failures) {
  if (!(failures >= BACKOFF_AFTER)) return CHECK_INTERVAL_MS;
  return Math.min(CHECK_INTERVAL_MS * 2 ** (failures - BACKOFF_AFTER + 1), MAX_BACKOFF_MS);
}
function updateCheckOffByEnv(env = process.env) {
  const v = env.AI_CHAT_CENTER_NO_UPDATE_CHECK?.trim().toLowerCase();
  return v !== void 0 && v !== "" && v !== "0" && v !== "false";
}
function forLog(msg, home = os9.homedir()) {
  let s = stripUserInfo(msg);
  if (home && home !== "/") s = s.split(home).join("~");
  s = s.replace(/\s+/g, " ").trim();
  return s.length > 500 ? `${s.slice(0, 499)}\u2026` : s;
}
function validCache(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const c = raw;
  if (typeof c.checkedAt !== "number" || !Number.isFinite(c.checkedAt)) return null;
  if (c.kind !== "marketplace" && c.kind !== "folder") return null;
  if (!isPlainVersion2(c.current)) return null;
  const failures = typeof c.failures === "number" && Number.isInteger(c.failures) && c.failures > 0 ? c.failures : void 0;
  return {
    checkedAt: c.checkedAt,
    kind: c.kind,
    current: c.current,
    ...isPlainVersion2(c.latest) ? { latest: c.latest } : {},
    ...failures ? { failures } : {}
  };
}
async function defaultEnabled() {
  if (updateCheckOffByEnv()) return false;
  return (await loadConfig()).checkUpdates;
}
var cacheFile = () => path27.join(paths().home, "update-check.json");
function createUpdateChecker(deps) {
  const version = deps.version ?? VERSION;
  const now = deps.now ?? Date.now;
  const home = deps.home ?? os9.homedir();
  const enabled = deps.enabled ?? defaultEnabled;
  const readCache = deps.readCache ?? (() => readJson(cacheFile()));
  const writeCache = deps.writeCache ?? ((c) => writeJsonAtomic(cacheFile(), c));
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms).unref());
  const clearTimer = deps.clearTimer ?? ((t) => clearTimeout(t));
  const log = (msg) => deps.log(`update check: ${forLog(msg, home)}`);
  let install;
  const getInstall = () => {
    if (install === void 0) {
      try {
        install = deps.install();
      } catch (e) {
        log(`the install could not be read: ${e.message}`);
        install = null;
      }
    }
    return install;
  };
  const readCurrent = () => {
    const i = getInstall();
    let disk;
    try {
      disk = i ? deps.installedVersion(i) : void 0;
    } catch {
      disk = void 0;
    }
    return isPlainVersion2(disk) && compareVersions(disk, version) > 0 ? disk : version;
  };
  let cache2 = null;
  let current = version;
  let on = false;
  let stopped = false;
  let timer = null;
  let running = null;
  let lastAnswer = "null";
  const listeners = /* @__PURE__ */ new Set();
  const newVersion = () => {
    const i = getInstall();
    if (!on || !i || !cache2?.latest || cache2.kind !== i.kind) return void 0;
    return compareVersions(cache2.latest, current) > 0 ? { version: cache2.latest, kind: i.kind } : void 0;
  };
  const emitIfChanged = () => {
    const answer = JSON.stringify(newVersion() ?? null);
    if (answer === lastAnswer) return;
    lastAnswer = answer;
    for (const fn of listeners) {
      try {
        fn();
      } catch (e) {
        log(`a listener failed: ${e.message}`);
      }
    }
  };
  const readEnabled = async () => {
    try {
      return await enabled();
    } catch {
      return true;
    }
  };
  const due = (i, t) => {
    if (!cache2 || cache2.kind !== i.kind) return true;
    if (cache2.checkedAt > t + CLOCK_SLACK_MS) return true;
    return t - cache2.checkedAt >= intervalAfter(cache2.failures ?? 0);
  };
  const check = async (i) => {
    let r;
    try {
      r = i.kind === "marketplace" ? await deps.checkMarketplace(i) : await deps.checkFolder(i, (line) => log(line));
    } catch (e) {
      r = { ok: false, error: e.message };
    }
    const at = now();
    const same2 = cache2 && cache2.kind === i.kind ? cache2 : null;
    if (r && r.ok === true && isPlainVersion2(r.latest)) {
      cache2 = { checkedAt: at, kind: i.kind, current, latest: r.latest };
    } else {
      const error = r && r.ok === true ? `not a version: ${String(r.latest).slice(0, 40)}` : String(r?.error ?? "no answer");
      const failures = (same2?.failures ?? 0) + 1;
      cache2 = { checkedAt: at, kind: i.kind, current, ...same2?.latest ? { latest: same2.latest } : {}, failures };
      log(`${i.kind} check failed (${failures} in a row): ${error}`);
    }
    try {
      await writeCache(cache2);
    } catch (e) {
      log(`the result could not be saved: ${e.message}`);
    }
  };
  const schedule = (ms) => {
    if (stopped) return;
    if (timer !== null) clearTimer(timer);
    timer = setTimer(() => {
      timer = null;
      void tick();
    }, ms);
  };
  const nextDelay = () => {
    const i = getInstall();
    if (!on || !i || !cache2 || cache2.kind !== i.kind) return MAX_TICK_MS;
    const left = cache2.checkedAt + intervalAfter(cache2.failures ?? 0) - now();
    return Math.min(MAX_TICK_MS, Math.max(FIRST_TICK_MS, left));
  };
  const tickOnce = async () => {
    on = await readEnabled();
    if (!on) return;
    const i = getInstall();
    if (!i) return;
    current = readCurrent();
    if (due(i, now())) await check(i);
  };
  const tick = () => {
    if (running) return running;
    running = (async () => {
      try {
        await tickOnce();
      } catch (e) {
        log(`the tick failed: ${e.message}`);
      } finally {
        emitIfChanged();
        running = null;
        schedule(nextDelay());
      }
    })();
    return running;
  };
  return {
    async start() {
      const i = getInstall();
      if (!i) {
        log("the hub does not run from an installed plugin: nothing is checked");
        return;
      }
      log(i.kind === "folder" ? "the hub runs from a plugin folder (git)" : "the hub runs from a GitHub install");
      try {
        cache2 = validCache(await readCache());
      } catch {
        cache2 = null;
      }
      on = await readEnabled();
      current = on ? readCurrent() : version;
      emitIfChanged();
      schedule(FIRST_TICK_MS);
    },
    stop() {
      stopped = true;
      if (timer !== null) clearTimer(timer);
      timer = null;
      listeners.clear();
    },
    newVersion,
    current: () => current,
    install: getInstall,
    refresh() {
      current = readCurrent();
      emitIfChanged();
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    tick
  };
}
function startHubSwap(install, log, spawnFn = spawn) {
  try {
    const hookPath = path27.join(install.root, "dist", "hook.mjs");
    const child = spawnFn(process.execPath, [hookPath, "hub-upgrade"], { detached: true, stdio: "ignore", windowsHide: true, cwd: os9.homedir() });
    child.on("error", (e) => log(`hub swap after the folder update: the helper could not start: ${e.message}`));
    child.unref();
  } catch (e) {
    log(`hub swap after the folder update: the helper could not start: ${e.message}`);
  }
}

// src/hub/pluginOptions.ts
async function usageState(deps = {}) {
  const file = deps.settingsFile ?? path28.join(claudeConfigDir(), "settings.json");
  let settings;
  try {
    settings = JSON.parse(await fs30.readFile(file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return "off";
    return "unknown";
  }
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return "unknown";
  if (!isWrapperStatusLine(settings.statusLine)) return "off";
  let state;
  try {
    state = await (deps.readState ?? readStatuslineState)();
  } catch {
    return "unknown";
  }
  return state?.signed ? "on" : "unknown";
}
async function pluginOptions(c, deps = {}) {
  const updatesLocked = updateCheckOffByEnv(deps.env ?? process.env);
  return {
    answers: c.answersFromApp,
    window: c.openWindow,
    terminal: c.terminalMode,
    usage: await usageState(deps),
    updates: c.checkUpdates && !updatesLocked,
    updatesLocked
  };
}

// src/hub/routes/config.ts
var LANGS2 = ["en", "pt-BR"];
var SETTERS = {
  language: (v) => LANGS2.includes(v),
  openWindow: (v) => typeof v === "boolean",
  checkUpdates: (v) => typeof v === "boolean"
};
function parseConfigPatch(body2) {
  if (!body2 || typeof body2 !== "object" || Array.isArray(body2)) throw new HttpError(400, "invalid settings", "config-invalid");
  const keys = Object.keys(body2);
  if (keys.length === 0) throw new HttpError(400, "invalid settings", "config-invalid");
  const patch = {};
  for (const k of keys) {
    if (!Object.prototype.hasOwnProperty.call(SETTERS, k)) throw new HttpError(400, "this setting cannot be changed by the app", "config-not-allowed");
    const v = body2[k];
    if (!SETTERS[k](v)) throw new HttpError(400, `invalid ${k}`, "config-invalid");
    patch[k] = v;
  }
  return patch;
}
function createConfigRoutes(ctx) {
  const { opts, log, bgPlatform } = ctx;
  const view = async () => {
    const c = await loadConfig();
    return { ...c, terminal: c.terminalMode && bgPlatform !== "win32", platform: bgPlatform, plugin: await pluginOptions(c, opts.pluginOptions) };
  };
  let writes = Promise.resolve();
  const serialized = (fn) => {
    const run2 = writes.then(fn, fn);
    writes = run2.catch(() => {
    });
    return run2;
  };
  return async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? "GET";
    if (p === "/api/changelog" && method === "GET") {
      if (!opts.changelogFile) return sendJson(res, 200, []);
      let text;
      try {
        text = await fs31.readFile(opts.changelogFile, "utf8");
      } catch (e) {
        if (e.code === "ENOENT") return sendJson(res, 200, []);
        log(`reading the changelog failed: ${e.code ?? "error"}`);
        throw new HttpError(500, "could not read the changelog", "changelog-unreadable");
      }
      return sendJson(res, 200, parseChangelog(text));
    }
    if (p === "/api/config" && method === "GET") return sendJson(res, 200, await view());
    if (p === "/api/config" && method === "PUT") {
      const patch = parseConfigPatch(await readJsonBody(req));
      if ("checkUpdates" in patch && updateCheckOffByEnv(opts.pluginOptions?.env ?? process.env)) {
        throw new HttpError(409, "the update check is off by AI_CHAT_CENTER_NO_UPDATE_CHECK", "updates-locked");
      }
      await serialized(() => saveConfig(patch));
      return sendJson(res, 200, await view());
    }
    if (p === "/api/window-size" && method === "PUT") {
      const windowSize = normalizeWindowSize(await readJsonBody(req));
      if (!windowSize) throw new HttpError(400, "invalid window size");
      await serialized(() => saveConfig({ windowSize }));
      return sendJson(res, 200, { windowSize });
    }
    return false;
  };
}

// src/hub/terminal.ts
import { spawn as nodeSpawn4, execFile as execFile2 } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import fs32 from "node:fs";
import { promises as fsp3 } from "node:fs";
import os11 from "node:os";
import path29 from "node:path";

// src/hub/terminalScreen.ts
var import_headless = __toESM(require_xterm_headless(), 1);
var import_addon_unicode11 = __toESM(require_addon_unicode11(), 1);
var AGENT_VIEW_RE = /enter to return.{0,12}space to reply/i;
var FOOTER_ROWS = 4;
var TRACKED = [1, 1e3, 1002, 1003, 1004, 1006, 2004];
var MASK = "\u2022";
var MIN_PIECE = 8;
var RESET = "\x1B[0m";
var piecesCache = /* @__PURE__ */ new WeakMap();
function piecesOf(secrets) {
  let set = piecesCache.get(secrets);
  if (!set) {
    set = /* @__PURE__ */ new Set();
    for (const s of secrets) for (let i = 0; s && i + MIN_PIECE <= s.length; i++) set.add(s.slice(i, i + MIN_PIECE));
    piecesCache.set(secrets, set);
  }
  return set;
}
function maskRow(row, next, prev, secrets) {
  const m = new Array(row.length).fill(false);
  const mark = (a, b) => {
    for (let i = Math.max(0, a); i < Math.min(b, row.length); i++) m[i] = true;
  };
  const indent = row.length - row.trimStart().length;
  const pieces = piecesOf(secrets);
  for (let i = 0; i + MIN_PIECE <= row.length; i++) {
    const w = row.slice(i, i + MIN_PIECE);
    if (pieces.has(w)) mark(i, i + MIN_PIECE);
  }
  for (const [a, b] of secretShapeRanges(row)) mark(a, b);
  if (next !== void 0) {
    const head = cutLinkHead(row, next, next.length - next.trimStart().length);
    const end = row.trimEnd().length;
    if (head > 0) mark(end - head, end);
  }
  if (prev !== void 0) {
    const pt = prev.trimEnd();
    for (const s of pt.length >= MIN_PIECE && pieces.has(pt.slice(-MIN_PIECE)) ? secrets : []) {
      for (let k = (s?.length ?? 0) - 1; k >= MIN_PIECE; k--) {
        if (pt.endsWith(s.slice(0, k))) {
          if (row.startsWith(s.slice(k), indent)) mark(indent, indent + s.length - k);
          break;
        }
      }
    }
    const rest = cutLinkRest(pt, row, indent);
    if (rest > 0) mark(indent, indent + rest);
  }
  return m;
}
function colour(mode, c) {
  const rgb = mode === "fg" ? c.isFgRGB() : c.isBgRGB();
  const pal = mode === "fg" ? c.isFgPalette() : c.isBgPalette();
  if (!rgb && !pal) return null;
  const v = mode === "fg" ? c.getFgColor() : c.getBgColor();
  const base = mode === "fg" ? 38 : 48;
  return rgb ? `${base};2;${v >> 16 & 255};${v >> 8 & 255};${v & 255}` : `${base};5;${v}`;
}
function sgrOf(c) {
  const p = ["0"];
  if (c.isBold()) p.push("1");
  if (c.isDim()) p.push("2");
  if (c.isItalic()) p.push("3");
  if (c.isUnderline()) p.push("4");
  if (c.isInverse()) p.push("7");
  if (c.isStrikethrough()) p.push("9");
  const fg = colour("fg", c);
  const bg = colour("bg", c);
  if (fg) p.push(fg);
  if (bg) p.push(bg);
  return `\x1B[${p.join(";")}m`;
}
var TerminalMirror = class {
  constructor(cols, rows, secrets) {
    this.secrets = secrets;
    this.term = new import_headless.default.Terminal({ cols, rows, scrollback: 0, allowProposedApi: true, logLevel: "off" });
    this.term.loadAddon(new import_addon_unicode11.default.Unicode11Addon());
    this.term.unicode.activeVersion = "11";
    for (const final of ["h", "l"]) {
      this.term.parser.registerCsiHandler({ prefix: "?", final }, (params) => {
        for (const p of params) {
          const n = Array.isArray(p) ? p[0] : p;
          if (typeof n === "number") this.priv.set(n, final === "h");
        }
        return false;
      });
    }
  }
  secrets;
  term;
  sentRows = [];
  /**
   * The size changed since the last frame: the next one clears the screen first. Sending every row is not
   * enough: a taller view (another tab) would keep the rows below the new height.
   */
  clearNext = false;
  sentModes = /* @__PURE__ */ new Map();
  sentCursor = "";
  priv = /* @__PURE__ */ new Map();
  write(data) {
    return new Promise((resolve2) => this.term.write(data, resolve2));
  }
  resize(cols, rows) {
    this.term.resize(cols, rows);
    this.sentRows = [];
    this.clearNext = true;
  }
  cursor() {
    const b = this.term.buffer.active;
    return { x: b.cursorX, y: b.cursorY };
  }
  modes() {
    const m = this.term.modes;
    return {
      mouse: m.mouseTrackingMode,
      sgrMouse: this.priv.get(1006) === true,
      focus: m.sendFocusMode,
      bracketedPaste: m.bracketedPasteMode,
      appCursor: m.applicationCursorKeysMode,
      cursorVisible: this.priv.get(25) !== false
    };
  }
  /** The visible text, unmasked: only for the hub's own checks, never sent. */
  text() {
    const b = this.term.buffer.active;
    const out = [];
    for (let y = 0; y < this.term.rows; y++) out.push(b.getLine(b.baseY + y)?.translateToString(true) ?? "");
    return out;
  }
  /** The visible rows as text, unmasked: only for the hub's own checks (the mode switch), never sent. */
  visibleRows() {
    return this.text();
  }
  /** The text of the cursor's row, unmasked: only for the hub's own checks, never sent. */
  promptLine() {
    const b = this.term.buffer.active;
    return b.getLine(b.baseY + b.cursorY)?.translateToString(true) ?? "";
  }
  isAgentView() {
    const rows = this.text();
    let last = rows.length - 1;
    while (last >= 0 && rows[last].trim() === "") last--;
    if (last < 0) return false;
    const bottom = rows.slice(Math.max(0, last - FOOTER_ROWS + 1), last + 1).join(" ").replace(/\s+/g, " ");
    return AGENT_VIEW_RE.test(bottom);
  }
  /** The rows as cells, with the mask applied on the lines the terminal wrapped joined back. */
  rows() {
    const b = this.term.buffer.active;
    const rows = [];
    let cell;
    for (let y = 0; y < this.term.rows; y++) {
      const line = b.getLine(b.baseY + y);
      const cells = [];
      const map = [];
      let text = "";
      for (let x = 0; line && x < this.term.cols; x++) {
        cell = line.getCell(x, cell);
        if (!cell) break;
        const w = cell.getWidth();
        if (w === 0) continue;
        const ch = cell.getChars() || " ";
        cells.push({ ch, w, sgr: sgrOf(cell) });
        for (let k = 0; k < ch.length; k++) map.push(cells.length - 1);
        text += ch;
      }
      rows.push({ cells, map, text, wrapped: Boolean(line?.isWrapped) && y > 0 });
    }
    const groups = [];
    rows.forEach((r, y) => r.wrapped && groups.length > 0 ? groups[groups.length - 1].push(y) : groups.push([y]));
    const texts = groups.map((g) => g.map((y) => rows[y].text).join(""));
    const secrets = this.secrets();
    const runs = cutLinkRuns(texts);
    groups.forEach((g, i) => {
      const mask = maskRow(texts[i], texts[i + 1], texts[i - 1], secrets);
      for (const [a, b2] of runs.get(i) ?? []) for (let k = a; k < b2 && k < mask.length; k++) mask[k] = true;
      let at = 0;
      for (const y of g) {
        const r = rows[y];
        for (let k = 0; k < r.text.length; k++) {
          if (mask[at + k]) {
            const c = r.cells[r.map[k]];
            c.ch = MASK.repeat(c.w);
          }
        }
        at += r.text.length;
      }
    });
    return rows.map((r) => r.cells);
  }
  serialize(cells) {
    let end = cells.length;
    while (end > 0 && cells[end - 1].ch === " " && cells[end - 1].sgr === RESET) end--;
    let out = "";
    let cur = "";
    for (let i = 0; i < end; i++) {
      const c = cells[i];
      if (c.sgr !== cur) {
        out += c.sgr;
        cur = c.sgr;
      }
      out += c.ch;
    }
    return out;
  }
  /** The next frame: every row when `full` (a new client), else what changed since the last one; null if nothing. */
  frame(full) {
    const rows = this.rows().map((r) => this.serialize(r));
    const clear = full || this.clearNext;
    this.clearNext = false;
    let out = clear ? `${RESET}\x1B[2J` : "";
    let changed = clear;
    for (const n of TRACKED) {
      const on = this.priv.get(n) === true;
      if (full ? on : on !== (this.sentModes.get(n) ?? false)) {
        out += `\x1B[?${n}${on ? "h" : "l"}`;
        changed = true;
      }
      this.sentModes.set(n, on);
    }
    rows.forEach((r, y2) => {
      if (!full && this.sentRows[y2] === r) return;
      out += `\x1B[${y2 + 1};1H${r}${RESET}\x1B[K`;
      changed = true;
    });
    this.sentRows = rows;
    const { x, y } = this.cursor();
    const cursor = `\x1B[${y + 1};${x + 1}H\x1B[?25${this.priv.get(25) === false ? "l" : "h"}`;
    if (!changed && cursor === this.sentCursor) return null;
    this.sentCursor = cursor;
    return out + cursor;
  }
  /**
   * The first frame after a reopen, for views that drew the older attach: every tracked mode off (this new mirror
   * never saw the old attach turn mouse or focus on, so frame() would not turn them off), then a full repaint.
   */
  resetFrame() {
    return TRACKED.map((n) => `\x1B[?${n}l`).join("") + (this.frame(true) ?? "");
  }
  dispose() {
    this.term.dispose();
  }
};

// src/hub/modeSwitch.ts
var import_headless2 = __toESM(require_xterm_headless(), 1);
var import_addon_unicode112 = __toESM(require_addon_unicode11(), 1);
import { spawn as nodeSpawn3 } from "node:child_process";
import os10 from "node:os";
var SHIFT_TAB = "\x1B[Z";
var FOOTER_RE = /(?:⏸|⏵⏵)\s*(manual mode|accept edits|plan mode|auto mode|bypass permissions|don['’]t ask) on\b/;
var LABELS = {
  "manual mode": "default",
  "accept edits": "acceptEdits",
  "plan mode": "plan",
  "auto mode": "auto",
  "bypass permissions": "bypassPermissions",
  "don't ask": "dontAsk",
  "don\u2019t ask": "dontAsk"
};
var RULE_RE = /^─{8,}/;
var PROMPT_RE = /^❯(?:[  ]|$)/;
var MENU_CURSOR_RE = /^\s+❯[  ]/;
var MENU_ROWS = 15;
function readModeScreen(rows) {
  let p = -1;
  for (let i = rows.length - 1; i >= 1; i--) {
    if (PROMPT_RE.test(rows[i]) && RULE_RE.test(rows[i - 1])) {
      p = i;
      break;
    }
  }
  if (p < 0) return { prompt: false, mode: null };
  let bottom = -1;
  for (let j = p + 1; j < Math.min(rows.length, p + 12); j++) {
    if (RULE_RE.test(rows[j])) {
      bottom = j;
      break;
    }
  }
  if (bottom < 0) return { prompt: false, mode: null };
  const near = [...rows.slice(Math.max(0, p - 1 - MENU_ROWS), p - 1), ...rows.slice(bottom + 1)];
  const menu = near.some((r) => MENU_CURSOR_RE.test(r));
  let mode = null;
  for (const r of rows.slice(bottom + 1)) {
    const m = FOOTER_RE.exec(r);
    if (m) {
      mode = LABELS[m[1]] ?? null;
      break;
    }
  }
  return { prompt: !menu, mode };
}
var realSleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function switchMode(screen, target, o = {}) {
  const sleep3 = o.sleep ?? realSleep;
  const pollMs = o.pollMs ?? 100;
  const timeoutMs = o.timeoutMs ?? 2e3;
  const maxPresses = o.maxPresses ?? 6;
  const first = readModeScreen(await screen.rows());
  if (!first.prompt) return { outcome: "not-at-prompt", mode: first.mode, presses: 0 };
  if (!first.mode) return { outcome: "not-confirmed", mode: null, presses: 0 };
  if (first.mode === target) return { outcome: "already", mode: first.mode, presses: 0 };
  if (first.mode === "dontAsk") return { outcome: "unavailable", mode: first.mode, presses: 0 };
  let current = first.mode;
  const seen = /* @__PURE__ */ new Set([current]);
  let presses = 0;
  for (; ; ) {
    if (presses >= maxPresses) return { outcome: "not-confirmed", mode: current, presses };
    await screen.shiftTab();
    presses++;
    let next = null;
    let last = { prompt: false, mode: null };
    for (let waited = 0; ; waited += pollMs) {
      last = readModeScreen(await screen.rows());
      if (last.mode && last.mode !== current) {
        next = last;
        break;
      }
      if (waited >= timeoutMs) break;
      await sleep3(pollMs);
    }
    if (!next) return { outcome: "not-confirmed", mode: last.mode ?? current, presses };
    current = next.mode;
    if (current === target) return { outcome: "switched", mode: current, presses };
    if (!next.prompt) return { outcome: "not-at-prompt", mode: current, presses };
    if (seen.has(current)) return { outcome: "unavailable", mode: current, presses };
    seen.add(current);
  }
}
async function openAttachScreen(id, deps = {}) {
  const platform = deps.platform ?? process.platform;
  if (platform === "win32") throw new CommandUnsupportedError();
  const cmd = attachCommand(id, platform, deps);
  const spawn3 = deps.spawn ?? nodeSpawn3;
  const cols = 120;
  const rows = 40;
  const term = new import_headless2.default.Terminal({ cols, rows, scrollback: 0, allowProposedApi: true, logLevel: "off" });
  term.loadAddon(new import_addon_unicode112.default.Unicode11Addon());
  term.unicode.activeVersion = "11";
  const child = spawn3(cmd.file, cmd.args, {
    cwd: os10.homedir(),
    env: { ...cleanEnv(deps.env ?? process.env), TERM: "xterm-256color", COLUMNS: String(cols), LINES: String(rows) },
    stdio: ["pipe", "pipe", "pipe"]
  });
  let exited = false;
  let pending = Promise.resolve();
  let seen = "";
  const closed = new Promise((resolve2) => {
    child.on("error", () => {
      exited = true;
      resolve2();
    });
    child.on("close", () => {
      exited = true;
      resolve2();
    });
  });
  child.stdout?.on("data", (d) => {
    seen = (seen + String(d)).slice(-4096);
    pending = pending.then(() => new Promise((r) => term.write(typeof d === "string" ? d : new Uint8Array(d), r)));
  });
  child.stderr?.resume();
  const close = () => {
    if (!exited) child.kill();
    term.dispose();
  };
  try {
    await new Promise((resolve2, reject) => {
      const timer = setTimeout(() => reject(new Error("the session prompt did not show")), deps.promptTimeoutMs ?? 1e4);
      const tick = setInterval(() => {
        if (seen.includes("\u276F")) {
          clearTimeout(timer);
          clearInterval(tick);
          resolve2();
        }
      }, 50);
      void closed.then(() => {
        clearTimeout(timer);
        clearInterval(tick);
        reject(new Error("claude attach ended"));
      });
    });
    await realSleep(deps.settleMs ?? 1e3);
  } catch (e) {
    close();
    throw e;
  }
  const screen = {
    rows: async () => {
      if (exited) return [];
      await pending;
      const b = term.buffer.active;
      const out = [];
      for (let y = 0; y < term.rows; y++) out.push(b.getLine(b.baseY + y)?.translateToString(true) ?? "");
      return out;
    },
    shiftTab: () => {
      if (!exited) child.stdin?.write(SHIFT_TAB);
    }
  };
  return { screen, close };
}
function modeAnswer(r) {
  if ((r.outcome === "switched" || r.outcome === "already") && r.mode) return { status: 200, body: { ok: true, mode: r.mode } };
  if (r.outcome === "unavailable") return { status: 409, body: { error: "that mode is not available in this session", code: "mode-unavailable" } };
  if (r.outcome === "not-at-prompt") return { status: 409, body: { error: "the session is not at a free prompt", code: "not-at-prompt" } };
  return { status: 502, body: { error: "the new mode could not be confirmed", code: "not-confirmed" } };
}
var modeLogLine = (sid, target, r) => `permission mode of ${sid} to ${target}: ${r.outcome} (${r.mode ?? "unknown"}, ${r.presses} presses)`;
async function storeModeResult(sid, r, fanOut, log) {
  if (!r.mode || r.presses === 0 && r.outcome !== "already") return;
  try {
    await setMode(sid, r.mode);
  } catch (e) {
    log(`permission mode of ${sid}: could not store it: ${e.message}`);
  }
  fanOut({ type: "sessions" });
}

// src/hub/terminal.ts
var LEAVE_MS = 5e3;
var LEAVE_RE = /^[│|\s]*(?:[❯>]\s*)?\/(?:exit|quit)[│|\s]*$/;
var TooManyTerminalsError = class extends Error {
  constructor() {
    super("too many open terminals");
    this.name = "TooManyTerminalsError";
  }
};
var MIN_COLS = 20;
var MAX_COLS = 400;
var MIN_ROWS = 5;
var MAX_ROWS = 200;
var RESIZE_DEBOUNCE_MS = 100;
var MAX_PENDING_INPUT = 256 * 1024;
var ATTACH_PID_TRIES = 20;
var ATTACH_PID_EVERY_MS = 100;
var MAX_REOPENS = 3;
var REOPEN_WINDOW_MS = 6e4;
var GUARD_MS = 200;
var clamp2 = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));
var TerminalManager = class {
  constructor(deps) {
    this.deps = deps;
    this.spawnFn = deps.spawn ?? nodeSpawn4;
    this.platform = deps.platform ?? process.platform;
    this.log = deps.log ?? (() => {
    });
    this.kill = deps.kill ?? ((pid, sig) => process.kill(pid, sig));
  }
  deps;
  terms = /* @__PURE__ */ new Map();
  /** Sessions whose terminal is in a permission mode switch (spec 2026-12-15-permission-mode). */
  switching = /* @__PURE__ */ new Set();
  spawnFn;
  platform;
  log;
  kill;
  get graceMs() {
    return this.deps.graceMs ?? 5e3;
  }
  get frameMs() {
    return this.deps.frameMs ?? 33;
  }
  open(sid, bgId, cols, rows, configDir) {
    if (!isBgId(bgId)) throw new Error("invalid background session id");
    const have = this.terms.get(sid);
    if (have) {
      this.resize(sid, cols, rows);
      return { ticket: have.ticket, lease: this.newLease(have) };
    }
    if (this.terms.size >= (this.deps.maxOpen ?? 2)) throw new TooManyTerminalsError();
    attachCommand(bgId, this.platform, this.deps);
    const c = clamp2(cols, MIN_COLS, MAX_COLS);
    const r = clamp2(rows, MIN_ROWS, MAX_ROWS);
    const t = {
      sid,
      bgId,
      configDir: configDirFor(configDir, this.deps.home, this.platform),
      ticket: randomBytes(32).toString("hex"),
      child: void 0,
      mirror: this.newMirror(c, r),
      subs: /* @__PURE__ */ new Set(),
      leases: /* @__PURE__ */ new Map(),
      attachPid: null,
      cols: c,
      rows: r,
      lastFrame: 0,
      frameTimer: null,
      graceTimer: null,
      resizeTimer: null,
      guardTimer: null,
      reopening: false,
      resetNext: false,
      reopens: [],
      leaveAt: 0,
      closed: false
    };
    this.terms.set(sid, t);
    this.start(t);
    t.guardTimer = setInterval(() => void this.guardProcess(t), this.deps.guardMs ?? GUARD_MS);
    this.startGrace(t);
    this.log(`terminal opened for ${sid}`);
    return { ticket: t.ticket, lease: this.newLease(t) };
  }
  newLease(t) {
    const lease = randomBytes(16).toString("hex");
    t.leases.set(lease, { at: Date.now(), subs: 0 });
    return lease;
  }
  /** A view leaves: releases its lease, and closes the terminal when no other view holds it. */
  leave(sid, lease) {
    const t = this.terms.get(sid);
    if (!t || typeof lease !== "string" || !t.leases.delete(lease)) return;
    const now = Date.now();
    for (const [k, l] of t.leases) if (l.subs === 0 && now - l.at >= this.graceMs) t.leases.delete(k);
    if (t.leases.size === 0) this.close(sid, "detached");
  }
  /** The sessions with an open terminal. */
  openSessions() {
    return [...this.terms.values()].filter((t) => !t.closed).map((t) => t.sid);
  }
  isOpen(bgId) {
    for (const t of this.terms.values()) if (t.bgId === bgId) return true;
    return false;
  }
  ticketOk(sid, ticket) {
    const t = this.terms.get(sid);
    if (!t || typeof ticket !== "string") return false;
    const a = Buffer.from(ticket);
    const b = Buffer.from(t.ticket);
    return a.length === b.length && timingSafeEqual(a, b);
  }
  /** `lease`: the open this stream belongs to (it holds the terminal while the stream is up). */
  subscribe(sid, s, lease) {
    const t = this.terms.get(sid);
    if (!t) {
      s.closed("detached");
      return () => {
      };
    }
    const held = lease === void 0 ? void 0 : t.leases.get(lease);
    if (held) held.subs++;
    this.flush(t);
    t.subs.add(s);
    if (t.graceTimer) clearTimeout(t.graceTimer);
    t.graceTimer = null;
    const full = t.mirror.frame(true);
    if (full) s.frame(full);
    return () => {
      if (held && held.subs > 0) {
        held.subs--;
        held.at = Date.now();
      }
      t.subs.delete(s);
      if (t.subs.size === 0 && !t.closed) this.startGrace(t);
    };
  }
  /**
   * Sends keys to the attach. False when its stdin is backed up (MAX_PENDING_INPUT): nothing was written, the
   * caller should send them again later. Keys dropped on purpose (no terminal, reopening, agents view) count as taken.
   */
  input(sid, data) {
    const t = this.terms.get(sid);
    if (!t || t.reopening || t.closed) return true;
    if (this.switching.has(sid)) return false;
    if (t.mirror.isAgentView()) {
      this.reopen(t);
      return true;
    }
    const stdin = t.child.stdin;
    if (!stdin) return true;
    const pending = stdin.writableLength;
    if (pending > 0 && pending + Buffer.byteLength(data) > MAX_PENDING_INPUT) return false;
    const enter = data.indexOf("\r");
    if (enter >= 0) {
      const typed2 = data.slice(0, enter);
      if (/^[\x20-\x7e]*$/.test(typed2) && LEAVE_RE.test(t.mirror.promptLine() + typed2)) t.leaveAt = Date.now();
    }
    stdin.write(data);
    return true;
  }
  /**
   * The open terminal's screen for a permission mode switch: its rows from the mirror, and Shift+Tab written
   * straight to the attach. Null when no terminal is open (or one switch already runs). `release` must be called
   * at the end: until then the person's keys are held back (input() answers false).
   */
  modeScreen(sid) {
    const t = this.terms.get(sid);
    if (!t || t.closed || t.reopening || this.switching.has(sid)) return null;
    this.switching.add(sid);
    const screen = {
      rows: () => t.closed || t.reopening ? [] : t.mirror.visibleRows(),
      shiftTab: () => {
        if (!t.closed && !t.reopening) t.child.stdin?.write(SHIFT_TAB);
      }
    };
    return { screen, release: () => this.switching.delete(sid) };
  }
  resize(sid, cols, rows) {
    const t = this.terms.get(sid);
    if (!t) return;
    t.cols = clamp2(cols, MIN_COLS, MAX_COLS);
    t.rows = clamp2(rows, MIN_ROWS, MAX_ROWS);
    if (t.resizeTimer) clearTimeout(t.resizeTimer);
    t.resizeTimer = setTimeout(() => {
      t.resizeTimer = null;
      if (t.closed) return;
      t.mirror.resize(t.cols, t.rows);
      if (t.attachPid !== null) this.resizePty(t.attachPid, t.cols, t.rows).catch((e) => this.log(`terminal resize failed for ${sid}: ${e.message}`));
    }, RESIZE_DEBOUNCE_MS);
  }
  close(sid, reason) {
    const t = this.terms.get(sid);
    if (!t) return;
    t.closed = true;
    this.terms.delete(sid);
    for (const timer of [t.frameTimer, t.graceTimer, t.resizeTimer]) if (timer) clearTimeout(timer);
    if (t.guardTimer) clearInterval(t.guardTimer);
    this.stopChild(t);
    t.mirror.dispose();
    for (const s of t.subs) s.closed(reason);
    t.subs.clear();
    this.writePids();
    this.log(`terminal closed for ${sid}: ${reason}`);
  }
  async closeAll() {
    for (const sid of [...this.terms.keys()]) this.close(sid, "hub-stopped");
    this.writePids();
  }
  resizePty(pid, cols, rows) {
    return (this.deps.resizePty ?? ((p, c, r) => resizeAttachPty(p, c, r, this.platform)))(pid, cols, rows);
  }
  newMirror(cols, rows) {
    return this.deps.mirror ? this.deps.mirror(cols, rows) : new TerminalMirror(cols, rows, this.deps.secrets);
  }
  start(t) {
    const env = { ...cleanEnv(this.deps.env ?? process.env, t.configDir), TERM: "xterm-256color", COLORTERM: "truecolor", COLUMNS: String(t.cols), LINES: String(t.rows) };
    let cmd;
    try {
      cmd = attachCommand(t.bgId, this.platform, this.deps);
    } catch (e) {
      this.log(`terminal for ${t.sid}: ${e.message}`);
      return this.close(t.sid, "error");
    }
    const child = this.spawnFn(cmd.file, cmd.args, { cwd: os11.homedir(), env, stdio: ["pipe", "pipe", "pipe"] });
    t.child = child;
    t.attachPid = null;
    child.stdout?.on("data", (d) => {
      if (t.child !== child || t.closed) return;
      if (t.reopening) t.reopening = false;
      void t.mirror.write(typeof d === "string" ? d : new Uint8Array(d)).then(() => this.schedule(t));
    });
    child.stderr?.resume();
    child.stdin?.on("error", () => {
    });
    child.on("error", () => {
      if (t.child === child) this.close(t.sid, "error");
    });
    child.on("close", () => {
      if (t.child === child) this.close(t.sid, "exited");
    });
    void this.findAttachPid(t, child);
    this.writePids();
  }
  async findAttachPid(t, child) {
    if (!child.pid) return;
    const find = this.deps.attachPid ?? ((pid) => findAttachPid(pid, this.platform));
    for (let i = 0; i < ATTACH_PID_TRIES; i++) {
      if (t.child !== child || t.closed) return;
      const pid = await find(child.pid).catch(() => null);
      if (pid !== null) {
        if (t.child === child && !t.closed) {
          t.attachPid = pid;
          this.writePids();
          this.resizePty(pid, t.cols, t.rows).catch((e) => this.log(`terminal resize failed for ${t.sid}: ${e.message}`));
        }
        return;
      }
      await new Promise((r) => setTimeout(r, ATTACH_PID_EVERY_MS));
    }
  }
  stopChild(t) {
    const pids = [t.child?.pid, t.attachPid];
    try {
      t.child?.kill("SIGTERM");
    } catch {
    }
    if (pids[1]) {
      try {
        this.kill(pids[1], "SIGTERM");
      } catch {
      }
    }
  }
  startGrace(t) {
    if (t.graceTimer) clearTimeout(t.graceTimer);
    t.graceTimer = setTimeout(() => this.close(t.sid, "detached"), this.graceMs);
  }
  /** Leading-edge throttle: the first change goes at once, then at most one frame every frameMs. */
  schedule(t) {
    if (t.closed || t.frameTimer) return;
    const wait = t.lastFrame + this.frameMs - Date.now();
    if (wait <= 0) this.flush(t);
    else
      t.frameTimer = setTimeout(() => {
        t.frameTimer = null;
        this.flush(t);
      }, wait);
  }
  flush(t) {
    if (t.closed || t.reopening) return;
    if (t.mirror.isAgentView()) return this.reopen(t);
    const f = t.resetNext ? t.mirror.resetFrame() : t.mirror.frame(false);
    t.resetNext = false;
    if (!f) return;
    t.lastFrame = Date.now();
    for (const s of t.subs) s.frame(f);
  }
  async guardProcess(t) {
    if (t.closed || t.reopening || t.attachPid === null) return;
    const read2 = this.deps.cmdline ?? ((pid) => readCmdline(pid, this.platform));
    const cmd = await read2(t.attachPid).catch(() => null);
    if (cmd !== null && !t.closed && !t.reopening && !cmd.includes(`attach ${t.bgId}`)) this.reopen(t);
  }
  /** The agents view showed: never let it reach the app; start a fresh attach on the same session. */
  reopen(t) {
    if (t.leaveAt && Date.now() - t.leaveAt < LEAVE_MS) {
      this.log(`terminal for ${t.sid}: left with /exit`);
      return this.close(t.sid, "left");
    }
    const now = Date.now();
    t.reopens = t.reopens.filter((at) => now - at < REOPEN_WINDOW_MS);
    if (t.reopens.length >= MAX_REOPENS) {
      this.log(`terminal for ${t.sid}: agents view keeps coming back, closing`);
      return this.close(t.sid, "reopen-limit");
    }
    t.reopens.push(now);
    for (const s of t.subs) s.notice("agent-view");
    this.log(`terminal for ${t.sid}: agents view blocked, reopening`);
    t.reopening = true;
    t.resetNext = true;
    if (t.frameTimer) clearTimeout(t.frameTimer);
    t.frameTimer = null;
    this.stopChild(t);
    t.mirror.dispose();
    t.mirror = this.newMirror(t.cols, t.rows);
    this.start(t);
  }
  writePids() {
    const pids = [];
    for (const t of this.terms.values()) {
      if (t.child?.pid) pids.push(t.child.pid);
      if (t.attachPid) pids.push(t.attachPid);
    }
    const file = this.deps.pidFile ?? paths().terminalsFile;
    try {
      fs32.mkdirSync(path29.dirname(file), { recursive: true, mode: 448 });
      fs32.writeFileSync(file, JSON.stringify({ pids }), { mode: 384 });
    } catch (e) {
      this.log(`terminals file write failed: ${e.message}`);
    }
  }
};
async function reapOrphans(file = paths().terminalsFile, kill = (pid, sig) => process.kill(pid, sig), cmdline = (pid) => readCmdline(pid, process.platform)) {
  let pids;
  try {
    pids = JSON.parse(await fsp3.readFile(file, "utf8")).pids;
  } catch {
    pids = void 0;
  }
  if (Array.isArray(pids)) {
    for (const pid of pids) {
      if (!Number.isInteger(pid) || pid <= 1) continue;
      const cmd = await cmdline(pid).catch(() => null);
      if (cmd === null || !/\battach\b/.test(cmd)) continue;
      try {
        kill(pid, "SIGTERM");
      } catch {
      }
    }
  }
  await fsp3.rm(file, { force: true }).catch(() => {
  });
}
var run = (cmd, args) => new Promise((resolve2, reject) => execFile2(cmd, args, { timeout: 3e3 }, (e, out) => e ? reject(e) : resolve2(String(out))));
async function readCmdline(pid, platform) {
  try {
    if (platform === "linux") return (await fsp3.readFile(`/proc/${pid}/cmdline`, "utf8")).split("\0").join(" ").trim() || null;
    return (await run("ps", ["-o", "command=", "-p", String(pid)])).trim() || null;
  } catch {
    return null;
  }
}
async function childPids(pid, platform) {
  try {
    const out = platform === "linux" ? await fsp3.readFile(`/proc/${pid}/task/${pid}/children`, "utf8") : await run("pgrep", ["-P", String(pid)]);
    return out.split(/\s+/).filter(Boolean).map(Number).filter(Number.isInteger);
  } catch {
    return [];
  }
}
async function findAttachPid(scriptPid, platform) {
  let level = [scriptPid];
  for (let depth = 0; depth < 3 && level.length > 0; depth++) {
    const next = [];
    for (const p of level) next.push(...await childPids(p, platform));
    for (const p of next) if (/\battach\b/.test(await readCmdline(p, platform) ?? "")) return p;
    level = next;
  }
  return null;
}
async function resizeAttachPty(pid, cols, rows, platform) {
  const c = String(clamp2(cols, MIN_COLS, MAX_COLS));
  const r = String(clamp2(rows, MIN_ROWS, MAX_ROWS));
  if (platform === "linux") {
    const tty = await fsp3.readlink(`/proc/${pid}/fd/0`);
    if (!/^\/dev\/pts\/\d+$/.test(tty)) throw new Error("the attach has no pty");
    await run("stty", ["-F", tty, "cols", c, "rows", r]);
  } else {
    const name = (await run("ps", ["-o", "tty=", "-p", String(pid)])).trim();
    if (!/^ttys\d+$/.test(name)) throw new Error("the attach has no pty");
    await run("stty", ["-f", `/dev/${name}`, "cols", c, "rows", r]);
  }
  process.kill(pid, "SIGWINCH");
}

// src/hub/routes/terminal.ts
var TERMINAL_WATCH_MS = 2e3;
var MAX_TERMINAL_INPUT = 64 * 1024;
var MAX_TERMINAL_INPUTS_PER_S = 100;
var TERMINAL_RE = /^\/api\/sessions\/([^/]+)\/terminal(?:\/(stream|input|resize|mode))?$/;
function createTerminalRoutes(ctx) {
  const { opts, token, log, now, bgPlatform, listLive, liveFailed, typing, fanOut } = ctx;
  const runSwitch = opts.bg?.switchMode ?? switchMode;
  let terminalSecrets = [token];
  const refreshTerminalSecrets = async () => {
    const secret = await loadSecret({ tries: 1 });
    const keys = (await listRegistrations()).flatMap((r) => trustedKeys(r));
    const next = [token, ...keys, ...secret.ok ? [secret.secret] : []];
    if (next.join("\0") !== terminalSecrets.join("\0")) terminalSecrets = next;
  };
  const terminalsOpt = opts.bg?.terminals;
  const terminals = typeof terminalsOpt === "function" ? terminalsOpt(() => terminalSecrets) : terminalsOpt ?? new TerminalManager({ platform: bgPlatform, secrets: () => terminalSecrets, log });
  let terminalWatch = null;
  const stopTerminalWatch = () => {
    if (terminalWatch) clearInterval(terminalWatch);
    terminalWatch = null;
  };
  let watching = false;
  const watchTerminals = async () => {
    if (watching) return;
    watching = true;
    try {
      const open4 = terminals.openSessions();
      if (open4.length === 0) return stopTerminalWatch();
      if (!(await loadConfig()).terminalMode) {
        for (const sid of open4) terminals.close(sid, "disabled");
        return stopTerminalWatch();
      }
      await refreshTerminalSecrets();
    } catch (e) {
      log(`terminal watch failed: ${e.message}`);
    } finally {
      watching = false;
    }
  };
  const startTerminalWatch = () => {
    if (terminalWatch) return;
    terminalWatch = setInterval(() => void watchTerminals(), opts.bg?.terminalWatchMs ?? TERMINAL_WATCH_MS);
    terminalWatch.unref?.();
  };
  const terminalInputs = /* @__PURE__ */ new Map();
  const handleTerminal = async (req, res, url, rawSid, sub, method) => {
    let sid;
    try {
      sid = decodeURIComponent(rawSid);
      assertSessionId(sid);
    } catch {
      req.resume();
      throw new HttpError(404, "not found");
    }
    const noContent = () => {
      res.writeHead(204);
      res.end();
    };
    if (sub === void 0 && method === "POST") {
      const body2 = await readJsonBody(req);
      const cols = body2 && typeof body2 === "object" ? body2.cols : void 0;
      const rows = body2 && typeof body2 === "object" ? body2.rows : void 0;
      if (!Number.isInteger(cols) || !Number.isInteger(rows)) throw new HttpError(400, "invalid size");
      if (!(await loadConfig()).terminalMode) throw new HttpError(403, "terminal mode is off", "terminal-off");
      if (bgPlatform === "win32") throw new HttpError(501, "not available on Windows yet");
      const reg = await getRegistration(sid);
      if (!reg || isRemoved(reg)) throw new HttpError(404, "no such session");
      if (!isActive(reg)) throw new HttpError(409, "session is disconnected", "session-disconnected");
      const live = await listLive();
      if (live === null) throw liveFailed();
      const l = live.find((x) => x.sessionId === sid);
      if (!l || l.kind !== "background" || !l.bgId) throw new HttpError(409, "not a background session", "not-background");
      await refreshTerminalSecrets();
      if (typing.has(sid) || typing.has(`bg:${l.bgId}`)) throw new HttpError(409, "a command is being typed", "command-typing");
      try {
        const opened = terminals.open(sid, l.bgId, cols, rows, reg.configDir);
        startTerminalWatch();
        return sendJson(res, 200, opened);
      } catch (e) {
        if (e instanceof TooManyTerminalsError) throw new HttpError(429, "too many open terminals", "too-many-terminals");
        if (e instanceof ClaudeMissingError) {
          log(`terminal for ${sid}: ${e.message}`);
          throw claudeMissingHttp();
        }
        throw e;
      }
    }
    const ticket = sub === "stream" ? url.searchParams.get("ticket") : req.headers["x-terminal-ticket"];
    if (typeof ticket !== "string" || !terminals.ticketOk(sid, ticket)) {
      req.resume();
      throw new HttpError(403, "invalid terminal ticket");
    }
    if (sub === "stream" && method === "GET") {
      res.writeHead(200, { "Content-Type": "text/event-stream", Connection: "keep-alive" });
      res.write("retry: 3000\n\n");
      const send = (event, data) => {
        if (!res.writableEnded) res.write(`event: ${event}
data: ${JSON.stringify(data)}

`);
      };
      const lease = url.searchParams.get("lease") ?? void 0;
      const off = terminals.subscribe(sid, {
        frame: (d) => send("frame", d),
        notice: (code2) => send("notice", { code: code2 }),
        closed: (reason) => {
          send("closed", { reason });
          res.end();
        }
      }, lease);
      res.on("close", off);
      return;
    }
    if (sub === "input" && method === "POST") {
      const t = now();
      const rate = terminalInputs.get(sid);
      if (rate && t - rate.at < 1e3) {
        if (++rate.n > MAX_TERMINAL_INPUTS_PER_S) {
          req.resume();
          throw new HttpError(429, "too many inputs");
        }
      } else terminalInputs.set(sid, { at: t, n: 1 });
      const data = (await readRawBody(req, MAX_TERMINAL_INPUT)).toString("utf8");
      if (!terminals.input(sid, data)) throw new HttpError(429, "the terminal is not keeping up", "terminal-busy");
      return noContent();
    }
    if (sub === "mode" && method === "POST") {
      const body2 = await readJsonBody(req);
      const target = toTarget(body2 && typeof body2 === "object" && !Array.isArray(body2) ? body2.mode : void 0);
      if (!target) throw new HttpError(400, "invalid mode", "invalid-mode");
      const reg = await getRegistration(sid);
      if (!reg || !isActive(reg)) throw new HttpError(404, "no such session");
      const live = await listLive();
      if (live === null) throw liveFailed();
      const l = live.find((x) => x.sessionId === sid);
      if (!l || l.kind !== "background" || !l.bgId) throw new HttpError(409, "not a background session", "not-background");
      const turnOn = l.status === "busy" ? await isBusy(sid) : l.status !== "idle";
      if (turnOn || typing.has(sid) || typing.has(`bg:${l.bgId}`)) throw new HttpError(409, "session is busy", "busy");
      const ms = terminals.modeScreen(sid);
      if (!ms) throw new HttpError(409, "session is busy", "busy");
      let r;
      try {
        r = await runSwitch(ms.screen, target);
      } finally {
        ms.release();
      }
      log(modeLogLine(sid, target, r));
      await storeModeResult(sid, r, fanOut, log);
      const answer = modeAnswer(r);
      return sendJson(res, answer.status, answer.body);
    }
    if (sub === "resize" && method === "POST") {
      const body2 = await readJsonBody(req);
      const cols = body2 && typeof body2 === "object" ? body2.cols : void 0;
      const rows = body2 && typeof body2 === "object" ? body2.rows : void 0;
      if (!Number.isInteger(cols) || !Number.isInteger(rows)) throw new HttpError(400, "invalid size");
      terminals.resize(sid, Math.min(MAX_COLS, Math.max(MIN_COLS, cols)), Math.min(MAX_ROWS, Math.max(MIN_ROWS, rows)));
      return noContent();
    }
    if (sub === void 0 && method === "DELETE") {
      req.resume();
      const lease = req.headers["x-terminal-lease"];
      if (typeof lease !== "string" || !/^[0-9a-f]{32}$/.test(lease)) throw new HttpError(400, "invalid lease");
      terminals.leave(sid, lease);
      return noContent();
    }
    req.resume();
    throw new HttpError(404, "not found");
  };
  const route = async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? "GET";
    const term = TERMINAL_RE.exec(p);
    if (term) return handleTerminal(req, res, url, term[1], term[2], method);
    return false;
  };
  return { route, terminals, stopWatch: stopTerminalWatch };
}

// src/hub/routes/background.ts
import os15 from "node:os";
import path35 from "node:path";

// src/hub/startTemplates.ts
import fs33 from "node:fs/promises";
import path30 from "node:path";
var isTemplateName = isAgentName;
var isTemplateKind = (v) => v === "skill" || v === "agent";
var MAX_TEMPLATES = 100;
var MAX_ENTRIES2 = 200;
var HEAD_BYTES2 = 8 * 1024;
var MAX_DESCRIPTION = 200;
var BUILTIN = /* @__PURE__ */ new Set([
  "add-dir",
  "agents",
  "bug",
  "clear",
  "compact",
  "config",
  "context",
  "cost",
  "doctor",
  "effort",
  "exit",
  "export",
  "help",
  "hooks",
  "init",
  "login",
  "logout",
  "mcp",
  "memory",
  "model",
  "permissions",
  "plugin",
  "quit",
  "reload-plugins",
  "resume",
  "rewind",
  "status",
  "terminal-setup",
  "vim"
]);
var unquote = (v) => {
  const s = v.trim();
  if (s.length >= 2 && (s.startsWith('"') && s.endsWith('"') || s.startsWith("'") && s.endsWith("'"))) return s.slice(1, -1);
  return s;
};
var clean = (s) => s.replace(/[\x00-\x1f\x7f]+/g, " ").replace(/\s+/g, " ").trim();
function parseFrontmatter(text) {
  const lines2 = text.replace(/^﻿/, "").split(/\r?\n/);
  if (lines2[0]?.trim() !== "---") return null;
  const end = lines2.findIndex((l, i) => i > 0 && l.trim() === "---");
  if (end < 0) return null;
  const out = {};
  for (let i = 1; i < end; i++) {
    const m = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(lines2[i]);
    if (!m) continue;
    const key = m[1];
    let value = m[2];
    if (/^[>|][+-]?\s*$/.test(value)) {
      const block = [];
      while (i + 1 < end && (/^\s+\S/.test(lines2[i + 1]) || lines2[i + 1].trim() === "")) block.push(lines2[++i].trim());
      value = block.join(" ");
    } else value = unquote(value);
    if (key === "name") out.name = clean(value);
    else if (key === "description") out.description = clean(value);
    else if (key === "user-invocable") out.userInvocable = !/^false$/i.test(value.trim());
  }
  return out;
}
async function readHead(file) {
  let h;
  try {
    const st = await fs33.stat(file);
    if (!st.isFile()) return null;
    h = await fs33.open(file, "r");
    const buf = Buffer.alloc(Math.min(HEAD_BYTES2, st.size));
    const { bytesRead } = await h.read(buf, 0, buf.length, 0);
    return buf.subarray(0, bytesRead).toString("utf8");
  } catch {
    return null;
  } finally {
    await h?.close().catch(() => {
    });
  }
}
async function entries(dir) {
  try {
    return (await fs33.readdir(dir)).filter((n) => !n.startsWith(".")).sort().slice(0, MAX_ENTRIES2);
  } catch {
    return [];
  }
}
var brief = (d) => {
  if (!d) return void 0;
  return d.length > MAX_DESCRIPTION ? `${d.slice(0, MAX_DESCRIPTION - 1)}\u2026` : d;
};
async function skillsIn(base, scope) {
  const out = [];
  const dir = path30.join(base, "skills");
  for (const n of await entries(dir)) {
    if (!isTemplateName(n) || BUILTIN.has(n.toLowerCase())) continue;
    const head = await readHead(path30.join(dir, n, "SKILL.md"));
    const fm = head === null ? null : parseFrontmatter(head);
    if (!fm || fm.name !== void 0 && fm.name !== n || fm.userInvocable === false) continue;
    if (!isValidCommand(`/${n}`) || isCcCommand(`/${n}`) !== null) continue;
    out.push({ kind: "skill", name: n, scope, ...brief(fm.description) ? { description: brief(fm.description) } : {} });
  }
  return out;
}
async function agentsIn(base, scope) {
  const out = [];
  const dir = path30.join(base, "agents");
  for (const n of await entries(dir)) {
    if (!n.endsWith(".md")) continue;
    const head = await readHead(path30.join(dir, n));
    const fm = head === null ? null : parseFrontmatter(head);
    if (!fm || !isTemplateName(fm.name)) continue;
    out.push({ kind: "agent", name: fm.name, scope, ...brief(fm.description) ? { description: brief(fm.description) } : {} });
  }
  return out;
}
async function listTemplates(o) {
  const project = path30.join(o.cwd, ".claude");
  const all = [
    ...o.skills === false ? [] : [...await skillsIn(o.userDir, "user"), ...await skillsIn(project, "project")],
    ...await agentsIn(o.userDir, "user"),
    ...await agentsIn(project, "project")
  ];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const t of all) {
    const key = `${t.kind}:${t.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  out.sort((a, b) => a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "skill" ? -1 : 1);
  return out.slice(0, MAX_TEMPLATES);
}
var TEMPLATE_POLL_MS = 2e3;
var TEMPLATE_TIMEOUT_MS = 18e4;
async function typeWhenReady(bgId, text, d) {
  const start = d.now();
  const interval = d.intervalMs ?? TEMPLATE_POLL_MS;
  const timeout = d.timeoutMs ?? TEMPLATE_TIMEOUT_MS;
  let freeLooks = 0;
  for (; ; ) {
    if (d.signal?.aborted) return "aborted";
    if (d.now() - start > timeout) {
      d.log(`start template ${text} for ${bgId}: the session did not connect and become free in time`);
      return "timeout";
    }
    try {
      const live = await d.listLive();
      const l = live?.find((x) => x.kind === "background" && x.bgId === bgId);
      const ready = l && l.bgId && await d.isConnected(l.sessionId) && !d.typing.has(l.sessionId) && await d.blocked(l.sessionId, { ...l, bgId: l.bgId }) === null;
      freeLooks = ready ? freeLooks + 1 : 0;
      if (ready && freeLooks >= 2 && !d.signal?.aborted) {
        d.typing.add(l.sessionId);
        try {
          await d.type(bgId, text);
          return "typed";
        } catch (e) {
          d.log(`start template ${text} for ${bgId} could not be typed: ${e.message}`);
          return "failed";
        } finally {
          d.typing.delete(l.sessionId);
        }
      }
    } catch (e) {
      freeLooks = 0;
      d.log(`start template ${text} for ${bgId}: ${e.message}`);
    }
    await d.sleep(interval);
  }
}

// src/hub/pluginTemplates.ts
import fs34 from "node:fs/promises";
import os12 from "node:os";
import path31 from "node:path";
var MAX_PLUGINS = 60;
var MAX_PLUGIN_SKILLS = 200;
var MAX_PLUGIN_AGENTS = 100;
var MAX_FILES = 1e3;
var MAX_DEPTH = 3;
var MAX_JSON = 1024 * 1024;
var LIST_TIMEOUT_MS = 1e4;
var PLUGIN_LIST_TTL_MS = 5 * 6e4;
var MAX_CACHED = 50;
var isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var isPluginName = (v) => typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v);
function parsePluginList(stdout) {
  let list;
  try {
    list = JSON.parse(stdout);
  } catch {
    return null;
  }
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const p of list) {
    if (!isObject(p) || p.enabled !== true || typeof p.id !== "string") continue;
    if (Array.isArray(p.errors) && p.errors.length > 0) continue;
    const { installPath, readFromFolder } = p;
    if (typeof installPath !== "string" || !path31.isAbsolute(installPath)) continue;
    if (readFromFolder !== void 0 && (typeof readFromFolder !== "string" || !path31.isAbsolute(readFromFolder))) continue;
    out.push({ id: p.id, root: readFromFolder ?? installPath, installPath });
  }
  return out;
}
function createPluginLookup(deps = {}) {
  const now = deps.now ?? Date.now;
  const cache2 = /* @__PURE__ */ new Map();
  const stamp = async (file) => {
    try {
      const st = await fs34.stat(file);
      return `${st.mtimeMs}:${st.size}`;
    } catch {
      return "-";
    }
  };
  const run2 = async (cwd, configDir) => {
    const r = await runClaudeProcess(["plugin", "list", "--json"], cwd, configDir, { ...deps, maxStdout: MAX_JSON }, LIST_TIMEOUT_MS);
    const list = "error" in r || r.code !== 0 ? null : parsePluginList(r.stdout);
    if (!list) deps.log?.(`claude plugin list failed: ${"error" in r ? r.error : r.code !== 0 ? `exit code ${r.code}` : "unexpected output"}`);
    return list;
  };
  return async (cwd, configDir) => {
    if ((deps.platform ?? process.platform) === "win32" && isUncPath(cwd)) return null;
    const userDir = configDir ?? path31.join(deps.home ?? os12.homedir(), ".claude");
    const files = [
      path31.join(userDir, "settings.json"),
      path31.join(userDir, "settings.local.json"),
      path31.join(userDir, "plugins", "installed_plugins.json"),
      path31.join(userDir, "plugins", "known_marketplaces.json"),
      path31.join(cwd, ".claude", "settings.json"),
      path31.join(cwd, ".claude", "settings.local.json")
    ];
    const mark = (await Promise.all(files.map(stamp))).join("|");
    const key = `${configDir ?? ""}\0${cwd}`;
    const hit = cache2.get(key);
    if (hit && hit.mark === mark && now() - hit.at < PLUGIN_LIST_TTL_MS) return hit.list;
    const entry = { mark, at: now(), list: run2(cwd, configDir).catch(() => null) };
    cache2.delete(key);
    cache2.set(key, entry);
    if (cache2.size > MAX_CACHED) cache2.delete(cache2.keys().next().value);
    const list = await entry.list;
    if (!list && cache2.get(key) === entry) cache2.delete(key);
    return list;
  };
}
async function readJsonFile(file) {
  const st = await fs34.stat(file);
  if (!st.isFile() || st.size > MAX_JSON) throw new Error("not a readable JSON file");
  return JSON.parse(await fs34.readFile(file, "utf8"));
}
function declared(from, key) {
  const v = from?.[key];
  if (v === void 0) return void 0;
  if (typeof v === "string") return [v];
  return Array.isArray(v) && v.every((x) => typeof x === "string") ? v : null;
}
async function entryDeclarations(userDir) {
  const out = /* @__PURE__ */ new Map();
  try {
    const plugins = (await readJsonFile(path31.join(userDir, "plugins", "installed_plugins.json")))?.plugins;
    if (!isObject(plugins)) return out;
    for (const [id, list] of Object.entries(plugins)) {
      if (!Array.isArray(list)) continue;
      for (const e of list) if (isObject(e) && typeof e.installPath === "string" && isObject(e.entryDeclarations)) out.set(`${id}\0${e.installPath}`, e.entryDeclarations);
    }
  } catch {
  }
  return out;
}
var PluginReader = class {
  constructor(root, budget) {
    this.root = root;
    this.budget = budget;
  }
  root;
  budget;
  /** The real path of `rel` (from the plugin's folder) when it exists inside the folder, else null. */
  async inside(...rel) {
    try {
      const real = await fs34.realpath(path31.resolve(this.root, ...rel));
      const r = path31.relative(this.root, real);
      return r === ".." || r.startsWith(`..${path31.sep}`) || path31.isAbsolute(r) ? null : real;
    } catch {
      return null;
    }
  }
  /** The start of a file, and its frontmatter (null: none, or not closed within what is read). */
  async head(...rel) {
    const file = await this.inside(...rel);
    if (!file || this.budget.files <= 0) return null;
    this.budget.files--;
    const text = await readHead(file);
    return text === null ? null : { fm: parseFrontmatter(text), opened: /^\uFEFF?---\s*(\r?\n|$)/.test(text) };
  }
  async list(...rel) {
    const dir = await this.inside(...rel);
    if (!dir || this.budget.files <= 0) return [];
    this.budget.files--;
    return entries(dir);
  }
  async isLink(...rel) {
    return fs34.lstat(path31.resolve(this.root, ...rel)).then((st) => st.isSymbolicLink(), () => false);
  }
  /** The `.md` files of a folder and its subfolders, with the subfolders' names. Links are left out, as Claude Code does. */
  async markdown(dir, prefix = []) {
    const out = [];
    for (const n of await this.list(dir)) {
      const file = path31.join(dir, n);
      if (await this.isLink(file)) continue;
      if (n.endsWith(".md")) out.push({ file, prefix });
      else if (prefix.length < MAX_DEPTH) out.push(...await this.markdown(file, [...prefix, n]));
    }
    return out;
  }
};
async function readPlugin(p, entry, budget, withSkills) {
  const root = await fs34.realpath(p.root).catch(() => null);
  if (!root) return null;
  const r = new PluginReader(root, budget);
  let manifest;
  const manifestFile = path31.join(".claude-plugin", "plugin.json");
  if (await fs34.lstat(path31.join(root, manifestFile)).then(() => true, () => false)) {
    const file = await r.inside(manifestFile);
    const json = file ? await readJsonFile(file).catch(() => null) : null;
    if (!isObject(json)) return null;
    manifest = json;
  }
  const plugin = manifest?.name ?? p.id.slice(0, Math.max(0, p.id.lastIndexOf("@")));
  if (!isPluginName(plugin)) return null;
  const found = /* @__PURE__ */ new Map();
  const add = (kind, parts, fm) => {
    if (!parts.every(isPluginName) || fm?.userInvocable === false) return;
    const name = [plugin, ...parts].join(":");
    if (!isTemplateName(name) || found.has(`${kind}:${name}`)) return;
    if (kind === "skill" && (!isValidCommand(`/${name}`) || isCcCommand(`/${name}`) !== null)) return;
    const description = brief(fm?.description);
    found.set(`${kind}:${name}`, { kind, name, scope: "plugin", plugin, ...description ? { description } : {} });
  };
  const sources = (key) => {
    const own = declared(manifest, key);
    return [...own === void 0 ? [key] : own ?? [], ...declared(entry, key) ?? []];
  };
  if (withSkills) {
    const taken = /* @__PURE__ */ new Set();
    const isNew = async (...rel) => {
      const file = await r.inside(...rel);
      if (!file || taken.has(file)) return false;
      taken.add(file);
      return true;
    };
    const skillsOf = async (dir) => {
      const plain = [];
      const linked = [];
      for (const n of await r.list(dir)) (await r.isLink(dir, n) ? linked : plain).push(n);
      for (const n of [...plain, ...linked]) {
        if (!await isNew(dir, n, "SKILL.md")) continue;
        const h = await r.head(dir, n, "SKILL.md");
        if (h?.fm) add("skill", [n], h.fm);
      }
    };
    const single = async (dir) => {
      if (!await r.inside(dir, "SKILL.md")) return false;
      if (!await isNew(dir, "SKILL.md")) return true;
      const h = await r.head(dir, "SKILL.md");
      if (h?.fm?.name) add("skill", [h.fm.name], h.fm);
      return true;
    };
    const extra = [...declared(manifest, "skills") ?? [], ...declared(entry, "skills") ?? []];
    const hasDefault = await r.inside("skills") !== null;
    if (hasDefault) await skillsOf("skills");
    else if (extra.length === 0) await single(".");
    for (const dir of extra) if (!await single(dir)) await skillsOf(dir);
    for (const src of sources("commands")) {
      const files = src.endsWith(".md") ? [{ file: src, prefix: [] }] : await r.markdown(src);
      for (const { file, prefix } of files) {
        const h = await r.head(file);
        if (h && (h.fm || !h.opened)) add("skill", [...prefix, path31.basename(file, ".md")], h.fm);
      }
    }
  }
  for (const src of sources("agents")) {
    const files = src.endsWith(".md") ? [{ file: src, prefix: [] }] : await r.markdown(src);
    for (const { file, prefix } of files) {
      const h = await r.head(file);
      if (h?.fm) add("agent", [...prefix, h.fm.name ?? path31.basename(file, ".md")], h.fm);
    }
  }
  return { plugin, root, templates: [...found.values()] };
}
async function listPluginTemplates(o) {
  const plugins = [...new Map(o.plugins.map((p) => [`${p.id}\0${p.root}`, p])).values()].slice(0, MAX_PLUGINS);
  if (plugins.length === 0) return [];
  const entry = await entryDeclarations(o.userDir);
  const budget = { files: MAX_FILES };
  const read2 = (await Promise.all(plugins.map((p) => readPlugin(p, entry.get(`${p.id}\0${p.installPath}`), budget, o.skills !== false)))).filter((r) => r !== null);
  const roots = /* @__PURE__ */ new Map();
  for (const r of read2) roots.set(r.plugin, (roots.get(r.plugin) ?? /* @__PURE__ */ new Set()).add(r.root));
  const all = /* @__PURE__ */ new Map();
  for (const r of read2) if (roots.get(r.plugin).size === 1) for (const t of r.templates) all.set(`${t.kind}:${t.name}`, t);
  const sorted = [...all.values()].sort((a, b) => a.plugin.localeCompare(b.plugin) || a.name.localeCompare(b.name));
  return [...sorted.filter((t) => t.kind === "skill").slice(0, MAX_PLUGIN_SKILLS), ...sorted.filter((t) => t.kind === "agent").slice(0, MAX_PLUGIN_AGENTS)];
}

// src/hub/pluginUpdate.ts
import os13 from "node:os";
import path33 from "node:path";

// src/core/pluginInstall.ts
import fs35 from "node:fs";
import path32 from "node:path";
var MARKETPLACE = "ai-chat-center";
var PLUGIN_ID = `ai-chat-center@${MARKETPLACE}`;
var MAX_FILE = 1024 * 1024;
async function readEntry(file, keyPath) {
  const st = await fs35.promises.stat(file);
  if (!st.isFile() || st.size > MAX_FILE) return null;
  let cur = JSON.parse(await fs35.promises.readFile(file, "utf8"));
  for (const k of [...keyPath, MARKETPLACE]) {
    if (!cur || typeof cur !== "object" || Array.isArray(cur) || !Object.hasOwn(cur, k)) return null;
    cur = cur[k];
  }
  return cur && typeof cur === "object" && !Array.isArray(cur) ? cur : null;
}
async function readMarketplaceInstall(configDir) {
  try {
    const entry = await readEntry(path32.join(configDir, "plugins", "known_marketplaces.json"), []);
    const kind = entry?.source?.source;
    if (typeof kind !== "string") return null;
    if (kind === "directory" || kind === "file") return { kind: "folder" };
    const declared2 = await readEntry(path32.join(configDir, "settings.json"), ["extraKnownMarketplaces"]).catch(() => null);
    const setting = declared2?.autoUpdate;
    return { kind: "remote", autoUpdate: typeof setting === "boolean" ? setting : entry?.autoUpdate === true };
  } catch {
    return null;
  }
}

// src/hub/pluginUpdate.ts
var STEP_TIMEOUT_MS = 18e4;
var MAX_ERROR_LINES = 3;
var MAX_ERROR_CHARS = 300;
function resultLine(stdout) {
  const lines2 = stdout.split(/\r?\n/).filter((l) => l.startsWith('{"command":'));
  for (let i = lines2.length - 1; i >= 0; i--) {
    try {
      const j = JSON.parse(lines2[i]);
      if (j && typeof j === "object" && !Array.isArray(j)) return j;
    } catch {
    }
  }
  return null;
}
function shortError(text) {
  const lines2 = text.split(/\r?\n/).map((l) => l.replace(/^\s*[✘✔]\s*/, "").trim()).filter(Boolean).slice(0, MAX_ERROR_LINES);
  const s = lines2.join("\n");
  return s.length > MAX_ERROR_CHARS ? `${s.slice(0, MAX_ERROR_CHARS - 1)}\u2026` : s;
}
var str2 = (v) => typeof v === "string" && v ? v : void 0;
function failure(r, j) {
  if ("error" in r) return { outcome: "failed", error: shortError(r.error) };
  const msg = str2(j?.message);
  return { outcome: "failed", error: shortError(msg ?? r.out) || `claude exited with code ${r.code}` };
}
async function updatePlugin(configDir, deps = {}) {
  const home = deps.home ?? os13.homedir();
  const readInstall = deps.readInstall ?? readMarketplaceInstall;
  const install = await readInstall(configDir ?? path33.join(home, ".claude")).catch(() => null);
  if (install?.kind === "folder") return { outcome: "folder" };
  const timeout = deps.timeoutMs ?? STEP_TIMEOUT_MS;
  const refresh = await runClaudeProcess(["plugin", "marketplace", "update", MARKETPLACE, "--json"], home, configDir, deps, timeout);
  if ("error" in refresh && refresh.code === "claude-missing") throw new ClaudeMissingError();
  const rj = "error" in refresh ? null : resultLine(refresh.stdout);
  if ("error" in refresh || refresh.code !== 0 || rj?.outcome === "failed") return failure(refresh, rj);
  const update = await runClaudeProcess(["plugin", "update", PLUGIN_ID, "--json"], home, configDir, deps, timeout);
  const uj = "error" in update ? null : resultLine(update.stdout);
  if ("error" in update || update.code !== 0 || uj?.outcome === "failed") return failure(update, uj);
  if (uj?.updateOutcome === "skipped") return failure(update, uj);
  const from = str2(uj?.oldVersion);
  const to = str2(uj?.newVersion);
  if (uj?.updateOutcome === "updated" || from && to && from !== to) return { outcome: "updated", ...from ? { from } : {}, ...to ? { to } : {} };
  return { outcome: "up-to-date", ...to ? { version: to } : {} };
}

// src/shared/updateCheck.ts
var FOLDER_BLOCKS = [
  "detached",
  "no-upstream",
  "in-progress",
  "dirty",
  "diverged",
  "fetch-failed",
  "git-missing",
  "not-a-repo",
  "timeout",
  "no-version",
  "git-failed",
  "refused",
  "merge-timeout"
];

// src/hub/openTerminal.ts
import { spawn as nodeSpawn5 } from "node:child_process";
import fs37 from "node:fs";
import os14 from "node:os";
import path34 from "node:path";

// src/hooks/openWindow.ts
import fs36 from "node:fs";
function isExecutableFile(p, platform = process.platform, checks = {}) {
  const stat2 = checks.stat ?? fs36.statSync;
  const access = checks.access ?? fs36.accessSync;
  try {
    if (!stat2(p).isFile()) return false;
    if (platform !== "win32") access(p, fs36.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

// src/hub/openTerminal.ts
var LINUX_TERMINALS = [
  ["gnome-terminal", (cwd, run2) => [`--working-directory=${cwd}`, "--", ...run2]],
  // Ptyxis (Ubuntu's default terminal since 25.10): `-d` applies to --new-window/-x; the arguments after
  // `--` are the command's argv. Its `-x` takes ONE string it parses itself, so it is not used.
  ["ptyxis", (cwd, run2) => ["--new-window", "--working-directory", cwd, "--", ...run2]],
  // GNOME Console (kgx): the arguments after `--` are the command's argv.
  ["kgx", (cwd, run2) => ["--working-directory", cwd, "--", ...run2]],
  ["konsole", (cwd, run2) => ["--workdir", cwd, "-e", ...run2]],
  ["xfce4-terminal", (cwd, run2) => [`--working-directory=${cwd}`, "-x", ...run2]],
  ["kitty", (cwd, run2) => ["--directory", cwd, ...run2]],
  ["alacritty", (cwd, run2) => ["--working-directory", cwd, "-e", ...run2]],
  ["xterm", (_cwd, run2) => ["-e", ...run2]]
];
var X_TERMINAL_EMULATOR = "x-terminal-emulator";
function findInPath(name, dirs, exists2) {
  for (const d of dirs) {
    const p = path34.posix.join(d, name);
    try {
      if (exists2(p)) return p;
    } catch {
    }
  }
  return null;
}
var PLAIN_PATH = /^[A-Za-z0-9_./+-]+$/;
function linuxTerminal(id, cwd, claude, env, exists2, realpath = fs37.realpathSync) {
  const run2 = [claude, "attach", id];
  const dirs = (env.PATH ?? "").split(path34.posix.delimiter).filter((d) => path34.posix.isAbsolute(d));
  for (const [name, argsFor] of LINUX_TERMINALS) {
    const p = findInPath(name, dirs, exists2);
    if (p) return { cmd: p, args: argsFor(cwd, run2) };
  }
  const x = findInPath(X_TERMINAL_EMULATOR, dirs, exists2);
  if (!x) return null;
  let target = null;
  try {
    target = realpath(x);
  } catch {
    target = null;
  }
  if (target && path34.posix.isAbsolute(target)) {
    const base = path34.posix.basename(target);
    const known = LINUX_TERMINALS.find(([name]) => name === base);
    if (known) return { cmd: target, args: known[1](cwd, run2) };
  }
  return { cmd: x, args: ["-e", `${PLAIN_PATH.test(claude) ? claude : shQuote(claude)} attach ${id}`] };
}
function macCommandScript(id, cwd, file, claude, configDir) {
  if (!isBgId(id)) throw new Error("invalid background session id");
  if (!path34.posix.isAbsolute(claude)) throw new Error("claude must be a full path");
  return [
    "#!/bin/sh",
    `rm -f ${shQuote(file)}`,
    `rmdir ${shQuote(path34.posix.dirname(file))} 2>/dev/null`,
    ...configDir ? [`export CLAUDE_CONFIG_DIR=${shQuote(configDir)}`] : [],
    `cd ${shQuote(cwd)} || exit 1`,
    `exec ${shQuote(claude)} attach ${id}`,
    ""
  ].join("\n");
}
async function openTerminal(t, deps = {}) {
  if (!isBgId(t.bgId)) throw new Error("invalid background session id");
  const platform = deps.platform ?? process.platform;
  const env = deps.env ?? process.env;
  const spawn3 = deps.spawn ?? nodeSpawn5;
  const configDir = configDirFor(t.configDir, deps.home, platform);
  const isAbs = platform === "win32" ? path34.win32.isAbsolute : path34.posix.isAbsolute;
  if (!isAbs(t.cwd)) return { ok: false, code: "spawn-failed", error: "the session folder is not an absolute path" };
  let isDir2 = false;
  try {
    isDir2 = (deps.isDir ?? ((p) => fs37.statSync(p).isDirectory()))(t.cwd);
  } catch {
    isDir2 = false;
  }
  if (!isDir2) return { ok: false, code: "folder-missing", error: "the session folder does not exist" };
  const claude = (deps.claude ?? resolveClaude)();
  if (!claude) return { ok: false, code: "claude-missing", error: CLAUDE_MISSING };
  let cmd;
  let args;
  let procEnv = cleanEnv(env, configDir);
  if (platform === "darwin") {
    let dir;
    try {
      dir = (deps.mkdtemp ?? (() => fs37.mkdtempSync(path34.join(os14.tmpdir(), "ai-chat-center-term-"))))();
      const file = path34.posix.join(dir, `attach-${t.bgId}.command`);
      (deps.writeFile ?? ((p, d, mode) => fs37.writeFileSync(p, d, { mode, flag: "wx" })))(file, macCommandScript(t.bgId, t.cwd, file, claude, configDir), 448);
      cmd = "/usr/bin/open";
      args = ["-a", "Terminal", file];
    } catch (e) {
      return { ok: false, code: "spawn-failed", error: `could not write the terminal script: ${e.message}` };
    }
  } else if (platform === "win32") {
    const cmdExe = winCmdExe(env);
    if (!cmdExe) return { ok: false, code: "no-terminal", error: "SystemRoot is not set" };
    if (CMD_UNSAFE.test(claude)) return { ok: false, code: "spawn-failed", error: "the path of claude has characters cmd.exe cannot take" };
    const run2 = [cmdExe, "/k", claude, "attach", t.bgId];
    procEnv = { ...procEnv, NoDefaultCurrentDirectoryInExePath: "1" };
    const local = env.LOCALAPPDATA;
    const wt = local && path34.win32.isAbsolute(local) ? path34.win32.join(local, "Microsoft", "WindowsApps", "wt.exe") : null;
    const has = deps.exists ?? ((p) => fs37.existsSync(p));
    if (wt && has(wt)) {
      cmd = wt;
      args = ["-d", ".", ...run2];
    } else {
      cmd = cmdExe;
      args = ["/d", "/c", "start", "", ...run2];
    }
  } else {
    const term = linuxTerminal(t.bgId, t.cwd, claude, env, deps.exists ?? ((p) => isExecutableFile(p, platform)), deps.realpath);
    if (!term) return { ok: false, code: "no-terminal", error: "no terminal program found" };
    cmd = term.cmd;
    args = term.args;
  }
  return new Promise((resolve2) => {
    let child;
    try {
      child = spawn3(cmd, args, {
        cwd: t.cwd,
        env: procEnv,
        detached: true,
        stdio: "ignore",
        shell: false
        // The terminal window must show: no windowsHide.
      });
    } catch (e) {
      return resolve2({ ok: false, code: "spawn-failed", error: `could not start ${cmd}: ${e.message}` });
    }
    child.once("error", (e) => resolve2({ ok: false, code: "spawn-failed", error: `could not start ${cmd}: ${e.message}` }));
    child.once("spawn", () => {
      child.unref();
      resolve2({ ok: true });
    });
  });
}

// src/hub/routes/background.ts
var isUntrustedError = (error) => /not trusted|trust (this|the) folder|trust dialog/i.test(error);
var isHomeTrustError = (error) => /home (directory|folder) is trusted one session at a time/i.test(error);
var bgRefusalCode = (error) => isHomeTrustError(error) ? "home-folder" : isUntrustedError(error) ? "untrusted" : void 0;
var CONNECT_COOLDOWN_MS = 15e3;
function createBackgroundRoutes(ctx, terminals) {
  const { opts, provider, log, now, bgPlatform, listLive, liveFailed, requireClaude, isGit, folders, fanOut, typing } = ctx;
  const type = opts.bg?.type ?? ((id, text) => typeCommand(id, text));
  const start = opts.bg?.start ?? ((s) => startInBackground(s));
  const openTerm = opts.bg?.openTerminal ?? ((t) => openTerminal(t));
  const listStopped = opts.bg?.listStopped ?? (() => queryStoppedBackground());
  const manage = opts.bg?.manage ?? ((a, id, configDir) => manageBackground(a, id, configDir));
  const update = opts.bg?.updatePlugin ?? ((configDir) => updatePlugin(configDir));
  const home = opts.bg?.home ?? os15.homedir();
  const attachScreen = opts.bg?.modeScreen ?? ((id) => openAttachScreen(id));
  const runSwitch = opts.bg?.switchMode ?? ((screen, target) => switchMode(screen, target));
  let updating = false;
  const typeBlocked = async (sid, l) => {
    if (terminals.isOpen(l.bgId)) return "terminal-open";
    const turnOn = l.status === "busy" ? await isBusy(sid) : l.status !== "idle";
    return turnOn || typing.has(sid) ? "busy" : null;
  };
  const reloadSessions = async (configDir, target) => {
    const dirOf = (d) => path35.resolve(d ?? path35.join(home, ".claude"));
    const stale = (await listRegistrations()).filter(
      (r) => isActive(r) && !isRemoved(r) && sameFolder(dirOf(r.configDir), dirOf(configDir), bgPlatform) && typeof r.version === "string" && compareVersions(r.version, target) < 0
    );
    const reloaded = [];
    const manual = [];
    if (stale.length === 0) return { reloaded, manual };
    const live = bgPlatform === "win32" ? null : await listLive();
    for (const r of stale) {
      const l = live?.find((x) => x.sessionId === r.sessionId);
      if (!l || l.kind !== "background" || !l.bgId || await typeBlocked(r.sessionId, { ...l, bgId: l.bgId })) {
        manual.push(r.sessionId);
        continue;
      }
      typing.add(r.sessionId);
      try {
        await type(l.bgId, RELOAD_PLUGINS);
        reloaded.push(r.sessionId);
      } catch (e) {
        log(`reload of ${r.sessionId} failed: ${e.message}`);
        manual.push(r.sessionId);
      } finally {
        typing.delete(r.sessionId);
      }
    }
    return { reloaded, manual };
  };
  const updates = opts.updates;
  const runMarketplaceUpdate = async (configDir) => {
    let result;
    try {
      result = await update(configDir);
    } catch (e) {
      if (e instanceof ClaudeMissingError) throw claudeMissingHttp();
      result = { outcome: "failed", error: e.message };
    }
    if (result.outcome === "failed") {
      log(`plugin update failed: ${result.error}`);
      result = { outcome: "failed", error: redactAppSecrets(result.error.split(home).join("~"), [ctx.token]) };
    }
    return result;
  };
  const runFolderUpdate = async (install) => {
    let r;
    try {
      r = await updates.updateFolder(install, (line) => log(forLog(line, home)));
    } catch (e) {
      log(`plugin folder update failed: ${forLog(e.message, home)}`);
      return { outcome: "failed", error: "unexpected error (see the hub log)" };
    }
    if (r?.outcome === "updated") {
      log(`plugin folder updated${isPlainVersion2(r.from) && isPlainVersion2(r.to) ? ` from ${r.from} to ${r.to}` : ""}`);
      return { outcome: "updated", ...isPlainVersion2(r.from) ? { from: r.from } : {}, ...isPlainVersion2(r.to) ? { to: r.to } : {} };
    }
    if (r?.outcome === "blocked" && r.reason === "up-to-date") {
      updates.refresh();
      return { outcome: "up-to-date", version: updates.current() };
    }
    const reason = r?.outcome === "blocked" ? FOLDER_BLOCKS.find((b) => b === r.reason) : void 0;
    if (reason) {
      log(`plugin folder update stopped: ${reason}`);
      return { outcome: "blocked", reason };
    }
    log("plugin folder update: unexpected answer");
    return { outcome: "failed", error: "unexpected error (see the hub log)" };
  };
  const finishUpdate = async (result, configDir, hubSwap) => {
    const installed = result.outcome === "updated" ? result.to : result.outcome === "up-to-date" ? result.version : void 0;
    const target = installed && compareVersions(installed, VERSION) > 0 ? installed : VERSION;
    const { reloaded, manual } = await reloadSessions(configDir, target);
    if (reloaded.length) fanOut({ type: "sessions" });
    updates?.refresh();
    return { ...result, reloaded, manual, ...hubSwap ? { hubSwap: true } : {} };
  };
  const claudeDirArg = (dir) => sameFolder(path35.resolve(dir), path35.resolve(home, ".claude"), bgPlatform) ? void 0 : dir;
  const managing = /* @__PURE__ */ new Set();
  const runManage = async (action, bgId, configDir) => {
    const key = `bg:${bgId}`;
    if (managing.has(key)) throw new HttpError(409, "another action is under way", "busy");
    managing.add(key);
    let r;
    try {
      r = await manage(action, bgId, configDir);
    } catch (e) {
      r = { ok: false, error: e.message };
    } finally {
      managing.delete(key);
    }
    if (!r.ok) {
      log(`claude ${action} ${bgId} failed: ${r.error}`);
      if (r.code === "claude-missing") throw claudeMissingHttp();
      throw new HttpError(502, `claude ${action} failed`, "claude-failed");
    }
  };
  const connectTries = /* @__PURE__ */ new Map();
  const watches = new AbortController();
  const watch = opts.bg?.templateWatch ?? {};
  const sleep3 = watch.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms).unref?.()));
  const startFolder = async (cwd) => {
    if (typeof cwd !== "string" || !cwd) throw new HttpError(400, "invalid folder");
    if ((await folders()).some((f) => sameFolder(f.cwd, cwd, bgPlatform))) return cwd;
    try {
      return await resolveHomeFolder(cwd, opts.bg?.home);
    } catch (e) {
      if (e instanceof FolderError) throw folderHttpError(e, 400);
      throw e;
    }
  };
  const listPlugins = opts.bg?.listPlugins ?? createPluginLookup({ home, platform: bgPlatform, log, ...opts.bg?.claude ? { claude: opts.bg.claude } : {} });
  const templatesFor = async (dir) => {
    const configDir = configDirOf(await listRegistrations(), dir, bgPlatform);
    const userDir = configDir ?? path35.join(home, ".claude");
    const skills = bgPlatform !== "win32";
    const own = await listTemplates({ userDir, cwd: dir, skills });
    const plugins = async () => {
      try {
        const enabled = await listPlugins(dir, configDir);
        if (!enabled) return null;
        const list = await listPluginTemplates({ plugins: enabled, userDir, skills });
        return list.filter((t) => !own.some((o) => o.kind === t.kind && o.name === t.name));
      } catch (e) {
        log(`plugin start templates failed: ${e.message}`);
        return null;
      }
    };
    return { own, plugins };
  };
  const route = async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? "GET";
    if (p === "/api/templates" && method === "GET") {
      const dir = await startFolder(url.searchParams.get("cwd"));
      const { own, plugins } = await templatesFor(dir);
      const fromPlugins = await plugins();
      const body2 = { templates: [...own, ...fromPlugins ?? []], ...fromPlugins ? {} : { pluginsFailed: true }, ...bgPlatform === "win32" ? { skillsUnavailable: true } : {} };
      return sendJson(res, 200, body2);
    }
    if (p === "/api/sessions" && method === "POST") {
      const body2 = await readJsonBody(req);
      if (!body2 || typeof body2 !== "object" || Array.isArray(body2)) throw new HttpError(400, "invalid body");
      const { cwd, name, model, effort, worktree, template, permissionMode } = body2;
      const opt = (v) => v === void 0 || v === null || v === "";
      if (typeof cwd !== "string") throw new HttpError(400, "invalid folder");
      if (!opt(name) && !isSessionName(name)) throw new HttpError(400, "invalid name");
      if (!opt(model) && !isModel(model)) throw new HttpError(400, "invalid model");
      if (!opt(effort) && !isEffort(effort)) throw new HttpError(400, "invalid effort");
      if (!opt(worktree) && !isWorktreeName(worktree)) throw new HttpError(400, "invalid worktree name");
      const initialMode = opt(permissionMode) ? void 0 : toNewSessionMode(permissionMode);
      if (initialMode === null) throw new HttpError(400, "invalid permission mode", "invalid-mode");
      const tpl = template;
      if (!opt(tpl) && (typeof tpl !== "object" || Array.isArray(tpl) || !isTemplateKind(tpl?.kind) || !isTemplateName(tpl?.name))) {
        throw new HttpError(400, "invalid template");
      }
      const chosen = opt(tpl) ? void 0 : { kind: tpl.kind, name: tpl.name };
      if (chosen?.kind === "skill" && bgPlatform === "win32") throw new HttpError(400, "skills are not available on Windows yet", "template-unavailable");
      const dir = await startFolder(cwd);
      if (chosen) {
        const same2 = (t) => t.kind === chosen.kind && t.name === chosen.name;
        const { own, plugins } = await templatesFor(dir);
        if (!own.some(same2) && !(await plugins())?.some(same2)) throw new HttpError(400, "unknown template", "unknown-template");
      }
      if (!opt(worktree) && !await isGit(dir).catch(() => false)) throw new HttpError(400, "not a git folder", "not-git");
      requireClaude();
      const r = await start({
        cwd: dir,
        name: opt(name) ? void 0 : name,
        ...opt(worktree) ? {} : { worktree },
        model: opt(model) ? void 0 : model,
        effort: opt(effort) ? void 0 : effort,
        ...chosen?.kind === "agent" ? { agent: chosen.name } : {},
        ...initialMode ? { initialMode } : {},
        // A folder with no earlier session gets undefined: the default config dir, never passed explicitly
        // (see configDirFor, fix 291854c).
        configDir: configDirOf(await listRegistrations(), dir, bgPlatform)
      });
      if (!r.ok) {
        log(`new session in ${dir} failed: ${r.error}`);
        if (r.code === "claude-missing") throw claudeMissingHttp();
        if (r.code === "folder-missing") throw new HttpError(400, "the folder does not exist", "folder-missing");
        const code2 = bgRefusalCode(r.error);
        return sendJson(res, 502, code2 ? { error: r.error, code: code2 } : { error: r.error });
      }
      fanOut({ type: "sessions" });
      if (chosen?.kind === "skill") {
        if (!r.bgId) {
          log(`start template /${chosen.name}: claude --bg showed no session id`);
          return sendJson(res, 201, { ok: true, template: "not-typed" });
        }
        void typeWhenReady(r.bgId, `/${chosen.name}`, {
          listLive,
          isConnected: async (sid) => {
            try {
              assertSessionId(sid);
            } catch {
              return false;
            }
            const reg = await getRegistration(sid);
            return !!reg && isActive(reg);
          },
          blocked: typeBlocked,
          type,
          typing,
          sleep: sleep3,
          now,
          signal: watches.signal,
          log,
          intervalMs: watch.intervalMs,
          timeoutMs: watch.timeoutMs
        });
        return sendJson(res, 201, { ok: true, bgId: r.bgId, template: "pending" });
      }
      return sendJson(res, 201, { ok: true, bgId: r.bgId });
    }
    if (p === "/api/plugin-update" && method === "POST") {
      req.resume();
      const install = updates?.install() ?? null;
      if (!install) throw new HttpError(409, "the hub does not run from an installed plugin", "no-install");
      if (updating) throw new HttpError(409, "an update is under way", "update-running");
      updating = true;
      let swap = null;
      try {
        let body2;
        if (install.kind === "marketplace") {
          const dir = claudeDirArg(install.configDir);
          body2 = await finishUpdate(await runMarketplaceUpdate(dir), dir, false);
        } else {
          const result = await runFolderUpdate(install);
          if (result.outcome === "updated") swap = install;
          body2 = await finishUpdate(result, void 0, swap !== null);
        }
        sendJson(res, 200, body2);
      } finally {
        updating = false;
      }
      if (swap) updates.swapHub(swap);
      return;
    }
    if (p === "/api/background/stopped" && method === "GET") {
      requireClaude();
      const list = await listStopped();
      if (list === null) throw new HttpError(503, "could not list background sessions");
      return sendJson(res, 200, { sessions: list });
    }
    const bgConnect = /^\/api\/background\/([^/]+)\/connect$/.exec(p);
    if (bgConnect && method === "POST") {
      req.resume();
      const id = bgConnect[1];
      if (!isBgId(id)) throw new HttpError(400, "invalid background session id");
      if (bgPlatform === "win32") throw new HttpError(501, "not available on Windows yet");
      const live = await listLive();
      if (live === null) throw liveFailed();
      const l = live.find((x) => x.kind === "background" && x.bgId === id);
      if (!l) throw new HttpError(404, "no such background session");
      try {
        assertSessionId(l.sessionId);
      } catch {
        throw new HttpError(404, "no such background session");
      }
      const reg = await getRegistration(l.sessionId);
      if (reg && isActive(reg)) throw new HttpError(409, "already connected", "already-connected");
      if (terminals.isOpen(id)) throw new HttpError(409, "a terminal is open", "terminal-open");
      if (l.status !== "idle") throw new HttpError(409, "session is busy", "busy");
      const key = `bg:${id}`;
      const last = connectTries.get(id);
      if (typing.has(key) || last !== void 0 && now() - last < CONNECT_COOLDOWN_MS) throw new HttpError(429, "connect already under way", "connecting");
      for (const [k, at] of connectTries) if (now() - at >= CONNECT_COOLDOWN_MS) connectTries.delete(k);
      typing.add(key);
      connectTries.set(id, now());
      try {
        await type(id, RESUME_PROMPT);
      } catch (e) {
        connectTries.delete(id);
        if (e instanceof CommandUnsupportedError) throw new HttpError(501, "not available on Windows yet");
        if (e instanceof ClaudeMissingError) {
          log(`connect of ${id} failed: ${e.message}`);
          throw claudeMissingHttp();
        }
        log(`connect of ${id} failed: ${e.message}`);
        throw new HttpError(502, "could not type the command", "type-failed");
      } finally {
        typing.delete(key);
      }
      return sendJson(res, 200, { ok: true });
    }
    const bgRm = /^\/api\/background\/([^/]+)\/rm$/.exec(p);
    if (bgRm && method === "POST") {
      req.resume();
      const id = bgRm[1];
      if (!isBgId(id)) throw new HttpError(400, "invalid background session id");
      requireClaude();
      const list = await listStopped();
      if (list === null) throw new HttpError(503, "could not list background sessions");
      const s = list.find((x) => x.bgId === id);
      if (!s) throw new HttpError(409, "not a stopped background session", "not-stopped");
      await runManage("rm", id, void 0);
      let reg = null;
      try {
        assertSessionId(s.sessionId);
        reg = await getRegistration(s.sessionId);
      } catch {
        reg = null;
      }
      if (reg && !isRemoved(reg) && !isActive(reg)) await markRemoved(s.sessionId);
      fanOut({ type: "sessions" });
      return sendJson(res, 200, { ok: true });
    }
    const bgRespawn = /^\/api\/background\/([^/]+)\/respawn$/.exec(p);
    if (bgRespawn && method === "POST") {
      req.resume();
      const id = bgRespawn[1];
      if (!isBgId(id)) throw new HttpError(400, "invalid background session id");
      requireClaude();
      const list = await listStopped();
      if (list === null) throw new HttpError(503, "could not list background sessions");
      if (!list.some((x) => x.bgId === id && x.state === "blocked")) {
        throw new HttpError(409, "not a background session stopped at Needs input", "not-parked");
      }
      await runManage("respawn", id, void 0);
      provider.expectLiveChange?.();
      fanOut({ type: "sessions" });
      return sendJson(res, 200, { ok: true });
    }
    return false;
  };
  const session = async ({ req, res, method, sid, m }) => {
    if (m[2] === "command" && method === "POST") {
      const body2 = await readJsonBody(req);
      const text = body2 && typeof body2 === "object" && !Array.isArray(body2) ? body2.text : void 0;
      if (!isValidCommand(text)) throw new HttpError(400, "invalid command");
      const cc = isCcCommand(text);
      if (cc !== null && cc !== "on") throw new HttpError(403, "/cc settings change only in the terminal");
      if (sideQuestionOf(text) !== null) throw new HttpError(409, "ask it as a side question", "side-question");
      const reg = await getRegistration(sid);
      if (!reg || !isActive(reg)) throw new HttpError(404, "no such session");
      if (bgPlatform === "win32") throw new HttpError(501, "not available on Windows yet");
      const live = await listLive();
      if (live === null) throw liveFailed();
      const l = live.find((x) => x.sessionId === sid);
      if (!l || l.kind !== "background" || !l.bgId) throw new HttpError(404, "not a background session");
      const blocked = await typeBlocked(sid, { ...l, bgId: l.bgId });
      if (blocked === "terminal-open") throw new HttpError(409, "a terminal is open", "terminal-open");
      if (blocked) throw new HttpError(409, "session is busy");
      typing.add(sid);
      const typedAt = (/* @__PURE__ */ new Date()).toISOString();
      try {
        await type(l.bgId, text);
      } catch (e) {
        if (e instanceof CommandUnsupportedError) throw new HttpError(501, "not available on Windows yet");
        log(`command for ${sid} failed: ${e.message}`);
        if (e instanceof ClaudeMissingError) throw claudeMissingHttp();
        throw new HttpError(502, "could not type the command");
      } finally {
        typing.delete(sid);
      }
      return sendJson(res, 200, { ok: true, typedAt });
    }
    if (m[2] === "permission-mode" && method === "POST") {
      const body2 = await readJsonBody(req);
      const target = toTarget(body2 && typeof body2 === "object" && !Array.isArray(body2) ? body2.mode : void 0);
      if (!target) throw new HttpError(400, "invalid mode", "invalid-mode");
      if (target === "bypassPermissions") throw new HttpError(403, "bypass permissions is switched only in terminal mode", "bypass-terminal-only");
      const reg = await getRegistration(sid);
      if (!reg || !isActive(reg)) throw new HttpError(404, "no such session");
      if (bgPlatform === "win32") throw new HttpError(501, "not available on Windows yet");
      const live = await listLive();
      if (live === null) throw liveFailed();
      const l = live.find((x) => x.sessionId === sid);
      if (!l || l.kind !== "background" || !l.bgId) throw new HttpError(409, "not a background session", "not-background");
      const blocked = await typeBlocked(sid, { ...l, bgId: l.bgId });
      if (blocked === "terminal-open") throw new HttpError(409, "a terminal is open", "terminal-open");
      if (blocked) throw new HttpError(409, "session is busy", "busy");
      typing.add(sid);
      let r;
      try {
        const a = await attachScreen(l.bgId);
        try {
          r = await runSwitch(a.screen, target);
        } finally {
          a.close();
        }
      } catch (e) {
        if (e instanceof CommandUnsupportedError) throw new HttpError(501, "not available on Windows yet");
        log(`permission mode of ${sid} to ${target} failed: ${e.message}`);
        if (e instanceof ClaudeMissingError) throw claudeMissingHttp();
        throw new HttpError(502, "could not reach the session", "not-confirmed");
      } finally {
        typing.delete(sid);
      }
      log(modeLogLine(sid, target, r));
      await storeModeResult(sid, r, fanOut, log);
      const answer = modeAnswer(r);
      return sendJson(res, answer.status, answer.body);
    }
    if (m[2] === "plugin-update" && method === "POST") {
      req.resume();
      const reg = await getRegistration(sid);
      if (!reg || isRemoved(reg)) throw new HttpError(404, "no such session");
      if (updating) throw new HttpError(409, "an update is under way", "update-running");
      updating = true;
      let swap = null;
      try {
        let result = await runMarketplaceUpdate(reg.configDir);
        const install = result.outcome === "folder" ? updates?.install() ?? null : null;
        if (install?.kind === "folder") {
          result = await runFolderUpdate(install);
          if (result.outcome === "updated") swap = install;
        }
        sendJson(res, 200, await finishUpdate(result, reg.configDir, swap !== null));
      } finally {
        updating = false;
      }
      if (swap) updates.swapHub(swap);
      return;
    }
    if ((m[2] === "stop" || m[2] === "respawn" || m[2] === "rm") && method === "POST") {
      req.resume();
      const action = m[2];
      const reg = await getRegistration(sid);
      if (!reg || isRemoved(reg)) throw new HttpError(404, "no such session");
      requireClaude();
      let bgId;
      if (isActive(reg)) {
        const live = await listLive();
        if (live === null) throw liveFailed();
        const l = live.find((x) => x.sessionId === sid);
        if (l && l.kind === "background" && l.bgId) bgId = l.bgId;
        else if (action !== "rm" || l) throw new HttpError(409, "not a background session", "not-background");
      } else if (action !== "rm") throw new HttpError(409, "session is disconnected", "session-disconnected");
      if (!bgId) {
        const stopped = await listStopped();
        if (stopped === null) throw new HttpError(503, "could not list background sessions");
        bgId = stopped.find((x) => x.sessionId === sid)?.bgId;
        if (!bgId) throw new HttpError(409, "not a background session", "not-background");
      }
      await runManage(action, bgId, reg.configDir);
      if (action === "stop") await markDisconnected(sid, "exited");
      else if (action === "rm") await markRemoved(sid);
      else provider.expectRestart?.(sid);
      fanOut({ type: "sessions" });
      return sendJson(res, 200, { ok: true });
    }
    if (m[2] === "open-terminal" && method === "POST") {
      req.resume();
      const reg = await getRegistration(sid);
      if (!reg || isRemoved(reg)) throw new HttpError(404, "no such session");
      if (!isActive(reg)) throw new HttpError(409, "session is disconnected", "session-disconnected");
      const live = await listLive();
      if (live === null) throw liveFailed();
      const l = live.find((x) => x.sessionId === sid);
      if (!l || l.kind !== "background" || !l.bgId) throw new HttpError(409, "not a background session", "not-background");
      let r;
      try {
        r = await openTerm({ bgId: l.bgId, cwd: reg.cwd, configDir: reg.configDir });
      } catch (e) {
        r = { ok: false, code: "spawn-failed", error: e.message };
      }
      if (!r.ok) {
        log(`open terminal for ${sid} failed: ${r.error}`);
        if (r.code === "folder-missing") throw new HttpError(409, "the session folder no longer exists", "folder-missing");
        if (r.code === "claude-missing") throw claudeMissingHttp();
        throw new HttpError(502, r.code === "no-terminal" ? "no terminal program found" : "could not open a terminal", r.code);
      }
      return sendJson(res, 200, { ok: true });
    }
    return false;
  };
  return { route, session, stop: () => watches.abort() };
}

// src/hub/routes/sidePanel.ts
import os17 from "node:os";
import fs39 from "node:fs/promises";
import path37 from "node:path";

// src/hub/sessionFiles.ts
import fs38 from "node:fs/promises";
import path36 from "node:path";

// src/shared/fileTypes.ts
var MARKDOWN_EXTENSIONS = ["md", "markdown"];
var IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp"];
var TEXT_EXTENSIONS = [
  "ts",
  "tsx",
  "mts",
  "cts",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "json",
  "jsonc",
  "css",
  "scss",
  "sass",
  "less",
  "html",
  "htm",
  "vue",
  "svelte",
  "astro",
  "py",
  "rb",
  "php",
  "go",
  "rs",
  "java",
  "kt",
  "kts",
  "scala",
  "swift",
  "dart",
  "lua",
  "c",
  "h",
  "cc",
  "cpp",
  "cxx",
  "hpp",
  "cs",
  "sh",
  "bash",
  "zsh",
  "fish",
  "ps1",
  "sql",
  "graphql",
  "gql",
  "proto",
  "yaml",
  "yml",
  "toml",
  "xml",
  "txt",
  "log",
  "csv",
  "tsv"
];
var PDF_EXTENSIONS = ["pdf"];
var KIND = new Map([
  ...MARKDOWN_EXTENSIONS.map((e) => [e, "markdown"]),
  ...IMAGE_EXTENSIONS.map((e) => [e, "image"]),
  ...TEXT_EXTENSIONS.map((e) => [e, "text"]),
  ...PDF_EXTENSIONS.map((e) => [e, "pdf"])
]);
var PANEL_EXTENSIONS = [...KIND.keys()].sort((a, b) => b.length - a.length);
function panelFileKind(name) {
  const m = /\.([A-Za-z0-9]+)$/.exec(name);
  return m && KIND.get(m[1].toLowerCase()) || null;
}

// src/hub/sessionFiles.ts
var MAX_MARKDOWN_BYTES = 2 * 1024 * 1024;
var MAX_IMAGE_BYTES = 10 * 1024 * 1024;
var MAX_TEXT_BYTES = 1024 * 1024;
var MAX_PDF_BYTES = 20 * 1024 * 1024;
var BINARY_SNIFF = 8e3;
var MAX_PATH2 = 4096;
var MAX_EXISTS = 200;
var MARKDOWN = { kind: "markdown", type: "text/markdown; charset=utf-8", max: MAX_MARKDOWN_BYTES };
var TEXT = { kind: "text", type: "text/plain; charset=utf-8", max: MAX_TEXT_BYTES };
var PDF = { kind: "pdf", type: "application/pdf", max: MAX_PDF_BYTES };
var IMAGES = {
  ".png": { kind: "image", type: "image/png", max: MAX_IMAGE_BYTES, image: "png" },
  ".jpg": { kind: "image", type: "image/jpeg", max: MAX_IMAGE_BYTES, image: "jpg" },
  ".jpeg": { kind: "image", type: "image/jpeg", max: MAX_IMAGE_BYTES, image: "jpg" },
  ".gif": { kind: "image", type: "image/gif", max: MAX_IMAGE_BYTES, image: "gif" },
  ".webp": { kind: "image", type: "image/webp", max: MAX_IMAGE_BYTES, image: "webp" }
};
var MESSAGES2 = {
  invalid: "invalid file path",
  type: "file type not supported",
  outside: "file outside the session folder",
  "not-found": "no such file",
  "too-large": "file too large",
  denied: "permission denied",
  private: "private file"
};
var SessionFileError = class extends Error {
  constructor(code2) {
    super(MESSAGES2[code2]);
    this.code = code2;
    this.name = "SessionFileError";
  }
  code;
};
var errCode2 = (e) => e?.code;
function typeOf(p) {
  const ext = path36.extname(p).toLowerCase();
  switch (ext && panelFileKind(ext)) {
    case "markdown":
      return MARKDOWN;
    case "text":
      return TEXT;
    case "pdf":
      return PDF;
    case "image":
      return IMAGES[ext];
    default:
      return void 0;
  }
}
var isPdf = (b) => b.subarray(0, 5).toString("latin1") === "%PDF-";
async function realRoots(folders) {
  const out = [];
  for (const g of folders) {
    try {
      out.push({ given: path36.resolve(g), real: await fs38.realpath(g) });
    } catch {
    }
  }
  return out;
}
var SECRET_NAME = /^\.env(?:\.|$)|\.(?:pem|key)(?:\.|$)|^id_(?:rsa|dsa|ecdsa|ed25519)|credentials|^\.(?:netrc|npmrc|pypirc)(?:\.|$)/i;
function isPrivate(p, homes) {
  if (SECRET_NAME.test(path36.basename(p))) return true;
  for (const h of homes) {
    if (!isInside(h, p)) continue;
    const first = path36.relative(h, p).split(path36.sep)[0];
    if (first.startsWith(".") && first !== "." && first !== "..") return true;
  }
  return false;
}
var SYSTEM_FOLDER = { win32: "appdata", darwin: "library" };
function systemFolderOf(p, ctx) {
  const name = SYSTEM_FOLDER[ctx.platform];
  if (!name) return null;
  for (const h of ctx.homes) {
    if (!isInside(h, p)) continue;
    const first = path36.relative(h, p).split(path36.sep)[0];
    if (first.toLowerCase() === name) return path36.join(h, first);
  }
  return null;
}
async function context(r) {
  const homes = [];
  if (r.home) {
    homes.push(path36.resolve(r.home));
    try {
      homes.push(await fs38.realpath(r.home));
    } catch {
    }
  }
  return { roots: await realRoots(r.roots), open: await realRoots(r.open ?? []), homes, platform: r.platform ?? process.platform };
}
function assertNotPrivate(p, ctx, which) {
  if (insideAny(ctx.open, p, which)) return;
  if (isPrivate(p, ctx.homes)) throw new SessionFileError("private");
  const sys = systemFolderOf(p, ctx);
  const own = (root) => isInside(sys, root) && isInside(root, p);
  if (sys && !ctx.roots.some((r) => own(r.given) || own(r.real))) throw new SessionFileError("private");
}
var insideAny = (roots, p, which) => roots.some((r) => which !== "real" && isInside(r.given, p) || which !== "given" && isInside(r.real, p));
async function assertAncestorInside2(given, roots) {
  let dir = path36.dirname(given);
  for (; ; ) {
    try {
      const real = await fs38.realpath(dir);
      if (!insideAny(roots, real, "real")) throw new SessionFileError("outside");
      return;
    } catch (e) {
      if (e instanceof SessionFileError) throw e;
      const parent = path36.dirname(dir);
      if (parent === dir) return;
      dir = parent;
    }
  }
}
async function resolve(p, r, ctx) {
  const roots = ctx.roots;
  if (typeof p !== "string" || !p || p.length > MAX_PATH2 || p.includes("\0")) throw new SessionFileError("invalid");
  const given = path36.resolve(r.base, p);
  const ft = typeOf(given);
  if (!ft) throw new SessionFileError("type");
  if (!insideAny(roots, given, "both")) throw new SessionFileError("outside");
  assertNotPrivate(given, ctx, "given");
  let real;
  try {
    real = await fs38.realpath(given);
  } catch (e) {
    if (errCode2(e) === "EACCES" || errCode2(e) === "EPERM") throw new SessionFileError("denied");
    await assertAncestorInside2(given, roots);
    throw new SessionFileError("not-found");
  }
  if (!insideAny(roots, real, "real")) throw new SessionFileError("outside");
  if (typeOf(real) !== ft) throw new SessionFileError("type");
  assertNotPrivate(real, ctx, "real");
  let size;
  try {
    const st = await fs38.stat(real);
    if (!st.isFile()) throw new SessionFileError("not-found");
    size = st.size;
  } catch (e) {
    if (e instanceof SessionFileError) throw e;
    throw new SessionFileError(errCode2(e) === "EACCES" ? "denied" : "not-found");
  }
  if (size > ft.max) throw new SessionFileError("too-large");
  return { real, ft, size };
}
async function readCapped(file, max) {
  const fh = await fs38.open(file, "r");
  try {
    const buf = Buffer.alloc(max);
    let n = 0;
    while (n < max) {
      const { bytesRead } = await fh.read(buf, n, max - n, n);
      if (bytesRead === 0) break;
      n += bytesRead;
    }
    return buf.subarray(0, n);
  } finally {
    await fh.close();
  }
}
async function readSessionFile(p, r) {
  const { real, ft, size } = await resolve(p, r, await context(r));
  let data;
  try {
    data = await readCapped(real, Math.min(ft.max, size));
  } catch (e) {
    if (e instanceof SessionFileError) throw e;
    throw new SessionFileError(errCode2(e) === "EACCES" ? "denied" : "not-found");
  }
  if (ft.image && sniffImage(data) !== ft.image) throw new SessionFileError("type");
  if (ft === PDF && !isPdf(data)) throw new SessionFileError("type");
  if (ft === TEXT && data.subarray(0, BINARY_SNIFF).includes(0)) throw new SessionFileError("type");
  return { data, type: ft.type, kind: ft.kind };
}
async function existingSessionFiles(ps, r) {
  if (!Array.isArray(ps)) return [];
  const ctx = await context(r);
  const asked = [...new Set(ps.slice(0, MAX_EXISTS).filter((p) => typeof p === "string"))];
  const out = [];
  for (const p of asked) {
    try {
      await resolve(p, r, ctx);
      out.push(p);
    } catch {
    }
  }
  return out;
}
var MAX_LIST_ENTRIES = 500;
var isUnlisted = (name) => name.startsWith(".") || name === "node_modules" || SECRET_NAME.test(name);
function hasUnlistedSegment(root, p) {
  if (!isInside(root, p)) return false;
  const rel = path36.relative(root, p);
  return rel !== "" && rel.split(path36.sep).some(isUnlisted);
}
var byDirThenName = (a, b) => {
  if (a.dir !== b.dir) return a.dir ? -1 : 1;
  const x = a.name.toLowerCase();
  const y = b.name.toLowerCase();
  return x < y ? -1 : x > y ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
};
async function listSessionFolder(rel, r, limit = MAX_LIST_ENTRIES) {
  if (typeof rel !== "string" || rel.length > MAX_PATH2 || rel.includes("\0")) throw new SessionFileError("invalid");
  if (path36.isAbsolute(rel) || path36.win32.isAbsolute(rel)) throw new SessionFileError("outside");
  const ctx = await context({ ...r, roots: [r.base], open: [] });
  const root = ctx.roots[0];
  if (!root) throw new SessionFileError("not-found");
  const given = path36.resolve(r.base, rel);
  if (!isInside(root.given, given) && !isInside(root.real, given)) throw new SessionFileError("outside");
  if (hasUnlistedSegment(root.given, given) || hasUnlistedSegment(root.real, given) || isPrivate(given, ctx.homes)) {
    throw new SessionFileError("private");
  }
  let dir;
  try {
    dir = await fs38.realpath(given);
  } catch (e) {
    if (errCode2(e) === "EACCES" || errCode2(e) === "EPERM") throw new SessionFileError("denied");
    await assertAncestorInside2(given, ctx.roots);
    throw new SessionFileError("not-found");
  }
  if (!isInside(root.real, dir)) throw new SessionFileError("outside");
  if (hasUnlistedSegment(root.real, dir) || isPrivate(dir, ctx.homes)) throw new SessionFileError("private");
  let dirents;
  try {
    if (!(await fs38.stat(dir)).isDirectory()) throw new SessionFileError("not-found");
    dirents = await fs38.readdir(dir, { withFileTypes: true });
  } catch (e) {
    if (e instanceof SessionFileError) throw e;
    throw new SessionFileError(errCode2(e) === "EACCES" || errCode2(e) === "EPERM" ? "denied" : "not-found");
  }
  const relDir = path36.relative(root.given, given).split(path36.sep).filter(Boolean).join("/");
  const entries2 = [];
  for (const d of dirents) {
    if (isUnlisted(d.name)) continue;
    const full = path36.join(dir, d.name);
    if (isPrivate(full, ctx.homes)) continue;
    let isDir2;
    if (d.isDirectory()) isDir2 = true;
    else if (d.isFile()) isDir2 = false;
    else if (d.isSymbolicLink()) {
      try {
        const target = await fs38.realpath(full);
        if (!isInside(root.real, target) || hasUnlistedSegment(root.real, target) || isPrivate(target, ctx.homes)) continue;
        const st = await fs38.stat(target);
        if (st.isDirectory()) isDir2 = true;
        else if (st.isFile()) isDir2 = false;
        else continue;
      } catch {
        continue;
      }
    } else continue;
    entries2.push({ name: d.name, path: relDir ? `${relDir}/${d.name}` : d.name, dir: isDir2 });
  }
  entries2.sort(byDirThenName);
  return { path: relDir, entries: entries2.slice(0, limit), truncated: entries2.length > limit };
}

// src/hub/sessionScreen.ts
var import_headless3 = __toESM(require_xterm_headless(), 1);
import { spawn as nodeSpawn6 } from "node:child_process";
import os16 from "node:os";
var MAX_SCREEN_CHARS = 2e5;
var MAX_BYTES = 512 * 1024;
var TIMEOUT_MS = 1e4;
function cleanScreen(raw, secrets) {
  let s = redactSecretShapes(stripTerminalCodes(raw));
  for (const secret of secrets) if (secret && secret.length >= 8) s = s.split(secret).join("[redacted]");
  s = redactSecretPieces(s.split("\n").map((l) => l.trimEnd()).join("\n"), secrets);
  s = redactAppSecrets(s, secrets).split("\n").map((l) => l.trimEnd()).join("\n").replace(/\n+$/, "");
  return s.length > MAX_SCREEN_CHARS ? s.slice(s.length - MAX_SCREEN_CHARS) : s;
}
var MAX_RENDER_BYTES = 512 * 1024;
var RENDER_TIMEOUT_MS = 5e3;
var MIN_COLS2 = 200;
var MIN_ROWS2 = 50;
var MAX_COLS2 = 400;
var MAX_ROWS2 = 200;
var MIN_SECRET_PIECE = 6;
var CUP = /\x1b\[(\d*)(?:;(\d*))?[Hf]/g;
var VPA = /\x1b\[(\d+)d/g;
var CHA = /\x1b\[(\d+)[G`]/g;
function screenSize(raw) {
  let rows = MIN_ROWS2;
  let cols = MIN_COLS2;
  for (const m of raw.matchAll(CUP)) {
    rows = Math.max(rows, Number(m[1] || 1));
    cols = Math.max(cols, Number(m[2] || 1));
  }
  for (const m of raw.matchAll(VPA)) rows = Math.max(rows, Number(m[1]));
  for (const m of raw.matchAll(CHA)) cols = Math.max(cols, Number(m[1]));
  return { cols: Math.min(cols, MAX_COLS2), rows: Math.min(rows, MAX_ROWS2) };
}
async function renderScreen(raw, size = screenSize(raw)) {
  const data = raw.length > MAX_RENDER_BYTES ? raw.slice(raw.length - MAX_RENDER_BYTES) : raw;
  const term = new import_headless3.default.Terminal({ cols: size.cols, rows: size.rows, scrollback: 0, convertEol: true, logLevel: "off", allowProposedApi: true });
  try {
    await new Promise((resolve2, reject) => {
      const timer = setTimeout(() => reject(new Error("the screen took too long to draw")), RENDER_TIMEOUT_MS);
      term.write(data, () => {
        clearTimeout(timer);
        resolve2();
      });
    });
    const buf = term.buffer.active;
    const lines2 = [];
    for (let y = buf.baseY; y < buf.baseY + term.rows; y++) {
      const line = buf.getLine(y);
      if (!line) continue;
      const text = line.translateToString(true);
      if (line.isWrapped && lines2.length > 0) lines2[lines2.length - 1] += text;
      else lines2.push(text);
    }
    const out = lines2.map((l) => l.trimEnd());
    while (out.length > 0 && out[out.length - 1] === "") out.pop();
    while (out.length > 0 && out[0] === "") out.shift();
    return out.join("\n");
  } finally {
    term.dispose();
  }
}
async function screenText(raw, secrets, size) {
  let screen;
  try {
    screen = await renderScreen(raw, size);
  } catch {
    screen = raw;
  }
  return cleanScreen(screen, secrets);
}
function redactSecretPieces(s, secrets) {
  const long = secrets.filter((x) => x && x.length > MIN_SECRET_PIECE);
  if (long.length === 0) return s;
  return s.split("\n").map((line) => {
    for (const secret of long) {
      for (let k = secret.length - 1; k >= MIN_SECRET_PIECE; k--) {
        if (line.endsWith(secret.slice(0, k))) {
          line = line.slice(0, line.length - k) + "[redacted]";
          break;
        }
      }
      const indent = line.length - line.trimStart().length;
      for (let k = secret.length - 1; k >= MIN_SECRET_PIECE; k--) {
        if (line.startsWith(secret.slice(secret.length - k), indent)) {
          line = line.slice(0, indent) + "[redacted]" + line.slice(indent + k);
          break;
        }
      }
    }
    return line;
  }).join("\n");
}
function readScreen(bgId, deps = {}) {
  if (!isBgId(bgId)) return Promise.reject(new Error("invalid background session id"));
  const platform = deps.platform ?? process.platform;
  if (platform === "win32") return Promise.reject(new Error("the session screen is not available on Windows yet"));
  const spawn3 = deps.spawn ?? nodeSpawn6;
  const claude = (deps.claude ?? resolveClaude)();
  if (!claude) return Promise.reject(new ClaudeMissingError());
  const max = deps.maxBytes ?? MAX_BYTES;
  return new Promise((resolve2, reject) => {
    let chunks = [];
    let size = 0;
    let done = false;
    let child;
    const finish = (err, out) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve2(out ?? "");
    };
    try {
      child = spawn3(claude, ["logs", bgId], {
        cwd: os16.homedir(),
        env: { ...cleanEnv(deps.env ?? process.env, configDirFor(deps.configDir, void 0, platform)), COLUMNS: "200" },
        shell: false,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"]
      });
    } catch {
      return reject(new Error("could not run claude logs"));
    }
    const timer = setTimeout(() => {
      child.kill();
      finish(new Error("claude logs did not answer"));
    }, deps.timeoutMs ?? TIMEOUT_MS);
    child.stdout?.on("data", (d) => {
      const b = Buffer.isBuffer(d) ? d : Buffer.from(d);
      chunks.push(b);
      size += b.length;
      if (size > 2 * max) {
        const all = Buffer.concat(chunks);
        chunks = [all.subarray(all.length - max)];
        size = max;
      }
    });
    child.stderr?.resume();
    child.on("error", () => finish(new Error("could not run claude logs")));
    child.on("close", (code2) => {
      if (code2 !== 0) return finish(new Error("claude logs failed"));
      const all = Buffer.concat(chunks);
      finish(null, all.subarray(Math.max(0, all.length - max)).toString("utf8"));
    });
  });
}

// src/hub/routes/sidePanel.ts
async function folderGone(dir) {
  try {
    return !(await fs39.stat(dir)).isDirectory();
  } catch (e) {
    const code2 = e.code;
    return code2 === "ENOENT" || code2 === "ENOTDIR";
  }
}
function createSidePanelRoutes(ctx) {
  const { opts, token, log, now, bgPlatform, listLive, liveFailed } = ctx;
  const screenOf = opts.bg?.screen ?? ((bgId, configDir) => readScreen(bgId, { configDir, platform: bgPlatform }));
  const lives = new LiveCache(listLive, now);
  const sessionFolder = async (sid, registered) => {
    try {
      const live = await lives.live(false, LIVE_TTL_MS);
      if (!live.ok) return registered;
      const cwd = live.list.find((x) => x.sessionId === sid)?.cwd;
      return typeof cwd === "string" && cwd !== "" && path37.isAbsolute(cwd) ? cwd : registered;
    } catch {
      return registered;
    }
  };
  const assertFolderThere = async (base, asked, attachments) => {
    const rel = path37.relative(attachments, path37.resolve(base, asked));
    const inAttachments = rel === "" || !rel.startsWith("..") && !path37.isAbsolute(rel);
    if (!inAttachments && await folderGone(base)) throw new HttpError(404, "session folder not found", "folder-gone", { folder: base });
  };
  return async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? "GET";
    const sp = /^\/api\/sessions\/([^/]+)\/(file|files\/exists|files\/list|subagents|subagents\/([^/]+)\/events|screen)$/.exec(p);
    if (sp) {
      let sid;
      try {
        sid = decodeURIComponent(sp[1]);
        assertSessionId(sid);
      } catch {
        req.resume();
        throw new HttpError(404, "no such session", "no-session");
      }
      const reg = await getRegistration(sid);
      if (!reg || isRemoved(reg)) {
        req.resume();
        throw new HttpError(404, "no such session", "no-session");
      }
      const fileRoute = sp[2] === "file" || sp[2] === "files/list" || sp[2] === "files/exists";
      const base = fileRoute ? await sessionFolder(sid, reg.cwd) : reg.cwd;
      const attachments = sessionAttachmentsDir(sid);
      const roots = { base, roots: [base, attachments], home: opts.bg?.home ?? os17.homedir(), open: [attachments] };
      const asked = url.searchParams.get("path") ?? "";
      if (sp[2] === "file" && method === "GET") {
        await assertFolderThere(base, asked, attachments);
        try {
          const f = await readSessionFile(asked, roots);
          res.writeHead(200, {
            "Content-Type": f.type,
            "Content-Length": f.data.length,
            "Content-Security-Policy": "default-src 'none'; sandbox"
          });
          return void res.end(f.data);
        } catch (e) {
          if (e instanceof SessionFileError) throw fileHttpError(e);
          throw e;
        }
      }
      if (sp[2] === "files/list" && method === "GET") {
        await assertFolderThere(base, "", attachments);
        try {
          return sendJson(res, 200, await listSessionFolder(asked, roots));
        } catch (e) {
          if (e instanceof SessionFileError) throw fileHttpError(e);
          throw e;
        }
      }
      if (sp[2] === "files/exists" && method === "POST") {
        const body2 = await readJsonBody(req);
        if (!body2 || typeof body2 !== "object" || !Array.isArray(body2.paths)) throw new HttpError(400, "invalid body");
        return sendJson(res, 200, { exists: await existingSessionFiles(body2.paths, roots) });
      }
      if (sp[2] === "screen" && method === "GET") {
        if (!isActive(reg)) throw new HttpError(409, "session is disconnected", "session-disconnected");
        if (bgPlatform === "win32") throw new HttpError(501, "not available on Windows yet");
        const live = await listLive();
        if (live === null) throw liveFailed();
        const l = live.find((x) => x.sessionId === sid);
        if (!l || l.kind !== "background" || !l.bgId) throw new HttpError(409, "not a background session", "not-background");
        let raw;
        try {
          raw = await screenOf(l.bgId, reg.configDir);
        } catch (e) {
          log(`screen of ${sid} failed: ${e.message}`);
          if (e instanceof ClaudeMissingError) throw claudeMissingHttp();
          throw new HttpError(502, "could not read the session screen");
        }
        const secret = await loadSecret({ tries: 1 });
        const secrets = [token, ...trustedKeys(reg), ...secret.ok ? [secret.secret] : []];
        return sendJson(res, 200, { text: await screenText(raw, secrets) });
      }
      if (sp[2] === "subagents" && method === "GET") {
        return sendJson(res, 200, { subagents: await listSubagents(subagentsDir(reg.transcriptPath, sid), { now }) });
      }
      if (sp[3] !== void 0 && method === "GET") {
        let id;
        try {
          id = decodeURIComponent(sp[3]);
        } catch {
          throw new HttpError(404, "not found");
        }
        if (!isAgentId(id)) throw new HttpError(404, "not found");
        const secret = await loadSecret({ tries: 1 });
        const secrets = [token, ...trustedKeys(reg), ...secret.ok ? [secret.secret] : []];
        const events = await subagentEvents(subagentsDir(reg.transcriptPath, sid), id, () => secrets);
        if (!events) throw new HttpError(404, "no such subagent");
        return sendJson(res, 200, events);
      }
      req.resume();
      throw new HttpError(404, "not found");
    }
    return false;
  };
}

// src/hub/routes/sideQuestions.ts
import crypto12 from "node:crypto";

// src/hub/sideQuestion.ts
var import_headless4 = __toESM(require_xterm_headless(), 1);
var import_addon_unicode113 = __toESM(require_addon_unicode11(), 1);
import { spawn as nodeSpawn7 } from "node:child_process";
import fs40 from "node:fs/promises";
import os18 from "node:os";

// src/hub/sideScreen.ts
var RULE = /^─{8,}[^│]*$/;
var MENU_CURSOR = /^\s+❯\s/;
var MENU_ROWS2 = 15;
var HELD = /Send or clear your message to answer/;
function promptBox(rows) {
  for (let bottom = rows.length - 1; bottom >= 2; bottom--) {
    if (!RULE.test(rows[bottom])) continue;
    for (let top = bottom - 1; top >= 0; top--) if (RULE.test(rows[top])) return /^❯(?:\s|$)/.test(rows[top + 1] ?? "") && top + 1 < bottom ? { top, bottom } : null;
    return null;
  }
  return null;
}
function lastRow(rows, is) {
  for (let i = rows.length - 1; i >= 0; i--) if (is(rows[i])) return i;
  return -1;
}
var CHAT_INPUT = /│ ❯(?:\s|$)/;
var PANEL_RULE = /│─{8,}\s*$/;
function readChat(s) {
  const { rows } = s;
  for (let i = rows.length - 2; i >= 1; i--) {
    const col = rows[i].search(CHAT_INPUT);
    if (col < 0 || rows[i - 1].search(PANEL_RULE) !== col || rows[i + 1].search(PANEL_RULE) !== col) continue;
    const hint = rows[i + 2]?.slice(col + 1) ?? "";
    const focused = /ctrl\+x x to close/.test(hint);
    if (!focused && !/to type here/.test(hint)) return null;
    const lines2 = [];
    for (let r = i - 2; r >= 0; r--) {
      const edge = rows[r].indexOf("\u2502", col);
      if (edge < 0 || edge > col + 12) break;
      lines2.unshift(rows[r].slice(edge + 1).replace(/\s✕\s*$/, "").trim());
    }
    const body2 = lines2.filter((r) => r && !/^(?:↑ \d+ more)?(?: · )?(?:↓ \d+ more)?$/.test(r));
    const typed2 = !/^(?:Ask a side question)?$/.test(s.solid[i].slice(col + 3).replace("\u23CE", "").trim());
    return { kind: "chat", focused, answering: /esc to stop/.test(hint) || /^\S? ?Answering…$/.test(body2[body2.length - 1] ?? ""), typed: typed2, body: body2.join("\n") };
  }
  return null;
}
function readOverlay(rows) {
  const top = lastRow(rows, (r) => /^▔{20,}/.test(r));
  if (top < 0) return null;
  const foot = lastRow(rows, (r) => /^\s.*\besc to close\b/.test(r));
  let start = top + 1;
  while (start < foot && !rows[start].trim()) start++;
  let end = start;
  while (end < foot && rows[end].trim()) end++;
  const asked = lastRow(rows.slice(start, end), (r) => /^\s*\/btw\s/.test(r));
  if (foot <= top || asked < 0) return null;
  const text = (from, to) => rows.slice(from, to).map((r) => r.replace(/\s[↑↓]$/, "").trim()).filter(Boolean);
  const answer = text(end, foot).filter((r) => !/^A request is waiting for your answer\b/.test(r));
  return {
    kind: "overlay",
    focused: true,
    answering: /^\S? ?Answering…$/.test(answer[answer.length - 1] ?? ""),
    typed: false,
    body: text(start + asked, end).join("\n").replace(/^\/btw /, ""),
    answer: answer.join("\n"),
    cut: /to scroll\b/.test(rows[foot])
  };
}
function readSideScreen(s) {
  const { rows, solid } = s;
  const overlay = readOverlay(rows);
  if (overlay) return { at: "other", text: "", panel: overlay };
  const panel = readChat(s);
  const box = promptBox(rows);
  if (!box) return { at: rows.some((r) => MENU_CURSOR.test(r)) ? "dialog" : "other", text: "", panel };
  const text = solid.slice(box.top + 1, box.bottom).map((r, i) => i === 0 ? r.replace(/^❯/, "") : r).join("\n").trim().replace(/^\/btw\s+\[question\]$/, "/btw");
  const above = rows.slice(Math.max(0, box.top - MENU_ROWS2), box.top);
  if (above.some((r) => HELD.test(r))) return { at: "dialog", text, panel };
  if ([...above, ...rows.slice(box.bottom + 1)].some((r) => MENU_CURSOR.test(r))) return { at: "other", text, panel };
  return { at: "prompt", text, panel };
}
var squash = (s) => s.replace(/[\s\p{Cf}\u{fe00}-\u{fe0f}]/gu, "");
var glyphs = (s) => s.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
var words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
var share = (part, whole) => part.length ? part.filter((w) => whole.has(w)).length / part.length : 0;
var panelAnswer = (p, question) => p.answer ?? shownAnswer(p.body, question);
function showsQuestion(p, question) {
  if (p.kind === "chat") return shownAnswer(p.body, question) !== p.body;
  const seen = squash(p.body);
  return seen.endsWith("\u2026") ? squash(question).startsWith(seen.slice(0, -1)) : seen === squash(question);
}
function shownAnswer(body2, question) {
  const starts = [0, ...[...body2.matchAll(/^❯/gm)].map((m) => m.index)].reverse();
  for (const at of starts) {
    const rest = afterQuestion(body2.slice(at), question);
    if (rest !== null) return rest;
  }
  return body2;
}
function afterQuestion(body2, question) {
  const q = squash(question);
  const from = body2.replace(/^❯\s*/, "");
  let seen = "";
  for (let i = 0; i < from.length && seen.length < q.length; i++) {
    seen += squash(from[i]);
    if (!q.startsWith(seen)) return null;
    if (seen.length === q.length) return from.slice(i + 1);
  }
  return null;
}
function isShownAnswer(shown, text, cut2 = false) {
  const a = glyphs(shown);
  const b = glyphs(text);
  if (!a || !b) return !a && !b && squash(shown).includes(squash(text));
  if (a === b || a.length >= 40 && b.includes(a) || cut2 && b.startsWith(a)) return true;
  const sw = words(shown);
  const tw = words(text);
  if (share(sw, new Set(tw)) < 0.8) return false;
  return sw.length >= 12 || share(tw.slice(0, 12), new Set(sw)) >= 0.8;
}

// src/hub/sideQuestion.ts
var CLOSE_CHAT = "x";
var CLOSE_OVERLAY = " ";
var ENTER = "\r";
var CLEAR_LINE = "";
var PASTE = 400;
async function openSideTerm(id, deps = {}) {
  const platform = deps.platform ?? process.platform;
  if (platform === "win32") throw new CommandUnsupportedError();
  const cmd = attachCommand(id, platform, deps);
  const cols = 160;
  const rows = 50;
  const term = new import_headless4.default.Terminal({ cols, rows, scrollback: 0, allowProposedApi: true, logLevel: "off" });
  term.loadAddon(new import_addon_unicode113.default.Unicode11Addon());
  term.unicode.activeVersion = "11";
  const child = (deps.spawn ?? nodeSpawn7)(cmd.file, cmd.args, {
    cwd: os18.homedir(),
    env: { ...cleanEnv(deps.env ?? process.env), TERM: "xterm-256color", COLUMNS: String(cols), LINES: String(rows) },
    stdio: ["pipe", "pipe", "pipe"]
  });
  let exited = false;
  let closed = false;
  let pending = Promise.resolve();
  const end = () => {
    exited = true;
  };
  child.on("error", end);
  child.on("close", end);
  child.stdin?.on("error", () => {
  });
  child.stderr?.resume();
  child.stdout?.on("data", (d) => {
    if (!closed) pending = pending.then(() => new Promise((r) => closed ? r() : term.write(typeof d === "string" ? d : new Uint8Array(d), r)));
  });
  return {
    async read() {
      await pending;
      if (exited || closed) throw new Error("claude attach ended");
      const b = term.buffer.active;
      const out = { rows: [], solid: [] };
      for (let y = 0; y < rows; y++) {
        const line = b.getLine(b.baseY + y);
        let all = "";
        let solid = "";
        for (let x = 0; x < cols; x++) {
          const c = line?.getCell(x);
          if (!c || c.getWidth() === 0) continue;
          const ch = (c.getChars() || " ").padEnd(c.getWidth());
          all += ch;
          solid += c.isDim() ? " ".repeat(ch.length) : ch;
        }
        out.rows.push(all.trimEnd());
        out.solid.push(solid.trimEnd());
      }
      return out;
    },
    write(keys) {
      if (!exited && !closed) child.stdin?.write(keys);
    },
    close() {
      if (closed) return;
      closed = true;
      if (!exited) child.kill();
      term.dispose();
    }
  };
}
var defaults = { pollMs: 150, openMs: 1e4, keyMs: 3e3, graceMs: 8e3, limitMs: 12e4, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };
async function until(term, ok, ms, t) {
  for (let waited = 0; ; waited += t.pollMs) {
    const s = readSideScreen(await term.read());
    if (ok(s) || waited >= ms) return s;
    await t.sleep(t.pollMs);
  }
}
var closeKeys = (p) => p.kind === "chat" ? CLOSE_CHAT : CLOSE_OVERLAY;
async function hideChat(term, t) {
  const idle = (x) => x.at === "prompt" && x.panel?.kind === "chat" && !x.panel.focused && !x.panel.typed && !x.panel.answering;
  const s = readSideScreen(await term.read());
  if (!idle(s) || s.text) return;
  const line = "/btw ";
  for (const p of pastes(line)) term.write(p);
  const typed2 = await until(term, (x) => x.at === "dialog" || squash(x.text) === "/btw", t.keyMs, t);
  if (!idle(typed2) || squash(typed2.text) !== "/btw") return untype(term, line, t);
  term.write(ENTER);
  await until(term, (x) => !x.panel, t.keyMs, t);
}
async function closePanel(term, o = {}) {
  const t = { ...defaults, ...o };
  for (let i = 0; i < 2; i++) {
    const s = readSideScreen(await term.read());
    if (!s.panel?.focused) return true;
    if (s.panel.typed) return false;
    term.write(closeKeys(s.panel));
    if (!(await until(term, (x) => !x.panel?.focused, t.keyMs, t)).panel?.focused) return true;
  }
  return false;
}
async function untype(term, line, t) {
  for (let i = 0; i < 30; i++) {
    const s = readSideScreen(await term.read());
    if (!s.text || !squash(line).startsWith(squash(s.text))) return;
    term.write(CLEAR_LINE);
    await t.sleep(t.pollMs);
  }
}
function pastes(line) {
  const out = [];
  let cur = "";
  for (const ch of line) {
    if (cur.length + ch.length > PASTE) {
      out.push(cur);
      cur = "";
    }
    cur += ch;
  }
  return [...out, cur].map((c) => `\x1B[200~${c}\x1B[201~`);
}
async function askSide(term, question, ours, o = {}) {
  const t = { ...defaults, ...o };
  let s = await until(term, (x) => x.at !== "other" || !!x.panel?.focused, t.openMs, t);
  if (s.at !== "dialog" && !s.panel?.focused) {
    await t.sleep(t.pollMs * 4);
    s = readSideScreen(await term.read());
  }
  if (s.at === "dialog") return "waiting";
  if (s.panel?.focused) {
    if (s.panel.answering || s.panel.typed || !await ours(s.panel) || !await closePanel(term, t)) return "panel-open";
    s = await until(term, (x) => x.at === "prompt", t.keyMs, t);
  }
  if (s.at === "dialog") return "waiting";
  if (s.at !== "prompt") return "not-at-prompt";
  if (s.text) return "input-not-empty";
  const line = `/btw ${question} `;
  for (const p of pastes(line)) term.write(p);
  const want = squash(line);
  s = await until(term, (x) => x.at === "dialog" || x.at === "prompt" && squash(x.text) === want, t.keyMs, t);
  if (s.at !== "prompt" || s.panel?.focused || squash(s.text) !== want) {
    await untype(term, line, t);
    return s.at === "dialog" ? "waiting" : "not-typed";
  }
  term.write(ENTER);
  return null;
}
async function awaitSide(term, question, src, o = {}) {
  const t = { ...defaults, ...o };
  let seen = false;
  let doneFor = 0;
  let result = { failed: "timeout" };
  for (let waited = 0; waited < t.limitMs; waited += t.pollMs) {
    if (src.aborted?.()) {
      result = { failed: "interrupted" };
      break;
    }
    const { panel } = readSideScreen(await term.read());
    if (panel && (panel.focused || showsQuestion(panel, question))) seen = true;
    if (!seen && waited >= t.keyMs * 2) {
      result = { failed: "no-panel" };
      break;
    }
    if (seen && !panel?.answering) {
      const shown = panel ? panelAnswer(panel, question) : null;
      const hit = shown === null ? void 0 : (await src.texts()).find((x) => isShownAnswer(shown, x, panel?.cut));
      const answer = hit ?? await src.kept();
      if (answer) {
        result = { answer };
        break;
      }
      if ((doneFor += t.pollMs) > t.graceMs) {
        result = { failed: panel ? "not-received" : "no-answer" };
        break;
      }
    } else doneFor = 0;
    await t.sleep(t.pollMs);
  }
  if (!seen) await until(term, (x) => !!x.panel?.focused, t.keyMs, t);
  if (await closePanel(term, t)) await hideChat(term, t);
  return result;
}
var TAIL = 1024 * 1024;
async function keptAnswer(transcript, question, since) {
  let h;
  try {
    h = await fs40.open(transcript, "r");
    const { size } = await h.stat();
    const len = Math.min(size, TAIL);
    const buf = Buffer.alloc(len);
    await h.read(buf, 0, len, size - len);
    for (const line of buf.toString("utf8").split("\n").reverse()) {
      if (!line.includes('"state:kept"')) continue;
      let row;
      try {
        row = JSON.parse(line);
      } catch {
        continue;
      }
      if (row.pluginRow?.plugin !== "cc-plugin-btw" || !(Date.parse(row.timestamp ?? "") >= since)) continue;
      const value = row.pluginRow.data?.value;
      const last = Array.isArray(value) ? value[value.length - 1] : void 0;
      if (typeof last?.question === "string" && squash(last.question) === squash(question) && typeof last.answer === "string" && last.answer.trim()) return last.answer;
    }
    return null;
  } catch {
    return null;
  } finally {
    await h?.close();
  }
}

// src/hub/routes/sideQuestions.ts
var ROUTE = /^\/api\/sessions\/([^/]+)\/side-questions(?:\/([^/]+))?$/;
var ID = /^[0-9a-f-]{36}$/;
function createSideQuestionRoutes(ctx, terminals) {
  const { opts, provider, token, log, now, bgPlatform, listLive, liveFailed, requireClaude, fanOut, typing } = ctx;
  const open4 = opts.bg?.sideTerm ?? ((id) => openSideTerm(id));
  const timings = opts.bg?.sideTimings ?? {};
  const running = /* @__PURE__ */ new Map();
  let stopping = false;
  const secretsOf = async (reg) => {
    const secret = await loadSecret({ tries: 1 });
    return [token, ...trustedKeys(reg), ...secret.ok ? [secret.secret] : []];
  };
  const list = async (sid, reg) => {
    const secrets = await secretsOf(reg);
    return (await listSides(sid)).reverse().map((q) => ({ ...q, question: redactAppSecrets(q.question, secrets), ...q.answer === void 0 ? {} : { answer: redactAppSecrets(q.answer, secrets) } }));
  };
  const ask = async (sid, reg, question) => {
    if (!isActive(reg)) throw new HttpError(409, "session is disconnected", "session-disconnected");
    if (bgPlatform === "win32") throw new HttpError(501, "not available on Windows yet", "windows");
    requireClaude();
    const live = await listLive();
    if (live === null) throw liveFailed();
    const l = live.find((x) => x.sessionId === sid);
    if (!l || l.kind !== "background" || !l.bgId) throw new HttpError(409, "not a background session", "not-background");
    const bgId = l.bgId;
    if (terminals.isOpen(bgId)) throw new HttpError(409, "a terminal is open", "terminal-open");
    if (l.status === "waiting" || await getPending(sid)) throw new HttpError(409, "the session waits for an answer", "waiting");
    if (running.has(sid)) throw new HttpError(409, "a side question is under way", "side-running");
    if (stopping || typing.has(sid) || typing.has(`bg:${bgId}`)) throw new HttpError(409, "a command is being typed", "busy");
    typing.add(sid);
    let term;
    const release = async () => {
      term?.close();
      markSidePanel(sid, false);
      typing.delete(sid);
      await closeAsk(sid).catch(() => {
      });
    };
    try {
      const secrets = await secretsOf(reg);
      const mine = await listSides(sid);
      const ours = async (panel) => {
        for (const q of mine) {
          if (showsQuestion(panel, q.question)) return true;
          const answer = q.answer ?? await keptAnswer(reg.transcriptPath, q.question, Date.parse(q.at));
          if (answer && isShownAnswer(panelAnswer(panel, q.question), answer, panel.cut)) return true;
        }
        return false;
      };
      const since = now();
      const limit = timings.limitMs ?? 12e4;
      await openAsk(sid, Date.now() + limit + 6e4);
      term = await open4(bgId);
      markSidePanel(sid, true);
      const refused = await askSide(term, question, ours, timings);
      if (refused) throw new HttpError(409, `side question not asked: ${refused}`, refused);
      const entry = { id: crypto12.randomUUID(), at: new Date(since).toISOString(), question: redactAppSecrets(question, secrets), status: "asking" };
      activeSides.add(entry.id);
      const run2 = { id: entry.id, aborted: false, done: Promise.resolve() };
      running.set(sid, run2);
      const t = term;
      const finish = async () => {
        let p;
        try {
          const r = await awaitSide(t, question, { texts: () => candidates(sid), kept: () => keptAnswer(reg.transcriptPath, question, since), aborted: () => run2.aborted }, timings);
          p = "answer" in r ? { status: "answered", answer: redactAppSecrets(r.answer.slice(0, MAX_SIDE_ANSWER), secrets) } : { status: "failed", reason: r.failed };
        } catch (e) {
          log(`side question of ${sid} failed: ${e.message}`);
          p = { status: "failed", reason: "no-answer" };
        }
        await release();
        try {
          await updateSide(sid, entry.id, p);
        } catch (e) {
          log(`side question of ${sid}: could not store it: ${e.code ?? "error"}`);
        }
        activeSides.delete(entry.id);
        running.delete(sid);
        log(`side question of ${sid}: ${p.status}${p.reason ? ` (${p.reason})` : ""}`);
        provider.invalidateSessions?.();
        fanOut({ type: "sessions" });
      };
      let stored;
      try {
        await addSide(sid, entry);
      } catch (e) {
        stored = e;
        run2.aborted = true;
      }
      run2.done = finish();
      if (stored) throw stored;
      fanOut({ type: "sessions" });
      return entry;
    } catch (e) {
      if (!running.has(sid)) await release();
      if (e instanceof HttpError) throw e;
      log(`side question of ${sid} could not be asked: ${e.message}`);
      if (e instanceof ClaudeMissingError) throw claudeMissingHttp();
      throw new HttpError(502, "could not reach the session", "not-reached");
    }
  };
  const abort = (sid, id) => {
    const r = running.get(sid);
    if (r && (id === void 0 || r.id === id)) r.aborted = true;
  };
  const route = async (req, res, url) => {
    const m = ROUTE.exec(url.pathname);
    if (!m) return false;
    const method = req.method ?? "GET";
    let sid;
    try {
      sid = decodeURIComponent(m[1]);
      assertSessionId(sid);
    } catch {
      req.resume();
      throw new HttpError(404, "no such session", "no-session");
    }
    const reg = await getRegistration(sid);
    if (!reg || isRemoved(reg)) {
      req.resume();
      throw new HttpError(404, "no such session", "no-session");
    }
    if (m[2] === void 0 && method === "POST") {
      const body2 = await readJsonBody(req, MAX_SIDE_QUESTION * 6 + 1024);
      const raw = body2 && typeof body2 === "object" && !Array.isArray(body2) ? body2.question : void 0;
      const question = cleanSideQuestion(raw);
      if (question === null) {
        const long = typeof raw === "string" && raw.trim().length > MAX_SIDE_QUESTION;
        throw new HttpError(400, "invalid question", long ? "too-long" : "invalid-question");
      }
      return sendJson(res, 201, { question: await ask(sid, reg, question) });
    }
    req.resume();
    if (m[2] === void 0 && method === "GET") return sendJson(res, 200, { questions: await list(sid, reg) });
    if (method === "DELETE" && (m[2] === void 0 || ID.test(m[2]))) {
      abort(sid, m[2]);
      if (m[2] === void 0) await deleteSides(sid);
      else await deleteSide(sid, m[2]);
      fanOut({ type: "sessions" });
      return sendJson(res, 200, { ok: true });
    }
    throw new HttpError(404, "not found");
  };
  const stop = async () => {
    stopping = true;
    for (const r of running.values()) r.aborted = true;
    await Promise.race([Promise.all([...running.values()].map((r) => r.done)), new Promise((r) => setTimeout(r, 2500).unref?.())]);
  };
  return { route, stop };
}

// src/shared/limits.ts
var MAX_MESSAGE_TEXT = 32e3;
var MAX_MESSAGE_BODY = MAX_MESSAGE_TEXT * 6 + 1024;

// src/hub/routes/messages.ts
function createMessageRoutes(ctx) {
  const { provider } = ctx;
  const route = async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? "GET";
    const qm = /^\/api\/sessions\/([^/]+)\/messages\/([^/]+?)(?:\/(edit|cancel|restore|now))?$/.exec(p);
    if (qm) {
      let sid;
      let id;
      try {
        sid = decodeURIComponent(qm[1]);
        id = decodeURIComponent(qm[2]);
        assertSessionId(sid);
      } catch {
        req.resume();
        throw new HttpError(404, "not found");
      }
      if (!isMessageId(id)) {
        req.resume();
        throw new HttpError(404, "not found");
      }
      const action = qm[3];
      const gone = (r, code2) => {
        if (r.ok) return;
        if (r.reason === "editing") throw new HttpError(409, "in edit", "editing");
        throw new HttpError(409, code2 === "already-delivered" ? "already delivered" : "not in edit", code2);
      };
      if (action !== void 0 && method === "POST") {
        req.resume();
        if (action === "edit" && provider.editQueued) {
          const r = await provider.editQueued(sid, id);
          gone(r, "already-delivered");
          return sendJson(res, 200, r.ok ? { id, text: r.value.text, createdAt: r.value.createdAt } : {});
        }
        if (action === "cancel" && provider.cancelQueued) {
          gone(await provider.cancelQueued(sid, id), "already-delivered");
          return sendJson(res, 200, { ok: true });
        }
        if (action === "restore" && provider.restoreQueued) {
          gone(await provider.restoreQueued(sid, id), "not-editing");
          return sendJson(res, 200, { ok: true });
        }
        if (action === "now" && provider.sendQueuedNow) {
          gone(await provider.sendQueuedNow(sid, id), "already-delivered");
          return sendJson(res, 200, { ok: true });
        }
      }
      if (action === void 0 && method === "PUT" && provider.resendQueued) {
        const body2 = await readJsonBody(req, MAX_MESSAGE_BODY);
        const text = body2 && typeof body2 === "object" ? body2.text : void 0;
        if (typeof text !== "string" || text.trim() === "" || text.length > MAX_MESSAGE_TEXT) throw new HttpError(400, "invalid text");
        const now = Boolean(body2 && typeof body2 === "object" && body2.now === true);
        gone(await (now ? provider.resendQueued(sid, id, text, { now }) : provider.resendQueued(sid, id, text)), "not-editing");
        return sendJson(res, 202, { id });
      }
      req.resume();
      throw new HttpError(404, "not found");
    }
    return false;
  };
  const session = async ({ req, res, method, sid, m }) => {
    if (m[3] !== void 0 && method === "POST") {
      let toolUseId;
      try {
        toolUseId = decodeURIComponent(m[3]);
        assertToolUseId(toolUseId);
      } catch {
        req.resume();
        throw new HttpError(400, "invalid tool use id");
      }
      if (!(await loadConfig()).answersFromApp) {
        req.resume();
        throw new HttpError(403, "answers from the app are off");
      }
      const body2 = await readJsonBody(req);
      if (!body2 || typeof body2 !== "object" || Array.isArray(body2)) throw new HttpError(400, "invalid body");
      const hasRelease = Object.hasOwn(body2, "release");
      const hasAnswers = Object.hasOwn(body2, "answers");
      if (hasRelease === hasAnswers) throw new HttpError(400, "invalid body");
      const reg = await getRegistration(sid);
      if (!reg || !isActive(reg)) throw new HttpError(404, "no such pending question");
      const pending = await getPending(sid);
      let answer;
      if (hasRelease) {
        if (body2.release !== true) throw new HttpError(400, "invalid body");
        if (!pending || pending.toolUseId !== toolUseId) throw new HttpError(404, "no such pending question");
        answer = { release: true };
      } else {
        if (!pending || pending.toolUseId !== toolUseId) throw new HttpError(404, "no such pending question");
        const answers = validAnswers(pending.questions, body2.answers);
        if (!answers) throw new HttpError(400, "invalid answers");
        answer = { answers };
      }
      const r = await writeAnswer(sid, toolUseId, answer);
      if (r === "not-found") throw new HttpError(404, "no such pending question");
      if (r === "conflict") throw new HttpError(409, "already answered");
      return sendJson(res, 202, { ok: true });
    }
    if (m[2] === "attachments" && method === "POST") {
      const reg = await getRegistration(sid);
      if (!reg) {
        req.resume();
        throw new HttpError(404, "no such session");
      }
      if (!isActive(reg)) {
        req.resume();
        throw new SessionDisconnectedError(sid);
      }
      try {
        assertSameProtocol(reg);
      } catch (e) {
        req.resume();
        throw e;
      }
      const rawName = req.headers["x-file-name"];
      let name;
      try {
        if (typeof rawName !== "string" || rawName === "") throw new Error("missing");
        name = decodeURIComponent(rawName);
      } catch {
        req.resume();
        throw new HttpError(400, "invalid file name");
      }
      const declared2 = Number(req.headers["content-length"]);
      if (Number.isFinite(declared2) && declared2 > MAX_ATTACHMENT_BYTES) {
        req.resume();
        throw new HttpError(413, "file too large");
      }
      try {
        const stored = await storeAttachment(sid, name, req, MAX_ATTACHMENT_BYTES);
        return sendJson(res, 200, { path: stored });
      } catch (e) {
        if (e instanceof AttachmentTooLargeError) throw new HttpError(413, "file too large");
        throw e;
      }
    }
    if (m[2] === "events" && method === "GET") return sendJson(res, 200, await provider.events(sid));
    if (m[2] === "messages" && method === "POST") {
      const body2 = await readJsonBody(req, MAX_MESSAGE_BODY);
      const text = body2 && typeof body2 === "object" ? body2.text : void 0;
      if (typeof text !== "string" || text.trim() === "" || text.length > MAX_MESSAGE_TEXT) throw new HttpError(400, "invalid text");
      const now = Boolean(body2 && typeof body2 === "object" && body2.now === true);
      const { id } = await (now ? provider.send(sid, text, { now }) : provider.send(sid, text));
      return sendJson(res, 202, { id });
    }
    return false;
  };
  return { route, session };
}

// src/hub/routes/sessions.ts
import os19 from "node:os";
import path38 from "node:path";
async function copyRunning(reg, live) {
  const copy = reg.continuedAs;
  if (!copy) return false;
  if (isPendingCopy(copy)) return live.some((l) => l.sessionId.startsWith(copy));
  if (live.some((l) => l.sessionId === copy)) return true;
  let target = null;
  try {
    target = await getRegistration(copy);
  } catch {
    return false;
  }
  return !!target && isActive(target) && !isRemoved(target);
}
function createSessionRoutes(ctx, more) {
  const { opts, provider, log, now, listLive, liveFailed, requireClaude, fanOut, bgPlatform } = ctx;
  const resume = opts.bg?.resume ?? ((reg) => resumeInBackground(reg));
  return async (req, res, url) => {
    const p = url.pathname;
    const method = req.method ?? "GET";
    if (p === "/api/sessions" && method === "GET") {
      const list = await (provider.currentSessions ?? provider.listSessions).call(provider);
      const newVersion = opts.updates?.newVersion();
      return sendJson(res, 200, newVersion ? { ...list, newVersion } : list);
    }
    const m = /^\/api\/sessions\/([^/]+)\/(events|messages|name|pin|disconnect|remove|resume|command|permission-mode|plugin-update|open-terminal|stop|respawn|rm|background|background-image|attachments|questions\/([^/]+))$/.exec(p);
    if (m) {
      let sid;
      try {
        sid = decodeURIComponent(m[1]);
      } catch {
        throw new HttpError(404, "not found");
      }
      try {
        assertSessionId(sid);
      } catch {
        throw new HttpError(404, "not found");
      }
      for (const r of more) if (await r({ req, res, url, method, sid, m }) !== false) return;
      if (m[2] === "name" && method === "PUT") {
        const body2 = await readJsonBody(req);
        const name = body2 && typeof body2 === "object" && !Array.isArray(body2) ? validDisplayName(body2.name) : null;
        if (name === null) throw new HttpError(400, "invalid name");
        const reg = await getRegistration(sid);
        if (!reg) throw new HttpError(404, "no such session");
        await setDisplayName(sid, name);
        let shown = name;
        if (!shown) shown = (await provider.listSessions()).connected.find((s) => s.sessionId === sid)?.name ?? path38.basename(reg.cwd);
        return sendJson(res, 200, { name: shown });
      }
      if (m[2] === "pin" && method === "PUT") {
        const body2 = await readJsonBody(req);
        if (!body2 || typeof body2 !== "object" || Array.isArray(body2) || typeof body2.pinned !== "boolean") throw new HttpError(400, "invalid body");
        if (!await getRegistration(sid)) throw new HttpError(404, "no such session");
        await setPinned(sid, body2.pinned);
        fanOut({ type: "sessions" });
        return sendJson(res, 200, { pinned: body2.pinned });
      }
      if (m[2] === "disconnect" && method === "POST") {
        req.resume();
        const reg = await getRegistration(sid);
        if (!reg) throw new HttpError(404, "no such session");
        if (!isActive(reg)) throw new HttpError(409, "already disconnected");
        await markDisconnected(sid, "off");
        fanOut({ type: "sessions" });
        return sendJson(res, 200, { ok: true });
      }
      if (m[2] === "remove" && method === "POST") {
        req.resume();
        if (!await markRemoved(sid)) throw new HttpError(404, "no such session");
        fanOut({ type: "sessions" });
        return sendJson(res, 200, { ok: true });
      }
      if (m[2] === "resume" && method === "POST") {
        req.resume();
        const reg = await getRegistration(sid);
        if (!reg || isRemoved(reg)) throw new HttpError(404, "no such session");
        if (isActive(reg)) throw new HttpError(409, "session is connected");
        if (isResuming(sid)) throw new HttpError(409, "already resuming");
        const live = await listLive();
        if (live === null) throw liveFailed();
        if (live.some((l) => l.sessionId === sid)) throw new HttpError(409, "session is still running");
        if (await copyRunning(reg, live)) throw new HttpError(409, "a copy of this conversation is running", "copy-running");
        requireClaude();
        const picked = await resumeFolder(reg.cwd, () => transcriptCwd(reg.transcriptPath), {
          isDir: opts.bg?.folderExists ?? isFolder,
          home: opts.bg?.home ?? os19.homedir(),
          platform: bgPlatform
        });
        if (!picked) {
          log(`resume of ${sid}: its folder no longer exists (${reg.cwd})`);
          throw new HttpError(409, "the session folder no longer exists", "folder-missing");
        }
        let target = reg;
        if (picked.from !== "registered") {
          log(`resume of ${sid}: ${reg.cwd} no longer exists, resuming in ${picked.cwd} (${picked.from === "transcript" ? "the transcript's last folder" : "the main checkout"})`);
          target = await updateRegistration(sid, { cwd: picked.cwd }) ?? { ...reg, cwd: picked.cwd };
        }
        startResume(sid, now());
        fanOut({ type: "sessions" });
        void resume(target).then(async (r) => {
          if (!r.ok) {
            log(`resume of ${sid} failed: ${r.error}`);
            failResume(sid, r.error, now(), isHomeTrustError(r.error) ? "home-folder" : void 0);
            fanOut({ type: "sessions" });
          } else if (r.copyId) {
            log(`resume of ${sid} started a copy as ${r.copyId}`);
            noteResumeCopy(sid, r.copyId);
            const cur = await getRegistration(sid);
            if (cur && !isActive(cur)) await updateRegistration(sid, { continuedAs: r.copyId });
            provider.invalidateSessions?.();
            fanOut({ type: "sessions" });
          }
        }).catch((e) => {
          failResume(sid, e.message, now());
          fanOut({ type: "sessions" });
        });
        return sendJson(res, 202, { ok: true });
      }
      if (m[2] === "background" && method === "PUT") {
        const v = validBackgroundPreset(await readJsonBody(req));
        if (!v.ok) throw new HttpError(400, "invalid background");
        if (!await getRegistration(sid)) throw new HttpError(404, "no such session");
        await setBackground(sid, v.value);
        fanOut({ type: "sessions" });
        return sendJson(res, 200, { background: v.value });
      }
      if (m[2] === "background-image" && method === "POST") {
        if (!await getRegistration(sid)) {
          req.resume();
          throw new HttpError(404, "no such session");
        }
        const data = await readRawBody(req, BACKGROUND_IMAGE_MAX);
        const background = await saveBackgroundImage(sid, data);
        if (!background) throw new HttpError(415, "png, jpeg, webp or gif only");
        fanOut({ type: "sessions" });
        return sendJson(res, 200, { background });
      }
      if (m[2] === "background-image" && method === "GET") {
        const img = await readBackgroundImage(sid);
        if (!img) throw new HttpError(404, "no background image");
        res.writeHead(200, { "Content-Type": img.type, "Content-Length": img.data.length });
        return void res.end(img.data);
      }
    }
    return false;
  };
}

// src/hub/server.ts
import os22 from "node:os";

// src/shared/schedules.ts
var SCHEDULE_MODES = ["auto", "manual"];
var FINAL_STATUSES = ["done", "failed", "timed-out", "stopped", "skipped", "missed"];
var isFinal = (s) => FINAL_STATUSES.includes(s);
var coversMissed = (r) => r.trigger === "manual" && !(isFinal(r.status) && !r.deliveredAt);
var MAX_NAME2 = 80;
var MAX_PROMPT = MAX_MESSAGE_TEXT;
var MIN_MINUTES = 5;
var MAX_MINUTES = 720;
var MAX_KEEP = 200;
var TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
var CONTROL_RE = /[\x00-\x1f\x7f]/;
var isScheduleId = (v) => typeof v === "string" && /^[a-z0-9]{12}$/.test(v);
var isRunId = (v) => typeof v === "string" && /^[a-z0-9]{12}$/.test(v);
var validTime = (v) => typeof v === "string" && TIME_RE.test(v);
var validScheduleName = (v) => typeof v === "string" && v.trim() === v && v.length >= 1 && v.length <= MAX_NAME2 && !CONTROL_RE.test(v);
var validPrompt = (v) => typeof v === "string" && v.trim().length > 0 && v.length <= MAX_PROMPT;
var validModel = (v) => v === void 0 || typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}(\[1m\])?$/.test(v);
var validEffort = (v) => v === void 0 || typeof v === "string" && ["low", "medium", "high", "xhigh", "max"].includes(v);
function validFrequency(f) {
  if (!f || typeof f !== "object") return false;
  const x = f;
  if (x.kind === "daily") return Object.keys(x).length === 1;
  if (x.kind === "weekdays") {
    const d = x.days;
    return Array.isArray(d) && d.length >= 1 && d.length <= 7 && d.every((n) => Number.isInteger(n) && n >= 0 && n <= 6) && new Set(d).size === d.length;
  }
  if (x.kind === "monthly") return Number.isInteger(x.day) && x.day >= 1 && x.day <= 28;
  return false;
}
var intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
function draftProblems(d) {
  const bad = [];
  if (!validScheduleName(d.name)) bad.push("name");
  if (!validPrompt(d.prompt)) bad.push("prompt");
  if (typeof d.cwd !== "string" || d.cwd === "") bad.push("cwd");
  if (!validFrequency(d.frequency)) bad.push("frequency");
  if (!validTime(d.time)) bad.push("time");
  if (!validModel(d.model)) bad.push("model");
  if (!validEffort(d.effort)) bad.push("effort");
  if (!SCHEDULE_MODES.includes(d.mode)) bad.push("mode");
  if (!intIn(d.maxMinutes, MIN_MINUTES, MAX_MINUTES)) bad.push("maxMinutes");
  if (!intIn(d.keepRuns, 1, MAX_KEEP)) bad.push("keepRuns");
  if (typeof d.askMissed !== "boolean") bad.push("askMissed");
  if (typeof d.notify !== "boolean") bad.push("notify");
  return bad;
}
function cleanDraft(d) {
  const frequency = d.frequency.kind === "weekdays" ? { kind: "weekdays", days: [...d.frequency.days].sort((a, b) => a - b) } : d.frequency.kind === "monthly" ? { kind: "monthly", day: d.frequency.day } : { kind: "daily" };
  return {
    name: d.name,
    prompt: d.prompt,
    cwd: d.cwd,
    frequency,
    time: d.time,
    ...d.model ? { model: d.model } : {},
    ...d.effort ? { effort: d.effort } : {},
    mode: d.mode,
    maxMinutes: d.maxMinutes,
    keepRuns: d.keepRuns,
    askMissed: d.askMissed,
    notify: d.notify
  };
}
var isTimeZone = (tz) => {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
var formatters = /* @__PURE__ */ new Map();
function partsIn(instant, tz) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    formatters.set(tz, f);
  }
  const p = {};
  for (const x of f.formatToParts(new Date(instant))) if (x.type !== "literal") p[x.type] = Number(x.value);
  return { y: p.year, m: p.month, d: p.day, h: p.hour === 24 ? 0 : p.hour, mi: p.minute, s: p.second };
}
function offsetAt(instant, tz) {
  const p = partsIn(instant, tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(instant / 1e3) * 1e3;
}
function zonedInstant(date, h, mi, tz) {
  const wall = Date.UTC(date.y, date.m - 1, date.d, h, mi);
  const first = wall - offsetAt(wall, tz);
  const second = wall - offsetAt(first, tz);
  if (second === first) return first;
  const options = [first, second].filter((t) => {
    const p = partsIn(t, tz);
    return p.y === date.y && p.m === date.m && p.d === date.d && p.h === h && p.mi === mi;
  });
  return options.length ? Math.min(...options) : Math.max(first, second);
}
function localDateOf(instant, tz) {
  const p = partsIn(instant, tz);
  return { y: p.y, m: p.m, d: p.d };
}
function addDays(date, n) {
  const t = new Date(Date.UTC(date.y, date.m - 1, date.d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
var weekday = (date) => new Date(Date.UTC(date.y, date.m - 1, date.d)).getUTCDay();
function runsOn(f, date) {
  if (f.kind === "daily") return true;
  if (f.kind === "weekdays") return f.days.includes(weekday(date));
  return date.d === f.day;
}
function slotOn(rule, date) {
  const [h, mi] = rule.time.split(":").map(Number);
  return zonedInstant(date, h, mi, rule.timezone);
}
function latestSlot(rule, now) {
  const today = localDateOf(now, rule.timezone);
  for (let i = 0; i <= 62; i++) {
    const date = addDays(today, -i);
    if (!runsOn(rule.frequency, date)) continue;
    const t = slotOn(rule, date);
    if (t <= now) return t;
  }
  return null;
}
function nextSlot(rule, now) {
  const today = localDateOf(now, rule.timezone);
  for (let i = -1; i <= 62; i++) {
    const date = addDays(today, i);
    if (!runsOn(rule.frequency, date)) continue;
    const t = slotOn(rule, date);
    if (t > now) return t;
  }
  return null;
}
function slotsBetween(rule, after, upTo, cap = 400) {
  let n = 0;
  let t = after;
  while (n < cap) {
    const s = nextSlot(rule, t);
    if (s === null || s > upTo) break;
    n++;
    t = s;
  }
  return n;
}

// src/core/schedules.ts
import crypto13 from "node:crypto";
import fs41 from "node:fs/promises";
import path39 from "node:path";
var scheduleDir = () => path39.join(paths().home, "schedules");
var schedulesFile = () => path39.join(scheduleDir(), "schedules.json");
var runsFile = (id) => {
  if (!isScheduleId(id)) throw new Error("invalid schedule id");
  return path39.join(scheduleDir(), "runs", `${id}.json`);
};
var lockFile = () => path39.join(scheduleDir(), "schedules.lock");
var LOCK_WAIT_MS = 5e3;
var newId = () => {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto13.randomBytes(12);
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return s;
};
function canonicalSchedule(s) {
  const d = cleanDraft(s);
  return `sched1|${JSON.stringify([s.id, s.timezone, s.paused, s.createdAt, s.updatedAt, d.name, d.prompt, d.cwd, d.frequency, d.time, d.model ?? null, d.effort ?? null, d.mode, d.maxMinutes, d.keepRuns, d.askMissed, d.notify])}`;
}
var mac3 = (secret, s) => crypto13.createHmac("sha256", secret).update(canonicalSchedule(s)).digest("hex");
async function signSchedule(s) {
  const plain = plainSchedule(s);
  return { ...plain, sig: mac3(await installSecret(), plain) };
}
function verifySchedule(s, secret) {
  if (!wellFormed(s) || typeof s.sig !== "string") return false;
  const want = Buffer.from(mac3(secret, plainSchedule(s)));
  const got = Buffer.from(s.sig);
  return want.length === got.length && crypto13.timingSafeEqual(want, got);
}
function plainSchedule(s) {
  return { id: s.id, timezone: s.timezone, paused: s.paused, createdAt: s.createdAt, updatedAt: s.updatedAt, ...cleanDraft(s) };
}
function wellFormed(s) {
  if (!s || typeof s !== "object") return false;
  const x = s;
  return isScheduleId(x.id) && isTimeZone(x.timezone) && typeof x.paused === "boolean" && typeof x.createdAt === "string" && typeof x.updatedAt === "string" && draftProblems(x).length === 0;
}
async function readSchedules() {
  const j = await readJson(schedulesFile());
  const list = Array.isArray(j?.schedules) ? j.schedules : [];
  return list.filter((s) => !!s && typeof s === "object" && isScheduleId(s.id));
}
async function writeSchedules(list) {
  await ensureDir(scheduleDir());
  await writeJsonAtomic(schedulesFile(), { schedules: list });
}
var goodRun = (r) => !!r && typeof r === "object" && isRunId(r.id) && typeof r.status === "string" && typeof r.firedAt === "string";
async function readRuns(id) {
  const j = await readJson(runsFile(id));
  return {
    lastSlot: typeof j?.lastSlot === "string" ? j.lastSlot : null,
    runs: Array.isArray(j?.runs) ? j.runs.filter(goodRun) : []
  };
}
async function writeRuns(id, f) {
  await ensureDir(path39.dirname(runsFile(id)));
  await writeJsonAtomic(runsFile(id), f);
}
async function removeRuns(id) {
  await fs41.rm(runsFile(id), { force: true });
}
async function withSchedulesLock(fn) {
  await ensureDir(scheduleDir());
  return withLock(lockFile(), LOCK_WAIT_MS, fn);
}

// src/hub/scheduler/osScheduler.ts
import { spawn as spawn2 } from "node:child_process";
import fs42 from "node:fs/promises";
import os20 from "node:os";
import path40 from "node:path";
var WAKE_LEAD_MIN = 2;
function wakeRule(frequency, time2) {
  const [h, m] = time2.split(":").map(Number);
  const at = Math.max(0, h * 60 + m - WAKE_LEAD_MIN);
  return { frequency, hour: Math.floor(at / 60), minute: at % 60 };
}
var realRun = (cmd, args, opts = {}) => new Promise((resolve2) => {
  let stdout = "";
  let stderr = "";
  let child;
  try {
    child = spawn2(cmd, args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, shell: false });
  } catch (e) {
    return resolve2({ code: null, stdout: "", stderr: e.message });
  }
  const timer = setTimeout(() => child.kill(), 3e4);
  child.stdout?.on("data", (d) => stdout = (stdout + String(d)).slice(0, 256 * 1024));
  child.stderr?.on("data", (d) => stderr = (stderr + String(d)).slice(0, 8192));
  child.on("error", (e) => {
    clearTimeout(timer);
    resolve2({ code: null, stdout, stderr: e.message });
  });
  child.on("close", (code2) => {
    clearTimeout(timer);
    resolve2({ code: code2, stdout, stderr });
  });
  child.stdin?.end(opts.input ?? "");
});
var pad = (n) => String(n).padStart(2, "0");
var DAY3 = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var fail = (what, r) => new Error(`${what} failed (${r.code ?? "no exit code"}): ${(r.stderr || r.stdout).trim().split("\n")[0]?.slice(0, 200) ?? ""}`);
var UNIT = (id) => `ai-chat-center-schedule-${id}`;
var unitQuote = (s) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/%/g, "%%")}"`;
function systemdCalendar(r) {
  const t = `${pad(r.hour)}:${pad(r.minute)}:00`;
  if (r.frequency.kind === "daily") return `*-*-* ${t}`;
  if (r.frequency.kind === "weekdays") return `${r.frequency.days.map((d) => DAY3[d]).join(",")} *-*-* ${t}`;
  return `*-*-${pad(r.frequency.day)} ${t}`;
}
function systemdUnits(id, script, r, shell = "/bin/sh") {
  const desc = `AI Chat Center: wake the app before scheduled task ${id}`;
  return {
    service: `[Unit]
Description=${desc}

[Service]
Type=oneshot
ExecStart=${unitQuote(shell)} ${unitQuote(script)} ${id}
`,
    timer: `[Unit]
Description=${desc}

[Timer]
OnCalendar=${systemdCalendar(r)}
Persistent=true
AccuracySec=1s

[Install]
WantedBy=timers.target
`
  };
}
function systemdScheduler(o) {
  const dir = path40.join(o.home, ".config", "systemd", "user");
  const ctl = (...a) => o.run("systemctl", ["--user", ...a]);
  return {
    kind: "systemd",
    async install(id, rule) {
      if (!isScheduleId(id)) throw new Error("invalid schedule id");
      const u = systemdUnits(id, o.script, rule);
      await fs42.mkdir(dir, { recursive: true });
      await fs42.writeFile(path40.join(dir, `${UNIT(id)}.service`), u.service, { mode: 420 });
      await fs42.writeFile(path40.join(dir, `${UNIT(id)}.timer`), u.timer, { mode: 420 });
      let r = await ctl("daemon-reload");
      if (r.code !== 0) throw fail("systemctl --user daemon-reload", r);
      r = await ctl("enable", "--now", `${UNIT(id)}.timer`);
      if (r.code !== 0) throw fail("systemctl --user enable", r);
      await ctl("restart", `${UNIT(id)}.timer`);
    },
    async remove(id) {
      if (!isScheduleId(id)) throw new Error("invalid schedule id");
      const files = [`${UNIT(id)}.timer`, `${UNIT(id)}.service`].map((f) => path40.join(dir, f));
      const present = (await Promise.all(files.map((f) => fs42.stat(f).then(() => true, () => false)))).some(Boolean);
      if (!present) return;
      await ctl("disable", "--now", `${UNIT(id)}.timer`);
      for (const f of files) await fs42.rm(f, { force: true });
      await ctl("daemon-reload");
    },
    async list() {
      let names;
      try {
        names = await fs42.readdir(dir);
      } catch {
        return [];
      }
      const ids = names.map((n) => /^ai-chat-center-schedule-([a-z0-9]{12})\.timer$/.exec(n)?.[1]).filter((x) => !!x);
      const mine = await Promise.all(ids.map((id) => fs42.readFile(path40.join(dir, `${UNIT(id)}.service`), "utf8").then((t) => t.includes(unitQuote(o.script)), () => false)));
      return ids.filter((_, i) => mine[i]);
    }
  };
}
var CRON_MARK = "# ai-chat-center-schedule ";
var cronQuote = (s) => `'${s.replace(/'/g, `'\\''`)}'`.replace(/%/g, "\\%");
function cronLine(id, script, r, shell = "/bin/sh") {
  const days = r.frequency.kind === "weekdays" ? r.frequency.days.join(",") : "*";
  const dom = r.frequency.kind === "monthly" ? String(r.frequency.day) : "*";
  return `${r.minute} ${r.hour} ${dom} * ${days} ${shell} ${cronQuote(script)} ${id}`;
}
function cronWithout(tab, id) {
  const lines2 = tab.split("\n");
  const out = [];
  for (let i = 0; i < lines2.length; i++) {
    if (lines2[i] === `${CRON_MARK}${id}`) {
      i++;
      continue;
    }
    out.push(lines2[i]);
  }
  return out.join("\n");
}
function cronScheduler(o) {
  const read2 = async () => {
    const r = await o.run("crontab", ["-l"]);
    if (r.code === 0) return r.stdout;
    if (/no crontab/i.test(r.stderr + r.stdout)) return "";
    throw fail("crontab -l", r);
  };
  const write = async (tab) => {
    const body2 = tab.replace(/\n*$/, "\n");
    const r = await o.run("crontab", ["-"], { input: body2 === "\n" ? "" : body2 });
    if (r.code !== 0) throw fail("crontab -", r);
  };
  return {
    kind: "cron",
    async install(id, rule) {
      if (!isScheduleId(id)) throw new Error("invalid schedule id");
      const tab = cronWithout(await read2(), id).replace(/\n*$/, "");
      await write(`${tab ? `${tab}
` : ""}${CRON_MARK}${id}
${cronLine(id, o.script, rule)}
`);
    },
    async remove(id) {
      if (!isScheduleId(id)) throw new Error("invalid schedule id");
      const tab = await read2();
      if (!tab.split("\n").includes(`${CRON_MARK}${id}`)) return;
      await write(cronWithout(tab, id));
    },
    async list() {
      const lines2 = (await read2()).split("\n");
      const mine = cronQuote(o.script);
      return lines2.map((l, i) => l.startsWith(CRON_MARK) && lines2[i + 1]?.includes(mine) ? l.slice(CRON_MARK.length) : "").filter((x) => isScheduleId(x));
    }
  };
}
var LABEL = (id) => `com.ai-chat-center.schedule.${id}`;
var xml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function launchdPlist(id, script, r) {
  const at = (extra) => `    <dict>${extra}<key>Hour</key><integer>${r.hour}</integer><key>Minute</key><integer>${r.minute}</integer></dict>
`;
  const intervals = r.frequency.kind === "daily" ? at("") : r.frequency.kind === "weekdays" ? r.frequency.days.map((d) => at(`<key>Weekday</key><integer>${d}</integer>`)).join("") : at(`<key>Day</key><integer>${r.frequency.day}</integer>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL(id)}</string>
  <key>ProgramArguments</key>
  <array><string>/bin/sh</string><string>${xml(script)}</string><string>${id}</string></array>
  <key>StartCalendarInterval</key>
  <array>
${intervals}  </array>
</dict>
</plist>
`;
}
function launchdScheduler(o) {
  const dir = path40.join(o.home, "Library", "LaunchAgents");
  const file = (id) => path40.join(dir, `${LABEL(id)}.plist`);
  const domain = `gui/${o.uid}`;
  return {
    kind: "launchd",
    async install(id, rule) {
      if (!isScheduleId(id)) throw new Error("invalid schedule id");
      await fs42.mkdir(dir, { recursive: true });
      await o.run("launchctl", ["bootout", `${domain}/${LABEL(id)}`]);
      await fs42.writeFile(file(id), launchdPlist(id, o.script, rule), { mode: 420 });
      const r = await o.run("launchctl", ["bootstrap", domain, file(id)]);
      if (r.code !== 0) throw fail("launchctl bootstrap", r);
    },
    async remove(id) {
      if (!isScheduleId(id)) throw new Error("invalid schedule id");
      if (!await fs42.stat(file(id)).then(() => true, () => false)) return;
      await o.run("launchctl", ["bootout", `${domain}/${LABEL(id)}`]);
      await fs42.rm(file(id), { force: true });
    },
    async list() {
      let names;
      try {
        names = await fs42.readdir(dir);
      } catch {
        return [];
      }
      const ids = names.map((n) => /^com\.ai-chat-center\.schedule\.([a-z0-9]{12})\.plist$/.exec(n)?.[1]).filter((x) => !!x);
      const mine = await Promise.all(ids.map((id) => fs42.readFile(file(id), "utf8").then((t) => t.includes(`<string>${xml(o.script)}</string>`), () => false)));
      return ids.filter((_, i) => mine[i]);
    }
  };
}
var TASK = (id) => `AI Chat Center\\schedule-${id}`;
var WIN_DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
function schtasksArgs(id, script, r) {
  const when = r.frequency.kind === "daily" ? ["/SC", "DAILY"] : r.frequency.kind === "weekdays" ? ["/SC", "WEEKLY", "/D", r.frequency.days.map((d) => WIN_DAYS[d]).join(",")] : ["/SC", "MONTHLY", "/D", String(r.frequency.day)];
  return ["/Create", "/F", "/TN", TASK(id), "/TR", `"${script}" ${id}`, ...when, "/ST", `${pad(r.hour)}:${pad(r.minute)}`];
}
function schtasksScheduler(o) {
  return {
    kind: "schtasks",
    async install(id, rule) {
      if (!isScheduleId(id)) throw new Error("invalid schedule id");
      const r = await o.run("schtasks", schtasksArgs(id, o.script, rule));
      if (r.code !== 0) throw fail("schtasks /Create", r);
    },
    async remove(id) {
      if (!isScheduleId(id)) throw new Error("invalid schedule id");
      await o.run("schtasks", ["/Delete", "/F", "/TN", TASK(id)]);
    },
    async list() {
      const r = await o.run("schtasks", ["/Query", "/FO", "CSV", "/NH"]);
      if (r.code !== 0) return [];
      const ids = /* @__PURE__ */ new Set();
      for (const m of r.stdout.matchAll(/AI Chat Center\\schedule-([a-z0-9]{12})/g)) ids.add(m[1]);
      return [...ids];
    }
  };
}
async function detectOsScheduler(o) {
  const platform = o.platform ?? process.platform;
  const run2 = o.run ?? realRun;
  const home = o.home ?? os20.homedir();
  if (platform === "win32") return schtasksScheduler({ run: run2, script: o.script });
  if (platform === "darwin") return launchdScheduler({ run: run2, home, script: o.script, uid: o.uid ?? process.getuid?.() ?? 501 });
  const sd = await run2("systemctl", ["--user", "show-environment"]);
  if (sd.code === 0) return systemdScheduler({ run: run2, home, script: o.script });
  const cr = await run2("crontab", ["-l"]);
  if (cr.code === 0 || /no crontab/i.test(cr.stderr + cr.stdout)) return cronScheduler({ run: run2, script: o.script });
  return null;
}
var WAKE_ENV = ["AI_CHAT_CENTER_HOME", "AI_CHAT_CENTER_PORT", "AI_CHAT_CENTER_NO_UPDATE_CHECK", "PATH"];
var shQuote2 = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
function wakeScriptText(o) {
  const vars = WAKE_ENV.flatMap((k) => typeof o.env[k] === "string" && o.env[k] !== "" && !/[\r\n\0]/.test(o.env[k]) ? [[k, o.env[k]]] : []);
  if (o.platform === "win32") {
    const lines3 = ["@echo off", "rem AI Chat Center: wakes the app before a scheduled task (written by the app; changes are replaced)."];
    for (const [k, v] of vars) if (!v.includes('"')) lines3.push(`set "${k}=${v.replace(/%/g, "%%")}"`);
    lines3.push(`"${o.node}" "${o.wake}" %1`);
    return `${lines3.join("\r\n")}\r
`;
  }
  const lines2 = ["#!/bin/sh", "# AI Chat Center: wakes the app before a scheduled task (written by the app; changes are replaced)."];
  for (const [k, v] of vars) lines2.push(`${k}=${shQuote2(v)}; export ${k}`);
  lines2.push(`exec ${shQuote2(o.node)} ${shQuote2(o.wake)} "$1"`);
  return `${lines2.join("\n")}
`;
}
var wakeScriptPath = (stateHome, platform) => path40.join(stateHome, "bin", platform === "win32" ? "wake.cmd" : "wake.sh");
async function writeWakeScript(file, text) {
  try {
    if (await fs42.readFile(file, "utf8") === text) return false;
  } catch {
  }
  await fs42.mkdir(path40.dirname(file), { recursive: true, mode: 448 });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs42.writeFile(tmp, text, { mode: 448 });
  await fs42.rename(tmp, file);
  await fs42.chmod(file, 448).catch(() => {
  });
  return true;
}

// src/hub/scheduler/scheduler.ts
var TICK_MS = 3e4;
var RUN_POLL_MS = 5e3;
var LATE_GRACE_MS = 15 * 6e4;
var HOLD_BEFORE_MS = 15 * 6e4;
var CONNECT_TIMEOUT_MS = 3 * 6e4;
var START_STALE_MS = 2 * 6e4;
var MAX_SCHEDULES = 50;
var MAX_SUMMARY = 160;
var ScheduleError = class extends Error {
  constructor(code2, fields = []) {
    super(code2);
    this.code = code2;
    this.fields = fields;
    this.name = "ScheduleError";
  }
  code;
  fields;
};
function runSessionName(name) {
  let n = name.replace(/[^\p{L}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").trim().replace(/^[^\p{L}\p{N}]+/u, "").slice(0, 60).trim();
  if (!isSessionName(n)) n = "Scheduled task";
  return n;
}
var firstLine = (text) => {
  const line = text.split("\n").map((l) => l.trim()).find((l) => l !== "") ?? "";
  const plain = line.replace(/^[#>*\-\s]+/, "").replace(/\*\*/g, "");
  return plain.length > MAX_SUMMARY ? `${plain.slice(0, MAX_SUMMARY - 1)}\u2026` : plain;
};
var slotTime = (r) => Date.parse(r.slot ?? r.firedAt);
function coverMissed(f, run2) {
  const start = Date.parse(run2.firedAt);
  for (const m of f.runs)
    if (m.status === "missed" && m.decision === "pending" && slotTime(m) < start) {
      m.decision = "covered";
      m.coveredBy = run2.id;
      m.coveredAt = run2.firedAt;
    }
}
function uncoverMissed(f, runId) {
  let back = false;
  for (const m of f.runs)
    if (m.status === "missed" && m.decision === "covered" && m.coveredBy === runId) {
      m.decision = "pending";
      delete m.coveredBy;
      delete m.coveredAt;
      back = true;
    }
  if (!back) return;
  const pending = f.runs.filter((m) => m.status === "missed" && m.decision === "pending");
  if (pending.length < 2) return;
  const keep = pending.reduce((a, b) => slotTime(b) > slotTime(a) ? b : a);
  keep.missedCount = pending.reduce((n, m) => n + (m.missedCount ?? 1), 0);
  f.runs = f.runs.filter((m) => m === keep || !pending.includes(m));
}
function trimRuns(f, keep) {
  const gone = [];
  while (f.runs.length > keep) {
    let i = -1;
    for (let j = f.runs.length - 1; j >= 0; j--) if (isFinal(f.runs[j].status)) {
      i = j;
      break;
    }
    if (i < 0) break;
    gone.push(...f.runs.splice(i, 1));
  }
  return gone;
}
var Scheduler = class {
  constructor(d) {
    this.d = d;
  }
  d;
  timers = [];
  /** Runs this hub is starting right now (the `claude --bg` call). */
  inFlight = /* @__PURE__ */ new Set();
  /** The starts under way, for settled(). */
  launches = /* @__PURE__ */ new Set();
  stepping = false;
  ticking = false;
  os = null;
  wakeFailed = /* @__PURE__ */ new Set();
  /** Sessions of runs, for the session list (bySession) and the not-yet-connected ones (byBg). */
  sessions = { bySession: /* @__PURE__ */ new Map(), byBg: /* @__PURE__ */ new Map() };
  stopped = false;
  /** Starts the checks and makes the OS entries match the schedules. */
  start() {
    this.timers.push(setInterval(() => void this.tick(), TICK_MS));
    this.timers.push(setInterval(() => void this.pollRuns(), RUN_POLL_MS));
    for (const t of this.timers) t.unref?.();
    void this.tick().then(() => this.pollRuns());
    void this.syncOs();
  }
  stop() {
    this.stopped = true;
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
  }
  /** The scheduled run sessions, for the session list. */
  scheduled() {
    return this.sessions;
  }
  osScheduler() {
    this.os ??= this.d.osScheduler().catch((e) => {
      this.d.log(`schedules: no system scheduler: ${e.message}`);
      return null;
    });
    return this.os;
  }
  async verified() {
    const secret = await this.d.secret();
    return (await readSchedules()).map((stored) => ({ stored, schedule: verifySchedule(stored, secret) ? plainSchedule(stored) : null }));
  }
  async validOne(id) {
    const v = (await this.verified()).find((x) => x.stored.id === id);
    if (!v) throw new ScheduleError("not-found");
    if (!v.schedule) throw new ScheduleError("invalid-signature");
    return v.schedule;
  }
  refreshSessions(all) {
    const bySession = /* @__PURE__ */ new Map();
    const byBg = /* @__PURE__ */ new Map();
    for (const s of all)
      for (const r of s.runs) {
        if (r.sessionId) bySession.set(r.sessionId, s.id);
        if (r.bgId) byBg.set(r.bgId, s.id);
      }
    this.sessions = { bySession, byBg };
  }
  // ---- What the app sees --------------------------------------------------------------------------------------
  async list() {
    const now = this.d.now();
    const os25 = await this.osScheduler();
    const out = [];
    const all = [];
    for (const { stored, schedule } of await this.verified()) {
      const runs = (await readRuns(stored.id)).runs;
      all.push({ id: stored.id, runs });
      if (schedule) {
        const next = schedule.paused ? null : nextSlot(schedule, now);
        out.push({ ...schedule, runs, ...next !== null ? { nextRunAt: new Date(next).toISOString() } : {} });
      } else out.push({ ...looseSchedule(stored), invalid: true, runs });
    }
    this.refreshSessions(all);
    return {
      schedules: out,
      osScheduler: os25?.kind ?? null,
      ...os25?.kind === "schtasks" ? { experimental: true } : {},
      ...this.wakeFailed.size ? { wakeFailed: [...this.wakeFailed] } : {},
      maxKeepRuns: MAX_KEEP
    };
  }
  // ---- Changes from the app -----------------------------------------------------------------------------------
  async validate(draft) {
    const bad = draftProblems(draft ?? {});
    if (bad.length) throw new ScheduleError("invalid", bad);
    const d = cleanDraft(draft);
    return { ...d, cwd: await this.d.checkFolder(d.cwd) };
  }
  async create(draft) {
    const d = await this.validate(draft);
    const now = this.d.now();
    const iso = new Date(now).toISOString();
    const s = { ...d, id: newId(), timezone: this.d.timezone(), paused: false, createdAt: iso, updatedAt: iso };
    const signed = await signSchedule(s);
    await withSchedulesLock(async () => {
      const list = await readSchedules();
      if (list.length >= MAX_SCHEDULES) throw new ScheduleError("too-many");
      const latest = latestSlot(s, now);
      await writeRuns(s.id, { lastSlot: latest === null ? null : new Date(latest).toISOString(), runs: [] });
      await writeSchedules([...list, signed]);
    });
    this.d.log(`schedules: created ${s.id}`);
    await this.installOs(s);
    this.d.onChange();
    return s;
  }
  async update(id, draft) {
    const d = await this.validate(draft);
    const old = await this.validOne(id);
    const now = this.d.now();
    const s = { ...d, id, timezone: old.timezone, paused: old.paused, createdAt: old.createdAt, updatedAt: new Date(now).toISOString() };
    const signed = await signSchedule(s);
    const timeChanged = old.time !== s.time || JSON.stringify(old.frequency) !== JSON.stringify(s.frequency);
    const gone = await withSchedulesLock(async () => {
      const list = await readSchedules();
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) throw new ScheduleError("not-found");
      list[i] = signed;
      await writeSchedules(list);
      const f = await readRuns(id);
      if (timeChanged) {
        const latest = latestSlot(s, now);
        f.lastSlot = latest === null ? null : new Date(latest).toISOString();
      }
      const removed = trimRuns(f, s.keepRuns);
      await writeRuns(id, f);
      return removed;
    });
    await this.cleanup(s, gone);
    if (!s.paused) await this.installOs(s);
    this.d.log(`schedules: changed ${id}`);
    this.d.onChange();
    return s;
  }
  async remove(id) {
    if (!isScheduleId(id)) throw new ScheduleError("not-found");
    const { runs, stored } = await withSchedulesLock(async () => {
      const list = await readSchedules();
      const found = list.find((x) => x.id === id);
      if (!found) throw new ScheduleError("not-found");
      const f = await readRuns(id);
      await writeSchedules(list.filter((x) => x.id !== id));
      await removeRuns(id);
      return { runs: f.runs, stored: found };
    });
    const os25 = await this.osScheduler();
    await os25?.remove(id).catch((e) => this.d.log(`schedules: removing the system entry of ${id} failed: ${e.message}`));
    this.wakeFailed.delete(id);
    await this.cleanup(typeof stored.cwd === "string" ? looseSchedule(stored) : null, runs);
    this.d.log(`schedules: deleted ${id}`);
    this.d.onChange();
  }
  async setPaused(id, paused) {
    const old = await this.validOne(id);
    const now = this.d.now();
    const s = { ...old, paused, updatedAt: new Date(now).toISOString() };
    const signed = await signSchedule(s);
    await withSchedulesLock(async () => {
      const list = await readSchedules();
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) throw new ScheduleError("not-found");
      list[i] = signed;
      await writeSchedules(list);
      if (!paused) {
        const f = await readRuns(id);
        const latest = latestSlot(s, now);
        f.lastSlot = latest === null ? null : new Date(latest).toISOString();
        await writeRuns(id, f);
      }
    });
    if (paused) {
      const os25 = await this.osScheduler();
      await os25?.remove(id).catch((e) => this.d.log(`schedules: removing the system entry of ${id} failed: ${e.message}`));
      this.wakeFailed.delete(id);
    } else await this.installOs(s);
    this.d.onChange();
    return s;
  }
  async runNow(id) {
    const s = await this.validOne(id);
    const run2 = await this.addRun(s, { trigger: "manual" });
    void this.launch(s, run2);
    return run2;
  }
  async decideMissed(id, runId, action) {
    if (!isRunId(runId)) throw new ScheduleError("not-missed");
    const s = await this.validOne(id);
    let fire = null;
    const gone = await withSchedulesLock(async () => {
      const f = await readRuns(id);
      const m = f.runs.find((r) => r.id === runId);
      if (!m || m.status !== "missed" || m.decision !== "pending") throw new ScheduleError("not-missed");
      if (action === "skip") m.decision = "skipped";
      else {
        if (f.runs.some((r) => !isFinal(r.status))) throw new ScheduleError("busy");
        m.decision = "ran";
        fire = { id: newId(), ...m.slot ? { slot: m.slot } : {}, trigger: "missed", firedAt: new Date(this.d.now()).toISOString(), status: "starting" };
        f.runs.unshift(fire);
      }
      const removed = trimRuns(f, s.keepRuns);
      await writeRuns(id, f);
      return removed;
    });
    await this.cleanup(s, gone);
    if (fire) void this.launch(s, fire);
    this.d.onChange();
  }
  /** Adds a `starting` run now (Run now, a missed run run late), refused while another runs. */
  async addRun(s, o) {
    const run2 = { id: newId(), ...o.slot ? { slot: o.slot } : {}, trigger: o.trigger, firedAt: new Date(this.d.now()).toISOString(), status: "starting" };
    const gone = await withSchedulesLock(async () => {
      const f = await readRuns(s.id);
      if (f.runs.some((r) => !isFinal(r.status))) throw new ScheduleError("busy");
      f.runs.unshift(run2);
      if (run2.trigger === "manual") coverMissed(f, run2);
      const removed = trimRuns(f, s.keepRuns);
      await writeRuns(s.id, f);
      return removed;
    });
    await this.cleanup(s, gone);
    this.d.onChange();
    return run2;
  }
  // ---- The OS entries -----------------------------------------------------------------------------------------
  async installOs(s) {
    const os25 = await this.osScheduler();
    if (!os25) return;
    try {
      await this.d.writeWake();
      await os25.install(s.id, wakeRule(s.frequency, s.time));
      this.wakeFailed.delete(s.id);
    } catch (e) {
      this.wakeFailed.add(s.id);
      this.d.log(`schedules: the system entry of ${s.id} could not be written: ${e.message}`);
    }
  }
  /** Every active, valid schedule has its OS entry; entries of this app with no such schedule go. */
  async syncOs() {
    const os25 = await this.osScheduler();
    if (!os25) return;
    try {
      await this.d.writeWake();
      const want = (await this.verified()).flatMap((v) => v.schedule && !v.schedule.paused ? [v.schedule] : []);
      const have = new Set(await os25.list());
      for (const s of want) if (!have.has(s.id)) await this.installOs(s);
      for (const id of have) if (!want.some((s) => s.id === id)) await os25.remove(id).catch((e) => this.d.log(`schedules: removing the system entry of ${id} failed: ${e.message}`));
    } catch (e) {
      this.d.log(`schedules: system scheduler sync failed: ${e.message}`);
    }
  }
  // ---- Firing ------------------------------------------------------------------------------------------------
  /** Checks every schedule's slots once. Never throws. */
  async tick() {
    if (this.ticking || this.stopped) return;
    this.ticking = true;
    const fires = [];
    let changed = false;
    try {
      const now = this.d.now();
      const nowIso = new Date(now).toISOString();
      const valid = (await this.verified()).flatMap((v) => v.schedule ? [v.schedule] : []);
      for (const s of valid) {
        if (s.paused) continue;
        const gone = await withSchedulesLock(async () => {
          const f = await readRuns(s.id);
          const latest = latestSlot(s, now);
          const last = f.lastSlot ? Date.parse(f.lastSlot) : Date.parse(s.createdAt);
          if (latest === null || !(latest > last)) return null;
          const slot = new Date(latest).toISOString();
          const active = f.runs.some((r) => !isFinal(r.status));
          f.lastSlot = slot;
          if (now - latest > LATE_GRACE_MS) {
            const count = slotsBetween(s, last, now);
            const pending = f.runs.find((r) => r.status === "missed" && r.decision === "pending");
            const cover = f.runs.find((r) => coversMissed(r) && (!isFinal(r.status) || Date.parse(r.firedAt) > latest));
            if (cover) {
              f.runs.unshift({ id: newId(), slot, trigger: "schedule", firedAt: nowIso, status: "missed", missedCount: count, decision: "covered", coveredBy: cover.id, coveredAt: cover.firedAt });
            } else if (pending) {
              pending.slot = slot;
              pending.missedCount = (pending.missedCount ?? 1) + count;
            } else if (s.askMissed || active) {
              f.runs.unshift({ id: newId(), slot, trigger: "schedule", firedAt: nowIso, status: "missed", missedCount: count, decision: "pending" });
            } else {
              const run2 = { id: newId(), slot, trigger: "late", firedAt: nowIso, status: "starting" };
              f.runs.unshift(run2);
              fires.push({ s, run: run2 });
            }
          } else if (active) {
            f.runs.unshift({ id: newId(), slot, trigger: "schedule", firedAt: nowIso, status: "skipped", error: "already-running", endedAt: nowIso });
          } else {
            const run2 = { id: newId(), slot, trigger: "schedule", firedAt: nowIso, status: "starting" };
            f.runs.unshift(run2);
            fires.push({ s, run: run2 });
          }
          const removed = trimRuns(f, s.keepRuns);
          await writeRuns(s.id, f);
          return removed;
        });
        if (gone) {
          changed = true;
          await this.cleanup(s, gone);
        }
      }
    } catch (e) {
      this.d.log(`schedules: check failed: ${e.message}`);
    } finally {
      this.ticking = false;
    }
    for (const { s, run: run2 } of fires) {
      this.d.log(`schedules: ${s.id} fires (${run2.trigger})`);
      void this.launch(s, run2);
    }
    if (changed) this.d.onChange();
  }
  /** Starts the run's session (see start). Never throws. */
  launch(s, run2) {
    const p = this.startRun(s, run2).finally(() => this.launches.delete(p));
    this.launches.add(p);
    return p;
  }
  /** Resolves once every start under way has ended (tests, and a hub that stops). */
  async settled() {
    while (this.launches.size) await Promise.all([...this.launches]);
  }
  async startRun(s, run2) {
    this.inFlight.add(run2.id);
    try {
      let cwd;
      try {
        cwd = await this.d.checkFolder(s.cwd);
      } catch (e) {
        const code2 = e instanceof ScheduleError && e.code === "home-folder" ? "home-folder" : "folder-missing";
        await this.finish(s.id, run2.id, "failed", { error: code2 });
        return;
      }
      const configDir = await this.d.configDirOf(cwd).catch(() => void 0);
      let r;
      try {
        r = await this.d.start({
          cwd,
          name: runSessionName(s.name),
          ...s.model ? { model: s.model } : {},
          ...s.effort ? { effort: s.effort } : {},
          permissionMode: s.mode,
          configDir
        });
      } catch (e) {
        r = { ok: false, error: e.message };
      }
      if (!r.ok) {
        this.d.log(`schedules: ${s.id} run ${run2.id} could not start: ${r.error}`);
        const error = r.code ?? (/not trusted|trust (this|the) folder|trust dialog/i.test(r.error) ? /home directory/i.test(r.error) ? "home-folder" : "untrusted" : /not found on the PATH/i.test(r.error) ? "claude-missing" : "start-failed");
        await this.finish(s.id, run2.id, "failed", { error });
        return;
      }
      if (!r.bgId) {
        this.d.log(`schedules: ${s.id} run ${run2.id}: claude --bg showed no session id`);
        await this.finish(s.id, run2.id, "failed", { error: "start-failed" });
        return;
      }
      await this.patchRun(s.id, run2.id, (x) => {
        x.status = "running";
        x.bgId = r.ok ? r.bgId : void 0;
      });
      this.sessions.byBg.set(r.bgId, s.id);
    } catch (e) {
      this.d.log(`schedules: ${s.id} run ${run2.id} failed: ${e.message}`);
    } finally {
      this.inFlight.delete(run2.id);
      this.d.onChange();
    }
  }
  async patchRun(id, runId, fn) {
    return withSchedulesLock(async () => {
      const f = await readRuns(id);
      const r = f.runs.find((x) => x.id === runId);
      if (!r) return null;
      fn(r);
      await writeRuns(id, f);
      return r;
    });
  }
  finish(id, runId, status, extra = {}) {
    return withSchedulesLock(async () => {
      const f = await readRuns(id);
      const r = f.runs.find((x) => x.id === runId);
      if (!r) return null;
      Object.assign(r, extra);
      r.status = status;
      r.endedAt = new Date(this.d.now()).toISOString();
      if (!r.deliveredAt) uncoverMissed(f, runId);
      await writeRuns(id, f);
      return r;
    });
  }
  /** Removes the sessions of runs dropped from a history. Never throws. */
  async cleanup(s, gone) {
    for (const r of gone) {
      if (r.bgId) {
        const configDir = s ? await this.d.configDirOf(s.cwd).catch(() => void 0) : void 0;
        const res = await this.d.manage("rm", r.bgId, configDir).catch((e) => ({ ok: false, error: e.message }));
        if (!res.ok) this.d.log(`schedules: claude rm ${r.bgId} failed: ${res.error}`);
      }
      if (r.sessionId) await this.d.markRemoved(r.sessionId).catch(() => {
      });
    }
  }
  // ---- Following runs ------------------------------------------------------------------------------------------
  /** Moves every run under way one step. Never throws. */
  async pollRuns() {
    if (this.stepping || this.stopped) return;
    this.stepping = true;
    let changed = false;
    try {
      const all = [];
      for (const { stored, schedule } of await this.verified()) all.push({ id: stored.id, runs: (await readRuns(stored.id)).runs, schedule });
      this.refreshSessions(all);
      for (const { runs, schedule } of all) {
        if (!schedule) continue;
        for (const run2 of runs) if (!isFinal(run2.status) && await this.step(schedule, run2)) changed = true;
      }
    } catch (e) {
      this.d.log(`schedules: following runs failed: ${e.message}`);
    } finally {
      this.stepping = false;
    }
    if (changed) this.d.onChange();
  }
  /** One step of a run under way; true when its record changed. */
  async step(s, run2) {
    const now = this.d.now();
    const age = now - Date.parse(run2.firedAt);
    if (run2.status === "starting") {
      if (this.inFlight.has(run2.id) || age < START_STALE_MS) return false;
      await this.finish(s.id, run2.id, "failed", { error: "interrupted" });
      return true;
    }
    if (!run2.bgId) {
      await this.finish(s.id, run2.id, "failed", { error: "start-failed" });
      return true;
    }
    let sid = run2.sessionId;
    if (!sid) {
      const live = await this.d.listLive().catch(() => null);
      sid = live?.find((l) => l.bgId === run2.bgId)?.sessionId;
      if (sid) {
        const found = sid;
        await this.patchRun(s.id, run2.id, (r) => r.sessionId = found);
        this.sessions.bySession.set(found, s.id);
      } else {
        if (age > CONNECT_TIMEOUT_MS) {
          await this.finish(s.id, run2.id, "failed", { error: "not-connected" });
          return true;
        }
        return false;
      }
    }
    if (!run2.deliveredAt) {
      if (!await this.d.isConnected(sid).catch(() => false)) {
        if (age > CONNECT_TIMEOUT_MS) {
          await this.finish(s.id, run2.id, "failed", { error: "not-connected" });
          return true;
        }
        return Boolean(!run2.sessionId);
      }
      const target = sid;
      let failed = false;
      await withSchedulesLock(async () => {
        const f = await readRuns(s.id);
        const r = f.runs.find((x) => x.id === run2.id);
        if (!r || r.deliveredAt || isFinal(r.status)) return;
        try {
          const m = await this.d.send(target, s.prompt);
          r.messageId = m.id;
          r.deliveredAt = new Date(this.d.now()).toISOString();
          await writeRuns(s.id, f);
        } catch (e) {
          this.d.log(`schedules: ${s.id} run ${run2.id}: the task could not be queued: ${e.message}`);
          failed = true;
        }
      });
      if (failed && age > CONNECT_TIMEOUT_MS) {
        await this.finish(s.id, run2.id, "failed", { error: "send-failed" });
      }
      return true;
    }
    const view = await this.d.sessionView(sid).catch(() => void 0);
    if (!view || view.state === "disconnected") {
      await this.finish(s.id, run2.id, "stopped");
      return true;
    }
    if (view.state === "busy" && age > s.maxMinutes * 6e4) {
      const configDir = await this.d.configDirOf(s.cwd).catch(() => void 0);
      const r = await this.d.manage("stop", run2.bgId, configDir).catch((e) => ({ ok: false, error: e.message }));
      if (!r.ok) this.d.log(`schedules: claude stop ${run2.bgId} failed: ${r.error}`);
      await this.finish(s.id, run2.id, "timed-out");
      return true;
    }
    if (view.state === "waiting" || view.needsInput) {
      if (run2.status === "waiting") return false;
      const q = view.pendingQuestion?.questions[0]?.question;
      await this.patchRun(s.id, run2.id, (r) => {
        r.status = "waiting";
        if (q) r.summary = firstLine(q);
      });
      return true;
    }
    if (view.state === "idle" && run2.messageId && !view.pendingAppMessageIds.includes(run2.messageId)) {
      const events = await this.d.events(sid).catch(() => []);
      const at = events.findIndex((e) => e.kind === "user" && e.appMessageId === run2.messageId);
      const reply = at >= 0 ? events.slice(at + 1).filter((e) => e.kind === "assistant").at(-1) : void 0;
      if (reply) {
        await this.finish(s.id, run2.id, "done", { summary: firstLine(reply.text) });
        return true;
      }
    }
    if (run2.status === "waiting" && view.state === "busy") {
      await this.patchRun(s.id, run2.id, (r) => r.status = "running");
      return true;
    }
    return false;
  }
  /** The hub must stay up: a run is starting or working, or a slot is near. */
  async holdsHub() {
    const now = this.d.now();
    for (const { schedule } of await this.verified()) {
      if (!schedule) continue;
      const runs = (await readRuns(schedule.id)).runs;
      if (runs.some((r) => r.status === "starting" || r.status === "running")) return true;
      if (schedule.paused) continue;
      const next = nextSlot(schedule, now);
      if (next !== null && next - now <= HOLD_BEFORE_MS) return true;
    }
    return false;
  }
};
function looseSchedule(s) {
  const str3 = (v, max) => typeof v === "string" ? v.slice(0, max) : "";
  return {
    id: s.id,
    name: str3(s.name, 80) || s.id,
    prompt: str3(s.prompt, 2e3),
    cwd: str3(s.cwd, 4096),
    frequency: { kind: "daily" },
    time: typeof s.time === "string" && /^\d\d:\d\d$/.test(s.time) ? s.time : "00:00",
    mode: s.mode === "manual" ? "manual" : "auto",
    maxMinutes: 30,
    keepRuns: 32,
    askMissed: true,
    notify: false,
    timezone: typeof s.timezone === "string" ? s.timezone.slice(0, 64) : "UTC",
    paused: true,
    createdAt: str3(s.createdAt, 40),
    updatedAt: str3(s.updatedAt, 40)
  };
}

// src/hub/scheduler/folderCheck.ts
import fs43 from "node:fs/promises";
import os21 from "node:os";
import path41 from "node:path";
async function scheduleFolder(cwd, home = os21.homedir()) {
  let real;
  try {
    real = await resolveHomeFolder(cwd, home);
  } catch (e) {
    if (e instanceof FolderError) throw new ScheduleError(e.code === "outside" || e.code === "invalid" ? "folder-outside" : "folder-missing");
    throw e;
  }
  let homeReal = path41.resolve(home);
  try {
    homeReal = await fs43.realpath(home);
  } catch {
  }
  if (real === homeReal) throw new ScheduleError("home-folder");
  return real;
}
var MAX_CONFIG_BYTES = 32 * 1024 * 1024;
async function folderTrusted(dir, configDir, home = os21.homedir()) {
  const ownDir = configDirFor(configDir, home);
  const file = ownDir ? path41.join(ownDir, ".claude.json") : path41.join(home, ".claude.json");
  let projects;
  try {
    const st = await fs43.stat(file);
    if (st.size > MAX_CONFIG_BYTES) return false;
    projects = JSON.parse(await fs43.readFile(file, "utf8")).projects;
  } catch {
    return false;
  }
  if (!projects || typeof projects !== "object") return false;
  const top = path41.resolve(home);
  for (let d = path41.resolve(dir); ; d = path41.dirname(d)) {
    if (d === top) return false;
    if (projects[d]?.hasTrustDialogAccepted === true) return true;
    if (path41.dirname(d) === d) return false;
  }
}

// src/hub/scheduler/draftChat.ts
import { spawn as nodeSpawn8 } from "node:child_process";
import fs44 from "node:fs/promises";
import path42 from "node:path";
var MAX_DRAFT_MESSAGES = 20;
var MAX_DRAFT_TEXT = 4e3;
var DRAFT_TIMEOUT_MS = 12e4;
var DraftError = class extends Error {
  constructor(code2) {
    super(code2);
    this.code = code2;
    this.name = "DraftError";
  }
  code;
};
var DRAFT_ARGS = ["-p", "--tools", "", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence", "--output-format", "json", "--model", "sonnet"];
function claudeDraftModel(o) {
  return async (prompt) => {
    const platform = o.platform ?? process.platform;
    const win = platform === "win32";
    const spawn3 = o.spawn ?? nodeSpawn8;
    const isDir2 = o.isDir ?? folderExists;
    const cwd = await o.cwd();
    if (!isDir2(cwd)) return { ok: false, error: FOLDER_MISSING, code: "folder-missing" };
    const exe = (o.claude ?? resolveClaude)();
    if (!exe) return { ok: false, error: CLAUDE_MISSING, code: "claude-missing" };
    const env = cleanEnv(o.env ?? process.env);
    if (win) env.NoDefaultCurrentDirectoryInExePath = "1";
    return new Promise((resolve2) => {
      let out = "";
      let err = "";
      let done = false;
      const finish = (r) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve2(r);
      };
      let child;
      try {
        const c = claudeCommand(exe, DRAFT_ARGS, platform, env);
        child = spawn3(c.file, c.args, { cwd, env, shell: c.shell, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
      } catch (e) {
        return resolve2({ ok: false, error: e.message });
      }
      const timer = setTimeout(() => {
        child.kill();
        finish({ ok: false, error: "claude -p did not answer in time" });
      }, o.timeoutMs ?? DRAFT_TIMEOUT_MS);
      child.stdout?.on("data", (d) => {
        if (out.length < 512 * 1024) out += String(d);
      });
      child.stderr?.on("data", (d) => {
        if (err.length < 2e3) err += String(d);
      });
      child.on("error", (e) => {
        if (e.code !== "ENOENT") return finish({ ok: false, error: e.message });
        finish(isDir2(cwd) ? { ok: false, error: CLAUDE_MISSING, code: "claude-missing" } : { ok: false, error: FOLDER_MISSING, code: "folder-missing" });
      });
      child.on("close", (code2) => {
        if (code2 !== 0) return finish({ ok: false, error: `claude -p exited with ${code2}: ${(err || out).trim().split("\n")[0]?.slice(0, 200) ?? ""}` });
        try {
          const j = JSON.parse(out);
          if (j.is_error === true || typeof j.result !== "string") return finish({ ok: false, error: "claude -p answered with an error" });
          finish({ ok: true, text: j.result });
        } catch {
          finish({ ok: false, error: "claude -p answered something that is not JSON" });
        }
      });
      child.stdin?.end(prompt);
    });
  };
}
async function draftFolder() {
  const dir = path42.join(paths().home, "drafts");
  await fs44.mkdir(dir, { recursive: true, mode: 448 });
  return dir;
}
function parseAnswer(text) {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1];
  const candidates2 = [fenced, text, text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)].filter((x) => !!x && x.includes("{"));
  for (const c of candidates2) {
    try {
      const j = JSON.parse(c.trim());
      if (j && typeof j === "object" && !Array.isArray(j)) return j;
    } catch {
    }
  }
  return null;
}
var intIn2 = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
async function keepValid(raw, folder) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const d = raw;
  const out = {};
  if (typeof d.name === "string" && validScheduleName(d.name.trim().slice(0, 80))) out.name = d.name.trim().slice(0, 80);
  if (validPrompt(d.prompt)) out.prompt = d.prompt;
  if (typeof d.cwd === "string" && d.cwd) {
    const real = await folder(d.cwd).catch(() => null);
    if (real) out.cwd = real;
  }
  if (validFrequency(d.frequency)) {
    const f = d.frequency;
    out.frequency = f.kind === "weekdays" ? { kind: "weekdays", days: [...f.days].sort((a, b) => a - b) } : f;
  }
  if (validTime(d.time)) out.time = d.time;
  if (typeof d.model === "string" && d.model && validModel(d.model)) out.model = d.model;
  if (typeof d.effort === "string" && d.effort && validEffort(d.effort)) out.effort = d.effort;
  if (SCHEDULE_MODES.includes(d.mode)) out.mode = d.mode;
  if (intIn2(d.maxMinutes, MIN_MINUTES, MAX_MINUTES)) out.maxMinutes = d.maxMinutes;
  if (intIn2(d.keepRuns, 1, MAX_KEEP)) out.keepRuns = d.keepRuns;
  if (typeof d.askMissed === "boolean") out.askMissed = d.askMissed;
  if (typeof d.notify === "boolean") out.notify = d.notify;
  return out;
}
function draftPrompt(o) {
  const talk = o.messages.map((m) => `${m.role === "user" ? "PERSON" : "YOU"}: ${m.text}`).join("\n\n");
  return [
    "You help a person set up a scheduled task in AI Chat Center, an app that starts Claude Code on their own computer at set times and gives it the task as its first message.",
    "You have no tools and cannot run, read or change anything. You only fill a draft; the person reviews it in a form and confirms before anything is activated. Never claim that something was scheduled.",
    "",
    "The draft fields:",
    "- name: a short title, at most 80 characters.",
    "- prompt: the instructions Claude Code gets on every run, complete and self-contained, written in the person's language.",
    `- cwd: the absolute path of the folder it runs in. It must be inside ${o.home} and must not be ${o.home} itself. Folders the person used before: ${o.folders.length ? o.folders.join(", ") : "(none)"}. Never invent a folder: ask when unsure.`,
    '- frequency: {"kind":"daily"}, or {"kind":"weekdays","days":[...]} with 0=Sunday to 6=Saturday, or {"kind":"monthly","day":1..28}.',
    `- time: "HH:MM", 24-hour, in the time zone ${o.timezone}.`,
    '- model: "opus", "sonnet", "haiku" or "fable"; leave it out for the default.',
    '- effort: "low", "medium", "high", "xhigh" or "max"; leave it out for the default.',
    '- mode: "auto" (Claude Code approves safe actions by itself and stops on risky ones: right for tasks that edit files or commit) or "manual" (it asks before every action that needs a permission).',
    "- maxMinutes: 5 to 720 (default 30). keepRuns: 1 to 200 (default 32). askMissed: true to ask before running a missed run. notify: true for a notification when done.",
    "",
    `Ask for what is missing, one or two short questions at a time, in the person's language (the app is in ${o.language}). When the draft is complete, say so and tell them to review it and activate it.`,
    "",
    `The draft so far: ${JSON.stringify(o.draft)}`,
    "",
    "The conversation:",
    talk,
    "",
    'Answer with only one JSON object and nothing else: {"reply": "<your message to the person>", "draft": {<every field known so far>}}'
  ].join("\n");
}
var DraftChat = class {
  constructor(d) {
    this.d = d;
  }
  d;
  busy = false;
  async reply(body2) {
    const b = body2 && typeof body2 === "object" ? body2 : {};
    const messages = Array.isArray(b.messages) ? b.messages : null;
    if (!messages || messages.length === 0 || messages.length > MAX_DRAFT_MESSAGES || !messages.every((m) => m && typeof m === "object" && (m.role === "user" || m.role === "assistant") && typeof m.text === "string" && m.text.trim() !== "" && m.text.length <= MAX_DRAFT_TEXT) || messages.at(-1).role !== "user") {
      throw new DraftError("invalid");
    }
    if (this.busy) throw new DraftError("busy");
    this.busy = true;
    try {
      const current = await keepValid(b.draft, this.d.folder);
      const prompt = draftPrompt({
        messages,
        draft: current,
        home: this.d.home,
        folders: await this.d.folders().catch(() => []),
        timezone: this.d.timezone(),
        language: await this.d.language().catch(() => "en")
      });
      const r = await this.d.model(prompt);
      if (!r.ok) {
        this.d.log(`schedules: configure with Claude failed: ${r.error}`);
        if (r.code === "claude-missing") throw new ClaudeMissingError();
        throw new DraftError("failed");
      }
      const parsed = parseAnswer(r.text);
      if (!parsed || typeof parsed.reply !== "string" || !parsed.reply.trim()) throw new DraftError("unreadable");
      const draft = { ...current, ...await keepValid(parsed.draft, this.d.folder) };
      return { reply: parsed.reply.trim().slice(0, MAX_DRAFT_TEXT), draft };
    } finally {
      this.busy = false;
    }
  }
};

// src/hub/routes/schedules.ts
var STATUS = {
  invalid: 400,
  "not-found": 404,
  "home-folder": 400,
  "folder-missing": 400,
  "folder-outside": 400,
  busy: 409,
  "invalid-signature": 409,
  "not-missed": 409,
  "too-many": 409
};
var httpError = (e) => Object.assign(new HttpError(STATUS[e.code], e.code, e.code), e.fields.length ? { fields: e.fields } : {});
function createScheduleRoutes(ctx, scheduler, opts) {
  const wrap = async (fn) => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ScheduleError) throw httpError(e);
      throw e;
    }
  };
  return async (req, res, url) => {
    const p = url.pathname;
    if (p !== "/api/schedules" && !p.startsWith("/api/schedules/")) return false;
    const method = req.method ?? "GET";
    if (p === "/api/schedules" && method === "GET") return sendJson(res, 200, await scheduler.list());
    if (p === "/api/schedules" && method === "POST") {
      const body2 = await readJsonBody(req, MAX_MESSAGE_BODY);
      const s = await wrap(() => scheduler.create(body2));
      return sendJson(res, 201, { schedule: s });
    }
    if (p === "/api/schedules/folder" && method === "GET") {
      const cwd = url.searchParams.get("cwd") ?? "";
      return sendJson(res, 200, await wrap(() => opts.checkFolder(cwd)));
    }
    if (p === "/api/schedules/draft" && method === "POST") {
      if (!opts.draftChat) throw new HttpError(404, "not found");
      const body2 = await readJsonBody(req, MAX_MESSAGE_BODY);
      try {
        return sendJson(res, 200, await opts.draftChat.reply(body2));
      } catch (e) {
        if (e instanceof ClaudeMissingError) throw claudeMissingHttp();
        if (!(e instanceof DraftError)) throw e;
        throw new HttpError(e.code === "invalid" ? 400 : e.code === "busy" ? 409 : 502, `draft-${e.code}`, `draft-${e.code}`);
      }
    }
    const m = /^\/api\/schedules\/([^/]+)(?:\/(pause|resume|run|missed\/([^/]+)))?$/.exec(p);
    if (!m || !isScheduleId(m[1])) {
      req.resume();
      throw new HttpError(404, "not found");
    }
    const id = m[1];
    const action = m[2];
    if (action === void 0 && method === "PUT") {
      const body2 = await readJsonBody(req, MAX_MESSAGE_BODY);
      return sendJson(res, 200, { schedule: await wrap(() => scheduler.update(id, body2)) });
    }
    if (action === void 0 && method === "DELETE") {
      req.resume();
      await wrap(() => scheduler.remove(id));
      return sendJson(res, 200, { ok: true });
    }
    if ((action === "pause" || action === "resume") && method === "POST") {
      req.resume();
      return sendJson(res, 200, { schedule: await wrap(() => scheduler.setPaused(id, action === "pause")) });
    }
    if (action === "run" && method === "POST") {
      req.resume();
      return sendJson(res, 202, { run: await wrap(() => scheduler.runNow(id)) });
    }
    if (m[3] !== void 0 && method === "POST") {
      if (!isRunId(m[3])) {
        req.resume();
        throw new HttpError(404, "not found");
      }
      const body2 = await readJsonBody(req);
      const a = body2 && typeof body2 === "object" ? body2.action : void 0;
      if (a !== "run" && a !== "skip") throw new HttpError(400, "invalid action");
      await wrap(() => scheduler.decideMissed(id, m[3], a));
      return sendJson(res, 200, { ok: true });
    }
    req.resume();
    void ctx;
    throw new HttpError(404, "not found");
  };
}

// src/hub/server.ts
async function createHub(opts) {
  const { provider, token, staticDir } = opts;
  const pollMs = opts.pollMs ?? 500;
  const rawLog = opts.log ?? (() => {
  });
  const log = (msg) => rawLog(redactAppSecrets(msg, [token]));
  let port = opts.port;
  const pairing = createPairing();
  const stream = createEventStream({ provider, pollMs, pollTimeoutMs: opts.pollTimeoutMs ?? 1e4, log });
  const ctx = createHubContext({ ...opts, log }, stream.fanOut);
  const publicRoutes = createPublicRoutes(ctx, pairing, () => port, createPeerCheck({ ...opts.pairPeer, log }));
  const { route: windowRoutes, liveWindows } = createWindowRoutes(ctx, stream, pairing);
  const { route: terminalRoutes, terminals, stopWatch: stopTerminalWatch } = createTerminalRoutes(ctx);
  const backgroundRoutes = createBackgroundRoutes(ctx, terminals);
  const sideQuestions = createSideQuestionRoutes(ctx, terminals);
  const messageRoutes = createMessageRoutes(ctx);
  const stopUpdates = opts.updates?.onChange(() => stream.fanOut({ type: "sessions" }));
  const scheduler = opts.schedules ? createScheduler(ctx, opts.schedules, stream.fanOut) : void 0;
  const routes = [
    ...scheduler && opts.schedules ? [createScheduleRoutes(ctx, scheduler, { checkFolder: scheduleFolderCheck(ctx), draftChat: createDraftChat(ctx, opts.schedules) })] : [],
    windowRoutes,
    createFolderRoutes(ctx),
    createConfigRoutes(ctx),
    backgroundRoutes.route,
    terminalRoutes,
    createSidePanelRoutes(ctx),
    sideQuestions.route,
    messageRoutes.route,
    createSessionRoutes(ctx, [messageRoutes.session, backgroundRoutes.session])
  ];
  const serveStatic = createStaticHandler(staticDir);
  const handleApi = async (req, res, url) => {
    const p = url.pathname;
    if (await publicRoutes(req, res, url) !== false) return;
    const bearer = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ""))?.[1];
    const streamPath = p === "/api/stream" || /^\/api\/sessions\/[^/]+\/terminal\/stream$/.test(p);
    const given = streamPath ? bearer ?? url.searchParams.get("token") : bearer;
    if (!tokenOk(given, token)) return sendJson(res, 401, { error: "unauthorized" });
    for (const route of routes) if (await route(req, res, url) !== false) return;
    sendJson(res, 404, { error: "not found" });
  };
  const server = http.createServer(async (req, res) => {
    const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const allowedOrigins = allowedHosts.map((h) => `http://${h}`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    try {
      const rawUrl = req.url ?? "";
      let url;
      try {
        if (!rawUrl.startsWith("/")) throw new Error("bad url");
        url = new URL(rawUrl, `http://127.0.0.1:${port}`);
      } catch {
        return sendJson(res, 400, { error: "bad request" });
      }
      const isApi = url.pathname === "/api" || url.pathname.startsWith("/api/");
      if (isApi) res.setHeader("Cache-Control", "no-store");
      const origin = req.headers.origin;
      if (!allowedHosts.includes(String(req.headers.host ?? "")) || origin !== void 0 && !allowedOrigins.includes(origin)) {
        return sendJson(res, 403, { error: "forbidden" });
      }
      if (isApi) {
        const changes = req.method !== "GET" && req.method !== "HEAD";
        if (changes) provider.invalidateSessions?.();
        try {
          await handleApi(req, res, url);
        } finally {
          if (changes) provider.invalidateSessions?.();
        }
      } else await serveStatic(req, res, url.pathname);
    } catch (e) {
      if (res.headersSent) return void res.end();
      if (e instanceof HttpError) {
        const fields = e.fields;
        return sendJson(res, e.status, { ...e.extra, error: e.message, ...e.code ? { code: e.code } : {}, ...fields ? { fields } : {} });
      }
      if (e instanceof SessionDisconnectedError) return sendJson(res, 409, { error: "session disconnected", code: "session-disconnected" });
      if (e instanceof SessionProtocolError) {
        return sendJson(res, 409, { error: `session runs ${e.direction === "older" ? "an older" : "a newer"} version`, code: `session-${e.direction}-version` });
      }
      log(`request failed: ${e.stack ?? e.message}`);
      sendJson(res, 500, { error: "internal error" });
    }
  });
  const sockets = /* @__PURE__ */ new Set();
  server.on("connection", (s) => {
    sockets.add(s);
    s.once("close", () => sockets.delete(s));
  });
  await new Promise((resolve2, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve2();
    });
  });
  port = server.address().port;
  server.on("error", (e) => log(`server error: ${e.code ?? ""} ${e.message}`));
  return {
    url: `http://127.0.0.1:${port}`,
    clients: () => stream.size(),
    windows: () => liveWindows(),
    server,
    ...scheduler ? { scheduler } : {},
    close: () => new Promise((resolve2) => {
      stream.stop();
      scheduler?.stop();
      stopUpdates?.();
      stopTerminalWatch();
      backgroundRoutes.stop();
      void terminals.closeAll();
      stream.sayBye();
      void Promise.allSettled([writePresence(0), sideQuestions.stop()]).then(() => {
        server.close(() => resolve2());
        closeAllConnections(server, sockets);
      });
    })
  };
}
function closeAllConnections(server, sockets) {
  const native = server.closeAllConnections;
  if (typeof native === "function") native.call(server);
  else for (const s of sockets) s.destroy();
}
function createScheduler(ctx, o, fanOut) {
  const { opts, provider, log, listLive, bgPlatform } = ctx;
  const home = opts.bg?.home ?? os22.homedir();
  return new Scheduler({
    now: ctx.now,
    log,
    timezone: o.timezone ?? (() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"),
    secret: () => installSecret(),
    checkFolder: (cwd) => scheduleFolder(cwd, home),
    configDirOf: async (cwd) => configDirOf(await listRegistrations(), cwd, bgPlatform),
    start: opts.bg?.start ?? ((s) => startInBackground(s)),
    listLive,
    isConnected: async (sid) => {
      const r = await getRegistration(sid);
      return !!r && isActive(r);
    },
    send: (sid, text) => provider.send(sid, text),
    sessionView: async (sid) => (await (provider.currentSessions?.() ?? provider.listSessions())).connected.find((s) => s.sessionId === sid),
    events: (sid) => provider.events(sid),
    manage: opts.bg?.manage ?? ((a, id, dir) => manageBackground(a, id, dir)),
    markRemoved: (sid) => markRemoved(sid),
    osScheduler: o.osScheduler,
    writeWake: o.writeWake,
    onChange: () => fanOut({ type: "sessions" }),
    platform: bgPlatform
  });
}
function scheduleFolderCheck(ctx) {
  const home = ctx.opts.bg?.home ?? os22.homedir();
  return async (cwd) => {
    const real = await scheduleFolder(cwd, home);
    const configDir = configDirOf(await listRegistrations(), real, ctx.bgPlatform);
    return { cwd: real, trusted: await folderTrusted(real, configDir, home) };
  };
}
function createDraftChat(ctx, o) {
  const home = ctx.opts.bg?.home ?? os22.homedir();
  return new DraftChat({
    model: o.draftModel ?? claudeDraftModel({ cwd: draftFolder, platform: ctx.bgPlatform }),
    folder: (cwd) => scheduleFolder(cwd, home).catch(() => null),
    folders: async () => (await ctx.folders()).map((f) => f.cwd),
    home,
    timezone: o.timezone ?? (() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"),
    language: async () => (await loadConfig()).language,
    log: ctx.log
  });
}

// src/hub/main.ts
import os24 from "node:os";

// src/hub/updateCheck/install.ts
import fs45 from "node:fs";
import os23 from "node:os";
import path43 from "node:path";
import { fileURLToPath } from "node:url";
var MAX_FILE2 = 1024 * 1024;
var VERSION_RE2 = /^\d+\.\d+\.\d+$/;
function readSmallFile(p) {
  try {
    const st = fs45.statSync(p);
    if (!st.isFile() || st.size > MAX_FILE2) return void 0;
    return fs45.readFileSync(p, "utf8");
  } catch {
    return void 0;
  }
}
var defaultPluginRoot = () => path43.resolve(path43.dirname(fileURLToPath(import.meta.url)), "..");
var asObj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : void 0;
var field = (o, k) => o && Object.hasOwn(o, k) ? o[k] : void 0;
var nonEmpty2 = (v) => typeof v === "string" && v ? v : void 0;
function readJson2(file, readFile) {
  const text = readFile(file);
  if (text === void 0) return void 0;
  try {
    return JSON.parse(text);
  } catch {
    return void 0;
  }
}
var norm = (p) => process.platform === "win32" ? path43.resolve(p).toLowerCase() : path43.resolve(p);
function isInside2(outer, inner) {
  const rel = path43.relative(norm(outer), norm(inner));
  return rel === "" || rel !== ".." && !rel.startsWith(`..${path43.sep}`) && !path43.isAbsolute(rel);
}
function cacheLocation(root) {
  const version = path43.resolve(root);
  const pluginDir = path43.dirname(version);
  const mktDir = path43.dirname(pluginDir);
  const cacheDir = path43.dirname(mktDir);
  const pluginsDir = path43.dirname(cacheDir);
  const configDir = path43.dirname(pluginsDir);
  const same2 = (a, b) => process.platform === "win32" ? a.toLowerCase() === b : a === b;
  if (!same2(path43.basename(cacheDir), "cache") || !same2(path43.basename(pluginsDir), "plugins")) return null;
  const marketplace = path43.basename(mktDir);
  const plugin = path43.basename(pluginDir);
  if (!marketplace || !plugin || !path43.basename(version) || configDir === pluginsDir) return null;
  return { configDir, marketplace, plugin };
}
function pluginPathFrom(source) {
  const s = path43.posix.normalize(source.replace(/\\/g, "/")).replace(/\/+$/, "");
  if (s === "." || s === "") return "";
  if (s === ".." || s.startsWith("../") || s.startsWith("/") || /^[A-Za-z]:/.test(s)) return null;
  return s;
}
function marketplacePluginPath(clone, plugin, readFile) {
  const manifest = asObj(readJson2(path43.join(clone, ".claude-plugin", "marketplace.json"), readFile));
  const list = field(manifest, "plugins");
  if (!Array.isArray(list)) return "plugin";
  const entry = list.map(asObj).find((p) => field(p, "name") === plugin);
  if (!entry) return "plugin";
  const source = field(entry, "source");
  return typeof source === "string" ? pluginPathFrom(source) : null;
}
function folderSourceRoot(source) {
  const kind = field(source, "source");
  const p = nonEmpty2(field(source, "path"));
  if (!p || !path43.isAbsolute(p)) return void 0;
  if (kind === "directory") return p;
  if (kind !== "file") return void 0;
  const dir = path43.dirname(p);
  return path43.basename(dir) === ".claude-plugin" ? path43.dirname(dir) : dir;
}
function hubInstall(opts = {}) {
  const readFile = opts.readFile ?? readSmallFile;
  const root = path43.resolve(opts.pluginRoot ?? defaultPluginRoot());
  const cache2 = cacheLocation(root);
  if (cache2) {
    const known2 = asObj(readJson2(path43.join(cache2.configDir, "plugins", "known_marketplaces.json"), readFile));
    const entry = asObj(field(known2, cache2.marketplace));
    const source = asObj(field(entry, "source"));
    if (field(source, "source") !== "github") return null;
    const repo = nonEmpty2(field(source, "repo"));
    if (!repo) return null;
    const ref = nonEmpty2(field(source, "ref"));
    const location = nonEmpty2(field(entry, "installLocation"));
    const clone = location && path43.isAbsolute(location) ? location : path43.join(cache2.configDir, "plugins", "marketplaces", cache2.marketplace);
    const pluginPath = marketplacePluginPath(clone, cache2.plugin, readFile);
    if (pluginPath === null) return null;
    return { kind: "marketplace", configDir: cache2.configDir, repo, ...ref ? { ref } : {}, pluginPath };
  }
  if (!asObj(readJson2(path43.join(root, ".claude-plugin", "plugin.json"), readFile))) return null;
  const configDir = opts.configDir ?? path43.join(os23.homedir(), ".claude");
  const known = asObj(readJson2(path43.join(configDir, "plugins", "known_marketplaces.json"), readFile));
  for (const key of Object.keys(known ?? {})) {
    const source = asObj(field(asObj(field(known, key)), "source"));
    const base = source && folderSourceRoot(source);
    if (base && isInside2(base, root)) return { kind: "folder", root };
  }
  return null;
}
function installedVersion(install, opts = {}) {
  const readFile = opts.readFile ?? readSmallFile;
  if (install.kind === "folder") {
    const v = field(asObj(readJson2(path43.join(install.root, ".claude-plugin", "plugin.json"), readFile)), "version");
    return typeof v === "string" && VERSION_RE2.test(v) ? v : void 0;
  }
  const cache2 = cacheLocation(opts.pluginRoot ?? defaultPluginRoot());
  const id = opts.pluginId ?? (cache2 && norm(cache2.configDir) === norm(install.configDir) ? `${cache2.plugin}@${cache2.marketplace}` : PLUGIN_ID);
  const record = asObj(readJson2(path43.join(install.configDir, "plugins", "installed_plugins.json"), readFile));
  const entries2 = field(asObj(field(record, "plugins")), id);
  if (!Array.isArray(entries2)) return void 0;
  let best;
  for (const e of entries2) {
    const v = field(asObj(e), "version");
    if (typeof v === "string" && VERSION_RE2.test(v) && (best === void 0 || compareVersions(v, best) > 0)) best = v;
  }
  return best;
}

// src/hub/updateCheck/marketplace.ts
var DEFAULT_TIMEOUT_MS = 15e3;
var MAX_BODY2 = 64 * 1024;
var REPO_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
var SEGMENT_RE = /^[A-Za-z0-9._-]+$/;
var MAX_PATH3 = 200;
var goodSegments = (s) => s.split("/").every((seg) => SEGMENT_RE.test(seg) && seg !== "." && seg !== "..");
function validRepo(repo) {
  if (!REPO_RE.test(repo)) return false;
  const name = repo.slice(repo.indexOf("/") + 1);
  return name !== "." && name !== "..";
}
function validRef(ref) {
  return ref.length > 0 && ref.length <= MAX_PATH3 && !ref.startsWith("-") && !ref.includes("..") && goodSegments(ref);
}
function validPluginPath(p) {
  return p === "" || p.length <= MAX_PATH3 && goodSegments(p);
}
function rawPluginJsonUrl(install) {
  const ref = install.ref ?? "HEAD";
  if (!validRepo(install.repo) || !validRef(ref) || !validPluginPath(install.pluginPath)) return null;
  const dir = install.pluginPath ? `${install.pluginPath}/` : "";
  return `https://raw.githubusercontent.com/${install.repo}/${ref}/${dir}.claude-plugin/plugin.json`;
}
var TooLarge = class extends Error {
};
async function readCapped2(res, max) {
  const declared2 = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared2) && declared2 > max) {
    await res.body?.cancel().catch(() => {
    });
    throw new TooLarge();
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {
      });
      throw new TooLarge();
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
async function checkMarketplace(install, deps = {}) {
  const url = rawPluginJsonUrl(install);
  if (!url) return { ok: false, error: "bad-install" };
  const doFetch = deps.fetch ?? fetch;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, deps.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  let text;
  try {
    const res = await doFetch(url, { signal: controller.signal, credentials: "omit", redirect: "manual", referrerPolicy: "no-referrer" });
    if (res.status !== 200) {
      await res.body?.cancel().catch(() => {
      });
      return { ok: false, error: `http-${res.status}` };
    }
    text = await readCapped2(res, MAX_BODY2);
  } catch (e) {
    if (timedOut) return { ok: false, error: "timeout" };
    return { ok: false, error: e instanceof TooLarge ? "too-large" : "network" };
  } finally {
    clearTimeout(timer);
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "bad-json" };
  }
  const version = json && typeof json === "object" && !Array.isArray(json) && Object.hasOwn(json, "version") ? json.version : void 0;
  if (typeof version !== "string" || !VERSION_RE2.test(version)) return { ok: false, error: "bad-version" };
  return { ok: true, latest: version };
}

// src/hub/updateCheck/folder.ts
import fs46 from "node:fs/promises";
import path44 from "node:path";
var CHECK_FETCH_TIMEOUT_MS = 3e4;
var UPDATE_FETCH_TIMEOUT_MS = 12e4;
var LOCAL_TIMEOUT_MS = 3e4;
var MERGE_TIMEOUT_MS = 12e4;
var PLUGIN_JSON = ".claude-plugin/plugin.json";
var IN_PROGRESS = ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply", "BISECT_LOG"];
var Stop = class extends Error {
  constructor(code2, detail) {
    super(code2);
    this.code = code2;
    this.detail = detail;
  }
  code;
  detail;
};
function gitIn(cwd, run2) {
  return async (args, timeoutMs = LOCAL_TIMEOUT_MS) => {
    const r = await run2(args, { cwd, timeoutMs });
    if ("error" in r) throw new Stop(r.error === "missing" ? "git-missing" : "timeout", `git ${args[0]}: ${r.error}`);
    return r;
  };
}
function firstLine2(text) {
  const line = stripUserInfo(text).split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
  return line.length > 200 ? `${line.slice(0, 199)}\u2026` : line;
}
function fetchReason(stderr) {
  const s = stderr.toLowerCase();
  if (/terminal prompts disabled|could not read (username|password)|authentication failed|permission denied|host key verification failed|invalid username or password/.test(s)) return "auth";
  if (/could not resolve host|name or service not known|temporary failure in name resolution/.test(s)) return "dns";
  if (/could not connect|connection refused|connection timed out|network is unreachable|failed to connect|operation timed out/.test(s)) return "connect";
  if (/repository .* not found|not found|does not appear to be a git repository|couldn't find remote ref/.test(s)) return "not-found";
  return "other";
}
async function locate(root, git) {
  let real;
  try {
    real = await fs46.realpath(root);
  } catch {
    throw new Stop("not-a-repo", "plugin folder not found");
  }
  const top = await git(["rev-parse", "--show-toplevel"]);
  if (top.code !== 0 || !top.stdout.trim()) throw new Stop("not-a-repo", firstLine2(top.stderr));
  let topReal;
  try {
    topReal = await fs46.realpath(top.stdout.trim());
  } catch {
    throw new Stop("not-a-repo", "repository folder not found");
  }
  const pluginPath = repoRelativePath(topReal, real);
  if (pluginPath === null) throw new Stop("not-a-repo", "plugin folder outside the repository");
  const head = await git(["symbolic-ref", "-q", "--short", "HEAD"]);
  const branch = head.stdout.trim();
  if (head.code !== 0 || !branch) throw new Stop("detached");
  if (!isSafeRefName(branch)) throw new Stop("no-upstream", "branch name not supported");
  const remoteRun = await git(["config", "--get", `branch.${branch}.remote`]);
  const mergeRun = await git(["config", "--get", `branch.${branch}.merge`]);
  const remote = remoteRun.stdout.trim();
  const mergeRef = mergeRun.stdout.trim();
  if (remoteRun.code !== 0 || mergeRun.code !== 0 || !remote || !mergeRef) throw new Stop("no-upstream");
  if (remote === ".") throw new Stop("no-upstream", "branch tracks a local branch");
  const name = mergeRef.startsWith("refs/heads/") ? mergeRef.slice("refs/heads/".length) : "";
  if (!isSafeRefName(remote) || !isSafeRefName(name)) throw new Stop("no-upstream", "remote or branch name not supported");
  return { top: topReal, pluginPath, branch, remote, mergeRef };
}
async function fetchUpstream(loc, git, timeoutMs) {
  let r;
  try {
    r = await git(["fetch", "--no-tags", "--no-write-fetch-head", "--quiet", "--end-of-options", loc.remote, loc.mergeRef], timeoutMs);
  } catch (e) {
    if (e instanceof Stop && e.code === "timeout") throw new Stop("fetch-failed:timeout", "git fetch: timeout");
    throw e;
  }
  if (r.code !== 0) throw new Stop(`fetch-failed:${fetchReason(r.stderr)}`, `git fetch (exit ${r.code}): ${firstLine2(r.stderr)}`);
}
async function upstreamCommit(git) {
  const r = await git(["rev-parse", "--verify", "-q", "@{upstream}^{commit}"]);
  const sha = r.stdout.trim();
  if (r.code !== 0 || !isCommitHash(sha)) throw new Stop("no-upstream", "upstream ref not found after fetch");
  return sha;
}
async function versionAt(git, rev, pluginPath) {
  const file = pluginPath ? `${pluginPath}/${PLUGIN_JSON}` : PLUGIN_JSON;
  const r = await git(["show", "--end-of-options", `${rev}:${file}`]);
  if (r.code !== 0) return null;
  try {
    const v = JSON.parse(r.stdout)?.version;
    return isPlainVersion(v) ? v : null;
  } catch {
    return null;
  }
}
function report(what, e, note) {
  const stop = e instanceof Stop ? e : new Stop("error", e instanceof Error ? firstLine2(e.message) : void 0);
  if (note) {
    try {
      note(`${what}: ${stop.code}${stop.detail ? ` (${stop.detail})` : ""}`);
    } catch {
    }
  }
  return stop.code;
}
async function checkFolder(install, deps = {}) {
  const git = gitIn(install.root, deps.runGit ?? runGit);
  try {
    const loc = await locate(install.root, git);
    await fetchUpstream(loc, git, CHECK_FETCH_TIMEOUT_MS);
    const sha = await upstreamCommit(git);
    const latest = await versionAt(git, sha, loc.pluginPath);
    if (!latest) throw new Stop("no-version", "plugin.json missing or without a valid version upstream");
    return { ok: true, latest };
  } catch (e) {
    return { ok: false, error: report("folder check", e, deps.note) };
  }
}
function blockFor(code2) {
  switch (code2) {
    case "detached":
    case "no-upstream":
    case "git-missing":
    case "not-a-repo":
    case "timeout":
    case "merge-timeout":
      return code2;
    case "no-local-version":
      return "no-version";
    case "merge-refused":
      return "refused";
  }
  if (code2.startsWith("fetch-failed")) return "fetch-failed";
  return "git-failed";
}
async function inProgress(git) {
  const r = await git(["rev-parse", "--absolute-git-dir"]);
  const dir = r.stdout.trim();
  if (r.code !== 0 || !dir) throw new Stop("not-a-repo", firstLine2(r.stderr));
  for (const name of IN_PROGRESS) {
    try {
      await fs46.lstat(path44.join(dir, name));
      return true;
    } catch {
    }
  }
  return false;
}
async function updateFolder(install, deps = {}) {
  const git = gitIn(install.root, deps.runGit ?? runGit);
  const blocked = (reason) => ({ outcome: "blocked", reason });
  try {
    const loc = await locate(install.root, git);
    if (await inProgress(git)) return blocked("in-progress");
    const status = await git(["--no-optional-locks", "status", "--porcelain=v2", "--untracked-files=no"]);
    if (status.code !== 0) throw new Stop("status-failed", firstLine2(status.stderr));
    if (status.stdout.trim() !== "") return blocked("dirty");
    await fetchUpstream(loc, git, UPDATE_FETCH_TIMEOUT_MS);
    const sha = await upstreamCommit(git);
    const counts = await git(["rev-list", "--left-right", "--count", "--end-of-options", `HEAD...${sha}`]);
    const m = /^(\d+)\s+(\d+)\s*$/.exec(counts.stdout.trim());
    if (counts.code !== 0 || !m) throw new Stop("rev-list-failed", firstLine2(counts.stderr));
    const ahead = Number(m[1]);
    const behind = Number(m[2]);
    if (ahead > 0) return blocked("diverged");
    if (behind === 0) return blocked("up-to-date");
    const to = await versionAt(git, sha, loc.pluginPath);
    const from = await versionAt(git, "HEAD", loc.pluginPath);
    if (!to) return blocked("up-to-date");
    if (!from) throw new Stop("no-local-version", "plugin.json missing or without a valid version in HEAD");
    if (!(compareVersions(to, from) > 0)) return blocked("up-to-date");
    let merge;
    try {
      merge = await git(["merge", "--ff-only", "--quiet", "--end-of-options", sha], MERGE_TIMEOUT_MS);
    } catch (e) {
      if (e instanceof Stop && e.code === "timeout") throw new Stop("merge-timeout", "git merge: timeout");
      throw e;
    }
    if (merge.code !== 0) throw new Stop("merge-refused", `git merge (exit ${merge.code}): ${firstLine2(merge.stderr)}`);
    return { outcome: "updated", from, to };
  } catch (e) {
    return blocked(blockFor(report("folder update", e, deps.note)));
  }
}

// src/hub/main.ts
var TOKEN_RE = /^[0-9a-f]{64}$/;
var PRUNE_AGE_MS = 30 * 864e5;
var PRUNE_EVERY_MS = 10 * 6e4;
var IDLE_EXIT_MS = 2 * 36e5;
var EXIT_CHECK_MS = 5 * 6e4;
var UNKNOWN_PID_HOLD_MS = 24 * 36e5;
async function holdsHub(r, now = Date.now()) {
  if (!isActive(r)) return false;
  if (r.pid !== null) return isAlive(r.pid);
  let last = Date.parse(r.connectedAt) || 0;
  try {
    last = Math.max(last, (await fs47.stat(r.transcriptPath)).mtimeMs);
  } catch {
  }
  return now - last < UNKNOWN_PID_HOLD_MS;
}
function realSchedules(distDir) {
  const script = wakeScriptPath(paths().home, process.platform);
  return {
    osScheduler: () => detectOsScheduler({ script }),
    writeWake: async () => {
      await writeWakeScript(script, wakeScriptText({ platform: process.platform, node: process.execPath, wake: path45.join(distDir, "wake.mjs"), env: process.env }));
    }
  };
}
function realUpdateChecker(log) {
  return createUpdateChecker({
    install: () => hubInstall(),
    installedVersion: (i) => installedVersion(i),
    checkMarketplace: (i) => checkMarketplace(i),
    checkFolder: (i, note) => checkFolder(i, { note }),
    log
  });
}
async function prune(log) {
  try {
    const gone = await pruneRegistrations(PRUNE_AGE_MS);
    if (gone.length) log(`pruned ${gone.length} old registration(s)`);
  } catch (e) {
    log(`prune failed: ${e.message}`);
  }
}
async function rotateToken() {
  const file = paths().token;
  await ensureDir(path45.dirname(file));
  const t = crypto14.randomBytes(32).toString("hex");
  await writeFileAtomic600(file, t);
  await fs47.chmod(file, 384).catch(() => {
  });
  return t;
}
async function writeFileAtomic600(file, data) {
  const tmp = `${file}.${process.pid}.${crypto14.randomUUID()}.tmp`;
  try {
    await fs47.writeFile(tmp, data, { mode: 384 });
    await withFsRetry(() => fs47.rename(tmp, file));
  } catch (e) {
    await fs47.rm(tmp, { force: true });
    throw e;
  }
}
async function liveHubExists(self) {
  const info2 = await readJson(paths().hubJson);
  if (!info2 || typeof info2.port !== "number") return false;
  if (self && info2.port === self.port) return false;
  let token;
  try {
    token = (await fs47.readFile(paths().token, "utf8")).trim();
  } catch {
    return false;
  }
  if (!TOKEN_RE.test(token)) return false;
  const challenge = newChallenge();
  try {
    const r = await fetch(`http://127.0.0.1:${info2.port}/api/health?challenge=${challenge}`, { signal: AbortSignal.timeout(1e3) });
    if (!r.ok) return false;
    const j = await r.json();
    return j.ok === true && typeof j.pid === "number" && typeof j.version === "string" && typeof j.proof === "string" && proofMatches(token, challenge, info2.port, { pid: j.pid, version: j.version, proof: j.proof });
  } catch {
    return false;
  }
}
function pickPort() {
  const raw = process.env.AI_CHAT_CENTER_PORT;
  if (raw === void 0 || raw === "") return 7777;
  const n = Number(raw);
  if (n === 0 && raw.trim() === "0") return 0;
  return Number.isInteger(n) && n >= 1 && n <= 65525 ? n : 7777;
}
async function acquireHubLock(lock) {
  const deadline = Date.now() + 5e3;
  for (; ; ) {
    if (await acquireLock(lock)) return true;
    if (Date.now() >= deadline) return false;
    await new Promise((r) => setTimeout(r, 100));
  }
}
async function startHub(opts = {}) {
  const logDir = paths().logDir;
  await ensureDir(logDir);
  const writeLog = createLogWriter(path45.join(logDir, "hub.log"));
  const known = [];
  const log = (msg) => writeLog(redactAppSecrets(msg, known));
  const deferred = (when) => {
    log(`another live hub answers on the port in hub.json (${when}): not starting (pid ${process.pid})`);
    return null;
  };
  if (await liveHubExists()) return deferred("before the lock");
  const lock = path45.join(paths().home, "hub.lock");
  const locked2 = await acquireHubLock(lock);
  let hub;
  try {
    if (await liveHubExists()) return deferred("under the lock");
    await reapOrphans().catch((e) => log(`reaping old terminals failed: ${e.message}`));
    const token = await rotateToken();
    known.push(token);
    const base = pickPort();
    const tries = base === 0 ? 1 : 11;
    const here = path45.dirname(fileURLToPath2(import.meta.url));
    const staticDir = path45.join(here, "ui");
    const changelogFile = path45.join(here, "CHANGELOG.md");
    if (opts.droppedPath?.length) log(`PATH: relative entries dropped (never searched for claude or any other program): ${JSON.stringify(opts.droppedPath)}`);
    setClaudeLog(log);
    if (!opts.listLive) resolveClaude();
    const listLive = opts.listLive ?? loggedLiveLookup(log);
    let scheduler;
    const provider = new ClaudeCodeProvider(listLive, {
      log,
      secrets: () => known,
      scheduled: () => scheduler?.scheduled() ?? { bySession: /* @__PURE__ */ new Map(), byBg: /* @__PURE__ */ new Map() }
    });
    const checker = opts.updateChecker ? opts.updateChecker(log) : null;
    const updates = checker ? {
      newVersion: () => checker.newVersion(),
      current: () => checker.current(),
      install: () => checker.install(),
      refresh: () => checker.refresh(),
      onChange: (fn) => checker.onChange(fn),
      updateFolder: (i, note) => updateFolder(i, note ? { note } : {}),
      swapHub: (i) => startHubSwap(i, log)
    } : void 0;
    const bind = opts.createHub ?? createHub;
    let lastErr;
    for (let i = 0; i < tries && !hub; i++) {
      try {
        hub = await bind({
          provider,
          token,
          port: base + i,
          staticDir,
          changelogFile,
          log,
          bg: { listLive },
          ...updates ? { updates } : {},
          ...opts.schedules ? { schedules: opts.schedules(here) } : {}
        });
      } catch (e) {
        lastErr = e;
        const code2 = e.code;
        if (code2 !== "EADDRINUSE" && code2 !== "EACCES") throw e;
      }
    }
    if (!hub) throw lastErr;
    const port = Number(new URL(hub.url).port);
    scheduler = hub.scheduler;
    if (await liveHubExists({ port })) {
      await hub.close();
      return deferred(`after binding port ${port}`);
    }
    try {
      known.push(await installSecret());
    } catch (e) {
      log(`the install secret could not be prepared: ${e.message}`);
    }
    await writeJsonAtomic(paths().hubJson, { pid: process.pid, port, version: VERSION });
    log(`hub listening on ${hub.url}`);
    hub.scheduler?.start();
    await prune(log);
    void checker?.start().catch((e) => log(`update check: start failed: ${e.message}`));
    const pruneTimer = setInterval(() => void prune(log), PRUNE_EVERY_MS);
    let exitCheckRunning = false;
    const exitTimer = setInterval(async () => {
      if (exitCheckRunning) return;
      exitCheckRunning = true;
      try {
        const gone = await provider.detectExits();
        if (gone.length) log(`marked ${gone.length} exited session(s)`);
      } catch (e) {
        log(`exit check failed: ${e.message}`);
      } finally {
        exitCheckRunning = false;
      }
    }, opts.exitCheckMs ?? EXIT_CHECK_MS);
    const started = hub;
    const idleMs = opts.idleMs ?? IDLE_EXIT_MS;
    let lastUsed = Date.now();
    let idleFired = false;
    const idleTimer = setInterval(async () => {
      try {
        let held = started.clients() > 0 || (started.windows?.() ?? 0) > 0;
        for (const r of held ? [] : await listRegistrations()) if (held = await holdsHub(r)) break;
        if (!held && started.scheduler) held = await started.scheduler.holdsHub();
        if (held) {
          lastUsed = Date.now();
          return;
        }
      } catch {
        lastUsed = Date.now();
        return;
      }
      if (!idleFired && Date.now() - lastUsed >= idleMs) {
        idleFired = true;
        log(`idle for ${Math.round(idleMs / 6e4)} min with no browser and no connected session: exiting`);
        opts.onIdle?.();
      }
    }, opts.idleCheckMs ?? 6e4);
    let replacedFired = false;
    let ownChecking = false;
    const ownTimer = setInterval(async () => {
      if (replacedFired || ownChecking) return;
      ownChecking = true;
      let cur;
      try {
        cur = await readJson(paths().hubJson);
      } finally {
        ownChecking = false;
      }
      if (replacedFired) return;
      if (cur?.pid === process.pid && cur?.port === port) return;
      if (!cur && fsSync.existsSync(paths().hubJson)) return;
      replacedFired = true;
      log(cur ? `hub.json now names pid ${cur.pid} port ${cur.port}: exiting` : "hub.json is gone: exiting");
      opts.onReplaced?.();
    }, opts.ownershipCheckMs ?? 6e4);
    let done = false;
    return {
      port,
      close: async () => {
        if (done) return;
        done = true;
        clearInterval(pruneTimer);
        clearInterval(exitTimer);
        clearInterval(idleTimer);
        clearInterval(ownTimer);
        checker?.stop();
        await started.close();
        const cur = await readJson(paths().hubJson);
        if (cur?.pid === process.pid && cur?.port === port) await fs47.rm(paths().hubJson, { force: true });
        log("hub stopped");
      }
    };
  } finally {
    if (locked2) await releaseLock(lock);
  }
}
function sanitizedPath(PATH, platform, dirs) {
  const abs = absolutePathEntries(PATH, platform);
  return { PATH: withClaudeDirs(abs.PATH, dirs, platform), dropped: abs.dropped };
}
async function main() {
  const { PATH, dropped } = sanitizedPath(process.env.PATH, process.platform, claudeDirs(os24.homedir(), process.platform, process.execPath));
  process.env.PATH = PATH;
  let hub = null;
  const stop = () => void (hub ? hub.close() : Promise.resolve()).finally(() => process.exit(0));
  hub = await startHub({ onIdle: stop, onReplaced: stop, updateChecker: realUpdateChecker, schedules: realSchedules, droppedPath: dropped });
  if (!hub) process.exit(0);
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

// src/bin/hub.ts
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
