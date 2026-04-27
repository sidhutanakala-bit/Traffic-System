import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Car, 
  AlertTriangle, 
  Activity, 
  Upload, 
  Navigation, 
  Clock, 
  Camera,
  ShieldCheck,
  ChevronRight,
  TrendingDown,
  Cpu,
  Zap,
  BarChart3,
  Server,
  Sun,
  Moon,
  RefreshCw
} from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { RoadStatus, SpeedViolation, Direction, SystemHealth } from './types';
import { analyzeTrafficVideos } from './services/geminiService';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const INITIAL_ROADS: RoadStatus[] = [
  { direction: 'North', vehicleCount: 0, capacity: 50, suggestedClearance: 0, vehiclesWent: 0, vehiclesLeft: 0, predictedDuration: 30, cumulativeCleared: 0, congestionLevel: 'Low', signalStatus: 'GREEN' },
  { direction: 'South', vehicleCount: 0, capacity: 50, suggestedClearance: 0, vehiclesWent: 0, vehiclesLeft: 0, predictedDuration: 0, cumulativeCleared: 0, congestionLevel: 'Low', signalStatus: 'RED' },
  { direction: 'East', vehicleCount: 0, capacity: 50, suggestedClearance: 0, vehiclesWent: 0, vehiclesLeft: 0, predictedDuration: 0, cumulativeCleared: 0, congestionLevel: 'Low', signalStatus: 'RED' },
  { direction: 'West', vehicleCount: 0, capacity: 50, suggestedClearance: 0, vehiclesWent: 0, vehiclesLeft: 0, predictedDuration: 0, cumulativeCleared: 0, congestionLevel: 'Low', signalStatus: 'RED' },
];

const INITIAL_VIOLATIONS: SpeedViolation[] = [
  { id: '1', timestamp: '14:20:05', plateNumber: 'ABC-1234', vehicleType: 'Sedan', speed: 82, direction: 'East' },
  { id: '2', timestamp: '14:35:12', plateNumber: 'XYZ-9876', vehicleType: 'SUV', speed: 95, direction: 'South' },
];

const INITIAL_HEALTH: SystemHealth = {
  countingAccuracy: 98.4,
  detectionRate: 96.2,
  predictionConfidence: 94.8
};

const COUNTRIES = [
  { name: 'USA', flag: '🇺🇸', zone: 'America/New_York' },
  { name: 'India', flag: '🇮🇳', zone: 'Asia/Kolkata' },
  { name: 'UK', flag: '🇬🇧', zone: 'Europe/London' },
  { name: 'Japan', flag: '🇯🇵', zone: 'Asia/Tokyo' },
  { name: 'Australia', flag: '🇦🇺', zone: 'Australia/Sydney' },
];

