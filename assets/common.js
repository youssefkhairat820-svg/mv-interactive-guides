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
// Direct "Ask Gemini" Side Pop-up + Highlight Copy + Crop Screenshot Copy
// (Uses each user's own Gemini account — zero API keys, zero clutter!)
// =========================================================================
(function initAskGemini() {
  if (document.getElementById('mv-gem-fab')) return;

  let lastSelection = '';
  let toastTimer = null;

  function getPageTitle() {
    const h1 = document.querySelector('.hero h1') || document.querySelector('h1');
    return (h1 ? h1.textContent.trim() : document.title) || 'Machine Vision';
  }

  function getVisibleContext() {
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
      clone.querySelectorAll('script, style, canvas, .ai-fab, .ai-crop-fab, .ai-crop-overlay, .ai-sel-pill, .ai-toast').forEach(n => n.remove());
      out += ' ' + (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim();
      if (out.length >= 2500) break;
    }
    return out.trim().slice(0, 2500);
  }

  function openGeminiPopup() {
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
  }

  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
  }

  // UI Elements
  const fab = document.createElement('button');
  fab.className = 'ai-fab';
  fab.id = 'mv-gem-fab';
  fab.innerHTML = '✨ Ask Gemini';
  fab.title = 'Copy current lecture section & open Gemini side pop-up';

  const cropFab = document.createElement('button');
  cropFab.className = 'ai-crop-fab';
  cropFab.id = 'mv-gem-crop-fab';
  cropFab.innerHTML = '✂️ قص لـ Gemini';
  cropFab.title = 'Crop any diagram, equation, or table -> copies image & opens Gemini';

  const selPill = document.createElement('button');
  selPill.className = 'ai-sel-pill';
  selPill.id = 'mv-gem-sel-pill';
  selPill.innerHTML = '✨ اسأل Gemini عن الجزء ده';

  const cropOverlay = document.createElement('div');
  cropOverlay.className = 'ai-crop-overlay';
  cropOverlay.id = 'mv-gem-crop-overlay';
  cropOverlay.innerHTML = `
    <div class="ai-crop-banner" dir="auto">✂️ اسحب بالماوس لقص أي رسمة أو معادلة — هتتنسخ وتفتحلك Gemini فوراً (Esc للإلغاء)</div>
    <div class="ai-crop-box" id="mv-gem-crop-box"></div>
  `;

  const toast = document.createElement('div');
  toast.className = 'ai-toast';
  toast.setAttribute('dir', 'auto');

  document.body.appendChild(fab);
  document.body.appendChild(cropFab);
  document.body.appendChild(selPill);
  document.body.appendChild(cropOverlay);
  document.body.appendChild(toast);

  const cropBox = document.getElementById('mv-gem-crop-box');

  // 1. Main "Ask Gemini" Button -> copy visible lecture context & open side pop-up
  fab.onclick = async () => {
    const prompt =
      `أنا بذاكر مادة Machine Vision (CSE480s) — ${getPageTitle()}.\n` +
      `اشرحلي الجزء ده ببساطة وبالعربي خطوة بخطوة:\n\n` +
      getVisibleContext();
    try {
      await navigator.clipboard.writeText(prompt);
      showToast('✓ تم نسخ سياق المحاضرة — اعمل Ctrl+V في Gemini');
    } catch {
      showToast('جاري فتح Gemini...');
    }
    openGeminiPopup();
  };

  // 2. Highlight Text -> floating pill right above selection -> copy & open Gemini side pop-up
  let selTimer = null;
  function updateSelectionPill() {
    const selObj = window.getSelection ? window.getSelection() : null;
    if (!selObj || selObj.rangeCount === 0) {
      selPill.classList.remove('show');
      return;
    }
    const selText = selObj.toString().trim();
    if (selText.length >= 2 && selText.length <= 1500) {
      lastSelection = selText;
      const rect = selObj.getRangeAt(0).getBoundingClientRect();
      if (rect && (rect.width > 0 || rect.height > 0)) {
        selPill.classList.add('show');
        const pillW = selPill.offsetWidth || 185;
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

  document.addEventListener('mouseup', () => { clearTimeout(selTimer); selTimer = setTimeout(updateSelectionPill, 30); });
  document.addEventListener('selectionchange', () => { clearTimeout(selTimer); selTimer = setTimeout(updateSelectionPill, 150); });
  window.addEventListener('scroll', () => { if (selPill.classList.contains('show')) updateSelectionPill(); }, { passive: true });

  selPill.onmousedown = async (e) => {
    e.preventDefault();
    const picked = lastSelection;
    selPill.classList.remove('show');
    if (!picked) return;
    const prompt =
      `أنا بذاكر مادة Machine Vision (CSE480s) — ${getPageTitle()}.\n` +
      `اشرحلي الجزء ده ببساطة وبالعربي خطوة بخطوة:\n"${picked}"`;
    try {
      await navigator.clipboard.writeText(prompt);
      showToast('✓ تم نسخ التحديد — اعمل Ctrl+V في Gemini');
    } catch {}
    openGeminiPopup();
  };

  // 3. Crop Screenshot -> copies PNG directly to clipboard & opens Gemini side pop-up!
  let h2cPromise = null;
  function loadHtml2Canvas() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    if (h2cPromise) return h2cPromise;
    h2cPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';
      s.onload = () => window.html2canvas ? resolve(window.html2canvas) : reject(new Error('load failed'));
      s.onerror = () => reject(new Error('network error'));
      document.head.appendChild(s);
    });
    return h2cPromise;
  }

  let cropping = false, startX = 0, startY = 0, dragging = false;

  cropFab.onclick = () => {
    selPill.classList.remove('show');
    fab.style.display = 'none';
    cropFab.style.display = 'none';
    cropBox.style.display = 'none';
    cropOverlay.classList.add('active');
    cropping = true;
    dragging = false;
    loadHtml2Canvas().catch(() => {});
  };

  function exitCrop() {
    cropping = false;
    dragging = false;
    cropOverlay.classList.remove('active');
    cropBox.style.display = 'none';
    fab.style.display = 'inline-flex';
    cropFab.style.display = 'inline-flex';
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && cropping) exitCrop();
  });

  function pt(e) {
    if (e.touches && e.touches.length) return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    if (e.changedTouches && e.changedTouches.length) return { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
    return { x: e.clientX, y: e.clientY };
  }

  function onDown(e) {
    if (!cropping) return;
    e.preventDefault();
    const p = pt(e);
    startX = p.x; startY = p.y; dragging = true;
    cropBox.style.left = p.x + 'px';
    cropBox.style.top = p.y + 'px';
    cropBox.style.width = '0px';
    cropBox.style.height = '0px';
    cropBox.style.display = 'block';
  }

  function onMove(e) {
    if (!cropping || !dragging) return;
    e.preventDefault();
    const p = pt(e);
    cropBox.style.left = Math.min(startX, p.x) + 'px';
    cropBox.style.top = Math.min(startY, p.y) + 'px';
    cropBox.style.width = Math.abs(p.x - startX) + 'px';
    cropBox.style.height = Math.abs(p.y - startY) + 'px';
  }

  async function onUp(e) {
    if (!cropping || !dragging) return;
    e.preventDefault();
    dragging = false;
    const p = pt(e);
    const rect = {
      left: Math.min(startX, p.x),
      top: Math.min(startY, p.y),
      width: Math.abs(p.x - startX),
      height: Math.abs(p.y - startY)
    };
    exitCrop();
    if (rect.width < 16 || rect.height < 16) return;

    showToast('📸 جاري قص الصورة ونسخها...');
    try {
      const h2c = await loadHtml2Canvas();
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
        x: relX, y: relY, width: rect.width, height: rect.height,
        scale: 1.25, useCORS: true, imageTimeout: 2000, logging: false,
        ignoreElements: (el) => el.id && el.id.startsWith('mv-gem-')
      });

      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (blob && navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        showToast('✓ تم نسخ الصورة المقصوصة! اعمل Ctrl+V في Gemini');
      } else {
        throw new Error('Clipboard image not supported');
      }
    } catch {
      // Fallback: copy overlapping text
      const hits = [];
      document.querySelectorAll('main p, main li, main td, main th, main h1, main h2, main h3, main .formula, main pre').forEach(el => {
        const r = el.getBoundingClientRect();
        if (!(r.right < rect.left || r.left > rect.left + rect.width || r.bottom < rect.top || r.top > rect.top + rect.height)) {
          const t = (el.innerText || '').trim();
          if (t) hits.push(t);
        }
      });
      const txt = `أنا بذاكر Machine Vision (${getPageTitle()}). اشرحلي الجزء ده بالعربي:\n` + hits.join('\n').slice(0, 1800);
      try { await navigator.clipboard.writeText(txt); } catch {}
      showToast('✓ تم نسخ النص — اعمل Ctrl+V في Gemini');
    }
    openGeminiPopup();
  }

  cropOverlay.addEventListener('mousedown', onDown);
  cropOverlay.addEventListener('mousemove', onMove);
  cropOverlay.addEventListener('mouseup', onUp);
  cropOverlay.addEventListener('touchstart', onDown, { passive: false });
  cropOverlay.addEventListener('touchmove', onMove, { passive: false });
  cropOverlay.addEventListener('touchend', onUp, { passive: false });
})();
