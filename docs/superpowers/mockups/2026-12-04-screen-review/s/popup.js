// Mockup only: keys that start a job open it in a pop-up over this page (G15).
(() => {
  if (window.self !== window.top) { document.documentElement.classList.add('in-pop'); return; }
  const JOB = /^(Call|Text|Put |Add a |Bring in a list|Write |Log a handoff|Plan |Find someone|Mark them|Change days)/;
  const d = document.createElement('dialog');
  d.className = 'pv-pop';
  d.setAttribute('aria-labelledby', 'pv-pop-t');
  d.innerHTML = '<div class="pv-pop-h"><h2 id="pv-pop-t"></h2><button type="button" class="key key-row">Close</button></div><div class="pv-pop-body" style="flex:1;display:flex;flex-direction:column"></div>';
  document.body.appendChild(d);
  const title = d.querySelector('#pv-pop-t'), body = d.querySelector('.pv-pop-body');
  d.querySelector('button').addEventListener('click', () => d.close());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => { body.innerHTML = ''; });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a.key');
    if (!a || a.closest('.rv-bar, dialog')) return;
    const label = a.textContent.trim().replace(/\s+/g, ' ');
    if (!JOB.test(label) || /^Call \d/.test(label)) return;
    e.preventDefault(); e.stopPropagation();
    title.textContent = label;
    const href = a.getAttribute('href') || '#';
    if (/\.html(#.*)?$/.test(href)) {
      const f = document.createElement('iframe');
      f.className = 'pv-pop-frame'; f.title = label; f.src = href;
      body.appendChild(f);
    } else {
      const p = document.createElement('div');
      p.className = 'pv-pop-b';
      p.innerHTML = '<p></p><p class="quiet">Save or Close brings you back to the same spot on this page.</p>';
      p.firstChild.textContent = 'The "' + label + '" form opens here, over this page.';
      body.appendChild(p);
    }
    d.showModal();
  }, true);
})();
