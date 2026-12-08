let hostWs = null;
let peerConnections = {}; // Для каждого зрителя свой RTCPeerConnection
let stream = null;
let selectedGame = "";

function getWsUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}`;
}

function startHost() {
  selectedGame = document.getElementById('gameSelect').value;
  
  document.getElementById('choice').classList.add('hidden');
  document.getElementById('hostView').classList.remove('hidden');
  document.getElementById('gameBadge').style.display = 'block';
  document.getElementById('currentGameText').textContent = selectedGame;

  hostWs = new WebSocket(getWsUrl());

  hostWs.onopen = () => {
    hostWs.send(JSON.stringify({ type: 'create' }));
  };

  hostWs.onmessage = async (e) => {
    const msg = JSON.parse(e.data);

    if (msg.type === 'created') {
      document.getElementById('roomCode').textContent = msg.roomId;
    }

    if (msg.type === 'viewer-joined') {
      document.getElementById('hostStatus').textContent = '🟢 В эфире';
      document.getElementById('hostStatus').className = 'status live';
      document.getElementById('hostViewers').textContent = `👥 ${msg.viewersCount} зрителей`;
      
      if (!stream) return;

      // Создаем PeerConnection для нового зрителя
      const viewerId = msg.senderId || Date.now().toString(); // Временный ID
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      peerConnections[viewerId] = pc;

      stream.getTracks().forEach(track => pc.addTrack(track, stream));

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          hostWs.send(JSON.stringify({ type: 'ice', candidate: ev.candidate, targetId: viewerId }));
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      hostWs.send(JSON.stringify({ type: 'offer', sdp: offer, targetId: viewerId }));
      
      // Отправляем инфу об игре
      hostWs.send(JSON.stringify({ type: 'game-update', game: selectedGame }));
    }

    if (msg.type === 'answer') {
      if (peerConnections[msg.senderId]) {
        await peerConnections[msg.senderId].setRemoteDescription(msg.sdp);
      }
    }

    if (msg.type === 'ice') {
      if (peerConnections[msg.senderId]) {
        try { await peerConnections[msg.senderId].addIceCandidate(msg.candidate); } catch(err) {}
      }
    }
  };
}

async function startStream() {
  try {
    // ЗАПРАШИВАЕМ МАКСИМАЛЬНЫЙ FPS
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: 120, max: 144 }, // Если монитор 144гц, будет 144fps
        width: { ideal: 2560 },
        height: { ideal: 1440 },
        cursor: "always"
      },
      audio: true
    });

    document.getElementById('hostVideo').srcObject = stream;
    document.getElementById('startBtn').classList.add('hidden');
    document.getElementById('micBtn').classList.remove('hidden');
    document.getElementById('stopBtn').classList.remove('hidden');

    stream.getVideoTracks()[0].onended = () => stopStream();
    
    // Оповещаем всех, что стрим начался
    hostWs.send(JSON.stringify({ type: 'game-update', game: selectedGame }));
  } catch (err) {
    alert('Ошибка захвата экрана: ' + err.message);
  }
}

function toggleMic() {
  const audioTrack = stream.getAudioTracks()[0];
  if (audioTrack) {
    audioTrack.enabled = !audioTrack.enabled;
    document.getElementById('micBtn').textContent = audioTrack.enabled ? '🎤 Мик ВКЛ' : '🔇 Мик ВЫКЛ';
  }
}

function stopStream() {
  if (stream) stream.getTracks().forEach(t => t.stop());
  Object.values(peerConnections).forEach(pc => pc.close());
  peerConnections = {};
  stream = null;
  
  document.getElementById('hostVideo').srcObject = null;
  document.getElementById('startBtn').classList.remove('hidden');
  document.getElementById('stopBtn').classList.add('hidden');
  document.getElementById('micBtn').classList.add('hidden');
  document.getElementById('hostStatus').textContent = '⏳ Ожидание зрителей...';
  document.getElementById('hostStatus').className = 'status waiting';
  
  hostWs.send(JSON.stringify({ type: 'stream-stopped' }));
}