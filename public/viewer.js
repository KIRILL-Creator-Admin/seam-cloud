let viewerWs = null;
let viewerPc = null;
let fpsInterval = null;
let lastFrameTime = performance.now();
let frameCount = 0;

function joinRoom() {
  const code = document.getElementById('joinCode').value.trim().toUpperCase();
  if (code.length !== 6) return showError('Код должен быть 6 символов');

  document.getElementById('choice').classList.add('hidden');
  document.getElementById('viewerView').classList.remove('hidden');

  viewerWs = new WebSocket(getWsUrl());
  viewerWs.onopen = () => viewerWs.send(JSON.stringify({ type: 'join', roomId: code }));

  viewerWs.onmessage = async (e) => {
    const msg = JSON.parse(e.data);

    if (msg.type === 'error') {
      showError(msg.message);
      leaveViewer();
      return;
    }

    if (msg.type === 'joined') {
      document.getElementById('viewerStatus').textContent = '⏳ Ожидание трансляции...';
      document.getElementById('viewerStatus').className = 'status waiting';

      viewerPc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' }
        ]
      });

      viewerPc.ontrack = (event) => {
        const video = document.getElementById('viewerVideo');
        video.srcObject = event.streams[0];
        document.getElementById('viewerStatus').textContent = '🔴 LIVE';
        document.getElementById('viewerStatus').className = 'status live';
        document.getElementById('fsBtn').classList.remove('hidden');
        startFpsCounter();
      };

      viewerPc.onicecandidate = (ev) => {
        if (ev.candidate) viewerWs.send(JSON.stringify({ type: 'ice', candidate: ev.candidate }));
      };
    }

    if (msg.type === 'offer') {
      await viewerPc.setRemoteDescription(msg.sdp);
      const answer = await viewerPc.createAnswer();
      await viewerPc.setLocalDescription(answer);
      viewerWs.send(JSON.stringify({ type: 'answer', sdp: answer }));
    }

    if (msg.type === 'ice') {
      try { await viewerPc.addIceCandidate(msg.candidate); } catch(err) {}
    }

    if (msg.type === 'host-left' || msg.type === 'stream-stopped') {
      document.getElementById('viewerStatus').textContent = 'Трансляция остановлена';
      document.getElementById('viewerStatus').className = 'status idle';
      document.getElementById('viewerVideo').srcObject = null;
      document.getElementById('fsBtn').classList.add('hidden');
      stopFpsCounter();
    }
  };
}

// --- СЧЕТЧИК FPS ---
function startFpsCounter() {
  const video = document.getElementById('viewerVideo');
  stopFpsCounter();
  
  fpsInterval = setInterval(() => {
    if (video.getVideoPlaybackQuality) {
      const quality = video.getVideoPlaybackQuality();
      const now = performance.now();
      const fps = Math.round((quality.totalVideoFrames - frameCount) / ((now - lastFrameTime) / 1000));
      
      frameCount = quality.totalVideoFrames;
      lastFrameTime = now;
      
      document.getElementById('fpsCounter').textContent = `⚡ ${fps} FPS`;
    }
  }, 1000);
}

function stopFpsCounter() {
  clearInterval(fpsInterval);
  document.getElementById('fpsCounter').textContent = '';
}

function toggleFullscreen() {
  const videoWrap = document.querySelector('#viewerView .video-wrap');
  if (!document.fullscreenElement) {
    videoWrap.requestFullscreen().catch(err => showError('Ошибка фуллскрина'));
  } else {
    document.exitFullscreen();
  }
}

function leaveViewer() {
  if (viewerPc) viewerPc.close();
  if (viewerWs) viewerWs.close();
  document.getElementById('viewerView').classList.add('hidden');
  document.getElementById('choice').classList.remove('hidden');
  stopFpsCounter();
}