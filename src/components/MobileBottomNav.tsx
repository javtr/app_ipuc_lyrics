import React from 'react';
import { BookOpen, ListMusic, Church } from 'lucide-react';

interface MobileBottomNavProps {
  activeTab: 'catalog' | 'setlists';
  onSelectTab: (tab: 'catalog' | 'setlists') => void;
  onOpenSedeSelector: () => void;
  activeSedeName: string;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenSedeSelector,
  activeSedeName
}) => {
  return (
    <nav className="lg:hidden relative z-30 mt-auto bg-gradient-to-t from-[#0e1012] via-[#0e1012]/95 to-[#0e1012]/85 backdrop-blur-xl border-t border-white/[0.06] safe-bottom">
      <div className="grid grid-cols-3 h-16 max-w-lg mx-auto">
        <button
          onClick={() => onSelectTab('catalog')}
          className={`flex flex-col items-center justify-center gap-1 transition-all duration-150 active:scale-[0.97] ${
            activeTab === 'catalog'
              ? 'text-white font-semibold'
              : 'text-[#b3b3b3] hover:text-white'
          }`}
        >
          <BookOpen className={`w-5 h-5 ${activeTab === 'catalog' ? 'text-[#1ed760]' : ''}`} strokeWidth={activeTab === 'catalog' ? 2.4 : 2} />
          <span className="text-[11px]">Canciones</span>
        </button>

        <button
          onClick={() => onSelectTab('setlists')}
          className={`flex flex-col items-center justify-center gap-1 transition-all duration-150 active:scale-[0.97] ${
            activeTab === 'setlists'
              ? 'text-white font-semibold'
              : 'text-[#b3b3b3] hover:text-white'
          }`}
        >
          <ListMusic className={`w-5 h-5 ${activeTab === 'setlists' ? 'text-[#1ed760]' : ''}`} strokeWidth={activeTab === 'setlists' ? 2.4 : 2} />
          <span className="text-[11px]">Repertorios</span>
        </button>

        <button
          onClick={onOpenSedeSelector}
          className="flex flex-col items-center justify-center gap-1 text-[#b3b3b3] hover:text-white transition-all duration-150 active:scale-[0.97]"
        >
          <Church className="w-5 h-5 text-amber-400" />
          <span className="text-[11px] truncate max-w-[90px]">{activeSedeName}</span>
        </button>
      </div>
    </nav>
  );
};
