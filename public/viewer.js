let viewerWs = null;
let viewerPc = null;

function joinRoom() {
  const code = document.getElementById('joinCode').value.trim().toUpperCase();
  if (code.length !== 6) return showError('Код должен быть 6 символов');

  document.getElementById('choice').classList.add('hidden');
  document.getElementById('viewerView').classList.remove('hidden');

  viewerWs = new WebSocket(getWsUrl());

  viewerWs.onopen = () => {
    viewerWs.send(JSON.stringify({ type: 'join', roomId: code }));
  };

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

      // ИСПОЛЬЗУЕМ STUN ОТ GOOGLE
      viewerPc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' }
        ]
      });

      viewerPc.ontrack = (event) => {
        document.getElementById('viewerVideo').srcObject = event.streams[0];
        document.getElementById('viewerStatus').textContent = '🔴 LIVE';
        document.getElementById('viewerStatus').className = 'status live';
      };

      // Проверка соединения
      viewerPc.onconnectionstatechange = () => {
        if (viewerPc.connectionState === 'connected') {
            document.getElementById('viewerStatus').textContent = '🔴 LIVE (Подключено)';
        } else if (viewerPc.connectionState === 'failed') {
            document.getElementById('viewerStatus').textContent = '❌ Ошибка соединения (Нужен TURN)';
        }
      };

      viewerPc.onicecandidate = (ev) => {
        if (ev.candidate) {
          viewerWs.send(JSON.stringify({ type: 'ice', candidate: ev.candidate }));
        }
      };
    }

    if (msg.type === 'offer') {
      await viewerPc.setRemoteDescription(msg.sdp);
      const answer = await viewerPc.createAnswer();
      await viewerPc.setLocalDescription(answer);
      viewerWs.send(JSON.stringify({ type: 'answer', sdp: answer }));
    }

    if (msg.type === 'ice') {
      try { await viewerPc.addIceCandidate(msg.candidate); } catch(err) { console.log(err); }
    }

    if (msg.type === 'host-left' || msg.type === 'stream-stopped') {
      document.getElementById('viewerStatus').textContent = 'Трансляция остановлена';
      document.getElementById('viewerStatus').className = 'status idle';
      document.getElementById('viewerVideo').srcObject = null;
    }
  };
}

function leaveViewer() {
  if (viewerPc) viewerPc.close();
  if (viewerWs) viewerWs.close();
  document.getElementById('viewerView').classList.add('hidden');
  document.getElementById('choice').classList.remove('hidden');
}