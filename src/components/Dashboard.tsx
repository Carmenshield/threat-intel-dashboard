
import React, { useState, useEffect } from "react";
import { Responsive, WidthProvider } from "react-grid-layout";
import FeedWidget from "@/components/FeedWidget";
import "react-grid-layout/css/styles.css";
import { toast } from "@/components/ui/sonner";
import { Plus, LayoutGrid, Rows3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import FeedConfigDialog from "@/components/FeedConfigDialog";
import CardView from "@/components/CardView";
import { Toggle } from "@/components/ui/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useFeedConfigs, setFeeds as persistFeeds, normalizeFeedUrl } from "@/services/feedConfigStore";

const ResponsiveGridLayout = WidthProvider(Responsive);

interface DashboardProps {
  className?: string;
}

export const Dashboard: React.FC<DashboardProps> = ({ className }) => {
  // Feeds are shared with the ticker tape through the feed config store.
  const feeds = useFeedConfigs();
  const setFeeds = persistFeeds;
  
  const [feedLoadingStates, setFeedLoadingStates] = useState<Record<number, boolean>>({});
  const [cardLoadedCount, setCardLoadedCount] = useState(0);
  const handleCardProgress = React.useCallback((loaded: number) => setCardLoadedCount(loaded), []);
  const [addFeedOpen, setAddFeedOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"feed" | "card">(
    () => (localStorage.getItem("dashboard-view-mode") as "feed" | "card") || "feed"
  );

  useEffect(() => {
    localStorage.setItem("dashboard-view-mode", viewMode);
  }, [viewMode]);
  
  // Define the initial layout for different screen sizes
  const [layouts, setLayouts] = useState(() => {
    const savedLayouts = localStorage.getItem('dashboard-layouts');
    if (savedLayouts) {
      return JSON.parse(savedLayouts);
    }
    return {
    lg: [
      { i: "feed-0", x: 0, y: 0, w: 4, h: 2, minW: 2, minH: 1 },
      { i: "feed-1", x: 4, y: 0, w: 4, h: 2, minW: 2, minH: 1 },
      { i: "feed-2", x: 8, y: 0, w: 4, h: 2, minW: 2, minH: 1 },
      { i: "feed-3", x: 0, y: 2, w: 4, h: 2, minW: 2, minH: 1 },
      { i: "feed-4", x: 4, y: 2, w: 4, h: 2, minW: 2, minH: 1 },
      { i: "feed-5", x: 8, y: 2, w: 4, h: 2, minW: 2, minH: 1 },
    ],
    md: [
      { i: "feed-0", x: 0, y: 0, w: 3, h: 2, minW: 2, minH: 1 },
      { i: "feed-1", x: 3, y: 0, w: 3, h: 2, minW: 2, minH: 1 },
      { i: "feed-2", x: 6, y: 0, w: 3, h: 2, minW: 2, minH: 1 },
      { i: "feed-3", x: 0, y: 2, w: 3, h: 2, minW: 2, minH: 1 },
      { i: "feed-4", x: 3, y: 2, w: 3, h: 2, minW: 2, minH: 1 },
      { i: "feed-5", x: 6, y: 2, w: 3, h: 2, minW: 2, minH: 1 },
    ],
    sm: [
      { i: "feed-0", x: 0, y: 0, w: 6, h: 2, minW: 3, minH: 1 },
      { i: "feed-1", x: 6, y: 0, w: 6, h: 2, minW: 3, minH: 1 },
      { i: "feed-2", x: 0, y: 2, w: 6, h: 2, minW: 3, minH: 1 },
      { i: "feed-3", x: 6, y: 2, w: 6, h: 2, minW: 3, minH: 1 },
      { i: "feed-4", x: 0, y: 4, w: 6, h: 2, minW: 3, minH: 1 },
      { i: "feed-5", x: 6, y: 4, w: 6, h: 2, minW: 3, minH: 1 },
    ],
    };
  });

  // Drop stale loading entries when feeds are removed so progress stays accurate
  useEffect(() => {
    setFeedLoadingStates(prev => {
      const pruned: Record<number, boolean> = {};
      let changed = false;
      Object.entries(prev).forEach(([key, value]) => {
        if (Number(key) < feeds.length) pruned[Number(key)] = value;
        else changed = true;
      });
      return changed ? pruned : prev;
    });
  }, [feeds.length]);

  // Save layouts to localStorage whenever layouts change
  useEffect(() => {
    localStorage.setItem('dashboard-layouts', JSON.stringify(layouts));
  }, [layouts]);

  // Handle feed configuration changes
  const handleFeedConfigChange = (index: number, config: { feedUrl: string; title: string; description?: string }) => {
    const updatedFeeds = [...feeds];
    updatedFeeds[index] = {
      ...updatedFeeds[index],
      title: config.title,
      url: config.feedUrl,
      description: config.description,
    };
    setFeeds(updatedFeeds);
    toast.success(`Updated ${config.title} feed configuration`);
  };

  // Handle feed deletion
  const handleDeleteFeed = (index: number) => {
    // Create new arrays without the deleted feed
    const updatedFeeds = [...feeds];
    updatedFeeds.splice(index, 1);
    setFeeds(updatedFeeds);

    // Update layouts by removing the corresponding layout items
    const newLayouts = { ...layouts };
    Object.keys(newLayouts).forEach(breakpoint => {
      newLayouts[breakpoint as keyof typeof layouts] = newLayouts[breakpoint as keyof typeof layouts]
        .filter(item => item.i !== `feed-${index}`)
        .map(item => {
          // Renumber the remaining feeds
          const itemIndex = parseInt(item.i.split('-')[1]);
          if (itemIndex > index) {
            return { ...item, i: `feed-${itemIndex - 1}` };
          }
          return item;
        });
    });
    
    setLayouts(newLayouts);
    toast.success("Feed removed");
  };

  // Handle adding a new feed
  const handleAddFeed = (config: { feedUrl: string; title: string; description?: string }): boolean => {
    const normalizedUrl = normalizeFeedUrl(config.feedUrl);
    const isDuplicate = feeds.some(f => normalizeFeedUrl(f.url) === normalizedUrl);
    if (isDuplicate) {
      toast.error("This feed URL already exists");
      return false;
    }

    const newFeedIndex = feeds.length;

    setFeeds([...feeds, {
      title: config.title,
      url: config.feedUrl,
      description: config.description,
      isUserAdded: true
    }]);

    // Find the next available slot in a grid to avoid always dropping in bottom-left.
    const findNextSlot = (items: Array<{ x: number; y: number; w: number; h: number }>, cols: number, w: number, h: number) => {
      const occupied = new Set<string>();
      let maxY = 0;
      items.forEach(it => {
        for (let dx = 0; dx < it.w; dx++) {
          for (let dy = 0; dy < it.h; dy++) {
            occupied.add(`${it.x + dx},${it.y + dy}`);
          }
        }
        maxY = Math.max(maxY, it.y + it.h);
      });
      for (let y = 0; y <= maxY; y++) {
        for (let x = 0; x <= cols - w; x++) {
          let fits = true;
          for (let dx = 0; dx < w && fits; dx++) {
            for (let dy = 0; dy < h && fits; dy++) {
              if (occupied.has(`${x + dx},${y + dy}`)) fits = false;
            }
          }
          if (fits) return { x, y };
        }
      }
      return { x: 0, y: maxY };
    };

    const updatedLayouts = { ...layouts };
    const newLayoutItem = { i: `feed-${newFeedIndex}`, minW: 2, minH: 1 };

    const lgSlot = findNextSlot(updatedLayouts.lg, 12, 4, 2);
    const mdSlot = findNextSlot(updatedLayouts.md, 9, 3, 2);
    const smSlot = findNextSlot(updatedLayouts.sm, 12, 6, 2);

    updatedLayouts.lg = [...updatedLayouts.lg, { ...newLayoutItem, w: 4, h: 2, ...lgSlot }];
    updatedLayouts.md = [...updatedLayouts.md, { ...newLayoutItem, w: 3, h: 2, ...mdSlot }];
    updatedLayouts.sm = [...updatedLayouts.sm, { ...newLayoutItem, w: 6, h: 2, ...smSlot }];

    setLayouts(updatedLayouts);
    setAddFeedOpen(false);
    return true;
  };

  // Handle layout changes and save to localStorage
  const handleLayoutChange = (currentLayout: any, allLayouts: any) => {
    setLayouts(allLayouts);
  };

  const totalCount = feeds.length;
  // Card view reports its own progress; feed view derives it from the widgets.
  const loadedCount =
    viewMode === "card"
      ? cardLoadedCount
      : feeds.filter((_, index) => feedLoadingStates[index] === false).length;
  const isAnyLoading = loadedCount < totalCount;

  return (
    <div className={className}>
      <div className="mb-4 flex justify-between items-center">
        {isAnyLoading && (
          <div className="text-sm text-muted-foreground flex items-center gap-2">
            <div className="animate-pulse w-2 h-2 bg-cyber-highlight rounded-full"></div>
            <span data-testid="feed-progress">Loading feeds: {loadedCount}/{totalCount}</span>
          </div>
        )}
        {!isAnyLoading && totalCount > 0 && (
          <div className="text-sm text-muted-foreground" data-testid="feeds-loaded">
            All feeds loaded ({totalCount})
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Toggle
              pressed={viewMode === "card"}
              onPressedChange={pressed => setViewMode(pressed ? "card" : "feed")}
              aria-label="Toggle card view"
              className="border border-cyber-accent/30 data-[state=on]:bg-cyber-accent/30 data-[state=on]:text-cyber-highlight"
            >
              {viewMode === "card" ? <Rows3 className="w-4 h-4" /> : <LayoutGrid className="w-4 h-4" />}
            </Toggle>
          </TooltipTrigger>
          <TooltipContent>
            {viewMode === "card" ? "Switch to feed view" : "Switch to card view"}
          </TooltipContent>
        </Tooltip>

        <Dialog open={addFeedOpen} onOpenChange={setAddFeedOpen}>
          <DialogTrigger asChild>
            <Button className="bg-cyber-highlight hover:bg-cyber-highlight/90">
              <Plus className="mr-1" /> Add New Feed
            </Button>
          </DialogTrigger>
          <FeedConfigDialog
            key={addFeedOpen ? "open" : "closed"}
            feedUrl=""
            title=""
            description=""
            onSave={handleAddFeed}
          />
        </Dialog>
        </div>
      </div>
      
      {viewMode === "card" ? (
        <CardView
          feeds={feeds.map(f => ({ title: f.title, url: f.url, description: f.description }))}
          onProgress={handleCardProgress}
        />
      ) : (
      ) : (
      <ResponsiveGridLayout
        className="layout"
        layouts={layouts}
        breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }}
        cols={{ lg: 12, md: 9, sm: 12, xs: 6, xxs: 3 }}
        rowHeight={250}
        isDraggable={true}
        isResizable={true}
        margin={[16, 16]}
        containerPadding={[0, 0]}
        draggableHandle=".cursor-move"
        onLayoutChange={handleLayoutChange}
      >
        {feeds.map((feed, index) => (
          <div key={`feed-${index}`} className="grid-item">
            <FeedWidget 
              feedUrl={feed.url} 
              title={feed.title} 
              description={feed.description} 
              limit={10}
              onConfigChange={(config) => handleFeedConfigChange(index, config)}
              onDelete={() => handleDeleteFeed(index)}
              onLoadingChange={(isLoading) => {
                setFeedLoadingStates(prev => {
                  if (prev[index] === isLoading) return prev;
                  return { ...prev, [index]: isLoading };
                });
              }}
            />
          </div>
        ))}
      </ResponsiveGridLayout>
      )}
    </div>
  );
};

export default Dashboard;
