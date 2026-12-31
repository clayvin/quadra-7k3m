// Instalação, uso sem internet e aviso de versão nova. O resto do app não depende deste arquivo.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  // ---------- Atualização ----------

  // No computador de desenvolvimento só liga com ?pwa, para as mudanças aparecerem na hora.
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || new URLSearchParams(location.search).has('pwa'))) {
    let waiting = null;
    let updating = false;
    const offer = (worker) => { waiting = worker; $('update').hidden = false; };

    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      // Na primeira visita não há versão anterior, então não é atualização.
      const watch = (worker) => worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && reg.active) offer(worker);
      });
      if (reg.waiting && reg.active) offer(reg.waiting);
      watch(reg.installing); // o download pode ter começado antes de chegarmos aqui
      reg.addEventListener('updatefound', () => watch(reg.installing));
      // O app instalado fica dias aberto em segundo plano: procura versão nova ao voltar para ele.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => { /* sem internet */ });
      });
    }).catch(() => { /* sem suporte ou bloqueado: segue como site comum */ });

    navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
    $('update-now').onclick = () => {
      updating = true;
      $('update').hidden = true;
      waiting.postMessage('atualizar');
    };
    $('update-later').onclick = () => { $('update').hidden = true; };
  }

  // ---------- Instalação ----------

  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  // Pede ao navegador para não apagar os grupos quando faltar espaço.
  if (installed) navigator.storage?.persist?.().catch(() => { /* o navegador decide */ });

  // iPad se apresenta como Mac, mas tem toque.
  const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  let prompt = null;
  if (isApple && !installed) $('install').hidden = false;
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e;
    $('install').hidden = false;
  });
  addEventListener('appinstalled', () => { prompt = null; $('install').hidden = true; });

  $('install').onclick = async () => {
    if (!prompt) return $('install-help').showModal();
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    prompt = null; // cada convite do navegador só vale uma vez
    if (outcome === 'accepted') $('install').hidden = true;
  };
  $('install-help').onclick = (e) => {
    if (e.target === $('install-help') || e.target.closest('[data-close]')) $('install-help').close();
  };
})();
