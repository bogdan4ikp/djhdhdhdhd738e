import React, { useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { audio } from '../utils/audio';

interface SoundToggleProps {
  className?: string;
}

export const SoundToggle: React.FC<SoundToggleProps> = ({ className = '' }) => {
  const [muted, setMuted] = useState(audio.getMuted());

  const handleToggle = () => {
    const nextState = !muted;
    audio.setMute(nextState);
    setMuted(nextState);
    
    // Play a test sound when unmuting
    if (!nextState) {
      audio.playClick();
    }
  };

  return (
    <button
      id="btn-sound-toggle"
      onClick={handleToggle}
      className={`p-3 rounded-full bg-slate-900/80 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500 hover:text-slate-950 transition-all duration-200 shadow-[0_0_15px_rgba(16,185,129,0.15)] flex items-center justify-center cursor-pointer ${className}`}
      title={muted ? 'Включить звук' : 'Выключить звук'}
    >
      {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
    </button>
  );
};
