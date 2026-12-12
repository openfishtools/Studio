/**
 * OpenFishTools Studio - Safe Expression Sandbox & Zero-GC Compiler
 * Compiles After Effects / JS motion expressions without eval(), blocks
 * access to browser/DOM/network/prototype globals, and supports AE-style
 * implicit variables, vector addition, and multi-statement return values.
 */
(function (global) {
  'use strict';

  var FORBIDDEN_IDENTIFIERS = new Set([
    'eval', 'Function', 'AsyncFunction', 'GeneratorFunction', 'AsyncGeneratorFunction',
    'window', 'document', 'globalThis', 'self', 'top', 'parent', 'frames', 'opener',
    'location', 'navigator', 'history', 'screen', 'visualViewport', 'performance',
    'localStorage', 'sessionStorage', 'indexedDB', 'caches', 'cookieStore',
    'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'Request', 'Response', 'Headers',
    'Worker', 'SharedWorker', 'ServiceWorker', 'BroadcastChannel', 'MessageChannel',
    'importScripts', 'import', 'require', 'process', 'module', 'exports', 'global', 'Deno', 'Bun',
    'constructor', '__proto__', 'prototype',
    '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__',
    'Reflect', 'Proxy', 'Object', 'Symbol', 'WeakRef', 'FinalizationRegistry',
    'alert', 'confirm', 'prompt', 'open', 'close', 'print', 'postMessage',
    'setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval',
    'requestAnimationFrame', 'cancelAnimationFrame', 'queueMicrotask',
    'CustomEvent', 'Event', 'Error', 'TypeError', 'RangeError', 'SyntaxError',
    'AndroidBridge', 'OFTSNative', 'FishDatabase', 'FishExportEngine',
    'FishEffects', 'FishEffectsRegistry', 'FishExpressionSandbox'
  ]);

  var FORBIDDEN_PROP_NAMES = new Set([
    'constructor', '__proto__', 'prototype',
    '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__',
    'mainModule', 'ownerDocument', 'defaultView', 'contentWindow', 'contentDocument'
  ]);

  var JS_KEYWORDS = new Set([
    'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default',
    'delete', 'do', 'else', 'export', 'extends', 'false', 'finally', 'for',
    'function', 'if', 'in', 'instanceof', 'let', 'new', 'null', 'of', 'return',
    'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'undefined',
    'var', 'void', 'while', 'with', 'yield', 'await', 'NaN', 'Infinity'
  ]);

  var NON_SUBSCRIPT_KEYWORDS = new Set([
    'return', 'case', 'throw', 'delete', 'void', 'typeof', 'in', 'of',
    'instanceof', 'new', 'else', 'yield', 'await', 'const', 'let', 'var', 'do'
  ]);

  var NON_EXPR_STMT_LEADERS = new Set([
    'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'try', 'throw',
    'break', 'continue', 'var', 'let', 'const', 'function', 'class'
  ]);

  var SANDBOX_PARAM_NAMES = [
    '__idx',
    'time', 'value', 'effect', 'wiggle', 'linear', 'ease', 'easeIn', 'easeOut',
    'clamp', 'posterizeTime', 'degreesToRadians', 'radiansToDegrees', 'length',
    'thisLayer', 'thisComp', 'inPoint', 'outPoint', 'index', 'addVec',
    'Math', 'Number', 'String', 'Boolean', 'Array', 'parseInt', 'parseFloat', 'isNaN', 'isFinite',
    'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2',
    'abs', 'floor', 'ceil', 'round', 'sqrt', 'pow', 'exp', 'log',
    'PI', 'min', 'max', 'random', 'hypot', 'sign'
  ];

  var SANDBOX_KNOWN_LOCALS = new Set(SANDBOX_PARAM_NAMES);

  var SAFE_MATH = Object.freeze({
    E: Math.E,
    LN10: Math.LN10,
    LN2: Math.LN2,
    LOG10E: Math.LOG10E,
    LOG2E: Math.LOG2E,
    PI: Math.PI,
    SQRT1_2: Math.SQRT1_2,
    SQRT2: Math.SQRT2,
    abs: Math.abs,
    acos: Math.acos,
    acosh: Math.acosh,
    asin: Math.asin,
    asinh: Math.asinh,
    atan: Math.atan,
    atan2: Math.atan2,
    atanh: Math.atanh,
    cbrt: Math.cbrt,
    ceil: Math.ceil,
    clz32: Math.clz32,
    cos: Math.cos,
    cosh: Math.cosh,
    exp: Math.exp,
    expm1: Math.expm1,
    floor: Math.floor,
    fround: Math.fround,
    hypot: Math.hypot,
    imul: Math.imul,
    log: Math.log,
    log10: Math.log10,
    log1p: Math.log1p,
    log2: Math.log2,
    max: Math.max,
    min: Math.min,
    pow: Math.pow,
    random: Math.random,
    round: Math.round,
    sign: Math.sign,
    sin: Math.sin,
    sinh: Math.sinh,
    sqrt: Math.sqrt,
    tan: Math.tan,
    tanh: Math.tanh,
    trunc: Math.trunc
  });

  function safeIndex(key) {
    if (typeof key === 'number') return key;
    if (key === null || key === undefined) return key;
    var s = String(key);
    if (FORBIDDEN_PROP_NAMES.has(s)) {
      throw new Error('Blocked unsafe property key: ' + s);
    }
    return key;
  }

  function isIdentStart(ch) {
    var c = ch.charCodeAt(0);
    return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
  }

  function isIdentPart(ch) {
    var c = ch.charCodeAt(0);
    return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 || c === 36;
  }

  function isDigit(ch) {
    var c = ch.charCodeAt(0);
    return c >= 48 && c <= 57;
  }

  function unescapeSimpleString(rawInner) {
    if (rawInner.indexOf('\\') === -1) return rawInner;
    try {
      return rawInner.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, function (_, esc) {
        if (esc[0] === 'u') {
          var hex = esc[1] === '{' ? esc.slice(2, -1) : esc.slice(1);
          return String.fromCodePoint(parseInt(hex, 16));
        }
        if (esc[0] === 'x') {
          return String.fromCharCode(parseInt(esc.slice(1), 16));
        }
        if (esc === 'n') return '\n';
        if (esc === 'r') return '\r';
        if (esc === 't') return '\t';
        return esc;
      });
    } catch (_) {
      return rawInner;
    }
  }

  /**
   * Tokenizes and validates an expression string.
   * Rejects dangerous globals, unicode identifier escapes, `with`, and forbidden property names.
   */
  function tokenizeAndValidate(source, allowInternal) {
    if (typeof source !== 'string') {
      return { ok: false, reason: 'Expression must be a string' };
    }
    if (source.length > 16384) {
      return { ok: false, reason: 'Expression exceeds maximum length (16 KB)' };
    }

    var tokens = [];
    var len = source.length;
    var i = 0;

    while (i < len) {
      var ch = source[i];

      // Whitespace
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        var wsStart = i;
        var hasNewline = (ch === '\n' || ch === '\r');
        i++;
        while (i < len && (source[i] === ' ' || source[i] === '\t' || source[i] === '\r' || source[i] === '\n')) {
          if (source[i] === '\n' || source[i] === '\r') hasNewline = true;
          i++;
        }
        tokens.push({ type: 'ws', value: source.slice(wsStart, i), hasNewline: hasNewline });
        continue;
      }

      // Line comment
      if (ch === '/' && source[i + 1] === '/') {
        i += 2;
        while (i < len && source[i] !== '\n' && source[i] !== '\r') i++;
        tokens.push({ type: 'ws', value: ' ', hasNewline: false });
        continue;
      }

      // Block comment
      if (ch === '/' && source[i + 1] === '*') {
        var bcStart = i;
        var bcNewline = false;
        i += 2;
        while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
          if (source[i] === '\n' || source[i] === '\r') bcNewline = true;
          i++;
        }
        if (i >= len) {
          return { ok: false, reason: 'Unterminated block comment at ' + bcStart };
        }
        i += 2;
        tokens.push({ type: 'ws', value: bcNewline ? '\n' : ' ', hasNewline: bcNewline });
        continue;
      }

      // Unicode escape outside string -> reject to block obfuscated identifiers (e.g. w\u0069ndow)
      if (ch === '\\') {
        return { ok: false, reason: 'Backslash/unicode escape outside string literal is not allowed' };
      }

      // Single or double quoted string
      if (ch === '\'' || ch === '"') {
        var quote = ch;
        var strStart = i;
        i++;
        while (i < len && source[i] !== quote) {
          if (source[i] === '\\') {
            i += 2;
            continue;
          }
          if (source[i] === '\n' || source[i] === '\r') {
            return { ok: false, reason: 'Unterminated string literal' };
          }
          i++;
        }
        if (i >= len) {
          return { ok: false, reason: 'Unterminated string literal' };
        }
        i++;
        var rawStr = source.slice(strStart, i);
        var unescaped = unescapeSimpleString(rawStr.slice(1, -1));
        if (FORBIDDEN_PROP_NAMES.has(unescaped)) {
          return { ok: false, reason: 'Forbidden property string literal: ' + unescaped };
        }
        tokens.push({ type: 'string', value: rawStr });
        continue;
      }

      // Template literal (recursively validate ${...} interpolations)
      if (ch === '`') {
        var tplOut = '`';
        i++;
        while (i < len && source[i] !== '`') {
          if (source[i] === '\\') {
            tplOut += source.slice(i, i + 2);
            i += 2;
            continue;
          }
          if (source[i] === '$' && source[i + 1] === '{') {
            i += 2;
            var braceDepth = 1;
            var exprStart = i;
            while (i < len && braceDepth > 0) {
              var tc = source[i];
              if (tc === '\\') { i += 2; continue; }
              if (tc === '\'' || tc === '"' || tc === '`') {
                var tq = tc;
                i++;
                while (i < len && source[i] !== tq) {
                  if (source[i] === '\\') { i += 2; continue; }
                  i++;
                }
                i++;
                continue;
              }
              if (tc === '{') braceDepth++;
              else if (tc === '}') braceDepth--;
              if (braceDepth > 0) i++;
            }
            if (braceDepth !== 0) {
              return { ok: false, reason: 'Unterminated template interpolation' };
            }
            var innerSrc = source.slice(exprStart, i);
            var innerRes = rewriteValidatedSource(innerSrc, true);
            if (!innerRes.ok) return innerRes;
            tplOut += '${' + innerRes.code + '}';
            i++; // consume closing '}'
            continue;
          }
          tplOut += source[i];
          i++;
        }
        if (i >= len) {
          return { ok: false, reason: 'Unterminated template literal' };
        }
        tplOut += '`';
        i++;
        tokens.push({ type: 'template', value: tplOut });
        continue;
      }

      // Numbers
      if (isDigit(ch) || (ch === '.' && i + 1 < len && isDigit(source[i + 1]))) {
        var numStart = i;
        if (ch === '0' && (source[i + 1] === 'x' || source[i + 1] === 'X')) {
          i += 2;
          while (i < len && /[0-9a-fA-F_]/.test(source[i])) i++;
        } else {
          while (i < len && (isDigit(source[i]) || source[i] === '_')) i++;
          if (i < len && source[i] === '.') {
            i++;
            while (i < len && (isDigit(source[i]) || source[i] === '_')) i++;
          }
          if (i < len && (source[i] === 'e' || source[i] === 'E')) {
            i++;
            if (source[i] === '+' || source[i] === '-') i++;
            while (i < len && isDigit(source[i])) i++;
          }
        }
        tokens.push({ type: 'number', value: source.slice(numStart, i) });
        continue;
      }

      // Identifiers & Keywords
      if (isIdentStart(ch)) {
        var idStart = i;
        i++;
        while (i < len && isIdentPart(source[i])) i++;
        var ident = source.slice(idStart, i);

        // Check previous non-ws token to know if this is property access (obj.prop)
        var prevTok = null;
        for (var p = tokens.length - 1; p >= 0; p--) {
          if (tokens[p].type !== 'ws') { prevTok = tokens[p]; break; }
        }
        var isAfterDot = !!(prevTok && (prevTok.value === '.' || prevTok.value === '?.'));

        if (ident === 'with' && !isAfterDot) {
          return { ok: false, reason: 'with statement is not allowed in expressions' };
        }
        if (!allowInternal && ident.indexOf('__idx') === 0) {
          return { ok: false, reason: 'Reserved sandbox identifier: ' + ident };
        }
        if (isAfterDot) {
          if (FORBIDDEN_PROP_NAMES.has(ident)) {
            return { ok: false, reason: 'Forbidden property access: .' + ident };
          }
        } else {
          if (FORBIDDEN_IDENTIFIERS.has(ident)) {
            return { ok: false, reason: 'Forbidden global identifier: ' + ident };
          }
        }
        tokens.push({ type: 'ident', value: ident, afterDot: isAfterDot });
        continue;
      }

      // Regex literal vs Division operator
      if (ch === '/') {
        var prevNonWs = null;
        for (var r = tokens.length - 1; r >= 0; r--) {
          if (tokens[r].type !== 'ws') { prevNonWs = tokens[r]; break; }
        }
        var canBeRegex = !prevNonWs ||
          (prevNonWs.type === 'punct' && prevNonWs.value !== ')' && prevNonWs.value !== ']' && prevNonWs.value !== '++' && prevNonWs.value !== '--') ||
          (prevNonWs.type === 'ident' && NON_SUBSCRIPT_KEYWORDS.has(prevNonWs.value));

        if (canBeRegex && source[i + 1] !== '=') {
          var rxStart = i;
          i++;
          var inCharClass = false;
          while (i < len) {
            if (source[i] === '\\') { i += 2; continue; }
            if (source[i] === '[') inCharClass = true;
            else if (source[i] === ']') inCharClass = false;
            else if (source[i] === '/' && !inCharClass) break;
            else if (source[i] === '\n' || source[i] === '\r') {
              return { ok: false, reason: 'Unterminated regular expression literal' };
            }
            i++;
          }
          if (i >= len) {
            return { ok: false, reason: 'Unterminated regular expression literal' };
          }
          i++; // consume closing '/'
          while (i < len && /[gimsuy]/.test(source[i])) i++;
          tokens.push({ type: 'regex', value: source.slice(rxStart, i) });
          continue;
        }
      }

      // Multi-char punctuators
      var three = source.slice(i, i + 3);
      var two = source.slice(i, i + 2);
      if (three === '===' || three === '!==' || three === '>>>' || three === '**=' || three === '&&=' || three === '||=' || three === '??=' || three === '...') {
        tokens.push({ type: 'punct', value: three });
        i += 3;
        continue;
      }
      if (
        two === '==' || two === '!=' || two === '<=' || two === '>=' ||
        two === '&&' || two === '||' || two === '??' || two === '?.' ||
        two === '++' || two === '--' || two === '+=' || two === '-=' ||
        two === '*=' || two === '/=' || two === '%=' || two === '**' ||
        two === '=>' || two === '<<' || two === '>>'
      ) {
        tokens.push({ type: 'punct', value: two });
        i += 2;
        continue;
      }

      tokens.push({ type: 'punct', value: ch });
      i++;
    }

    return { ok: true, tokens: tokens };
  }

  /**
   * Rewrites validated tokens to:
   * 1. Wrap computed member access `obj[expr]` into `obj[__idx(expr)]` to prevent string-concat prototype/constructor escapes.
   * 2. Rewrite AE vector shorthand `ident + [x, y]` into `addVec(ident, [x, y])`.
   * 3. Collect implicit undeclared AE variables (`freq = 2; amp = 30;`) so strict mode works seamlessly.
   */
  function rewriteValidatedSource(source, isInlineExpr) {
    // Support After Effects vector addition shorthand before tokenizing, then validate all resulting tokens
    var prepped = source.replace(/\b([a-zA-Z0-9_$]+)\s*\+\s*\[([^\]]+)\]/g, function (m, g1, g2) {
      if (JS_KEYWORDS.has(g1)) return m;
      return 'addVec(' + g1 + ', [' + g2 + '])';
    });

    var scan = tokenizeAndValidate(prepped);
    if (!scan.ok) return scan;

    var tokens = scan.tokens;
    var declaredVars = new Set(SANDBOX_KNOWN_LOCALS);
    var implicitVars = [];
    var implicitSet = new Set();

    // Pre-pass: mark token indices belonging to function parameter lists and bodies so
    // function-local `var`/`let`/`const` declarations (e.g. `for (var i = 0; ...)` inside
    // helper `function bezier(...)`) never pollute outer-scope `declaredVars` or `implicitVars`.
    var inFuncScope = new Uint8Array(tokens.length);
    for (var fi = 0; fi < tokens.length; fi++) {
      var ft = tokens[fi];
      if (ft.type === 'ident' && !ft.afterDot && ft.value === 'function') {
        var fj = fi + 1;
        while (fj < tokens.length && tokens[fj].type === 'ws') fj++;
        // Register top-level named function identifier in outer declaredVars
        if (!inFuncScope[fi] && fj < tokens.length && tokens[fj].type === 'ident' && !tokens[fj].afterDot) {
          declaredVars.add(tokens[fj].value);
          fj++;
          while (fj < tokens.length && tokens[fj].type === 'ws') fj++;
        }
        // Mark parameter list (...)
        if (fj < tokens.length && tokens[fj].type === 'punct' && tokens[fj].value === '(') {
          var fpDepth = 0;
          while (fj < tokens.length) {
            inFuncScope[fj] = 1;
            if (tokens[fj].type === 'punct') {
              if (tokens[fj].value === '(') fpDepth++;
              else if (tokens[fj].value === ')') {
                fpDepth--;
                if (fpDepth === 0) { fj++; break; }
              }
            }
            fj++;
          }
          while (fj < tokens.length && tokens[fj].type === 'ws') fj++;
          // Mark function body {...}
          if (fj < tokens.length && tokens[fj].type === 'punct' && tokens[fj].value === '{') {
            var fbDepth = 0;
            while (fj < tokens.length) {
              inFuncScope[fj] = 1;
              if (tokens[fj].type === 'punct') {
                if (tokens[fj].value === '{') fbDepth++;
                else if (tokens[fj].value === '}') {
                  fbDepth--;
                  if (fbDepth === 0) { fj++; break; }
                }
              }
              fj++;
            }
          }
        }
      }
    }

    // Pass 1: find explicitly declared top-level identifiers (`var`, `let`, `const`)
    var braceDepthP1 = 0;
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (inFuncScope[i]) continue;
      if (t.type === 'punct') {
        if (t.value === '{') braceDepthP1++;
        else if (t.value === '}') braceDepthP1 = Math.max(0, braceDepthP1 - 1);
        continue;
      }
      if (t.type === 'ident' && !t.afterDot && (t.value === 'var' || t.value === 'let' || t.value === 'const')) {
        var kw = t.value;
        // Block-scoped `let`/`const` inside `{ ... }` does not declare in the outer top-level scope
        if (kw !== 'var' && braceDepthP1 > 0) continue;
        var j = i + 1;
        var depth = 0;
        while (j < tokens.length) {
          var tj = tokens[j];
          if (tj.type === 'ws') { j++; continue; }
          if (tj.value === '(' || tj.value === '[' || tj.value === '{') depth++;
          else if (tj.value === ')' || tj.value === ']' || tj.value === '}') {
            if (depth === 0) break;
            depth--;
          } else if (depth === 0 && tj.value === ';') {
            break;
          } else if (depth === 0 && tj.type === 'ident' && !tj.afterDot) {
            // Identifier right after var/let/const or comma at depth 0
            var prevNon = null;
            for (var b = j - 1; b >= i; b--) {
              if (tokens[b].type !== 'ws') { prevNon = tokens[b]; break; }
            }
            if (prevNon && (prevNon.value === kw || prevNon.value === ',')) {
              declaredVars.add(tj.value);
            }
          }
          j++;
        }
      }
    }

    // Pass 2: detect implicit AE assignments (`freq = 3`), wrap `posterizeTime(...)` so `time` updates in-place,
    // and wrap computed member subscripts `obj[k]` -> `obj[__idx(k)]`
    var outParts = [];
    var bracketStack = [];
    var parenStack = [];
    var prevSig = null;

    for (var k = 0; k < tokens.length; k++) {
      var tok = tokens[k];
      if (tok.type === 'ws') {
        outParts.push(tok.value);
        continue;
      }

      if (!inFuncScope[k] && tok.type === 'ident' && !tok.afterDot && !JS_KEYWORDS.has(tok.value) && !declaredVars.has(tok.value)) {
        var nextSig = null;
        for (var n = k + 1; n < tokens.length; n++) {
          if (tokens[n].type !== 'ws') { nextSig = tokens[n]; break; }
        }
        if (nextSig && nextSig.type === 'punct' && (nextSig.value === '=' || nextSig.value === '+=' || nextSig.value === '-=' || nextSig.value === '*=' || nextSig.value === '/=')) {
          if (!implicitSet.has(tok.value)) {
            implicitSet.add(tok.value);
            implicitVars.push(tok.value);
          }
        }
      }

      if (tok.type === 'ident' && !tok.afterDot && tok.value === 'posterizeTime') {
        var nextNonWs = null;
        for (var np = k + 1; np < tokens.length; np++) {
          if (tokens[np].type !== 'ws') { nextNonWs = tokens[np]; break; }
        }
        if (nextNonWs && nextNonWs.type === 'punct' && nextNonWs.value === '(') {
          outParts.push('(time = posterizeTime');
          prevSig = tok;
          continue;
        }
      }

      if (tok.type === 'punct' && tok.value === '(') {
        var isPosterizeCall = !!(prevSig && prevSig.type === 'ident' && !prevSig.afterDot && prevSig.value === 'posterizeTime');
        parenStack.push(isPosterizeCall);
        outParts.push('(');
        prevSig = tok;
        continue;
      }

      if (tok.type === 'punct' && tok.value === ')') {
        var closePosterize = parenStack.length > 0 ? parenStack.pop() : false;
        outParts.push(closePosterize ? '))' : ')');
        prevSig = tok;
        continue;
      }

      if (tok.type === 'punct' && tok.value === '[') {
        var isMemberSubscript = false;
        if (prevSig) {
          if (prevSig.type === 'ident' && !NON_SUBSCRIPT_KEYWORDS.has(prevSig.value)) {
            isMemberSubscript = true;
          } else if (prevSig.type === 'string' || prevSig.type === 'template' || prevSig.type === 'number') {
            isMemberSubscript = true;
          } else if (prevSig.type === 'punct' && (prevSig.value === ')' || prevSig.value === ']' || prevSig.value === '?.')) {
            isMemberSubscript = true;
          }
        }
        bracketStack.push(isMemberSubscript);
        outParts.push(isMemberSubscript ? '[__idx(' : '[');
        prevSig = tok;
        continue;
      }

      if (tok.type === 'punct' && tok.value === ']') {
        var wasSubscript = bracketStack.length > 0 ? bracketStack.pop() : false;
        outParts.push(wasSubscript ? ')]' : ']');
        prevSig = tok;
        continue;
      }

      outParts.push(tok.value);
      prevSig = tok;
    }

    var rewritten = outParts.join('');
    return {
      ok: true,
      code: rewritten,
      implicitVars: implicitVars,
      isInlineExpr: !!isInlineExpr
    };
  }

  /**
   * Injects `return (...)` onto the final top-level expression statement when no explicit
   * top-level `return` is present, matching After Effects expression semantics without eval().
   */
  function injectCompletionReturn(codeStr) {
    var scan = tokenizeAndValidate(codeStr, true);
    if (!scan.ok) return codeStr;
    var toks = scan.tokens;

    // Split top-level statements by finding token ranges [start, end)
    var stmts = [];
    var depthParen = 0;
    var depthBrack = 0;
    var depthBrace = 0;
    var curStart = 0;
    var hasTopLevelReturn = false;

    function nextNonWsIdx(from) {
      for (var k = from; k < toks.length; k++) {
        if (toks[k].type !== 'ws') return k;
      }
      return -1;
    }

    function prevNonWsIdx(from) {
      for (var k = from; k >= 0; k--) {
        if (toks[k].type !== 'ws') return k;
      }
      return -1;
    }

    for (var i = 0; i < toks.length; i++) {
      var t = toks[i];
      if (t.type === 'punct') {
        if (t.value === '(') depthParen++;
        else if (t.value === ')') depthParen = Math.max(0, depthParen - 1);
        else if (t.value === '[') depthBrack++;
        else if (t.value === ']') depthBrack = Math.max(0, depthBrack - 1);
        else if (t.value === '{') depthBrace++;
        else if (t.value === '}') {
          depthBrace = Math.max(0, depthBrace - 1);
          if (depthParen === 0 && depthBrack === 0 && depthBrace === 0) {
            var nxt = nextNonWsIdx(i + 1);
            var continuesIfElse = (nxt !== -1 && toks[nxt].type === 'ident' && toks[nxt].value === 'else');
            if (!continuesIfElse) {
              stmts.push({ start: curStart, end: i + 1 });
              curStart = i + 1;
            }
          }
        } else if (t.value === ';' && depthParen === 0 && depthBrack === 0 && depthBrace === 0) {
          var nxtSemi = nextNonWsIdx(i + 1);
          var semiContinuesElse = (nxtSemi !== -1 && toks[nxtSemi].type === 'ident' && toks[nxtSemi].value === 'else');
          if (!semiContinuesElse) {
            stmts.push({ start: curStart, end: i + 1 });
            curStart = i + 1;
          }
        }
      } else if (t.type === 'ws' && t.hasNewline && depthParen === 0 && depthBrack === 0 && depthBrace === 0) {
        var prevIdx = prevNonWsIdx(i - 1);
        var nextIdx = nextNonWsIdx(i + 1);
        if (prevIdx !== -1 && nextIdx !== -1) {
          var prevNonWs = toks[prevIdx];
          var nextNonWs = toks[nextIdx];
          var prevEndsExpr = (
            prevNonWs.type === 'ident' || prevNonWs.type === 'number' ||
            prevNonWs.type === 'string' || prevNonWs.type === 'template' || prevNonWs.type === 'regex' ||
            (prevNonWs.type === 'punct' && (prevNonWs.value === ')' || prevNonWs.value === ']' || prevNonWs.value === '}' || prevNonWs.value === '++' || prevNonWs.value === '--'))
          );
          var nextContinuesExpr = (
            (nextNonWs.type === 'ident' && nextNonWs.value === 'else') ||
            (nextNonWs.type === 'punct' && (
              nextNonWs.value === '.' || nextNonWs.value === '?.' ||
              nextNonWs.value === '+' || nextNonWs.value === '-' ||
              nextNonWs.value === '*' || nextNonWs.value === '/' ||
              nextNonWs.value === '%' ||
              nextNonWs.value === '&&' || nextNonWs.value === '||' || nextNonWs.value === '??' ||
              nextNonWs.value === '?' || nextNonWs.value === ':' || nextNonWs.value === '='
            ))
          );
          if (prevEndsExpr && !nextContinuesExpr) {
            stmts.push({ start: curStart, end: i + 1 });
            curStart = i + 1;
          }
        }
      } else if (t.type === 'ident' && !t.afterDot && t.value === 'return' && depthParen === 0 && depthBrack === 0 && depthBrace === 0) {
        hasTopLevelReturn = true;
      }
    }
    if (curStart < toks.length) {
      stmts.push({ start: curStart, end: toks.length });
    }
    if (hasTopLevelReturn) return codeStr;

    // Find last non-empty statement
    var lastStmtIdx = -1;
    for (var s = stmts.length - 1; s >= 0; s--) {
      for (var k = stmts[s].start; k < stmts[s].end; k++) {
        if (toks[k].type !== 'ws' && !(toks[k].type === 'punct' && toks[k].value === ';')) {
          lastStmtIdx = s;
          break;
        }
      }
      if (lastStmtIdx !== -1) break;
    }
    if (lastStmtIdx === -1) return codeStr;

    var lastStmt = stmts[lastStmtIdx];
    var headStr = '';
    for (var h = 0; h < lastStmt.start; h++) headStr += toks[h].value;
    var tailPostStr = '';
    for (var tp = lastStmt.end; tp < toks.length; tp++) tailPostStr += toks[tp].value;

    var firstSig = -1;
    for (var f = lastStmt.start; f < lastStmt.end; f++) {
      if (toks[f].type !== 'ws') { firstSig = f; break; }
    }
    if (firstSig === -1) return codeStr;

    // Helper: slice token string
    function sliceToks(a, b) {
      var out = '';
      for (var x = a; x < b; x++) out += toks[x].value;
      return out;
    }

    // Helper: find matching closing bracket/paren/brace from openIdx
    function findMatching(openIdx, openCh, closeCh, limit) {
      var d = 0;
      for (var x = openIdx; x < limit; x++) {
        if (toks[x].type === 'punct') {
          if (toks[x].value === openCh) d++;
          else if (toks[x].value === closeCh) {
            d--;
            if (d === 0) return x;
          }
        }
      }
      return -1;
    }

    // Case 1: if (...) <consequent> [else <alternate>]
    if (toks[firstSig].type === 'ident' && toks[firstSig].value === 'if') {
      var openP = nextNonWsIdx(firstSig + 1);
      if (openP === -1 || openP >= lastStmt.end || toks[openP].value !== '(') return codeStr;
      var closeP = findMatching(openP, '(', ')', lastStmt.end);
      if (closeP === -1) return codeStr;

      var consStart = nextNonWsIdx(closeP + 1);
      if (consStart === -1 || consStart >= lastStmt.end) return codeStr;

      var consEnd = -1;
      var consRewritten = '';
      if (toks[consStart].type === 'punct' && toks[consStart].value === '{') {
        var consClose = findMatching(consStart, '{', '}', lastStmt.end);
        if (consClose === -1) return codeStr;
        consEnd = consClose + 1;
        consRewritten = '{' + injectCompletionReturn(sliceToks(consStart + 1, consClose)) + '}';
      } else {
        // Single statement consequent up to top-level else or end
        var dp = 0, db = 0, dc = 0;
        consEnd = lastStmt.end;
        for (var x = consStart; x < lastStmt.end; x++) {
          var tk = toks[x];
          if (tk.type === 'punct') {
            if (tk.value === '(') dp++;
            else if (tk.value === ')') dp = Math.max(0, dp - 1);
            else if (tk.value === '[') db++;
            else if (tk.value === ']') db = Math.max(0, db - 1);
            else if (tk.value === '{') dc++;
            else if (tk.value === '}') dc = Math.max(0, dc - 1);
            else if (tk.value === ';' && dp === 0 && db === 0 && dc === 0) {
              consEnd = x + 1;
              break;
            }
          } else if (tk.type === 'ident' && tk.value === 'else' && dp === 0 && db === 0 && dc === 0) {
            consEnd = x;
            break;
          }
        }
        consRewritten = injectCompletionReturn(sliceToks(consStart, consEnd));
      }

      var ifPrefix = sliceToks(lastStmt.start, consStart);
      var afterCons = nextNonWsIdx(consEnd);
      if (afterCons !== -1 && afterCons < lastStmt.end && toks[afterCons].type === 'ident' && toks[afterCons].value === 'else') {
        var altStart = nextNonWsIdx(afterCons + 1);
        if (altStart === -1 || altStart >= lastStmt.end) return codeStr;
        var elsePrefix = sliceToks(consEnd, altStart);
        var altRewritten = '';
        if (toks[altStart].type === 'punct' && toks[altStart].value === '{') {
          var altClose = findMatching(altStart, '{', '}', lastStmt.end);
          if (altClose === -1) return codeStr;
          altRewritten = '{' + injectCompletionReturn(sliceToks(altStart + 1, altClose)) + '}' + sliceToks(altClose + 1, lastStmt.end);
        } else {
          altRewritten = injectCompletionReturn(sliceToks(altStart, lastStmt.end));
        }
        return headStr + ifPrefix + consRewritten + elsePrefix + altRewritten + tailPostStr;
      }

      return headStr + ifPrefix + consRewritten + sliceToks(consEnd, lastStmt.end) + tailPostStr;
    }

    // Case 2: bare block { ... }
    if (toks[firstSig].type === 'punct' && toks[firstSig].value === '{') {
      var blkClose = findMatching(firstSig, '{', '}', lastStmt.end);
      if (blkClose !== -1) {
        return headStr + sliceToks(lastStmt.start, firstSig) + '{' + injectCompletionReturn(sliceToks(firstSig + 1, blkClose)) + '}' + sliceToks(blkClose + 1, lastStmt.end) + tailPostStr;
      }
      return codeStr;
    }

    // Case 3: non-expression statement leader (for, while, switch, var/let/const, etc.)
    if (toks[firstSig].type === 'ident' && NON_EXPR_STMT_LEADERS.has(toks[firstSig].value)) {
      return codeStr;
    }

    // Case 4: plain expression statement → return (expr);
    var tailStr = sliceToks(lastStmt.start, lastStmt.end).trim().replace(/;+\s*$/, '');
    if (!tailStr) return codeStr;
    return headStr + '\nreturn (' + tailStr + ');' + tailPostStr;
  }

  function buildMultiStatementBody(rewrittenCode, implicitVars) {
    var prefix = '"use strict";\n';
    if (implicitVars && implicitVars.length > 0) {
      prefix += 'let ' + implicitVars.join(', ') + ';\n';
    }
    return prefix + injectCompletionReturn(rewrittenCode);
  }

  var _compiledCache = new Map();
  var MAX_CACHE_ENTRIES = 512;
  var NOOP_FN = function () { return undefined; };

  function tryCompileValidated(res) {
    var fn = null;
    var lastErr = null;
    if (res.implicitVars.length === 0) {
      try {
        fn = Function.apply(null, SANDBOX_PARAM_NAMES.concat(['"use strict";\nreturn (\n' + res.code + '\n);']));
      } catch (e1) {
        fn = null;
        lastErr = e1;
      }
    }
    if (!fn) {
      try {
        var body = buildMultiStatementBody(res.code, res.implicitVars);
        fn = Function.apply(null, SANDBOX_PARAM_NAMES.concat([body]));
        lastErr = null;
      } catch (e2) {
        fn = null;
        lastErr = e2;
      }
    }
    return { fn: fn, error: lastErr };
  }

  function compile(rawCode) {
    if (!rawCode || typeof rawCode !== 'string') return NOOP_FN;
    var trimmed = rawCode.trim();
    if (!trimmed) return NOOP_FN;

    var cached = _compiledCache.get(trimmed);
    if (cached) return cached;

    var res = rewriteValidatedSource(trimmed, false);
    var fn = NOOP_FN;

    if (res.ok) {
      var comp = tryCompileValidated(res);
      fn = comp.fn || NOOP_FN;
    }

    if (_compiledCache.size >= MAX_CACHE_ENTRIES) {
      var oldestKey = _compiledCache.keys().next().value;
      if (oldestKey !== undefined) _compiledCache.delete(oldestKey);
    }
    _compiledCache.set(trimmed, fn);
    return fn;
  }

  function validate(rawCode) {
    if (!rawCode || typeof rawCode !== 'string') return { ok: true };
    var trimmed = rawCode.trim();
    if (!trimmed) return { ok: true };
    var res = rewriteValidatedSource(trimmed, false);
    if (!res.ok) return { ok: false, error: res.reason, reason: res.reason };
    var comp = tryCompileValidated(res);
    if (!comp.fn) {
      var msg = (comp.error && comp.error.message) ? comp.error.message : 'Syntax error in expression';
      return { ok: false, error: msg, reason: msg };
    }
    return { ok: true };
  }

  // Pure stateless math & interpolation helpers shared across all evaluations
  function clampHelper(v, minVal, maxVal) {
    if (Array.isArray(v)) {
      var out = new Array(v.length);
      for (var i = 0; i < v.length; i++) {
        var lo = Array.isArray(minVal) ? (minVal[i] !== undefined ? minVal[i] : minVal[0]) : minVal;
        var hi = Array.isArray(maxVal) ? (maxVal[i] !== undefined ? maxVal[i] : maxVal[0]) : maxVal;
        out[i] = Math.max(lo, Math.min(hi, v[i]));
      }
      return out;
    }
    return Math.max(minVal, Math.min(maxVal, v));
  }

  function interpVal(vMin, vMax, norm) {
    if (Array.isArray(vMin) && Array.isArray(vMax)) {
      var out = new Array(vMin.length);
      for (var i = 0; i < vMin.length; i++) {
        var b = vMax[i] !== undefined ? vMax[i] : vMin[i];
        out[i] = vMin[i] + (b - vMin[i]) * norm;
      }
      return out;
    }
    return vMin + (vMax - vMin) * norm;
  }

  function parseInterpArgs(t, a1, a2, a3, a4) {
    // AE supports both 5-arg linear(t, tMin, tMax, v1, v2) and 3-arg linear(t, v1, v2)
    if (a3 === undefined && a4 === undefined) {
      return { t: t, tMin: 0, tMax: 1, vMin: a1, vMax: a2 };
    }
    return { t: t, tMin: a1, tMax: a2, vMin: a3, vMax: a4 };
  }

  function linearHelper(t, a1, a2, a3, a4) {
    var p = parseInterpArgs(t, a1, a2, a3, a4);
    if (p.t <= p.tMin || p.tMax === p.tMin) return p.vMin;
    if (p.t >= p.tMax) return p.vMax;
    var u = (p.t - p.tMin) / (p.tMax - p.tMin);
    return interpVal(p.vMin, p.vMax, u);
  }

  function easeHelper(t, a1, a2, a3, a4) {
    var p = parseInterpArgs(t, a1, a2, a3, a4);
    if (p.t <= p.tMin || p.tMax === p.tMin) return p.vMin;
    if (p.t >= p.tMax) return p.vMax;
    var u = (p.t - p.tMin) / (p.tMax - p.tMin);
    var s = u * u * (3 - 2 * u);
    return interpVal(p.vMin, p.vMax, s);
  }

  function easeInHelper(t, a1, a2, a3, a4) {
    var p = parseInterpArgs(t, a1, a2, a3, a4);
    if (p.t <= p.tMin || p.tMax === p.tMin) return p.vMin;
    if (p.t >= p.tMax) return p.vMax;
    var u = (p.t - p.tMin) / (p.tMax - p.tMin);
    return interpVal(p.vMin, p.vMax, u * u);
  }

  function easeOutHelper(t, a1, a2, a3, a4) {
    var p = parseInterpArgs(t, a1, a2, a3, a4);
    if (p.t <= p.tMin || p.tMax === p.tMin) return p.vMin;
    if (p.t >= p.tMax) return p.vMax;
    var u = (p.t - p.tMin) / (p.tMax - p.tMin);
    return interpVal(p.vMin, p.vMax, 1 - (1 - u) * (1 - u));
  }

  function degreesToRadiansHelper(deg) {
    return (Number(deg) || 0) * (Math.PI / 180);
  }

  function radiansToDegreesHelper(rad) {
    return (Number(rad) || 0) * (180 / Math.PI);
  }

  function lengthHelper(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) {
      var sum = 0;
      var n = Math.max(a.length, b.length);
      for (var i = 0; i < n; i++) {
        var d = (Number(a[i]) || 0) - (Number(b[i]) || 0);
        sum += d * d;
      }
      return Math.sqrt(sum);
    }
    if (Array.isArray(a)) {
      var s2 = 0;
      for (var j = 0; j < a.length; j++) {
        var v = Number(a[j]) || 0;
        s2 += v * v;
      }
      return Math.sqrt(s2);
    }
    return Math.abs((Number(a) || 0) - (Number(b) || 0));
  }

  function addVecHelper(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length === 2 && b.length === 2) {
        return [a[0] + b[0], a[1] + b[1]];
      }
      return [a[0] + b[0], a[1] + (b[1] !== undefined ? b[1] : b[0]), (a[2] || 0) + (b[2] || 0)];
    }
    if (Array.isArray(a) && typeof b === 'number') {
      return a.length === 2 ? [a[0] + b, a[1] + b] : [a[0] + b, a[1] + b, (a[2] || 0) + b];
    }
    if (typeof a === 'number' && Array.isArray(b)) {
      return b.length === 2 ? [a + b[0], a + b[1]] : [a + b[0], a + (b[1] !== undefined ? b[1] : b[0]), a + (b[2] || 0)];
    }
    return a + b;
  }

  // Zero-GC execution slot pool (supports nested cross-layer expressions up to depth 16 without per-frame closures)
  var _execSlotPool = [];
  var _execDepth = 0;

  function createExecSlot() {
    var slot = {
      rawTime: 0,
      posterizedFps: 0,
      value: 0,
      isColor: false,
      posterizeTimeFn: null,
      wiggleFn: null
    };
    slot.posterizeTimeFn = function posterizeTime(fps) {
      var f = Number(fps);
      if (f > 0 && isFinite(f)) {
        slot.posterizedFps = f;
        return Math.floor(slot.rawTime * f) / f;
      }
      return slot.rawTime;
    };
    slot.wiggleFn = function wiggle(freq, amp) {
      var f = Number(freq) || 1;
      var a = Number(amp) || 10;
      var baseT = slot.posterizedFps > 0
        ? (Math.floor(slot.rawTime * slot.posterizedFps) / slot.posterizedFps)
        : slot.rawTime;
      var t = baseT * f;
      var noise1 = Math.sin(t * 6.28318) * 0.7 + Math.sin(t * 11.623) * 0.3;
      var noise2 = Math.cos(t * 6.28318) * 0.7 + Math.sin(t * 14.137) * 0.3;
      var val = slot.value;
      if (slot.isColor && Array.isArray(val)) {
        var noise3 = Math.sin(t * 8.412) * 0.7 + Math.cos(t * 13.2) * 0.3;
        var factor = a / 100;
        return [
          Math.max(0, Math.min(1, val[0] + noise1 * factor)),
          Math.max(0, Math.min(1, val[1] + noise2 * factor)),
          Math.max(0, Math.min(1, val[2] + noise3 * factor)),
          val[3] !== undefined ? val[3] : 1
        ];
      }
      if (Array.isArray(val)) {
        if (val.length === 2) {
          return [val[0] + noise1 * a, val[1] + noise2 * a];
        }
        return [val[0] + noise1 * a, val[1] + noise2 * a, (val[2] || 0) + (noise1 + noise2) * 0.5 * a];
      }
      return val + noise1 * a;
    };
    return slot;
  }

  function executeCompiled(fn, env) {
    if (!fn || fn === NOOP_FN) return undefined;
    if (_execDepth >= 16) return undefined;
    var slot = _execSlotPool[_execDepth];
    if (!slot) {
      slot = createExecSlot();
      _execSlotPool[_execDepth] = slot;
    }
    slot.rawTime = env.time;
    slot.posterizedFps = 0;
    slot.value = env.value;
    slot.isColor = !!env.isColor;
    _execDepth++;
    try {
      return fn(
        safeIndex,
        env.time, env.value, env.effect, slot.wiggleFn,
        linearHelper, easeHelper, easeInHelper, easeOutHelper,
        clampHelper, slot.posterizeTimeFn, degreesToRadiansHelper, radiansToDegreesHelper, lengthHelper,
        env.thisLayer, env.thisComp, env.inPoint, env.outPoint, env.index, addVecHelper,
        SAFE_MATH, Number, String, Boolean, Array, parseInt, parseFloat, isNaN, isFinite,
        Math.sin, Math.cos, Math.tan, Math.asin, Math.acos, Math.atan, Math.atan2,
        Math.abs, Math.floor, Math.ceil, Math.round, Math.sqrt, Math.pow, Math.exp, Math.log,
        Math.PI, Math.min, Math.max, Math.random, Math.hypot, Math.sign
      );
    } finally {
      slot.value = null;
      _execDepth--;
    }
  }

  var api = Object.freeze({
    validate: validate,
    compile: compile,
    execute: executeCompiled,
    clearCache: function () { _compiledCache.clear(); }
  });

  if (global) {
    global.FishExpressionSandbox = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
