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
  const DEFAULT_MODEL = 'gemini-2.5-flash';
  let history = [];
  let lastSelection = '';

  function getPageTitle() {
    const h1 = document.querySelector('.hero h1') || document.querySelector('h1');
    return (h1 ? h1.textContent.trim() : document.title) || 'Machine Vision';
  }

  function getPageContext() {
    const main = document.querySelector('main') || document.body;
    const clone = main.cloneNode(true);
    clone.querySelectorAll('script, style, canvas, .ai-drawer, .ai-fab').forEach(n => n.remove());
    const text = (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim();
    return text.slice(0, 14000);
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
        <strong>🤖 Machine Vision AI Tutor</strong>
        <span id="mv-ai-ctx-label"></span>
      </div>
      <div class="ai-head-btns">
        <button class="ai-icon-btn" id="mv-ai-gear" title="API Key Settings">⚙️ Key</button>
        <button class="ai-icon-btn" id="mv-ai-clear" title="Clear Chat">🗑️</button>
        <button class="ai-icon-btn" id="mv-ai-close" title="Close">✕</button>
      </div>
    </div>

    <div class="ai-settings" id="mv-ai-settings">
      <label for="mv-ai-key-input">🔑 Your Personal Gemini API Key (Free)</label>
      <input type="password" id="mv-ai-key-input" placeholder="AIzaSy..." autocomplete="off" />
      <label for="mv-ai-model-select">⚡ Model</label>
      <select id="mv-ai-model-select">
        <option value="gemini-2.5-flash">gemini-2.5-flash (Recommended · Fast & Smart)</option>
        <option value="gemini-2.5-flash-lite">gemini-2.5-flash-lite (Ultra Fast · High Free Quota)</option>
        <option value="gemini-3.6-flash">gemini-3.6-flash (Latest Flash)</option>
      </select>
      <div class="ai-settings-row">
        <button class="btn" id="mv-ai-save-key" style="padding:0.4rem 0.85rem;font-size:0.8rem;">Save Key</button>
        <button class="btn secondary" id="mv-ai-del-key" style="padding:0.4rem 0.75rem;font-size:0.8rem;">Remove</button>
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="font-size:0.78rem;font-weight:700;color:var(--primary);margin-left:auto;">Get Free Key &rarr;</a>
      </div>
      <p class="ai-privacy" dir="auto">🔒 <strong>خصوصية 100%:</strong> الـ API Key بيتحفظ على متصفحك إنت بس (<code>localStorage</code>) — مش بيترفع على GitHub ومحدش تاني يقدر يستخدمه أو يسحب من الـ tokens بتاعتك.</p>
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
        <button class="ai-link-btn" id="mv-ai-copy" title="Copy your question + current lecture context to paste in ChatGPT or Gemini">📋 Copy for ChatGPT / Gemini</button>
      </div>
    </div>
  `;

  document.body.appendChild(fab);
  document.body.appendChild(selPill);
  document.body.appendChild(drawer);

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

  function addMsg(role, text, isHtml) {
    const div = document.createElement('div');
    div.className = 'ai-msg ' + role;
    div.setAttribute('dir', 'auto');
    if (isHtml) div.innerHTML = text;
    else div.textContent = text;
    msgsBox.appendChild(div);
    msgsBox.scrollTop = msgsBox.scrollHeight;
    return div;
  }

  function welcome() {
    msgsBox.innerHTML = '';
    const hasKey = !!localStorage.getItem(KEY_STORAGE);
    addMsg('bot', renderMd(
      `أهلاً بك! أنا مساعدك لمادة **Machine Vision** — وفاهم تلقائياً محتوى الصفحة الحالية (**${getPageTitle()}**).\n\n` +
      (hasKey
        ? 'اسألني عن أي معادلة أو خطوة عطلت فيها، أو علّم (Highlight) على أي سطر في الصفحة وهشرحهولك فوراً!'
        : '🔑 حط الـ **Gemini API Key** المجاني بتاعك فوق من ⚙️ (بيتحفظ على جهازك إنت بس)، أو استخدم زرار **📋 Copy for ChatGPT / Gemini** تحت لو معندكش Key.')
    ), true);
  }
  welcome();

  function openDrawer() {
    drawer.classList.add('open');
    fab.style.display = 'none';
    selPill.classList.remove('show');
    if (!localStorage.getItem(KEY_STORAGE)) settingsBox.classList.add('open');
    txtInput.focus();
  }
  function closeDrawer() {
    drawer.classList.remove('open');
    fab.style.display = 'inline-flex';
  }

  fab.onclick = openDrawer;
  document.getElementById('mv-ai-close').onclick = closeDrawer;
  document.getElementById('mv-ai-gear').onclick = () => settingsBox.classList.toggle('open');
  document.getElementById('mv-ai-clear').onclick = () => { history = []; welcome(); };

  document.getElementById('mv-ai-save-key').onclick = () => {
    const k = keyInput.value.trim();
    const m = modelSelect.value;
    if (k) localStorage.setItem(KEY_STORAGE, k);
    else localStorage.removeItem(KEY_STORAGE);
    localStorage.setItem(MODEL_STORAGE, m);
    settingsBox.classList.remove('open');
    statusEl.textContent = k ? 'Key saved locally ✓' : 'Key cleared';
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

  selPill.onmousedown = (e) => {
    e.preventDefault(); // Prevent clearing browser text selection before reading it
    const picked = lastSelection;
    selPill.classList.remove('show');
    if (!picked) return;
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

  // Copy for external AI (no-key fallback)
  document.getElementById('mv-ai-copy').onclick = async () => {
    const q = txtInput.value.trim() || 'اشرحلي النقاط الأساسية في الصفحة دي ببساطة بالعربي.';
    const payload = `I am studying Machine Vision (CSE480s) — ${getPageTitle()}.\n\nMy question: ${q}\n\nRelevant lecture notes:\n${getPageContext().slice(0, 6000)}`;
    try {
      await navigator.clipboard.writeText(payload);
      statusEl.textContent = 'Copied! Paste in ChatGPT/Gemini ✓';
    } catch {
      statusEl.textContent = 'Copy blocked by browser';
    }
  };

  async function callGemini(apiKey, model, userText) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const systemPrompt =
      `You are a clear, patient Machine Vision (CSE480 / CSE480s) exam tutor. ` +
      `Reply in the same language the student uses (Egyptian Arabic or English). ` +
      `Be concise, step-by-step, and exam-focused. Use the current page context below.\n\n` +
      `PAGE: ${getPageTitle()}\nCONTENT:\n${getPageContext()}`;

    const contents = [
      ...history.slice(-8),
      { role: 'user', parts: [{ text: userText }] }
    ];

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: { temperature: 0.4, maxOutputTokens: 1400 }
      })
    });
    const data = await res.json();
    if (!res.ok) {
      const msg = (data && data.error && data.error.message) ? data.error.message : `HTTP ${res.status}`;
      throw new Error(msg);
    }
    const reply = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
    if (!reply) throw new Error('Empty response from Gemini.');
    return reply;
  }

  async function sendMessage() {
    const text = txtInput.value.trim();
    if (!text) return;
    const apiKey = (localStorage.getItem(KEY_STORAGE) || '').trim();
    if (!apiKey) {
      settingsBox.classList.add('open');
      addMsg('err', 'حط الـ Gemini API Key بتاعك في ⚙️ الأول (مجاني من Google AI Studio)، أو اضغط "📋 Copy for ChatGPT / Gemini" تحت.');
      return;
    }

    txtInput.value = '';
    addMsg('user', text, false);
    const thinking = addMsg('bot', 'جاري التفكير... ⏳', false);
    sendBtn.disabled = true;
    statusEl.textContent = 'Thinking...';

    const preferred = localStorage.getItem(MODEL_STORAGE) || DEFAULT_MODEL;
    const fallbacks = [preferred, 'gemini-2.5-flash', 'gemini-2.5-flash-lite'].filter((v, i, a) => a.indexOf(v) === i);

    let reply = null, lastErr = null;
    for (const m of fallbacks) {
      try {
        reply = await callGemini(apiKey, m, text);
        statusEl.textContent = `Answered by ${m} ✓`;
        break;
      } catch (e) {
        lastErr = e;
        if (!/not found|404|not supported/i.test(e.message)) break;
      }
    }

    if (reply) {
      thinking.innerHTML = renderMd(reply);
      history.push({ role: 'user', parts: [{ text }] });
      history.push({ role: 'model', parts: [{ text: reply }] });
    } else {
      thinking.className = 'ai-msg err';
      thinking.textContent = 'Error: ' + (lastErr ? lastErr.message : 'Request failed');
      statusEl.textContent = 'Error — check API key';
    }
    sendBtn.disabled = false;
    msgsBox.scrollTop = msgsBox.scrollHeight;
  }

  sendBtn.onclick = sendMessage;
  txtInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
})();
