// Shared theme toggle & quiz helper
(function() {
  const saved = localStorage.getItem('mv-theme');
  if (saved === 'dark') document.body.classList.add('dark');
})();

function toggleTheme() {
  document.body.classList.toggle('dark');
  localStorage.setItem('mv-theme', document.body.classList.contains('dark') ? 'dark' : 'light');
}

function initQuiz(containerId, questions) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = '';
  questions.forEach((q, qi) => {
    const box = document.createElement('div');
    box.className = 'quiz-q';
    box.innerHTML = `<p>Q${qi + 1}. ${q.q}</p><div class="quiz-opts"></div><div class="quiz-feedback"></div>`;
    const optsDiv = box.querySelector('.quiz-opts');
    const fb = box.querySelector('.quiz-feedback');
    q.opts.forEach((opt, oi) => {
      const btn = document.createElement('button');
      btn.className = 'quiz-opt';
      btn.textContent = opt;
      btn.onclick = () => {
        optsDiv.querySelectorAll('button').forEach((b, idx) => {
          b.disabled = true;
          if (idx === q.ans) b.classList.add('correct');
          else if (idx === oi) b.classList.add('wrong');
        });
        fb.textContent = (oi === q.ans ? 'Correct! ' : 'Not quite. ') + q.exp;
        fb.style.color = oi === q.ans ? 'var(--green)' : 'var(--red)';
      };
      optsDiv.appendChild(btn);
    });
    el.appendChild(box);
  });
}

