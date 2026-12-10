/*
 * mic2input (adapted)
 * Upstream: https://github.com/timpisti/mic2input (MIT License)
 *
 * Adapted for AiCogni:
 *  - Keeps the original DOM element (upstream clones it) so React / React Hook
 *    Form keep their references and event handlers working.
 *  - Dispatches `input` + `change` events after inserting recognized text so
 *    form state updates immediately.
 *  - Uses the page language (`<html lang>`) for recognition.
 *  - Handles dynamically added fields (React re-renders) via MutationObserver.
 */
(function () {
  if (window.__mic2inputAdapted) return;
  window.__mic2inputAdapted = true;

  var SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    console.warn('mic2input: Web Speech API not supported in this browser');
    return;
  }

  var SUPPORTED_TYPES = ['text', 'search', 'number', 'email', 'tel', 'url', 'password'];
  var SELECTOR = SUPPORTED_TYPES.map(function (t) {
    return 'input[type="' + t + '"]';
  }).join(',') + ',textarea,[contenteditable="true"]';

  var micSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line></svg>';
  var recSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="currentColor"></circle></svg>';

  var recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.lang = document.documentElement.lang || navigator.language || 'zh-CN';
  recognition.maxAlternatives = 1;

  var activeButton = null;
  var activeField = null;
  var busy = false;

  var style = document.createElement('style');
  style.textContent = [
    '.speech-to-text-wrapper{position:relative;display:block;width:100%}',
    '.speech-to-text-wrapper>textarea,.speech-to-text-wrapper>input{width:100%;margin:0;box-sizing:border-box}',
    '.mic2input-btn{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:26px;height:26px;display:flex;align-items:center;justify-content:center;border-radius:6px;color:#64748b;cursor:pointer;z-index:2;transition:background .15s,color .15s}',
    '.mic2input-btn:hover{background:rgba(37,99,235,.1);color:#2563eb}',
    '.mic2input-btn svg{width:18px;height:18px}',
    '.mic2input-btn.recording{color:#dc2626;background:rgba(220,38,38,.1);animation:mic2input-pulse 1s infinite}',
    '.speech-to-text-wrapper>textarea+.mic2input-btn{top:8px;transform:none}',
    '@keyframes mic2input-pulse{0%,100%{opacity:1}50%{opacity:.45}}',
    '.mic2input-tooltip{position:absolute;left:0;right:0;top:100%;margin-top:4px;background:#111827;color:#fff;font-size:12px;line-height:1.4;padding:5px 8px;border-radius:6px;z-index:20}'
  ].join('');
  (document.head || document.documentElement).appendChild(style);

  function isWrapped(el) {
    return el && el.parentNode && el.parentNode.classList && el.parentNode.classList.contains('speech-to-text-wrapper');
  }

  function appendIcon(el) {
    if (!el || !el.isConnected || isWrapped(el)) return;
    if (el.dataset && el.dataset.mic2input === '1') return;

    var wrapper = document.createElement('div');
    wrapper.className = 'speech-to-text-wrapper';

    var button = document.createElement('div');
    button.className = 'mic2input-btn';
    button.setAttribute('role', 'button');
    button.setAttribute('tabindex', '0');
    button.setAttribute('aria-label', '语音输入');
    button.setAttribute('title', '点击开始语音输入');
    button.innerHTML = micSvg;

    el.parentNode.insertBefore(wrapper, el);
    wrapper.appendChild(el);
    wrapper.appendChild(button);

    if (el.tagName === 'TEXTAREA') {
      var pad = parseFloat(getComputedStyle(el).paddingRight) || 10;
      el.style.paddingRight = Math.max(pad, 38) + 'px';
    } else {
      var pad2 = parseFloat(getComputedStyle(el).paddingRight) || 10;
      el.style.paddingRight = Math.max(pad2, 38) + 'px';
    }
    if (el.dataset) el.dataset.mic2input = '1';
  }

  function showError(el, message) {
    var wrapper = el && el.parentNode;
    if (!wrapper || !wrapper.classList || !wrapper.classList.contains('speech-to-text-wrapper')) return;
    var tip = wrapper.querySelector('.mic2input-tooltip');
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'mic2input-tooltip';
      wrapper.appendChild(tip);
    }
    tip.textContent = message;
    clearTimeout(tip.__timer);
    tip.__timer = setTimeout(function () { if (tip.parentNode) tip.parentNode.removeChild(tip); }, 4000);
  }

  function insertText(el, raw) {
    var text = (raw || '').trim();
    if (!text) return;
    var type = (el.getAttribute('type') || '').toLowerCase();
    if (type === 'number') {
      text = text.replace(/[^0-9.-]/g, '');
    } else if (type === 'email') {
      text = text.replace(/\s+/g, '').toLowerCase();
    } else if (type === 'tel') {
      text = text.replace(/[^0-9+()-]/g, '');
    } else if (type === 'password') {
      text = text.replace(/\s+/g, '');
    }
    if (!text) return;

    if (el.isContentEditable) {
      var both = (el.textContent || '').replace(/\s+$/, '');
      el.textContent = both ? both + ' ' + text : text;
    } else {
      var value = el.value || '';
      var sep = value && !/\s$/.test(value) ? ' ' : '';
      el.value = value + sep + text;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
  }

  function errorMessage(code) {
    switch (code) {
      case 'not-allowed':
      case 'service-not-allowed':
        return '麦克风权限被拒绝，请在浏览器设置中允许后重试';
      case 'network':
        return '语音识别网络不可用，请检查网络环境后重试';
      case 'no-speech':
        return '没有听到声音，请再说一次';
      case 'audio-capture':
        return '未检测到麦克风设备';
      case 'aborted':
        return '';
      default:
        return '语音识别失败：' + code;
    }
  }

  function stopUI() {
    if (activeButton) {
      activeButton.classList.remove('recording');
      activeButton.innerHTML = micSvg;
      activeButton.setAttribute('title', '点击开始语音输入');
    }
    activeButton = null;
    activeField = null;
    busy = false;
  }

  function start(el, button) {
    if (busy) return;
    busy = true;
    activeField = el;
    activeButton = button;
    button.classList.add('recording');
    button.innerHTML = recSvg;
    button.setAttribute('title', '正在听……再次点击可停止');

    recognition.onresult = function (event) {
      if (!activeField) return;
      var transcript = '';
      for (var i = event.resultIndex; i < event.results.length; i++) {
        var res = event.results[i];
        if (res.isFinal) transcript += res[0].transcript;
      }
      if (transcript) insertText(activeField, transcript);
    };
    recognition.onerror = function (event) {
      var msg = errorMessage(event.error);
      if (msg && activeField) showError(activeField, msg);
      stopUI();
    };
    recognition.onend = function () {
      stopUI();
    };

    try {
      recognition.start();
    } catch (e) {
      stopUI();
      showError(el, '无法启动语音识别，请稍后重试');
    }
  }

  function onClick(event) {
    var btn = event.target.closest ? event.target.closest('.mic2input-btn') : null;
    if (!btn) return;
    event.preventDefault();
    event.stopPropagation();
    var wrapper = btn.parentNode;
    var el = wrapper.querySelector('input, textarea, [contenteditable="true"]');
    if (!el) return;
    if (busy && activeField === el) {
      try { recognition.stop(); } catch (e) {}
      return;
    }
    if (busy) return;
    start(el, btn);
  }

  function onKeydown(event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    var btn = event.target.closest ? event.target.closest('.mic2input-btn') : null;
    if (!btn) return;
    event.preventDefault();
    btn.click();
  }

  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.matches && root.matches(SELECTOR)) appendIcon(root);
    if (root.querySelectorAll) {
      var nodes = root.querySelectorAll(SELECTOR);
      for (var i = 0; i < nodes.length; i++) appendIcon(nodes[i]);
    }
  }

  var observer = new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i++) {
      var added = mutations[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        if (added[j] && added[j].nodeType === 1) scan(added[j]);
      }
    }
  });

  function init() {
    scan(document.body);
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeydown, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