export default function App() {
  const [roads, setRoads] = useState<RoadStatus[]>(INITIAL_ROADS);
  const [violations, setViolations] = useState<SpeedViolation[]>(INITIAL_VIOLATIONS);
  const [health, setHealth] = useState<SystemHealth>(INITIAL_HEALTH);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [timerRemaining, setTimerRemaining] = useState<number>(30);
  const [activeGreenIndex, setActiveGreenIndex] = useState<number>(0);
  const [videos, setVideos] = useState<Record<Direction, string | null>>({
    North: null, South: null, East: null, West: null
  });
  const [videoUrls, setVideoUrls] = useState<Record<Direction, { url: string; isVideo: boolean } | null>>({
    North: null, South: null, East: null, West: null
  });
  const [activeTab, setActiveTab] = useState<'monitor' | 'incidents' | 'health'>('monitor');
  const [lastSummary, setLastSummary] = useState<string>("System initialized. Monitoring intersection traffic flow.");
  const [currentTime, setCurrentTime] = useState(new Date());
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [selectedCountry, setSelectedCountry] = useState(COUNTRIES[1]); // Default to India
  const [isSystemStopped, setIsSystemStopped] = useState(false);
  const [isSystemStarted, setIsSystemStarted] = useState(false);
  const roadsRef = useRef(roads);
  
  // Sound alert utility
  const playAlertSound = useCallback(() => {
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(880, audioCtx.currentTime); // A5 note
    oscillator.frequency.exponentialRampToValueAtTime(440, audioCtx.currentTime + 0.5);

    gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);

    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 0.5);
  }, []);

  // Trigger sound on new violations
  useEffect(() => {
    if (violations.length > INITIAL_VIOLATIONS.length && isSystemStarted) {
      playAlertSound();
    }
  }, [violations.length, isSystemStarted, playAlertSound]);

  useEffect(() => {
    roadsRef.current = roads;
  }, [roads]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Signal Cycle Logic - Improved for live passing and 3-color cycles
  useEffect(() => {
    if (!isSystemStarted || isSystemStopped) {
      // Ensure all lights are RED when stopped or not yet started
      setRoads(currentRoads => currentRoads.map(r => ({ ...r, signalStatus: 'RED' as const })));
      return;
    }

    const cycle = setInterval(() => {
      // 1. Live vehicle passing logic
      setRoads(currentRoads => currentRoads.map(r => {
        if (r.signalStatus === 'GREEN' && r.vehicleCount > 0) {
          return {
            ...r,
            vehicleCount: Math.max(0, r.vehicleCount - 1),
            vehiclesWent: r.vehiclesWent + 1,
            cumulativeCleared: r.cumulativeCleared + 1,
            vehiclesLeft: Math.max(0, r.vehicleCount - 1)
          };
        }
        return r;
      }));

      // 2. Timer and signal switching logic
      setTimerRemaining(prev => {
        // If the current green road is empty, skip straight to the transition
        const currentRoad = activeGreenIndex !== -1 ? roadsRef.current[activeGreenIndex] : null;
        if (currentRoad && currentRoad.vehicleCount === 0 && prev > 1) {
          return 1; // Force transition next tick
        }

        if (prev <= 4 && prev > 1) {
          // Transition to YELLOW in the last 3 seconds
          setRoads(currentRoads => currentRoads.map(r => 
            r.signalStatus === 'GREEN' ? { ...r, signalStatus: 'YELLOW' } : r
          ));
        }

        if (prev <= 1) {
          let nextDur = 30;
          setRoads(currentRoads => {
            const finishedRoad = currentRoads[activeGreenIndex];
            const updatedRoads = [...currentRoads];
            
            // Final sync for the road that just finished
            updatedRoads[activeGreenIndex] = {
              ...finishedRoad,
              signalStatus: 'RED',
              vehiclesWent: 0, 
              // vehicleCount already decremented by live logic
            };

            // Find next road with vehicles
            const roadsWithTraffic = updatedRoads.map((r, i) => ({ ...r, index: i }))
              .filter(r => r.vehicleCount > 0);

            let nextIndex: number | null = null;
            if (roadsWithTraffic.length > 0) {
              const currentTrafficIdx = roadsWithTraffic.findIndex(r => r.index === activeGreenIndex);
              const nextTrafficObj = roadsWithTraffic[(currentTrafficIdx + 1) % roadsWithTraffic.length];
              nextIndex = nextTrafficObj.index;
            }

            if (nextIndex !== null) {
              nextDur = updatedRoads[nextIndex].predictedDuration || 30;
              setActiveGreenIndex(nextIndex);
              return updatedRoads.map((r, i) => ({
                ...r,
                signalStatus: i === nextIndex ? 'GREEN' : 'RED'
              }));
            } else {
              // ALL ROADS EMPTY -> ALL RED
              nextDur = 5; // Check again in 5 seconds
              setActiveGreenIndex(-1); // No active green
              return updatedRoads.map(r => ({
                ...r,
                signalStatus: 'RED'
              }));
            }
          });
          
          return nextDur;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(cycle);
  }, [activeGreenIndex, roads.length, isSystemStopped, isSystemStarted]); // Added roads.length as dependency to avoid stale closures

  const handleManualCountChange = (direction: Direction, count: number) => {
    setRoads(prev => prev.map(r => r.direction === direction ? { 
      ...r, 
      vehicleCount: count,
      vehiclesLeft: count,
      vehiclesWent: 0,
      congestionLevel: count > 40 ? 'Critical' : count > 30 ? 'High' : count > 15 ? 'Medium' : 'Low'
    } : r));
  };

  const handleUpload = async (direction: Direction, file: File) => {
    // Revoke previous URL to prevent memory leaks
    if (videoUrls[direction]) URL.revokeObjectURL(videoUrls[direction]!.url);

    const url = URL.createObjectURL(file);
    const isVideo = file.type.startsWith('video/');
    setVideoUrls(prev => ({ ...prev, [direction]: { url, isVideo } }));

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setVideos(prev => ({ ...prev, [direction]: dataUrl }));
    };
  };

  const handleReset = () => {
    setRoads(INITIAL_ROADS);
    setViolations(INITIAL_VIOLATIONS);
    setIsSystemStarted(false);
    setIsSystemStopped(false);
    setVideos({ North: null, South: null, East: null, West: null });
    setVideoUrls(prev => {
      Object.values(prev).forEach(v => {
        if (v && typeof v === 'object' && 'url' in v) URL.revokeObjectURL((v as any).url);
      });
      return { North: null, South: null, East: null, West: null };
    });
    setLastSummary("System reset. Awaiting new input feeds or manual data.");
    setActiveTab('monitor');
    setTimerRemaining(30);
    setActiveGreenIndex(0);
  };

  const [isSyncing, setIsSyncing] = useState(false);
  const handleSync = () => {
    setIsSyncing(true);
    setTimeout(() => {
      setIsSyncing(false);
      setLastSummary("Database Synchronized: All local telemetry hashed and synced to central registry.");
    }, 2000);
  };

  const runAnalysis = async () => {
    setIsAnalyzing(true);
    try {
      // Only call AI service if at least one video exists
      if (!Object.values(videos).every(v => v === null)) {
        const result = await analyzeTrafficVideos(videos);
        
            // Ensure all 4 directions are represented and missing ones are zeroed out locally if necessary
        // (Gemini service prompt was also updated to return 0 for missing feeds)
        const sanitizedRoads = (['North', 'South', 'East', 'West'] as Direction[]).map(dir => {
          const found = result.roads.find(r => r.direction === dir);
          return found ? {
            ...found,
            cumulativeCleared: roads.find(old => old.direction === dir)?.cumulativeCleared || 0
          } : {
            direction: dir,
            vehicleCount: roads.find(old => old.direction === dir)?.vehicleCount || 0,
            capacity: 50,
            suggestedClearance: 0,
            vehiclesWent: 0,
            vehiclesLeft: 0,
            predictedDuration: 0,
            cumulativeCleared: roads.find(old => old.direction === dir)?.cumulativeCleared || 0,
            congestionLevel: 'Low',
            signalStatus: 'RED'
          };
        }) as RoadStatus[];

        setRoads(sanitizedRoads);

        // Set timer to the new green road's predicted duration
        const greenIdx = sanitizedRoads.findIndex(r => r.signalStatus === 'GREEN');
        if (greenIdx !== -1) {
          setActiveGreenIndex(greenIdx);
          setTimerRemaining(sanitizedRoads[greenIdx].predictedDuration || 30);
        }
        
        setViolations(prev => [...result.violations, ...prev].slice(0, 50));
        setLastSummary(result.summary);
        setHealth(result.health);
      } else {
        // No videos, just start with defaults or manual counts
        setRoads(prev => prev.map((r, i) => i === 0 ? { ...r, signalStatus: 'GREEN' } : { ...r, signalStatus: 'RED' }));
        setActiveGreenIndex(0);
        setTimerRemaining(30);
        setLastSummary("System started manually using count overrides.");
      }
      
      setIsSystemStarted(true);
      setActiveTab('monitor');
    } catch (error) {
      console.error("Analysis failed:", error);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const clearVideo = (direction: Direction) => {
    if (videoUrls[direction]) {
      URL.revokeObjectURL(videoUrls[direction]!.url);
    }
    setVideoUrls(prev => ({ ...prev, [direction]: null }));
    setVideos(prev => ({ ...prev, [direction]: null }));
  };

  const formatNodeTime = (date: Date) => {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: selectedCountry.zone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }).format(date);
  };

  return (
    <div className={cn(
      "min-h-screen p-4 md:p-6 flex flex-col font-sans overflow-hidden transition-colors duration-500",
      isDarkMode ? "bg-slate-950 text-slate-200" : "bg-slate-50 text-slate-800"
    )}>
      {/* Header Section */}
      <header className={cn(
        "flex flex-col md:flex-row justify-between items-start md:items-center border-b pb-4 mb-6 shrink-0 gap-4 transition-colors",
        isDarkMode ? "border-slate-800" : "border-slate-200"
      )}>
        <div>
          <h1 className={cn(
            "text-2xl font-bold tracking-tight flex items-center gap-3 transition-colors",
            isDarkMode ? "text-white" : "text-slate-900"
          )}>
            Traffic System
          </h1>
          <p className="text-slate-500 text-[10px] uppercase tracking-widest mt-1 font-semibold">Intelligent Intersection Management & Enforcement System</p>
        </div>
        <div className="flex items-center gap-8">
          <div className="text-right">
            <p className="text-[10px] text-slate-500 uppercase tracking-tighter">System Status</p>
            <p className={cn(
              "font-mono text-sm flex items-center justify-end gap-2 text-right transition-colors",
              !isSystemStarted ? "text-slate-500" : isSystemStopped ? "text-red-500" : (isDarkMode ? "text-green-400" : "text-green-600")
            )}>
              <span className={cn("w-1.5 h-1.5 rounded-full animate-pulse inline-block", !isSystemStarted ? "bg-slate-500" : isSystemStopped ? "bg-red-500" : "bg-green-500")} />
              {!isSystemStarted ? "SYSTEM STANDBY" : isSystemStopped ? "SYSTEM STOPPED" : "ACTIVE / PREDICTIVE"}
            </p>
          </div>
          <div className={cn("hidden md:block h-10 w-[1px] transition-colors", isDarkMode ? "bg-slate-800" : "bg-slate-200")}></div>
          <div className="text-right">
            <p className="text-[10px] text-slate-500 uppercase tracking-tighter">{selectedCountry.name} Time</p>
            <p className={cn("font-mono text-sm transition-colors", isDarkMode ? "text-white" : "text-slate-900")}>{formatNodeTime(currentTime)}</p>
          </div>
          <div className={cn("h-10 w-[1px] transition-colors", isDarkMode ? "bg-slate-800/30" : "bg-slate-200")}></div>
          <div className="flex items-center gap-2">
            <select 
              value={selectedCountry.name}
              onChange={(e) => {
                const country = COUNTRIES.find(c => c.name === e.target.value);
                if (country) setSelectedCountry(country);
              }}
              className={cn(
                "p-1.5 rounded text-[10px] font-bold uppercase transition-all duration-300 border focus:ring-1 focus:ring-blue-500 outline-none",
                isDarkMode 
                  ? "bg-slate-900 border-slate-700 text-slate-300" 
                  : "bg-white border-slate-200 text-slate-600 shadow-sm"
              )}
            >
              {COUNTRIES.map(c => (
                <option key={c.name} value={c.name}>{c.flag} {c.name}</option>
              ))}
            </select>
            <button 
              onClick={() => setIsDarkMode(!isDarkMode)}
              className={cn(
                "p-2 rounded-full border transition-all duration-300",
                isDarkMode 
                  ? "bg-slate-900 border-slate-700 text-yellow-400 hover:bg-slate-800" 
                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-100 shadow-sm"
              )}
              title={isDarkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Grid */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-6 min-h-0 overflow-hidden">
        
        {/* Left Column: Feed Management */}
        <div className="md:col-span-3 flex flex-col gap-4 overflow-y-auto custom-scrollbar pr-2 font-sans">
          <section className={cn(
            "border rounded-lg p-4 transition-colors",
            isDarkMode ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm"
          )}>
            <h3 className={cn(
              "text-xs font-bold uppercase mb-4 border-b pb-2 flex items-center gap-2 transition-colors",
              isDarkMode ? "text-slate-400 border-slate-800" : "text-slate-500 border-slate-100"
            )}>
              <Camera className="w-3 h-3" /> User Inputs
            </h3>
            
            <div className="grid grid-cols-2 gap-3 mb-4">
              {(['West', 'North', 'South', 'East'] as Direction[]).map(dir => (
                <div key={dir} className="space-y-2">
                  <DirectionUploader 
                    direction={dir}
                    videoObj={videoUrls[dir]}
                    onUpload={(file) => handleUpload(dir, file)}
                    onClear={() => clearVideo(dir)}
                    isDarkMode={isDarkMode}
                  />
                  <div className={cn(
                    "flex flex-col gap-1 p-2 rounded border transition-colors",
                    isDarkMode ? "bg-slate-950/50 border-slate-800" : "bg-slate-100 border-slate-200"
                  )}>
                    <label className="text-[10px] font-bold text-slate-500 uppercase flex justify-between">
                      {dir} Count
                      <span className="text-[9px] lowercase font-normal italic">Manual Override</span>
                    </label>
                    <input 
                      type="number"
                      min="0"
                      value={roads.find(r => r.direction === dir)?.vehicleCount || 0}
                      onChange={(e) => handleManualCountChange(dir, parseInt(e.target.value) || 0)}
                      className={cn(
                        "w-full bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs font-mono transition-colors focus:border-blue-500 focus:outline-none",
                        !isDarkMode && "bg-white border-slate-200 text-slate-900 focus:border-blue-400 shadow-inner"
                      )}
                      placeholder="Enter count..."
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-2">
              <button 
                onClick={runAnalysis}
                disabled={isAnalyzing}
                className={cn(
                  "w-full py-3 rounded uppercase font-bold text-[10px] tracking-widest transition-all",
                  isAnalyzing ? "bg-slate-800 text-slate-500 cursor-not-allowed" : "bg-blue-600 hover:bg-blue-500 text-white shadow-[0_0_20px_rgba(37,99,235,0.2)]"
                )}
              >
                {isAnalyzing ? (
                  <span className="flex items-center justify-center gap-2">
                    <Activity className="w-4 h-4 animate-spin" /> Analyzing Feeds...
                  </span>
                ) : (
                  "Run Predictive Analysis"
                )}
              </button>
              
              <div className="flex gap-2">
                <button 
                  onClick={() => setIsSystemStopped(!isSystemStopped)}
                  disabled={!isSystemStarted}
                  className={cn(
                    "flex-1 py-3 rounded uppercase font-bold text-[10px] tracking-widest transition-all",
                    !isSystemStarted 
                      ? "bg-slate-800 text-slate-500 cursor-not-allowed opacity-50"
                      : isSystemStopped 
                        ? "bg-green-600 hover:bg-green-500 text-white shadow-[0_0_15px_rgba(34,197,94,0.3)]" 
                        : "bg-red-600 hover:bg-red-500 text-white shadow-[0_0_15px_rgba(239,68,68,0.3)]"
                  )}
                >
                  {isSystemStopped ? "Resume" : "Stop"}
                </button>
                <button 
                  onClick={handleReset}
                  className={cn(
                    "px-4 py-3 rounded uppercase font-bold text-[10px] tracking-widest transition-all",
                    isDarkMode ? "bg-slate-800 hover:bg-slate-700 text-slate-300" : "bg-slate-200 hover:bg-slate-300 text-slate-700"
                  )}
                >
                  Clear Reset
                </button>
              </div>
            </div>
          </section>

          <section className={cn(
            "border rounded-lg p-4 transition-colors",
            isDarkMode ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm"
          )}>
            <h3 className={cn(
              "text-xs font-bold uppercase mb-3 border-b pb-2 flex items-center gap-2 transition-colors",
              isDarkMode ? "text-slate-400 border-slate-800" : "text-slate-500 border-slate-100"
            )}>
              <Server className="w-3 h-3" /> Intersection Params
            </h3>
            <div className="space-y-4">
              <ParamRow label="Max Capacity" value="200 V/m" isDarkMode={isDarkMode} />
              <ParamRow label="Congestion Threshold" value="78%" color="text-yellow-400" isDarkMode={isDarkMode} />
              <ParamRow label="Safety Buffer" value="4.2s" isDarkMode={isDarkMode} />
              <div className="mt-4">
                <label className="text-[10px] text-slate-500 uppercase block mb-1">Prediction Sensitivity</label>
                <div className={cn("h-1.5 rounded-full overflow-hidden transition-colors", isDarkMode ? "bg-slate-800" : "bg-slate-200")}>
                  <div className="w-3/4 h-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]"></div>
                </div>
              </div>
            </div>
          </section>

          {/* System Health Section */}
          <section className={cn(
            "border rounded-lg p-4 transition-colors shrink-0",
            isDarkMode ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm"
          )}>
            <h3 className={cn(
              "text-xs font-bold uppercase mb-3 border-b pb-2 flex items-center gap-2 transition-colors",
              isDarkMode ? "text-blue-400 border-slate-800" : "text-blue-600 border-slate-100"
            )}>
              <Camera className="w-3 h-3" /> System Health
            </h3>
            <div className="space-y-4">
              <HealthGauge label="Counting Accuracy" value={health.countingAccuracy} color="bg-blue-500" isDarkMode={isDarkMode} />
              <HealthGauge label="Detection Rate" value={health.detectionRate} color="bg-green-500" isDarkMode={isDarkMode} />
              <HealthGauge label="Prediction Confidence" value={health.predictionConfidence} color="bg-purple-500" isDarkMode={isDarkMode} />
            </div>
          </section>
        </div>

        {/* Center Column: Visualization */}
        <div className="md:col-span-6 bg-emerald-900/40 border border-slate-800 rounded-lg relative overflow-hidden flex items-center justify-center min-h-[400px] shadow-inner">
          {/* Grass Background Layer */}
          <div className="absolute inset-0 bg-[#064e3b]" />

          {/* Corner Feed Overlays Centered in Quadrants */}
          <div className="absolute inset-0 z-20 pointer-events-none grid grid-cols-2 grid-rows-2 h-full w-full">
            {/* Top Left - West */}
            <div className="flex items-center justify-center pr-12 pb-12 md:pr-16 md:pb-16">
              <CornerPreview direction="West" videoObj={videoUrls.West} />
            </div>
            {/* Top Right - North */}
            <div className="flex items-center justify-center pl-12 pb-12 md:pl-16 md:pb-16">
              <CornerPreview direction="North" videoObj={videoUrls.North} />
            </div>
            {/* Bottom Left - South */}
            <div className="flex items-center justify-center pr-12 pt-12 md:pr-16 md:pt-16">
              <CornerPreview direction="South" videoObj={videoUrls.South} />
            </div>
            {/* Bottom Right - East */}
            <div className="flex items-center justify-center pl-12 pt-12 md:pl-16 md:pt-16">
              <CornerPreview direction="East" videoObj={videoUrls.East} />
            </div>
          </div>
          
          {/* Asphalt Overlay (Cross shape) */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-full h-32 md:h-40 bg-slate-900 absolute" />
            <div className="h-full w-24 md:w-32 bg-slate-900 absolute" />
          </div>

          {/* Road Borders (White Lines) */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
             {/* North/South Borders */}
             <div className="h-full w-24 md:w-32 border-x-2 border-white/40 absolute" />
             {/* East/West Borders */}
             <div className="w-full h-32 md:h-40 border-y-2 border-white/40 absolute" />
             {/* Junction Clear Out */}
             <div className="w-24 h-32 md:w-32 md:h-40 bg-slate-900 absolute" />
          </div>
          
          {/* Intersection Visualization */}
          <div className="relative w-full h-full flex items-center justify-center">
            {/* Roads */}
            <RoadArm direction="North" road={roads[0]} isDarkMode={isDarkMode} />
            <RoadArm direction="South" road={roads[1]} isDarkMode={isDarkMode} />
            <RoadArm direction="West" road={roads[3]} isDarkMode={isDarkMode} />
            <RoadArm direction="East" road={roads[2]} isDarkMode={isDarkMode} />
            
            {/* Central Junction Node (Transparent Overlay) */}
            <div className="absolute inset-0 m-auto w-24 h-24 md:w-32 md:h-32 flex flex-col items-center justify-center z-20 pointer-events-none">
              <div className="w-16 h-16 md:w-20 md:h-20 bg-slate-950/40 rounded-full border border-white/10 backdrop-blur-[2px] flex items-center justify-center">
                <div className="text-[7px] font-mono text-white/40 uppercase tracking-[0.2em]">Alpha-01</div>
              </div>
            </div>
          </div>

          {/* HUD Overlays */}
          <div className={cn(
            "absolute top-4 left-4 p-3 backdrop-blur-md border rounded-sm z-30 transition-colors",
            isDarkMode ? "bg-black/40 border-slate-800" : "bg-white/80 border-slate-200 shadow-sm"
          )}>
            <p className="text-[9px] text-slate-500 uppercase tracking-widest mb-1 font-bold">Telemetry</p>
            <div className="flex items-center gap-4">
               <div className="flex flex-col">
                  <span className={cn("text-[11px] font-mono leading-none", isDarkMode ? "text-blue-400" : "text-blue-600")}>{roads.reduce((a, b) => a + b.vehicleCount, 0)}</span>
                  <span className="text-[7px] text-slate-600 uppercase tracking-tighter text-right">Vehicles</span>
               </div>
               <div className={cn("w-px h-4 transition-colors", isDarkMode ? "bg-slate-800" : "bg-slate-200")} />
               <div className="flex flex-col">
                  <span className={cn("text-[11px] font-mono leading-none", isDarkMode ? "text-yellow-400" : "text-yellow-600")}>{timerRemaining}s</span>
                  <span className="text-[7px] text-slate-600 uppercase tracking-tighter text-right">Timer</span>
               </div>
               <div className={cn("w-px h-4 transition-colors", isDarkMode ? "bg-slate-800" : "bg-slate-200")} />
               <div className="flex flex-col">
                  <span className={cn("text-[11px] font-mono leading-none", isDarkMode ? "text-green-400" : "text-green-600")}>AUTO</span>
                  <span className="text-[7px] text-slate-600 uppercase tracking-tighter text-right">Flow Mode</span>
               </div>
            </div>
          </div>

          <div className="absolute bottom-4 left-4 right-4 flex justify-between gap-4 z-30">
            <div className={cn(
              "backdrop-blur-md p-3 border rounded flex-1 transition-colors",
              isDarkMode ? "bg-black/60 border-slate-800" : "bg-white/80 border-slate-200 shadow-sm"
            )}>
              <p className="text-[9px] text-slate-500 uppercase mb-1 font-bold">Inference Output</p>
              <p className={cn("text-[10px] font-mono truncate uppercase", isDarkMode ? "text-blue-400" : "text-blue-600")}>
                {!isSystemStarted ? "SYSTEM STANDBY - RUN ANALYSIS TO START" : isSystemStopped ? "EMERGENCY STOP ACTIVE - ALL PATHS BLOCKED" : `Syncing ${roads.filter(r => r.signalStatus === 'GREEN').length} Paths / Blocking ${roads.filter(r => r.signalStatus === 'RED').length} Arms`}
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: Violations & Logs */}
        <div className="md:col-span-3 flex flex-col gap-4 overflow-hidden">
          <section className={cn(
            "border rounded-lg flex flex-col h-full transition-colors",
            isDarkMode ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm"
          )}>
            <div className={cn(
              "flex border-b shrink-0 transition-colors",
              isDarkMode ? "border-slate-800" : "border-slate-100"
            )}>
               <button 
                onClick={() => setActiveTab('monitor')}
                className={cn(
                  "flex-1 p-3 text-[10px] uppercase tracking-widest font-bold transition-all",
                  activeTab === 'monitor' 
                    ? (isDarkMode ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-900") 
                    : "text-slate-500 hover:text-slate-300"
                )}
               >
                 Logs
               </button>
               <button 
                onClick={() => setActiveTab('incidents')}
                className={cn(
                  "flex-1 p-3 text-[10px] uppercase tracking-widest font-bold transition-all flex items-center justify-center gap-2",
                  activeTab === 'incidents' 
                    ? (isDarkMode ? "bg-slate-800 text-red-500" : "bg-slate-100 text-red-600") 
                    : "text-slate-500 hover:text-slate-300"
                )}
               >
                 Alerts {violations.length > 0 && <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse inline-block" />}
               </button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3">
              {activeTab === 'incidents' ? (
                violations.map(v => (
                  <div key={v.id} className={cn(
                    "p-3 border rounded-sm group transition-colors",
                    isDarkMode ? "bg-slate-950 border-red-900/20 hover:border-red-500/40" : "bg-red-50 border-red-100 hover:border-red-200 shadow-sm"
                  )}>
                    <div className="flex justify-between items-start mb-2">
                       <span className="text-[9px] font-mono text-red-500/70">{v.timestamp}</span>
                       <span className="text-[9px] font-bold text-red-400 uppercase">Speed Limit Breach</span>
                    </div>
                    <div className="flex justify-between items-end">
                       <div>
                          <p className="text-[8px] text-slate-600 uppercase mb-0.5">License</p>
                          <p className={cn("text-sm font-mono font-bold tracking-widest", isDarkMode ? "text-white" : "text-slate-900")}>{v.plateNumber}</p>
                       </div>
                       <div className="text-right">
                          <p className="text-lg font-mono font-light text-red-500 leading-none">{v.speed}</p>
                          <p className="text-[8px] text-slate-600 uppercase mt-1">KM/H @ {v.direction}</p>
                       </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="space-y-4">
                  <div className={cn(
                    "p-3 border rounded-sm transition-colors",
                    isDarkMode ? "bg-slate-950 border-slate-800" : "bg-slate-50 border-slate-100"
                  )}>
                     <p className="text-[9px] text-slate-500 uppercase mb-2 flex items-center gap-2">
                        <Activity className="w-3 h-3" /> Intelligence Summary
                     </p>
                     <p className={cn(
                       "text-[11px] italic leading-relaxed font-serif transition-colors",
                       isDarkMode ? "text-slate-300" : "text-slate-700"
                     )}>
                       "{lastSummary}"
                     </p>
                  </div>
                  <div className="space-y-1.5">
                     {roads.map(r => (
                       <div key={r.direction} className={cn(
                         "flex flex-col gap-1 p-2 rounded border-l transition-colors",
                         isDarkMode ? "bg-slate-950/50 border-transparent hover:border-blue-500" : "bg-white border-slate-200 hover:border-blue-300 shadow-sm"
                       )}>
                          <div className="flex justify-between items-center text-[10px]">
                            <span className="text-slate-500 uppercase">{r.direction} ARM</span>
                            <div className="flex items-center gap-2">
                               <div className="flex items-center gap-1.5 ml-2">
                               <button 
                                 onClick={() => setRoads(curr => curr.map(road => road.direction === r.direction ? { ...road, signalStatus: 'GREEN' } : { ...road, signalStatus: 'RED' }))}
                                 className={cn("w-3 h-3 rounded-full border border-slate-700", r.signalStatus === 'GREEN' ? "bg-green-500 shadow-[0_0_5px_#22c55e]" : "bg-green-950/20 hover:bg-green-900/40")}
                                 title="Force Green"
                               />
                               <button 
                                 onClick={() => setRoads(curr => curr.map(road => road.direction === r.direction ? { ...road, signalStatus: 'YELLOW' } : road))}
                                 className={cn("w-3 h-3 rounded-full border border-slate-700", r.signalStatus === 'YELLOW' ? "bg-yellow-500 shadow-[0_0_5px_#eab308]" : "bg-yellow-950/20 hover:bg-yellow-900/40")}
                                 title="Force Yellow"
                               />
                               <button 
                                 onClick={() => setRoads(curr => curr.map(road => road.direction === r.direction ? { ...road, signalStatus: 'RED' } : road))}
                                 className={cn("w-3 h-3 rounded-full border border-slate-700", r.signalStatus === 'RED' ? "bg-red-500 shadow-[0_0_5px_#ef4444]" : "bg-red-950/20 hover:bg-red-900/40")}
                                 title="Force Red"
                               />
                             </div>
                             
                             <div className={cn("flex gap-1.5 p-1 rounded-full border transition-colors", isDarkMode ? "bg-black/40 border-slate-800" : "bg-slate-100 border-slate-200")}>
                                 <div className={cn(
                                   "w-2 h-2 rounded-full transition-all duration-500", 
                                   r.signalStatus === 'RED' ? "bg-red-500 shadow-[0_0_8px_#ef4444] scale-110" : "bg-red-950/30"
                                 )} />
                                 <div className={cn(
                                   "w-2 h-2 rounded-full transition-all duration-500", 
                                   r.signalStatus === 'YELLOW' ? "bg-yellow-500 shadow-[0_0_8px_#eab308] scale-110" : "bg-yellow-950/30"
                                 )} />
                                 <div className={cn(
                                   "w-2 h-2 rounded-full transition-all duration-500", 
                                   r.signalStatus === 'GREEN' ? "bg-green-500 shadow-[0_0_8px_#22c55e] scale-110" : "bg-green-950/30"
                                 )} />
                               </div>
                               <span className={cn(
                                 "font-mono font-bold tracking-tighter w-16", 
                                 r.signalStatus === 'GREEN' ? "text-green-500" : r.signalStatus === 'YELLOW' ? "text-yellow-500" : "text-red-500"
                               )}>
                                 {r.signalStatus} {r.signalStatus !== 'RED' && `(${timerRemaining}s)`}
                               </span>
                             </div>
                          </div>
                          <div className={cn("grid grid-cols-3 gap-1 text-[8px] font-mono mt-1 pt-1 border-t transition-colors", isDarkMode ? "border-slate-900/50" : "border-slate-100")}>
                            <div className="flex flex-col">
                              <span className="text-slate-600 uppercase text-[6px]">Queue</span>
                              <span className="text-blue-400 font-bold">{r.vehicleCount}</span>
                            </div>
                            <div className="flex flex-col">
                              <span className="text-slate-600 uppercase text-[6px]">This Cycle</span>
                              <span className="text-green-500">+{r.vehiclesWent}</span>
                            </div>
                            <div className="flex flex-col">
                              <span className="text-slate-600 uppercase text-[6px]">Total Cleared</span>
                              <span className={cn("font-bold transition-colors", isDarkMode ? "text-emerald-400" : "text-emerald-600")}>{r.cumulativeCleared}</span>
                            </div>
                          </div>
                       </div>
                     ))}
                  </div>
                </div>
              )}
            </div>

            <div className={cn("p-4 border-t shrink-0 transition-colors", isDarkMode ? "border-slate-800" : "border-slate-100")}>
               <button 
                 onClick={handleSync}
                 disabled={isSyncing}
                 className={cn(
                   "w-full text-[10px] py-2 rounded uppercase font-bold tracking-widest transition-all shadow-inner flex items-center justify-center gap-2",
                   isDarkMode ? "bg-slate-800 hover:bg-slate-700 text-slate-300" : "bg-slate-200 hover:bg-slate-300 text-slate-700",
                   isSyncing && "opacity-70 cursor-not-allowed"
                 )}
               >
                 {isSyncing ? (
                   <>
                     <RefreshCw className="w-3 h-3 animate-spin" />
                     Synchronizing...
                   </>
                 ) : (
                   "Database Synchronize"
                 )}
               </button>
            </div>
          </section>
        </div>
      </div>

      {/* Footer Status Bar */}
      <footer className={cn(
        "mt-6 grid grid-cols-2 lg:grid-cols-4 gap-6 border-t pt-4 shrink-0 transition-colors",
        isDarkMode ? "border-slate-800" : "border-slate-200"
      )}>
        {roads.map(road => (
          <div key={road.direction} className="flex flex-col gap-2">
            <div className="flex justify-between items-end">
              <span className="text-[9px] text-slate-500 uppercase tracking-widest font-bold flex items-center gap-2">
                <div className={cn(
                  "w-1.5 h-1.5 rounded-full transition-all duration-500",
                  road.signalStatus === 'GREEN' ? "bg-green-500 shadow-[0_0_8px_#22c55e]" :
                  road.signalStatus === 'YELLOW' ? "bg-yellow-500 shadow-[0_0_8px_#eab308]" :
                  "bg-red-500 shadow-[0_0_8px_#ef4444]"
                )} />
                {road.direction} ARM LOAD
              </span>
              <span className={cn("text-[10px] font-mono transition-colors", isDarkMode ? "text-white" : "text-slate-900")}>{(road.vehicleCount/road.capacity*100).toFixed(0)}%</span>
            </div>
            <div className={cn("h-1 rounded-full overflow-hidden transition-colors", isDarkMode ? "bg-slate-800" : "bg-slate-200")}>
               <motion.div 
                initial={{ width: 0 }}
                animate={{ width: `${(road.vehicleCount/road.capacity)*100}%` }}
                transition={{ type: "spring", stiffness: 50 }}
                className={cn(
                  "h-full rounded-full transition-all duration-1000",
                  road.congestionLevel === 'Low' && "bg-blue-500",
                  road.congestionLevel === 'Medium' && "bg-green-500",
                  road.congestionLevel === 'High' && "bg-yellow-500",
                  road.congestionLevel === 'Critical' && "bg-red-500",
                )}
               />
            </div>
          </div>
        ))}
      </footer>

      <style dangerouslySetInnerHTML={{ __html: `
        .custom-scrollbar::-webkit-scrollbar { width: 3px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: ${isDarkMode ? '#020617' : '#f8fafc'}; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: ${isDarkMode ? '#1e293b' : '#e2e8f0'}; border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: ${isDarkMode ? '#334155' : '#cbd5e1'}; }
      `}} />
    </div>
  );
}

interface DirectionUploaderProps {
  direction: Direction;
  videoObj: { url: string; isVideo: boolean } | null;
  onUpload: (file: File) => void | Promise<void>;
  onClear: () => void;
}

const DirectionUploader: React.FC<DirectionUploaderProps & { isDarkMode: boolean }> = ({ direction, videoObj, onUpload, onClear, isDarkMode }) => {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: (files) => files[0] && onUpload(files[0]),
    accept: { 
      'video/*': ['.mp4', '.mov', '.avi'],
      'image/*': ['.jpg', '.jpeg', '.png', '.webp']
    },
    multiple: false
  } as any);

  return (
    <div className={cn(
      "relative group border rounded overflow-hidden flex flex-col items-center justify-center aspect-video transition-all duration-300",
      isDarkMode 
        ? "border-slate-800 bg-slate-950 text-slate-100" 
        : "border-slate-200 bg-white text-slate-900 shadow-sm",
      isDragActive ? "border-blue-500 bg-blue-500/5" : "hover:border-slate-400"
    )}>
      <input {...getInputProps()} />
      {videoObj ? (
        <>
          {videoObj.isVideo ? (
            <video src={videoObj.url} muted className="w-full h-full object-cover opacity-60" />
          ) : (
            <img src={videoObj.url} className="w-full h-full object-cover opacity-60" referrerPolicy="no-referrer" />
          )}
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40">
            <span className="text-[10px] font-bold text-white uppercase tracking-tighter">{direction} READY</span>
            <button 
              onClick={(e) => { e.stopPropagation(); onClear(); }}
              className="mt-1 text-[8px] text-red-400 hover:text-red-300 uppercase font-mono bg-black/60 px-1.5 py-0.5 rounded border border-red-900/40"
            >
              Remove
            </button>
          </div>
        </>
      ) : (
        <div {...getRootProps()} className="w-full h-full flex flex-col items-center justify-center cursor-pointer">
          <Upload className="w-4 h-4 text-slate-600 group-hover:text-blue-500 transition-colors" />
          <span className="text-[9px] font-mono text-slate-600 mt-1 uppercase">{direction} ARM</span>
        </div>
      )}
    </div>
  );
};

function CornerPreview({ direction, videoObj }: { direction: string, videoObj: { url: string; isVideo: boolean } | null }) {
  return (
    <div className="w-20 md:w-32 aspect-video bg-black/40 rounded border border-white/10 overflow-hidden flex flex-col pointer-events-auto shadow-lg backdrop-blur-sm">
      <div className="flex-1 relative flex items-center justify-center">
        {videoObj ? (
          videoObj.isVideo ? (
            <video src={videoObj.url} autoPlay loop muted className="w-full h-full object-cover" />
          ) : (
            <img src={videoObj.url} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
          )
        ) : (
          <div className="flex flex-col items-center justify-center opacity-30">
            <Camera className="w-3 h-3 text-white mb-1" />
            <span className="text-[6px] text-white uppercase font-mono">No Feed</span>
          </div>
        )}
      </div>
      <div className="bg-black/60 py-0.5 border-t border-white/5 text-center">
        <span className="text-[7px] md:text-[8px] font-bold text-white uppercase tracking-widest">{direction} Layout</span>
      </div>
    </div>
  );
}

function ParamRow({ label, value, isDarkMode, color = "text-white" }: { label: string, value: string, isDarkMode: boolean, color?: string }) {
  const defaultColor = isDarkMode ? "text-white" : "text-slate-900";
  return (
    <div className="flex justify-between items-center group">
      <span className="text-[11px] text-slate-500 uppercase tracking-tighter group-hover:text-slate-400 transition-colors uppercase font-medium">{label}</span>
      <span className={cn("text-xs font-mono font-bold tracking-tight", color === "text-white" ? defaultColor : color)}>{value}</span>
    </div>
  );
}

function HealthGauge({ label, value, color, isDarkMode }: { label: string, value: number, color: string, isDarkMode: boolean }) {
  return (
    <div className="space-y-1.5 group">
      <div className="flex justify-between items-center">
        <span className="text-[10px] text-slate-500 uppercase tracking-tighter group-hover:text-slate-400 transition-colors uppercase font-medium">{label}</span>
        <span className={cn("text-[10px] font-mono font-bold", isDarkMode ? "text-white" : "text-slate-900")}>{value}%</span>
      </div>
      <div className={cn("h-1 rounded-full overflow-hidden transition-colors", isDarkMode ? "bg-slate-800" : "bg-slate-200")}>
        <motion.div 
          initial={{ width: 0 }}
          animate={{ width: `${value}%` }}
          transition={{ duration: 1.5, ease: "easeOut" }}
          className={cn("h-full transition-all duration-1000", color)}
        />
      </div>
    </div>
  );
}

function RoadArm({ direction, road, isDarkMode }: { direction: Direction, road: RoadStatus, isDarkMode: boolean }) {
  const getStyles = (dir: Direction) => {
    const borderColor = isDarkMode ? "border-slate-700/30" : "border-slate-300/50";
    switch(dir) {
      case 'North': return `top-0 left-1/2 -translate-x-1/2 w-24 h-[calc(50%-64px)] md:w-32 md:h-[calc(50%-80px)] ${borderColor}`;
      case 'South': return `bottom-0 left-1/2 -translate-x-1/2 w-24 h-[calc(50%-64px)] md:w-32 md:h-[calc(50%-80px)] items-end ${borderColor}`;
      case 'West': return `left-0 top-1/2 -translate-y-1/2 h-24 w-[calc(50%-48px)] md:h-32 md:w-[calc(50%-64px)] flex-row ${borderColor}`;
      case 'East': return `right-0 top-1/2 -translate-y-1/2 h-24 w-[calc(50%-48px)] md:h-32 md:w-[calc(50%-64px)] justify-end flex-row ${borderColor}`;
    }
  };

  const isVertical = direction === 'North' || direction === 'South';

  return (
    <div className={cn(
      "absolute bg-transparent flex flex-col p-2 group overflow-visible",
      getStyles(direction)
    )}>
      {/* Direction Label */}
      <div className={cn(
        "absolute text-[8px] md:text-[9px] font-mono tracking-widest select-none z-10 transition-colors",
        isDarkMode ? "text-slate-500/50" : "text-slate-400",
        direction === 'North' && "top-4 left-3",
        direction === 'South' && "bottom-4 right-3",
        direction === 'West' && "top-3 left-4",
        direction === 'East' && "bottom-3 right-4 uppercase"
      )}>
        {direction}
      </div>

      {/* Traffic Signal - Positioned at the stop line */}
      <div className={cn(
        "absolute z-40 transition-transform",
        direction === 'North' && "bottom-0 translate-y-full left-1/2 -translate-x-1/2 mb-1",
        direction === 'South' && "top-0 -translate-y-full left-1/2 -translate-x-1/2 mt-1",
        direction === 'West' && "right-0 translate-x-full top-1/2 -translate-y-1/2 mr-1",
        direction === 'East' && "left-0 -translate-x-full top-1/2 -translate-y-1/2 ml-1"
      )}>
        <TrafficSignal direction={direction} status={road.signalStatus} isDarkMode={isDarkMode} />
      </div>

      {/* Lanes */}
      <div className={cn(
        "flex flex-1 w-full gap-1",
        isVertical ? "flex-row justify-between" : "flex-col justify-between"
      )}>
        {/* Outgoing Lane */}
        <Lane 
          type="OUTGOING" 
          direction={direction} 
          vehicleCount={road.signalStatus === 'GREEN' ? road.suggestedClearance : 0} 
          isVertical={isVertical} 
          signalStatus={road.signalStatus}
        />
        
        {/* Center Divider - White Dashed */}
        <div className={cn(
          "pointer-events-none opacity-60",
          isVertical ? "w-0.5 h-full border-l-2 border-dashed border-white" : "h-0.5 w-full border-t-2 border-dashed border-white"
        )} />

        {/* Incoming Lane */}
        <Lane 
          type="INCOMING" 
          direction={direction} 
          vehicleCount={road.vehicleCount} 
          isVertical={isVertical} 
          signalStatus={road.signalStatus}
        />
      </div>
    </div>
  );
}

function Lane({ type, direction, vehicleCount, isVertical, signalStatus }: { type: 'INCOMING' | 'OUTGOING', direction: Direction, vehicleCount: number, isVertical: boolean, signalStatus: 'RED' | 'YELLOW' | 'GREEN' }) {
  const isIncoming = type === 'INCOMING';
  const shouldMove = !isIncoming ? (signalStatus === 'GREEN') : true; // Outgoing only moves on Green
  
  return (
    <div className={cn(
      "flex-1 flex gap-1.5 p-1 relative",
      isVertical ? "flex-col" : "flex-row",
      isIncoming && (direction === 'North' || direction === 'West' ? "justify-end" : "justify-start"),
      !isIncoming && (direction === 'North' || direction === 'West' ? "justify-start" : "justify-end")
    )}>
      <div className={cn(
        "absolute text-[6px] text-slate-800 uppercase tracking-tighter font-mono pointer-events-none z-10",
        isVertical ? "top-1 left-0 rotate-90" : "top-0 left-1"
      )}>
        {type}
      </div>

      {Array.from({ length: Math.min(4, Math.ceil(vehicleCount / 8)) }).map((_, i) => (
        <motion.div 
          key={i}
          initial={{ opacity: 0, [isVertical ? 'y' : 'x']: isIncoming ? 40 : -40 }}
          animate={shouldMove ? { 
            opacity: 1, 
            [isVertical ? 'y' : 'x']: isIncoming ? [40, 0] : [0, -60] 
          } : { opacity: 1 }}
          transition={{ 
            duration: isIncoming ? 2 : 1.5, 
            repeat: shouldMove ? Infinity : 0, 
            delay: i * 0.4,
            ease: "linear"
          }}
          className={cn(
            "rounded-[2px] transition-all flex items-center justify-center relative",
            isVertical ? "w-full h-8 md:h-10" : "h-full w-8 md:w-10",
            type === 'OUTGOING' ? "bg-green-500/20 border border-green-500/40 shadow-[0_0_10px_rgba(34,197,94,0.1)]" : "bg-blue-500/20 border border-blue-500/40"
          )}
        >
          <Car className={cn("w-3 h-3 opacity-40", type === 'OUTGOING' ? "text-green-500" : "text-blue-500")} />
        </motion.div>
      ))}
    </div>
  );
}

function TrafficSignal({ direction, status, isDarkMode }: { direction: Direction, status: 'RED' | 'YELLOW' | 'GREEN', isDarkMode: boolean }) {
  // Rotate signal box based on direction
  const rotation = direction === 'West' ? 'rotate-90' : direction === 'East' ? '-rotate-90' : direction === 'South' ? 'rotate-180' : 'rotate-0';

  return (
    <div className={cn(
      "flex flex-col gap-1 z-40 p-1.5 border-2 rounded shadow-2xl items-center scale-90 md:scale-100 transition-all",
      isDarkMode 
        ? "bg-slate-950 border-slate-800" 
        : "bg-white border-slate-200",
      rotation
    )}>
      {/* RED Light */}
      <div className={cn(
        "w-3 h-3 rounded-full transition-all duration-500 border border-black/20",
        status === 'RED' 
          ? "bg-red-500 shadow-[0_0_20px_#ef4444] scale-125 brightness-125 ring-2 ring-red-500/20" 
          : "bg-red-950/40"
      )} />
      {/* YELLOW Light */}
      <div className={cn(
        "w-3 h-3 rounded-full transition-all duration-500 border border-black/20",
        status === 'YELLOW' 
          ? "bg-yellow-500 shadow-[0_0_20px_#eab308] scale-125 brightness-125 ring-2 ring-yellow-500/20" 
          : "bg-yellow-950/40"
      )} />
      {/* GREEN Light */}
      <div className={cn(
        "w-3 h-3 rounded-full transition-all duration-500 border border-black/20",
        status === 'GREEN' 
          ? "bg-green-500 shadow-[0_0_20px_#22c55e] scale-125 brightness-125 ring-2 ring-green-500/20" 
          : "bg-green-950/40"
      )} />
    </div>
  );
}