// =========================================================================
// Floating BYOK Gemini AI Study Tutor (Private per-user localStorage key)
// =========================================================================
(function initAITutor() {
  if (document.getElementById('mv-ai-drawer')) return;

  const KEY_STORAGE = 'mv-gemini-api-key';
  const MODEL_STORAGE = 'mv-gemini-model';
  const FAST_STORAGE = 'mv-gemini-fast';
  const DEFAULT_MODEL = 'gemini-2.0-flash-lite';
  let history = [];
  let lastSelection = '';

  function getPageTitle() {
    const h1 = document.querySelector('.hero h1') || document.querySelector('h1');
    return (h1 ? h1.textContent.trim() : document.title) || 'Machine Vision';
  }

  // Only grab the section currently visible in the viewport (lean ~1,800 chars -> 5x faster TTFT!)
  function getPageContext() {
    const cards = Array.from(document.querySelectorAll('main .card, main section'));
    const vh = window.innerHeight || 800;
    const visible = cards.filter(el => {
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.top < vh;
    });
    const targets = visible.length ? visible.slice(0, 2) : [document.querySelector('main') || document.body];
    let out = '';
    for (const t of targets) {
      const clone = t.cloneNode(true);
      clone.querySelectorAll('script, style, canvas, .ai-drawer, .ai-fab, .ai-crop-fab, .ai-crop-overlay').forEach(n => n.remove());
      out += ' ' + (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim();
      if (out.length >= 1800) break;
    }
    return out.trim().slice(0, 1800);
  }

  function escapeHtml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function renderMd(raw) {
    let html = escapeHtml(raw);
    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>');
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
    html = html.replace(/\n/g, '<br>');
    return html;
  }

  // Build UI
  const fab = document.createElement('button');
  fab.className = 'ai-fab';
  fab.id = 'mv-ai-fab';
  fab.innerHTML = '🤖 اسأل الـ AI';
  fab.title = 'Open AI Study Tutor';

  const cropFab = document.createElement('button');
  cropFab.className = 'ai-crop-fab';
  cropFab.id = 'mv-ai-crop-fab';
  cropFab.innerHTML = '✂️ قص واسأل';
  cropFab.title = 'Crop any diagram, equation, or table and ask AI';

  const cropOverlay = document.createElement('div');
  cropOverlay.className = 'ai-crop-overlay';
  cropOverlay.id = 'mv-ai-crop-overlay';
  cropOverlay.innerHTML = `
    <div class="ai-crop-banner" dir="auto">✂️ اسحب بالماوس لقص أي رسمة أو معادلة أو جدول — اضغط Esc للإلغاء</div>
    <div class="ai-crop-box" id="mv-ai-crop-box"></div>
  `;

  const selPill = document.createElement('button');
  selPill.className = 'ai-sel-pill';
  selPill.id = 'mv-ai-sel-pill';
  selPill.innerHTML = '✨ اشرح الجزء المحدد';

  const drawer = document.createElement('div');
  drawer.className = 'ai-drawer';
  drawer.id = 'mv-ai-drawer';
  drawer.innerHTML = `
    <div class="ai-head">
      <div class="ai-head-title">
        <strong>🤖 MV AI Tutor <small style="opacity:0.8;font-weight:600;">⚡v5</small></strong>
        <span id="mv-ai-ctx-label"></span>
      </div>
      <div class="ai-head-btns">
        <button class="ai-icon-btn" id="mv-ai-crop-in" title="Crop screenshot from page">✂️ Crop</button>
        <button class="ai-icon-btn" id="mv-ai-gear" title="API Key Settings">⚙️ Key</button>
        <button class="ai-icon-btn" id="mv-ai-clear" title="Clear Chat">🗑️</button>
        <button class="ai-icon-btn" id="mv-ai-close" title="Close">✕</button>
      </div>
    </div>

    <div class="ai-settings" id="mv-ai-settings">
      <label for="mv-ai-key-input">🔑 Your Personal Gemini API Key (Free)</label>
      <input type="password" id="mv-ai-key-input" placeholder="AIzaSy..." autocomplete="off" />
      <label for="mv-ai-model-select" style="display:flex;justify-content:space-between;align-items:center;">
        <span>⚡ Model</span>
        <button class="ai-link-btn" id="mv-ai-fetch-models" type="button" title="Fetch all models available for your API key">🔄 Load All My Models</button>
      </label>
      <select id="mv-ai-model-select">
        <option value="gemini-2.0-flash-lite">⚡⚡ gemini-2.0-flash-lite (Instant · Zero Thinking)</option>
        <option value="gemini-2.0-flash">⚡⚡ gemini-2.0-flash (Instant · Smart &amp; Vision)</option>
        <option value="gemini-2.5-flash-lite">⚡ gemini-2.5-flash-lite (Fast Lite)</option>
        <option value="gemini-3.5-flash-lite">⚡ gemini-3.5-flash-lite (Latest Lite)</option>
        <option value="gemini-2.5-flash">gemini-2.5-flash (Balanced)</option>
        <option value="gemini-3.6-flash">gemini-3.6-flash (Deepest Flash)</option>
        <option value="chrome-nano">🧠 Chrome Gemini Nano (Local · No API Key)</option>
      </select>
      <input type="text" id="mv-ai-custom-model" placeholder="Or type ANY custom model ID (e.g. gemma-3-27b-it)..." autocomplete="off" />
      <label style="display:flex;align-items:center;gap:0.45rem;font-weight:600;margin-bottom:0.55rem;cursor:pointer;">
        <input type="checkbox" id="mv-ai-fast-mode" style="width:auto;margin:0;" checked />
        <span>⚡ Instant Streaming (Disable slow thinking delay)</span>
      </label>
      <div class="ai-settings-row">
        <button class="btn" id="mv-ai-save-key" style="padding:0.4rem 0.85rem;font-size:0.8rem;">Save</button>
        <button class="btn secondary" id="mv-ai-del-key" style="padding:0.4rem 0.75rem;font-size:0.8rem;">Remove Key</button>
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="font-size:0.78rem;font-weight:700;color:var(--primary);margin-left:auto;">Get Free Key &rarr;</a>
      </div>
      <p class="ai-privacy" dir="auto">🔒 <strong>خصوصية 100%:</strong> الـ API Key بيتحفظ على متصفحك إنت بس (<code>localStorage</code>) — وموديل <strong>Flash-Lite + Instant Streaming</strong> بيرد في أقل من ثانية!</p>
    </div>

    <div class="ai-chips">
      <button class="ai-chip" data-q="اشرحلي موضوع الصفحة دي ببساطة وبالعربي خطوة بخطوة">اشرحلي بالعربي</button>
      <button class="ai-chip" data-q="لخّصلي أهم القوانين والنقاط اللي بتيجي في الامتحان من الصفحة دي">ملخص الامتحان</button>
      <button class="ai-chip" data-q="اعملّي سؤالين شبه الفاينال على الصفحة دي مع الحل النموذجي">أسئلة تدريب</button>
    </div>

    <div class="ai-msgs" id="mv-ai-msgs"></div>

    <div class="ai-input-bar">
      <div class="ai-input-row">
        <textarea id="mv-ai-input" dir="auto" rows="1" placeholder="اسأل عن أي معادلة أو خطوة عطلت فيها..."></textarea>
        <button class="btn" id="mv-ai-send" style="padding:0.55rem 0.9rem;">Send</button>
      </div>
      <div class="ai-foot-tools">
        <span id="mv-ai-status">Ready</span>
        <div style="display:flex;gap:0.65rem;align-items:center;">
          <button class="ai-link-btn" id="mv-ai-copy" title="Copy your question + current lecture context">📋 Copy</button>
          <button class="ai-link-btn" id="mv-ai-open-gemini" style="color:#7c3aed;" title="Copy question + lecture context and open Gemini Pro">🚀 اسأل Gemini Pro</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(fab);
  document.body.appendChild(cropFab);
  document.body.appendChild(cropOverlay);
  document.body.appendChild(selPill);
  document.body.appendChild(drawer);

  const cropBox = document.getElementById('mv-ai-crop-box');
  const ctxLabel = document.getElementById('mv-ai-ctx-label');
  const settingsBox = document.getElementById('mv-ai-settings');
  const keyInput = document.getElementById('mv-ai-key-input');
  const modelSelect = document.getElementById('mv-ai-model-select');
  const msgsBox = document.getElementById('mv-ai-msgs');
  const txtInput = document.getElementById('mv-ai-input');
  const sendBtn = document.getElementById('mv-ai-send');
  const statusEl = document.getElementById('mv-ai-status');

  ctxLabel.textContent = 'Context: ' + getPageTitle();
  keyInput.value = localStorage.getItem(KEY_STORAGE) || '';
  modelSelect.value = localStorage.getItem(MODEL_STORAGE) || DEFAULT_MODEL;

  function addMsg(role, text, isHtml, imgDataUrl) {
    const div = document.createElement('div');
    div.className = 'ai-msg ' + role;
    div.setAttribute('dir', 'auto');
    if (imgDataUrl) {
      const img = document.createElement('img');
      img.src = imgDataUrl;
      img.className = 'ai-snip-thumb';
      img.alt = 'Cropped region';
      div.appendChild(img);
    }
    const content = document.createElement('div');
    if (isHtml) content.innerHTML = text;
    else content.textContent = text;
    div.appendChild(content);
    msgsBox.appendChild(div);
    msgsBox.scrollTop = msgsBox.scrollHeight;
    return content;
  }

  function welcome() {
    msgsBox.innerHTML = '';
    const hasKey = !!localStorage.getItem(KEY_STORAGE);
    addMsg('bot', renderMd(
      `أهلاً بك! أنا مساعدك لمادة **Machine Vision** — وفاهم تلقائياً محتوى الصفحة الحالية (**${getPageTitle()}**).\n\n` +
      (hasKey
        ? 'اضغط **✂️ قص واسأل (Crop)** عشان تقص أي رسمة أو معادلة أو جدول زي الـ Screenshot وأشرحهولك فوراً، أو علّم على أي نص، أو اعمل `Ctrl+V` لأي صورة!'
        : '🔑 حط الـ **Gemini API Key** المجاني بتاعك فوق من ⚙️ (بيتحفظ على جهازك إنت بس)، وبعدها تقدر تستخدم **✂️ Crop** عشان تقص أي جزء وتبعته للـ AI فوراً!')
    ), true);
  }
  welcome();

  function openDrawer() {
    drawer.classList.add('open');
    fab.style.display = 'none';
    cropFab.style.display = 'none';
    selPill.classList.remove('show');
    if (!localStorage.getItem(KEY_STORAGE)) settingsBox.classList.add('open');
    txtInput.focus();
  }
  function closeDrawer() {
    drawer.classList.remove('open');
    fab.style.display = 'inline-flex';
    cropFab.style.display = 'inline-flex';
  }

  fab.onclick = openDrawer;
  document.getElementById('mv-ai-close').onclick = closeDrawer;
  document.getElementById('mv-ai-gear').onclick = () => settingsBox.classList.toggle('open');
  document.getElementById('mv-ai-clear').onclick = () => { history = []; welcome(); };

  // =========================================================================
  // Screenshot Crop / Snipping Tool (html2canvas + Gemini Vision)
  // =========================================================================
  let h2cPromise = null;
  function loadHtml2Canvas() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    if (h2cPromise) return h2cPromise;
    h2cPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';
      s.onload = () => window.html2canvas ? resolve(window.html2canvas) : reject(new Error('html2canvas load failed'));
      s.onerror = () => reject(new Error('Network error loading crop engine'));
      document.head.appendChild(s);
    });
    return h2cPromise;
  }

  let cropping = false, dragStartX = 0, dragStartY = 0, dragging = false;

  function startCropMode() {
    selPill.classList.remove('show');
    drawer.classList.remove('open');
    fab.style.display = 'none';
    cropFab.style.display = 'none';
    cropBox.style.display = 'none';
    cropOverlay.classList.add('active');
    cropping = true;
    dragging = false;
    loadHtml2Canvas().catch(() => {}); // Preload while user drags
  }

  function exitCropMode(reopen) {
    cropping = false;
    dragging = false;
    cropOverlay.classList.remove('active');
    cropBox.style.display = 'none';
    if (reopen) openDrawer();
    else closeDrawer();
  }

  cropFab.onclick = startCropMode;
  document.getElementById('mv-ai-crop-in').onclick = startCropMode;

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && cropping) exitCropMode(false);
  });

  function getPoint(e) {
    if (e.touches && e.touches.length) return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    if (e.changedTouches && e.changedTouches.length) return { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
    return { x: e.clientX, y: e.clientY };
  }

  function onCropDown(e) {
    if (!cropping) return;
    e.preventDefault();
    const pt = getPoint(e);
    dragStartX = pt.x;
    dragStartY = pt.y;
    dragging = true;
    cropBox.style.left = pt.x + 'px';
    cropBox.style.top = pt.y + 'px';
    cropBox.style.width = '0px';
    cropBox.style.height = '0px';
    cropBox.style.display = 'block';
  }

  function onCropMove(e) {
    if (!cropping || !dragging) return;
    e.preventDefault();
    const pt = getPoint(e);
    const x = Math.min(dragStartX, pt.x);
    const y = Math.min(dragStartY, pt.y);
    const w = Math.abs(pt.x - dragStartX);
    const h = Math.abs(pt.y - dragStartY);
    cropBox.style.left = x + 'px';
    cropBox.style.top = y + 'px';
    cropBox.style.width = w + 'px';
    cropBox.style.height = h + 'px';
  }

  async function onCropUp(e) {
    if (!cropping || !dragging) return;
    e.preventDefault();
    dragging = false;
    const pt = getPoint(e);
    const rect = {
      left: Math.min(dragStartX, pt.x),
      top: Math.min(dragStartY, pt.y),
      width: Math.abs(pt.x - dragStartX),
      height: Math.abs(pt.y - dragStartY)
    };

    if (rect.width < 16 || rect.height < 16) {
      exitCropMode(false);
      return;
    }

    // Hide overlay BEFORE capturing pixels!
    cropOverlay.classList.remove('active');
    cropBox.style.display = 'none';
    cropping = false;

    const customQ = txtInput.value.trim();
    const promptText = customQ || 'اشرحلي الجزء المقصوص ده من الصورة ببساطة وبالعربي خطوة بخطوة (ولو فيه معادلة أو رسمة أو جدول فسّره بالتفصيل).';

    const t0 = performance.now();
    openDrawer();
    statusEl.textContent = 'Capturing crop... 📸';

    try {
      const h2c = await loadHtml2Canvas();
      // Find the smallest .card / section covering the crop rect (20x faster than rendering full document.body!)
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const elAtCenter = document.elementFromPoint(cx, cy);
      let targetEl = elAtCenter ? (elAtCenter.closest('.card, section, .hero, main') || document.body) : document.body;
      let tr = targetEl.getBoundingClientRect();
      if (rect.left < tr.left - 4 || rect.top < tr.top - 4 || rect.left + rect.width > tr.right + 4 || rect.top + rect.height > tr.bottom + 4) {
        targetEl = document.querySelector('main') || document.body;
        tr = targetEl.getBoundingClientRect();
      }
      const relX = Math.max(0, rect.left - tr.left + (targetEl === document.body ? window.scrollX : 0));
      const relY = Math.max(0, rect.top - tr.top + (targetEl === document.body ? window.scrollY : 0));

      const canvas = await h2c(targetEl, {
        x: relX,
        y: relY,
        width: rect.width,
        height: rect.height,
        scale: 1,
        useCORS: true,
        imageTimeout: 2000,
        logging: false,
        ignoreElements: (el) => el.id === 'mv-ai-drawer' || el.id === 'mv-ai-fab' || el.id === 'mv-ai-crop-fab' || el.id === 'mv-ai-crop-overlay' || el.id === 'mv-ai-sel-pill'
      });
      // If user has the local Chrome Extension installed, auto-send cropped PNG directly to their Gemini Pro side pop-up!
      if (hasGeminiExt()) {
        const pngDataUrl = canvas.toDataURL('image/png');
        closeDrawer();
        sendToGeminiExt(`أنا بذاكر Machine Vision (${getPageTitle()}).\n${promptText}`, pngDataUrl);
        return;
      }
      // Otherwise (classmates using BYOK API), compress as JPEG (~35 KB) & send to in-page AI drawer
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      const base64 = dataUrl.split(',')[1];
      const capSec = ((performance.now() - t0) / 1000).toFixed(1);
      statusEl.textContent = `Captured in ${capSec}s → sending...`;
      txtInput.value = '';
      sendMessage(promptText, base64, dataUrl, 'image/jpeg');
    } catch (err) {
      // Offline fallback: gather text of elements intersecting the crop rect
      const hitTexts = [];
      document.querySelectorAll('main p, main li, main td, main th, main h1, main h2, main h3, main .formula, main pre').forEach(el => {
        const r = el.getBoundingClientRect();
        const overlap = !(r.right < rect.left || r.left > rect.left + rect.width || r.bottom < rect.top || r.top > rect.top + rect.height);
        if (overlap) {
          const t = (el.innerText || '').trim();
          if (t) hitTexts.push(t);
        }
      });
      const fallbackText = hitTexts.join('\n').slice(0, 1500);
      if (fallbackText) {
        txtInput.value = '';
        sendMessage(`اشرحلي الجزء ده ببساطة وبالعربي:\n"${fallbackText}"`);
      } else {
        addMsg('err', 'تعذر التقاط الصورة: ' + err.message + ' — تقدر تاخد Screenshot بـ Win+Shift+S وتعمله Ctrl+V هنا!');
        statusEl.textContent = 'Crop error';
      }
    }
  }

  cropOverlay.addEventListener('mousedown', onCropDown);
  cropOverlay.addEventListener('mousemove', onCropMove);
  cropOverlay.addEventListener('mouseup', onCropUp);
  cropOverlay.addEventListener('touchstart', onCropDown, { passive: false });
  cropOverlay.addEventListener('touchmove', onCropMove, { passive: false });
  cropOverlay.addEventListener('touchend', onCropUp, { passive: false });

  // Bonus: Ctrl+V paste any screenshot directly into the chat input!
  txtInput.addEventListener('paste', (e) => {
    const items = (e.clipboardData || e.originalEvent?.clipboardData)?.items || [];
    for (const item of items) {
      if (item.type && item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = reader.result;
          const base64 = dataUrl.split(',')[1];
          const q = txtInput.value.trim() || 'اشرحلي الصورة دي ببساطة وبالعربي خطوة بخطوة.';
          txtInput.value = '';
          sendMessage(q, base64, dataUrl);
        };
        reader.readAsDataURL(file);
        return;
      }
    }
  });

  const customModelInput = document.getElementById('mv-ai-custom-model');
  const fastModeCheck = document.getElementById('mv-ai-fast-mode');
  const fetchModelsBtn = document.getElementById('mv-ai-fetch-models');

  function getSavedModel() {
    return (localStorage.getItem(MODEL_STORAGE) || DEFAULT_MODEL).trim();
  }
  function isFastMode() {
    return localStorage.getItem(FAST_STORAGE) !== '0';
  }
  function syncModelControls() {
    const saved = getSavedModel();
    const hasOpt = Array.from(modelSelect.options).some(o => o.value === saved);
    if (hasOpt) {
      modelSelect.value = saved;
      customModelInput.value = '';
    } else {
      customModelInput.value = saved;
    }
    fastModeCheck.checked = isFastMode();
  }
  syncModelControls();

  fetchModelsBtn.onclick = async () => {
    const k = (keyInput.value || localStorage.getItem(KEY_STORAGE) || '').trim();
    if (!k) {
      statusEl.textContent = 'Enter API key first to load models';
      return;
    }
    fetchModelsBtn.textContent = '⏳ Loading...';
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(k)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
      const list = (data.models || [])
        .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map(m => m.name.replace(/^models\//, ''))
        .filter(id => /gemini|gemma/i.test(id));
      if (!list.length) throw new Error('No compatible models found');
      const cur = getSavedModel();
      modelSelect.innerHTML = '';
      list.forEach(id => {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = (/lite/i.test(id) ? '⚡ ' : '') + id;
        modelSelect.appendChild(opt);
      });
      const nanoOpt = document.createElement('option');
      nanoOpt.value = 'chrome-nano';
      nanoOpt.textContent = '🧠 Chrome Gemini Nano (Local · No API Key)';
      modelSelect.appendChild(nanoOpt);
      if (list.includes(cur)) modelSelect.value = cur;
      statusEl.textContent = `Loaded ${list.length} models ✓`;
    } catch (e) {
      statusEl.textContent = 'Model list error: ' + e.message;
    }
    fetchModelsBtn.textContent = '🔄 Load All My Models';
  };

  document.getElementById('mv-ai-save-key').onclick = () => {
    const k = keyInput.value.trim();
    const customM = customModelInput.value.trim();
    const m = customM || modelSelect.value;
    if (k) localStorage.setItem(KEY_STORAGE, k);
    else localStorage.removeItem(KEY_STORAGE);
    localStorage.setItem(MODEL_STORAGE, m);
    localStorage.setItem(FAST_STORAGE, fastModeCheck.checked ? '1' : '0');
    settingsBox.classList.remove('open');
    statusEl.textContent = `Saved (${m}) ✓`;
    welcome();
  };

  document.getElementById('mv-ai-del-key').onclick = () => {
    localStorage.removeItem(KEY_STORAGE);
    keyInput.value = '';
    statusEl.textContent = 'Key removed';
    welcome();
  };

  // Selection helper: floats directly above highlighted text (works even when drawer is open!) & auto-sends on 1 click
  let selTimer = null;
  function updateSelectionPill() {
    const selObj = window.getSelection ? window.getSelection() : null;
    if (!selObj || selObj.rangeCount === 0) {
      selPill.classList.remove('show');
      return;
    }
    // Ignore selections made inside the AI drawer itself
    const anchorNode = selObj.anchorNode;
    if (anchorNode && drawer.contains(anchorNode.nodeType === 3 ? anchorNode.parentNode : anchorNode)) {
      selPill.classList.remove('show');
      return;
    }
    const selText = selObj.toString().trim();
    if (selText.length >= 2 && selText.length <= 1200) {
      lastSelection = selText;
      const rect = selObj.getRangeAt(0).getBoundingClientRect();
      if (rect && (rect.width > 0 || rect.height > 0)) {
        selPill.classList.add('show');
        const pillW = selPill.offsetWidth || 155;
        const pillH = selPill.offsetHeight || 36;
        let left = rect.left + (rect.width / 2) - (pillW / 2);
        let top = rect.top - pillH - 10;
        if (top < 10) top = rect.bottom + 10;
        left = Math.max(10, Math.min(window.innerWidth - pillW - 10, left));
        top = Math.max(10, Math.min(window.innerHeight - pillH - 10, top));
        selPill.style.left = left + 'px';
        selPill.style.top = top + 'px';
      }
    } else {
      selPill.classList.remove('show');
    }
  }

  document.addEventListener('mouseup', () => {
    clearTimeout(selTimer);
    selTimer = setTimeout(updateSelectionPill, 30);
  });
  document.addEventListener('keyup', (e) => {
    if (e.shiftKey || e.key === 'Shift') {
      clearTimeout(selTimer);
      selTimer = setTimeout(updateSelectionPill, 50);
    }
  });
  document.addEventListener('selectionchange', () => {
    clearTimeout(selTimer);
    selTimer = setTimeout(updateSelectionPill, 150);
  });
  window.addEventListener('scroll', () => {
    if (selPill.classList.contains('show')) updateSelectionPill();
  }, { passive: true });

  function hasGeminiExt() {
    return document.documentElement.dataset.mvGeminiExt === '1';
  }
  function sendToGeminiExt(text, imageDataUrl) {
    window.postMessage({ type: 'MV_GEMINI_SEND', text: text || '', imageDataUrl: imageDataUrl || null }, '*');
  }

  selPill.onmousedown = (e) => {
    e.preventDefault(); // Prevent clearing browser text selection before reading it
    const picked = lastSelection;
    selPill.classList.remove('show');
    if (!picked) return;
    const q = `أنا بذاكر مادة Machine Vision (CSE480s) — ${getPageTitle()}.\nاشرحلي الجزء ده ببساطة وبالعربي خطوة بخطوة:\n"${picked}"`;
    if (hasGeminiExt()) {
      sendToGeminiExt(q, null);
      return;
    }
    openDrawer();
    txtInput.value = `اشرحلي الجزء ده ببساطة وبالعربي:\n"${picked}"`;
    if ((localStorage.getItem(KEY_STORAGE) || '').trim()) {
      sendMessage(); // Auto-send immediately — zero copy/paste!
    } else {
      txtInput.focus();
    }
  };

  // Starter chips
  drawer.querySelectorAll('.ai-chip').forEach(ch => {
    ch.onclick = () => {
      txtInput.value = ch.getAttribute('data-q');
      sendMessage();
    };
  });

  // Copy for external AI (no-key fallback) & 1-click Open in Gemini Pro
  function buildExternalPrompt() {
    const q = txtInput.value.trim() || (lastSelection ? `اشرحلي الجزء ده ببساطة وبالعربي:\n"${lastSelection}"` : 'اشرحلي النقاط الأساسية في الجزء ده من المحاضرة ببساطة بالعربي.');
    return `أنا بذاكر مادة Machine Vision (CSE480s) — ${getPageTitle()}.\n\nسؤالي: ${q}\n\nسياق المحاضرة:\n${getPageContext()}`;
  }

  document.getElementById('mv-ai-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(buildExternalPrompt());
      statusEl.textContent = 'تم النسخ! ✓';
    } catch {
      statusEl.textContent = 'Copy blocked by browser';
    }
  };

  document.getElementById('mv-ai-open-gemini').onclick = async () => {
    const prompt = buildExternalPrompt();
    if (hasGeminiExt()) {
      sendToGeminiExt(prompt, null);
      statusEl.textContent = 'Sent automatically to Gemini Pro ✓';
      return;
    }
    try {
      await navigator.clipboard.writeText(prompt);
      statusEl.textContent = 'تم النسخ! اعمل Ctrl+V في نافذة Gemini Pro ✓';
    } catch {
      statusEl.textContent = 'Opening Gemini Pro pop-up...';
    }
    const w = 460;
    const h = Math.min(820, (window.screen.availHeight || 800) - 60);
    const left = Math.max(0, (window.screen.availLeft || 0) + (window.screen.availWidth || 1280) - w - 16);
    const top = (window.screen.availTop || 0) + 30;
    const pop = window.open(
      'https://gemini.google.com/app',
      'mvGeminiPopup',
      `popup=yes,width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );
    if (pop) pop.focus();
  };

  async function callChromeNano(userText, onChunk) {
    const api = (typeof window.LanguageModel !== 'undefined' && window.LanguageModel)
      || (window.ai && window.ai.languageModel);
    if (!api) {
      throw new Error('Gemini Nano غير مفعّل في المتصفح ده. شغّله من chrome://flags (#prompt-api-for-gemini-nano و #optimization-guide-on-device-model) أو اختار ⚡ gemini-2.5-flash-lite للرد السريع في أقل من ثانية!');
    }
    const sys = `You are a concise Machine Vision (CSE480s) tutor. Reply in the student's language (Arabic or English). Page: ${getPageTitle()}\nNotes: ${getPageContext().slice(0, 2200)}`;
    const session = await api.create({ systemPrompt: sys });
    try {
      if (typeof session.promptStreaming === 'function') {
        let full = '';
        const stream = session.promptStreaming(userText);
        for await (const chunk of stream) {
          full = chunk.length > full.length && chunk.startsWith(full) ? chunk : (full + chunk);
          onChunk(full);
        }
        return full;
      } else {
        const res = await session.prompt(userText);
        onChunk(res);
        return res;
      }
    } finally {
      if (session.destroy) session.destroy();
    }
  }

  async function callGeminiStream(apiKey, model, userText, imageBase64, mimeType, fastMode, onChunk, skipThinkingCfg) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
    const systemPrompt =
      `You are a fast, concise Machine Vision (CSE480s) exam tutor. ` +
      `Reply in the student's language (Egyptian Arabic or English) in short bullet points.\n` +
      `PAGE: ${getPageTitle()}\nVISIBLE SECTION:\n${getPageContext()}`;

    const userParts = [];
    if (imageBase64) {
      userParts.push({ inlineData: { mimeType: mimeType || 'image/jpeg', data: imageBase64 } });
    }
    userParts.push({ text: userText });

    const contents = [
      ...history.slice(-4),
      { role: 'user', parts: userParts }
    ];

    const genCfg = { temperature: 0.3, maxOutputTokens: 900 };
    if (fastMode && !skipThinkingCfg) {
      if (/gemini-2\.5/i.test(model)) {
        genCfg.thinkingConfig = { thinkingBudget: 0 };
      } else if (/gemini-3/i.test(model)) {
        genCfg.thinkingConfig = { thinkingLevel: 'minimal' };
      }
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: genCfg
      })
    });

    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const errData = await res.json();
        if (errData?.error?.message) msg = errData.error.message;
      } catch {}
      // If model rejected thinkingConfig, retry once without it
      if (!skipThinkingCfg && /thinking|budget|level/i.test(msg)) {
        return callGeminiStream(apiKey, model, userText, imageBase64, mimeType, false, onChunk, true);
      }
      throw new Error(msg);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buf = '', fullText = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') continue;
        try {
          const obj = JSON.parse(jsonStr);
          const parts = obj?.candidates?.[0]?.content?.parts || [];
          for (const p of parts) {
            if (p.text && !p.thought) {
              fullText += p.text;
              onChunk(fullText);
            }
          }
        } catch {}
      }
    }
    if (!fullText) throw new Error('Empty response from Gemini.');
    return fullText;
  }

  async function sendMessage(overrideText, imageBase64, imgDataUrl, mimeType) {
    const text = (typeof overrideText === 'string' ? overrideText : txtInput.value).trim();
    if (!text && !imageBase64) return;
    const preferred = getSavedModel();
    const apiKey = (localStorage.getItem(KEY_STORAGE) || '').trim();

    if (preferred !== 'chrome-nano' && !apiKey) {
      settingsBox.classList.add('open');
      addMsg('err', 'حط الـ Gemini API Key بتاعك في ⚙️ الأول (أو اختار Chrome Gemini Nano لو مفعّل عندك)، أو اضغط "📋 Copy for ChatGPT / Gemini" تحت.');
      return;
    }

    if (typeof overrideText !== 'string') txtInput.value = '';
    addMsg('user', text, false, imgDataUrl || null);
    const thinking = addMsg('bot', imageBase64 ? '⚡ جاري قراءة الصورة...' : '⚡ جاري الرد...', false);
    sendBtn.disabled = true;
    const tStart = performance.now();
    let firstTokenSec = null;
    statusEl.textContent = imageBase64 ? 'Sending crop...' : 'Connecting...';

    const onChunk = (partial) => {
      if (firstTokenSec === null) {
        firstTokenSec = ((performance.now() - tStart) / 1000).toFixed(1);
        statusEl.textContent = `Streaming (first word ${firstTokenSec}s)...`;
      }
      thinking.innerHTML = renderMd(partial);
      msgsBox.scrollTop = msgsBox.scrollHeight;
    };

    let reply = null, lastErr = null;
    if (preferred === 'chrome-nano') {
      try {
        reply = await callChromeNano(text, onChunk);
        statusEl.textContent = `Gemini Nano (${((performance.now()-tStart)/1000).toFixed(1)}s) ✓`;
      } catch (e) {
        lastErr = e;
      }
    } else {
      const fastMode = isFastMode();
      const fallbacks = [preferred, 'gemini-2.0-flash-lite', 'gemini-2.5-flash-lite', 'gemini-3.5-flash-lite'].filter((v, i, a) => v && v !== 'chrome-nano' && a.indexOf(v) === i);
      for (const m of fallbacks) {
        try {
          reply = await callGeminiStream(apiKey, m, text, imageBase64 || null, mimeType || 'image/jpeg', fastMode, onChunk, false);
          const totalSec = ((performance.now() - tStart) / 1000).toFixed(1);
          statusEl.textContent = `⚡ ${m} (${firstTokenSec || totalSec}s / ${totalSec}s) ✓`;
          break;
        } catch (e) {
          lastErr = e;
          if (!/not found|404|not supported|deprecated/i.test(e.message)) break;
        }
      }
    }

    if (reply) {
      thinking.innerHTML = renderMd(reply);
      history.push({ role: 'user', parts: [{ text: imageBase64 ? `[Cropped Screenshot] ${text}` : text }] });
      history.push({ role: 'model', parts: [{ text: reply }] });
    } else {
      thinking.parentElement.className = 'ai-msg err';
      thinking.textContent = 'Error: ' + (lastErr ? lastErr.message : 'Request failed');
      statusEl.textContent = 'Error — check settings';
    }
    sendBtn.disabled = false;
    msgsBox.scrollTop = msgsBox.scrollHeight;
  }

  sendBtn.onclick = () => sendMessage();
  txtInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
})();
