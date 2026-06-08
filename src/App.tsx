import { useState } from 'react';
import { GameMenu } from './components/GameMenu';
import { GameCanvas } from './components/GameCanvas';
import { GameState } from './types';
import { LEVELS } from './levels';
import { ChevronLeft } from 'lucide-react';
import { audio } from './utils/audio';

export default function App() {
  const [gameState, setGameState] = useState<GameState>(GameState.MENU);
  const [currentLevelId, setCurrentLevelId] = useState<number>(1);

  const handleStartGame = (levelId: number) => {
    setCurrentLevelId(levelId);
    setGameState(GameState.PLAYING);
  };

  const handleVictory = () => {
    setGameState(GameState.VICTORY);
  };

  const handleGameOver = () => {
    setGameState(GameState.GAME_OVER);
  };

  const handleNextLevel = () => {
    const nextId = currentLevelId + 1;
    const nextLevelExists = LEVELS.some((lvl) => lvl.id === nextId);
    if (nextLevelExists) {
      setCurrentLevelId(nextId);
      setGameState(GameState.PLAYING);
      audio.playGainArm();
    } else {
      setGameState(GameState.MENU);
    }
  };

  const handleBackToMenu = () => {
    audio.playClick();
    setGameState(GameState.MENU);
  };

  const currentLevel = LEVELS.find((lvl) => lvl.id === currentLevelId) || LEVELS[0];
  const isLastLevel = !LEVELS.some((lvl) => lvl.id === currentLevelId + 1);

  return (
    <div id="app-root" className="w-full h-screen min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans select-none overflow-hidden">
      
      {/* If playing, show a discrete top bar with exit capability */}
      {gameState === GameState.PLAYING && (
        <div id="top-playing-bar" className="absolute top-4 left-4 z-20 pointer-events-auto">
          <button
            id="btn-back-to-menu"
            onClick={handleBackToMenu}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-slate-950/90 hover:bg-slate-900 border border-slate-800 text-slate-300 hover:text-white transition-all text-xs font-mono font-bold cursor-pointer shadow-lg"
          >
            <ChevronLeft className="w-4 h-4" /> В МЕНЮ
          </button>
        </div>
      )}

      {/* Main Orchestration Swapper */}
      {gameState === GameState.MENU ? (
        <GameMenu onStartGame={handleStartGame} levels={LEVELS} />
      ) : (
        <div id="canvas-game-viewport" className="w-full h-full relative grow">
          <GameCanvas
            level={currentLevel}
            onVictory={handleVictory}
            onGameOver={handleGameOver}
            gameState={gameState}
            onNextLevel={handleNextLevel}
            isLastLevel={isLastLevel}
          />
        </div>
      )}
    </div>
  );
}
