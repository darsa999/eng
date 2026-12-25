// Both players share one interface: play, pause, seek, rate, time(), duration(), playing(), destroy.

export function audioPlayer(blob, on) {
  const url = URL.createObjectURL(blob), a = new Audio(url);
  a.preservesPitch = true;
  a.onplay = a.onpause = a.onended = () => on.state();
  a.onloadedmetadata = () => on.ready();
  a.onerror = () => on.error('ამ აუდიოფაილის დაკვრა ვერ მოხერხდა. სცადე MP3 ან M4A ფაილი.');
  return {
    play: () => a.play().catch(() => {}), pause: () => a.pause(),
    seek: (t) => { a.currentTime = Math.max(0, t); }, rate: (r) => { a.playbackRate = r; },
    time: () => a.currentTime, duration: () => a.duration || 0, playing: () => !a.paused && !a.ended,
    destroy() { a.onerror = a.onpause = null; a.pause(); a.removeAttribute('src'); URL.revokeObjectURL(url); },
  };
}

let api;
function loadApi() {
  return (api ??= new Promise((ok, no) => {
    const s = document.createElement('script');
    const fail = () => { api = null; s.remove(); no(new Error('YouTube API')); };
    const timer = setTimeout(fail, 15000);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); ok(window.YT); };
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { clearTimeout(timer); fail(); };
    document.head.append(s);
  }));
}

export function youtubePlayer(host, videoId, on) {
  let p = null, ready = false, dead = false, rate = 1, raw = 0, at = 0;
  const playing = () => ready && p.getPlayerState() === 1;
  loadApi().then((YT) => {
    if (dead) return;
    const slot = document.createElement('div');
    host.append(slot);
    p = new YT.Player(slot, {
      videoId, width: '100%', height: '100%',
      playerVars: { playsinline: 1, rel: 0, cc_load_policy: 0 },
      events: {
        onReady: () => { if (!dead) { ready = true; on.ready(); } },
        onStateChange: () => { if (!dead) { at = 0; on.state(); } },
        onPlaybackRateChange: (e) => { rate = e.data; },
        onError: (e) => on.error([101, 150].includes(e.data)
          ? 'ამ ვიდეოს ავტორი სხვა საიტებზე ჩართვას კრძალავს. სცადე იმავე სიმღერის სხვა ვიდეო, მაგალითად lyric video.'
          : 'ვიდეო ვერ ჩაიტვირთა. შეამოწმე ბმული ან სცადე სხვა ვიდეო.'),
      },
    });
  }).catch(() => { if (!dead) on.error('YouTube ვერ ჩაიტვირთა. შეამოწმე ინტერნეტი და სცადე თავიდან.'); });
  return {
    play: () => ready && p.playVideo(), pause: () => ready && p.pauseVideo(),
    seek: (t) => { if (ready) { p.seekTo(Math.max(0, t), true); raw = Math.max(0, t); at = performance.now(); } },
    rate: (r) => ready && p.setPlaybackRate(r),
    // YouTube reports its clock in coarse steps, so fill in between them.
    time() {
      if (!ready) return 0;
      const now = p.getCurrentTime() || 0;
      if (!playing()) { raw = now; at = 0; return now; }
      if (now !== raw || !at) { raw = now; at = performance.now(); }
      return raw + Math.min(0.4, (performance.now() - at) / 1000) * rate;
    },
    duration: () => (ready && p.getDuration()) || 0, playing,
    destroy() { dead = true; try { p?.destroy(); } catch { /* already gone */ } host.replaceChildren(); },
  };
}
