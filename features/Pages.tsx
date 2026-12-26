import { LibraryHealth, ChangeList, RestoreBackup } from './LibraryCare';
import { libraryIssues } from '../services/library-care';
import { TitleLibraryContext } from './TitleLibraryContext';
import { TileArtwork } from './TileArtwork';
import { Backlog } from './Backlog';
import { cataloguePicks, savedIndex, titleConnections } from '../services/backlog';
import { JournalView, MomentEditor } from './Moments';
import { readMoments, reviewFields, type Moment } from '../services/moments';
import { FeedControls, PostTools, ReplyBody, spoilerPrefix } from './SocialTools';
import { useSocialPreferences, muted, topicFor } from './useSocialPreferences';
import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useContext,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
} from "firebase/auth";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  collection,
  query,
  where,
  getDocs,
  limit,
  serverTimestamp,
  orderBy,
  addDoc,
  deleteDoc,
  runTransaction,
  getDocsFromServer,
  getDocFromServer,
  snapshotEqual,
  startAfter,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { 
    motion, 
    AnimatePresence, 
    LayoutGroup, 
    useReducedMotion,
} from "framer-motion";
import { 
  Search as SearchIcon, 
  X as CloseIcon, 
  Star as StarIcon,
  Play as PlayIcon,
  LayoutGrid as ViewGridIcon,
  List as ViewListIcon,
  Calendar as CalendarIcon,
  Dices as DiceIcon,
  Heart as HeartIcon,
  Download as DownloadIcon,
  Lock as LockIcon,
  User as UserIcon,
  Trash2 as TrashIcon,
  AlertTriangle as AlertTriangleIcon,
  RotateCcw as ResetIcon,
  MessageCircle as CommentIcon,
  Clock3 as ClockIcon,
  Copy as CopyIcon,
  Plus as PlusIcon,
  Minus as MinusIcon,
  ChevronDown as ChevronDownIcon,
  SlidersHorizontal as FiltersIcon,
} from 'lucide-react';
import {
  APP_NAME, KITSU_API_URL,
  StarField, ThemeContext, appId, auth,
  AnimeCard, AnimeCardSkeleton, AnimeCarouselSkeleton,
  DeciderModal, exportUserData,
  fetchMediaDetails, normalizeTitle,
} from "../App";
import { getAniListAiringSchedule, getAniListDiscovery, getAniListPersonalized, getAniListSeasonal, getAniListUserLists, getPopularAniListTitles, searchAniListTitles, type AniListImportScope } from "../services/anilist";
import { importChanges, planImport, importPayload, trackingDay, progressLimit, resetBackup } from "../services/tracking";
import { progressActivityData, saveQuickProgress } from '../services/quick-progress';
import { MediaFollowing } from './MediaFollowing';
import { activityTitle, mediaFollowingId } from '../services/media-following';
import { saveActivityInteraction } from '../services/activity-interactions';
import { VnJournal } from './VnJournal';
import { VnDiscovery } from './VnDiscovery';
import { steamStoreId, steamVnSearch } from '../services/steam-vns';
import { fetchVnDetails, browseVns, VN_FILTER_DEFAULTS, VN_LANGUAGES, VN_PLATFORMS, vnSynopsis } from '../services/vndb';
import { readVnJournal, validVnProgress, vnJournalFields } from '../services/vn-journal';
import { useLibraryBatch } from './useLibraryBatch';
import { MoreTitles } from './LibraryBatch';
import { OfflineSettings } from './Offline';
import { followedIds, followingPeople, FOLLOWER_ACTIVITY_AUDIENCE, groupProgressActivity, recentActivityId, subscribeCommunityActivity } from '../services/community-activity';
import { setFollowing } from '../services/follows';
import { isUsernameTaken, searchPeople, usernameSearchKey } from '../services/people-search';
import { getLibraryVisibility, libraryVisibilityLabels, type LibraryVisibility } from '../services/library-visibility';
import { loadAccountExport } from '../services/account-export';
import { CommunityAvatar, useCommunityPortraits } from './CommunityIdentity';
import { HomeResume } from './HomeResume';
import { HomeActivity } from './HomeActivity';
import { ActivityTime } from './ActivityTime';
import { MediaPoster } from './MediaPoster';
import { useDialogFocus } from './useDialogFocus';
import { sharedTitleId, titleLinkPath } from '../services/title-links';
import { findSimilarTitles, rankTitles } from '../services/title-search';
import { ActivityMediaBadge } from './ActivityMediaBadge';
import { LibraryGrid } from './LibraryGrid';
import { AccountAppearance } from './AccountAppearance';
import { airingHint, resumeQueue, libraryStatusCounts, homeStatusLabel, normalizeSavedViews } from '../services/home-library';
import { PublicProfileHeader, PublicProfileOverview, ProfileOwnerTools } from './PublicProfile';
import { ProfileCompare } from './ProfileCompare';
import { updateFranchise } from '../services/franchise-settings';
import { sharedUniverses, analyze, statsLibrary, runtimeFor, timeFor, exactTime } from '../services/analytics';
import { formatFillerEpisodes, parseFillerEpisodes } from '../services/anime-filler';
import { AnimeFillerEditor } from './AnimeFillerEditor';
import { useFranchiseCatalogue } from './useFranchiseCatalogue';
import { useProfileIdentity } from './useProfileIdentity';
import { ProfileIdentityEditor } from './ProfileIdentityEditor';
import { ProfileBio } from './ProfileBio';
import { ACCENTS, type SharedFillerSelection } from '../services/profile-identity';
import { PROFILE_STATUSES, compareProfileLibraries, gameTime, isGameId, isLegacyCompareAnime, profileEntry, profileLibrary, profileMediaId, profileMediaType, profileIsVn, profileProgress } from '../services/profile';
import { IdentityShowcase } from './ProfileShowcases';
const SteamPanel = React.lazy(() => import('./SteamPanel').then(m => ({ default: m.SteamPanel })));
import type { useSteamConnection } from './useSteamConnection';
import { GameDetails } from './GameDetails';
import { GameLibrary, gameGrid } from './GameLibrary';
import { gameCatalogue, gameTitle, searchGames, type GameTitle } from '../services/game-catalogue';
import { gameLibraryQuery, sharedGames } from '../services/game-library';
import { GamePrivacy } from './GamePrivacy';
import { MediumIcon, ScoreControl, LogSkeleton } from './TitleControls';
import { emptyFilters, filterResults, signalGenres } from '../services/discovery';
import { planTitle } from '../services/quick-plan';
import { DiscoverContext, BrowseRail, BrowseTile, ExploreDirectory, PlanButton, TitleFilters, scopes } from './DiscoverTools';
import { Dashboard, DashboardSettings, useDashboard } from './Dashboard';
import { ActivityHeatmap } from './ActivityHeatmap';
import { updateSelection, type BulkAction } from '../services/bulk-library';
import { useGameLogs, type GameEntry } from './useGameLogs';

const AnalyticsDashboard=React.lazy(()=>import('./Analytics').then(m=>({default:m.AnalyticsDashboard})));

