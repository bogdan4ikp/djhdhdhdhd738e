import React, { useState } from 'react';
import { Play, Volume2, VolumeX, Sparkles, Zap, Shield, Target, Sliders } from 'lucide-react';
import { audio } from '../utils/audio';
import { ControlMode } from '../types';

interface GameMenuProps {
  onStartGame: (levelId: number) => void;
  levels: Array<{ id: number; name: string }>;
}

export const GameMenu: React.FC<GameMenuProps> = ({ onStartGame, levels }) => {
  const [selectedLevel, setSelectedLevel] = useState<number>(1);
  const [muted, setMuted] = useState(audio.getMuted());
  const [controlMode, setControlMode] = useState<ControlMode>(() => {
    const saved = localStorage.getItem('custom_control_mode_choice');
    return (saved as ControlMode) || ControlMode.DIRECT;
  });

  const handleLevelSelect = (id: number) => {
    setSelectedLevel(id);
    audio.playClick();
  };

  const handleMuteToggle = () => {
    const nextMute = !muted;
    audio.setMute(nextMute);
    setMuted(nextMute);
    if (!nextMute) {
      audio.playClick();
    }
  };

  const handleControlModeChoose = (mode: ControlMode) => {
    localStorage.setItem('custom_control_mode_choice', mode);
    setControlMode(mode);
    audio.playClick();
  };

  const handlePlay = () => {
    audio.playJump();
    onStartGame(selectedLevel);
  };

  return (
    <div id="game-menu-container" className="w-full h-full min-h-screen bg-[#070311] text-slate-100 flex flex-col items-center justify-between p-6 overflow-y-auto">
      
      {/* HEADER RAIL - LOGO, SOUND */}
      <header className="w-full max-w-4xl flex items-center justify-between py-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
            <Sparkles className="w-4 h-4 animate-pulse" />
          </div>
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-emerald-400">СпецЭксперимент 706</span>
        </div>

        <button
          id="btn-menu-mute"
          onClick={handleMuteToggle}
          className="p-3 rounded-2xl bg-slate-900/60 border border-slate-800 hover:bg-slate-800 transition-all text-slate-300 hover:text-white flex items-center gap-2 cursor-pointer text-xs font-mono font-bold shadow-md"
        >
          {muted ? (
            <>
              <VolumeX className="w-4 h-4 text-rose-400" />
              <span>ЗВУК ВЫКЛ</span>
            </>
          ) : (
            <>
              <Volume2 className="w-4 h-4 text-emerald-400" />
              <span>ЗВУК ВКЛ</span>
            </>
          )}
        </button>
      </header>

      {/* CORE HERO BRANDING SECTION */}
      <main className="w-full max-w-4xl flex flex-col items-center text-center my-auto py-8">
        <div id="hero-title" className="relative group flex flex-col items-center">
          {/* Glowing backdrop circle */}
          <div className="absolute -inset-10 bg-emerald-500/10 rounded-full blur-3xl opacity-75 group-hover:opacity-100 transition-duration-500" />
          
          <h1 className="text-5xl md:text-7xl font-sans font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-b from-[#10b981] via-[#22c55e] to-[#047857] drop-shadow-[0_0_30px_rgba(16,185,129,0.25)] select-none uppercase">
            СЛИЗЕНЬ-ЛАБИРИНТ
          </h1>
          <p className="text-xs md:text-sm font-mono text-emerald-400/80 uppercase tracking-[0.25em] font-semibold mt-3">
            ОТРЫВАЙ РУКИ ВРАГАМ • ХВАТАЙ И КИДАЙСЯ
          </p>
        </div>

        {/* LORE CAPTION CARD */}
        <div className="mt-8 p-5 rounded-3xl bg-slate-900/40 border border-slate-800/80 backdrop-blur-sm max-w-xl text-center shadow-lg">
          <p className="text-sm font-sans text-slate-300 leading-relaxed">
            Ты — экспериментальный <b>высокоэластичный желеобразный слизень</b>. Роботы Охраны заперли тебя в квантовом полигоне, но у тебя есть суперсила: 
            настоящая клейкая цепкость. Подкрадывайся к пушкам роботов, хватай их за локтевые манипуляторы, вырывай их с корнем и используй как метательные лезвия!
          </p>
        </div>

        {/* CONTROLS GUIDE PANEL */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-2xl w-full mt-8 text-left">
          <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-xs font-mono font-bold text-slate-100 uppercase tracking-widest">Жест Прыжка (Slingshot)</h4>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Нажми пальцем на Слизь, потяни в противоположную сторону (как рогатку) и отпусти. Она полетит и отскочит от стен.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-orange-500/10 border border-orange-500/20 text-orange-400">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-xs font-mono font-bold text-slate-100 uppercase tracking-widest">Отрыв конечностей</h4>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Подползи к руке робота, чтобы прилипнуть щупальцем. Прыгни в сторону с высокой силой — натяжение разорвёт сустав и оторвёт руку!
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 flex items-start gap-3 md:col-span-2">
            <div className="p-2.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
              <Target className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-xs font-mono font-bold text-slate-100 uppercase tracking-widest">Использование Оружия и Бросок врага</h4>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Оторванная правая или левая клешня сразу засасывается в Слизь. Натяни Слизь и отпусти, чтобы запустить крутящуюся деталь во врагов, нанося огромный урон! Будучи соединённым, ты также можешь швырять самих роботов в стены.
              </p>
            </div>
          </div>
        </div>

        {/* LEVEL SELECT GRID */}
        <div className="mt-8 w-full max-w-sm">
          <h3 className="text-[10px] uppercase tracking-widest font-mono text-slate-400 font-bold mb-3 text-center">Выбери Полигон Лабиринта:</h3>
          <div className="grid grid-cols-3 gap-3">
            {levels.map((lvl) => (
              <button
                id={`btn-level-select-${lvl.id}`}
                key={lvl.id}
                onClick={() => handleLevelSelect(lvl.id)}
                className={`py-3.5 rounded-2xl border font-mono font-bold cursor-pointer transition-all ${
                  selectedLevel === lvl.id
                    ? 'bg-emerald-500 border-emerald-400 text-slate-950 shadow-[0_0_20px_rgba(16,185,129,0.25)]'
                    : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-800'
                }`}
              >
                {lvl.id}
              </button>
            ))}
          </div>
          <div className="text-center text-xs text-slate-400 font-sans mt-3 italic">
            Текущий выбор: <span className="font-bold text-slate-200">"{levels.find(l => l.id === selectedLevel)?.name}"</span>
          </div>
        </div>

        {/* CONTROL CONFIGURATION SELECTION */}
        <div className="mt-8 p-5 rounded-3xl bg-slate-900/60 border border-emerald-500/20 w-full max-w-sm flex flex-col items-center">
          <div className="flex items-center gap-2 mb-3">
            <Sliders className="w-4 h-4 text-emerald-400" />
            <h3 className="text-xs uppercase tracking-wider font-mono text-emerald-300 font-bold">Настройка управления:</h3>
          </div>
          
          <div className="grid grid-cols-2 gap-2 w-full">
            <button
              id="control-mode-direct"
              onClick={() => handleControlModeChoose(ControlMode.DIRECT)}
              className={`py-3 px-2 rounded-xl text-xs font-mono font-bold border transition-all cursor-pointer flex flex-col items-center gap-1 leading-tight ${
                controlMode === ControlMode.DIRECT
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-[0_0_15px_rgba(16,185,129,0.15)]'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-300 hover:border-slate-700'
              }`}
            >
              <span>🎯 ПРЯМОЙ ВЕКТОР</span>
              <span className="text-[9px] opacity-75 font-sans font-normal text-center">(Тяни вперед → ЛЕТИ вперед)</span>
            </button>
            
            <button
              id="control-mode-slingshot"
              onClick={() => handleControlModeChoose(ControlMode.SLINGSHOT)}
              className={`py-3 px-2 rounded-xl text-xs font-mono font-bold border transition-all cursor-pointer flex flex-col items-center gap-1 leading-tight ${
                controlMode === ControlMode.SLINGSHOT
                  ? 'bg-slate-800 border-indigo-500 text-indigo-300 shadow-[0_0_15px_rgba(99,102,241,0.15)]'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-300 hover:border-slate-700'
              }`}
            >
              <span>🏹 РОГАТКА</span>
              <span className="text-[9px] opacity-75 font-sans font-normal text-center">(Тяни назад → ЛЕТИ вперед)</span>
            </button>
          </div>
          <p className="text-[10px] text-slate-400 mt-2.5 text-center leading-normal">
            {controlMode === ControlMode.DIRECT 
              ? 'Режим прямого прыжка: зажми слизь, потяни прямо к цели и отпусти. Слизь полетит ровно по направлению пальца! (Без инверсий)' 
              : 'Классическое натяжение рогатки: зажми слизь, потяни в противоположную сторону запуска.'}
          </p>
        </div>

        {/* START BUTTON */}
        <button
          id="btn-play-run"
          onClick={handlePlay}
          className="mt-10 px-10 py-5 bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 font-sans font-black text-slate-950 uppercase tracking-wider rounded-3xl transition-all duration-300 hover:shadow-[0_0_35px_rgba(16,185,129,0.4)] active:scale-95 cursor-pointer text-lg flex items-center gap-3 w-full max-w-xs justify-center"
        >
          <Play className="fill-slate-950 w-5 h-5 line" /> В БОЙ!
        </button>
      </main>

      {/* FOOTER */}
      <footer className="w-full max-w-4xl py-4 flex items-center justify-center text-center">
        <span className="text-[10px] font-mono text-slate-500">Управление: Жесты Тачскрина / Мышь • Сделано с ИИ на HTML5 Canvas</span>
      </footer>
    </div>
  );
};
