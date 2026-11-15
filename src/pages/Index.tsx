
import React from "react";
import Dashboard from "@/components/Dashboard";
import SearchBar from "@/components/SearchBar";
import TickerTape from "@/components/TickerTape";
import Watchlist from "@/components/Watchlist";
import ThreatIntelPanels from "@/components/ThreatIntelPanels";

const Index = () => {
  const [searchQuery, setSearchQuery] = React.useState<string>("");
  const watchlistRef = React.useRef<{ updateCounts: () => void }>(null);

  const handleWatchlistKeywordClick = (keyword: string) => {
    setSearchQuery(keyword);
  };

  const handleTickerTapeLoadComplete = () => {
    // Trigger watchlist count update after ticker tape loads
    watchlistRef.current?.updateCounts();
  };
  return (
    <div className="min-h-screen bg-cyber-background text-white">
        <header className="py-4 px-6 border-b border-gray-800 bg-cyber-card">
          <div className="container mx-auto">
            <div className="flex justify-between items-center">
              <div>
                <h1 className="text-2xl font-bold text-cyber-highlight">
                  Cyber Threat Intelligence Dashboard
                </h1>
                <p className="text-sm text-gray-400">
                  Latest news and updates from cybersecurity sources
                </p>
              </div>
            </div>
            
            <div className="mt-4">
              <SearchBar 
                searchQuery={searchQuery}
                onSearchQueryChange={setSearchQuery}
              />
            </div>
          </div>
        </header>
        
        <div className="w-full px-4 py-4">
          <Watchlist ref={watchlistRef} onKeywordClick={handleWatchlistKeywordClick} />
        </div>
        
        <TickerTape onLoadComplete={handleTickerTapeLoadComplete} />
        
        <main className="w-full py-6 px-4">
          <ThreatIntelPanels />
          <Dashboard />
        </main>
        
        <footer className="py-4 px-6 border-t border-gray-800 bg-cyber-card">
          <div className="container mx-auto text-center text-sm text-gray-500">
            <p>
              Cyber Threat Intelligence Dashboard © {new Date().getFullYear()}
            </p>
          </div>
        </footer>
      </div>
  );
};

export default Index;
