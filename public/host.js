let hostWs = null;
let hostPc = null;
let stream = null;
let audioTrack = null;

function getWsUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}`;
}

function startHost() {
  document.getElementById('choice').classList.add('hidden');
  document.getElementById('hostView').classList.remove('hidden');

  hostWs = new WebSocket(getWsUrl());

  hostWs.onopen = () => hostWs.send(JSON.stringify({ type: 'create' }));

  hostWs.onmessage = async (e) => {
    const msg = JSON.parse(e.data);

    if (msg.type === 'created') {
      document.getElementById('roomCode').textContent = msg.roomId;
    }

    if (msg.type === 'viewer-joined') {
      document.getElementById('hostStatus').textContent = '🟢 Зритель подключён';
      document.getElementById('hostStatus').className = 'status live';
    }

    if (msg.type === 'answer') {
      await hostPc.setRemoteDescription(msg.sdp);
    }

    if (msg.type === 'ice') {
      try { await hostPc.addIceCandidate(msg.candidate); } catch(err) {}
    }

    if (msg.type === 'viewer-left') {
      document.getElementById('hostStatus').textContent = '⏳ Ожидание зрителя...';
      document.getElementById('hostStatus').className = 'status waiting';
    }
  };
}

async function startStream() {
  try {
    // ЗАПРАШИВАЕМ 60 FPS И FULL HD
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: 60, max: 60 },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        cursor: "always"
      },
      audio: true
    });

    document.getElementById('hostVideo').srcObject = stream;
    document.getElementById('startBtn').classList.add('hidden');
    document.getElementById('stopBtn').classList.remove('hidden');
    document.getElementById('micBtn').classList.remove('hidden');

    stream.getVideoTracks()[0].onended = () => stopStream();
    audioTrack = stream.getAudioTracks()[0];

    // STUN от Google
    hostPc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
      ]
    });

    stream.getTracks().forEach(track => hostPc.addTrack(track, stream));

    hostPc.onicecandidate = (e) => {
      if (e.candidate) {
        hostWs.send(JSON.stringify({ type: 'ice', candidate: e.candidate }));
      }
    };

    const offer = await hostPc.createOffer();
    await hostPc.setLocalDescription(offer);
    hostWs.send(JSON.stringify({ type: 'offer', sdp: offer }));
    
    document.getElementById('hostStatus').textContent = '🔴 В эфире (60 FPS)';
    document.getElementById('hostStatus').className = 'status live';

  } catch (err) {
    showError('Не удалось начать трансляцию: ' + err.message);
  }
}

function toggleMic() {
  if (audioTrack) {
    audioTrack.enabled = !audioTrack.enabled;
    const btn = document.getElementById('micBtn');
    btn.textContent = audioTrack.enabled ? '🎤 Микрофон ВКЛ' : '🔇 Микрофон ВЫКЛ';
    btn.style.background = audioTrack.enabled ? '#06b6d4' : '#e50914';
  }
}

function stopStream() {
  if (stream) stream.getTracks().forEach(t => t.stop());
  if (hostPc) hostPc.close();
  document.getElementById('hostVideo').srcObject = null;
  document.getElementById('startBtn').classList.remove('hidden');
  document.getElementById('stopBtn').classList.add('hidden');
  document.getElementById('micBtn').classList.add('hidden');
  document.getElementById('hostStatus').textContent = '⏳ Ожидание зрителя...';
  document.getElementById('hostStatus').className = 'status waiting';
  if (hostWs) hostWs.send(JSON.stringify({ type: 'stream-stopped' }));
}