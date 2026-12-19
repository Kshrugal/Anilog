import { categories, muted, topicFor } from './features/useSocialPreferences';
import './features/social.css';
import React, {
  lazy,
  Suspense,
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  useContext,
  createContext,
} from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { getAniListMedia } from "./services/anilist";
import { mediaDetailsCache } from "./services/media-cache";
import { rankTitles } from './services/title-search';
import { profileMediaType, profileProgress } from './services/profile';
import { sharedTitleId } from './services/title-links';
import { useDialogFocus } from './features/useDialogFocus';
import { useSurfaceSettings } from './features/SurfaceSettings';
import { MediaPoster } from './features/MediaPoster';
import { fetchVnDetails } from "./services/vndb";
import { useSteamConnection } from './features/useSteamConnection';
import { useGameLogs } from './features/useGameLogs';
import { usePublicLibrary } from './features/usePublicLibrary';
import { usePrivateAppearance } from './features/usePrivateAppearance';
import { useProfileIdentity } from './features/useProfileIdentity';
import { followedIds, FOLLOWER_ACTIVITY_AUDIENCE, recentActivityId, subscribeCommunityActivity } from './services/community-activity';
import { activityTitle } from './services/media-following';
import { ActivityMediaBadge } from './features/ActivityMediaBadge';
import { ReleaseNotes } from './features/ReleaseNotes';
import { ActivityTime } from './features/ActivityTime';
import { setFollowing, type FollowNotice } from './services/follows';
import { useFollowInbox } from './features/useFollowInbox';
import { usernameSearchKey } from './services/people-search';
import { CommunityAvatar, useCommunityPortraits } from './features/CommunityIdentity';
import { IdentityImage } from './features/ProfileIdentityVisual';
import { initializeApp } from "firebase/app";
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import {
  getAuth,
  onAuthStateChanged,
  signOut,
  setPersistence,
  browserLocalPersistence,
  connectAuthEmulator,
} from "firebase/auth";
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  serverTimestamp,
  deleteField,
  onSnapshot,
} from "firebase/firestore";
import { setLogLevel } from "firebase/firestore";
import { 
    motion, 
    AnimatePresence, 
    MotionConfig,
    useSpring, 
    useTransform, 
    useMotionValue,
    useMotionTemplate,
    useReducedMotion,
} from "framer-motion";
import { 
  Search as SearchIcon, 
  Plus as PlusIcon, 
  User as ProfileIcon, 
  Home as HomeIcon, 
  BarChart2 as StatsIcon, 
  LogOut as LogoutIcon, 
  Star as StarIcon,
  Users as SocialIcon,
  Dices as DiceIcon,
  Heart as HeartIcon,
  FileText as DocumentTextIcon,
  Bell as BellIcon,
  CalendarDays as ScheduleIcon,
  Menu as MenuIcon,
  X as CloseIcon,
} from 'lucide-react';
// Removed AI and GenreGalaxy imports as requested

// --- Firebase Configuration ---
const hardcodedConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: "",
  measurementId: "",
};

const localFirebase = import.meta.env.DEV && import.meta.env.VITE_LOCAL_FIREBASE === 'true';
const firebaseConfig = localFirebase ? { apiKey: 'demo-anilog-local', authDomain: 'demo-anilog.local', projectId: 'demo-anilog', storageBucket: 'demo-anilog.appspot.com', appId: 'demo-anilog' } : {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || hardcodedConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || hardcodedConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || hardcodedConfig.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || hardcodedConfig.storageBucket,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || hardcodedConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || hardcodedConfig.appId,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || hardcodedConfig.measurementId,
};

export const appId = localFirebase ? 'demo-anilog' : import.meta.env.VITE_FIREBASE_APP_ID || hardcodedConfig.appId;

export const APP_NAME = "AniLog";
const IS_PREVIEW = import.meta.env.VITE_DEPLOY_ENV === 'preview';

export function AniLogMark({ className = "text-2xl" }) {
  return (
    <span className={`inline-flex items-center font-black text-transparent bg-clip-text bg-gradient-to-br from-blue-500 via-purple-500 to-cyan-500 ${className}`}>
      {APP_NAME}
    </span>
  );
}

const PAGE_PATHS = {
  home: '/',
  search: '/search',
  social: '/social',
  schedule: '/schedule',
  stats: '/stats',
  profile: '/profile',
};

const PAGE_META = {
  home: ['AniLog — Anime, Manga & Visual Novel Tracker', 'Track your anime, manga, and visual novel progress, ratings, notes, and favorites.'],
  search: ['Discover Anime, Manga, Visual Novels & Games — AniLog', 'Find anime, manga, visual novels, and games to track on AniLog.'],
  social: ['Anime Activity & Friends — AniLog', 'Explore community activity and public anime profiles on AniLog.'],
  schedule: ['Anime Airing Schedule — AniLog', 'See the next seven days of anime releases in your local timezone.'],
  stats: ['Your Stats — AniLog', 'Explore your library, watch and reading time, ratings, genres, and milestones.'],
  profile: ['Account Settings — AniLog', 'Manage your AniLog appearance, private journal, data, and favorites.'],
  user_profile: ['Community Profile — AniLog', 'View an AniLog community member’s public anime profile and library.'],
};

const getPageFromPath = (pathname) => {
  if (['/discover', '/discover/', '/decks', '/decks/'].includes(pathname)) return 'search';
  if (pathname.startsWith('/users/')) return 'user_profile';
  return Object.entries(PAGE_PATHS).find(([, path]) => path === pathname)?.[0] || 'home';
};

// --- Initialize Firebase ---
let app;
export let auth;
let db;
try {
  if (firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId) {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    if (localFirebase) {
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectFirestoreEmulator(db, '127.0.0.1', 8080);
      connectStorageEmulator(getStorage(app), '127.0.0.1', 9199);
    }
    setLogLevel("silent");
  }
} catch (error) {
  console.error("Error initializing Firebase:", error);
  auth = undefined;
  db = undefined;
}

// --- Kitsu API Configuration ---
export const KITSU_API_URL = "https://kitsu.io/api/edge";
export const AVG_EPISODE_MINUTES = 24;

// --- Unified Media Details Loader (Supports Kitsu and VNDB) ---
export const fetchMediaDetails = async (id) => {
  const strId = String(id);
  // Clone at the boundary so detail editors cannot mutate shared public metadata.
  return structuredClone(await mediaDetailsCache.get(strId, async () => {
  if (strId.startsWith('anilist:') || strId.startsWith('manga:')) {
    return getAniListMedia(strId);
  } else if (strId.startsWith('v')) {
    return fetchVnDetails(strId);
  } else {
    const response = await fetch(`${KITSU_API_URL}/anime/${id}`, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error("Failed to fetch Kitsu details");
    const resData = await response.json();
    return resData.data;
  }
  }));
};

// --- THEME CONFIGURATION ---
export const THEMES = {
  neon: {
    id: 'neon',
    name: 'Neon',
    accentText: 'text-blue-400',
    accentTextDark: 'text-blue-600',
    accentBg: 'bg-blue-600',
    accentBgHover: 'hover:bg-blue-500',
    accentBorder: 'border-blue-500/30',
    gradient: 'from-blue-500 via-purple-500 to-cyan-500',
    glow: 'shadow-blue-500/50',
    progressbar: 'bg-blue-500',
    subtle: 'bg-blue-900/20 text-blue-200',
    button: 'bg-blue-600 hover:bg-blue-500',
    scrollbarThumb: '#3b82f6',
  },
  toxic: {
    id: 'toxic',
    name: 'Toxic',
    accentText: 'text-lime-400',
    accentTextDark: 'text-lime-600',
    accentBg: 'bg-lime-600',
    accentBgHover: 'hover:bg-lime-500',
    accentBorder: 'border-lime-500/30',
    gradient: 'from-lime-400 via-green-500 to-emerald-500',
    glow: 'shadow-lime-500/50',
    progressbar: 'bg-lime-500',
    subtle: 'bg-lime-900/20 text-lime-200',
    button: 'bg-lime-600 hover:bg-lime-500',
    scrollbarThumb: '#84cc16',
  },
  sunset: {
    id: 'sunset',
    name: 'Sunset',
    accentText: 'text-rose-400',
    accentTextDark: 'text-rose-600',
    accentBg: 'bg-rose-600',
    accentBgHover: 'hover:bg-rose-500',
    accentBorder: 'border-rose-500/30',
    gradient: 'from-orange-400 via-pink-500 to-rose-500',
    glow: 'shadow-rose-500/50',
    progressbar: 'bg-rose-500',
    subtle: 'bg-rose-900/20 text-rose-200',
    button: 'bg-rose-600 hover:bg-rose-500',
    scrollbarThumb: '#e11d48',
  },
  indigo: {
    id: 'indigo',
    name: 'Indigo',
    accentText: 'text-indigo-400',
    accentTextDark: 'text-indigo-600',
    accentBg: 'bg-indigo-600',
    accentBgHover: 'hover:bg-indigo-500',
    accentBorder: 'border-indigo-500/30',
    gradient: 'from-indigo-900 via-blue-900 to-violet-600',
    glow: 'shadow-indigo-500/50',
    progressbar: 'bg-indigo-500',
    subtle: 'bg-indigo-900/40 text-indigo-200',
    button: 'bg-indigo-600 hover:bg-indigo-500',
    scrollbarThumb: '#4f46e5',
  },
  orange: {
    id: 'orange',
    name: 'Orange',
    accentText: 'text-orange-500',
    accentTextDark: 'text-orange-700',
    accentBg: 'bg-orange-600',
    accentBgHover: 'hover:bg-orange-500',
    accentBorder: 'border-orange-500/30',
    gradient: 'from-orange-600 via-red-800 to-orange-500',
    glow: 'shadow-orange-500/50',
    progressbar: 'bg-orange-500',
    subtle: 'bg-orange-900/20 text-orange-200',
    button: 'bg-orange-600 hover:bg-orange-500',
    scrollbarThumb: '#f97316',
  },
  monochrome: {
    id: 'monochrome',
    name: 'Mono',
    accentText: 'text-gray-200',
    accentTextDark: 'text-white',
    accentBg: 'bg-gray-100',
    accentBgHover: 'hover:bg-gray-200',
    accentBorder: 'border-white/30',
    gradient: 'from-black via-gray-800 to-white',
    glow: 'shadow-white/20',
    progressbar: 'bg-white',
    subtle: 'bg-white/10 text-gray-300',
    button: 'bg-white text-black hover:bg-gray-200',
    scrollbarThumb: '#ffffff',
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald',
    accentText: 'text-emerald-400',
    accentTextDark: 'text-emerald-600',
    accentBg: 'bg-emerald-600',
    accentBgHover: 'hover:bg-emerald-500',
    accentBorder: 'border-emerald-500/30',
    gradient: 'from-green-600 via-teal-900 to-emerald-800',
    glow: 'shadow-emerald-500/50',
    progressbar: 'bg-emerald-500',
    subtle: 'bg-emerald-900/20 text-emerald-200',
    button: 'bg-emerald-600 hover:bg-emerald-500',
    scrollbarThumb: '#10b981',
  }
};

export const ThemeContext = createContext({
  theme: THEMES.neon,
  setThemeId: (id) => {},
  viewMode: 'grid',
  setViewMode: (mode) => {},
  showTrail: true,
  showAmbient: true,
  setShowAmbient: (_value: boolean) => {},
  backdrop: 'tinted',
  setBackdrop: (_value: string) => {},
  reduceEffects: false,
  setReduceEffects: (_value: boolean) => {},
  surface: { black: false, opacity: 85, intensity: 100 },
  setSurface: (_value: React.SetStateAction<{ black: boolean; opacity: number; intensity: number }>) => {},
  solidSurfaces: false,
  setSolidSurfaces: (_value: boolean) => {},
  setShowTrail: (show) => {},
  setPage: (page) => {},
  sidebarCollapsed: false,
  setSidebarCollapsed: (collapsed) => {},
  density: 'comfortable',
  setDensity: (density) => {},
  showQuickTip: true,
  setShowQuickTip: (show) => {},
});

export const MAJOR_GENRES = [
    "Action", "Romance", "Comedy", "Fantasy", "Drama"
];

// --- Helper Functions ---
export const normalizeTitle = (title) => {
  if (!title) return "";
  return title
    .toLowerCase()
    .replace(/season \d+/g, "")
    .replace(/\d+(st|nd|rd|th) season/g, "")
    .replace(/the final season/g, "") 
    .replace(/part \d+/g, "")
    .replace(/cour \d+/g, "") 
    .replace(/ ii/g, "")
    .replace(/ iii/g, "")
    .replace(/:\s*$/, "") 
    .replace(/[^a-z0-9]/g, "") 
    .trim();
};

export const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good Morning";
  if (hour < 18) return "Good Afternoon";
  return "Good Evening";
};

