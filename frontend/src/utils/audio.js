/** Per-app mute switch, set from the partner apps' Settings screen */
export const isNotificationSoundMuted = (role) => {
    try { return localStorage.getItem(`notif_sound_muted_${role}`) === '1'; } catch { return false; }
};
export const setNotificationSoundMuted = (role, muted) => {
    try { localStorage.setItem(`notif_sound_muted_${role}`, muted ? '1' : '0'); } catch { /* storage blocked */ }
};

export const playNotificationSound = (role = 'customer') => {
    if (isNotificationSoundMuted(role)) return;
    try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        
        const ctx = new AudioContext();
        const playTone = (freq, startTime, duration, type = 'sine') => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            
            osc.type = type;
            osc.frequency.setValueAtTime(freq, startTime);
            
            gain.gain.setValueAtTime(0, startTime);
            gain.gain.linearRampToValueAtTime(0.3, startTime + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.01, startTime + duration);
            
            osc.connect(gain);
            gain.connect(ctx.destination);
            
            osc.start(startTime);
            osc.stop(startTime + duration);
        };

        const now = ctx.currentTime;
        
        if (role === 'delivery' || role === 'tailor') {
            // Energetic, attention-grabbing triple beep (like a dispatch alert)
            playTone(880.00, now, 0.1, 'square');       // A5
            playTone(1046.50, now + 0.15, 0.1, 'square'); // C6
            playTone(1318.51, now + 0.3, 0.25, 'square'); // E6
        } else {
            // Customer: Soft, gentle pleasant chime
            playTone(880, now, 0.15, 'sine');       // A5
            playTone(1108.73, now + 0.15, 0.3, 'sine'); // C#6
        }
    } catch(e) {
        console.error("Audio API error:", e);
    }
};