export function AuthPage({ db, setPage, showToast, onContinueGuest }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [isLogin, setIsLogin] = useState(true);
  const [error, setError] = useState("");
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetPending, setResetPending] = useState(false);
  const sendingReset = useRef(false);

  const requestPasswordReset = async () => {
    if (sendingReset.current || resetSent) return;
    sendingReset.current = true;
    setResetPending(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setResetSent(true);
    } catch (err) {
      if (err.code === 'auth/user-not-found') setResetSent(true);
      else setError(err.code === 'auth/too-many-requests'
        ? 'Too many requests. Please try again later.'
        : 'Could not request a reset link. Check your email address and try again.');
    } finally {
      sendingReset.current = false;
      setResetPending(false);
    }
  };

  const handleAuthAction = async (e) => {
    e.preventDefault();
    setError("");
    if (resetMode) return requestPasswordReset();
    if (isLogin) {
      try {
        await signInWithEmailAndPassword(auth, email, password);
        setPage("home");
        showToast("Welcome back!", "success");
      } catch (err) {
        setError(err.message);
        showToast(err.message, "error");
      }
    } else {
      if (password.length < 6) { setError("Password must be at least 6 characters."); return; }
      if (!username.trim()) { setError("Please enter a username."); return; }
      try {
        if (await isUsernameTaken(db, appId, username)) { setError("Username taken."); showToast("Username taken", "error"); return; }
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        const user = userCredential.user;
        const userDocRef = doc(db, `artifacts/${appId}/public/data/users/${user.uid}`);
        await setDoc(userDocRef, { uid: user.uid, username: username.trim(), usernameSearch: usernameSearchKey(username), createdAt: serverTimestamp(), friends: [] });
        setPage("home");
        showToast("Account created!", "success");
      } catch (err) { setError(err.message); showToast(err.message, "error"); }
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen relative overflow-hidden">
      <StarField active={true} />
      <div className="anilog-glass relative w-full max-w-md p-8 space-y-8 rounded-3xl z-10">
        <div className="text-center space-y-2">
          <h1 className="text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-400 tracking-tighter">
            {APP_NAME}
          </h1>
          <p className="text-gray-400 text-sm">{resetMode ? 'Reset your password' : 'Track. Discover. Share.'}</p>
        </div>
        
        <form onSubmit={handleAuthAction} className="space-y-4">
          {!isLogin && !resetMode && (
            <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" required className="w-full px-5 py-4 bg-white/5 border border-white/10 rounded-2xl text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all" />
          )}
          {!resetSent && <input type="email" aria-label="Email" autoComplete="email" disabled={resetPending} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" required className="w-full px-5 py-4 bg-white/5 border border-white/10 rounded-2xl text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all" />}
          {!resetMode && <input type="password" aria-label="Password" autoComplete={isLogin ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" required className="w-full px-5 py-4 bg-white/5 border border-white/10 rounded-2xl text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all" />}
          {error && <p role="alert" className="text-sm text-red-400 text-center">{error}</p>}
          {resetSent ? <p role="status" className="text-sm text-gray-200">If an account matches that email, you’ll receive a reset link. Check your inbox and spam folder.</p> :
            <motion.button whileTap={{ scale: 0.95 }} type="submit" disabled={resetPending} className="w-full px-5 py-4 font-bold text-white bg-blue-600 rounded-2xl hover:bg-blue-500 transition-all shadow-lg shadow-blue-900/20 disabled:opacity-60">
              {resetMode ? (resetPending ? 'Sending…' : 'Send reset link') : isLogin ? "Sign In" : "Create Account"}
            </motion.button>}
          {isLogin && !resetMode && <button type="button" onClick={() => { setResetMode(true); setPassword(''); setError(''); }} className="block min-h-10 w-full text-sm text-gray-300 hover:text-white">Forgot password?</button>}
        </form>
        <button type="button" disabled={resetPending} onClick={() => {
          if (resetMode) { setResetMode(false); setResetSent(false); }
          else setIsLogin(!isLogin);
          setError("");
        }} className="min-h-10 w-full text-sm text-center text-gray-400 hover:text-white transition-colors disabled:opacity-60">
          {resetMode ? 'Back to Sign In' : isLogin ? "New to AniLog? Create Account" : "Already have an account? Sign In"}
        </button>
        <div className="flex items-center gap-3 text-[10px] uppercase tracking-widest text-gray-600"><span className="h-px flex-1 bg-white/10" />or<span className="h-px flex-1 bg-white/10" /></div>
        <button type="button" disabled={resetPending} onClick={onContinueGuest} className="w-full rounded-2xl border border-white/10 bg-white/5 px-5 py-4 text-sm font-bold text-gray-200 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-60">
          Explore as Guest
        </button>
      </div>
    </div>
  );
}

export function HomePage({ library, libraryError, gamesReady, db, userId, username, showToast, gameLogs = [] as GameEntry[] }) {
  const dashboard = useDashboard(userId);
  const { theme, viewMode, setViewMode, setPage } = useContext(ThemeContext);
  const myList=useMemo(()=>(library || []).map(profileEntry),[library]);
  const error=!library && libraryError;
  const loading=!library && !error;
  const [statusFilter, setStatusFilter] = useState("watching");
  const [mediaFilter, setMediaFilter] = useState("all"); // 'all' | 'anime' | 'vn'
  const [collectionFilter, setCollectionFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [selectedAnimeKitsuId, setSelectedAnimeKitsuId] = useState(null);
  const [selectedAnimeData, setSelectedAnimeData] = useState(null);
  const [resumeId, setResumeId] = useState<string | null>(null);
  const [pendingProgress, setPendingProgress] = useState<string[]>([]);
  const pendingProgressRef = useRef(new Set<string>());
  
  const [sortBy, setSortBy] = useState("updated");
  const [localQuery, setLocalQuery] = useState("");
  
  // Decider Modal
  const [showDecider, setShowDecider] = useState(false);
  const closeDecider = useCallback(() => setShowDecider(false), []);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [savedViews, setSavedViews] = useState(() => {
    try { return normalizeSavedViews(JSON.parse(localStorage.getItem(`anilog_saved_views_${userId}`) || '[]')); } catch { return []; }
  });

  const personalLibrary = useMemo(() => [...myList, ...gameLogs], [myList, gameLogs]);
  const statusTabs = ["watching", "completed", "planned", "paused", "dropped", "all"];

  useEffect(() => {
    if (!selectedAnimeKitsuId) return;
    const saved = personalLibrary.find(item => String(item.kitsuId || item.id) === String(selectedAnimeKitsuId));
    setSelectedAnimeData(saved || { kitsuId: selectedAnimeKitsuId });
    // The dialog hydrates public metadata independently of the saved log.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAnimeKitsuId]);

  const filteredList = useMemo(() => {
    let filtered = profileLibrary(personalLibrary, mediaFilter, statusFilter, localQuery, sortBy).items;

    if (collectionFilter === 'favorites') filtered = filtered.filter(item => item.favorite);
    if (collectionFilter === 'priority') filtered = filtered.filter(item => item.priority === 'high');
    if (collectionFilter === 'unrated') filtered = filtered.filter(item => !Number(item.score || 0));
    if (collectionFilter === 'stale') filtered = filtered.filter(item => ['watching', 'playing', 'replaying'].includes(item.status) && (Date.now() - Number(item.updatedAt || 0)) > 14 * 24 * 60 * 60 * 1000);
    if (tagFilter !== 'all') filtered = filtered.filter(item => Array.isArray(item.personalTags) && item.personalTags.includes(tagFilter));

    return filtered;
  }, [personalLibrary, statusFilter, sortBy, localQuery, mediaFilter, collectionFilter, tagFilter]);

  const handleQuickIncrement = useCallback(async (anime) => {
    if(!db || !userId) return;
    if (globalThis.navigator?.onLine===false) { showToast('Offline. Reconnect before logging progress.', 'error'); return; }
    const entryId = String(anime.id || anime.kitsuId || '');
    if (!entryId || pendingProgressRef.current.has(entryId)) return;
    pendingProgressRef.current.add(entryId);
    setPendingProgress(value => [...value, entryId]);
    try {
        const result = await saveQuickProgress(db, appId, userId, username, entryId, anime.kitsuId);
        if (!result) {
          showToast('This title is no longer available for quick progress.', 'error');
          return;
        }
        const { isVn, mediaType, progress, completed, title, undo } = result;
        showToast(
          completed
            ? `${title} completed!`
            : isVn ? `Marked ${progress}% of ${title}` : `Logged ${mediaType === 'manga' ? 'chapter' : 'episode'} ${progress} of ${title}`,
          'success',
          {
            label: 'Undo',
            userId,
            run: async () => {
              try {
                const reverted = await undo();
                showToast(reverted ? 'Progress undone.' : 'This log has changed since then.', reverted ? 'success' : 'error');
                return true;
              } catch (error) {
                console.error('Undo progress failed', error);
                showToast('Could not undo progress. Try Undo again.', 'error');
                return false;
              }
            },
          },
        );
    } catch(e) {
        console.error("Quick update failed", e);
        showToast('Could not log progress. Check your connection and try again.', 'error');
    } finally {
        pendingProgressRef.current.delete(entryId);
        setPendingProgress(value => value.filter(id => id !== entryId));
    }
  }, [db, userId, username, showToast]);

  useEffect(() => {
    try { localStorage.setItem(`anilog_saved_views_${userId}`, JSON.stringify(savedViews)); }
    catch { showToast('Saved views could not be stored on this device.', 'error'); }
  }, [savedViews, userId, showToast]);

  const saveCurrentView = () => {
    const config = { statusFilter, mediaFilter, collectionFilter, tagFilter, sortBy, viewMode };
    if (savedViews.some(view => Object.entries(config).every(([key, value]) => view.config[key] === value))) { showToast('This view is already saved.'); return; }
    const parts = [statusFilter, mediaFilter !== 'all' ? mediaFilter : null, collectionFilter !== 'all' ? collectionFilter : null, tagFilter !== 'all' ? `#${tagFilter}` : null].filter(Boolean);
    setSavedViews(current => [...current.slice(-4), { id: Date.now(), name: parts.join(' · '), config }]);
    showToast('Library view saved.');
  };

  const applySavedView = (view) => {
    setStatusFilter(view.config.statusFilter); setMediaFilter(view.config.mediaFilter); setCollectionFilter(view.config.collectionFilter); setTagFilter(view.config.tagFilter); setSortBy(view.config.sortBy); setViewMode(view.config.viewMode);
  };

  const [bulkBusy, setBulkBusy] = useState(false);
  const selectedSet=useMemo(()=>new Set(selectedIds),[selectedIds]);
  const selected = useMemo(() => selectedSet.size ? filteredList.filter(entry => selectedSet.has(entry.id)) : [], [filteredList, selectedSet]);
  const gameCount = selected.filter(entry => isGameId(entry.id)).length;
  const runBulkUpdate = async (action: BulkAction) => {
    if (bulkBusy || !selected.length || selected.length > 100) return;
    if (globalThis.navigator?.onLine===false) { showToast('Offline. Reconnect before updating titles.', 'error'); return; }
    setBulkBusy(true);
    try {
      const undo = await updateSelection(db, appId, userId, selected, action);
      showToast(`Updated ${selected.length} ${selected.length === 1 ? 'title' : 'titles'}.`, 'success', undo ? {
        label: 'Undo', userId,
        run: async () => {
          try {
            const restored = await undo();
            showToast(restored ? 'Changes undone.' : 'A title changed since then. Nothing was undone.', restored ? 'success' : 'error');
            return true;
          } catch {
            showToast('Could not restore your selection. Try Undo again.', 'error');
            return false;
          }
        },
      } : undefined);
      setSelectedIds([]); setSelectionMode(false);
    } catch (error) {
      console.error(error);
      showToast('Could not update the selection. Check for changes and try again.', 'error');
    } finally { setBulkBusy(false); }
  };

  const batch=useLibraryBatch(JSON.stringify([statusFilter,mediaFilter,collectionFilter,tagFilter,sortBy,localQuery,viewMode]));
  const libraryCards = useMemo(() => viewMode==='journal' && !selectionMode ? [] : filteredList.slice(0,batch.limit).map((anime) => (
                    <div key={anime.id} className="relative">{selectionMode && <button onClick={() => setSelectedIds(current => current.includes(anime.id) ? current.filter(id => id !== anime.id) : [...current, anime.id])} aria-label={"Select " + anime.title} aria-pressed={selectedSet.has(anime.id)} className={`absolute left-2 top-2 z-30 grid h-7 w-7 place-items-center rounded-md border text-xs font-black shadow-lg ${selectedSet.has(anime.id) ? 'border-blue-400 bg-blue-500 text-white' : 'border-white/30 bg-black/70 text-transparent'}`}>✓</button>}<AnimeCard
                        key={anime.id}
                        anime={anime}
                        catalogueMeta={anime.mediaType === 'game' ? { mediaLabel: 'Game' } : undefined}
                        onCardClick={() => selectionMode ? setSelectedIds(current => current.includes(anime.id) ? current.filter(id => id !== anime.id) : [...current, anime.id]) : setSelectedAnimeKitsuId(anime.kitsuId)}
                        onQuickIncrement={!selectionMode && anime.status === 'watching' ? () => handleQuickIncrement(anime) : undefined}
                        incrementPending={pendingProgress.includes(String(anime.id))}
                        viewMode={viewMode === 'journal' ? 'list' : viewMode}
                    /></div>
                )), [batch.limit, filteredList, selectionMode, selectedSet, viewMode, handleQuickIncrement, pendingProgress]);

  const gridVariants = { hidden: { opacity: 0 }, show: { opacity: 1 } };

  const plannedList = useMemo(() => profileLibrary(personalLibrary, mediaFilter, 'planned').items, [personalLibrary, mediaFilter]);
  const availableTags = useMemo(() => [...new Set<string>(myList.flatMap(item => Array.isArray(item.personalTags) ? item.personalTags : []))].sort(), [myList]);
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    return hour < 12 ? "Good Morning" : hour < 18 ? "Good Afternoon" : "Good Evening";
  }, []);
  const [airings, setAirings] = useState<Record<string,any>>({});

  const resumeEntries = useMemo(() => resumeQueue(personalLibrary, mediaFilter).map(entry => {
    const key = profileMediaId(entry);
    const slot = Object.hasOwn(airings,key) ? airings[key] : entry.nextAiringEpisode ?? entry.attributes?.nextAiringEpisode;
    return {...entry, airingHint:airingHint(entry, Date.now(), slot), expiresAt:Number(slot?.airingAt)*1000};
  }), [personalLibrary, mediaFilter, airings]);
  useEffect(() => {
    const times = resumeEntries.filter(e=>e.airingHint).map(e=>e.expiresAt);
    if (!times.length) return;
    const timer = setTimeout(()=>setAirings(slots=>({...slots})), Math.min(86400000, Math.max(1, Math.min(...times)-Date.now()+50)));
    return ()=>clearTimeout(timer);
  }, [resumeEntries]);
  const heroAnime = resumeEntries.find(entry => String(entry.id) === resumeId) || resumeEntries[0];
  const openActivityTitle = (media: NonNullable<ReturnType<typeof activityTitle>>) => {
    setSelectedAnimeData(personalLibrary.find(entry => profileMediaId(entry) === media.kitsuId) || media);
  };
  const statusCounts = useMemo(() => libraryStatusCounts(personalLibrary, mediaFilter), [personalLibrary, mediaFilter]);
  return (
    <div className="flex flex-col space-y-6">
      <div className="flex justify-between items-end gap-4 pb-4 border-b border-white/5">
        <div className="min-w-0">
          <h2 className="text-2xl sm:text-3xl font-black text-white mb-1">
              {greeting}
          </h2>
          <p className="text-gray-500 text-sm">Welcome back, {username}.</p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <DashboardSettings {...dashboard}>
            <OfflineSettings uid={userId} library={myList} games={gameLogs} ready={!loading && !error && gamesReady}/>
          </DashboardSettings>
          <button type="button" onClick={() => setPage('search')} className="anilog-control shrink-0"><PlusIcon size={16} aria-hidden="true" />Add title</button>
        </div>
      </div>

      <Dashboard layout={dashboard.layout} library={personalLibrary} queue={resumeEntries} onAirings={setAirings} open={setSelectedAnimeData}
        increment={handleQuickIncrement} pending={pendingProgress} go={setPage}
        resume={heroAnime && !loading && !error && <HomeResume entries={resumeEntries} selected={heroAnime} theme={theme} pending={pendingProgress.includes(String(heroAnime.id))} onSelect={setResumeId} onOpen={entry => setSelectedAnimeKitsuId(entry.kitsuId || entry.id)} onIncrement={handleQuickIncrement} />}
        activity={db && userId && <HomeActivity key={userId + String(dashboard.layout.following)} initialFollowing={dashboard.layout.following} db={db} appId={appId} userId={userId} accentText={theme.accentText} onOpen={() => setPage('social')} onSelectTitle={openActivityTitle} />} />

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
            <div role="group" aria-label="Library status" className="home-status-strip no-scrollbar">
                {statusTabs.map((status) => (
                <motion.button whileTap={{ scale: 0.95 }} key={status} aria-pressed={statusFilter === status} aria-label={`${homeStatusLabel(status, mediaFilter)}: ${loading ? 'loading' : statusCounts[status]} titles`} onClick={() => { setStatusFilter(status); setSelectedIds([]); }} className="anilog-segment home-status-filter">
                    {homeStatusLabel(status, mediaFilter)}<span className="home-status-count">{loading ? '--' : statusCounts[status]}</span>
                </motion.button>
                ))}
            </div>
            {/* The Oracle Trigger */}
            <motion.button 
                onClick={() => {
                    if (plannedList.length === 1) return setSelectedAnimeKitsuId(profileMediaId(plannedList[0]));
                    setShowDecider(true);
                }}
                disabled={!plannedList.length} aria-label="Pick a planned title"
                className="anilog-control home-decide"
                title={plannedList.length ? "Pick a planned title" : "No planned titles in this filter"}
            >
                <DiceIcon size={19} aria-hidden="true" />
            </motion.button>
        </div>

        {/* Media Filter Segmented Control */}
        <div className="home-library-toolbar">
        <div className="anilog-segments home-media-segments" role="group" aria-label="Library media type">
            {[
                { id: 'all', label: 'All' },
                { id: 'anime', label: 'Anime' },
                { id: 'manga', label: 'Manga' },
                { id: 'vn', label: 'Visual Novels' },
                { id: 'game', label: 'Games' }
            ].map(tab => (
                <button
                    key={tab.id}
                    aria-pressed={mediaFilter === tab.id}
                    onClick={() => { setMediaFilter(tab.id); setSelectedIds([]); }}
                >
                    {tab.label}
                </button>
            ))}
        </div>

            <div className="anilog-search-field home-library-search">
                 <SearchIcon size={16} aria-hidden="true" />
                 <input 
                    type="text" 
                    aria-label="Search library"
                    value={localQuery} 
                    onChange={(e) => setLocalQuery(e.target.value)}
                    placeholder={`Search ${homeStatusLabel(statusFilter, mediaFilter).toLowerCase()}...`}
                    className="anilog-control"
                 />
                 {localQuery && (
                    <button type="button" aria-label="Clear search" title="Clear search" onClick={() => setLocalQuery('')}>
                        <CloseIcon size={16} aria-hidden="true" />
                    </button>
                 )}
            </div>
            
            <div className="anilog-segments home-view-segments" role="group" aria-label="Library layout and sort">
                {[
                    { id: 'grid', label: 'Grid', Icon: ViewGridIcon },
                    { id: 'list', label: 'List', Icon: ViewListIcon },
                    { id: 'journal', label: 'Journal', Icon: CommentIcon }
                ].map(({ id, label, Icon }) => (
                    <button key={id} onClick={() => setViewMode(id)} title={label} aria-label={label} aria-pressed={viewMode === id}
                        className="home-view-icon">
                        <Icon className="h-4 w-4" />
                    </button>
                ))}
                <span className="home-toolbar-divider" aria-hidden="true" />
                {[
                    { id: 'updated', label: 'New' },
                    { id: 'score', label: 'Top' },
                    { id: 'title', label: 'A-Z' }
                ].map(opt => (
                    <button 
                        key={opt.id}
                        aria-pressed={sortBy === opt.id}
                        onClick={() => setSortBy(opt.id)}
                    >
                        {opt.label}
                    </button>
                ))}
            </div>
        <details className="home-library-tools anilog-surface">
          <summary className="anilog-control" title="Library Tools">
            <FiltersIcon className="home-tools-icon" size={17} aria-hidden="true" />
            <span className="home-tools-label">Library Tools</span>
            {(collectionFilter !== 'all' || tagFilter !== 'all' || selectionMode) && <span className="home-tools-active" title="Library tools active" aria-label="active" />}
          </summary>
          <div className="space-y-3 border-t border-white/5 p-3">
        {savedViews.length > 0 && <div className="flex flex-wrap items-center gap-2"><span className="mr-1 text-[10px] font-black uppercase tracking-wider text-gray-600">Saved views</span>{savedViews.map(view => <span key={view.id} className="inline-flex overflow-hidden rounded-lg border border-white/10 bg-white/[0.03]"><button onClick={() => applySavedView(view)} className="px-3 py-2 text-xs font-bold capitalize text-gray-300 hover:bg-white/5 hover:text-white">{view.name}</button><button aria-label={`Remove saved view ${view.name}`} title={`Remove saved view ${view.name}`} onClick={() => setSavedViews(current => current.filter(item => item.id !== view.id))} className="border-l border-white/10 px-2 text-gray-600 hover:text-red-400"><CloseIcon size={13} /></button></span>)}</div>}

            <div className="flex flex-wrap items-center gap-2">
        <div className="anilog-segments" role="group" aria-label="Library collections">
            {[{ id: 'all', label: 'Everything' }, { id: 'favorites', label: 'Favorites' }, { id: 'priority', label: 'Priority' }, { id: 'unrated', label: 'Unrated' }, { id: 'stale', label: 'Stale 14d' }].map(tab => (
                <button key={tab.id} aria-pressed={collectionFilter === tab.id} onClick={() => setCollectionFilter(tab.id)}>{tab.label}</button>
            ))}
        </div>
        {availableTags.length > 0 && <select aria-label="Filter library by tag" value={tagFilter} onChange={event => setTagFilter(event.target.value)} className="anilog-control"><option value="all">All tags</option>{availableTags.map(tag => <option key={tag} value={tag}>#{tag}</option>)}</select>}
        <span className="ml-auto text-xs font-semibold text-gray-600">{filteredList.length} {filteredList.length === 1 ? 'title' : 'titles'}</span>
        {(mediaFilter !== 'all' || collectionFilter !== 'all' || tagFilter !== 'all' || localQuery) && (
          <button onClick={() => { setMediaFilter('all'); setCollectionFilter('all'); setTagFilter('all'); setLocalQuery(''); }} className="rounded-lg px-2 py-1 text-xs font-semibold text-gray-500 transition-colors hover:bg-white/5 hover:text-white">Clear filters</button>
        )}
        <button onClick={saveCurrentView} className="anilog-control">Save view</button>
        <button onClick={() => { setSelectionMode(value => !value); setSelectedIds([]); }} aria-pressed={selectionMode} className="anilog-control">{selectionMode ? 'Cancel select' : 'Select multiple'}</button>
        </div>

        {selectionMode && <fieldset disabled={bulkBusy || !selected.length || selected.length > 100} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
          <span className="mr-auto text-xs font-bold text-gray-200" role="status">{bulkBusy ? 'Saving…' : selected.length > 100 ? 'Select up to 100 titles' : selected.length + ' visible titles selected'}</span>
          {(['watching', 'completed', 'planned', 'paused', 'dropped', ...(!gameCount ? [selected.length && selected.every(entry=>entry.favorite) ? 'unfavorite' : 'favorite'] : gameCount === selected.length ? ['hide'] : [])] as BulkAction[]).map(action =>
            <button key={action} className="anilog-control text-xs disabled:opacity-40" onClick={() => runBulkUpdate(action)}>
              {{ watching: 'In progress', completed: 'Completed', planned: 'Planned', paused: 'Pause', dropped: 'Drop', favorite: 'Favorite', unfavorite: 'Remove favorite', hide: 'Hide from Stats & profile' }[action]}
            </button>)}
        </fieldset>}


          </div>
        </details>
        </div>
      </div>

      <div className="home-results-bar" aria-live="polite"><span>{loading ? 'Loading library...' : `${filteredList.length} ${filteredList.length === 1 ? 'title' : 'titles'}`}<span className="ml-2 text-gray-600">{homeStatusLabel(statusFilter, mediaFilter)}</span></span>
        {collectionFilter !== 'all' && <button type="button" className="home-filter-chip" title="Clear collection filter" onClick={() => setCollectionFilter('all')}>{collectionFilter}<CloseIcon size={12} /></button>}
        {tagFilter !== 'all' && <button type="button" className="home-filter-chip" title="Clear tag filter" onClick={() => setTagFilter('all')}>#{tagFilter}<CloseIcon size={12} /></button>}
      </div>

      {viewMode === 'journal' && !selectionMode && !loading && !error ? <JournalView list={filteredList} onOpen={setSelectedAnimeData} publish={(...args)=>publishReview(db,userId,username,...args)}/> : (
      <LayoutGroup>
        <AnimatePresence mode="popLayout">
            <LibraryGrid
                key={`${statusFilter}-${viewMode}`}
                variants={gridVariants}
                className={viewMode === 'grid' ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-6" : "flex flex-col gap-3"}
            >
                {loading && Array.from({ length: 10 }).map((_, index) => <AnimeCardSkeleton key={index} list={viewMode==="list"} />)}
                {error && <p className="text-red-400 col-span-full text-center py-8 bg-red-900/20 rounded-xl border border-red-900/50">{error}</p>}
                
                {!loading && !error && filteredList.length === 0 && (
                    <motion.div initial={{opacity: 0}} animate={{opacity: 1}} className="col-span-full flex flex-col items-center justify-center py-16 text-gray-300">
                        <div className="anilog-surface mb-3 rounded-xl p-3 text-gray-300"><MediumIcon kind={mediaFilter} /></div>
                        <p className="text-lg font-medium">{localQuery || mediaFilter !== 'all' || collectionFilter !== 'all' || tagFilter !== 'all' ? 'Nothing matches these filters.' : statusFilter === 'all' ? 'Your library is empty.' : `No ${homeStatusLabel(statusFilter, mediaFilter).toLowerCase()} titles.`}</p>
                        {!localQuery && mediaFilter === 'all' && collectionFilter === 'all' && tagFilter === 'all' && <button type="button" className="anilog-control mt-4" onClick={() => setPage('search')}>Browse titles</button>}
                        {(localQuery || mediaFilter !== 'all'  || collectionFilter !== 'all' || tagFilter !== 'all') && <button onClick={() => { setMediaFilter('all'); setCollectionFilter('all'); setTagFilter('all'); setLocalQuery(''); }} className="mt-3 rounded-lg bg-white/5 px-3 py-2 text-xs font-bold text-gray-300 transition-colors hover:bg-white/10 hover:text-white">Clear filters</button>}
                    </motion.div>
                )}
                {!loading && !error && libraryCards}
            </LibraryGrid>
        </AnimatePresence>
        {!loading && !error && <MoreTitles {...batch} total={filteredList.length}/>}
      </LayoutGroup>
      )}

      {selectedAnimeData && (isGameId(profileMediaId(selectedAnimeData))
        ? <GameDetails key={profileMediaId(selectedAnimeData)} game={gameTitle(profileMediaId(selectedAnimeData), selectedAnimeData.title)}
            {...{ db, appId, uid: userId, username }} onClose={() => { setSelectedAnimeKitsuId(null); setSelectedAnimeData(null); }} onSaved={removed => {
                setSelectedAnimeKitsuId(null); setSelectedAnimeData(null);
                showToast(removed ? 'Game removed.' : 'Game log saved.', 'success');
            }} />
        : <TitleStack
            key={selectedAnimeData.kitsuId || selectedAnimeData.id}
            anime={selectedAnimeData} 
            onClose={() => { setSelectedAnimeKitsuId(null); setSelectedAnimeData(null); }} 
            db={db} 
            userId={userId} 
            ownerId={userId}
            username={username}
        />
      )}

      {showDecider && (
          <DeciderModal 
            list={plannedList} 
            onClose={closeDecider}
            onSelect={(anime) => {
                setShowDecider(false);
                setSelectedAnimeKitsuId(profileMediaId(anime));
            }} 
          />
      )}
    </div>
  );
}

function vnCatalogueMeta(novel) {
    return {
        subtitle: novel.minutes > 0 ? (novel.minutes < 60 ? `~${novel.minutes} min` : `~${Number((novel.minutes / 60).toFixed(1))}h`) : novel.length,
        communityScore: novel.rating === null ? '' : `${(novel.rating / 10).toFixed(1)}/10`,
    };
}

function MatchRail({items,onSelect,heading=""}) {
    const {library,filters,saved}=useContext(DiscoverContext);
    const [expanded,setExpanded]=useState(false);
    const picks=useMemo(()=>expanded ? cataloguePicks(library,items) : [],[expanded,library,items]);
    if (!library.length) return heading ? <h3 className="text-xl font-bold">{heading}</h3> : null;
    const visible=filterResults(picks.map(p=>p.item),filters,saved).slice(0,10);
    return <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
        {heading && <h3 className="text-xl font-bold">{heading}</h3>}
        <button type="button" className="anilog-control" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
            {expanded?'Hide matches':'Find matches'}
        </button></div>
        {expanded && (visible.length ? <BrowseRail title="For you from this selection" items={visible} onSelect={onSelect}
            reasons={new Map(picks.map(p=>[p.item.id,p.reason]))}/> :
            <p role="status" className="text-sm text-gray-400">No new matches in this selection. Try another filter or rate more titles.</p>)}
    </section>;
}

function VnCatalogue({ onSelect }) {
    const {filters, saved} = useContext(DiscoverContext);
    return <VnDiscovery renderPicks={items=><MatchRail items={items} onSelect={onSelect}/>} filterItems={items => filterResults(items, filters, saved)} onSelect={onSelect} renderSkeleton={() => <AnimeCardSkeleton />}
        renderTile={(novel, open) => <BrowseTile item={novel} onSelect={open} meta={vnCatalogueMeta(novel)} />} />;
}

const searchTypes = [['all', 'All titles'], ['anime', 'Anime'], ['manga', 'Manga'], ['vn', 'Visual novels'], ['game', 'Games']] as const;
const mediaNames = { anime: 'Anime', manga: 'Manga', vn: 'Visual novel', game: 'Game' };
const catalogueTitle = (item: Awaited<ReturnType<typeof searchAniListTitles>>[number]) => ({
    ...item.attributes, id: item.id, kitsuId: item.id, mediaType: item.mediaType,
});
type CatalogueSearchTitle = ReturnType<typeof catalogueTitle> | Awaited<ReturnType<typeof browseVns>>['items'][number];

export function SearchPage({ library, gameState, openUserProfile, db, userId, username, showToast = undefined, onConfetti = undefined, onSignIn = undefined, onDismissSharedTitle = undefined, readOnly = false }) {
    const location = useLocation();
    const [scope, setScope] = useState('titles');
    const [query, setQuery] = useState('');
    const [filters, setFilters] = useState(emptyFilters);
    const [pending, setPending] = useState<string[]>([]);
    const [steamName, setSteamName] = useState('');
    const personal = useMemo(() => readOnly ? [] : [...(library || []).map(profileEntry), ...gameState.entries], [readOnly,library,gameState.entries]);
    const saved = useMemo(() => savedIndex(personal), [personal]);
    const plan = async (entry:any) => {
      const id=profileMediaId(entry);
      if (!userId || readOnly || saved.has(id) || pending.includes(id)) return;
      if (globalThis.navigator?.onLine===false) { showToast?.('Offline. Reconnect before adding a title.', 'error'); return; }
      setPending(prev=>[...prev,id]);
      try {
        const added = await planTitle(db, appId, userId, username, entry);
        showToast?.(added ? 'Added to Planned.' : 'Already in your library.');
      } catch { showToast?.('Could not add this title. Open its log to check the current status.', 'error'); }
      finally { setPending(prev=>prev.filter(key=>key!==id)); }
    };
    const [showGameLibrary, setShowGameLibrary] = useState(false);
    const [gameSelection, setGameSelection] = useState<GameTitle | null>(null);
    const gameOwner = !readOnly && userId ? userId : undefined;
    const [filter, setFilter] = useState<(typeof searchTypes)[number][0]>('all');
    const [recentSearches, setRecentSearches] = useState<string[]>(() => {
        try {
            const value = JSON.parse(localStorage.getItem('anilog_recent_title_search') || '[]');
            return Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.length >= 2 && item.length <= 100).slice(0, 5) : [];
        } catch { return []; }
    });
    const [searchAttempt, setSearchAttempt] = useState(0);
    const [result, setResult] = useState<{ key: string; titles: CatalogueSearchTitle[]; failures: string[] }>(null);
    const [selected, setSelected] = useState(null);
    const [params, setParams] = useSearchParams();
    const linkedTitle = params.get('title');
    const [browseStarted, setBrowseStarted] = useState(linkedTitle === null && !location.state?.term);
    const input = useRef<HTMLInputElement>(null);
    const term = query.trim();
    const ready = scope === 'titles' && term.length >= 2;
    const handled = useRef('');
    useEffect(() => {
      const command = location.state;
      if (!command?.scope || handled.current === location.key) return;
      if (command.entry && !saved.has(command.entry) && (!library || gameState.loading)) return;
      handled.current = location.key;
      setFilter('all'); setShowGameLibrary(false); setScope(Object.hasOwn(scopes,command.scope) && (command.scope !== 'people' || gameOwner) ? command.scope : 'titles');
      setQuery(String(command.term || '').slice(0,100));
      const slug = steamStoreId(command.term || '') && command.term.split('/app/')[1]?.split('/')[1];
      try { setSteamName(slug ? decodeURIComponent(slug.split(/[?#]/)[0]).replaceAll('_',' ').slice(0,160) : ''); }
      catch { setSteamName(''); }
      setFilters(emptyFilters);
      const item = saved.get(command.entry);
      if (item?.mediaType === 'game') setGameSelection(gameTitle(item.id, item.title));
      else if (item) setSelected(item);
      else if (command.entry) showToast?.('That entry is no longer available.', 'error');
      else input.current?.focus();
    }, [location, library, saved, gameState.loading, gameOwner, showToast]);
    const key = JSON.stringify([term, searchAttempt]);
    const current = ready && result?.key === key ? result : null;
    const gamesOnly = filter === 'game';
    const [release, setRelease] = useState<{ key: string; vn: CatalogueSearchTitle | null; failed?: boolean }>(null);
    const releaseLookup = ready && !showGameLibrary && (gamesOnly || !steamStoreId(term));
    const pendingRelease = releaseLookup && release?.key !== key;
    const steamVn = releaseLookup && release?.key === key ? release.vn : null;
    useEffect(() => {
        if (!pendingRelease || (!gamesOnly && !current)) return;
        let stale = false;
        const timer = setTimeout(async () => {
            try {
                const id = await steamVnSearch(term);
                if (stale) return;
                if (!id) { setRelease({ key, vn: null }); return; }
                const vn = current?.titles.find(title => title.id === id) || await fetchVnDetails(id);
                if (!stale) setRelease({ key, vn });
            } catch { if (!stale) setRelease({ key, vn: null, failed: true }); }
        }, current ? 0 : 350);
        return () => { stale = true; clearTimeout(timer); };
    }, [pendingRelease, term, key, gamesOnly, current]);
    const steamApp = steamStoreId(term);
    const checkedSteamGame = steamApp && Number(steamApp)<=4294967295 && (gamesOnly
      ? release?.key===key && !release.failed && !release.vn
      : current && !current.failures.length && !current.titles.length);
    const catalogueGames = useMemo(() => {
      if (!ready) return [];
      if (steamApp) {
        if (!checkedSteamGame) return [];
        const id = 'game:steam:' + steamApp;
        const item = gameTitle(id, saved.get(id)?.title || steamName.trim());
        return item.title ? [item] : [];
      }
      const imported = rankTitles(term, gameState.entries as GameTitle[]).filter(row=>row.score>=73)
        .map(({title})=>gameTitle(title.id,title.title));
      return [...new Map([...searchGames(term), ...imported].map(game=>[game.id,game])).values()];
    }, [ready,term,gameState.entries,steamApp,checkedSteamGame,steamName,saved]);
    const allTitles = useMemo(() => {
        const ranked = rankTitles(term, [...(current?.titles || []), ...catalogueGames], saved).map(match => match.title);
        return steamVn ? [steamVn, ...ranked.filter(item => item.id !== steamVn.id)] : ranked;
    }, [current, term, catalogueGames, steamVn, saved]);
    const filtered = filterResults(allTitles, filters, saved);
    const counts = { all: filtered.length, anime: 0, manga: 0, vn: 0, game: 0 };
    for (const title of filtered) counts[title.mediaType]++;
    const visible = gamesOnly ? filterResults(term ? catalogueGames : gameCatalogue, filters, saved) : filtered.filter(title => filter === 'all' || title.mediaType === filter);

    useEffect(() => {
        if (linkedTitle === null && !term && scope==='titles' && !gamesOnly) setBrowseStarted(true);
    }, [linkedTitle, term, scope, gamesOnly]);

    useEffect(() => {
        if (!ready || gamesOnly || showGameLibrary || current) return;
        if (steamStoreId(term)) {
            let cancelled = false;
            steamVnSearch(term).then(id => id ? fetchVnDetails(id) : null).then(vn => {
                if (!cancelled) setResult({ key, titles: vn ? [vn] : [], failures: [] });
            }).catch(() => {
                if (!cancelled) setResult({ key, titles: [], failures: ['Visual novels'] });
            });
            return () => { cancelled = true; };
        }
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            // Share AniList requests across anime and manga, including overlapping retry terms.
            const aniListRequests = new Map<string, ReturnType<typeof searchAniListTitles>>();
            const lookupAniList = (text: string) => {
                if (!aniListRequests.has(text)) aniListRequests.set(text, searchAniListTitles(text, 20, controller.signal));
                return aniListRequests.get(text);
            };
            const lookupByType = (type: 'anime' | 'manga') => findSimilarTitles(term, text =>
                lookupAniList(text).then(items => items.filter(item => item.mediaType === type).map(catalogueTitle)), controller.signal,
                () => getPopularAniListTitles('all').then(items => items.filter(item => item.mediaType === type).map(catalogueTitle)));
            const lookupVn = (text: string) => browseVns(text, VN_FILTER_DEFAULTS, 1,
                AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)])).then(data => data.items);
            const requests: [string, Promise<CatalogueSearchTitle[]>][] = [
                ['Anime', lookupByType('anime')],
                ['Manga', lookupByType('manga')],
                ['Visual novels', findSimilarTitles(term, lookupVn, controller.signal, () => lookupVn(''))],
            ];
            const settled = await Promise.allSettled(requests.map(([, request]) => request));
            if (controller.signal.aborted) return;
            setResult({
                key,
                titles: settled.flatMap(item => item.status === 'fulfilled' ? item.value : []),
                failures: settled.flatMap((item, index) => item.status === 'rejected' ? [requests[index][0]] : []),
            });
        }, 350);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [key, ready, term, gamesOnly, showGameLibrary, current]);

    function search(value: string) {
        setQuery(value);
        const id=steamStoreId(value.trim());
        const slug=id && value.trim().split('/app/'+id+'/')[1]?.split(/[/?#]/)[0];
        try { setSteamName(slug ? decodeURIComponent(slug).replaceAll('_',' ').slice(0,160) : ''); }
        catch { setSteamName(''); }
    }
    function openGameView(library: boolean) {
        setScope('titles');
        setFilters(value=>({...emptyFilters,hideCompleted:value.hideCompleted}));
        setShowGameLibrary(library);
        setFilter('game');
    }
    function closeLinkedTitle() {
        const next = new URLSearchParams(params);
        next.delete('title');
        if (sharedTitleId(linkedTitle)) onDismissSharedTitle?.();
        setParams(next, { replace: true });
    }
    function openResult(media: CatalogueSearchTitle | GameTitle) {
        if (media.mediaType === 'game') setGameSelection(gameTitle(media.id, 'title' in media ? media.title : ''));
        else {
            const existing=saved.get(media.id);
            setSelected(existing && existing.kitsuId!==media.id ? existing : media);
        }
        if (!term || scope !== 'titles') return;
        const next = [term, ...recentSearches.filter(value => value.toLowerCase() !== term.toLowerCase())].slice(0, 5);
        setRecentSearches(next);
        try { localStorage.setItem('anilog_recent_title_search', JSON.stringify(next)); } catch { /* Search still works without local storage. */ }
    }

    return <DiscoverContext.Provider value={{ filters, saved, library:personal, plan:gameOwner && db ? plan : null, pending }}>
    <div className="min-w-0 space-y-5">
        <header className="space-y-4">
            <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">Discover</h1>
            <div className="discover-query">
            {!linkedTitle && <select className="anilog-control" aria-label="Search category" value={scope} onChange={event=>{
                setScope(event.target.value); setFilter('all'); setShowGameLibrary(false); input.current?.focus();
            }}>
              {Object.entries(scopes).filter(([id])=>id!=='people'||gameOwner).map(([id,label])=>
                <option key={id} value={id}>{label}</option>)}
            </select>}
            <div className="anilog-search-field">
                <SearchIcon size={17} aria-hidden="true" />
                <input ref={input} type="search" aria-label={'Search ' + scopes[scope].toLowerCase()} maxLength={100} value={query} onChange={event => search(event.target.value)}
                    placeholder={scope!=='titles' ? 'Search '+scopes[scope].toLowerCase()+'…' : showGameLibrary ? 'Search your games…' : gamesOnly ? 'Search games or paste a Steam store link…' : 'Search anime, manga, visual novels, and games…'}
                    className="anilog-control" />
                {query && <button type="button" aria-label="Clear search" onClick={() => { search(''); input.current?.focus(); }}><CloseIcon size={17} aria-hidden="true" /></button>}
            </div>
            </div>
        </header>
        {scope!=='titles' ? <ExploreDirectory scope={scope} term={term} db={db} appId={appId} uid={gameOwner}
          openUser={openUserProfile} openTitle={openResult} search={()=>setScope('titles')} /> : <>
        {!linkedTitle && <div className="discover-tools">
                    <div className="anilog-segments" role="group" aria-label="Discover views">
                        <button type="button" aria-pressed={!gamesOnly} onClick={() => { setShowGameLibrary(false); setFilter('all'); }}>Discover</button>
                        <button type="button" aria-pressed={gamesOnly && !showGameLibrary} onClick={() => openGameView(false)}>Browse games</button>
                        {gameOwner && <button type="button" aria-pressed={gamesOnly && showGameLibrary} onClick={() => openGameView(true)}>My games</button>}
                    </div>
                    {gamesOnly && gameOwner && <button type="button" className="anilog-control" onClick={() =>
                        setGameSelection({ id: `game:custom:${crypto.randomUUID()}`, mediaType: 'game', title: '' })}><PlusIcon size={16} aria-hidden="true" /> Add game manually</button>}
            {!showGameLibrary && (!gamesOnly || gameOwner) && <TitleFilters filters={filters} change={setFilters} signedIn={!!gameOwner} gamesOnly={gamesOnly}/>}
            {!gamesOnly && !term && recentSearches.length > 0 && <details className="anilog-surface rounded-xl px-4">
                <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-gray-300">Recent<span className="hidden sm:inline"> searches</span></summary>
                <div className="flex flex-wrap items-center gap-2 pb-3">
                    {recentSearches.map(value => <button key={value} type="button" onClick={() => search(value)} className="min-h-11 max-w-full rounded-lg bg-white/5 px-3 text-sm text-gray-200 [overflow-wrap:anywhere] hover:bg-white/10">{value}</button>)}
                    <button type="button" className="min-h-11 px-2 text-xs text-gray-300 hover:text-white" onClick={() => {
                        setRecentSearches([]);
                        try { localStorage.removeItem('anilog_recent_title_search'); } catch { /* Storage may be disabled. */ }
                    }}>Clear recent searches</button>
                </div>
            </details>}
            {gameOwner && !term && !gamesOnly && <Backlog key={gameOwner} compact library={personal} open={openResult}/>}
        </div>}
        {!showGameLibrary && !linkedTitle && gameOwner && <p className="text-xs text-gray-400">{gamesOnly ? 'Search the catalogue and your games, or paste a Steam store link. Games follow library visibility without posting to the feed.' : 'Adding to Planned shares an update with followers. Games follow library visibility without posting.'}</p>}
        {!showGameLibrary && gameOwner && gameState.unavailable && <p role="status" className="text-xs text-amber-200">Saved games unavailable. <button className="underline" onClick={gameState.retry}>Retry</button></p>}
        {!showGameLibrary && !ready && term && <p className="text-sm text-gray-400">Enter at least 2 characters.</p>}
        {browseStarted && !gamesOnly && <div hidden={Boolean(term || linkedTitle)}>
            <DiscoveryPage db={db} userId={userId} readOnly={readOnly} onSelect={setSelected} />
        </div>}
        {showGameLibrary && gameOwner && <GameLibrary key={gameOwner} gameState={gameState} term={term} onSelect={setGameSelection} />}
        {gamesOnly && !showGameLibrary && !term && <h2 className="text-xl font-bold text-white">Game catalogue</h2>}
        {!gamesOnly && ready && !current && <p role="status" className="text-sm text-gray-400">Searching anime, manga, and visual novels…</p>}
        {!showGameLibrary && ready && (current || gamesOnly || catalogueGames.length > 0) && <div role="group" aria-label="Filter search results" className="anilog-segments">
            {searchTypes.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id}
                onClick={() => { if (id==='game') openGameView(false); else { setShowGameLibrary(false); setFilter(id); } }}>
                {label} {(current || id === 'game') && <span className="tabular-nums opacity-70">{counts[id]}</span>}
            </button>)}
        </div>}
        {!gamesOnly && current?.failures.length > 0 && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-rose-500/25 p-3 text-sm text-rose-200">
            <span>Could not search {current.failures.join(', ').toLowerCase()}.</span>
            <button type="button" onClick={() => setSearchAttempt(value => value + 1)} className="min-h-10 rounded-lg bg-white/10 px-3 font-semibold text-white">Retry</button>
        </div>}
        {gamesOnly && !showGameLibrary && steamVn && <button type="button" className="anilog-control flex w-full items-center gap-2" onClick={() => openResult(steamVn)}>
            <ActivityMediaBadge mediaId={steamVn.id} /><span className="truncate">{steamVn.canonicalTitle}</span><span className="ml-auto shrink-0">Open VN →</span>
        </button>}
        {pendingRelease && !visible.length && (gamesOnly || current) && <p role="status" className="py-4 text-sm text-gray-400">Checking Steam releases…</p>}
        {releaseLookup && release?.key === key && release.failed && !visible.length && <p role="alert" className="text-sm text-gray-300">Couldn’t check Steam releases. <button type="button" className="anilog-control" onClick={() => setSearchAttempt(value => value + 1)}>Retry</button></p>}
        {!showGameLibrary && checkedSteamGame && !gameTitle('game:steam:'+steamApp, saved.get('game:steam:'+steamApp)?.title || '').title &&
          <label className="block space-y-2 text-sm">Confirm the title for Steam app {steamApp}. Names from links are editable.
            <input className="anilog-control w-full" maxLength={160} value={steamName} onChange={event=>setSteamName(event.target.value)} placeholder="Game title"/>
          </label>}
        {!showGameLibrary && !checkedSteamGame && !pendingRelease && !(releaseLookup && release?.key === key && release.failed) && !(gamesOnly && steamVn) && !visible.length && (gamesOnly ? ready : current && (!current.failures.length || current.titles.length > 0)) &&
            <p role="status" className="break-words py-10 text-gray-400">{filter === 'all' ? 'No' : `No ${searchTypes.find(([id]) => id === filter)[1].toLowerCase()}`} results for “{term}”.</p>}
        {gameOwner && !showGameLibrary && visible.length>0 && !steamApp && <MatchRail items={visible} onSelect={openResult}/>}
        {!showGameLibrary && visible.length > 0 && <div className={gameGrid}>
            {visible.map(media => {
                const rating = 'averageRating' in media ? Number(media.averageRating) : 0;
                const meta = media.mediaType === 'vn' ? vnCatalogueMeta(media) : {
                    subtitle: 'showType' in media ? [media.showType?.replaceAll('_',' '), 'seasonYear' in media && media.seasonYear].filter(Boolean).join(' · ') : 'Game',
                    communityScore: rating > 0 ? `${(rating / 10).toFixed(1)}/10` : '',
                };
                return <div key={media.id} className="min-w-0 discover-tile">
                    <AnimeCard anime={media} onCardClick={() => openResult(media)} catalogueMeta={{ ...meta, mediaLabel: filter === 'all' || media.mediaType === 'game' ? mediaNames[media.mediaType] : undefined }} />
                    <PlanButton item={media}/>
                    {filter === 'all' && <p className="mt-1">{media.mediaType === 'game'
                        ? <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-gray-300">Game</span>
                        : <ActivityMediaBadge mediaId={media.id} />}</p>}
                </div>;
            })}
        </div>}
        {!showGameLibrary && ready && (gamesOnly || filter==='all') && !steamStoreId(term) &&
          <a className="anilog-control" href={'https://store.steampowered.com/search/?term='+encodeURIComponent(term)} target="_blank" rel="noreferrer">Search Steam ↗</a>}
        </>}
        {gameSelection && <GameDetails key={`${gameOwner || 'guest'}:${gameSelection.id}`} game={gameSelection} db={db} appId={appId} uid={gameOwner} username={username}
            onClose={() => setGameSelection(null)} onSignIn={onSignIn} onSaved={removed => {
                setGameSelection(null);
                showToast?.(removed ? 'Game removed.' : 'Game log saved.', 'success');
            }} />}
        {linkedTitle !== null ? <SharedTitlePopup key={linkedTitle} id={sharedTitleId(linkedTitle)} onClose={closeLinkedTitle}
            {...{ db, userId, username, onConfetti, onSignIn, readOnly }} /> :
            selected && <TitleStack key={selected.kitsuId || selected.id} anime={selected} db={db} userId={userId} ownerId={userId} username={username}
                onClose={() => setSelected(null)} onComplete={onConfetti} onSignIn={onSignIn} readOnly={readOnly} />}
    </div></DiscoverContext.Provider>;
}

function SharedTitlePopup({ id, db, userId, username, onConfetti, onSignIn, readOnly, onClose }) {
    const [media, setMedia] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (!id) return;
        let active = true;
        fetchMediaDetails(id).then(result => {
            if (!active) return;
            if (result?.title || result?.attributes?.canonicalTitle) setMedia({ ...result, kitsuId: id });
            else setFailed(true);
        }).catch(() => { if (active) setFailed(true); });
        return () => { active = false; };
    }, [id, attempt]);

    if (media) return <TitleStack anime={media} preloaded db={db} userId={userId} ownerId={userId} username={username}
        readOnly={readOnly} onSignIn={onSignIn} onComplete={onConfetti} onClose={onClose} />;

    return <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-4 text-sm">
        <p role="status" className="min-w-0 flex-1 text-gray-300">{!id ? 'This title link is invalid.' : failed ? 'This title could not be loaded.' : 'Opening shared title…'}</p>
        {failed && <button type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1); }} className="min-h-10 rounded-lg bg-white/10 px-3 font-semibold text-white">Retry</button>}
        <button type="button" onClick={onClose} className="min-h-10 rounded-lg border border-white/10 px-3 font-semibold text-white">Dismiss</button>
    </div>;
}

const recentInteractionLimit = 50;
async function publishReview(db,userId,username,item,text,score,spoiler) {
    const review = reviewFields(item,text,score,spoiler);
    if (!userId || !db || !review) throw Error('Invalid review');
    const activity = collection(db, `artifacts/${appId}/public/data/activity`);
    await setDoc(doc(activity,recentActivityId(doc(activity).id)), {
      ...review, userId, username, sharedBy:userId, audience:FOLLOWER_ACTIVITY_AUDIENCE, timestamp:serverTimestamp()
    });
}

const reviewScores = Array.from({ length: 20 }, (_, index) => 10 - index / 2);

function compareInteractionTime(a: QueryDocumentSnapshot, b: QueryDocumentSnapshot) {
    const timeA = a.get('timestamp'), timeB = b.get('timestamp');
    return (timeA?.seconds ?? 0) - (timeB?.seconds ?? 0)
        || (timeA?.nanoseconds ?? 0) - (timeB?.nanoseconds ?? 0)
        || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function SocialActions({ db, activityId, userId, username, readOnly, openUserProfile, initiallyOpen = false, targetReply = "" }) {
    const [interactions, setInteractions] = useState<QueryDocumentSnapshot[]>([]);
    const [inView, setInView] = useState(false);
    const [showComments, setShowComments] = useState(initiallyOpen);
    const [loaded, setLoaded] = useState(false);
    const [replyError, setReplyError] = useState(false);
    const [retry, setRetry] = useState(0);
    const [jumpStatus, setJumpStatus] = useState('');
    const replyTarget = useRef<HTMLLIElement>(null);
    const jumped = useRef(false);
    const [olderReplies, setOlderReplies] = useState<QueryDocumentSnapshot[]>([]);
    const [olderStatus, setOlderStatus] = useState<'idle' | 'loading' | 'empty-page' | 'end' | 'error'>('idle');
    const olderCursor = useRef<QueryDocumentSnapshot | null>(null);
    const olderRequest = useRef<AbortController | null>(null);
    const lastLivePage = useRef<QueryDocumentSnapshot[]>([]);
    const repliesOpen = useRef(initiallyOpen);
    const [actionError, setActionError] = useState('');
    const [draft, setDraft] = useState('');
    const [olderEdits,setOlderEdits] = useState<Record<string,string>>({});
    const [hideReply,setHideReply] = useState(false);
    const replyInput = useRef<HTMLInputElement>(null);
    const [pending, setPending] = useState<'like' | 'comment' | null>(null);
    const actions = useRef<HTMLDivElement>(null);
    const saving = useRef(false);
    const listen = inView || showComments;
    const interactionPath = `artifacts/${appId}/public/data/activity/${activityId}/interactions`;

    const resetOlderReplies = useCallback(() => {
        olderRequest.current?.abort();
        olderRequest.current = null;
        olderCursor.current = null;
        setOlderReplies([]);
        setOlderEdits({});
        setOlderStatus('idle');
    }, []);

    useEffect(() => {
        repliesOpen.current = showComments;
        if (!showComments) resetOlderReplies();
        return () => olderRequest.current?.abort();
    }, [db, activityId, showComments, resetOlderReplies]);

    useEffect(() => {
        const element = actions.current;
        if (!element) return;
        if (typeof IntersectionObserver === 'undefined') { setInView(true); return; }
        const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (!listen || !db || !activityId) return;
        setReplyError(false);
        const thread = query(collection(db, interactionPath), orderBy('timestamp', 'desc'), limit(recentInteractionLimit));
        return onSnapshot(thread, { includeMetadataChanges: true }, snapshot => {
            if (snapshot.metadata.fromCache) {
                lastLivePage.current = [];
                resetOlderReplies();
                setInteractions([]);
                setLoaded(false);
                return;
            }
            const oldest = snapshot.docs.at(-1);
            if (repliesOpen.current && oldest && snapshot.size === recentInteractionLimit) {
                // Keep replies that have aged out of the live window while the thread is open.
                const displaced = lastLivePage.current.filter(entry => entry.data().type === 'comment' && compareInteractionTime(entry, oldest) < 0);
                if (displaced.length) setOlderReplies(previous => [...previous, ...displaced]);
            }
            lastLivePage.current = snapshot.docs;
            setInteractions(snapshot.docs);
            setLoaded(true);
        }, () => {
            setInteractions([]);
            lastLivePage.current = [];
            setLoaded(false);
            setReplyError(true);
            resetOlderReplies();
        });
    }, [db, activityId, interactionPath, listen, resetOlderReplies, retry]);

    async function loadOlderReplies() {
        const cursor = olderCursor.current || interactions.at(-1);
        if (!cursor || !loaded || olderRequest.current) return;
        const request = new AbortController();
        olderRequest.current = request;
        setOlderStatus('loading');
        try {
            // Reuse the timestamp index and bound each request, including like-heavy threads.
            const older = await getDocsFromServer(query(collection(db, interactionPath), orderBy('timestamp', 'desc'), startAfter(cursor), limit(recentInteractionLimit)));
            if (request.signal.aborted) return;
            const replies = older.docs.filter(entry => entry.data().type === 'comment');
            olderCursor.current = older.docs.at(-1) || cursor;
            setOlderReplies(previous => [...replies, ...previous]);
            setOlderStatus(older.size < recentInteractionLimit ? 'end' : replies.length ? 'idle' : 'empty-page');
        } catch (error) {
            if (request.signal.aborted) return;
            if (error.code === 'permission-denied') {
                resetOlderReplies();
                setInteractions([]);
                setLoaded(false);
                setReplyError(true);
            } else setOlderStatus('error');
        } finally {
            if (olderRequest.current === request) olderRequest.current = null;
        }
    }

    const likes = interactions.filter(item => item.data().type === 'like');
    const likeCount = new Set(likes.map(item => item.data().userId)).size;
    const recentComments = interactions.filter(item => item.data().type === 'comment');
    const comments = loaded
        ? [...new Map([...olderReplies, ...recentComments].map(entry => [entry.id, entry])).values()].sort(compareInteractionTime)
        : [];
    const replyPortraits = useCommunityPortraits(db, appId, showComments ? [...comments.map(comment => comment.data().userId), userId] : []);
    const capped = interactions.length === recentInteractionLimit;
    const hasTarget = !!targetReply && comments.some(comment => comment.id === targetReply);
    useEffect(() => {
        if (!showComments || !loaded || !targetReply || jumped.current) return;
        if (hasTarget && replyTarget.current) {
            const target = replyTarget.current;
            const frame = requestAnimationFrame(() => {
                target.focus({preventScroll:true});
                target.scrollIntoView({block:'center'});
                jumped.current = true;
                setJumpStatus('');
            });
            return () => cancelAnimationFrame(frame);
        }
        if (!capped) { setJumpStatus('missing'); return; }
        // One authorized lookup for an older notification instead of scanning every reply page.
        let active = true;
        setJumpStatus('loading');
        getDocFromServer(doc(db,interactionPath,targetReply)).then(snapshot=>{
            if (!active) return;
            if (!snapshot.exists() || snapshot.data().type !== 'comment') { setJumpStatus('missing'); return; }
            setOlderReplies(previous => [...previous, snapshot]);
        }).catch(() => { if (active) setJumpStatus('error'); });
        return () => { active=false; };
    },[db,interactionPath,targetReply,loaded,showComments,hasTarget,capped,retry]);

    const [olderLike, setOlderLike] = useState(false);
    const hasVisibleLike = likes.some(item => item.id === `like_${userId}`);
    useEffect(() => {
        if (!listen || !capped || !userId || hasVisibleLike) { setOlderLike(false); return; }
        const path = `artifacts/${appId}/public/data/activity/${activityId}/interactions/like_${userId}`;
        return onSnapshot(doc(db, path), { includeMetadataChanges: true }, snapshot => {
            setOlderLike(!snapshot.metadata.fromCache && snapshot.data()?.type === 'like');
        }, () => setOlderLike(false));
    }, [db, activityId, userId, listen, capped, hasVisibleLike]);
    const liked = hasVisibleLike || olderLike;

    async function interact(type: 'like' | 'comment') {
        const text = draft.trim() ? (hideReply?spoilerPrefix:'')+draft.trim() : '';
        if (readOnly || !userId || !db || saving.current || (type === 'comment' && (!text || text.length>500))) return;
        saving.current = true;
        setPending(type);
        setActionError('');
        try {
            await saveActivityInteraction(db, appId, activityId, userId, username, type, text);
            if (type === 'comment') {setDraft('');setHideReply(false);}
        } catch {
            setActionError(type === 'comment' ? 'Reply could not be posted. Try again.' : 'Like could not be updated. Try again.');
        } finally {
            saving.current = false;
            setPending(null);
        }
    }

    return <div ref={actions} className="mt-3">
        <div className="flex gap-2">
            <button type="button" disabled={readOnly || pending !== null} onClick={() => interact('like')} aria-label={liked ? 'Unlike' : 'Like'} aria-pressed={liked} className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${liked ? 'bg-pink-500/15 text-pink-300' : 'bg-white/[0.03] text-gray-400 hover:text-white'} disabled:opacity-60`}>
                <HeartIcon aria-hidden="true" className={`h-3.5 w-3.5 ${liked ? 'fill-current' : ''}`} />{likeCount ? `${likeCount}${capped ? '+' : ''}` : 'Like'}
            </button>
            <button type="button" onClick={() => setShowComments(open => !open)} aria-expanded={showComments} aria-label="Replies" className="flex items-center gap-1.5 rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-xs font-semibold text-gray-400 hover:text-white">
                <CommentIcon aria-hidden="true" className="h-3.5 w-3.5" />{comments.length ? `${comments.length}${capped && olderStatus !== 'end' ? '+' : ''}` : 'Reply'}
            </button>
        </div>
        {actionError && <p role="alert" className="mt-2 text-xs text-rose-200">{actionError}</p>}
        {replyError && <p role="alert" className="text-xs text-rose-200">Reactions couldn’t load. <button className="underline" onClick={()=>setRetry(n=>n+1)}>Retry</button></p>}
        {showComments && <section aria-label="Activity replies" className="activity-replies mt-3 space-y-3 p-3 sm:p-4">
            {!hasTarget && jumpStatus==='missing' && <p role="status" className="text-xs text-gray-400">This reply is no longer available.</p>}
            {!hasTarget && jumpStatus==='error' && <button className="text-xs underline" onClick={()=>setRetry(n=>n+1)}>Retry opening this reply</button>}
            {!hasTarget && jumpStatus==='loading' && <p role="status" className="text-xs text-gray-400">Finding this reply…</p>}
            {!replyError && !loaded && <p role="status" className="text-xs text-gray-400">Loading replies…</p>}
            {loaded && capped && olderStatus !== 'end' && <button type="button" disabled={olderStatus === 'loading'} onClick={loadOlderReplies} className="min-h-9 rounded px-2 text-xs font-semibold text-white/80 hover:bg-white/10 disabled:opacity-60">{olderStatus === 'loading' ? 'Loading older replies…' : 'Load older replies'}</button>}
            {olderStatus === 'error' && <p role="alert" className="text-xs text-rose-200">Older replies could not be loaded. Try again.</p>}
            {olderStatus === 'empty-page' && <p role="status" className="text-xs text-gray-400">No replies in that batch. You can keep loading older replies.</p>}
            {loaded && !comments.length && <p className="text-xs text-gray-400">{capped && olderStatus !== 'end' ? 'No recent replies.' : 'No replies yet.'}</p>}
            {comments.length > 0 && <ol className="space-y-3">{comments.map(comment => {
                const reply = comment.data();
                const name = reply.username || 'AniLog member';
                return <li key={comment.id} ref={comment.id===targetReply?replyTarget:null} tabIndex={comment.id===targetReply?-1:undefined}
                  data-social-target={comment.id===targetReply || undefined} className="flex min-w-0 items-start gap-2.5">
                    <CommunityAvatar name={name} portrait={replyPortraits[reply.userId]} />
                    <div className="activity-reply-bubble min-w-0 flex-1 rounded-xl px-3 py-2">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                            {reply.userId && openUserProfile ? <button type="button" onClick={() => openUserProfile({ uid: reply.userId, username: name })} className="max-w-full break-words text-left font-semibold text-white hover:underline">{name}</button> : <strong className="break-words text-white">{name}</strong>}
                            <ActivityTime timestamp={reply.timestamp} />
                        </div>
                        <ReplyBody comment={comment} edited={olderEdits[comment.id]} own={!readOnly && !!userId && reply.userId===userId}
                          onReply={readOnly || !!pending ? undefined : ()=>{setDraft(prev=>'@'+name+' '+prev);replyInput.current?.focus();}}
                          onChange={text=>{
                            if (text===undefined) setOlderReplies(prev=>prev.filter(r=>r.id!==comment.id));
                            else if (olderReplies.includes(comment)) setOlderEdits(prev=>({...prev,[comment.id]:text}));
                          }}/>
                    </div>
                </li>;
            })}</ol>}
            {!readOnly && <form className="flex flex-wrap items-center gap-2" onSubmit={event => { event.preventDefault(); interact('comment'); }}>
                <span className="hidden sm:inline-flex"><CommunityAvatar name={username} portrait={replyPortraits[userId]} /></span>
                <input ref={replyInput} value={draft} onChange={event => setDraft(event.target.value)} disabled={pending === 'comment'} maxLength={500} aria-label="Write a reply" placeholder="Write a reply…" className="anilog-control min-w-0 flex-1 text-sm text-white" />
                <button type="submit" disabled={!draft.trim() || pending !== null || draft.trim().length+(hideReply?spoilerPrefix.length:0)>500} className="anilog-control shrink-0 text-xs font-semibold text-white disabled:opacity-40">{pending === 'comment' ? 'Sending…' : 'Reply'}</button>
                <div className="reply-actions w-full">
                  <label><input type="checkbox" disabled={!!pending} checked={hideReply} onChange={e=>setHideReply(e.target.checked)}/> Spoiler</label>
                  {['❤️','👏','😂','🔥'].map(emoji=><button type="button" key={emoji} disabled={!!pending || draft.length+emoji.length>500}
                    onClick={()=>{setDraft(prev=>prev+emoji);replyInput.current?.focus();}}>{emoji}</button>)}
                  <small>{draft.trim().length+(hideReply?spoilerPrefix.length:0)}/500</small>
                </div>
                {hideReply && <p className="w-full text-xs text-amber-200">Older versions may display the reply in full.</p>}
            </form>}
        </section>}
    </div>;
}

export function SocialPage({ library, db, userId, username, showToast, openUserProfile, readOnly = false, returnPoint = undefined, remember = undefined }) {
    // Only navigation coordinates and filters survive a profile visit. Never cache a private feed.
    const [initial] = useState(() => returnPoint && returnPoint.uid === userId ? returnPoint : null);
    const restoring = useRef(initial && {...initial});
    const [titlePosition, setTitlePosition] = useState<number | null>(null);
    const showTitle = media => {
        setTitlePosition(window.scrollY);
        setSelectedTitle(media);
    };
    const [feed, setFeed] = useState([]);
    const prefs = useSocialPreferences(userId);
    const [filter,setFilter] = useState(initial?.filter || 'All');
    const [medium,setMedium] = useState(initial?.medium || 'all');
    const [feedError,setFeedError] = useState(false);
    const [feedRetry,setFeedRetry] = useState(0);
    const [postError,setPostError] = useState(false);
    const filteredView = medium!=='all' || filter!=='All' || prefs.value.muted.length>0 || prefs.value.quiet.length>0;
    const [searchParams, setSearchParams] = useSearchParams();
    const requestedActivity = searchParams.get('activity') || '';
    const activityId = /^[^/]{1,128}$/.test(requestedActivity) ? requestedActivity : '';
    const requestedReply = searchParams.get('reply') || '';
    const targetReply = activityId && /^[\w-]{1,128}$/.test(requestedReply) ? requestedReply : '';
    const [focusedActivity, setFocusedActivity] = useState<{ id: string; item: any } | null>(null);
    const [selectedTitle, setSelectedTitle] = useState<ReturnType<typeof activityTitle>>(null);
    const [users, setUsers] = useState([]);
    const [friends, setFriends] = useState([]);
    const [friendsReady,setFriendsReady] = useState(false);
    const [friendsError,setFriendsError] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [peopleStatus, setPeopleStatus] = useState('idle');
    const [view, setView] = useState("feed");
    const [composerType, setComposerType] = useState("post");
    const [postText, setPostText] = useState("");
    const [reviewQuery,setReviewQuery] = useState('');
    const [reviewTitle, setReviewTitle] = useState("");
    const reviewLibrary=useMemo(()=>composerType==='review' && !readOnly ? (library || []).filter(item=>!item.hiddenFromStats)
        .sort((a,b)=>String(a.title||'').localeCompare(String(b.title||''))) : [],[library,composerType,readOnly]);
    const [spoiler, setSpoiler] = useState(false);
    const [reviewScore, setReviewScore] = useState(0);
    const [posting, setPosting] = useState(false);
    const { theme } = useContext(ThemeContext);

    const [feedStatus, setFeedStatus] = useState('loading');
    const [historyStatus, setHistoryStatus] = useState('end');
    const feedHistory = useRef<ReturnType<typeof subscribeCommunityActivity> | null>(null);
    const feedEnd = useRef<HTMLDivElement>(null);
    const authorKey = JSON.stringify(followedIds([userId, ...friends]).sort());
    useEffect(() => {
        if (!db || !userId || readOnly || !activityId) return;
        setFocusedActivity(null);
        setView('feed');
        const ref = doc(db, `artifacts/${appId}/public/data/activity/${activityId}`);
        return onSnapshot(ref, { includeMetadataChanges: true }, snapshot => {
            setFocusedActivity(snapshot.metadata.fromCache ? null : { id: activityId, item: snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } : null });
        }, () => setFocusedActivity({ id: activityId, item: null }));
    }, [db, userId, readOnly, activityId, feedRetry]);

    useEffect(() => {
        if (!db || !userId || readOnly) return;
        const unsubscribe = onSnapshot(doc(db, `artifacts/${appId}/public/data/users/${userId}`), snapshot => {
            setFriendsError(false);
            setFriends(followingPeople(snapshot.data()));
            setFriendsReady(true);
        }, () => { setFriendsError(true); setFriends([]); setFriendsReady(true); });
        return () => unsubscribe();
    }, [db, userId, readOnly, feedRetry]);

    useEffect(() => {
        if (!db || !userId || readOnly || !friendsReady || view !== 'feed' || activityId) return;
        setFeedError(false); setFeed([]); setFeedStatus('loading'); setHistoryStatus('end');
        const subscription = subscribeCommunityActivity(db, appId, userId, JSON.parse(authorKey), 32, items => {
            setFeed(items); setFeedStatus('ready');
        }, () => { setFeedError(true); setFeedStatus('ready'); }, setHistoryStatus);
        feedHistory.current = subscription;
        return () => { feedHistory.current = null; subscription(); };
    }, [db, userId, readOnly, view, friendsReady, authorKey, activityId, feedRetry]);

    useEffect(() => {
        setUsers([]);
        if (!db || view !== 'search' || !searchQuery.trim()) { setPeopleStatus('idle'); return; }
        setPeopleStatus('loading');
        let active = true;
        const timer = setTimeout(() => {
            searchPeople(db, appId, userId, searchQuery).then(people => {
                if (active) { setUsers(people); setPeopleStatus('ready'); }
            }).catch(() => { if (active) setPeopleStatus('error'); });
        }, 250);
        return () => { active = false; clearTimeout(timer); };
    }, [searchQuery, db, userId, view]);

    const publishPost = async () => {
        if (!db || !userId || !postText.trim() || posting || postText.length>(composerType==='review'?1000:500)) return;
        const linkedMedia = composerType === 'review' ? reviewLibrary.find(item => String(item.kitsuId || item.id) === reviewTitle) : null;
        const linkedMediaId = linkedMedia ? mediaFollowingId(linkedMedia) : '';
        if (composerType === 'review' && !linkedMediaId) { showToast('Choose a title from your library.', 'error'); return; }
        setPostError(false);
        setPosting(true);
        try {
            const activity = collection(db, `artifacts/${appId}/public/data/activity`);
            await setDoc(doc(activity, recentActivityId(doc(activity).id)), {
                userId, username, sharedBy: userId, audience: FOLLOWER_ACTIVITY_AUDIENCE, type: composerType === 'review' ? 'micro_review' : 'text_post',
                context: composerType === 'review' ? `reviewed ${reviewScore ? `${reviewScore}/10` : ''}` : 'posted',
                animeTitle: composerType === 'review' ? linkedMedia?.title || reviewTitle.trim() : '',
                animeKitsuId: linkedMediaId, animeImageUrl: linkedMedia?.imageUrl || '',
                ...(composerType === 'review' && reviewScore > 0 ? { reviewScore } : {}),
                mediaType: profileMediaType({ kitsuId: linkedMediaId }), spoiler,
                noteContent: postText.trim(), timestamp: serverTimestamp(),
            });
            setPostText(''); setReviewQuery(''); setReviewTitle(''); setReviewScore(0); setSpoiler(false);
            showToast(composerType === 'review' ? 'Review published!' : 'Post published!', 'success');
        } catch { setPostError(true); }
        setPosting(false);
    };

    const people = (view === 'friends' ? friends : users).flatMap(person => {
        const uid = typeof person === 'string' ? person : person?.uid;
        return uid ? [{ uid, username: person?.username || 'AniLog member' }] : [];
    });
    const focusedItem = focusedActivity?.id === activityId ? focusedActivity.item : null;
    const visibleFeed = useMemo(()=>activityId ? (focusedItem ? [focusedItem] : []) : feed.filter(item=>{
      if (medium !== 'all') {
        const media = activityTitle(item);
        if (!media || profileMediaType(media) !== medium) return false;
      }
      if (item.userId!==userId && muted(item,prefs.value)) return false;
      if (filter==='Ratings') return (item.type==='rate'||item.reviewScore>0||item.sessionRating);
      if (filter==='Reviews') return item.type==='micro_review';
      if (filter==='Posts') return ['text_post','micro_review','note'].includes(item.type);
      if (filter==='Saved') return prefs.value.saved.some(x=>x.id===item.id ||
        item.progressUpdates?.some(update=>update.id===x.id) || item.sessionThreads?.some(thread=>thread.id===x.id));
      if (filter==='Watching') {const topic=topicFor(item); return prefs.value.watching.some(x=>x.id===topic?.id);}
      return true;
    }),[activityId,focusedItem,feed,userId,prefs.value,filter,medium]);
    const visitProfile = (person, id:string) => {
        if (remember && !activityId) {
            const row = document.getElementById('social-'+id);
            remember({uid:userId, id, top:row?.getBoundingClientRect().top || 0,
                y:window.scrollY, medium, filter, pages:Math.ceil(Math.max(0,feed.length-32)/25)});
        }
        openUserProfile(person);
    };
    useEffect(() => {
        remember?.(null);
        const cancel = () => { restoring.current=null; };
        window.addEventListener('wheel',cancel);
        window.addEventListener('touchstart',cancel);
        window.addEventListener('pointerdown',cancel);
        return () => {
            window.removeEventListener('wheel',cancel);
            window.removeEventListener('touchstart',cancel);
            window.removeEventListener('pointerdown',cancel);
        };
    }, [remember]);
    useEffect(() => {
        if (selectedTitle) return;
        if (titlePosition !== null) {
            window.scrollTo(0,titlePosition);
            setTitlePosition(null);
            return;
        }
    },[selectedTitle,titlePosition]);
    useEffect(() => {
        if (activityId) {
            restoring.current = null;
            const focusCard = document.getElementById("social-"+activityId);
            if (focusCard) {
                focusCard.focus({preventScroll:true});
                focusCard.scrollIntoView({block:'center'});
            }
            return;
        }
    },[activityId,focusedItem?.id,targetReply]);
    useEffect(() => {
        if (!restoring.current || feedStatus !== 'ready' || !prefs.ready || historyStatus === 'loading') return;
        const timer = window.setTimeout(() => {
            const point = restoring.current;
            if (!point) return;
            const anchor = document.getElementById('social-'+point.id);
            if (!anchor && historyStatus==='idle' && point.pages>0) {
                point.pages--;
                void feedHistory.current?.loadMore();
                return;
            }
            restoring.current = null;
            if (anchor) {
                anchor.scrollIntoView({block:'start'});
                window.scrollBy(0,anchor.getBoundingClientRect().top-point.top);
            } else window.scrollTo(0,point.y);
        },120);
        return () => window.clearTimeout(timer);
    },[visibleFeed,feedStatus,historyStatus,prefs.ready]);
    // Never walk the whole history to fill a sparse filter or a muted page.
    const manualHistory = filteredView && visibleFeed.length < 8;
    useEffect(() => {
        const element = feedEnd.current;
        if (manualHistory || !element || view !== 'feed' || activityId || historyStatus !== 'idle' || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) void feedHistory.current?.loadMore();
        }, { rootMargin: '240px 0px' });
        observer.observe(element);
        return () => observer.disconnect();
    }, [view, activityId, historyStatus, manualHistory]);

    const portraits = useCommunityPortraits(db, appId, view === 'feed' ? visibleFeed.map(item => item.userId) : people.map(person => person.uid));

    return (
        <div className="space-y-6 max-w-4xl mx-auto">
            <h1 className="text-3xl font-bold">Community</h1>
            <nav aria-label="Community views" className="flex flex-wrap gap-2 border-b border-white/10">
                {[['feed', 'Activity'], ...(!readOnly ? [['friends', 'Following']] : []), ['search', 'Find people']].map(([id, label]) => <button type="button" key={id} aria-pressed={view === id} onClick={() => { if (activityId) setSearchParams({}, { replace: true }); setView(id); }} className={`border-b-2 px-3 py-3 text-sm font-semibold ${view === id ? 'border-white text-white' : 'border-transparent text-gray-400 hover:text-white'}`}>{label}{id === 'friends' && <span className="ml-2 text-xs opacity-60">{friends.length}</span>}</button>)}
            </nav>

            {friendsError && !activityId && <p role="alert" className="text-sm text-amber-200">Following couldn’t load. <button className="underline" onClick={()=>setFeedRetry(n=>n+1)}>Retry</button></p>}
            {view === 'feed' && (
                <div className="space-y-4">
                    {activityId && <button type="button" onClick={() => setSearchParams({}, { replace: true })} className={`rounded-md px-2 py-1 text-sm font-semibold hover:underline ${theme.accentText}`}>Back to activity feed</button>}
                    {!readOnly && !activityId && <fieldset disabled={posting} className="anilog-surface min-w-0 rounded-2xl p-5">
                        <p className="mb-3 text-xs text-gray-400">Followers can see new tracking updates, posts, and reviews. Personal notes are private.</p>
                        <div className="mb-4 flex gap-2">{[{ id: 'post', label: 'Post' }, { id: 'review', label: 'Micro-review' }].map(option => <button key={option.id} onClick={() => setComposerType(option.id)} className={`rounded-xl px-4 py-2 text-xs font-black ${composerType === option.id ? 'bg-white text-black' : 'bg-white/5 text-gray-500'}`}>{option.label}</button>)}</div>
                        {composerType === 'review' && <div className="mb-3 grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                          <input className="anilog-control w-full sm:col-span-2" type="search" aria-label="Filter review titles" placeholder="Search your library…" value={reviewQuery} onChange={e=>{setReviewQuery(e.target.value);setReviewTitle('');}}/>
                          <select aria-label="Review title" value={reviewTitle} onChange={event => setReviewTitle(event.target.value)} className="anilog-control min-w-0 w-full"><option value="">Choose from your library…</option>{reviewLibrary.filter(item=>String(item.title).toLocaleLowerCase().includes(reviewQuery.trim().toLocaleLowerCase())).map(item => <option key={item.id} value={String(item.kitsuId || item.id)}>{item.mediaType === 'vn' ? 'VN · ' : item.mediaType === 'manga' ? 'Manga · ' : ''}{item.title}</option>)}</select><select aria-label="Review score" value={reviewScore} onChange={event => setReviewScore(Number(event.target.value))} className="anilog-control"><option value="0">No score</option>{reviewScores.map(value => <option key={value} value={value}>{value}/10</option>)}</select></div>}
                        {postError && <p role="alert" className="mb-2 text-sm text-rose-200">Couldn’t publish. Your draft is still here. Try again when connected.</p>}
                        <textarea disabled={posting} value={postText} onChange={event => setPostText(event.target.value)} maxLength={composerType === 'review' ? 1000 : 500} placeholder={composerType === 'review' ? 'Your spoiler-free quick take…' : 'Share what you are watching or thinking…'} className="h-24 w-full resize-none rounded-xl border border-white/10 bg-black/30 p-4 text-sm text-white placeholder-gray-600" />
                        <div className="mt-3 flex items-center gap-3"><label className="flex items-center gap-2 text-[10px] font-bold text-gray-500"><input type="checkbox" checked={spoiler} onChange={event => setSpoiler(event.target.checked)} className="accent-red-500" /> Contains spoilers</label><span className="ml-auto text-[10px] text-gray-600">{postText.length}/{composerType === 'review' ? 1000 : 500}</span><button onClick={publishPost} disabled={!postText.trim() || posting || postText.length>(composerType==='review'?1000:500) || (composerType === 'review' && !reviewTitle)} className={`rounded-xl px-5 py-2 text-xs font-black text-white disabled:opacity-40 ${theme.button}`}>{posting ? 'Publishing…' : 'Publish'}</button></div>
                    </fieldset>}
                    {!activityId && <FeedControls medium={medium} setMedium={setMedium} prefs={prefs} filter={filter} setFilter={setFilter} openSaved={id=>setSearchParams({activity:id})}/>}
                    {!activityId && feed.length>0 && !visibleFeed.length && <p role="status" className="text-sm text-gray-400">No matches in loaded activity. Try another filter or load older posts.</p>}
                    {visibleFeed.map(item => {
                        const media = activityTitle(item);
                        const openTitle = media ? () => showTitle(media) : undefined;
                        return (
                            <div
                                style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 140px' }}
                                tabIndex={activityId ? -1 : undefined}
                                id={'social-'+item.id}
                                data-social-target={!!activityId && !targetReply || undefined}
                                key={activityId ? `focused-${item.id}-${targetReply}` : item.id}
                                className="bg-white/[0.035] border border-white/10 p-4 rounded-lg flex gap-3 items-start hover:bg-white/5 transition-colors group"
                            >
                                <CommunityAvatar name={item.username} portrait={portraits[item.userId]} />
                                <div className="min-w-0 flex-grow break-words">
                                    <p className="text-gray-300 text-sm leading-relaxed">
                                        <button type="button" className="font-semibold text-white hover:underline" onClick={() => visitProfile({ uid: item.userId, username: item.username },item.id)}>{item.username || 'AniLog member'}</button>{' '}
                                        <span className="opacity-60 mr-1">{item.context}</span>{' '}
                                        <ActivityMediaBadge mediaId={media?.kitsuId} />
                                        {openTitle && item.animeTitle ? (
                                            <button type="button" aria-haspopup="dialog" onClick={openTitle} className={`max-w-full rounded-sm break-words text-left font-bold hover:underline focus-visible:outline focus-visible:outline-2 ${theme.accentText}`}>{item.animeTitle}</button>
                                        ) : <span className={`font-bold ${theme.accentText}`}>{item.animeTitle}</span>}
                                    </p>
                                    {item.noteContent && !item.spoiler && (
                                        <div className="review-copy">{item.noteContent}</div>
                                    )}
                                    {item.noteContent && item.spoiler && <details className="mt-2 rounded-lg border border-red-500/15 bg-red-500/[0.04] p-2 text-xs text-gray-400"><summary className="cursor-pointer font-bold text-red-300">Spoiler — click to reveal</summary><p className="review-copy">{item.noteContent}</p></details>}
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <ActivityTime timestamp={item.timestamp} />
                                      {!readOnly && <PostTools item={item} prefs={prefs} own={item.userId===userId}/>}
                                    </div>
                                    <SocialActions db={db} activityId={item.id} userId={userId} username={username} readOnly={readOnly} openUserProfile={person=>visitProfile(person,item.id)} targetReply={targetReply} initiallyOpen={Boolean(activityId)} />
                                    {item.sessionThreads && <details className="mt-2 text-xs text-gray-400">
                                      <summary>Other updates in this session</summary>
                                      {item.sessionThreads.map(thread=><div key={thread.id} className="mt-2 border-l border-white/10 pl-3">
                                        <p>{thread.context} {thread.animeTitle}</p>
                                        <SocialActions db={db} activityId={thread.id} userId={userId} username={username} readOnly={readOnly} openUserProfile={person=>visitProfile(person,item.id)}/>
                                      </div>)}
                                    </details>}
                                    {item.progressUpdates && <details className="mt-2 text-xs text-gray-400">
                                        <summary className="cursor-pointer hover:text-white">{item.progressKind === 'game' ? 'Individual playtime updates' : item.progressKind === 'reading' ? 'Individual reading updates' : item.progressKind === 'chapter' ? 'Individual chapter updates' : 'Individual episode activity'}</summary>
                                        {item.progressUpdates.slice(1).map(update => <div key={update.id} className="mt-2 border-l border-white/10 pl-3">
                                            <p>{item.progressKind === 'game' ? `${gameTime(update.value)} played` : item.progressKind === 'reading' ? `${update.value}% read` : item.progressKind === 'chapter' ? (update.start < update.value ? `Chapters ${update.start}–${update.value}` : `Chapter ${update.value}`) : `Episode ${update.value}`}</p>
                                            <SocialActions db={db} activityId={update.id} userId={userId} username={username} readOnly={readOnly} openUserProfile={person=>visitProfile(person,item.id)} />
                                        </div>)}
                                    </details>}
                                </div>
                                {item.animeImageUrl && (openTitle ? (
                                    <button type="button" onClick={openTitle} aria-haspopup="dialog" aria-label={`Open details for ${item.animeTitle || 'this title'}`} className="shrink-0 rounded-lg">
                                        <img src={item.animeImageUrl} className="h-14 w-10 rounded-lg border border-white/10 object-cover transition-transform hover:scale-105" loading="lazy" decoding="async" alt="" referrerPolicy="no-referrer" />
                                    </button>
                                ) : <img src={item.animeImageUrl} className="h-14 w-10 shrink-0 rounded-lg border border-white/10 object-cover" loading="lazy" decoding="async" alt="" referrerPolicy="no-referrer" />)}
                            </div>
                        );
                    })}
                    {(activityId ? focusedActivity?.id !== activityId : feedStatus === 'loading') && <p role="status" className="py-8 text-sm text-gray-400">Loading activity…</p>}
                    {(activityId ? focusedActivity?.id === activityId && !focusedItem : feedError) && <p role="alert" className="py-8 text-sm text-gray-400">Activity is unavailable. <button className="underline" onClick={()=>setFeedRetry(n=>n+1)}>Retry</button></p>}
                    {!activityId && !feedError && !friendsError && feedStatus === 'ready' && !feed.length && <div className="text-center py-20 text-gray-500 font-medium">No recent activity from you or the people you follow.</div>}
                    {!activityId && feed.length > 0 && <div ref={feedEnd} className="flex justify-center py-6">
                        {historyStatus === 'end' ? <p className="text-xs text-gray-400">You’ve reached the start of the feed.</p>
                            : historyStatus === 'loading' ? <p role="status" className="text-sm text-gray-300">Loading older activity…</p>
                            : <button type="button" className="anilog-control" onClick={() => void feedHistory.current?.loadMore()}>{historyStatus === 'error' ? 'Retry loading older activity' : 'Load older activity'}</button>}
                    </div>}
                </div>
            )}

            {view === 'friends' && (
                <div className="space-y-4">
                    <button type="button" onClick={() => setView('search')} className="inline-flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2 text-sm font-semibold hover:bg-white/10"><SearchIcon size={16} /> Find people</button>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {people.map(person => (
                            <motion.button type="button" whileTap={{ scale: 0.98 }} key={person.uid} onClick={() => openUserProfile(person)} className="community-profile-row">
                                <CommunityAvatar name={person.username} portrait={portraits[person.uid]} />
                                <span className="min-w-0 flex-1 break-words font-semibold">{person.username}</span>
                                <ChevronDownIcon size={15} className="-rotate-90 shrink-0 text-gray-400" />
                            </motion.button>
                        ))}
                    </div>
                    {friends.length === 0 && <p className="text-center text-gray-500 py-10">You haven't added any friends yet.</p>}
                </div>
            )}

            {view === 'search' && (
                <div className="space-y-6">
                     <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-gray-500">
                            <SearchIcon />
                        </div>
                        <input
                            type="text"
                            className="block w-full pl-12 pr-4 py-4 border border-white/10 rounded-2xl bg-white/5 text-gray-100 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                            placeholder="Search users..."
                            aria-label="Search people by username"
                            maxLength={80}
                            value={searchQuery}
                            onChange={(e) => { setUsers([]); setPeopleStatus(e.target.value.trim() ? 'loading' : 'idle'); setSearchQuery(e.target.value); }}
                            autoFocus
                        />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {people.map(person => (
                            <motion.button type="button" whileTap={{ scale: 0.98 }} key={person.uid} onClick={() => openUserProfile(person)} className="community-profile-row">
                                <CommunityAvatar name={person.username} portrait={portraits[person.uid]} />
                                <span className="min-w-0 flex-1 break-words font-semibold">{person.username}</span>
                                <ChevronDownIcon size={15} className="-rotate-90 shrink-0 text-gray-400" />
                            </motion.button>
                        ))}
                    </div>
                    <div role="status" className="text-sm text-gray-400">
                        {peopleStatus === 'loading' && 'Searching...'}
                        {peopleStatus === 'error' && 'Search is unavailable. Try again.'}
                        {peopleStatus === 'ready' && (!users.length ? 'No matching usernames.' : `${users.length} suggestion${users.length === 1 ? '' : 's'}`)}
                    </div>
                </div>
            )}

            {selectedTitle && (isGameId(selectedTitle.kitsuId)
                ? <GameDetails key={selectedTitle.kitsuId} game={gameTitle(selectedTitle.kitsuId, selectedTitle.title)}
                    {...{ db, appId, uid: readOnly ? undefined : userId, username }} onClose={() => setSelectedTitle(null)} onSaved={removed => {
                        setSelectedTitle(null);
                        showToast(removed ? 'Game removed.' : 'Game log saved.', 'success');
                    }} />
                : <TitleStack key={selectedTitle.kitsuId} anime={selectedTitle} db={db} userId={userId} ownerId={userId} username={username} readOnly={readOnly} onClose={() => setSelectedTitle(null)} />)}
        </div>
    )
}

function DetailBanner({ src }: { src: string }) {
    const [wide, setWide] = useState(false);
    return <div className="media-detail-art" aria-hidden="true">
        <img src={src} alt="" decoding="async" referrerPolicy="no-referrer" data-wide={wide}
            onLoad={event => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                setWide(naturalHeight > 0 && naturalWidth / naturalHeight >= 1.35);
            }} />
    </div>;
}

function TitleStack(props: React.ComponentProps<typeof AnimeDetailsModal>) {
    const [trail, setTrail] = useState<any[]>([]);
    const current = trail.at(-1);
    const library = useContext(TitleLibraryContext);
    const title = current || props.anime;
    const connections = useMemo(()=>props.hideFollowing || props.readOnly ? undefined : titleConnections(title,library),
      [props.hideFollowing,props.readOnly,title,library]);
    const back = () => setTrail(history=>history.slice(0,-1));
    if (current && isGameId(current.id)) return <GameDetails key={current.id} game={gameTitle(current.id,current.title)}
      db={props.db} appId={appId} uid={props.userId} username={props.username} onClose={back} onSaved={back}/>;
    const open = (entry: any) => setTrail(history => [...history.slice(-11), entry]);
    return <AnimeDetailsModal {...props} key={trail.length + ":" + (current?.id || props.anime.kitsuId || props.anime.id)}
        {...(current ? { anime: current, sharedProgress: undefined, visitorPreviewLog: undefined, preloaded: false } : {})}
        connections={connections}
        onRelated={props.hideFollowing ? undefined : media=>{
            const existing=connections?.saved.get(media.id);
            open(existing && profileMediaId(existing)!==media.id ? existing : media);
        }}
        onPrevious={current ? back : undefined} />;
}

function AnimeDetailsModal({ connections = undefined as ReturnType<typeof titleConnections> | undefined, anime, onClose, db, userId, ownerId, username, onComplete = undefined, readOnly = false, hideFollowing = false, sharedProgress = undefined, visitorPreviewLog = undefined, preloaded = false, onSignIn = undefined, onRelated = undefined, onPrevious = undefined }) {
    const { theme, reduceEffects } = useContext(ThemeContext);
    const systemReducedMotion = useReducedMotion();
    const reducedMotion = reduceEffects || systemReducedMotion;
    const [closing, setClosing] = useState(false);
    const savingRef = useRef(false);
    const [status, setStatus] = useState("watching");
    const [readingHours, setReadingHours] = useState('');
    const [readingMinutes, setReadingMinutes] = useState('');
    const mangaMinutes = Number(readingHours) * 60 + Number(readingMinutes);
    const [episodes, setEpisodes] = useState(0);
    const [score, setScore] = useState(0);
    const [notes, setNotes] = useState("");
    const [moments,setMoments] = useState<Moment[]>([]);
    const [favorite, setFavorite] = useState(false);
    const [priority, setPriority] = useState("normal");
    const [repeatCount, setRepeatCount] = useState(0);
    const [startedAt, setStartedAt] = useState("");
    const [completedAt, setCompletedAt] = useState("");
    const [personalTags, setPersonalTags] = useState([]);
    const [tagDraft, setTagDraft] = useState("");
    const [shareNoteActivity, setShareNoteActivity] = useState(false);
    const [vnJournal, setVnJournal] = useState(() => readVnJournal());
    const [journalDirty, setJournalDirty] = useState(false);
    const [discardJournal, setDiscardJournal] = useState(false);
    const [loading, setLoading] = useState(false);
    const [chosenArt, setChosenArt] = useState("");
    const [existingData, setExistingData] = useState(null);
    const [logLoaded, setLogLoaded] = useState(false);
    const [logError, setLogError] = useState("");
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [hydratedMedia, setHydratedMedia] = useState(preloaded ? anime : null);
    const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
    const [detailsError, setDetailsError] = useState("");
    const [extraDetailsOpen, setExtraDetailsOpen] = useState(false);
    const [synopsisExpanded, setSynopsisExpanded] = useState(false);
    const [fetchedGenres, setFetchedGenres] = useState(anime.genres || anime.attributes?.genres || []);
    const [cast, setCast] = useState([]);
    const [skippedFiller, setSkippedFiller] = useState('');
    const [skipFillerOnRewatches, setSkipFillerOnRewatches] = useState(false);
    
    // Voice Actor Feature
    const [selectedCharacter, setSelectedCharacter] = useState(null);

    const closeDetails = useCallback(() => {
        if (reducedMotion) onClose();
        else setClosing(true);
    }, [reducedMotion, onClose]);
    const original = existingData || {};
    const originalStatus = ({ reading: 'watching', planning: 'planned', on_hold: 'paused' })[original.status] || original.status || 'watching';
    const edited = logLoaded && !readOnly && userId === ownerId && (
        mangaMinutes !== Math.round(Number(original.readingTimeHours || 0) * 60) ||
        Boolean(chosenArt && chosenArt !== original.imageUrl) || status !== originalStatus || episodes !== Number(original.watchedEpisodes || 0) || score !== Number(original.score || 0) ||
        JSON.stringify(moments)!==JSON.stringify(readMoments(original.moments)) || notes !== (original.notes || '') || favorite !== Boolean(original.favorite) || priority !== (original.priority || 'normal') ||
        repeatCount !== Number(original.repeatCount || 0) || startedAt !== (original.startedAt || '') || completedAt !== (original.completedAt || '') ||
        skippedFiller !== (original.skippedAnimeFiller || '') || skipFillerOnRewatches !== (original.skipFillerOnRewatches === true) ||
        shareNoteActivity !== (original.shareNoteActivity === true) || Boolean(tagDraft.trim()) ||
        JSON.stringify(personalTags) !== JSON.stringify(original.personalTags || []));
    const pendingNavigation = useRef<() => void>(null);
    const navigateTitle = useCallback((next: () => void) => {
        if (journalDirty || edited) {
            pendingNavigation.current = next;
            setDiscardJournal(true);
        } else next();
    }, [edited, journalDirty]);
    const requestClose = useCallback(() => {
        if (discardJournal) setDiscardJournal(false);
        else navigateTitle(closeDetails);
    }, [discardJournal, navigateTitle, closeDetails]);
    const dialogRef = useDialogFocus(requestClose, loading || closing);
    const title = anime.title || anime.canonicalTitle || hydratedMedia?.attributes?.canonicalTitle || anime.attributes?.canonicalTitle;
    const cataloguePoster = hydratedMedia?.attributes?.posterImage?.original || hydratedMedia?.attributes?.posterImage?.large || anime.imageUrl ||
        anime.posterImage?.original || 
        anime.posterImage?.large || 
        anime.posterImage?.medium || 
        anime.posterImage?.small || 
        anime.attributes?.posterImage?.original || 
        anime.attributes?.posterImage?.large || 
        anime.attributes?.posterImage?.medium || 
        anime.attributes?.posterImage?.small || 
        anime.attributes?.coverImage?.original ||
        '';
    const poster = chosenArt || existingData?.imageUrl || cataloguePoster;
    const details = hydratedMedia?.attributes || anime.attributes || anime;
    const relationLabels = {PREQUEL:'Prequel',SEQUEL:'Sequel',SOURCE:'Original source',ADAPTATION:'Adaptation',SPIN_OFF:'Spin-off',SIDE_STORY:'Side story',PARENT:'Parent story'};
    const relatedMedia = useMemo(() => {
        const order = ['PREQUEL','SEQUEL','SOURCE','ADAPTATION','SPIN_OFF','PARENT','SIDE_STORY'];
        const priority = edge => order.indexOf(edge.relationType) < 0 ? order.length : order.indexOf(edge.relationType);
        const seen = new Set();
        return (details.relations || []).filter(edge=>{
            if (!edge.media?.id || seen.has(edge.media.id)) return false;
            seen.add(edge.media.id);
            return true;
        }).sort((a,b)=>priority(a)-priority(b));
    }, [details.relations]);
    const connected = connections?.linked || [];
    const [expandedRelations, setExpandedRelations] = useState(false);
    const recommendations = details.recommendations || [];
    const anilistCharacters = details.characters || [];
    const kitsuId = anime.kitsuId || anime.id || anime.attributes?.kitsuId || anime.attributes?.id;
    const mediaType = profileMediaType(anime);
    const isVn = mediaType === 'vn', isManga = mediaType === 'manga';
    const reading = mediaType !== 'anime';
    const listedEpisodes = isManga
        ? Number(hydratedMedia?.attributes?.chapterCount ?? anime.chapterCount ?? anime.attributes?.chapterCount ?? anime.totalEpisodes) || 0
        : Number(hydratedMedia?.attributes?.episodeCount) > 0 ? Number(hydratedMedia.attributes.episodeCount) : anime.totalEpisodes || anime.episodeCount || anime.attributes?.episodeCount || 0;
    const streamingLinks = isManga ? [] : [...(details.streamingEpisodes || []), ...(details.externalLinks || []).filter(link => link.type === 'STREAMING')];
    const synopsisText = details.synopsis || anime.synopsis || anime.attributes?.synopsis;
    const synopsis = isVn ? vnSynopsis(synopsisText) : synopsisText;
    const isAniList = anime.provider === 'anilist' || anime.attributes?.provider === 'anilist' || /^(?:anilist|manga):/.test(String(kitsuId));
    const isKitsu = !reading && !isAniList;
    const runtimeEntry = { ...anime, attributes: details, totalEpisodes: listedEpisodes, durationMinutes: Number(details.episodeLength || anime.durationMinutes || 0), showType: details.showType || anime.showType };
    const resolvedRuntime = runtimeFor(runtimeEntry);
    const totalEps = listedEpisodes || (!reading ? resolvedRuntime.total : 0);
    const chapterLimit = Number(totalEps) || Number.MAX_SAFE_INTEGER;
    const supportsFiller = !reading && !resolvedRuntime.film;
    const cover = details.coverImage?.original || anime.attributes?.coverImage?.original;
    const banner = cover && ![poster, details.posterImage?.original, details.posterImage?.large].includes(cover) ? cover : '';

    const isOwner = Boolean(userId) && userId === ownerId && !readOnly;
    const ownPreviewLog = readOnly && userId && userId === ownerId ? visitorPreviewLog : null;
    const viewedLog = sharedProgress?.entry || (!isOwner && logLoaded ? existingData : null);
    const viewedTime = supportsFiller && viewedLog?.skippedAnimeFiller ? timeFor({
        ...runtimeEntry, status: viewedLog.status, watchedEpisodes: viewedLog.watchedEpisodes, skippedAnimeFiller: viewedLog.skippedAnimeFiller,
    }) : null;
    const viewedFillerSummary = viewedTime?.skippedFillerEpisodes > 0 ? <p className="w-full text-xs text-gray-300">
        {viewedTime.duration > 0 && `${exactTime(viewedTime.minutes)} estimated watch time · `}
        {viewedTime.skippedFillerEpisodes} filler {viewedTime.skippedFillerEpisodes === 1 ? 'episode' : 'episodes'} skipped
    </p> : null;
    const followingMediaId = mediaFollowingId(anime);
    const showFollowing = !hideFollowing && db && userId && followingMediaId && auth?.currentUser?.uid === userId && !auth.currentUser.isAnonymous;

    const sharePath = titleLinkPath(mediaFollowingId(anime));
    async function copyTitleLink() {
        try {
            await navigator.clipboard.writeText(new URL(sharePath, window.location.origin).href);
            setCopyState('copied');
        } catch {
            setCopyState('manual');
        }
    }

    useEffect(() => {
        if (!kitsuId || preloaded) return;
        let active = true;
        setHydratedMedia(null);
        setDetailsError("");
        const publicId = isAniList && /^\d+$/.test(String(kitsuId)) ? `${isManga ? 'manga' : 'anilist'}:${kitsuId}` : isVn && /^\d+$/.test(String(kitsuId)) ? `v${kitsuId}` : kitsuId;
        fetchMediaDetails(publicId)
            .then(media => { if (active) { setHydratedMedia(media); if (media?.attributes?.genres?.length) setFetchedGenres(media.attributes.genres); } })
            .catch(() => { if (active) setDetailsError("Extra details could not be loaded."); });
        return () => { active = false; };
    }, [kitsuId, isAniList, isManga, isVn, preloaded]);

    useEffect(() => {
        let active = true;
        if (!isKitsu || !kitsuId || !extraDetailsOpen) return;
        const controller = new AbortController();
        
        // Fetch Genres & Cast if not present
        {
            fetch(`${KITSU_API_URL}/anime/${kitsuId}/genres`, { signal: controller.signal })
                .then(r => r.json())
                .then(data => {
                    if(active && data.data) {
                        const g = data.data.map(item => item.attributes.name);
                        setFetchedGenres(g);
                    }
                }).catch(() => {});
                
             // Fetch Cast
            fetch(`https://kitsu.io/api/edge/casting?filter[media_type]=Anime&filter[media_id]=${kitsuId}&filter[is_character]=true&include=character,person&sort=-featured&page[limit]=6`, { signal: controller.signal })
                .then(res => res.json())
                .then(data => {
                    if (active && data.included) {
                        const chars = data.data.map(c => {
                             const charData = data.included.find(i => i.type === 'characters' && i.id === c.relationships.character.data.id);
                             const personData = data.included.find(i => i.type === 'people' && i.id === c.relationships.person.data.id);
                             return {
                                 id: c.id,
                                 name: charData?.attributes?.name,
                                 image: charData?.attributes?.image?.original,
                                 voiceActor: personData?.attributes?.name
                             }
                        });
                        setCast(chars);
                    }
                })
                .catch(() => {});
        }
        return () => { active = false; controller.abort(); };
    }, [isKitsu, kitsuId, extraDetailsOpen]);

    useEffect(() => {
        let active = true;
        setChosenArt("");
        setLogLoaded(false);
        setLogError("");
        if (!db || !ownerId || !kitsuId) { setLogLoaded(true); return; }
        const fetchUserData = async () => {
            try {
                const docRef = doc(db, `artifacts/${appId}/public/data/users/${ownerId}/${isOwner ? 'animeList' : 'publicLibrary'}`, String(kitsuId));
                const snap = ownPreviewLog ? null : await getDocFromServer(docRef);
                if (!active) return;
                const data = ownPreviewLog || (snap?.exists() ? snap.data() : null);
                const minutes = isManga ? Math.round(Number(data?.readingTimeHours || 0) * 60) : 0;
                setReadingHours(String(Math.floor(minutes/60) || ''));
                setReadingMinutes(String(minutes % 60 || ''));
                if (isOwner && isVn) setVnJournal(readVnJournal(data));
                if (data) {
                    setExistingData(data);
                    setStatus(data.status === 'reading' ? 'watching' : data.status === 'planning' ? 'planned' : data.status === 'on_hold' ? 'paused' : data.status || 'watching');
                    setEpisodes(Number(data.watchedEpisodes || 0));
                    setScore(Number(data.score || 0));
                    setNotes(data.notes || "");
                    setMoments(isOwner?readMoments(data.moments):[]);
                    setFavorite(Boolean(data.favorite));
                    setPriority(data.priority || "normal");
                    setRepeatCount(Number(data.repeatCount || 0));
                    setSkippedFiller(typeof data.skippedAnimeFiller === 'string' ? data.skippedAnimeFiller : '');
                    setSkipFillerOnRewatches(data.skipFillerOnRewatches === true);
                    setStartedAt(data.startedAt || "");
                    setCompletedAt(data.completedAt || "");
                    setPersonalTags(Array.isArray(data.personalTags) ? data.personalTags : []);
                    setShareNoteActivity(data.shareNoteActivity === true);
                    if(data.genres) setFetchedGenres(data.genres); 
                } else if (isOwner) {
                    setExistingData(null);
                    setNotes("");setMoments([]);setShareNoteActivity(false);
                    setStatus("watching");
                    setEpisodes(0);
                    setScore(0);
                    setSkippedFiller('');
                    setSkipFillerOnRewatches(false);
                }
                setLogLoaded(true);
            } catch(e) {
                console.error(e);
                if (active) setLogError("Your log could not be loaded. Retry before making changes.");
            }
        };
        fetchUserData();
        return () => { active = false; };
    }, [db, ownerId, kitsuId, isOwner, isVn, isManga, loadAttempt, ownPreviewLog]);

    const handleSave = async (journalToSave = vnJournal, keepOpen = false, session?: { progress?: number }) => {
        if (!isOwner || readOnly || !db || !kitsuId || !logLoaded || savingRef.current) return false;
        if (globalThis.navigator?.onLine===false) { setLogError('Offline. Keep this editor open and save again when connected.'); return false; }
        if ((!session || !existingData) && moments.some(m=>!m.text.trim())) {
            setLogError('Write something in each private journal entry or remove the empty entry.');
            return false;
        }
        if (session?.progress !== undefined && !validVnProgress(session.progress)) return false;
        if (isManga && (![readingHours, readingMinutes].every(value => /^\d*$/.test(value)) ||
            Number(readingMinutes) >= 60 || mangaMinutes > 6000000)) {
            setLogError('Use whole hours and 0–59 minutes, up to 100,000 hours.');
            return false;
        }
        const today = trackingDay();
        const previousProgress = Math.max(0, Math.floor(Number(existingData?.watchedEpisodes) || 0));
        const limit = progressLimit({ mediaType, totalEpisodes: totalEps });
        const sessionOnly = Boolean(session && existingData);
        const progress = session ? session.progress ?? previousProgress : episodes;
        const bounded = Math.max(0, Math.min(limit || Infinity, Math.floor(Number(progress) || 0)));
        const requested = sessionOnly ? existingData.status : status;
        const reachedEnd = limit > 0 && bounded === limit && bounded > previousProgress;
        const nextStatus = reachedEnd && ['watching', 'reading'].includes(requested) ? 'completed' : requested;
        const finishing = nextStatus === 'completed' && existingData?.status !== 'completed';
        const starting = nextStatus === 'watching' && !['watching', 'reading'].includes(existingData?.status);
        const resolvedStartedAt = sessionOnly ? existingData.startedAt : startedAt || (starting && !completedAt && !previousProgress ? today : '');
        const resolvedCompletedAt = (sessionOnly ? existingData.completedAt : completedAt) || (finishing ? today : '');
        const datesChanged = resolvedStartedAt !== (existingData?.startedAt || '') || resolvedCompletedAt !== (existingData?.completedAt || '');
        if ((!sessionOnly || finishing) && datesChanged && resolvedStartedAt && resolvedCompletedAt && resolvedCompletedAt < resolvedStartedAt) {
            setLogError("The finish date cannot be earlier than the start date.");
            return false;
        }
        const fillerChanged = supportsFiller && (skippedFiller !== (existingData?.skippedAnimeFiller ?? '')
            || skipFillerOnRewatches !== (existingData?.skipFillerOnRewatches === true));
        const fillerRanges = fillerChanged ? parseFillerEpisodes(skippedFiller, resolvedRuntime.total) : [];
        if (!fillerRanges) {
            setLogError('Check the episode numbers in the filler section before saving.');
            return false;
        }
        setLogError("");
        savingRef.current = true;
        setLoading(true);
        try {
            const docRef = doc(db, `artifacts/${appId}/public/data/users/${userId}/animeList`, String(kitsuId));
            const journalFields = isVn ? vnJournalFields(journalToSave) : {};
            const sessionProgress = session?.progress;
            const revision = value => value?.toMillis?.() ?? value;
            const data = {
                kitsuId: String(kitsuId),
                title,
                imageUrl: poster,
                totalEpisodes: totalEps,
                ...(isManga && (mangaMinutes || existingData?.readingTimeHours) ? { readingTimeHours: mangaMinutes / 60 } : {}),
                status: nextStatus,
                watchedEpisodes: finishing && limit ? limit : bounded,
                score: Number(score),
                notes,
                ...(JSON.stringify(moments)!==JSON.stringify(readMoments(existingData?.moments)) ? {moments} : {}),
                favorite,
                priority,
                repeatCount: Number(repeatCount),
                startedAt: resolvedStartedAt || null,
                completedAt: resolvedCompletedAt || null,
                personalTags,
                shareNoteActivity,
                ...journalFields,
                ...(fillerChanged ? { skippedAnimeFiller: formatFillerEpisodes(fillerRanges), skipFillerOnRewatches: fillerRanges.length > 0 && skipFillerOnRewatches } : {}),
                genres: fetchedGenres, 
                mediaType,
                showType: isVn ? 'Visual Novel' : isManga ? (details.showType || 'Manga') : (anime.showType || anime.attributes?.showType || ''),
                provider: anime.provider || anime.attributes?.provider || (isVn ? 'vndb' : isAniList ? 'anilist' : 'kitsu'),
                anilistId: anime.anilistId || anime.attributes?.anilistId || null,
                durationMinutes: Number(details.episodeLength || anime.durationMinutes || 0),
                nextAiringEpisode: details.nextAiringEpisode || anime.nextAiringEpisode || null,
                updatedAt: Math.max(Date.now(), (Number(revision(existingData?.updatedAt)) || 0) + 1),
            };
            // Existing sessions save only journal changes and explicitly entered progress.
            const sessionFields = {
                ...journalFields,
                ...(sessionProgress === undefined ? {} : { watchedEpisodes: bounded }),
                ...(finishing ? { status: nextStatus, completedAt: resolvedCompletedAt } : {}),
                updatedAt: data.updatedAt,
            };
            // Allocate IDs once. Firestore may retry the transaction.
            const activity = collection(db, `artifacts/${appId}/public/data/activity`);
            const events: Record<string, unknown>[] = [];
            const post = (type: string, context: string) => events.push({
                userId, username: username || 'AniLog member', type, context, animeTitle: title || 'Title',
                animeKitsuId: String(kitsuId), animeImageUrl: poster || '', timestamp: serverTimestamp(),
                ...(type === 'note' ? { noteContent: notes } : { sharedBy: userId, audience: FOLLOWER_ACTIVITY_AUDIENCE }),
            });
            const label = reading && nextStatus === 'watching' ? 'reading' : nextStatus;
            const advancing = data.watchedEpisodes > previousProgress;
            if (finishing) post(existingData ? 'status_change' : 'add', 'completed');
            else if (!existingData && !(advancing && (session || isManga))) post('add', 'added to ' + label);
            else {
                if (existingData && !session && existingData.status !== nextStatus) post('status_change', 'moved to ' + label);
                if (advancing && mediaType !== 'game') events.push(progressActivityData(userId, username, title, kitsuId, poster, mediaType, data.watchedEpisodes, previousProgress));
            }
            if (existingData && !session) {
                if (Number(existingData.score) !== score && score > 0) post('rate', 'rated ' + score + '/10');
                if (existingData.notes !== notes && notes && shareNoteActivity) post('note', 'added a note to');
            }
            const posts = events.map(event => ({ ref: doc(activity, recentActivityId(doc(activity).id)), event }));
            const saved = await runTransaction(db, async tx => {
                const latest = await tx.get(docRef);
                const current = latest.exists() ? latest.data() : null;
                if (Boolean(current) !== Boolean(existingData) ||
                    (isVn && (current?.vnJournal?.revision || 0) !== journalToSave.revision) ||
                    !Object.is(current?.watchedEpisodes, existingData?.watchedEpisodes) ||
                    revision(current?.updatedAt) !== revision(existingData?.updatedAt)) return false;
                tx.set(docRef, sessionOnly ? sessionFields : data, { merge: true });
                // Visibility can change in Stats while the editor is open.
                for (const { ref, event } of posts) {
                    if (event.type === 'note' || (!current?.hiddenFromStats && !existingData?.hiddenFromStats)) tx.set(ref, event);
                }
                return true;
            });
            if (!saved) {
                setLogError("This log changed in another tab or device. Reopen it to load the latest version.");
                return false;
            }
            if (finishing) onComplete?.();
            if (keepOpen) {
                const savedData = session && existingData ? { ...existingData, ...sessionFields } : { ...existingData, ...data };
                setExistingData(savedData);
                setVnJournal(readVnJournal(savedData));
                if (sessionProgress !== undefined) setEpisodes(bounded);
                if (finishing) { setStatus(nextStatus); setCompletedAt(resolvedCompletedAt); }
                setJournalDirty(false);
                setDiscardJournal(false);
            } else closeDetails();
            return true;
        } catch (e) {
            console.error(e);
            setLogError("Your log could not be saved. Please try again.");
            return false;
        } finally {
            savingRef.current = false;
            setLoading(false);
        }
    };

    const statusColors = {
        watching: 'bg-green-500',
        completed: 'bg-blue-500',
        planned: 'bg-yellow-500',
        paused: 'bg-orange-500',
        dropped: 'bg-red-500'
    };

    const addTag = () => {
        const cleaned = tagDraft.trim().replace(/^#/, '').slice(0, 24);
        if (!cleaned || personalTags.some(tag => tag.toLowerCase() === cleaned.toLowerCase()) || personalTags.length >= 8) return;
        setPersonalTags(current => [...current, cleaned]);
        setTagDraft('');
    };
    const noteFields = <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3"><label htmlFor="detail-log-notes" className="text-xs font-bold uppercase text-gray-500">Notes</label><label className="flex cursor-pointer items-center gap-2 text-xs text-gray-400"><input type="checkbox" checked={shareNoteActivity} onChange={event => setShareNoteActivity(event.target.checked)} className="shrink-0 accent-blue-500" /> Log note in my private activity</label></div>
        <textarea id="detail-log-notes" value={notes} onChange={event => setNotes(event.target.value)} placeholder="What are your thoughts?" className="h-20 w-full resize-none rounded-xl border border-white/10 bg-black/40 p-3 text-sm text-white placeholder-gray-600 focus:border-white/30 focus:outline-none" />
        {isOwner && <MomentEditor medium={mediaType} items={moments} onChange={setMoments}/>}
    </div>;

    return createPortal(
        <div className="media-detail-overlay" data-closing={closing} onClick={() => { if (!loading && !closing) requestClose(); }}
            onKeyDownCapture={event => { if (closing) { event.preventDefault(); event.stopPropagation(); } }}>
          <AnimatePresence onExitComplete={onClose}>
          {!closing && <motion.div className="media-detail-scene" exit={{ opacity: 0, transition: { duration: 0.14 } }}>
            <motion.div className="anilog-scrim absolute inset-0" aria-hidden="true" initial={{ opacity: 0.82 }} animate={{ opacity: 1 }} />
            <motion.div 
                initial={reducedMotion ? false : { scale: 0.99, y: 8, opacity: 0.7 }}
                animate={{ scale: 1, y: 0, opacity: 1 }} transition={{ duration: 0.18 }}
                exit={{ scale: 0.995, y: 4, transition: { duration: 0.14 } }}
                className="media-detail-dialog"
                style={{ '--title-accent': /^#[0-9a-f]{6}$/i.test(details.artworkColor) ? details.artworkColor : theme.scrollbarThumb } as React.CSSProperties}
                role="dialog"
                ref={dialogRef}
                tabIndex={-1}
                aria-modal="true"
                aria-label={title || 'Media details'}
                onClick={e => e.stopPropagation()}
                onKeyDown={event => {
                    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && isOwner && !discardJournal && !journalDirty && logLoaded && !loading) {
                        event.preventDefault();
                        void handleSave();
                    }
                }}
            >
                <button onClick={requestClose} disabled={loading} aria-label="Close details" title="Close details" className="anilog-toolbar-icon media-detail-close">
                    <CloseIcon size={20} aria-hidden="true" />
                </button>
                <div className="media-detail-sidebar hidden md:flex relative w-56 flex-col gap-4 p-5 flex-shrink-0 [@media(max-height:450px)]:hidden">
                    <MediaPoster src={poster} alt={title || ''} className="w-full aspect-[2/3] object-cover rounded-lg border border-white/10 shadow-xl" />
                    <p className="text-xs font-medium text-gray-400 uppercase">{isVn ? 'Visual novel' : isManga ? 'Manga' : String(details.showType || anime.showType || 'Anime').replaceAll('_', ' ')}</p>
                    {score > 0 && (
                        <div className="text-xs text-gray-400 flex items-center gap-2">
                             <StarIcon /> <span className="font-bold text-yellow-400">{score}</span>
                             <span>/ 10 personal score</span>
                        </div>
                    )}
                    {!reading && resolvedRuntime.duration > 0 && <div className="border-t border-white/10 pt-4"><p className="text-xs text-gray-500">{resolvedRuntime.film ? 'Film runtime' : 'Episode duration'}</p><p className="text-lg font-semibold text-white mt-1">{exactTime(resolvedRuntime.duration)}</p>{resolvedRuntime.total > 1 && <p className="text-xs text-gray-500 mt-1">{resolvedRuntime.total} episodes · {exactTime(resolvedRuntime.fullMinutes)} total</p>}</div>}
                </div>

              <div className="media-detail-main">
                <div className="media-detail-content relative flex-1 min-h-0 min-w-0 overflow-y-auto overscroll-contain custom-scrollbar">
                    <div className="space-y-6">
                        <div>
                            <div className="media-detail-heading" data-media={mediaType}>
                                {banner && <DetailBanner key={banner} src={banner} />}
                                <MediaPoster src={poster} alt="" loading="eager" className="md:hidden w-16 sm:w-20 h-24 sm:h-28 shrink-0 object-cover rounded-lg border border-white/15 [@media(max-height:450px)]:hidden" />
                                <div className="min-w-0">
                                    {onPrevious && <button type="button" className="title-back" disabled={loading} onClick={() => navigateTitle(onPrevious)}>← Back</button>}
                                    <p className="media-detail-kind"><MediumIcon kind={mediaType} />{isVn ? 'Visual novel' : isManga ? 'Manga' : String(details.showType || anime.showType || 'Anime').replaceAll('_', ' ')}</p>
                                    <h2 className="text-2xl sm:text-3xl font-bold text-white leading-tight [overflow-wrap:anywhere]">{title}</h2>
                                    {!reading && resolvedRuntime.duration > 0 && <p className="text-xs text-gray-300 mt-3 flex items-center gap-2"><ClockIcon size={13} aria-hidden="true" />{resolvedRuntime.film ? `${exactTime(resolvedRuntime.duration)} film` : `${resolvedRuntime.duration} min / episode${resolvedRuntime.total ? ` · ${resolvedRuntime.total} episodes` : ''}`}</p>}
                                </div>
                            </div>
                            {sharePath && <div className="mb-3 flex flex-wrap items-center gap-x-3">
                                <button type="button" onClick={copyTitleLink} className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-xs font-semibold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 ${theme.accentText}`}>
                                    <CopyIcon size={15} aria-hidden="true" />Copy title link
                                </button>
                                {copyState === 'copied' && <p role="status" className="text-xs text-gray-300">Link copied.</p>}
                                {copyState === 'manual' && <input aria-label="Title link" value={new URL(sharePath, window.location.origin).href} readOnly onFocus={event => event.currentTarget.select()} className="min-h-11 min-w-0 flex-1 rounded-lg border border-white/15 bg-black/30 px-2 text-xs text-white" />}
                            </div>}
                            {isOwner && logLoaded && !logError && <TileArtwork key={kitsuId}
                              poster={details.posterImage?.original || details.posterImage?.large || cataloguePoster}
                              media={isVn ? 'vn' : isManga ? 'manga' : 'anime'} sourceId={String(kitsuId)}
                              kitsu={isKitsu} malId={details.idMal} value={poster} choose={setChosenArt}/>}
                            {detailsError && <p role="status" className="mb-3 text-xs text-amber-300">{detailsError}</p>}
                            {isVn && isOwner && logLoaded && <VnJournal key={kitsuId} journal={vnJournal} progress={Number(existingData?.watchedEpisodes) || 0} busy={loading} onSave={(value, session) => handleSave(value, true, session)} onChange={value => { setVnJournal(value); setJournalDirty(true); }} />}
                            {isVn && isOwner && logLoaded && <fieldset disabled={loading} className="mb-4 mt-3 flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3 disabled:opacity-60">
                                <label htmlFor="vn-reading-progress" className="text-sm font-semibold text-gray-200">Reading progress</label>
                                <div className="flex items-center gap-2 text-xs font-semibold text-gray-300">
                                    <button type="button" aria-label="Decrease reading progress by 5 percent" disabled={episodes <= 0} onClick={() => setEpisodes(current => Math.max(0, current - 5))} className="min-h-9 rounded-md bg-white/5 px-2 hover:bg-white/10 disabled:opacity-40">−5%</button>
                                    <span className="flex items-center gap-1"><input id="vn-reading-progress" aria-label="Reading progress" onFocus={event=>event.target.select()} type="number" step="1" inputMode="numeric" min="0" max="100" value={episodes} onChange={event => setEpisodes(Math.min(100, Math.max(0, Math.floor(Number(event.target.value) || 0))))} className="anilog-control w-20" />%</span>
                                    <button type="button" aria-label="Increase reading progress by 5 percent" disabled={episodes >= 100} onClick={() => setEpisodes(current => Math.min(100, current + 5))} className="min-h-9 rounded-md bg-white/5 px-2 hover:bg-white/10 disabled:opacity-40">+5%</button>
                                </div>
                            </fieldset>}
                            {isVn && isOwner && logLoaded && logError && <p role="alert" className="mb-4 text-sm text-red-300">{logError}</p>}
                            {synopsis && (
                                <div className="mb-4"><p className={`text-gray-400 text-sm leading-relaxed ${synopsisExpanded ? '' : 'line-clamp-3'}`}>{synopsis}</p><button onClick={() => setSynopsisExpanded(value => !value)} aria-expanded={synopsisExpanded} className="inline-flex items-center gap-1.5 text-xs text-cyan-200/70 mt-2 hover:text-white">{synopsisExpanded ? 'Less' : 'Synopsis'}<ChevronDownIcon size={13} className={synopsisExpanded ? 'rotate-180' : ''} /></button></div>
                            )}
                            {showFollowing && <MediaFollowing key={`${userId}:${followingMediaId}`} db={db} appId={appId} userId={userId} mediaId={followingMediaId} />}
                            {isVn && /^v\d+$/.test(String(kitsuId)) && <details className="group/catalogue mt-3">
                              <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 py-1 text-xs font-semibold text-gray-400 hover:text-white [&::-webkit-details-marker]:hidden">Catalogue details<ChevronDownIcon size={13} className="group-open/catalogue:rotate-180" /></summary>
                              <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1.5 text-xs text-gray-400">
                                {details.estimatedLengthMinutes > 0 && <span><strong className="text-gray-300">Estimated length</strong> {(details.estimatedLengthMinutes / 60).toFixed(1)}h</span>}
                                {details.averageRating > 0 && <span><strong className="text-gray-300">Community</strong> {(details.averageRating / 10).toFixed(1)}/10</span>}
                                {Array.isArray(details.languages) && details.languages.length > 0 && <span><strong className="text-gray-300">Languages</strong> {details.languages.slice(0, 4).map(code => VN_LANGUAGES[code]).filter(Boolean).join(', ')}</span>}
                                {Array.isArray(details.platforms) && details.platforms.length > 0 && <span><strong className="text-gray-300">Platforms</strong> {details.platforms.slice(0, 4).map(code => VN_PLATFORMS[code]).filter(Boolean).join(', ')}</span>}
                                <a href={`https://vndb.org/${kitsuId}`} target="_blank" rel="noopener noreferrer" className="text-cyan-200/80 hover:text-white">VNDB releases ↗</a>
                              </div>
                            </details>}
                            {fetchedGenres.length > 0 && <div className="flex flex-wrap gap-2 mt-3">
                                {fetchedGenres.slice(0, 5).map(g => (
                                    <span key={g} className="px-2 py-1 bg-white/5 border border-white/10 rounded text-[10px] font-bold uppercase text-gray-300">{g}</span>
                                ))}
                            </div>}
                            {!isVn && (details.studios?.length > 0 || details.seasonYear || details.averageRating || details.estimatedLengthMinutes) && <div className="mt-4 flex flex-wrap gap-4 text-xs text-gray-500">
                                {details.studios?.[0] && <span><strong className="text-gray-300">Studio</strong> {details.studios[0].name}</span>}
                                {details.seasonYear && <span><strong className="text-gray-300">Season</strong> {details.season} {details.seasonYear}</span>}
                                {details.averageRating && <span><strong className="text-gray-300">Community</strong> {details.averageRating}%</span>}
                                {details.nextAiringEpisode && <span className="text-blue-400"><strong>Episode {details.nextAiringEpisode.episode}</strong> airs in {Math.max(1, Math.ceil(details.nextAiringEpisode.timeUntilAiring / 86400))}d</span>}
                            </div>}
                        </div>

                        {(relatedMedia.length>0 || connected.length>0) && <section aria-label="Franchise and related titles" className="space-y-2">
                            <h4 className="text-xs font-bold uppercase tracking-widest text-gray-400">Franchise & related</h4>
                            <div className="grid gap-2 sm:grid-cols-2">
                              {relatedMedia.slice(0,expandedRelations?undefined:4).map(({relationType,media})=>{
                                const saved=connections?.saved.get(media.id);
                                const kind=media.mediaType==='manga'?'Manga':'Anime';
                                return <a key={media.id} href={media.attributes.siteUrl} onClick={event=>{
                                    if (!onRelated || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                                    event.preventDefault();
                                    if (!loading) navigateTitle(()=>onRelated(media));
                                }} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-2 hover:bg-white/10">
                                  <img loading="lazy" decoding="async" src={media.attributes.posterImage?.medium} alt="" className="h-14 w-10 rounded-lg object-cover"/>
                                  <span className="min-w-0">
                                    <span className={`block text-xs font-bold ${theme.accentText}`}>{relationLabels[relationType] || String(relationType).replaceAll('_',' ')} · {kind}</span>
                                    <span className="line-clamp-2 break-words text-xs font-semibold text-white">{media.attributes.canonicalTitle}</span>
                                    {saved && <span className="block text-xs capitalize text-gray-300">{kind==='Manga' && saved.status==='watching'?'Reading':saved.status}</span>}
                                  </span>
                                </a>;
                              })}
                              {connected.slice(0,expandedRelations?undefined:2).map(item=><button key={item.id} type="button" disabled={loading}
                                className="flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-2 text-left hover:bg-white/10"
                                onClick={()=>navigateTitle(()=>onRelated(item))}>
                                {item.imageUrl && <img src={item.imageUrl} loading="lazy" alt="" className="h-14 w-10 rounded-lg object-cover"/>}
                                <span className="min-w-0"><span className={`block text-xs font-bold ${theme.accentText}`}>Same series · {mediaNames[item.mediaType]}</span>
                                  <span className="line-clamp-2 break-words text-xs font-semibold">{item.title}</span>
                                  <span className="block text-xs capitalize text-gray-300">{item.status==='watching'?homeStatusLabel('watching',item.mediaType):item.status}</span>
                                </span>
                              </button>)}
                            </div>
                            {(relatedMedia.length>4 || connected.length>2) && <button className="anilog-control" type="button" aria-expanded={expandedRelations}
                              onClick={()=>setExpandedRelations(value=>!value)}>{expandedRelations?'Show less':'All related titles ('+(relatedMedia.length+connected.length)+')'}</button>}
                        </section>}

                        {(isKitsu || streamingLinks.length > 0 || cast.length > 0 || anilistCharacters.length > 0 || recommendations.length > 0) && <details onToggle={event => setExtraDetailsOpen(event.currentTarget.open)} className="rounded-2xl border border-white/10 bg-white/5 p-4"><summary className="cursor-pointer text-xs font-bold uppercase tracking-widest text-gray-400 hover:text-white">Cast, streaming & related</summary><div className="mt-5 space-y-6">
                        {streamingLinks.length > 0 && <div><h4 className="mb-3 text-xs font-bold uppercase tracking-widest text-gray-500">Watch legally</h4><div className="flex flex-wrap gap-2">{streamingLinks.slice(0, 6).map((link, index) => <a key={`${link.url}-${index}`} href={link.url} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-blue-300 hover:bg-white/10">{link.site || link.title || 'Watch'} ↗</a>)}</div></div>}

                        {/* Cast Section */}
                        {cast.length > 0 && (
                            <div>
                                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-3">Main Cast</h4>
                                <div className="flex gap-4 overflow-x-auto pb-2 no-scrollbar">
                                    {cast.map(c => (
                                        <div key={c.id} className="flex-shrink-0 w-20 text-center group cursor-pointer" onClick={() => setSelectedCharacter(c)}>
                                            <div className="relative">
                                                <img loading="lazy" decoding="async" src={c.image || "https://placehold.co/100"} className="w-16 h-16 rounded-full object-cover mx-auto border border-white/10 group-hover:border-white/50 transition-colors" referrerPolicy="no-referrer" />
                                            </div>
                                            <p className="text-[10px] text-white mt-1 line-clamp-1 font-bold">{c.name}</p>
                                            <p className="text-[9px] text-gray-500 line-clamp-1">{c.voiceActor}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {selectedCharacter && <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-4"><img src={selectedCharacter.image || 'https://placehold.co/100'} alt="" className="h-16 w-16 rounded-full object-cover" referrerPolicy="no-referrer" /><div className="min-w-0 flex-1"><p className="font-bold text-white">{selectedCharacter.name}</p><p className="mt-1 text-xs text-gray-500">Japanese voice: {selectedCharacter.voiceActor || 'Not listed'}</p></div><button onClick={() => setSelectedCharacter(null)} className="rounded-lg p-2 text-gray-600 hover:bg-white/5 hover:text-white">×</button></div>}

                        {anilistCharacters.length > 0 && (
                            <div>
                                <h4 className="mb-3 text-xs font-bold uppercase tracking-widest text-gray-500">Characters & cast</h4>
                                <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
                                    {anilistCharacters.map(({ character, voiceActor, role }) => <a key={character.id} href={character.siteUrl} target="_blank" rel="noopener noreferrer" className="w-24 shrink-0 text-center"><img loading="lazy" decoding="async" src={character.image?.large} alt="" className="mx-auto h-20 w-20 rounded-2xl object-cover" referrerPolicy="no-referrer" /><p className="mt-2 line-clamp-1 text-[10px] font-bold text-white">{character.name?.full}</p><p className="line-clamp-1 text-[9px] uppercase text-gray-600">{role}{voiceActor ? ` · ${voiceActor.name?.full}` : ''}</p></a>)}
                                </div>
                            </div>
                        )}

                        {recommendations.length > 0 && (
                            <div><h4 className="mb-3 text-xs font-bold uppercase tracking-widest text-gray-500">You may also like</h4><div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">{recommendations.map(media => <a key={media.id} href={media.attributes.siteUrl} target="_blank" rel="noopener noreferrer" className="w-24 shrink-0" onClick={event => {
                                if (!onRelated || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                                event.preventDefault();
                                if (!loading) navigateTitle(() => onRelated(media));
                            }}><img loading="lazy" decoding="async" src={media.attributes.posterImage.medium} alt="" className="aspect-[2/3] w-full rounded-xl object-cover" referrerPolicy="no-referrer" /><p className="mt-2 line-clamp-2 text-[10px] font-bold text-white">{media.attributes.canonicalTitle}</p></a>)}</div></div>
                        )}
                        </div></details>}

                        {sharedProgress && <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
                            <h3 className="break-words text-sm font-semibold text-white">{sharedProgress.username}’s library</h3>
                            <p className="text-xs text-gray-400"><span className="capitalize">{sharedProgress.status}</span>{' · '}{sharedProgress.progress}{sharedProgress.score > 0 && ` · ${sharedProgress.score}/10`}</p>
                            {viewedFillerSummary}
                        </div>}
                        {readOnly && !ownerId ? (
                            <div className="rounded-2xl border border-blue-500/20 bg-blue-500/10 p-6 text-center">
                                <p className="font-bold text-white">Want to add this to your list?</p>
                                <p className="mt-1 text-sm text-gray-400">Sign in or create a free account to track progress, ratings, and notes.</p>
                                {onSignIn && <button type="button" onClick={onSignIn} className={`mt-4 min-h-11 rounded-lg px-4 text-sm font-bold text-white ${theme.button}`}>Sign in to add this title</button>}
                            </div>
                        ) : isOwner ? (
                            <fieldset disabled={!logLoaded || loading} className="min-w-0 space-y-6 border-t border-white/10 pt-6 disabled:opacity-60">
                                {logError && !logLoaded && <legend className="px-2"><button onClick={() => setLoadAttempt(value => value + 1)} className="text-xs font-bold text-blue-300 hover:text-white">Retry loading log</button></legend>}
                                {sharedProgress && <h3 className="text-sm font-semibold text-white">Your log</h3>}
                                {!logLoaded && !logError && <LogSkeleton label="Loading your log…" />}
                                {logError && (!isVn || !logLoaded) && <div role="alert" className="text-sm text-red-300">{logError}</div>}
                                <div className="flex justify-between items-center">
                                    <label className="text-xs font-bold text-gray-300 uppercase tracking-widest">Status</label>
                                </div>
                                {existingData?.hiddenFromStats && <p className="text-xs text-gray-400">Hidden from Stats and profile. Updates stay private.</p>}
                                <div className="anilog-segments log-status" role="group" aria-label="Tracking status">
                                        {['watching', 'completed', 'planned', 'paused', 'dropped'].map(s => (
                                            <button 
                                                key={s} 
                                                aria-pressed={status === s}
                                                onClick={() => { setStatus(s); if (s === 'completed' && (isVn || Number(totalEps) > 0)) setEpisodes(isVn ? 100 : Number(totalEps)); }}
                                                className="capitalize"
                                            >
                                                {s === 'watching' && reading ? 'reading' : s}
                                            </button>
                                        ))}
                                    </div>

                                {(isVn || (isManga && totalEps > 0)) && <div className="log-progress" aria-hidden="true">
                                    <span style={{ transform: `scaleX(${Math.max(0, Math.min(1, episodes / (isVn ? 100 : totalEps)))})` }} />
                                </div>}
                                <div className={isVn ? 'max-w-sm' : 'log-fields'}>
                                    {isManga ? <div className="space-y-3">
                                        <label htmlFor="manga-chapters" className="block text-xs font-semibold text-gray-200">Chapters read</label>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <input id="manga-chapters" aria-label="Chapters read" onFocus={event=>event.target.select()} type="number" inputMode="numeric" step="1" min={0} max={chapterLimit} value={episodes}
                                                onChange={event => setEpisodes(Math.max(0, Math.min(chapterLimit, Math.floor(Number(event.target.value) || 0))))}
                                                className="anilog-control w-24" />
                                            <button type="button" onClick={() => setEpisodes(value => Math.min(chapterLimit, value + 1))} disabled={episodes >= chapterLimit} className="anilog-control">+1 chapter</button>
                                        </div>
                                        <p className="text-xs text-gray-400">{totalEps ? `${totalEps} total chapters` : 'Total chapters unknown'}</p>
                                        <fieldset className="space-y-2">
                                            <legend className="text-xs font-semibold text-gray-200">Total reading time <span className="text-gray-400 font-normal">· optional</span></legend>
                                            <div className="flex flex-wrap items-center gap-3 text-xs text-gray-300">
                                                <label className="flex items-center gap-2"><input className="anilog-control w-24" inputMode="numeric" maxLength={6} placeholder="0" aria-label="Reading hours" value={readingHours} onChange={e=>setReadingHours(e.target.value)} />hr</label>
                                                <label className="flex items-center gap-2"><input className="anilog-control w-16" inputMode="numeric" maxLength={2} placeholder="0" aria-label="Reading minutes" value={readingMinutes} onChange={e=>setReadingMinutes(e.target.value)} />min</label>
                                            </div>
                                        </fieldset>
                                    </div> : !isVn && (
                                        <div className="space-y-3">
                                            <label htmlFor="episode-number" className="block text-xs font-semibold text-gray-200">Episodes watched</label>
                                            <div className="flex items-center gap-2">
                                                <input id="episode-number" className="anilog-control w-24" type="number" inputMode="numeric"
                                                  value={episodes} min={0} max={totalEps || undefined} step={1} onFocus={event => event.target.select()}
                                                  onChange={event => setEpisodes(Math.min(Number(totalEps) || Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(Number(event.target.value) || 0))))} />
                                                <span className="text-xs tabular-nums text-gray-300">/ {totalEps || '?'}</span>
                                                <button type="button" disabled={episodes <= 0} aria-label="Decrease episodes" title="Decrease episodes" onClick={() => setEpisodes(Math.max(0, episodes - 1))} className="anilog-control flex-1"><MinusIcon size={15} /></button>
                                                <button type="button" disabled={Number(totalEps) > 0 && episodes >= Number(totalEps)} aria-label="Increase episodes" title="Increase episodes" onClick={() => setEpisodes(Math.min(Number(totalEps) > 0 ? Number(totalEps) : Infinity, episodes + 1))} className="anilog-control flex-1"><PlusIcon size={15} /></button>
                                            </div>
                                            {Number(totalEps) > 0 && <input type="range" min="0" max={totalEps} value={episodes}
                                                onChange={event => setEpisodes(Number(event.target.value))}
                                                className="w-full h-8 cursor-pointer" style={{ accentColor: 'var(--title-accent)' }}
                                                aria-label="Episodes watched" />}
                                        </div>
                                    )}

                                    <ScoreControl score={score} onChange={setScore} />
                                </div>

                                {supportsFiller && logLoaded && <AnimeFillerEditor
                                    entry={{ ...runtimeEntry, status, watchedEpisodes: episodes }}
                                    value={skippedFiller}
                                    onChange={value => { setSkippedFiller(value); if (!value.trim()) setSkipFillerOnRewatches(false); }}
                                    applyToRewatches={skipFillerOnRewatches}
                                    onRewatchesChange={setSkipFillerOnRewatches}
                                />}
                                <details className="rounded-2xl border border-white/10 bg-black/20 p-4"><summary className="cursor-pointer text-xs font-bold uppercase tracking-widest text-gray-400 hover:text-white">Tracking details</summary><div className="mt-5 space-y-6">
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <button aria-pressed={favorite} onClick={() => setFavorite(current => !current)} className={`flex items-center justify-between rounded-xl border p-4 text-left transition-colors ${favorite ? 'border-pink-500/30 bg-pink-500/10 text-pink-300' : 'border-white/10 bg-black/20 text-gray-400 hover:bg-white/5'}`}>
                                        <span><span className="block text-sm font-black">Favorite</span><span className="mt-1 block text-[10px] uppercase tracking-wider opacity-60">Pin to your taste profile</span></span>
                                        <HeartIcon className={`h-5 w-5 ${favorite ? 'fill-current' : ''}`} />
                                    </button>
                                    <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                                        <label className="text-[10px] font-black uppercase tracking-wider text-gray-500">Priority</label>
                                        <div className="mt-2 grid grid-cols-3 gap-1">
                                            {['low', 'normal', 'high'].map(level => <button key={level} onClick={() => setPriority(level)} className={`rounded-lg px-2 py-2 text-[10px] font-black uppercase ${priority === level ? 'bg-white text-black' : 'bg-white/5 text-gray-500 hover:text-white'}`}>{level}</button>)}
                                        </div>
                                    </div>
                                </div>

                                <div className="grid gap-4 sm:grid-cols-3">
                                    <label className="space-y-2"><span className="text-[10px] font-black uppercase tracking-wider text-gray-500">Started</span><input type="date" max={completedAt || undefined} value={startedAt} onChange={event => setStartedAt(event.target.value)} className="anilog-control min-w-0 w-full" /></label>
                                    <label className="space-y-2"><span className="text-[10px] font-black uppercase tracking-wider text-gray-500">Finished</span><input type="date" min={startedAt || undefined} value={completedAt} onChange={event => setCompletedAt(event.target.value)} className="anilog-control min-w-0 w-full" /></label>
                                    <label className="space-y-2"><span className="text-[10px] font-black uppercase tracking-wider text-gray-500">{isVn ? 'Previously logged rereads' : 'Rewatches'}</span><input type="number" inputMode="numeric" step="1" min="0" max="999" value={repeatCount} onChange={event => setRepeatCount(Math.min(999, Math.max(0, Math.floor(Number(event.target.value)||0))))} className="anilog-control min-w-0 w-full" /></label>
                                </div>


                                <div className="space-y-3">
                                    <div className="flex items-center justify-between"><label className="text-xs font-bold uppercase tracking-widest text-gray-500">Personal tags</label><span className="text-[10px] text-gray-600">{personalTags.length}/8</span></div>
                                    <div className="flex gap-2"><input value={tagDraft} onChange={event => setTagDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addTag(); } }} placeholder="e.g. comfort watch" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white placeholder-gray-600" /><button onClick={addTag} className="rounded-xl bg-white/10 px-4 text-xs font-black text-white hover:bg-white/20">Add</button></div>
                                    {personalTags.length > 0 && <div className="flex flex-wrap gap-2">{personalTags.map(tag => <button key={tag} onClick={() => setPersonalTags(current => current.filter(item => item !== tag))} className="rounded-full border border-blue-500/20 bg-blue-500/10 px-3 py-1 text-[10px] font-bold text-blue-300">#{tag} ×</button>)}</div>}
                                </div>

                                {isVn && noteFields}
                                </div></details>
                                {!isVn && noteFields}

                            </fieldset>
                        ) : !logLoaded && ownerId ? (
                            <p role="status" className="text-sm text-gray-400">Loading saved progress...</p>
                        ) : logError ? (
                            <div role="alert" className="text-sm text-amber-300">{logError}<button onClick={() => setLoadAttempt(value => value + 1)} className="ml-3 underline">Retry</button></div>
                        ) : (
                            <div className="space-y-6 bg-white/5 p-6 rounded-2xl border border-white/5">
                                <div className="flex items-center justify-between gap-3 flex-wrap">
                                    <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${statusColors[status] || 'bg-gray-500'} text-white`}>
                                        {status}
                                    </span>
                                    {score > 0 && <span className="text-yellow-400 font-black text-xl flex items-center gap-1"><StarIcon /> {score}</span>}
                                </div>
                                <div className="flex justify-between items-center border-b border-white/5 pb-4">
                                    <span className="text-gray-400 font-bold">Progress</span>
                                    <span className="text-white font-mono text-lg">{isVn ? `${episodes}% read` : <>{episodes} <span className="text-gray-600">/ {totalEps || '?'}</span></>}</span>
                                </div>
                                {viewedFillerSummary}
                                {isOwner && notes && (
                                    <div className="bg-black/30 p-4 rounded-xl border-l-4 border-gray-600">
                                        <p className="text-gray-300 italic">"{notes}"</p>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
                {discardJournal ? <div className="media-detail-actions">
                    <div className="discard-controls" role="group" aria-label="Unsaved changes">
                        <p role="status">Discard unsaved {journalDirty ? 'journal ' : ''}changes?</p>
                        <button type="button" className="anilog-control" autoFocus onClick={() => setDiscardJournal(false)}>Keep editing</button>
                        <button type="button" className="anilog-control !text-rose-200" onClick={() => pendingNavigation.current?.()}>Discard</button>
                    </div>
                </div> : isOwner && <div className="media-detail-actions">
                    <motion.button type="button" aria-keyshortcuts="Meta+Enter Control+Enter" title="Save with ⌘ or Ctrl + Enter" whileTap={{ scale: 0.98 }} onClick={() => handleSave()} disabled={loading || !logLoaded}
                        className={`min-h-11 w-full rounded-lg px-4 py-2.5 font-bold text-white disabled:opacity-50 ${theme.button}`}>
                        {loading ? "Saving..." : "Update Log"}
                    </motion.button>
                </div>}
              </div>
            </motion.div>
          </motion.div>}
          </AnimatePresence>
        </div>,
        document.body
    );
}

// --- Discovery Page (Seasonal Hub) ---
function DiscoveryPage({ db, userId, readOnly, onSelect }) {
    const [type, setType] = useState('anime');
    return <section aria-label="Browse catalogue" className="min-w-0 space-y-5">
        <div role="group" aria-label="Browse media type" className="anilog-segments discover-media">
            {searchTypes.slice(1, -1).map(([value, label]) => <button key={value} type="button" aria-pressed={type === value} onClick={() => setType(value)}>{label}</button>)}
            <button type="button" aria-pressed={type==='season'} onClick={()=>setType('season')}>Seasonal</button>
        </div>
        {type === 'season' ? <SeasonalCharts onSelect={onSelect}/> : type === 'anime' ? <AnimeDiscoveryPage db={db} userId={userId} readOnly={readOnly} onSelect={onSelect} />
            : type === 'manga' ? <MangaDiscovery onSelect={onSelect} /> : <VnCatalogue onSelect={onSelect} />}
    </section>;
}

function MangaDiscovery({ onSelect }) {
    const [manga, setManga] = useState(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        let active = true;
        getPopularAniListTitles('manga').then(items => { if (active) setManga(items); })
            .catch(() => { if (active) setFailed(true); });
        return () => { active = false; };
    }, [attempt]);
    if (failed) return <p role="alert" className="py-8 text-sm text-rose-200">Manga charts could not be loaded. <button type="button" className="min-h-11 px-2 underline" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>Retry</button></p>;
    if (!manga) return <AnimeCarouselSkeleton title="Loading popular manga…" />;
    if (!manga.length) return <p role="status" className="py-8 text-sm text-gray-400">No manga in the chart right now.</p>;
    return <><MatchRail heading="Popular manga" items={manga} onSelect={onSelect}/><BrowseRail title="" items={manga} onSelect={onSelect} /></>;
}

function SeasonalCharts({ onSelect }) {
    const [titles, setTitles] = useState(null);
    const [failed, setFailed] = useState(false);
    const [attempt, retry] = useState(0);
    useEffect(() => {
        let active = true;
        setFailed(false);
        getAniListSeasonal().then(items => { if (active) setTitles(items); })
            .catch(() => { if (active) setFailed(true); });
        return () => { active = false; };
    }, [attempt]);
    if (failed) return <p role="alert" className="text-sm text-rose-200">Seasonal anime could not be loaded. <button type="button" onClick={()=>retry(n=>n+1)} className="min-h-10 px-2 underline">Retry</button></p>;
    if (!titles) return <p role="status" className="text-sm text-gray-400">Loading seasonal anime…</p>;
    return <BrowseRail title="Current season top charts" items={titles} onSelect={onSelect}/>;
}

function AnimeDiscoveryPage({ db, userId, readOnly, onSelect }) {
    const {library, saved, filters} = useContext(DiscoverContext);
    const [discovery, setDiscovery] = useState<Awaited<ReturnType<typeof getAniListDiscovery>>>(null);
    const [chartError, setChartError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [recommend, setRecommend] = useState(false);
    const [recommendations, setRecommendations] = useState<{ items: Awaited<ReturnType<typeof getAniListPersonalized>>; genres: string[] } | null>(null);
    const [recommendError, setRecommendError] = useState(false);
    const genreKey = useMemo(()=>JSON.stringify(signalGenres(library).slice(0,3)),[library]);
    const { theme } = useContext(ThemeContext);

    useEffect(() => {
        let active = true;
        getAniListDiscovery(10).then(data => { if (active) setDiscovery(data); })
            .catch(() => { if (active) setChartError(true); });
        return () => { active = false; };
    }, [attempt]);

    useEffect(() => {
        if (!recommend || !db || !userId || readOnly) return;
        let active = true;
        const load = async () => {
            try {
                const genres = JSON.parse(genreKey);
                const items = await getAniListPersonalized(genres, 18);
                if (active) setRecommendations({ items, genres });
            } catch { if (active) setRecommendError(true); }
        };
        void load();
        return () => { active = false; };
    }, [db, userId, readOnly, recommend, genreKey]);

    const picks = useMemo(()=>recommendations && JSON.stringify(recommendations.genres)===genreKey ?
        cataloguePicks(library,recommendations.items) : [], [library,recommendations,genreKey]);
    const chartTitles=useMemo(()=>discovery ? [...discovery.trending,...discovery.airing,...discovery.rated,...discovery.upcoming] : [],[discovery]);
    if (chartError) return <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-500/25 p-4 text-sm text-rose-200">
        Anime charts could not be loaded.
        <button type="button" onClick={() => { setChartError(false); setAttempt(value => value + 1); }} className="min-h-11 rounded-lg bg-white/10 px-3 font-semibold text-white">Retry</button>
    </div>;
    if (!discovery) return <AnimeCarouselSkeleton title="Loading anime charts…" />;

    const { trending, airing: topAiring, upcoming, rated: topRated } = discovery;
    const heroAnime = filterResults(trending, filters, saved)[0];
    const airingMatches = filterResults(topAiring, filters, saved).slice(0,6);
    const upcomingMatches = filterResults(upcoming, filters, saved).slice(0,6);


    return (
        <div className="space-y-12 pb-20">
            {heroAnime && (
                <section className="discover-feature group" aria-label="Trending spotlight">
                    <img src={heroAnime.attributes.coverImage?.original || heroAnime.attributes.coverImage?.large || heroAnime.attributes.posterImage?.large}
                        className="anilog-poster-motion absolute inset-0 w-full h-full object-cover"
                        alt="" {...{ fetchpriority: 'high' }} decoding="async" referrerPolicy="no-referrer" />
                    <div className="discover-feature-shade" />
                    <div className="discover-feature-copy space-y-3">
                        <p className="text-xs font-semibold uppercase text-cyan-200">Trending now</p>
                        <h2 className="discover-feature-title text-white">{heroAnime.attributes.canonicalTitle}</h2>
                        {heroAnime.attributes.synopsis && <p className="max-w-xl text-sm text-gray-200 leading-relaxed line-clamp-2">{heroAnime.attributes.synopsis}</p>}
                        <div className="flex flex-wrap items-center gap-4 pt-2">
                            <button type="button" onClick={() => onSelect(heroAnime)} className="rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-black transition hover:bg-gray-200 active:scale-[0.98]">View details</button>
                            <PlanButton item={heroAnime}/>
                            {Number(heroAnime.attributes.averageRating) > 0 && <span className="flex items-center gap-1.5 text-sm font-semibold text-white"><StarIcon size={16} className="text-amber-300" />{heroAnime.attributes.averageRating}%</span>}
                        </div>
                    </div>
                </section>
            )}


            <MatchRail heading="Trending Now" items={chartTitles} onSelect={onSelect}/>
            <BrowseRail title="" items={trending} onSelect={onSelect} />
            
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
                <div className="space-y-6">
                    <h3 className="text-2xl font-black text-white tracking-tight flex items-center gap-3">
                        <div className="w-1.5 h-8 bg-emerald-500 rounded-full"></div>
                        Top Airing
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                        {!airingMatches.length && <p className="col-span-full text-sm text-gray-400">No matches in this chart.</p>}
                        {airingMatches.map(anime => (
                            <BrowseTile key={anime.id} item={anime} onSelect={onSelect}/>
                        ))}
                    </div>
                </div>
                <div className="space-y-6">
                    <h3 className="text-2xl font-black text-white tracking-tight flex items-center gap-3">
                        <div className="w-1.5 h-8 bg-purple-500 rounded-full"></div>
                        Upcoming Hype
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                        {!upcomingMatches.length && <p className="col-span-full text-sm text-gray-400">No matches in this chart.</p>}
                        {upcomingMatches.map(anime => (
                            <BrowseTile key={anime.id} item={anime} onSelect={onSelect}/>
                        ))}
                    </div>
                </div>
            </div>

            <BrowseRail title="All-Time Masterpieces" items={topRated} onSelect={onSelect} />

            {!readOnly && db && userId && <section className="space-y-4 rounded-xl border border-white/10 bg-white/[0.035] p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2 flex-wrap"><h3 className="text-lg font-bold text-white">Personalized picks</h3>
                {!recommend && <button type="button" onClick={() => { setRecommendError(false); setRecommend(true); }} className={`min-h-11 rounded-lg px-4 text-sm font-semibold text-white ${theme.button}`}>Show recommendations</button>}</div>
                {recommend && !recommendations && !recommendError && <p role="status" className="text-sm text-gray-400">Finding anime for your library…</p>}
                {recommendError && <p role="alert" className="text-sm text-rose-200">Recommendations could not be loaded. <button type="button" className="min-h-11 px-2 underline" onClick={() => { setRecommendError(false); setRecommend(false); }}>Try again</button></p>}
                {recommendations && (picks.length ? <>
                    <BrowseRail title="Recommended anime" items={picks.map(pick=>pick.item)} onSelect={onSelect} reasons={new Map(picks.map(pick=>[pick.item.id,pick.reason]))}/>
                    {recommendations.genres.length > 0 && <p className={`text-xs ${theme.accentText}`}>{recommendations.genres.join(' · ')}</p>}
                </> : <p role="status" className="text-sm text-gray-400">No new recommendations for your library right now.</p>)}
            </section>}
        </div>
    );
}

export function SchedulePage({ library, db, userId, username, readOnly = false }) {
    const [slots, setSlots] = useState([]);
    const myIds=useMemo(()=>new Set((library||[]).map(profileMediaId)),[library]);
    const [mineOnly, setMineOnly] = useState(!readOnly);
    const [selectedAnime, setSelectedAnime] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const { theme } = useContext(ThemeContext);

    useEffect(() => {
        let active = true;
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        getAniListAiringSchedule(start, 7).then(schedule => {
            if (!active) return;
            setSlots(schedule);
            setLoading(false);
        }).catch(scheduleError => {
            console.error('Schedule load failed:', scheduleError);
            if (active) { setError('The airing schedule is temporarily unavailable.'); setLoading(false); }
        });
        return () => { active = false; };
    }, [db, readOnly, userId]);

    const visibleSlots = useMemo(() => mineOnly ? slots.filter(slot => myIds.has(String(slot.media.id))) : slots, [mineOnly, myIds, slots]);
    const groupedDays = useMemo(() => {
        const groups = new Map();
        visibleSlots.forEach(slot => {
            const date = new Date(slot.airingAt * 1000);
            const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(slot);
        });
        return [...groups.entries()];
    }, [visibleSlots]);

    return <div className="space-y-8">
        <div className="flex flex-col gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end sm:justify-between"><div><p className={`text-[10px] font-black uppercase tracking-[0.2em] ${theme.accentText}`}>Seven-day radar</p><h1 className="mt-2 text-3xl font-black text-white sm:text-4xl">Airing schedule</h1><p className="mt-2 max-w-xl text-sm text-gray-500">Release times are shown in your local timezone. Switch to My Schedule to cut through the seasonal noise.</p></div>{!readOnly && <div className="flex rounded-lg border border-white/10 bg-black/20 p-1">{[{ id: true, label: 'My schedule' }, { id: false, label: 'All airing' }].map(option => <button key={String(option.id)} onClick={() => setMineOnly(option.id)} className={`rounded-md px-4 py-2 text-xs font-bold ${mineOnly === option.id ? 'bg-white text-black' : 'text-gray-500 hover:text-white'}`}>{option.label}</button>)}</div>}</div>
        {loading && <div className="grid gap-3 sm:grid-cols-2"><AnimeCardSkeleton /><AnimeCardSkeleton /></div>}
        {error && <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-6 text-sm text-red-300">{error}</div>}
        {!loading && !error && groupedDays.length === 0 && <div className="rounded-xl border border-dashed border-white/10 p-12 text-center"><CalendarIcon className="mx-auto h-7 w-7 text-gray-700" /><p className="mt-3 font-bold text-white">Nothing scheduled here yet</p><p className="mt-1 text-sm text-gray-500">Try All airing, or add currently-airing shows to your library.</p></div>}
        <div className="space-y-8">{groupedDays.map(([day, daySlots]) => <section key={day}><div className="mb-3 flex items-baseline gap-3"><h2 className="text-lg font-black text-white">{new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long' })}</h2><span className="text-xs text-gray-600">{new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></div><div className="grid gap-2 lg:grid-cols-2">{daySlots.map(slot => { const media = slot.media.attributes; const tracked = myIds.has(String(slot.media.id)); return <button key={slot.id} onClick={() => setSelectedAnime(slot.media)} className="group flex min-w-0 items-center gap-4 rounded-xl border border-white/10 bg-white/5 backdrop-blur-md p-3 text-left hover:border-white/15 hover:bg-white/10"><img src={media.posterImage.medium || media.posterImage.original} alt="" className="h-20 w-14 shrink-0 rounded-lg object-cover" referrerPolicy="no-referrer" /><span className="min-w-0 flex-1"><span className="line-clamp-2 text-sm font-bold text-white">{media.canonicalTitle}</span><span className="mt-1 block text-xs text-gray-500">Episode {slot.episode} · {new Date(slot.airingAt * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>{tracked && <span className={`mt-2 inline-block text-[9px] font-black uppercase tracking-wider ${theme.accentText}`}>In your library</span>}</span><ClockIcon className="h-4 w-4 shrink-0 text-gray-700 group-hover:text-gray-400" /></button>})}</div></section>)}</div>
        {selectedAnime && <TitleStack anime={selectedAnime} onClose={() => setSelectedAnime(null)} db={db} userId={userId} ownerId={userId} username={username} readOnly={readOnly} />}
    </div>;
}

function DeckDialog({ label, children, onClose, busy = false, wide = false }: React.PropsWithChildren<{
    label: string; onClose: () => void; busy?: boolean; wide?: boolean;
}>) {
    const ref = useDialogFocus(onClose, busy);
    return createPortal(
        <div className="fixed inset-0 z-[110] grid place-items-center bg-black/80 p-3 backdrop-blur-md sm:p-4" onClick={() => { if (!busy) onClose(); }}>
            <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label}
                onClick={event => event.stopPropagation()} className={`max-h-[90dvh] w-full min-w-0 overflow-y-auto overscroll-contain rounded-xl border border-white/10 bg-[#0a0a0a] p-4 outline-none sm:p-6 ${wide ? 'max-w-4xl' : 'max-w-3xl'}`}>
                {children}
            </div>
        </div>, document.body);
}

export function StatsPage({ library, libraryError, db, userId, username, gameState = { entries: [], unavailable: false, loading: false }, showToast = undefined }) {
  const myList=useMemo(()=>library || [],[library]);
  const error=!library && libraryError;
  const loading=!library && !error;
  const [selectedAnimeData, setSelectedAnimeData] = useState(null);
  const franchiseEntry = useLocation().state?.franchiseEntry;
  const entries = useMemo(() => [...myList, ...gameState.entries], [myList, gameState.entries]);
  if (loading || (gameState.loading && !error)) return <div className="py-20 text-center text-gray-400" role="status">Loading your stats…</div>;
  if (error) return <div role="alert" className="py-20 text-center text-rose-300">{error}</div>;
  const selectedId = selectedAnimeData && profileMediaId(selectedAnimeData);
  return <>
    {gameState.unavailable && <p className="mb-4 text-sm text-amber-200" role="status">Game stats are temporarily unavailable.</p>}
    <AnalyticsDashboard initialEntry={franchiseEntry} onChangeGroup={(items, change) => updateFranchise(db, appId, userId, items, change)} key={userId} entries={entries} userId={userId} onSelect={setSelectedAnimeData} />
    {selectedAnimeData && (isGameId(selectedId)
      ? <GameDetails key={selectedId} game={gameTitle(selectedId, selectedAnimeData.title)} db={db} appId={appId} uid={userId} username={username}
          onClose={() => setSelectedAnimeData(null)} onSaved={removed => {
            setSelectedAnimeData(null);
            showToast?.(removed ? 'Game removed.' : 'Game log saved.', 'success');
          }} />
      : <TitleStack key={selectedId} anime={selectedAnimeData} onClose={() => setSelectedAnimeData(null)} db={db} userId={userId} ownerId={userId} username={username} />)}
  </>;
}

const aniListImportOptions = [
  ['anime', 'Anime only'],
  ['manga', 'Manga only'],
  ['both', 'Both'],
] as const;

function AniListImportPanel({ active=true, db, userId, myList, onImported = undefined, showToast }) {
  const storageKey = `anilog:anilist-import:${userId}`;
  const [anilistUsername, setAniListUsername] = useState(() => {
    try { return localStorage.getItem(storageKey) || ''; } catch { return ''; }
  });
  const checkpointKey=storageKey+':pending';
  const [pending,setPending]=useState(()=>{
    try {
      const saved=JSON.parse(localStorage.getItem(checkpointKey)||'null');
      return saved && ['anime','manga','both'].includes(saved.scope) && typeof saved.name==='string' && Number.isSafeInteger(saved.count) ? saved : null;
    } catch {return null;}
  });
  const [scope, setScope] = useState<AniListImportScope>(pending?.scope || 'anime');
  const [processed,setProcessed]=useState(0);
  const [reviewLimit,setReviewLimit]=useState(15);
  const [reviewFilter,setReviewFilter]=useState('changes');
  const progressRef=useRef(false);
  useEffect(()=>()=>{progressRef.current=false;},[active,userId]);
  const checkpoint=(value:any)=>{
    setPending(value);
    try { if(value) localStorage.setItem(checkpointKey,JSON.stringify(value)); else localStorage.removeItem(checkpointKey); } catch { /* Recovery remains available in memory. */ }
  };
  const [preview, setPreview] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [error, setError] = useState("");
  const [lastImport, setLastImport] = useState(null);

  const [freshList, setFreshList] = useState(null);
  const baseline=freshList || myList;
  const importPlan = useMemo(() => planImport(preview?.entries || [], baseline, updateExisting, normalizeTitle), [preview, baseline, updateExisting]);
  const importableEntries = importPlan.filter(item => item.importable).map(item => item.entry);
  const reviewRows=importPlan.filter(item=>reviewFilter==='changes'?item.importable:reviewFilter==='skips'?!item.importable:item.reason===reviewFilter);
  const mangaCount = preview?.entries.filter(entry => entry.mediaType === 'manga').length || 0;

  const statusCounts = useMemo(() => {
    if (!preview) return {};
    return preview.entries.reduce((counts, entry) => {
      counts[entry.status] = (counts[entry.status] || 0) + 1;
      return counts;
    }, {});
  }, [preview]);

  const loadPreview = async (event,source=anilistUsername,requestedScope=scope) => {
    event?.preventDefault();
    const cleanName = source.trim();
    if (!cleanName) return;
    setReviewLimit(15); setReviewFilter("changes");
    setLoadingPreview(true);
    setError("");
    setPreview(null);
    setLastImport(null);
    try {
      const result = await getAniListUserLists(cleanName, requestedScope);
      if (!result.user) throw new Error("AniList user not found or the selected lists are private.");
      const current = await getDocsFromServer(collection(db, `artifacts/${appId}/public/data/users/${userId}/animeList`));
      setFreshList(current.docs.map(entry => ({ ...entry.data(), id: entry.id })));
      setPreview(result);
      try { localStorage.setItem(storageKey, cleanName); } catch { /* Import still works without browser storage. */ }
    } catch (importError) {
      console.error("AniList preview failed", importError);
      setError(importError.message || "Could not load that AniList account. Make sure the username and list are public.");
    } finally {
      setLoadingPreview(false);
    }
  };

  const importList = async () => {
    if (!preview || importing || progressRef.current || !importableEntries.length) return;
    progressRef.current=true;
    setImporting(true);
    setProcessed(0);
    setError('');
    const imported=[];
    const name=preview.user.name;
    const session=auth?.currentUser;
    const guard=()=>{
      if(!progressRef.current || !session || session.uid!==userId || auth.currentUser!==session || session.isAnonymous) throw new Error('Account changed');
    };
    try {
      guard();
      const path=`artifacts/${appId}/public/data/users/${userId}/animeList`;
      const current=await getDocsFromServer(collection(db,path));
      guard();
      const currentList=current.docs.map(entry=>({...entry.data(),id:entry.id}));
      const plan=planImport(preview.entries,currentList,updateExisting,normalizeTitle);
      setFreshList(currentList);
      if(plan.some((row,i)=>row.reason!==importPlan[i]?.reason || (row.importable &&
        JSON.stringify(row.changes)!==JSON.stringify(importPlan[i]?.changes)))) {
        setError('Your library changed. Review the refreshed preview before importing.');
        return;
      }
      const targets=plan.filter(row=>row.importable);
      checkpoint({name,scope,count:0,updateExisting});
      for(const {entry,reason,changes} of targets) {
        guard();
        const entryRef=doc(db,path,String(entry.kitsuId));
        const saved=await runTransaction(db,async transaction=>{
          const snapshot=await transaction.get(entryRef);
          guard();
          const existing=snapshot.exists()?snapshot.data():undefined;
          if(existing && !updateExisting) return null;
          if(Boolean(existing)!==(reason==='Update exact ID') ||
            JSON.stringify(importChanges(entry,existing))!==JSON.stringify(changes)) throw new Error('Review changed');
          const payload=importPayload(entry,existing);
          transaction.set(entryRef,payload,{merge:true});
          return {...existing,...payload,id:entryRef.id};
        });
        if(saved) imported.push(saved);
        guard();
        setProcessed(n=>n+1);
        checkpoint({name,scope,count:imported.length,updateExisting});
      }
      guard();
      checkpoint(null);
      onImported?.(imported);
      setLastImport({username:name,imported:imported.length,skipped:preview.entries.length-imported.length});
      showToast(`Imported ${imported.length} AniList entries.`,'success');
      setPreview(null);
    } catch {
      setPreview(null);
      setError(`Import paused. ${imported.length} confirmed this run. Review again to continue. Unchanged entries will be skipped.`);
    } finally {
      progressRef.current=false;
      setImporting(false);
    }
  };

  return (
    <section className="account-panel">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3>Import from AniList</h3>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-gray-400">Review additions and existing matches. Updates are optional. Imports never post activity.</p>
        </div>
      </div>

      {pending && !importing && !preview && <div className="space-y-2 text-sm text-gray-300">
        <p>Interrupted import · {pending.name} · {pending.scope} · {pending.count} confirmed</p>
        <div className="flex flex-wrap gap-2"><button className="anilog-control" disabled={loadingPreview} onClick={()=>{
          setScope(pending.scope);setAniListUsername(pending.name);setUpdateExisting(pending.updateExisting===true);
          void loadPreview(null,pending.name,pending.scope);
        }}>Resume review</button>
        <button className="anilog-control" disabled={loadingPreview} onClick={()=>checkpoint(null)}>Dismiss</button></div>
      </div>}
      <div role="group" aria-label="AniList lists to import" className="anilog-segments max-w-full">
        {aniListImportOptions.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={scope === value} disabled={loadingPreview || importing} className="disabled:opacity-60"
            onClick={() => {
              if (scope === value) return;
              setScope(value);
              setPreview(null);
              setLastImport(null);
              setError('');
            }}>{label}</button>
        ))}
      </div>

      <form onSubmit={loadPreview} className="account-form">
        <input
          type="text"
          aria-label="AniList username"
          value={anilistUsername}
          disabled={loadingPreview || importing}
          onChange={event => { setAniListUsername(event.target.value); setPreview(null); setLastImport(null); setError(''); }}
          placeholder="AniList username"
          className="anilog-control"
        />
        <button type="submit" disabled={importing || loadingPreview || !anilistUsername.trim()} className="anilog-control">
          {loadingPreview ? "Checking…" : "Review Import"}
        </button>
      </form>

      {error && <p role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>}
      {lastImport && !preview && (
        <div className="mt-4 flex flex-col gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-200 sm:flex-row sm:items-center sm:justify-between">
          <span><strong>{lastImport.imported}</strong> entries imported from {lastImport.username}.</span>
          <span className="text-xs text-emerald-300/70">{lastImport.skipped} entries skipped</span>
        </div>
      )}

      {preview && (
        <div className="mt-6 rounded-2xl border border-white/10 bg-black/30 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-black text-white">
                {preview.user.name}
                {scope !== 'manga' && ` · ${preview.entries.length - mangaCount} anime`}
                {scope !== 'anime' && ` · ${mangaCount} manga`}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(statusCounts).map(([status, count]) => (
                  <span key={status} className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-bold uppercase text-gray-300">{status}: {String(count)}</span>
                ))}
              </div>
            </div>
            <a href={preview.user.siteUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-blue-400 hover:text-blue-300">View on AniList ↗</a>
          </div>

          {preview.entries.length === 0 && <p className="mt-4 text-sm text-gray-400">No public entries found in the selected lists.</p>}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/5 p-4">
            <label className="flex cursor-pointer items-center gap-3 text-sm text-gray-300">
              <input type="checkbox" checked={updateExisting} disabled={importing} onChange={event => setUpdateExisting(event.target.checked)} className="h-4 w-4 accent-blue-500" />
              Update matching IDs · keep covers, notes and settings
            </label>
            <span className="whitespace-nowrap text-xs text-gray-500">{preview.entries.length - importableEntries.length} skipped</span>
          </div>

          <div className="mt-4 space-y-2">
            <select className="anilog-control w-full" aria-label="Review AniList changes" value={reviewFilter} onChange={e=>{setReviewFilter(e.target.value);setReviewLimit(15);}}>
              {[['changes','All changes'],['Add','New titles'],['Update exact ID','Updates'],['skips','Skipped']].map(([value,label])=>
                <option key={value} value={value}>{label} ({importPlan.filter(item=>value==='changes'?item.importable:value==='skips'?!item.importable:item.reason===value).length})</option>)}
            </select>
            <div className="max-h-80 overflow-y-auto divide-y divide-white/10">
              {reviewRows.slice(0,reviewLimit).map(({entry,reason,changes,importable},i)=>
                <details className="py-2 text-sm break-words" key={entry.kitsuId+'-'+i+reason}>
                  <summary className="cursor-pointer py-1">{entry.title} <small className="text-gray-400">{entry.mediaType} · {reason}</small></summary>
                  {importable && <ChangeList changes={changes}/>}
                </details>)}
              {!reviewRows.length && <p className="text-sm text-gray-400">Nothing in this group.</p>}
              {reviewRows.length>reviewLimit && <button className="anilog-control" onClick={()=>setReviewLimit(n=>n+30)}>Show more</button>}
            </div>
          </div>
          {importing && <button className="anilog-control mt-3" type="button" onClick={()=>{progressRef.current=false;}}>Pause import</button>}
          <button onClick={importList} disabled={importing || importableEntries.length === 0} className="anilog-control mt-4 w-full font-bold disabled:opacity-50">
            {importing ? `Importing ${processed} / ${importableEntries.length}…` : `Import ${importableEntries.length} ${importableEntries.length === 1 ? 'Entry' : 'Entries'}`}
          </button>
        </div>
      )}
    </section>
  );
}

function LibraryResetPanel({ db, userId, username, onReset, showToast }) {
  const confirmationPhrase = 'DELETE MY LIBRARY';
  const [isOpen, setIsOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [backupReady, setBackupReady] = useState(true);
  const resetDialog = useDialogFocus(() => setIsOpen(false), isResetting, isOpen);

  const downloadBackup = (payload) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `anilog_${username}_before_reset_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const resetLibrary = async () => {
    if (confirmation !== confirmationPhrase || isResetting) return;
    setIsResetting(true);
    try {
      const [listSnapshot, activitySnapshot, gamesSnapshot] = await Promise.all([
        getDocsFromServer(collection(db, `artifacts/${appId}/public/data/users/${userId}/animeList`)),
        getDocsFromServer(query(collection(db, `artifacts/${appId}/public/data/activity`), where('userId', '==', userId))),
        getDocsFromServer(gameLibraryQuery(db, appId, userId)),
      ]);
      if (backupReady) {
        const fullActivity = await Promise.all(activitySnapshot.docs.map(async activityDoc => {
          const interactions = await getDocsFromServer(collection(activityDoc.ref, 'interactions'));
          return { ...activityDoc.data(), id: activityDoc.id, interactions: interactions.docs.map(item => ({ ...item.data(), id: item.id })) };
        }));
        const fullList = listSnapshot.docs.map(item => ({ ...item.data(), id: item.id }));
        downloadBackup({ ...resetBackup(username, fullList, fullActivity), games: gamesSnapshot.docs.map(item => ({ ...item.data(), id: item.id })) });
      }

      const records = [...listSnapshot.docs, ...gamesSnapshot.docs, ...activitySnapshot.docs];
      for (let offset = 0; offset < records.length; offset += 240) {
        const chunk = records.slice(offset, offset + 240);
        await runTransaction(db, async transaction => {
          const current = await Promise.all(chunk.map(record => transaction.get(record.ref)));
          if (current.some((record, index) => record.exists() && !snapshotEqual(record, chunk[index]))) {
            throw new Error('Tracking data changed during reset. Download a fresh backup and try again.');
          }
          current.forEach(record => {
            if (!record.exists()) return;
            transaction.delete(record.ref);
            if (record.data().mediaType === 'game' && record.data().shareOnProfile) {
              transaction.delete(doc(sharedGames(db, appId, userId), record.id));
            }
          });
        });
      }
      onReset();
      setConfirmation('');
      setIsOpen(false);
      showToast(`Library reset complete. ${listSnapshot.size + gamesSnapshot.size} entries removed.`, 'success');
    } catch (resetError) {
      console.error('Library reset failed', resetError);
      showToast('Reset stopped. Some entries may already be removed. Download a fresh backup before retrying.', 'error');
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <section className="account-panel border-red-500/25">
      <h3 className="flex items-center gap-2">
        <TrashIcon className="text-red-400" size={20} />
        Reset Library
      </h3>
      <p className="text-xs text-gray-400 leading-relaxed font-medium">Remove your library and tracking activity while keeping your account, profile favorites, and follows. Useful before a clean AniList re-import.</p>
      <button type="button" onClick={() => setIsOpen(true)} className="anilog-control w-fit !text-rose-200">
        <ResetIcon size={18} /> Reset Tracking Data
      </button>

      {isOpen && createPortal(
        <div className="anilog-scrim fixed inset-0 z-[1000] flex items-center justify-center p-4" onClick={() => !isResetting && setIsOpen(false)}>
          <div ref={resetDialog} role="dialog" aria-modal="true" aria-labelledby="reset-library-heading" tabIndex={-1}
            className="anilog-glass anilog-panel-enter w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl p-5 sm:p-7" onClick={event => event.stopPropagation()}>
            <div className="flex items-start gap-4">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-red-500/10 text-red-400"><AlertTriangleIcon /></div>
              <div>
                <h4 id="reset-library-heading" className="text-xl font-bold text-white">Reset tracking data?</h4>
                <p className="mt-2 text-sm leading-relaxed text-gray-400">This permanently removes your library entries and activity. Your profile favorites and social connections stay intact.</p>
              </div>
            </div>

            <label className="mt-6 flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-gray-300">
              <input type="checkbox" checked={backupReady} disabled={isResetting} onChange={event => setBackupReady(event.target.checked)} className="h-4 w-4 accent-red-500" />
              Download a JSON backup before deleting
            </label>

            <div className="mt-5">
              <label className="text-[10px] font-black uppercase tracking-[0.18em] text-gray-500">Type {confirmationPhrase} to confirm</label>
              <input value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={isResetting} placeholder={confirmationPhrase} className="mt-2 w-full rounded-xl border border-red-500/20 bg-black px-4 py-3 font-mono text-sm text-white outline-none focus:ring-2 focus:ring-red-500/40" />
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button onClick={() => setIsOpen(false)} disabled={isResetting} className="rounded-xl border border-white/10 bg-white/5 py-3 text-sm font-bold text-gray-300 hover:bg-white/10">Cancel</button>
              <button onClick={resetLibrary} disabled={confirmation !== confirmationPhrase || isResetting} className="rounded-xl bg-red-600 py-3 text-sm font-black text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40">{isResetting ? 'Resetting…' : 'Delete tracking data'}</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </section>
  );
}

export function ProfilePage({ activeTab, setActiveTab, accountGames, library, libraryError, db, userId, username, setUsername, showToast, openUserProfile, steamStatus = null as ReturnType<typeof useSteamConnection> }) {
  const { theme, viewMode, density, showTrail, showAmbient, backdrop, reduceEffects, solidSurfaces, setPage } = useContext(ThemeContext);
  const [newUsername, setNewUsername] = useState(username);
  const [activityCursor, setActivityCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [activityData, setActivityData] = useState([]);
  const myList = useMemo(() => library || [], [library]);
  const [exporting, setExporting] = useState(false);
  const exportPending = useRef(false);
  const accountDataError = library ? '' : libraryError;
  const accountLoading = !library && !accountDataError;
  const [libraryVisibility, setLibraryVisibility] = useState<LibraryVisibility>('friends');
  const [privacySaving, setPrivacySaving] = useState(false);
  const [privacyStatus, setPrivacyStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  
  const [profileSelection, setProfileSelection] = useState(null);
  const [settingsParams] = useSearchParams();
  const [settingsSection, setSettingsSection] = useState(() => settingsParams.has('steam') ? 'data' : 'appearance');
  const [pendingMatches,setPendingMatches]=useState(0);
  const issues=useMemo(()=>libraryIssues(myList,steamStatus?.linked),[myList,steamStatus?.linked]);
  const [dataRequested, setDataRequested] = useState(() => settingsParams.has('steam'));
  useEffect(() => {
    if (!settingsParams.has('steam') && settingsParams.get('section') !== 'steam') return;
    setActiveTab('settings');
    setSettingsSection('data');
    setDataRequested(true);
    const frame = requestAnimationFrame(() => document.getElementById('steam-settings')?.scrollIntoView({ block: 'center' }));
    return () => cancelAnimationFrame(frame);
  }, [settingsParams, setActiveTab]);
  const [activityError, setActivityError] = useState(false);
  const [nameSaving, setNameSaving] = useState(false);
  const namePending = useRef(false);
  const openTab = (tab: string) => {
    if (tab === 'statistics') setPage('stats');
    else setActiveTab(tab);
  };

  useEffect(() => {
      if(!db || !userId) return;
      const unsub = onSnapshot(doc(db, `artifacts/${appId}/public/data/users/${userId}`), snapshot => {
          setLibraryVisibility(getLibraryVisibility(snapshot.data()));
          setPrivacyStatus('ready');
      }, () => setPrivacyStatus('error'));
      return () => unsub();
  }, [db, userId]);

  useEffect(() => {
    if (!db || !userId || activeTab !== 'overview') return;
    setActivityError(false);
    const recent = query(collection(db, `artifacts/${appId}/public/data/activity`), where('userId', '==', userId), orderBy('timestamp', 'desc'), limit(100));
    return onSnapshot(recent, snapshot => {
      setActivityCursor(snapshot.size === 100 ? snapshot.docs.at(-1) : null);
      setActivityData(snapshot.docs.map(entry => entry.data()));
    }, () => setActivityError(true));
  }, [db, userId, activeTab]);

  const handleExport = async () => {
    if (exportPending.current) return;
    exportPending.current = true;
    setExporting(true);
    try {
      const { library, activity, decks, profile, games } = await loadAccountExport(db, appId, userId);
      exportUserData(library, username, activity, { decks, profile, games, preferences: { libraryVisibility, libraryPublic: libraryVisibility === 'public', theme: theme.id, viewMode, density, backdrop, showAmbient, showTrail, reduceEffects, solidSurfaces } });
      showToast('Account export prepared.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not export your data.', 'error');
    } finally {
      exportPending.current = false;
      setExporting(false);
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    const name = newUsername.trim();
    if (namePending.current || name === username || name.length < 3 || name.length > 80) return;
    namePending.current = true;
    setNameSaving(true);
    try {
      if (await isUsernameTaken(db, appId, name, userId)) { showToast("Username taken.", 'error'); return; }
      await updateDoc(doc(db, `artifacts/${appId}/public/data/users/${userId}`), { username: name, usernameSearch: usernameSearchKey(name) });
      setUsername(name);
      showToast("Profile Updated!", 'success');
    } catch { showToast('Could not update your username. Please try again.', 'error'); }
    finally { namePending.current = false; setNameSaving(false); }
  };

  const accountEntriesWithHidden = useMemo(() => [...myList, ...accountGames.entries], [myList, accountGames.entries]);
  const accountEntries = useMemo(() => accountEntriesWithHidden.filter(entry => !entry.hiddenFromStats), [accountEntriesWithHidden]);
  const { catalogue, state: runtimeState } = useFranchiseCatalogue(activeTab === 'overview' ? accountEntries : []);
  const stats = useMemo(() => {
      const summary = analyze(activeTab === 'overview' ? accountEntries : [], {}, false, { catalogue });
      const completed = summary.statuses.completed;
      const total = summary.entries.length;
      return { 
          total, statuses: summary.statuses,
          daysWatched: (summary.minutes / 1440).toFixed(1),
          timePending: runtimeState.loading && summary.missingAnimeTime > 0,
          meanScore: summary.mean.toFixed(1),
          completed,
          completionRate: total ? Math.round((completed / total) * 100) : 0
      };
  }, [activeTab, accountEntries, catalogue, runtimeState.loading]);

  const handleLibraryVisibility = async (next: LibraryVisibility) => {
      if (!db || !userId || privacySaving || next === libraryVisibility) return;
      setPrivacySaving(true);
      try {
          await updateDoc(doc(db, `artifacts/${appId}/public/data/users/${userId}`), { libraryVisibility: next, libraryPublic: next === 'public' });
          setLibraryVisibility(next);
          showToast('Library visibility updated.');
      } catch {
          showToast('Privacy could not be updated. Please try again.', 'error');
      } finally { setPrivacySaving(false); }
  };

  return (
    <div className="account-settings mx-auto max-w-6xl">
      <header className="account-header">
        <div className="min-w-0">
          <h1>Account settings</h1>
          <p>{username}{privacyStatus === 'ready' && ` · ${{ public: 'Visible to everyone', friends: 'Library shared with mutual follows', private: 'Private library' }[libraryVisibility]}`}</p>
        </div>
        <div className="account-header-actions">
          <button type="button" className="anilog-control" onClick={() => openUserProfile({ uid: userId, username })}><UserIcon size={16} aria-hidden="true" />View profile</button>
          <button type="button" className="anilog-control" onClick={() => openUserProfile({ uid: userId, username }, true)}>Customize profile</button>
        </div>
      </header>
      <nav aria-label="Account views" className="anilog-segments">
        {([['settings', 'Settings'], ['overview', 'Library overview'], ['statistics', 'Statistics'], ['journal', 'Private journal']] as const).map(([tab, label]) =>
          <button key={tab} type="button" onClick={() => openTab(tab)} aria-pressed={activeTab === tab}>{label}</button>)}
      </nav>
      {activeTab !== 'settings' && accountDataError && <p role="alert" className="text-sm text-rose-300">{accountDataError}</p>}
      {activeTab !== 'settings' && accountLoading && <p role="status" className="text-sm text-gray-400">Loading account data…</p>}
      {accountGames.loading && <p role="status">Loading games…</p>}
      {accountGames.unavailable && <p role="status">Game data is unavailable. Totals exclude games.</p>}
      {profileSelection && isGameId(profileMediaId(profileSelection)) ? <GameDetails game={gameTitle(profileMediaId(profileSelection), profileSelection.title)} {...{ db, appId, uid: userId, username }} onClose={() => setProfileSelection(null)} onSaved={() => setProfileSelection(null)} /> : profileSelection && <TitleStack key={profileSelection.kitsuId || profileSelection.id} anime={profileSelection} onClose={() => setProfileSelection(null)} db={db} userId={userId} ownerId={userId} username={username} />}
      {activeTab === 'overview' && !accountLoading && !accountGames.loading && !accountDataError && <section className="border-b border-white/10 pb-6"><div className="flex items-center justify-between gap-4 mb-4"><h3 className="text-lg font-semibold">Library activity</h3></div><div className="grid grid-cols-2 sm:grid-cols-5 gap-3">{Object.entries(stats.statuses).map(([status, count]) => <div key={status} className="border-l-2 border-cyan-300/40 pl-3"><p className="text-2xl font-semibold">{count}</p><p className="text-xs text-gray-400 capitalize">{status === 'watching' ? 'In progress' : status}</p></div>)}</div><div className="mt-5 flex flex-wrap gap-3">{profileLibrary(accountEntries, 'all', 'watching').items.map(entry => <button key={entry.kitsuId || entry.id} onClick={() => setProfileSelection(entry)} className="flex items-center gap-3 text-left min-w-0 max-w-full">{entry.imageUrl && <img src={entry.imageUrl} alt="" className="w-10 h-14 object-cover rounded" />}<span className="text-sm break-words">{entry.title}</span></button>)}</div></section>}
      
      {activeTab === 'overview' && !accountLoading && !accountGames.loading && !accountDataError && (
          <div className="anilog-stats space-y-4">
            <section className="stats-panel space-y-4">
                <h3 className="font-semibold">Library summary</h3>
                <dl className="stats-metrics">
                    <div className="stats-metric"><dt>Total titles</dt><dd>{stats.total.toLocaleString()}</dd></div>
                    <div className="stats-metric"><dt>Days of known time</dt><dd>{stats.timePending ? '…' : stats.daysWatched}</dd></div>
                    <div className="stats-metric"><dt>Mean score</dt><dd>{stats.meanScore}</dd></div>
                </dl>
                <div className="space-y-1.5">
                    <div className="flex justify-between gap-2 text-xs text-gray-300"><span>{stats.completed} completed</span><span>{stats.completionRate}% of library</span></div>
                    <div className="stats-progress" aria-hidden="true"><span style={{ width: `${stats.completionRate}%` }} /></div>
                </div>
            </section>
            <section className="stats-panel">
                <div className="stats-panel-heading mb-3"><h3 className="font-semibold">Activity heatmap</h3><span>Last 60 days</span></div>
                {activityError ? <p role="status" className="text-sm text-gray-400">Recent activity could not be loaded.</p> : <ActivityHeatmap key={activityCursor?.id} db={db} appId={appId} uid={userId} entries={accountEntriesWithHidden} cursor={activityCursor} data={activityData} />}
            </section>
          </div>
      )}

      {activeTab === 'journal' && !accountLoading && !accountDataError && (
           <JournalView list={accountEntriesWithHidden} onOpen={setProfileSelection} publish={(...args)=>publishReview(db,userId,username,...args)}/>
      )}

      <div className="space-y-4" hidden={activeTab !== 'settings'}>
        <div className="anilog-segments" role="group" aria-label="Settings sections">
          {[['appearance', 'Appearance'], ['privacy', 'Profile & privacy'], ['data', issues.length || pendingMatches ? 'Import & export · '+(issues.length+pendingMatches) : 'Import & export']].map(([id, label]) =>
            <button key={id} type="button" aria-pressed={settingsSection === id} onClick={() => {
              if (id === 'data') setDataRequested(true);
              setSettingsSection(id);
            }}>{label}</button>)}
        </div>
        <div key={settingsSection} className="anilog-panel-enter">
          {settingsSection === 'appearance' && <AccountAppearance />}
          {settingsSection === 'privacy' && <div className="account-settings-grid">
            <GamePrivacy db={db} appId={appId} uid={userId} />
            <section className="account-panel">
              <h3>Display name</h3>
              <form onSubmit={handleUpdate} className="account-form">
                <label htmlFor="display-name" className="sr-only">Display name</label>
                <input id="display-name" type="text" required minLength={3} maxLength={80} className="anilog-control"
                  value={newUsername} onChange={event => setNewUsername(event.target.value)} autoComplete="nickname" disabled={nameSaving} />
                <button type="submit" className="anilog-control" disabled={nameSaving || newUsername.trim() === username || newUsername.trim().length < 3}>{nameSaving ? 'Saving…' : 'Save name'}</button>
              </form>
            </section>
            <section className="account-panel">
              <h3>Library privacy</h3>
              <div className="account-preference">
                <label htmlFor="library-visibility">Library visibility</label>
                <select id="library-visibility" aria-describedby="library-visibility-help" value={privacyStatus === 'ready' ? libraryVisibility : ''} disabled={privacySaving || privacyStatus !== 'ready'}
                  onChange={event => void handleLibraryVisibility(event.target.value as LibraryVisibility)} className="anilog-control">
                  {privacyStatus !== 'ready' && <option value="">{privacyStatus === 'error' ? 'Unavailable' : 'Loading…'}</option>}
                  {Object.entries(libraryVisibilityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <p id="library-visibility-help" className="text-sm text-gray-400">Controls who can see your library and stats. Notes and the private journal are visible only to you.</p>
              <p className="text-sm text-gray-400">Your public profile showcases and follower activity have separate visibility from your library.</p>
            </section>
          </div>}
        </div>
        {dataRequested && <div hidden={settingsSection !== 'data'}>
          <div className="account-settings-grid">
            {library && <LibraryHealth issues={issues} open={setProfileSelection} steam={pendingMatches}/>}
            <AniListImportPanel active={activeTab==='settings' && settingsSection==='data'} db={db} userId={userId} myList={myList} showToast={showToast} />
            <React.Suspense fallback={<p id="steam-settings" role="status">Loading Steam settings…</p>}>
              <SteamPanel onPending={setPendingMatches} entries={myList} libraryReady={!!library} libraryError={accountDataError} db={db} appId={appId} uid={userId} status={steamStatus} />
            </React.Suspense>
            <section className="account-panel">
              <h3>AniLog backup</h3>
              <p className="text-sm text-gray-400">Download your anime, manga, visual novels, games, private notes, activity, profile, and display preferences.</p>
              <button type="button" className="anilog-control w-fit" onClick={handleExport} disabled={exporting} aria-busy={exporting}>
                <DownloadIcon size={17} aria-hidden="true" />{exporting ? 'Preparing export…' : 'Export my data'}
              </button>
              <RestoreBackup db={db} appId={appId} uid={userId} library={library}/>
            </section>
            <LibraryResetPanel db={db} userId={userId} username={username} onReset={() => {
              setActivityData([]);
            }} showToast={showToast} />
          </div>
        </div>}
      </div>
    </div>
  );
}

export function UserProfilePage({ retryLibrary = undefined, ownerLibrary = null as any[] | null, ownerError = "", myCharacters = [], db, currentUserId, currentUsername, targetUser, showToast, setPage, onLogout = undefined, readOnly = false, customize = false, gameLogs = [] as GameEntry[], ownFillerPreview = null as ReadonlyMap<string, SharedFillerSelection> | null }) {
    const targetUid = targetUser?.uid;
    const targetUsername = targetUser?.username;
    const [visitorPreview, setVisitorPreview] = useState(false);
    const [editingIdentity, setEditingIdentity] = useState(customize && !readOnly && targetUid === currentUserId);
    const identityState = useProfileIdentity(db, appId, targetUid);
    const identity = identityState.identity;
    const visitor = readOnly || visitorPreview || targetUid !== currentUserId;
    const canEditOwnLog = Boolean(currentUserId) && !readOnly && !visitorPreview;
    const [loadedTarget, setLoadedTarget] = useState(null);
    const [libraryEntries, setList] = useState([]);
    const [fetching, setLoading] = useState(true);
    const loading = fetching || (!visitor && !ownerLibrary && !ownerError);
    const [status, setStatus] = useState("all");
    const [compareGroup, setCompareGroup] = useState<{ name: string; ids: Set<string>; id:string; grouping:"franchise"|"universe" } | null>(null);
    const [tab, setTab] = useState("overview"); // 'overview', 'library', 'compare'
    const [selectedAnimeData, setSelectedAnimeData] = useState(null);
    const [selectedOwnerId, setSelectedOwnerId] = useState(null);
    const [mediaFilter, setMediaFilter] = useState('all');
    const [progressMedium, setProgressMedium] = useState('all');
    const [sort, setSort] = useState('updated');
    const [viewMode, setViewMode] = useState('grid');
    const [loadError, setLoadError] = useState('');
    const [activityLoading, setActivityLoading] = useState(true);
    const [activityError, setActivityError] = useState('');
    const [refresh, setRefresh] = useState(0);
    const [friendBusy, setFriendBusy] = useState(false);
    const [searchQuery, setSearchQuery] = useState(""); 
    const { theme } = useContext(ThemeContext);
    const [isFriend, setIsFriend] = useState(false);
    const [activityCursor, setActivityCursor] = useState<QueryDocumentSnapshot | null>(null);
    const [activityData, setActivityData] = useState([]);
    const [libraryPrivate, setLibraryPrivate] = useState(false);
    const [targetLibraryPublic, setTargetLibraryPublic] = useState(false);
    const previewFiller = visitorPreview && !readOnly && currentUserId && targetUid === currentUserId ? ownFillerPreview : null;
    const list = useMemo(() => !visitor ? (ownerLibrary || []).map(profileEntry) : previewFiller ? libraryEntries.map(entry => {
        const saved = previewFiller.get(entry.id);
        if (entry.mediaType === 'manga') return saved?.readingTimeHours === entry.readingTimeHours ? entry : { ...entry, readingTimeHours: saved?.readingTimeHours };
        if (entry.skippedAnimeFiller === saved?.skippedAnimeFiller && (entry.skipFillerOnRewatches === true) === (saved?.skipFillerOnRewatches === true)) return entry;
        return { ...entry, skippedAnimeFiller: saved?.skippedAnimeFiller, skipFillerOnRewatches: saved?.skipFillerOnRewatches };
    }) : libraryEntries, [visitor, ownerLibrary, libraryEntries, previewFiller]);
    // Preview reads exactly the public game documents a visitor can access.
    const readSharedGames = visitor && (!visitorPreview || targetLibraryPublic) &&
      loadedTarget?.targetUid === targetUid && !loading && !libraryPrivate && !loadError;
    const visibleGames = useGameLogs(db, appId, readSharedGames ? targetUid : null, true);
    const gamesPending = readSharedGames && visibleGames.loading;
    const gameEntries = useMemo(() => visitor ? (readSharedGames ? visibleGames.entries : []) : gameLogs, [visitor, readSharedGames, visibleGames.entries, gameLogs]);
    const profileEntries = useMemo(() => [...list, ...gameEntries], [list, gameEntries]);
    const canCompare = !readOnly && Boolean(currentUserId) && targetUid !== currentUserId && !libraryPrivate && !loadError;
    const compareOpen = tab === 'compare' && canCompare;
    const myList = useMemo(() => compareOpen && ownerLibrary ? ownerLibrary.map(profileEntry) : null, [compareOpen, ownerLibrary]);
    const compareError = !ownerLibrary && ownerError;
    const compareLoading = !ownerLibrary && !ownerError;
    const legacy = useMemo(() => myList?.filter(isLegacyCompareAnime) || [], [myList]);
    const catalogueEntries = useMemo(() => libraryPrivate || loadError ? [] : [...list, ...legacy], [libraryPrivate, loadError, list, legacy]);
    const { catalogue, state: runtimeState, retry: retryCatalogue } = useFranchiseCatalogue(catalogueEntries);
    const combinedLibrary = useMemo(() => statsLibrary(profileEntries, catalogue).entries, [profileEntries, catalogue]);
    const profileActivity = useMemo(() => {
      const hidden = new Set(profileEntries.filter(entry => entry.hiddenFromStats).map(profileMediaId));
      return activityData.filter(item => !hidden.has(item.animeKitsuId));
    }, [activityData, profileEntries]);
    const showSavedFillerNotice = previewFiller && list.some((entry, index) => entry.mediaType !== 'manga' && entry !== libraryEntries[index]);
    const showReadingNotice = previewFiller && list.some((entry, index) => entry.mediaType === 'manga' && entry !== libraryEntries[index]);

    useEffect(() => {
        let isMounted = true;
        setLoadedTarget({ targetUid, currentUserId, readOnly, visitorPreview });
        setList([]);
        setLoading(true);
        setLoadError('');
        setActivityData([]);
        setActivityLoading(true);
        setActivityError('');
        setLibraryPrivate(false);
        setTargetLibraryPublic(false);
        setIsFriend(false);
        setSelectedAnimeData(null);
        setSelectedOwnerId(null);
        if (!targetUid) return;
        let stopLibrary: (() => void) | undefined;
        let generation = 0;
        let audience: string | undefined;
        const clearLibrary = () => {
            generation++;
            stopLibrary?.();
            stopLibrary = undefined;
            setList([]);
            setSelectedAnimeData(null);
            setCompareGroup(null);
        };
        const unavailable = (error: {code?:string}) => {
            if (!isMounted) return;
            clearLibrary();
            setLoading(false);
            if (error.code === 'permission-denied') setLibraryPrivate(true);
            else setLoadError('Unable to load this library. Please try again.');
        };
        const base = `artifacts/${appId}/public/data/users/${targetUid}`;
        // Only the public projection may enter a visitor view, including self-preview.
        const stopProfile = visitor ? onSnapshot(doc(db,base), {includeMetadataChanges:true}, profile => {
            if (!isMounted) return;
            if (profile.metadata.fromCache || profile.metadata.hasPendingWrites) {
                audience = undefined;
                clearLibrary();
                setLoading(true);
                return;
            }
            const next = profile.exists() ? getLibraryVisibility(profile.data()) : 'private';
            if (next === audience) return;
            audience = next;
            clearLibrary();
            setLoadError('');
            setTargetLibraryPublic(next === 'public');
            const restricted = next === 'private' || (next === 'friends' && (readOnly || visitorPreview || !currentUserId));
            setLibraryPrivate(restricted);
            setLoading(!restricted);
            if (restricted) return;
            const token = generation;
            let ready = false;
            stopLibrary = onSnapshot(collection(db,base+'/publicLibrary'), {includeMetadataChanges:true}, snapshot => {
                if (!isMounted || token !== generation) return;
                if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
                    ready = false;
                    setList([]);
                    setSelectedAnimeData(null);
                    setLoading(true);
                    return;
                }
                if (ready && !snapshot.docChanges().length) return;
                ready = true;
                setList(snapshot.docs.map(d => profileEntry({...d.data(), id:d.id})));
                setLoading(false);
            }, error => { if (token === generation) unavailable(error); });
        }, unavailable) : undefined;
        if (!visitor) {
            getDocFromServer(doc(db,base)).then(profile => {
                if (isMounted) {
                    setTargetLibraryPublic(getLibraryVisibility(profile.data()) === 'public');
                    setLoading(false);
                }
            }).catch(unavailable);
        }
        if (!visitor) {
          const activityQ = query(collection(db, `artifacts/${appId}/public/data/activity`), where('userId', '==', targetUid), orderBy('timestamp', 'desc'), limit(20));
          getDocs(activityQ).then(snapshot => {
            if (isMounted) {
              setActivityCursor(snapshot.size === 20 ? snapshot.docs.at(-1) : null);
              setActivityData(snapshot.docs.map(d => ({ ...d.data(), id: d.id })));
            }
          }).catch(() => {
            if (isMounted) setActivityError('Recent activity is unavailable.');
          }).finally(() => { if (isMounted) setActivityLoading(false); });
        }
        if (!readOnly && currentUserId) {
            getDoc(doc(db, `artifacts/${appId}/public/data/users/${currentUserId}`)).then(snapshot => {
                if (isMounted) setIsFriend((snapshot.data()?.friends || []).some(friend => (friend.uid || friend) === targetUid));
            }).catch(error => console.error('Unable to load following', error));
        }
        return () => { isMounted = false; stopLibrary?.(); stopProfile?.(); };
    }, [db, targetUid, currentUserId, readOnly, refresh, visitorPreview, visitor]);

    // A refresh should not reset the current filters or layout.
    useEffect(() => {
        setTab('overview');
        setStatus('all');
        setMediaFilter('all');
        setProgressMedium('all');
        setSearchQuery('');
        setSort('updated');
        setViewMode('grid');
    }, [targetUid, currentUserId, readOnly, visitorPreview]);

    const openEntry = (entry) => {
        const id = profileMediaId(entry);
        if (!id || libraryPrivate) return;
        const saved = combinedLibrary.find(item => profileMediaId(item) === id);
        setSelectedOwnerId(targetUid);
        setSelectedAnimeData(saved || profileEntry({ ...entry, imageUrl: entry.imageUrl || entry.image }));
    };

    const handleFriendAction = async () => {
        if (readOnly || !currentUserId || !targetUid || targetUid === currentUserId || friendBusy) return;
        setFriendBusy(true);
        try {
            const following = await setFollowing(db, appId, currentUserId, { uid: targetUid, username: targetUsername }, !isFriend);
            setIsFriend(following);
            if (!targetLibraryPublic) {
                if (!following) { setList([]); setSelectedAnimeData(null); }
                setRefresh(value => value + 1);
            }
            showToast(following ? `Following ${targetUsername}.` : `Unfollowed ${targetUsername}.`, 'success');
        } catch (e) {
            console.error("Follow action failed", e);
            showToast("Failed to update following", 'error');
        } finally {
            setFriendBusy(false);
        }
    };

    const matchingLegacy = compareOpen && (legacy.length > 0 || list.some(isLegacyCompareAnime));
    const summary = useMemo(() => analyze(combinedLibrary, {}, false, { catalogue }), [combinedLibrary, catalogue]);
    const stats = useMemo(() => {
        const completed = summary.statuses.completed;
        return { 
            knownTime: exactTime(summary.minutes),
            timePending: runtimeState.loading && summary.missingAnimeTime > 0,
            daysConsumed: (summary.minutes / 1440).toFixed(1),
            eps: summary.episodes,
            completed,
            completionRate: combinedLibrary.length ? Math.round((completed / combinedLibrary.length) * 100) : 0,
            meanScore: summary.mean.toFixed(1)
        };
    }, [combinedLibrary, summary, runtimeState.loading]);

    const comparison = useMemo(() => {
      if (!compareOpen || !myList) return null;
      const shared = compareGroup ? combinedLibrary.filter(entry => compareGroup.ids.has(profileMediaId(entry))) : combinedLibrary;
      const owned=[...myList,...gameLogs];
      const visible=statsLibrary(owned,catalogue).entries;
      return compareProfileLibraries([...visible,...owned.filter(e=>e.hiddenFromStats || e.linkedVnId)],shared,catalogue);
    }, [compareOpen, compareGroup, myList, gameLogs, combinedLibrary, catalogue]);
    const investments = useMemo(()=>comparison && !compareGroup
      ? sharedUniverses([...myList,...gameLogs],combinedLibrary,catalogue) : [],
      [comparison,compareGroup,myList,gameLogs,combinedLibrary,catalogue]);
    const groupStats = useMemo(()=>{
      if (!comparison || !compareGroup) return null;
      const shared = combinedLibrary.filter(entry=>compareGroup.ids.has(profileMediaId(entry)));
      const owned = [...myList,...gameLogs].filter(e=>!e.hiddenFromStats);
      const options = { catalogue, grouping:compareGroup.grouping };
      const mine = analyze(owned,{},false,options);
      const matched = new Set(comparison.titles.map(pair=>profileMediaId(pair.mine)));
      const sameGroup = mine.groups.find(g=>g.id===compareGroup.id && !g.id.startsWith('custom:'));
      for (const e of sameGroup?.entries || []) matched.add(profileMediaId(e));
      return [owned.filter(e=>matched.has(profileMediaId(e))),shared].map(entries=>{
        const data = analyze(entries,{},false,options);
        return {completed:data.statuses.completed,total:data.entries.length,time:exactTime(data.minutes),missing:Object.values(data.times).some(t=>t.unknown)};
      });
    },[comparison,compareGroup,combinedLibrary,myList,gameLogs,catalogue]);
    const selectedOwnLog = selectedAnimeData ? comparison?.titles.find(pair => profileMediaId(pair.theirs) === profileMediaId(selectedAnimeData))?.mine : undefined;
    const modalEntry = selectedOwnLog || selectedAnimeData;

    const { items: filtered, counts } = useMemo(() => profileLibrary(combinedLibrary, mediaFilter, status, searchQuery, sort), [combinedLibrary, mediaFilter, status, searchQuery, sort]);
    const batch=useLibraryBatch(JSON.stringify([targetUid,mediaFilter,status,searchQuery,sort,viewMode]));
    const profileGame = visitor && selectedAnimeData ? gameEntries.find(game => game.id === profileMediaId(selectedAnimeData)) : undefined;
    const statusLabel = (value) => value === 'watching' ? (mediaFilter === 'anime' ? 'Watching' : mediaFilter === 'all' ? 'In progress' : mediaFilter === 'game' ? 'Playing' : 'Reading') : value === 'all' ? 'All statuses' : value;
    const openLibrary = (media = 'all', nextStatus = 'all') => { setMediaFilter(media); setStatus(nextStatus); setSearchQuery(''); setTab('library'); };

    if(!targetUser) return null;
    if (loadedTarget?.targetUid !== targetUid || loadedTarget?.currentUserId !== currentUserId || loadedTarget?.readOnly !== readOnly || Boolean(loadedTarget?.visitorPreview) !== visitorPreview) return <div role="status" className="mx-auto max-w-5xl pt-6 text-gray-500">Loading profile...</div>;

    return (
  <div className="profile-identity min-w-0 max-w-6xl mx-auto space-y-7 pb-8" style={{ '--profile-accent': ACCENTS[identity.accent] } as React.CSSProperties}>
    {identityState.error && <p role="alert" className="text-amber-300">{identityState.error}</p>}
    {targetUid === currentUserId && !readOnly && <ProfileOwnerTools preview={visitorPreview} busy={loading || identityState.loading || !!identityState.error} onPreview={() => setVisitorPreview(value => !value)} onCustomize={() => setEditingIdentity(true)} onAccount={() => setPage('profile')} onLogout={onLogout} />}
    {showReadingNotice && !loading && !libraryPrivate && <p className="text-sm text-gray-300">This preview includes your saved manga time. Visitors will see it once sharing is enabled.</p>}
    {showSavedFillerNotice && !loading && !libraryPrivate && <p className="text-sm text-gray-300">Filler totals in this preview come from your saved log.</p>}
    {editingIdentity && !visitor && !loading && !identityState.loading && !identityState.error && <ProfileIdentityEditor db={db} appId={appId} uid={currentUserId} name={targetUsername} initial={identity} revision={identityState.revision} entries={list} libraryPublic={targetLibraryPublic} onClose={() => setEditingIdentity(false)} onSaved={result => { setEditingIdentity(false); showToast(result.cleanupPending ? 'Profile saved. Image cleanup will retry next time.' : 'Profile saved.'); }} />}
    <PublicProfileHeader identity={identity} name={targetUsername} entries={combinedLibrary} stats={stats} privateLibrary={libraryPrivate} loading={loading || gamesPending} tab={tab} onTab={next => { setCompareGroup(null); setTab(next); }} onBack={() => setPage('social')} onRefresh={() => setRefresh(value => value + 1)} canFollow={targetUid !== currentUserId && currentUserId && !readOnly} following={isFriend} followBusy={friendBusy} onFollow={handleFriendAction} canCompare={canCompare && !loading} />
    {readSharedGames && visibleGames.unavailable && <p role="alert" className="text-sm text-amber-200">Shared games couldn’t load. Totals exclude games. <button className="anilog-control" onClick={visibleGames.retry}>Retry games</button></p>}
    {!visitor && !ownerLibrary && ownerError && <p role="alert">{ownerError}</p>}
    {loadError && <p role="alert" className="text-rose-300">{loadError}</p>}
    {libraryPrivate && <div className="border-y border-white/10 py-12 text-center"><LockIcon className="mx-auto h-6 w-6 text-gray-600" /><p className="mt-3 font-semibold text-white">This library isn’t shared with you</p></div>}
    {tab === 'overview' && <div className="flex flex-col gap-9">
      {identity.modules.map(module => <React.Fragment key={module}>
      {module === 'bio' && identity.modules[0] !== 'bio' && identity.bio && <section className="profile-reordered-bio"><h2 className="text-lg font-semibold mb-3">About</h2><ProfileBio text={identity.bio} /></section>}
      {module === 'progress' && (loading || gamesPending ? <p role="status" className="py-12 text-gray-400">Loading profile...</p> : !loadError && !libraryPrivate && <PublicProfileOverview media={progressMedium} setMedia={setProgressMedium} entries={combinedLibrary} stats={stats} onSelect={openEntry} onLibrary={openLibrary} onStats={() => setTab('stats')} />)}
      {(['anime', 'vn', 'characters']).includes(module) && <IdentityShowcase compare={visitor && !visitorPreview ? myCharacters : undefined} kind={module as 'anime' | 'vn' | 'characters'} identity={identity} />}
      {!visitor && module === 'activity' && <div className="grid lg:grid-cols-2 gap-8 border-t border-white/10 pt-7">
        <section className="min-w-0"><h2 className="text-lg font-semibold mb-4">Recent activity</h2>
          {activityLoading ? <p className="text-sm text-gray-400">Loading activity…</p> : activityError ? <p role="alert" className="text-sm text-gray-400">{activityError}</p> : groupProgressActivity(profileActivity).slice(0, 5).map(item => {
            const media = activityTitle(item);
            return <div key={item.id} className="flex gap-3 py-3 border-b border-white/10 min-w-0">
              {item.animeImageUrl && <img src={item.animeImageUrl} alt="" loading="lazy" decoding="async" className="w-9 h-12 rounded object-cover shrink-0" />}
              <div className="min-w-0">
                <p className="text-sm text-gray-300 [overflow-wrap:anywhere]">{item.context} <ActivityMediaBadge mediaId={media?.kitsuId} /> {media
                  ? <button type="button" onClick={() => openEntry(media)} className={`text-left font-medium hover:underline ${theme.accentText}`}>{item.animeTitle}</button>
                  : <span className="text-white font-medium">{item.animeTitle}</span>}</p>
                {item.noteContent && <details className="text-xs text-gray-400 mt-2"><summary className="cursor-pointer">{item.spoiler ? 'Spoiler note' : 'Note'}</summary><p className="mt-2 break-words">{item.noteContent}</p></details>}
                <ActivityTime timestamp={item.timestamp} />
              </div>
            </div>;
          })}
          {!activityLoading && !activityError && !profileActivity.length && <p className="text-sm text-gray-500">No recent activity.</p>}
        </section>
        <section className="min-w-0"><h2 className="text-lg font-semibold mb-4">Activity</h2><div className="overflow-x-auto">{!activityLoading && !activityError && <ActivityHeatmap key={activityCursor?.id} db={db} appId={appId} uid={targetUid} entries={profileEntries} cursor={activityCursor} data={activityData} />}</div></section>
      </div>}
      </React.Fragment>)}
    </div>}
    {tab === "library" && !libraryPrivate && (
                <div className="space-y-4">
                    <div className="profile-library-tools">
                        <div role="group" aria-label="Media type" className="anilog-segments">{[{ id: 'all', label: 'All media' }, { id: 'anime', label: 'Anime' }, { id: 'manga', label: 'Manga' }, { id: 'vn', label: 'Visual novels' }, { id: 'game', label: 'Games' }].map(option => <button key={option.id} aria-pressed={mediaFilter === option.id} onClick={() => setMediaFilter(option.id)}>{option.label}</button>)}</div>
                        <div className="anilog-search-field flex-[1_1_12rem]"><SearchIcon size={16} aria-hidden="true" /><input aria-label="Search profile library" value={searchQuery} onChange={event => setSearchQuery(event.target.value)} placeholder="Search library..." className="anilog-control" /></div>
                        <select aria-label="Sort library" value={sort} onChange={event => setSort(event.target.value)} className="anilog-control"><option value="updated">Recently updated</option><option value="title">Title</option><option value="score">Highest score</option></select>
                        <div className="anilog-segments" role="group" aria-label="Profile library layout">{[{ id: 'grid', Icon: ViewGridIcon }, { id: 'list', Icon: ViewListIcon }].map(({ id, Icon }) => <button key={id} onClick={() => setViewMode(id)} aria-label={`${id} view`} title={`${id === 'grid' ? 'Grid' : 'List'} view`} aria-pressed={viewMode === id}><Icon size={18} /></button>)}</div>
                    </div>
                    <div className="profile-statuses flex flex-wrap gap-2 border-b border-white/5 pb-4">{PROFILE_STATUSES.map(value => <button key={value} onClick={() => setStatus(value)} aria-pressed={status === value} className="anilog-segment capitalize">{statusLabel(value)} <span className="ml-1 opacity-70">{counts[value]}</span></button>)}</div>
                    <p className="text-xs text-gray-500" aria-live="polite">{filtered.length} {filtered.length === 1 ? 'title' : 'titles'}</p>
                    <div className={viewMode === 'grid' ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-6' : 'space-y-2'}>
                        {loading && <><span role="status" className="sr-only">Loading library…</span>{Array.from({length:6},(_,i)=><AnimeCardSkeleton key={i} list={viewMode==='list'} />)}</>}
                        {!loading && filtered.slice(0,batch.limit).map(a => <div key={a.id} className="min-w-0">
                            <AnimeCard anime={a} onCardClick={() => openEntry(a)} viewMode={viewMode} catalogueMeta={a.mediaType === 'game' ? { mediaLabel: 'Game' } : undefined} />
                            {a.mediaType !== 'game' && (profileIsVn(a) ? !(Number(a.watchedEpisodes) > 0) : !(Number(a.totalEpisodes || a.episodeCount || a.attributes?.episodeCount || (profileMediaType(a) === 'manga' && a.watchedEpisodes)) > 0)) && <p className="mt-1 px-1 text-xs text-gray-400">{profileProgress(a)}</p>}
                        </div>)}
                        {gamesPending && <p role="status" className="col-span-full text-sm text-gray-400">Loading shared games…</p>}
                    {!loading && !gamesPending && !visibleGames.unavailable && !loadError && filtered.length === 0 && <p className="col-span-full text-center text-gray-500 py-20 font-medium">No matching titles.</p>}
                    </div>
                    {!loading && <MoreTitles {...batch} total={filtered.length}/>}
                </div>
            )}
    {tab === 'stats' && !libraryPrivate && !loadError && (loading || gamesPending ? <p role="status" className="py-12 text-gray-400">Loading statistics…</p> : <AnalyticsDashboard key={targetUid} entries={visitor ? combinedLibrary : profileEntries}
      onCompareGroup={canCompare ? group => {
        setCompareGroup({ name: group.name, id:group.id, grouping:group.grouping, ids: new Set(group.entries.map(profileMediaId)) });
        setTab('compare');
      } : undefined}
      onChangeGroup={visitor ? undefined : async (items, change) => {
        await updateFranchise(db, appId, targetUid, items, change);
        const ids = new Set(items.map(item => item.id));
        setList(previous => previous.map(entry => ids.has(entry.id) ? { ...entry, ...change } : entry));
      }} userId={targetUid} title={visitor ? `${targetUsername}'s Statistics` : 'Your Stats'} editableGroups={!visitor} onSelect={openEntry} />)}
    {compareOpen && compareGroup && <div className="stats-panel-heading">
      <h2 className="[overflow-wrap:anywhere]">Shared titles in {compareGroup.name}</h2>
      <button className="anilog-control" onClick={()=>setCompareGroup(null)}>Compare full libraries</button>
    </div>}
    {compareOpen && groupStats && !loading && !compareLoading && !compareError && <section className="stats-panel social-compare">
      <div className="grid grid-cols-2 gap-3 mb-2">{groupStats.map((g,i)=><div className="min-w-0" key={i}>
        <h2>{i?targetUsername:'You'}</h2><strong className="text-xl">{g.time}{g.missing?'*':''}</strong>
        <p>{g.completed} of {g.total} finished</p>
      </div>)}</div>
      <p>Includes matching entries and recognized groups in visible libraries. Custom groups use shared title matches. {groupStats.some(g=>g.missing)?'* Some time is unknown.':''}</p>
    </section>}
    {compareOpen && (compareError
        ? <div role="alert" className="stats-panel flex flex-wrap items-center gap-3 text-sm text-rose-200">{compareError}
            <button type="button" className="anilog-control" onClick={retryLibrary}>Retry comparison</button>
          </div>
        : compareLoading || loading || gamesPending || !comparison
          ? <p role="status" className="py-10 text-sm text-gray-300">Loading comparison…</p>
          : <ProfileCompare investments={investments} key={compareGroup?.name || "full"} gamesUnavailable={visibleGames.unavailable} comparison={comparison} friendName={targetUsername || 'Friend'} onSelect={openEntry}
              checking={matchingLegacy && runtimeState.loading} retryMatching={matchingLegacy && runtimeState.error ? retryCatalogue : undefined} />)}
    {selectedAnimeData && selectedOwnerId === targetUid && !libraryPrivate && (isGameId(profileMediaId(selectedAnimeData))
        ? <GameDetails key={profileMediaId(selectedAnimeData)} game={gameTitle(profileMediaId(selectedAnimeData), selectedAnimeData.title)}
            db={db} appId={appId} uid={canEditOwnLog ? currentUserId : undefined} username={currentUsername}
            shared={profileGame ? { ...profileGame, username: targetUsername } : undefined}
            onClose={() => { setSelectedAnimeData(null); setSelectedOwnerId(null); }} onSaved={removed => {
                setSelectedAnimeData(null); setSelectedOwnerId(null);
                showToast(removed ? 'Game removed.' : 'Game log saved.', 'success');
            }} />
        : <TitleStack
                    key={modalEntry.kitsuId || modalEntry.id}
                    anime={modalEntry}
                    onClose={() => { setSelectedAnimeData(null); setSelectedOwnerId(null); }}
                    db={db} 
                    userId={currentUserId} 
                    ownerId={canEditOwnLog ? currentUserId : selectedOwnerId}
                    username={currentUsername}
                    readOnly={!canEditOwnLog}
                    hideFollowing={visitorPreview || readOnly}
                    visitorPreviewLog={previewFiller ? list.find(entry => entry.id === selectedAnimeData.id) : undefined}
                    sharedProgress={visitor && canEditOwnLog ? {
                        entry: selectedAnimeData,
                        username: targetUsername,
                        status: profileMediaType(selectedAnimeData) !== 'anime' && selectedAnimeData.status === 'watching' ? 'reading' : selectedAnimeData.status,
                        progress: profileProgress(selectedAnimeData),
                        score: Number(selectedAnimeData.score),
                    } : undefined}
                />
            )}
  </div>
);
}