export const logActivity = async ({ userId, username, type, animeTitle, animeKitsuId, animeImageUrl, context, noteContent = null }) => {
  if (!db) return;
  try {
    const activity = collection(db, `artifacts/${appId}/public/data/activity`);
    const trackingUpdate = ['add', 'status_change', 'rate', 'progress'].includes(type);
    const ref = trackingUpdate ? doc(activity, recentActivityId(doc(activity).id)) : doc(activity);
    await setDoc(ref, {
        userId,
        username: username || 'AniLog member',
        type,
        animeTitle: animeTitle || '',
        animeKitsuId: String(animeKitsuId ?? ''),
        animeImageUrl: animeImageUrl || '',
        context,
        ...(trackingUpdate ? { sharedBy: userId, audience: FOLLOWER_ACTIVITY_AUDIENCE } : { noteContent }),
        timestamp: serverTimestamp(),
    });
  } catch (error) {
    console.error("Error logging activity:", error);
  }
};

export const exportUserData = (list, username, activity = [], extras = {}) => {
    const dataStr = JSON.stringify({
      exportedAt: new Date().toISOString(),
      username,
      animeList: list,
      activity,
      ...extras,
    }, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `anilog_${username}_backup.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};

// --- Visual Components ---

// High Performance Particle Background
export function StarField({ active }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if(!active || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    let width = window.innerWidth;
    let height = window.innerHeight;
    canvas.width = width;
    canvas.height = height;

    const stars = Array.from({ length: 100 }).map(() => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: Math.random() * 1.5,
      opacity: Math.random(),
      speed: Math.random() * 0.2 + 0.05
    }));

    let animationId;
    const render = () => {
      ctx.clearRect(0, 0, width, height);
      stars.forEach(star => {
        star.y -= star.speed;
        if(star.y < 0) star.y = height;
        
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${star.opacity})`;
        ctx.fill();
      });
      animationId = requestAnimationFrame(render);
    };
    render();

    const handleResize = () => {
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = width;
        canvas.height = height;
    };
    window.addEventListener('resize', handleResize);

    return () => {
        cancelAnimationFrame(animationId);
        window.removeEventListener('resize', handleResize);
    }
  }, [active]);

  if(!active) return null;
  return <canvas ref={canvasRef} className="fixed inset-0 pointer-events-none z-0 opacity-60" />;
}

function MouseTrail({ themeId, active }) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const smoothX = useSpring(x, { stiffness: 500, damping: 20 }); // Smoother
  const smoothY = useSpring(y, { stiffness: 500, damping: 20 });
  const colors = {
      neon: 'rgba(59, 130, 246, 0.4)',
      toxic: 'rgba(132, 204, 22, 0.4)',
      sunset: 'rgba(244, 63, 94, 0.4)',
      indigo: 'rgba(99, 102, 241, 0.4)',
      orange: 'rgba(249, 115, 22, 0.4)',
      monochrome: 'rgba(255, 255, 255, 0.3)',
      emerald: 'rgba(16, 185, 129, 0.4)'
  };

  useEffect(() => {
    if (!active) return;
    const updateMouse = (e) => {
      x.set(e.clientX);
      y.set(e.clientY);
    };
    window.addEventListener('mousemove', updateMouse);
    return () => window.removeEventListener('mousemove', updateMouse);
  }, [active]);

  if (!active) return null;

  return (
    <>
        <motion.div
            style={{ x: smoothX, y: smoothY, backgroundColor: colors[themeId] || colors.neon }}
            className="fixed top-0 left-0 w-32 h-32 rounded-full blur-[60px] pointer-events-none z-[0] -translate-x-1/2 -translate-y-1/2 mix-blend-screen opacity-20"
        />
        <motion.div
            style={{ x: smoothX, y: smoothY, backgroundColor: colors[themeId] || colors.neon }}
            className="fixed top-0 left-0 w-4 h-4 rounded-full blur-sm pointer-events-none z-[9999] -translate-x-1/2 -translate-y-1/2 mix-blend-screen"
        />
    </>
  )
}

export function AnimatedCounter({ value }) {
  const spring = useSpring(0, { mass: 0.8, stiffness: 75, damping: 15 });
  const display = useTransform(spring, (current) => Math.round(current).toLocaleString());

  useEffect(() => {
    spring.set(value);
  }, [value, spring]);

  return <motion.span>{display}</motion.span>;
}

type ToastAction = { label: string; userId: string; run: () => Promise<boolean> };
type ToastMessage = { id: number; message: string; type: string; action?: ToastAction };

function ToastActionButton({ action, dismiss }: { action: ToastAction; dismiss: () => void }) {
    const [pending, setPending] = useState(false);
    const running = useRef(false);
    async function run() {
        if (running.current) return;
        running.current = true;
        setPending(true);
        try {
            if (await action.run()) dismiss();
        } finally {
            running.current = false;
            setPending(false);
        }
    }
    return <button type="button" disabled={pending} onClick={run} className="min-h-10 rounded-md px-3 text-sm font-bold text-white underline decoration-white/40 underline-offset-4 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 disabled:opacity-60">
        {pending ? 'Undoing…' : action.label}
    </button>;
}

function ToastContainer({ toasts, removeToast }: { toasts: ToastMessage[]; removeToast: (id: number) => void }) {
    const renderGroup = (messages: ToastMessage[], position: string) => (
        <div className={`pointer-events-none fixed z-[100] flex w-full max-w-sm flex-col gap-2 px-4 ${position}`}>
            <AnimatePresence>
                {messages.map((toast) => (
                    <motion.div
                        key={toast.id}
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -3, transition: { duration: 0.12 } }}
                        layout
                        className={`pointer-events-auto flex items-center gap-2 rounded-xl border bg-[#14151b]/95 p-3 shadow-2xl backdrop-blur-xl ${
                            toast.type === 'error' 
                                ? 'border-red-500/50 text-red-200 shadow-red-500/10'
                                : 'border-white/20 text-white shadow-blue-500/10'
                        }`}
                    >
                        {toast.type === 'error' ? (
                            <svg className="w-5 h-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                        ) : (
                            <svg className="w-5 h-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                        )}
                        <span role={toast.type === 'error' ? 'alert' : 'status'} className="min-w-0 flex-1 break-words text-sm font-bold">{toast.message}</span>
                        {toast.action && <ToastActionButton action={toast.action} dismiss={() => removeToast(toast.id)} />}
                        <button type="button" aria-label="Dismiss notification" onClick={() => removeToast(toast.id)} className="grid h-10 w-10 shrink-0 place-items-center rounded-md text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2">
                            <CloseIcon size={16} aria-hidden="true" />
                        </button>
                    </motion.div>
                ))}
            </AnimatePresence>
        </div>
    );
    return createPortal(
        <>
            {renderGroup(toasts.filter(toast => !toast.action), 'left-1/2 top-4 -translate-x-1/2')}
            {renderGroup(toasts.filter(toast => toast.action), 'bottom-[calc(max(1.5rem,env(safe-area-inset-bottom))+4.5rem)] left-1/2 -translate-x-1/2 sm:bottom-6 sm:left-auto sm:right-2 sm:translate-x-0')}
        </>,
        document.body
    );
}

// --- Error Boundary Component ---
type ErrorBoundaryProps = React.PropsWithChildren;
type ErrorBoundaryState = { hasError: boolean; error: Error | null };

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#050505] text-white flex flex-col items-center justify-center p-6 text-center">
          <div className="w-20 h-20 bg-red-500/20 rounded-full flex items-center justify-center mb-6 border border-red-500/30">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-3xl font-black mb-2">Something went wrong</h1>
          <p className="text-gray-400 max-w-md mb-8">The application encountered an unexpected error. You can try reloading the page.</p>
          <button 
            onClick={() => window.location.reload()} 
            className="px-8 py-3 bg-white text-black font-bold rounded-xl hover:bg-gray-200 transition-colors"
          >
            Reload Application
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// --- SVG Icons ---
// Manual SVG icons removed in favor of lucide-react imports.

