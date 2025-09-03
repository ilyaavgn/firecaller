class SecureCallApp {
    constructor() {
        this.socket = io();
        this.localStream = null;
        this.peerConnection = null;
        this.roomId = null;
        this.isAudioMuted = false;
        this.isVideoMuted = false;
        
        this.initializeElements();
        this.setupEventListeners();
        this.setupSocketListeners();
    }

    initializeElements() {
        // Экраны
        this.welcomeScreen = document.getElementById('welcome-screen');
        this.callScreen = document.getElementById('call-screen');
        
        // Кнопки
        this.createCallBtn = document.getElementById('create-call-btn');
        this.joinCallBtn = document.getElementById('join-call-btn');
        this.copyRoomIdBtn = document.getElementById('copy-room-id');
        this.endCallBtn = document.getElementById('end-call');
        this.muteAudioBtn = document.getElementById('mute-audio');
        this.muteVideoBtn = document.getElementById('mute-video');
        this.switchCameraBtn = document.getElementById('switch-camera');
        
        // Видео элементы
        this.localVideo = document.getElementById('local-video');
        this.remoteVideo = document.getElementById('remote-video');
        this.remoteLoading = document.getElementById('remote-loading');
        
        // Информация
        this.roomIdInput = document.getElementById('room-id-input');
        this.currentRoomId = document.getElementById('current-room-id');
        this.statusIndicator = document.getElementById('status-indicator');
        this.statusText = document.getElementById('status-text');
        
        // Уведомления
        this.notification = document.getElementById('notification');
        this.notificationText = document.getElementById('notification-text');
    }

    setupEventListeners() {
        this.createCallBtn.addEventListener('click', () => this.createRoom());
        this.joinCallBtn.addEventListener('click', () => this.joinRoom());
        this.copyRoomIdBtn.addEventListener('click', () => this.copyRoomId());
        this.endCallBtn.addEventListener('click', () => this.endCall());
        this.muteAudioBtn.addEventListener('click', () => this.toggleAudio());
        this.muteVideoBtn.addEventListener('click', () => this.toggleVideo());
        this.switchCameraBtn.addEventListener('click', () => this.switchCamera());
        
        this.roomIdInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.joinRoom();
        });
    }

    setupSocketListeners() {
        this.socket.on('user-connected', (userId) => {
            this.showNotification('Кто-то присоединяется...');
            this.createPeerConnection();
        });

        this.socket.on('offer', async (data) => {
            if (this.peerConnection) {
                await this.peerConnection.setRemoteDescription(data.offer);
                const answer = await this.peerConnection.createAnswer();
                await this.peerConnection.setLocalDescription(answer);
                this.socket.emit('answer', { 
                    answer: answer, 
                    room: this.roomId 
                });
            }
        });

        this.socket.on('answer', async (data) => {
            if (this.peerConnection) {
                await this.peerConnection.setRemoteDescription(data.answer);
            }
        });

        this.socket.on('ice-candidate', async (data) => {
            if (this.peerConnection) {
                await this.peerConnection.addIceCandidate(data.candidate);
            }
        });

        this.socket.on('user-disconnected', () => {
            this.showNotification('Собеседник отключился');
            this.remoteLoading.style.display = 'block';
            this.remoteVideo.srcObject = null;
        });
    }

    async createRoom() {
        this.roomId = Math.random().toString(36).substring(2, 10).toUpperCase();
        await this.initializeMedia();
        this.showCallScreen();
        this.socket.emit('join-room', this.roomId);
    }

    async joinRoom() {
        this.roomId = this.roomIdInput.value.trim();
        if (!this.roomId) {
            this.showNotification('Введите ID комнаты');
            return;
        }
        
        await this.initializeMedia();
        this.showCallScreen();
        this.socket.emit('join-room', this.roomId);
        this.createPeerConnection();
    }

    async initializeMedia() {
        try {
            this.localStream = await navigator.mediaDevices.getUserMedia({
                video: true,
                audio: true
            });
            
            this.localVideo.srcObject = this.localStream;
            this.updateConnectionStatus('Подключение к комнате...');
            
        } catch (error) {
            console.error('Error accessing media devices:', error);
            this.showNotification('Ошибка доступа к камере/микрофону');
        }
    }

    createPeerConnection() {
        const configuration = {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' }
            ]
        };

        this.peerConnection = new RTCPeerConnection(configuration);

        // Добавляем локальный поток
        this.localStream.getTracks().forEach(track => {
            this.peerConnection.addTrack(track, this.localStream);
        });

        // Обработка удаленного потока
        this.peerConnection.ontrack = (event) => {
            this.remoteVideo.srcObject = event.streams[0];
            this.remoteLoading.style.display = 'none';
            this.updateConnectionStatus('Подключено', true);
        };

        // Обмен ICE-кандидатами
        this.peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                this.socket.emit('ice-candidate', {
                    candidate: event.candidate,
                    room: this.roomId
                });
            }
        };

        this.peerConnection.onconnectionstatechange = () => {
            this.updateConnectionStatus(this.peerConnection.connectionState);
        };
    }

    showCallScreen() {
        this.welcomeScreen.classList.remove('active');
        this.callScreen.classList.add('active');
        this.currentRoomId.textContent = this.roomId;
    }

    async endCall() {
        if (this.localStream) {
            this.localStream.getTracks().forEach(track => track.stop());
        }
        
        if (this.peerConnection) {
            this.peerConnection.close();
        }
        
        this.socket.disconnect();
        this.socket.connect();
        
        this.callScreen.classList.remove('active');
        this.welcomeScreen.classList.add('active');
        this.remoteLoading.style.display = 'block';
        this.remoteVideo.srcObject = null;
        
        this.showNotification('Звонок завершен');
    }

    toggleAudio() {
        if (this.localStream) {
            const audioTrack = this.localStream.getAudioTracks()[0];
            if (audioTrack) {
                audioTrack.enabled = !audioTrack.enabled;
                this.isAudioMuted = !audioTrack.enabled;
                this.muteAudioBtn.innerHTML = this.isAudioMuted ? 
                    '<i class="fas fa-microphone-slash"></i>' : 
                    '<i class="fas fa-microphone"></i>';
            }
        }
    }

    toggleVideo() {
        if (this.localStream) {
            const videoTrack = this.localStream.getVideoTracks()[0];
            if (videoTrack) {
                videoTrack.enabled = !videoTrack.enabled;
                this.isVideoMuted = !videoTrack.enabled;
                this.muteVideoBtn.innerHTML = this.isVideoMuted ? 
                    '<i class="fas fa-video-slash"></i>' : 
                    '<i class="fas fa-video"></i>';
            }
        }
    }

    async switchCamera() {
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const videoDevices = devices.filter(device => device.kind === 'videoinput');
            
            if (videoDevices.length > 1) {
                const currentDeviceId = this.localStream.getVideoTracks()[0].getSettings().deviceId;
                const newDeviceId = videoDevices.find(device => device.deviceId !== currentDeviceId)?.deviceId;
                
                if (newDeviceId) {
                    const newStream = await navigator.mediaDevices.getUserMedia({
                        video: { deviceId: { exact: newDeviceId } },
                        audio: true
                    });
                    
                    // Заменяем видеотрек
                    const videoTrack = newStream.getVideoTracks()[0];
                    const sender = this.peerConnection.getSenders().find(s => 
                        s.track.kind === 'video'
                    );
                    
                    if (sender) {
                        await sender.replaceTrack(videoTrack);
                    }
                    
                    // Обновляем локальное видео
                    this.localStream.getVideoTracks().forEach(track => track.stop());
                    this.localStream.removeTrack(this.localStream.getVideoTracks()[0]);
                    this.localStream.addTrack(videoTrack);
                    this.localVideo.srcObject = this.localStream;
                }
            }
        } catch (error) {
            console.error('Error switching camera:', error);
        }
    }

    copyRoomId() {
        navigator.clipboard.writeText(this.roomId).then(() => {
            this.showNotification('ID комнаты скопирован!');
        });
    }

    updateConnectionStatus(status, isConnected = false) {
        this.statusText.textContent = status;
        this.statusIndicator.className = isConnected ? 
            'fas fa-circle connected' : 'fas fa-circle';
    }

    showNotification(message) {
        this.notificationText.textContent = message;
        this.notification.classList.remove('hidden');
        this.notification.classList.add('show');
        
        setTimeout(() => {
            this.notification.classList.remove('show');
            setTimeout(() => this.notification.classList.add('hidden'), 300);
        }, 3000);
    }
}

// Инициализация приложения когда страница загружена
document.addEventListener('DOMContentLoaded', () => {
    new SecureCallApp();
});