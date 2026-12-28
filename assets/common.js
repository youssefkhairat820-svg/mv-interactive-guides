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