export function AnimeCardSkeleton() {
  return (
    <div className="animate-pulse flex flex-col space-y-2">
      <div className="bg-white/5 rounded-xl aspect-[2/3] w-full border border-white/5"></div>
      <div className="h-4 bg-white/5 rounded w-3/4"></div>
      <div className="h-3 bg-white/5 rounded w-1/2"></div>
    </div>
  );
}

export function AnimeCarouselSkeleton({ title }) {
    return (
        <div className="space-y-4">
            {title && <div className="h-8 w-48 bg-white/5 rounded animate-pulse" />}
            <div className="flex gap-4 overflow-hidden">
                {Array.from({length: 5}).map((_, i) => (
                    <div key={i} className="w-32 sm:w-40 flex-shrink-0 space-y-2 animate-pulse">
                         <div className="bg-white/5 rounded-xl aspect-[2/3] w-full border border-white/5" />
                         <div className="h-4 bg-white/5 rounded w-3/4" />
                    </div>
                ))}
            </div>
        </div>
    )
}

export function AnimeCard({ anime, onCardClick, onQuickIncrement = undefined, incrementPending = false, viewMode = 'grid', catalogueMeta = undefined }) {
    const { theme, reduceEffects } = useContext(ThemeContext);
    
    const mouseX = useMotionValue(0);
    const mouseY = useMotionValue(0);
    const tiltX = useSpring(mouseX, { stiffness: 360, damping: 30 });
    const tiltY = useSpring(mouseY, { stiffness: 360, damping: 30 });
    const rotateX = useTransform(tiltY, [-0.5, 0.5], ["5deg", "-5deg"]);
    const rotateY = useTransform(tiltX, [-0.5, 0.5], ["-5deg", "5deg"]);
    const sheenGradient = useMotionTemplate`radial-gradient(
      circle at ${useTransform(tiltX, [-0.5, 0.5], ["10%", "90%"])} ${useTransform(tiltY, [-0.5, 0.5], ["10%", "90%"])},
      rgba(255, 255, 255, 0.09),
      transparent 65%
    )`;
    const tiltFrame = useRef(null);
    const handleMouseMove = (e) => {
        if (viewMode === 'list' || reduceEffects || !window.matchMedia('(hover: hover) and (pointer: fine)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const element = e.currentTarget;
        const { clientX, clientY } = e;
        if (tiltFrame.current !== null) cancelAnimationFrame(tiltFrame.current);
        tiltFrame.current = requestAnimationFrame(() => {
            tiltFrame.current = null;
            const rect = element.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            mouseX.set((clientX - rect.left) / rect.width - 0.5);
            mouseY.set((clientY - rect.top) / rect.height - 0.5);
        });
    };
    const handleMouseLeave = () => {
        if (tiltFrame.current !== null) cancelAnimationFrame(tiltFrame.current);
        tiltFrame.current = null;
        mouseX.set(0);
        mouseY.set(0);
    };
    useEffect(() => {
        mouseX.set(0);
        mouseY.set(0);
        return () => {
            if (tiltFrame.current !== null) cancelAnimationFrame(tiltFrame.current);
            tiltFrame.current = null;
        };
    }, [viewMode, reduceEffects, mouseX, mouseY]);

    const title = anime.title || anime.canonicalTitle || anime.attributes?.canonicalTitle || "Unknown Anime";
    const image = anime.imageUrl || 
                  anime.posterImage?.large || 
                  anime.posterImage?.medium || 
                  anime.posterImage?.original || 
                  anime.attributes?.posterImage?.large || 
                  anime.attributes?.posterImage?.medium || 
                  anime.attributes?.posterImage?.original || 
                  '';
    const progress = anime.watchedEpisodes ?? 0;
    const total = anime.totalEpisodes || anime.chapterCount || anime.episodeCount || anime.attributes?.chapterCount || anime.attributes?.episodeCount || 0;
    const score = anime.score || 0;
    const status = anime.status;
    const favorite = Boolean(anime.favorite);
    const priority = anime.priority || 'normal';
    const personalTags = Array.isArray(anime.personalTags) ? anime.personalTags : [];

    const kind = profileMediaType(anime);
    const isVn = kind === 'vn', isManga = kind === 'manga';
    const incrementLabel = isVn ? `Add 5% reading progress to ${title}` : `Add 1 ${isManga ? 'chapter' : 'episode'} to ${title}`;
    const cardKeyboardProps = {
        role: 'button',
        tabIndex: 0,
        'aria-label': `Open details for ${title}${catalogueMeta?.mediaLabel ? ` (${catalogueMeta.mediaLabel})` : ''}`,
        'aria-description': catalogueMeta ? [catalogueMeta.subtitle, catalogueMeta.communityScore && `Community score ${catalogueMeta.communityScore}`].filter(Boolean).join('. ') : undefined,
        onKeyDown: (event) => {
            if (event.target !== event.currentTarget || event.repeat) return;
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                handleMouseLeave();
                onCardClick?.();
            }
        },
    };
    const percentWidth = Math.max(0, Math.min(100, isVn ? progress : total > 0 ? progress / total * 100 : 0));

    const isAiring = kind === 'anime' && [status, anime.attributes?.status].some(value => value === 'current' || value === 'RELEASING');
    const airingAt = anime.nextAiringEpisode?.airingAt ?? anime.attributes?.nextAiringEpisode?.airingAt;
    const nextEpDay = useMemo(() => {
        if (!isAiring || typeof airingAt !== 'number' || !Number.isFinite(airingAt) || airingAt <= 0) return null;
        const date = new Date(airingAt * 1000);
        return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('en-US', { weekday: 'short' });
    }, [airingAt, isAiring]);

    if (viewMode === 'list') {
        return (
            <motion.div 
                layout="position"
                {...cardKeyboardProps}
                initial={false}
                onClick={onCardClick}
                className="flex items-center gap-4 p-3 bg-white/5 border border-white/5 rounded-xl hover:bg-white/10 transition-colors cursor-pointer group relative overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400"
            >
                {/* Hover Glow Background */}
                <div className={`absolute inset-0 opacity-0 group-hover:opacity-10 transition-opacity bg-gradient-to-r ${theme.gradient}`}></div>

                <MediaPoster src={image} kind={kind === 'game' ? 'game' : undefined} className="z-10 h-16 w-12 shrink-0 rounded-md object-cover shadow-md" alt={title} />
                <div className="flex-grow min-w-0 z-10">
                    <h4 className="flex items-center gap-2 font-bold text-white truncate group-hover:text-blue-400 transition-colors">{favorite && <HeartIcon className="h-3.5 w-3.5 shrink-0 fill-pink-500 text-pink-500" />}{title}</h4>
                    <div className="flex items-center gap-2 text-xs text-gray-400 mt-1">
                        {status && <span className="capitalize text-gray-500">{status === 'watching' && kind !== 'anime' ? 'reading' : status}</span>}
                        {kind === 'game' ? (
                            status && <span>• {profileProgress(anime)}</span>
                        ) : isVn ? (
                            progress > 0 && <span>• {progress}% READ</span>
                        ) : (
                            isManga ? <span>• {profileProgress(anime)}</span> : total > 0 && <span>• {progress}/{total} EP</span>
                        )}
                        {score > 0 && <span className="text-yellow-500 flex items-center gap-1">★ {score}</span>}
                        {priority === 'high' && <span className="font-bold text-red-400">• HIGH PRIORITY</span>}
                    </div>
                    {personalTags.length > 0 && <div className="mt-2 flex gap-1 overflow-hidden">{personalTags.slice(0, 3).map(tag => <span key={tag} className="rounded bg-white/5 px-2 py-0.5 text-[9px] text-gray-500">#{tag}</span>)}</div>}
                </div>
                {isAiring && (
                    <div className="px-2 py-1 bg-blue-500/20 text-blue-400 rounded text-[10px] font-bold border border-blue-500/30 whitespace-nowrap z-10">
                        ON AIR{nextEpDay ? `: ${nextEpDay}` : ''}
                    </div>
                )}
                {onQuickIncrement && (
                    <button 
                        type="button"
                        aria-label={incrementLabel}
                        disabled={incrementPending}
                        onClick={(e) => { e.stopPropagation(); onQuickIncrement(); }}
                        className={`h-11 w-11 shrink-0 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 disabled:opacity-50 disabled:cursor-wait ${theme.accentText} z-10`}
                        title={incrementLabel}
                    >
                        <span aria-hidden="true" className="flex items-center gap-0.5"><PlusIcon className="h-4 w-4" /><span className="text-xs font-bold">{isVn ? '5%' : '1'}</span></span>
                    </button>
                )}
            </motion.div>
        );
    }

    return (
        <motion.div 
            layout="position"
            {...cardKeyboardProps}
            initial={false}
            style={{
                perspective: 1000
            }}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            onClick={(event) => { handleMouseLeave(); onCardClick?.(event); }}
            className="group relative flex min-w-0 flex-col cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400"
        >
            <motion.div 
                style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
                className="anilog-poster-frame relative aspect-[2/3] rounded-xl overflow-hidden mb-3 shadow-lg border border-white/5 bg-gray-900"
            >
                <MediaPoster src={image} kind={anime.mediaType === 'game' ? 'game' : undefined} className="anilog-poster-motion w-full h-full object-cover" alt={title} />
                
                <div className="poster-preview" aria-hidden="true">
                    <strong>{title}</strong>
                    <span>{[kind === 'vn' ? 'Visual novel' : kind, anime.seasonYear || anime.attributes?.seasonYear,
                        status && String(status).replaceAll('_', ' ')].filter(Boolean).join(' · ')}</span>
                    {status && String(status) === String(status).toLowerCase() && <span>{profileProgress(anime)}</span>}
                    {Array.isArray(anime.genres) && <span>{anime.genres.filter(item => typeof item === 'string').slice(0, 2).join(' · ')}</span>}
                </div>
                <motion.div style={{ background: sheenGradient }} className="anilog-poster-sheen absolute inset-0 pointer-events-none z-20" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-60 z-10"></div>
                
                {score > 0 && (
                    <div className="absolute top-2 right-2 bg-black/60 backdrop-blur-md px-2 py-0.5 rounded-md flex items-center gap-1 text-[10px] font-bold text-yellow-400 border border-white/10 z-30 shadow-lg translate-z-10">
                        <StarIcon /> {score}
                    </div>
                )}
                {!score && catalogueMeta?.communityScore && <div className="absolute top-2 right-2 z-30 flex items-center gap-1 rounded-md border border-white/10 bg-black/60 px-2 py-1 text-[10px] font-bold tabular-nums text-yellow-400 shadow-lg backdrop-blur-md" aria-hidden="true"><StarIcon size={12} />{catalogueMeta.communityScore}</div>}

                {favorite && (
                    <div className="absolute left-2 top-2 z-30 grid h-7 w-7 place-items-center rounded-full border border-pink-400/30 bg-black/60 text-pink-400 backdrop-blur-md">
                        <HeartIcon className="h-3.5 w-3.5 fill-current" />
                    </div>
                )}

                {isAiring && (
                    <div className={`absolute top-2 ${favorite ? 'left-11' : 'left-2'} bg-blue-600/90 backdrop-blur-md px-2 py-0.5 rounded-md text-[10px] font-bold text-white shadow-lg animate-pulse z-30`}>
                        ON AIR{nextEpDay ? `: ${nextEpDay}` : ''}
                    </div>
                )}

                {onQuickIncrement && (
                    <div className="absolute inset-0 flex items-end justify-end p-2 opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity [@media(hover:hover)_and_(pointer:fine)]:items-center [@media(hover:hover)_and_(pointer:fine)]:justify-center [@media(hover:hover)_and_(pointer:fine)]:bg-black/40 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-[2px] z-30">
                         <button 
                            type="button"
                            aria-label={incrementLabel}
                            disabled={incrementPending}
                            title={incrementLabel}
                            onClick={(e) => { e.stopPropagation(); onQuickIncrement(); }}
                            className={`w-12 h-12 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-white hover:bg-white/30 transition-colors border border-white/20 shadow-xl disabled:opacity-50 disabled:cursor-wait ${theme.accentText}`}
                         >
                             <span aria-hidden="true" className="flex items-center gap-0.5"><PlusIcon className="h-4 w-4" /><span className="text-xs font-bold">{isVn ? '5%' : '1'}</span></span>
                         </button>
                    </div>
                )}

                {percentWidth > 0 && (
                     <div className="absolute bottom-0 left-0 right-0 h-1 bg-gray-800 z-30">
                          <div className={`poster-progress h-full ${theme.progressbar}`} style={{ transform: `scaleX(${percentWidth / 100})` }}></div>
                     </div>
                )}
            </motion.div>
            
            <h3 className="h-9 font-bold text-sm text-gray-200 line-clamp-2 leading-tight group-hover:text-white transition-colors">{title}</h3>
            {catalogueMeta?.subtitle && <p className="mt-1 min-h-4 truncate text-xs tabular-nums text-gray-400">{catalogueMeta.subtitle}</p>}
            {kind === 'game' ? (status && <p className="mt-1 text-xs text-gray-400">{profileProgress(anime)}</p>) : isVn ? (
                progress > 0 && <p className="text-[10px] font-bold text-gray-500 mt-1 uppercase tracking-wider">{progress}% READ</p>
            ) : (
                (total > 0 || (isManga && progress > 0)) && <p className="text-[10px] font-bold text-gray-400 mt-1 uppercase tracking-wider">
                    {anime.watchedEpisodes == null ? `${total.toLocaleString()} ${isManga ? (total === 1 ? 'chapter' : 'chapters') : (total === 1 ? 'episode' : 'episodes')}` : isManga ? profileProgress(anime) : `${progress} / ${total} EP`}
                </p>
            )}
        </motion.div>
    );
}

export function AnimeCarousel({ title, animeList = [], onAnimeClick, isKitsuList = false }) {
    if (!animeList || animeList.length === 0) return null;

    return (
        <div className="space-y-4">
            <div className="flex justify-between items-end px-2">
                <h3 className="text-xl font-black text-white tracking-tight flex items-center gap-2">
                    <span className="w-1 h-6 bg-blue-500 rounded-full"></span>
                    {title}
                </h3>
            </div>
            <div className="flex overflow-x-auto gap-4 pb-4 px-2 no-scrollbar snap-x snap-mandatory">
                {animeList.map((anime, index) => {
                    let props = anime;
                    if (isKitsuList && anime.attributes) {
                        props = { ...anime.attributes, id: anime.id, kitsuId: anime.id };
                    }
                    return (
                        <div key={props.kitsuId || props.id || index} className="min-w-[140px] w-[140px] sm:min-w-[160px] sm:w-[160px] snap-start">
                            <AnimeCard anime={props} onCardClick={() => onAnimeClick(props)} />
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

// --- Global Command Palette ---
function CommandPalette({ isOpen, onClose, setPage, setThemeId, userId, library, games }) {
    const navigate = useNavigate();
    const [cursor, setCursor] = useState(0);
    const dialog = useDialogFocus(onClose, false, isOpen);
    const [query, setQuery] = useState("");
    const inputRef = useRef(null);

    useEffect(() => {
        if(isOpen) { setQuery(""); setCursor(0); inputRef.current?.focus(); }
    }, [isOpen]);

    const filteredActions = useMemo(() => {
        if (!isOpen) return [];
        const q = query.toLowerCase();
        const actions = [
            { id: 'home', label: 'Go to Home', icon: <HomeIcon />, action: () => setPage('home') },
            { id: 'search', label: 'Search & Discover', icon: <SearchIcon />, action: () => setPage('search') },
            { id: 'stats', label: 'Go to Stats', icon: <StatsIcon />, action: () => setPage('stats') },
            ...(userId ? [{ id: 'social', label: 'Go to Social', icon: <SocialIcon />, action: () => setPage('social') }] : []),
            { id: 'schedule', label: 'Open Airing Schedule', icon: <ScheduleIcon />, action: () => setPage('schedule') },
            { id: 'profile', label: 'Account settings', icon: <ProfileIcon />, action: () => setPage('profile') },
        ];
        
        const themes = Object.values(THEMES).map(t => ({
            id: `theme-${t.id}`,
            label: `Theme: ${t.name}`,
            icon: <div className={`w-4 h-4 rounded-full bg-gradient-to-br ${t.gradient}`}></div>,
            action: () => setThemeId(t.id)
        }));

        const commands = [...actions, ...themes].filter(a => a.label.toLowerCase().includes(q));
        const term = query.trim();
        if (term.length < 2) return commands;
        const search = (value: string, scope = 'titles') => navigate('/search', { state: { term: value, scope } });
        const matches = rankTitles(term, [...(library || []), ...games]).filter(row => row.score >= 73).slice(0,6);
        const results = matches.map(({title:item}) => ({
            id: 'saved-' + item.id, icon: <HomeIcon/>, label: item.title + ' · ' + item.status,
            action: () => navigate('/search', { state: { entry: item.id, term: '', scope:'titles' } }),
        }));
        const scope = term.startsWith('@') && userId ? 'people' : 'titles';
        return [{ id:'lookup', label: (scope === 'people' ? 'Find user ' : 'Search Discover for ') + term,
            icon:<SearchIcon/>, action: () => search(scope === 'people' ? term.slice(1) : term, scope) }, ...results, ...commands, ...(['characters','franchises','studios', ...(userId && scope !== 'people' ? ['people'] : [])]).map(id=>({
              id:'scope-'+id, label:'Search '+id+' for '+term, icon:<SearchIcon/>, action:()=>search(term,id),
            }))];
    }, [query, setPage, setThemeId, userId, library, games, navigate, isOpen]);

    const active = Math.max(0, Math.min(cursor, filteredActions.length - 1));
    useEffect(() => {
      if (isOpen) document.getElementById('command-' + active)?.scrollIntoView({ block: 'nearest' });
    }, [active, isOpen]);

    if (!isOpen) return null;

    return (
        <div className="anilog-scrim fixed inset-0 z-[999] flex items-start justify-center px-4 pt-[20vh]" onClick={onClose}>
            <motion.div 
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                ref={dialog} role="dialog" aria-modal="true" aria-label="Quick search" tabIndex={-1} className="anilog-glass w-full max-w-lg rounded-2xl overflow-hidden"
                onClick={e => e.stopPropagation()}
            >
                <div className="border-b border-white/10 p-4 flex items-center gap-3">
                    <SearchIcon />
                    <input 
                        ref={inputRef}
                        type="text" 
                        value={query}
                        maxLength={100} aria-label="Search or run a command" aria-controls="command-results"
                        onChange={e => { setCursor(0); setQuery(e.target.value); }}
                        onKeyDown={event => {
                          if (event.nativeEvent.isComposing || !filteredActions.length) return;
                          if (event.key === 'Enter') { event.preventDefault(); filteredActions[active].action(); onClose(); }
                          if (['ArrowDown','ArrowUp'].includes(event.key)) {
                            event.preventDefault();
                            setCursor((active + (event.key === 'ArrowDown' ? 1 : -1) + filteredActions.length) % filteredActions.length);
                          }
                        }}
                        placeholder="Titles, @people or commands…"
                        className="bg-transparent w-full text-white focus:outline-none font-medium placeholder-gray-600"
                    />
                    <div className="text-xs font-mono text-gray-500 bg-white/5 px-2 py-1 rounded border border-white/5">ESC</div>
                </div>
                <div id="command-results" className="max-h-[min(48dvh,300px)] overflow-y-auto p-2">
                    {filteredActions.map((action, i) => (
                        <button 
                            key={action.id} id={'command-' + i} aria-current={i === active}
                            onClick={() => { action.action(); onClose(); }}
                            className={`w-full flex items-center gap-3 p-3 rounded-lg hover:bg-white/5 text-left transition-colors ${i === active ? 'bg-white/10' : ''}`}
                        >
                            <span className="text-gray-400">{action.icon}</span>
                            <span className="text-gray-200 text-sm font-medium truncate">{action.label}</span>
                        </button>
                    ))}
                    {filteredActions.length === 0 && <p className="text-gray-500 text-center py-4 text-sm">No commands found.</p>}
                </div>
            </motion.div>
        </div>
    );
}

// "The Oracle" Randomizer Modal
export function DeciderModal({ list, onClose, onSelect }) {
    const { reduceEffects } = useContext(ThemeContext);
    const dialog = useDialogFocus(onClose);
    const [shuffling, setShuffling] = useState(true);
    const [current, setCurrent] = useState(null);
    const [winner, setWinner] = useState(null);

    useEffect(() => {
        if (!list.length) { onClose(); return; }
        if (reduceEffects || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setWinner(list[Math.floor(Math.random() * list.length)]);
            setShuffling(false);
            return;
        }
        
        // Shuffle Animation
        const interval = setInterval(() => {
            const random = list[Math.floor(Math.random() * list.length)];
            setCurrent(random);
        }, 170);


        const timeout = setTimeout(() => {
            clearInterval(interval);
            const final = list[Math.floor(Math.random() * list.length)];
            setWinner(final);
            setShuffling(false);
        }, 1050);

        return () => {
            clearInterval(interval);
            clearTimeout(timeout);
        }
    }, [list, reduceEffects, onClose]);

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 backdrop-blur-xl p-4" onClick={onClose}>
             <motion.div 
                ref={dialog} role="dialog" aria-modal="true" aria-label="Pick a planned title" tabIndex={-1}
                initial={{ scale: 0.98, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="w-full max-w-md bg-zinc-950/85 backdrop-blur-xl border border-white/10 rounded-3xl p-8 text-center shadow-2xl max-h-[90dvh] overflow-y-auto relative"
                onClick={e => e.stopPropagation()}
             >
                 <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500 animate-pulse" />
                 
                 <button aria-label="Close picker" onClick={onClose} className="absolute right-3 top-3 anilog-toolbar-icon">×</button>
                 <h3 className="text-2xl font-black text-white uppercase tracking-tighter mb-8 flex items-center justify-center gap-2">
                     <DiceIcon /> The Oracle Speaks
                 </h3>

                 <div className="min-h-80 flex items-center justify-center mb-8 relative">
                     <AnimatePresence mode="wait">
                        {shuffling && current && (
                            <motion.div 
                                key={current.id}
                                initial={{ y: 50, opacity: 0 }}
                                animate={{ y: 0, opacity: 1 }}
                                exit={{ y: -50, opacity: 0 }}
                                transition={{ duration: 0.1 }}
                                className="absolute inset-0 flex flex-col items-center justify-center"
                            >
                                <MediaPoster alt="" kind={current.mediaType === 'game' ? 'game' : undefined} src={current.imageUrl} className="w-32 h-48 object-cover rounded-xl shadow-2xl mb-4 grayscale opacity-50" />
                                <h4 className="text-xl font-bold text-gray-500 truncate w-full px-4">{current.title}</h4>
                            </motion.div>
                        )}
                        {!shuffling && winner && (
                            <motion.div 
                                key="winner"
                                initial={reduceEffects ? false : { scale: 0.96, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={{ duration: 0.18 }}
                                className="absolute inset-0 flex flex-col items-center justify-center z-10"
                            >
                                <MediaPoster alt="" kind={winner.mediaType === 'game' ? 'game' : undefined} src={winner.imageUrl} className="w-40 h-56 object-cover rounded-xl shadow-blue-500/50 shadow-2xl mb-4 border-2 border-white" />
                                <h4 className="text-2xl font-black text-white px-4 line-clamp-2 break-words">{winner.title}</h4>
                                <p className="text-blue-400 text-sm font-bold mt-2 uppercase">Your next mission</p>
                            </motion.div>
                        )}
                     </AnimatePresence>
                 </div>

                 {!shuffling && winner && (
                     <motion.button
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        onClick={() => onSelect(winner)}
                        className="w-full py-4 bg-white text-black font-black uppercase tracking-widest rounded-xl hover:bg-gray-200 transition-colors"
                     >
                         View title
                     </motion.button>
                 )}
             </motion.div>
        </div>
    );
}

// "Captain's Log" Journal View
export function JournalView({ list }) {
    const notesList = list.filter(a => a.notes && a.notes.trim().length > 0);

    return (
        <div className="space-y-6">
            <h3 className="text-xl font-black text-white flex items-center gap-2"><DocumentTextIcon /> Captain's Log</h3>
            {notesList.length === 0 ? (
                <div className="text-center py-10 border border-white/5 rounded-2xl bg-white/5">
                    <p className="text-gray-500 font-medium">No log entries found.</p>
                    <p className="text-xs text-gray-600 mt-1">Add notes to a title or game to see them here.</p>
                </div>
            ) : (
                <div className="columns-1 sm:columns-2 gap-4 space-y-4">
                    {notesList.map((item, index) => (
                        <div key={item.kitsuId || item.id || index} className="break-inside-avoid bg-white/5 border border-white/10 rounded-2xl p-5 hover:bg-white/10 transition-colors">
                            <div className="flex items-center gap-3 mb-3 border-b border-white/5 pb-3">
                                <MediaPoster src={item.imageUrl} kind={item.mediaType === 'game' ? 'game' : undefined} className="w-8 h-10 object-cover rounded" alt="" />
                                <div>
                                    <p className="text-sm font-bold text-white line-clamp-1">{item.title}</p>
                                    <p className="text-[10px] text-gray-500 uppercase">{new Date(item.updatedAt || Date.now()).toLocaleDateString()}</p>
                                </div>
                            </div>
                            <p className="text-sm text-gray-300 italic whitespace-pre-wrap">"{item.notes}"</p>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}

const loadPages = () => import('./features/Pages');
const AuthPage = lazy(() => loadPages().then(module => ({ default: module.AuthPage })));
const HomePage = lazy(() => loadPages().then(module => ({ default: module.HomePage })));
const SearchPage = lazy(() => loadPages().then(module => ({ default: module.SearchPage })));
const SocialPage = lazy(() => loadPages().then(module => ({ default: module.SocialPage })));
const SchedulePage = lazy(() => loadPages().then(module => ({ default: module.SchedulePage })));
const StatsPage = lazy(() => loadPages().then(module => ({ default: module.StatsPage })));
const ProfilePage = lazy(() => loadPages().then(module => ({ default: module.ProfilePage })));
const UserProfilePage = lazy(() => loadPages().then(module => ({ default: module.UserProfilePage })));

function PageLoadingFallback() {
  return <div className="py-24 text-center text-gray-500">Loading page…</div>;
}

function PreviewBanner() {
  if (!IS_PREVIEW) return null;
  return (
    <div className="sticky top-0 z-[70] border-b border-amber-400/30 bg-amber-400/15 px-4 py-2 text-center text-xs font-bold text-amber-100 backdrop-blur-xl">
      AniLog Preview — test build using the current AniLog backend. Use a test account for write-heavy testing.
    </div>
  );
}

function NotificationCenter({ preferences, db, userId, onClose, setPage, openUserProfile, onOpenActivity, onReleaseNotes, notices = [], noticeError = false }) {
  const [items, setItems] = useState([]);
  const activityEnabled = !preferences?.value.disabled.includes('activity');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [following, setFollowingIds] = useState<string[] | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    if (!db || !userId) return;
    let disposed = false;
    let stop = () => {};
    let previous = '';
    setItems([]);
    setLoading(activityEnabled);
    setError(false);
    const stopProfile = onSnapshot(doc(db, `artifacts/${appId}/public/data/users/${userId}`), profile => {
      if (disposed) return;
      const data = profile.data();
      const authors = followedIds(data?.followingIds || data?.friends || []).filter(id => id !== userId).sort();
      setFollowingIds(authors);
      const key = JSON.stringify(authors);
      if (!activityEnabled || key===previous) return;
      previous = key;
      stop();
      setItems([]);
      setLoading(true);
      stop = subscribeCommunityActivity(db, appId, userId, authors, 12, next => {
        if (disposed || key!==previous) return;
        setItems(next); setError(false); setLoading(false);
      }, () => { if (!disposed && key===previous) { setError(true); setLoading(false); } });
    }, () => {
      if (disposed) return;
      previous = '';
      stop(); setItems([]); setFollowingIds(null); setError(true); setLoading(false);
    });
    return () => { disposed = true; stopProfile(); stop(); };
  }, [db, userId, activityEnabled]);

  const followBack = async (notice: FollowNotice) => {
    if (pending) return;
    setPending(notice.userId);
    setActionError('');
    try {
      await setFollowing(db, appId, userId, { uid: notice.userId, username: notice.username }, true);
    } catch {
      setActionError('Could not follow back. Please try again.');
    } finally { setPending(null); }
  };

  const visible = items.filter(item=>!muted(item,preferences.value));
  const portraits = useCommunityPortraits(db, appId, [...notices, ...visible].map(item => item.userId));
  const reactionNotices = notices.filter(notice => notice.kind && notice.activityId);
  const followNotices = notices.filter(notice => !notice.kind);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const dismiss = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', dismiss);
    return () => { document.removeEventListener('keydown', dismiss); if (previous?.isConnected) previous.focus(); };
  }, [onClose]);

  return createPortal(
    <div className="anilog-scrim fixed inset-0 z-[120]" onClick={onClose}>
      <motion.aside initial={{ opacity: 0, x: 8, y: -4 }} animate={{ opacity: 1, x: 0, y: 0 }} className="anilog-glass absolute right-3 top-20 flex max-h-[calc(100dvh-6rem)] w-[min(420px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl text-gray-100" onClick={event => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-white/5 p-4"><h2 className="text-lg font-bold text-white">Notifications</h2><button autoFocus aria-label="Close notifications" title="Close notifications" onClick={onClose} className="anilog-toolbar-icon"><CloseIcon size={17} /></button></div>
        <div className="overflow-y-auto p-2">
          {preferences && <details className="inbox-options">
            <summary>Notification preferences</summary>
            <div>{Object.entries(categories).map(([key,label])=><label key={key}>
              <input type="checkbox" checked={!preferences.value.disabled.includes(key)} onChange={()=>preferences.toggleCategory(key)}/>{label}
            </label>)}</div>
            <p>{preferences.error || 'Applies to this account on this browser. Manage muted people and series in Community.'}</p>
          </details>}
          {noticeError && <p role="alert" className="px-3 py-2 text-sm text-gray-400">Notifications could not be loaded.</p>}
          {reactionNotices.length > 0 && <section aria-label="Activity notifications" className="border-b border-white/10 pb-2">
            <h3 className="px-3 pt-2 text-xs font-bold text-gray-400">Activity on your posts</h3>
            {reactionNotices.map(notice => <button key={notice.id} type="button" onClick={() => { onClose(); onOpenActivity(notice.activityId); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-gray-300 hover:bg-white/5">
              <CommunityAvatar name={notice.username} portrait={portraits[notice.userId]} />
              <span className="min-w-0 break-words">
                <b className="text-white">{notice.username}</b>{notice.kind === 'like' ? ' liked your activity' : ' replied to your activity'}
                <ActivityTime timestamp={notice.timestamp} className="block text-xs text-gray-400" />
              </span>
            </button>)}
          </section>}
          {followNotices.length > 0 && <section aria-label="Follow notifications" className="border-b border-white/10 pb-2">
            <h3 className="px-3 pt-2 text-xs font-bold text-gray-400">Follows</h3>
            {actionError && <p role="alert" className="px-3 py-2 text-sm text-rose-300">{actionError}</p>}
            {followNotices.map(notice => <div key={notice.id} className="flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 hover:bg-white/5">
              <button type="button" onClick={() => { onClose(); openUserProfile({ uid: notice.userId, username: notice.username }); }} className="flex min-w-0 flex-1 items-center gap-3 text-left text-sm text-gray-300">
                <CommunityAvatar name={notice.username} portrait={portraits[notice.userId]} />
                <span className="min-w-0 break-words">
                  {notice.direction === 'outgoing' ? 'You followed ' : ''}<b className="text-white">{notice.username}</b>{notice.direction === 'incoming' ? ' followed you' : ''}
                  {notice.timestamp && <ActivityTime timestamp={notice.timestamp} className="block text-xs text-gray-400" />}
                </span>
              </button>
              {notice.direction === 'incoming' && following && (following.includes(notice.userId)
                ? <span className="text-xs text-gray-400">Following</span>
                : <button type="button" aria-label={`Follow back ${notice.username}`} disabled={pending !== null} onClick={() => void followBack(notice)} className="rounded-lg bg-blue-500/20 px-2.5 py-1.5 text-xs font-semibold text-blue-200 hover:bg-blue-500/30 disabled:opacity-50">{pending === notice.userId ? 'Following...' : 'Follow back'}</button>)}
            </div>)}
          </section>}
          {!activityEnabled ? !notices.length && <p className="p-5 text-sm text-gray-400">No visible notifications.</p> : loading ? <p className="p-8 text-center text-sm text-gray-500">Loading activity…</p> : error ? <p role="alert" className="p-8 text-center text-sm text-gray-400">Activity could not be loaded.</p> : visible.length ? visible.map(item => <button key={item.id} onClick={() => { onClose(); onOpenActivity(item.id); }} className="flex w-full items-start gap-3 rounded-lg p-3 text-left transition-colors hover:bg-white/5"><CommunityAvatar name={item.username} portrait={portraits[item.userId]} /><span className="min-w-0"><span className="block text-xs leading-relaxed text-gray-300"><b className="text-white">{item.username || 'Someone'}</b> {item.context || item.type} {preferences.value.watching.some(x=>x.id===topicFor(item)?.id) && <small className="text-amber-200">★ </small>}<ActivityMediaBadge mediaId={activityTitle(item)?.kitsuId} /><b className="text-blue-300">{item.animeTitle}</b></span><ActivityTime timestamp={item.timestamp} className="mt-1 block text-xs text-gray-400" /></span></button>) : <div className="p-10 text-center"><BellIcon className="mx-auto h-6 w-6 text-gray-700" /><p className="mt-3 text-sm font-bold text-gray-400">No recent activity</p><p className="mt-1 text-xs text-gray-600">New activity from people you follow appears here.</p></div>}
        </div>
        <div className="grid shrink-0 grid-cols-2 divide-x divide-white/10 border-t border-white/10 text-xs font-semibold">
          <button type="button" onClick={() => { onClose(); onReleaseNotes(); }} className="min-h-11 text-gray-200 hover:bg-white/5">What’s new</button>
          <button type="button" onClick={() => { setPage('social'); onClose(); }} className="min-h-11 text-blue-300 hover:bg-white/5">Open community</button>
        </div>
      </motion.aside>
    </div>, document.body
  );
}

function HeaderTools({ guestMode, setPage, onCommands, onNotifications, unreadNotifications = false }) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  const tools = [
    { label: 'Quick search', Icon: SearchIcon, action: onCommands },
    { label: 'Schedule', Icon: ScheduleIcon, action: () => setPage('schedule') },
    ...(!guestMode ? [{ label: 'Notifications', Icon: BellIcon, action: onNotifications, unread: unreadNotifications }] : []),
  ];
  const unreadDot = <span aria-hidden="true" className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-400 ring-2 ring-[#0b0d10]" />;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onPointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [isOpen]);

  return (
    <>
      <div className="hidden items-center space-x-2 sm:flex">
        {tools.map(({ label, Icon, action, unread }) => <motion.button key={label} whileTap={{ scale: 0.97 }} onClick={action} title={label} aria-label={unread ? 'Notifications, unread' : label} className="anilog-toolbar-icon relative"><Icon className="w-5 h-5" />{unread && unreadDot}</motion.button>)}
      </div>
      <div ref={menuRef} className="relative sm:hidden">
        <motion.button ref={triggerRef} type="button" whileTap={{ scale: 0.97 }} onClick={() => setIsOpen(open => !open)} title="More tools" aria-label={unreadNotifications ? 'More tools, unread notifications' : 'More tools'} aria-expanded={isOpen} aria-controls="header-tools-menu" className="anilog-toolbar-icon relative"><MenuIcon className="h-5 w-5" />{unreadNotifications && unreadDot}</motion.button>
        {isOpen && <nav id="header-tools-menu" aria-label="More tools" className="anilog-glass anilog-popover absolute right-0 top-full z-50 mt-2 w-48 rounded-2xl p-2">
          {tools.map(({ label, Icon, action, unread }) => <button key={label} type="button" aria-label={unread ? 'Notifications, unread' : undefined} onClick={() => { setIsOpen(false); triggerRef.current?.focus(); action(); }} className="relative flex w-full items-center gap-3 rounded-lg p-3 text-left text-sm text-gray-300 hover:bg-white/10 hover:text-white"><Icon className="h-5 w-5" />{label}{unread && unreadDot}</button>)}
        </nav>}
      </div>
    </>
  );
}

// --- Main App Component ---
export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = useState(null);
  const [userId, setUserId] = useState(null);
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(Boolean(auth));
  const [viewTargetUser, setViewTargetUser] = useState(null);
  const page = getPageFromPath(location.pathname);
  const sharedTitle = page === 'search' ? sharedTitleId(new URLSearchParams(location.search).get('title')) : '';
  const [guestPreference, setGuestMode] = useState(() => !auth || sessionStorage.getItem('anilog_guest') === 'true');
  const [signInTitle, setSignInTitle] = useState('');
  const guestMode = guestPreference || (!loading && Boolean(sharedTitle) && signInTitle !== sharedTitle && (!currentUser || currentUser.isAnonymous));
  const steamStatus = useSteamConnection(db, appId, guestMode ? null : userId);
  const ownGames = useGameLogs(db, appId, !guestMode && ['home', 'stats', 'user_profile', 'search'].includes(page) ? userId : null);
  const { error: publicLibraryError, catalogue: myCatalogue, filler: ownFillerPreview } = usePublicLibrary(db, appId, guestMode ? null : userId);
  const ownIdentity = useProfileIdentity(db, appId, guestMode ? null : userId);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastId = useRef(0);
  const [isCmdOpen, setIsCmdOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [releaseReader, setReleaseReader] = useState<string | null>(null);
  const closeNotifications = useCallback(() => setIsNotificationsOpen(false), []);
  const followInbox = useFollowInbox(db, appId, guestMode ? null : userId, isNotificationsOpen);
  const targetProfileUid = useMemo(() => {
    if (page !== 'user_profile') return null;
    try {
      return decodeURIComponent(location.pathname.slice('/users/'.length));
    } catch {
      return null;
    }
  }, [location.pathname, page]);

  useEffect(() => {
    const [baseTitle, description] = PAGE_META[page] || PAGE_META.home;
    const title = page === 'user_profile' && viewTargetUser?.uid === targetProfileUid && viewTargetUser?.username
      ? `${viewTargetUser.username} on AniLog`
      : baseTitle;
    document.title = title;

    const descriptionMeta = document.querySelector('meta[name="description"]');
    descriptionMeta?.setAttribute('content', description);
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', title);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', description);
    document.querySelector('meta[property="twitter:title"]')?.setAttribute('content', title);
    document.querySelector('meta[property="twitter:description"]')?.setAttribute('content', description);

    const canonicalUrl = `https://anilog.app${page === 'search' ? '/search' : location.pathname}`;
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', canonicalUrl);
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', canonicalUrl);
    document.querySelector('meta[property="twitter:url"]')?.setAttribute('content', canonicalUrl);
  }, [location.pathname, page, targetProfileUid, viewTargetUser?.uid, viewTargetUser?.username]);

  const setPage = useCallback((nextPage) => {
    navigate(PAGE_PATHS[nextPage] || '/');
  }, [navigate]);

  const openUserProfile = useCallback((targetUser, customize = false) => {
    if (!targetUser?.uid) return;
    setViewTargetUser(targetUser);
    navigate(`/users/${encodeURIComponent(targetUser.uid)}`, { state: customize ? { customize: true } : null });
  }, [navigate]);

  const enterGuestMode = useCallback(() => {
    sessionStorage.setItem('anilog_guest', 'true');
    setGuestMode(true);
    setSignInTitle('');
    if (!sharedTitle) navigate('/search');
  }, [navigate, sharedTitle]);

  const leaveGuestMode = useCallback(() => {
    sessionStorage.removeItem('anilog_guest');
    setGuestMode(false);
    if (sharedTitle) setSignInTitle(sharedTitle);
    else navigate('/');
  }, [navigate, sharedTitle]);
  
  // Persistent State
  const [themeId, setThemeId] = useState(() => {
    const saved = localStorage.getItem('anilog_theme');
    return Object.hasOwn(THEMES, saved) ? saved : 'neon';
  });
  const [viewMode, setViewMode] = useState(() => localStorage.getItem('anilog_view') || 'grid');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('anilog_sidebar_collapsed') === 'true');
  const [density, setDensity] = useState(() => localStorage.getItem('anilog_density') || 'comfortable');
  const [showQuickTip, setShowQuickTip] = useState(() => localStorage.getItem('anilog_quick_tip') !== 'false');
  const [showTrail, setShowTrail] = useState(() => localStorage.getItem('anilog_trail') !== 'false');
  const [showAmbient, setShowAmbient] = useState(() => localStorage.getItem('anilog_ambient') !== 'false');
  const [backdrop, setBackdrop] = useState(() => localStorage.getItem('anilog_backdrop') === 'graphite' ? 'graphite' : 'tinted');
  const [reduceEffects, setReduceEffects] = useState(() => localStorage.getItem('anilog_reduce_motion') === 'true');
  const { surface, setSurface } = useSurfaceSettings();
  const [solidSurfaces, setSolidSurfaces] = useState(() => localStorage.getItem('anilog_solid_surfaces') === 'true');
  const systemReducedMotion = useReducedMotion();
  const reducedMotion = reduceEffects || systemReducedMotion;
  useEffect(() => {
    document.documentElement.toggleAttribute('data-anilog-reduce-motion', reduceEffects);
    localStorage.setItem('anilog_reduce_motion', String(reduceEffects));
    return () => document.documentElement.removeAttribute('data-anilog-reduce-motion');
  }, [reduceEffects]);
  useEffect(() => {
    document.documentElement.toggleAttribute('data-anilog-solid', solidSurfaces);
    localStorage.setItem('anilog_solid_surfaces', String(solidSurfaces));
    return () => document.documentElement.removeAttribute('data-anilog-solid');
  }, [solidSurfaces]);
  useEffect(() => { localStorage.setItem('anilog_ambient', String(showAmbient)); }, [showAmbient]);
  useEffect(() => { localStorage.setItem('anilog_backdrop', backdrop); }, [backdrop]);
  const appearanceError = usePrivateAppearance(db, appId, guestMode ? null : userId,
    { themeId, viewMode, density, showTrail, showQuickTip, sidebarCollapsed }, values => {
      if (THEMES[values.themeId]) setThemeId(values.themeId);
      if (['grid', 'list', 'journal'].includes(values.viewMode)) setViewMode(values.viewMode);
      if (['comfortable', 'compact'].includes(values.density)) setDensity(values.density);
      if (typeof values.showTrail === 'boolean') setShowTrail(values.showTrail);
      if (typeof values.showQuickTip === 'boolean') setShowQuickTip(values.showQuickTip);
      if (typeof values.sidebarCollapsed === 'boolean') setSidebarCollapsed(values.sidebarCollapsed);
    });

  // Effects to save state
  useEffect(() => localStorage.setItem('anilog_theme', themeId), [themeId]);
  useEffect(() => localStorage.setItem('anilog_view', viewMode), [viewMode]);
  useEffect(() => localStorage.setItem('anilog_sidebar_collapsed', String(sidebarCollapsed)), [sidebarCollapsed]);
  useEffect(() => localStorage.setItem('anilog_density', density), [density]);
  useEffect(() => localStorage.setItem('anilog_quick_tip', String(showQuickTip)), [showQuickTip]);
  useEffect(() => localStorage.setItem('anilog_trail', String(showTrail)), [showTrail]);

  // Global Keybind for Command Palette
  useEffect(() => {
      const down = (e) => {
          if (e.defaultPrevented || e.isComposing || document.querySelector('dialog[open], [aria-modal="true"]:not([aria-label="Quick search"])')) return;
          if (e.key === '/' && !e.altKey && !e.metaKey && !e.ctrlKey && !e.target?.closest?.('input,textarea,select,[contenteditable]')) {
              e.preventDefault();
              setIsCmdOpen(true);
          }
          if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              setIsCmdOpen((open) => !open);
          }
          if (e.key === 'Escape') setIsCmdOpen(false);
      }
      document.addEventListener('keydown', down);
      return () => document.removeEventListener('keydown', down);
  }, []);

  const showToast = useCallback((message: string, type = 'success', action?: ToastAction) => {
      const id = ++toastId.current;
      setToasts(prev => [...(action ? prev.filter(toast => !toast.action) : prev), { id, message, type, action }]);
      if (!action) setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3000);
  }, []);

  // Resolve shared/refreshed profile URLs without relying on in-memory state.
  useEffect(() => {
    if (page !== 'user_profile' || !db) return;
    const targetUid = targetProfileUid;
    if (!targetUid) {
      setViewTargetUser(null);
      navigate('/social', { replace: true });
      return;
    }
    setViewTargetUser(null);

    let active = true;
    getDoc(doc(db, `artifacts/${appId}/public/data/users/${targetUid}`))
      .then((snapshot) => {
        if (!active) return;
        if (snapshot.exists()) {
          setViewTargetUser({ ...snapshot.data(), uid: targetUid });
        } else {
          showToast('User profile not found.', 'error');
          navigate('/social', { replace: true });
        }
      })
      .catch(() => {
        if (!active) return;
        showToast('Could not load that profile.', 'error');
        navigate('/social', { replace: true });
      });

    return () => { active = false; };
  }, [targetProfileUid, navigate, page, showToast]);

  const triggerConfetti = useCallback(() => {
      const colors = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#ec4899'];
      for (let i = 0; !reducedMotion && i < 18; i++) {
        const el = document.createElement('div');
        el.className = 'pointer-events-none fixed w-2 h-2 rounded-sm z-[100]';
        el.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
        el.style.left = Math.random() * 100 + 'vw';
        el.style.top = '-20px';
        document.body.appendChild(el);
        const anim = el.animate([
          { transform: 'translateY(0) rotate(0deg)', opacity: 1 },
          { transform: `translateY(100vh) rotate(${Math.random() * 720}deg)`, opacity: 0 }
        ], {
          duration: 900 + Math.random() * 500,
          easing: 'cubic-bezier(0,0,0.2,1)'
        });
        anim.onfinish = () => el.remove();
      }
      showToast("🎉 Activity Completed! 🎉", "success");
  }, [reducedMotion, showToast]);

  const removeToast = (id) => setToasts(prev => prev.filter(t => t.id !== id));

  const theme = THEMES[themeId];

  // --- Animation Styles & Scrollbar Injection ---
  useEffect(() => {
    const style = document.createElement("style");
    style.innerHTML = `
      @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
      .animate-pulse-fast { animation: pulse 1.5s cubic-bezier(0.4, 0, 0.6, 1) infinite; }
      input[type=number]::-webkit-inner-spin-button, input[type=number]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
      input[type=number] { -moz-appearance: textfield; }
      .custom-scrollbar::-webkit-scrollbar { width: 4px; }
      .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
      .custom-scrollbar::-webkit-scrollbar-thumb { background: #333; border-radius: 10px; }
      .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: ${theme.scrollbarThumb}; }
    `;
    document.head.appendChild(style);
    return () => { document.head.removeChild(style); };
  }, [theme.scrollbarThumb]);

  // --- Auth Initialization ---
  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }
    let active = true;
    let authVersion = 0;
    let unsubscribe = () => {};
    const initializeAuth = async () => {
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch (error) {
        console.error("Error setting persistence:", error);
      }
      if (!active) return;
      unsubscribe = onAuthStateChanged(auth, async (user) => {
          if (!active) return;
          const version = ++authVersion;
          const isCurrent = () => active && version === authVersion;
          setLoading(true);
          if (user) {
            if (!user.isAnonymous) {
              sessionStorage.removeItem('anilog_guest');
              setGuestMode(false);
            }
            setCurrentUser(user);
            setUserId(user.uid);

            try {
              const userDocRef = doc(db, `artifacts/${appId}/public/data/users/${user.uid}`);
              const userDocSnap = await getDoc(userDocRef);
              if (!isCurrent()) return;

              if (userDocSnap.exists()) {
                const userData = userDocSnap.data();
                // Email belongs in Firebase Authentication, not in a publicly
                // readable profile document. Clean up legacy profiles when
                // their owner next signs in.
                const searchKey = typeof userData.username === 'string' ? usernameSearchKey(userData.username) : '';
                const repairs = {
                  ...(userData.email ? { email: deleteField() } : {}),
                  ...(searchKey && searchKey !== userData.usernameSearch ? { usernameSearch: searchKey } : {}),
                };
                if (Object.keys(repairs).length) void updateDoc(userDocRef, repairs).catch(() => {});
                if (!isCurrent()) return;
                setUsername(userData.username || (user.email ? user.email.split("@")[0] : "Guest"));
              } else if (!user.isAnonymous) {
                const newUsername = user.email ? user.email.split("@")[0] : "User";
                await setDoc(userDocRef, {
                  uid: user.uid,
                  username: newUsername,
                  usernameSearch: usernameSearchKey(newUsername),
                  createdAt: serverTimestamp(),
                  friends: [],
                });
                if (!isCurrent()) return;
                setUsername(newUsername);
              } else {
                setUsername("Guest");
              }
            } catch (error) {
              if (!isCurrent()) return;
              console.error("Error fetching/creating user profile:", error);
              setUsername(user.email ? user.email.split("@")[0] : "Guest");
            }
          } else {
            setCurrentUser(null);
            setUserId(null);
            setUsername("");
          }
          if (isCurrent()) setLoading(false);
        });
    };
    initializeAuth().catch((error) => {
      console.error("Error initializing auth:", error);
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleLogout = async () => {
    if (!auth) return;
    try {
      await signOut(auth);
      setPage("home");
      showToast("Logged out successfully");
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  if (loading && !guestMode) {
      return (
          <div className="flex items-center justify-center min-h-screen bg-[#050505] text-white overflow-hidden relative">
                <StarField active={true} />
                <div className="flex flex-col items-center z-10">
                    <div className="relative w-24 h-24 mb-8">
                        <div className="absolute inset-0 rounded-full border-t-4 border-blue-500 animate-spin"></div>
                        <div className="absolute inset-2 rounded-full border-b-4 border-purple-500 animate-spin-slow"></div>
                        <div className="absolute inset-4 rounded-full border-r-4 border-emerald-500 animate-pulse"></div>
                    </div>
                    <h1 className="text-4xl font-black tracking-tighter mb-2 bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-purple-400">
                        {APP_NAME}
                    </h1>
                    <p className="text-gray-500 font-mono text-xs uppercase tracking-[0.3em] animate-pulse">Initializing Systems...</p>
                </div>
            </div>
        );
    }

  if (!guestMode && (!currentUser || currentUser.isAnonymous)) {
    if (!auth || !db) {
      return <div className="grid min-h-screen place-items-center bg-[#0b0d10] px-6 text-center text-white"><div className="max-w-md"><h1 className="text-2xl font-bold">Sign-in unavailable</h1><p role="status" className="mt-3 text-sm text-gray-400">Firebase is not configured or could not initialize. You can still browse anime as a guest.</p><button onClick={enterGuestMode} className="mt-6 rounded-lg bg-white px-5 py-3 text-sm font-bold text-black">Explore as Guest</button></div></div>;
    }
    return (
      <>
        <PreviewBanner />
        <Suspense fallback={<PageLoadingFallback />}>
          <AuthPage db={db} setPage={nextPage => { setSignInTitle(''); if (!sharedTitle && !(page === 'profile' && new URLSearchParams(location.search).has('steam'))) setPage(nextPage); }} showToast={showToast} onContinueGuest={enterGuestMode} />
        </Suspense>
      </>
    );
  }

  const renderPage = () => {
    if (!db && ['social', 'user_profile'].includes(page)) {
      return <div className="py-24 text-center"><h1 className="text-xl font-bold text-white">Community unavailable</h1><p role="status" className="mt-3 text-sm text-gray-400">Discover and Schedule are still available.</p><button onClick={() => setPage('search')} className="mt-5 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-black">Open Discover</button></div>;
    }
    const cataloguePage = <SearchPage key={userId || "guest"} library={myCatalogue} gameState={ownGames} openUserProfile={openUserProfile} db={db} userId={userId} username={username} showToast={showToast} onConfetti={triggerConfetti} onSignIn={auth ? leaveGuestMode : undefined} onDismissSharedTitle={guestMode ? enterGuestMode : undefined} readOnly={guestMode} />;
    switch (page) {
      case "home": return guestMode
        ? cataloguePage
        : <HomePage key={userId} db={db} userId={userId} username={username} showToast={showToast} gameLogs={ownGames.entries} />;
      case "search": return cataloguePage;
      case "stats": return guestMode
        ? cataloguePage
        : <StatsPage key={userId} db={db} userId={userId} username={username} gameState={ownGames} showToast={showToast} />;
      case "social": return guestMode
        ? cataloguePage
        : <SocialPage key={userId} db={db} userId={userId} username={username} showToast={showToast} openUserProfile={openUserProfile} />;
      case "schedule": return <SchedulePage db={db} userId={userId} username={username} readOnly={guestMode} />;
      case "profile": return guestMode
        ? cataloguePage
        : <ProfilePage key={userId} db={db} userId={userId} username={username} setUsername={setUsername} showToast={showToast} steamStatus={steamStatus} openUserProfile={openUserProfile} />;
      case "user_profile": return viewTargetUser && viewTargetUser.uid === targetProfileUid
        ? <UserProfilePage key={targetProfileUid} db={db} currentUserId={userId} currentUsername={username} targetUser={viewTargetUser} showToast={showToast} setPage={setPage} onLogout={handleLogout} readOnly={guestMode} customize={location.state?.customize === true} gameLogs={ownGames.entries} ownFillerPreview={targetProfileUid === userId ? ownFillerPreview : null} />
        : <div className="py-24 text-center text-gray-500">Loading profile…</div>;
      default: return <HomePage db={db} userId={userId} username={username} showToast={showToast} gameLogs={ownGames.entries} />;
    }
  };

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion={reducedMotion ? 'always' : 'never'}>
      <ThemeContext.Provider value={{ theme, setThemeId, viewMode, setViewMode, showTrail, setShowTrail, setPage, sidebarCollapsed, setSidebarCollapsed, density, setDensity, showQuickTip, setShowQuickTip, showAmbient, setShowAmbient, backdrop, setBackdrop, reduceEffects, setReduceEffects, solidSurfaces, setSolidSurfaces, surface, setSurface }}>
      <div className="min-h-screen bg-[#050505] text-gray-100 font-sans flex flex-col relative overflow-x-clip selection:bg-white/20" style={{ '--scene-accent': theme.scrollbarThumb } as React.CSSProperties}>
        <ToastContainer toasts={toasts.filter(toast => !toast.action || (!guestMode && toast.action.userId === userId))} removeToast={removeToast} />
        <CommandPalette library={myCatalogue} games={ownGames.entries} isOpen={isCmdOpen} onClose={() => setIsCmdOpen(false)} setPage={setPage} setThemeId={setThemeId} userId={guestMode ? null : userId} />
        
        {!guestMode && userId && <ReleaseNotes db={db} appId={appId} key={userId} uid={userId}
          automatic={page === 'home' && !isCmdOpen && !isNotificationsOpen}
          requested={releaseReader === userId} onClose={() => setReleaseReader(null)} />}
        {isNotificationsOpen && !guestMode && <NotificationCenter key={userId} preferences={followInbox.preferences} onReleaseNotes={() => setReleaseReader(userId)} db={db} userId={userId} onClose={closeNotifications} setPage={setPage} openUserProfile={openUserProfile} onOpenActivity={id => navigate(`/social?activity=${encodeURIComponent(id)}`)} notices={followInbox.notices} noticeError={followInbox.error} />}
        <div className="anilog-backdrop" data-backdrop={backdrop} aria-hidden="true" />
        <StarField active={showAmbient && !surface.black && !reducedMotion} />
        <MouseTrail themeId={themeId} active={showTrail && !surface.black && !reducedMotion} />

        <PreviewBanner />

        <header className="anilog-header sticky top-0 z-30">
          <nav className="container mx-auto px-4 py-3 flex flex-wrap gap-x-1 gap-y-2 justify-between items-center">
            <button type="button" aria-label="AniLog home" className={`text-2xl font-black text-transparent bg-clip-text bg-gradient-to-br ${theme.gradient} tracking-tight cursor-pointer drop-shadow-sm flex items-center gap-2`} onClick={() => setPage(guestMode ? 'search' : 'home')}>
              {APP_NAME}
            </button>
            <div className="ml-auto flex shrink-0 items-center space-x-0.5 sm:space-x-2">
              <HeaderTools guestMode={guestMode} setPage={setPage} onCommands={() => setIsCmdOpen(true)} onNotifications={() => setIsNotificationsOpen(true)} unreadNotifications={followInbox.unread} />
              {!guestMode && <motion.button whileTap={{ scale: 0.97 }} onClick={() => openUserProfile({ uid: userId, username })} title="Profile" aria-label="Profile" className={`anilog-toolbar-icon ${page === "user_profile" && targetProfileUid === userId ? `bg-white/10 text-white ${theme.glow}` : ""}`}>
                {ownIdentity.identity.avatar.url ? <IdentityImage image={ownIdentity.identity.avatar} className="h-6 w-6 rounded-full" /> : <ProfileIcon />}
              </motion.button>}
              {guestMode && <motion.button whileTap={{ scale: 0.97 }} onClick={leaveGuestMode} title="Sign in" className="anilog-toolbar-icon">
                <LogoutIcon />
              </motion.button>}
            </div>
          </nav>
        </header>

        {guestMode && (
          <div className="z-20 border-b border-blue-500/20 bg-blue-500/10 px-4 py-2 text-center text-xs text-blue-200">
            You’re exploring in read-only guest mode. <button onClick={leaveGuestMode} className="font-bold text-white underline underline-offset-2">Sign in or create an account</button> to track your library.
          </div>
        )}

        <main className={`flex-grow min-w-0 w-full container mx-auto p-4 pb-32 z-10 ${density === "compact" ? "sm:px-3" : "sm:px-4"}`}>
          {publicLibraryError && <p role="status" className="text-sm text-amber-300 mb-4">{publicLibraryError}</p>}
          {appearanceError && <p role="status" className="text-sm text-amber-300 mb-4">{appearanceError}</p>}
          <div key={page} className="anilog-page">
            <Suspense fallback={<PageLoadingFallback />}>
              {renderPage()}
            </Suspense>
          </div>
          
        </main>

        {/* Floating Magnetic Navigation Dock */}
        <div className="fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 max-w-[calc(100%-1rem)]">
          <div className="anilog-glass anilog-dock">
            {(guestMode ? ['search'] : ['home', 'search', 'social', 'stats']).map((navItem) => {
              const isActive = page === navItem;
              return (
                  <motion.button 
                      key={navItem}
                      title={{home:"Home",search:"Discover",social:"Social",schedule:"Schedule",stats:"Stats"}[navItem]}
                      aria-label={{home:"Home",search:"Discover",social:"Social",schedule:"Schedule",stats:"Stats"}[navItem]}
                      aria-current={isActive ? "page" : undefined}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => setPage(navItem)} 
                      className={`anilog-toolbar-icon relative shrink-0 ${isActive ? "text-white" : ""}`}
                  >
                      {isActive && (
                          <motion.div 
                              layoutId={reducedMotion ? undefined : "nav-glow"}
                              className="anilog-dock-selection absolute inset-0 rounded-full"
                              transition={{ duration: 0.25 }}
                          />
                      )}
                      <div className="relative z-10 [&>svg]:h-6 [&>svg]:w-6">
                          {navItem === 'home' && <HomeIcon />}
                          {navItem === 'search' && <SearchIcon />}
                          {navItem === 'social' && <SocialIcon />}
                          {navItem === 'stats' && <StatsIcon />}
                      </div>
                  </motion.button>
              )
            })}
          </div>
        </div>
      </div>
    </ThemeContext.Provider>
    </MotionConfig>
    </ErrorBoundary>
  );
}
