// Shared helpers: animated background, toast, ripple, fetch wrapper
(function () {
  const bg = document.createElement('div');
  bg.className = 'bg';
  for (let i = 0; i < 14; i++) {
    const b = document.createElement('i');
    const s = 20 + Math.random() * 90;
    b.style.cssText = `width:${s}px;height:${s}px;left:${Math.random() * 100}%;animation-duration:${14 + Math.random() * 18}s;animation-delay:${-Math.random() * 20}s`;
    bg.appendChild(b);
  }
  document.body.prepend(bg);

  const toast = document.createElement('div');
  toast.id = 'toast';
  document.body.appendChild(toast);
  let tt;
  window.showToast = (msg, ok = true) => {
    toast.textContent = (ok ? '✅ ' : '⚠️ ') + msg;
    toast.className = 'show ' + (ok ? 'ok' : 'bad');
    clearTimeout(tt);
    tt = setTimeout(() => (toast.className = ''), 4200);
  };

  document.addEventListener('click', (e) => {
    const b = e.target.closest('.btn');
    if (!b) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height);
    const s = document.createElement('span');
    s.className = 'ripple';
    s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    b.appendChild(s);
    setTimeout(() => s.remove(), 600);
  });

  window.api = async (url, method = 'GET', body) => {
    const res = await fetch(url, {
      method, headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const err = new Error(data.error || 'Something went wrong'); err.data = data; err.status = res.status; throw err; }
    return data;
  };

  window.setLoading = (btn, on) => { btn.disabled = on; btn.classList.toggle('loading', on); };

  window.strength = (pw) => {
    let s = 0;
    if (pw.length >= 8) s++; if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
    if (/\d/.test(pw)) s++; if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) s++;
    return s;
  };
  window.bindMeter = (input, bar) => {
    input.addEventListener('input', () => {
      const s = strength(input.value), c = ['#e11d48', '#f97316', '#eab308', '#22c55e', '#16a34a'];
      bar.style.width = (s * 25) + '%'; bar.style.background = c[s];
    });
  };
  document.addEventListener('click', (e) => {
    const eye = e.target.closest('.eye');
    if (!eye) return;
    const inp = eye.parentElement.querySelector('input');
    inp.type = inp.type === 'password' ? 'text' : 'password';
  });
})();
