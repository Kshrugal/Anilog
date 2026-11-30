import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useContext,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from 'react-router-dom';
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
  writeBatch,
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
  Shield as ShieldIcon,
  Lock as LockIcon,
  EyeOff as EyeOffIcon,
  Globe as GlobeIcon,
  User as UserIcon,
  Trash2 as TrashIcon,
  AlertTriangle as AlertTriangleIcon,
  RotateCcw as ResetIcon,
  MessageCircle as CommentIcon,
  Clock3 as ClockIcon,
  Layers3 as DeckIcon,
  Copy as CopyIcon,
  Plus as PlusIcon,
  Minus as MinusIcon,
  ChevronDown as ChevronDownIcon,
} from 'lucide-react';
import {
  APP_NAME, KITSU_API_URL,
  StarField, THEMES, ThemeContext, appId, auth,
  AnimeCard, AnimeCardSkeleton, AnimeCarousel, AnimeCarouselSkeleton,
  DeciderModal, JournalView, exportUserData,
  fetchMediaDetails, logActivity, normalizeTitle,
} from "../App";
import { getAniListAiringSchedule, getAniListDiscovery, getAniListPersonalized, getAniListSeasonal, getAniListUserAnimeList, getPopularAniListTitles, searchAniListTitles } from "../services/anilist";
import { planImport, importPayload, progressActivityContext, resetBackup } from "../services/tracking";
import { progressActivityData, saveQuickProgress } from '../services/quick-progress';
import { MediaFollowing } from './MediaFollowing';
import { activityTitle, mediaFollowingId } from '../services/media-following';
import { saveActivityInteraction } from '../services/activity-interactions';
import { VnJournal } from './VnJournal';
import { VnDiscovery } from './VnDiscovery';
import { browseVns, VN_FILTER_DEFAULTS, VN_LANGUAGES, VN_PLATFORMS, vnSynopsis } from '../services/vndb';
import { readVnJournal, validVnProgress, vnJournalFields } from '../services/vn-journal';
import { AnalyticsDashboard } from './Analytics';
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
import { resumeQueue, libraryStatusCounts, homeStatusLabel, normalizeSavedViews } from '../services/home-library';
import { PublicProfileHeader, PublicProfileOverview, ProfileOwnerTools } from './PublicProfile';
import { analyze, runtimeFor, exactTime } from '../services/analytics';
import { useFranchiseCatalogue } from './useFranchiseCatalogue';
import { useProfileIdentity } from './useProfileIdentity';
import { ProfileIdentityEditor } from './ProfileIdentityEditor';
import { ProfileBio } from './ProfileBio';
import { ACCENTS } from '../services/profile-identity';
import { PROFILE_STATUSES, profileEntry, profileLibrary, profileMediaId, profileMediaType, profileIsVn, profileProgress } from '../services/profile';
import { IdentityShowcase } from './ProfileShowcases';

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
      <div className="relative w-full max-w-md p-8 space-y-8 bg-black/40 backdrop-blur-xl border border-white/10 rounded-3xl shadow-2xl z-10">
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

export function HomePage({ db, userId, username, showToast }) {
  const { theme, viewMode, setViewMode, setPage } = useContext(ThemeContext);
  const [myList, setMyList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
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
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [savedViews, setSavedViews] = useState(() => {
    try { return normalizeSavedViews(JSON.parse(localStorage.getItem(`anilog_saved_views_${userId}`) || '[]')); } catch { return []; }
  });

  const statusTabs = ["watching", "completed", "planned", "paused", "dropped", "all"];

  useEffect(() => {
    if (!db || !userId) return;
    let isMounted = true;
    const listCollectionRef = collection(db, `artifacts/${appId}/public/data/users/${userId}/animeList`);
    setLoading(true);
    const unsubscribe = onSnapshot(
      listCollectionRef,
      (snapshot) => {
        if (!isMounted) return;
        const list = snapshot.docs.map((doc) => profileEntry({ ...doc.data(), id: doc.id }));
        setMyList(list);
        
        setLoading(false);
      },
      (err) => { 
        console.error(err); 
        if (isMounted) {
            setError("Could not load your anime list."); 
            setLoading(false); 
        }
      }
    );
    return () => { isMounted = false; unsubscribe(); };
  }, [db, userId]);

  useEffect(() => {
    if (!selectedAnimeKitsuId) return;
    const saved = myList.find(item => String(item.kitsuId || item.id) === String(selectedAnimeKitsuId));
    setSelectedAnimeData(saved || { kitsuId: selectedAnimeKitsuId });
    // The dialog hydrates public metadata independently of the saved log.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAnimeKitsuId]);

  const filteredList = useMemo(() => {
    let filtered = profileLibrary(myList, mediaFilter, statusFilter, localQuery, sortBy).items;

    if (collectionFilter === 'favorites') filtered = filtered.filter(item => item.favorite);
    if (collectionFilter === 'priority') filtered = filtered.filter(item => item.priority === 'high');
    if (collectionFilter === 'unrated') filtered = filtered.filter(item => !Number(item.score || 0));
    if (collectionFilter === 'stale') filtered = filtered.filter(item => item.status === 'watching' && (Date.now() - Number(item.updatedAt || 0)) > 14 * 24 * 60 * 60 * 1000);
    if (tagFilter !== 'all') filtered = filtered.filter(item => Array.isArray(item.personalTags) && item.personalTags.includes(tagFilter));

    return filtered;
  }, [myList, statusFilter, sortBy, localQuery, mediaFilter, collectionFilter, tagFilter]);

  const handleQuickIncrement = useCallback(async (anime) => {
    if(!db || !userId) return;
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

  const runBulkUpdate = async (changes) => {
    if (!selectedIds.length) return;
    try {
      const batch = writeBatch(db);
      selectedIds.forEach(id => batch.update(doc(db, `artifacts/${appId}/public/data/users/${userId}/animeList/${id}`), { ...changes, updatedAt: Date.now() }));
      await batch.commit();
      showToast(`Updated ${selectedIds.length} ${selectedIds.length === 1 ? 'title' : 'titles'}.`);
      setSelectedIds([]); setSelectionMode(false);
    } catch (error) { console.error(error); showToast('Bulk update failed. Nothing was changed.', 'error'); }
  };

  const libraryCards = useMemo(() => filteredList.map((anime) => (
                    <div key={anime.id} className="relative">{selectionMode && <button onClick={() => setSelectedIds(current => current.includes(anime.id) ? current.filter(id => id !== anime.id) : [...current, anime.id])} aria-label={"Select " + anime.title} aria-pressed={selectedIds.includes(anime.id)} className={`absolute left-2 top-2 z-30 grid h-7 w-7 place-items-center rounded-md border text-xs font-black shadow-lg ${selectedIds.includes(anime.id) ? 'border-blue-400 bg-blue-500 text-white' : 'border-white/30 bg-black/70 text-transparent'}`}>✓</button>}<AnimeCard
                        key={anime.id}
                        anime={anime}
                        onCardClick={() => selectionMode ? setSelectedIds(current => current.includes(anime.id) ? current.filter(id => id !== anime.id) : [...current, anime.id]) : setSelectedAnimeKitsuId(anime.kitsuId)}
                        onQuickIncrement={anime.status === 'watching' ? () => handleQuickIncrement(anime) : undefined}
                        incrementPending={pendingProgress.includes(String(anime.id))}
                        viewMode={viewMode === 'journal' ? 'list' : viewMode}
                    /></div>
                )), [filteredList, selectionMode, selectedIds, viewMode, handleQuickIncrement, pendingProgress]);

  const gridVariants = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: {
        staggerChildren: 0.05
      }
    }
  };

  const plannedList = myList.filter(a => a.status === 'planned');
  const availableTags = useMemo(() => [...new Set(myList.flatMap(item => Array.isArray(item.personalTags) ? item.personalTags : []))].sort(), [myList]);
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    return hour < 12 ? "Good Morning" : hour < 18 ? "Good Afternoon" : "Good Evening";
  }, []);
  const resumeEntries = useMemo(() => resumeQueue(myList, mediaFilter), [myList, mediaFilter]);
  const heroAnime = resumeEntries.find(entry => String(entry.id) === resumeId) || resumeEntries[0];
  const openActivityTitle = (media: NonNullable<ReturnType<typeof activityTitle>>) => {
    setSelectedAnimeData(myList.find(entry => profileMediaId(entry) === media.kitsuId) || media);
  };
  const statusCounts = useMemo(() => libraryStatusCounts(myList, mediaFilter), [myList, mediaFilter]);
  return (
    <div className="flex flex-col space-y-6">
      <div className="flex justify-between items-end gap-4 pb-4 border-b border-white/5">
        <div className="min-w-0">
          <h2 className="text-2xl sm:text-3xl font-black text-white mb-1">
              {greeting}
          </h2>
          <p className="text-gray-500 text-sm">Welcome back, {username}.</p>
        </div>
        <button type="button" onClick={() => setPage('search')} className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-semibold text-gray-200 hover:bg-white/10"><PlusIcon size={15} />Add title</button>
      </div>

      <div className={`grid gap-4 ${heroAnime && !loading && !error ? 'lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : ''}`}>
        {heroAnime && !loading && !error && <HomeResume entries={resumeEntries} selected={heroAnime} theme={theme} pending={pendingProgress.includes(String(heroAnime.id))} onSelect={setResumeId} onOpen={entry => setSelectedAnimeKitsuId(entry.kitsuId || entry.id)} onIncrement={handleQuickIncrement} />}
        {db && userId && <HomeActivity key={userId} db={db} appId={appId} userId={userId} accentText={theme.accentText} onOpen={() => setPage('social')} onSelectTitle={openActivityTitle} />}
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 overflow-x-auto no-scrollbar gap-2 p-2 -mx-2">
                {statusTabs.map((status) => (
                <motion.button whileTap={{ scale: 0.95 }} key={status} aria-pressed={statusFilter === status} aria-label={`${homeStatusLabel(status, mediaFilter)}: ${loading ? 'loading' : statusCounts[status]} titles`} onClick={() => { setStatusFilter(status); setSelectedIds([]); }} className={`px-6 py-2.5 capitalize font-bold rounded-full text-sm transition-all whitespace-nowrap ${statusFilter === status ? "bg-white text-black shadow-lg scale-105" : "bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white border border-white/5"}`}>
                    {homeStatusLabel(status, mediaFilter)}<span className="home-status-count">{loading ? '--' : statusCounts[status]}</span>
                </motion.button>
                ))}
            </div>
            {/* The Oracle Trigger */}
            <motion.button 
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => {
                    if (plannedList.length < 2) {
                        showToast("Add more 'Planned' anime first!", "error");
                        return;
                    }
                    setShowDecider(true);
                }}
                aria-label="Decide what to watch"
                className={`shrink-0 p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white shadow-lg`}
                title="Decide what to watch"
            >
                <DiceIcon />
            </motion.button>
        </div>

        {/* Media Filter Segmented Control */}
        <div className="home-library-toolbar">
        <div className="flex gap-2 p-1 bg-white/5 border border-white/10 rounded-xl w-fit">
            {[
                { id: 'all', label: 'All' },
                { id: 'anime', label: 'Anime' },
                { id: 'manga', label: 'Manga' },
                    { id: 'vn', label: 'Visual Novels' }
            ].map(tab => (
                <button
                    key={tab.id}
                    aria-pressed={mediaFilter === tab.id}
                    onClick={() => { setMediaFilter(tab.id); setSelectedIds([]); }}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${mediaFilter === tab.id ? 'bg-white text-black shadow' : 'text-gray-400 hover:text-white'}`}
                >
                    {tab.label}
                </button>
            ))}
        </div>

            <div className="relative min-w-[160px] flex-grow group">
                 <input 
                    type="text" 
                    aria-label="Search library"
                    value={localQuery} 
                    onChange={(e) => setLocalQuery(e.target.value)}
                    placeholder={`Search ${homeStatusLabel(statusFilter, mediaFilter).toLowerCase()}...`}
                    className={`w-full pl-10 pr-10 py-3 bg-white/5 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500 transition-all backdrop-blur-sm focus:${theme.accentBorder.replace('border-', 'ring-')}`}
                 />
                 <div className={`absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 group-focus-within:${theme.accentText}`}><SearchIcon /></div>
                 {localQuery && (
                    <button aria-label="Clear search" title="Clear search" onClick={() => setLocalQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white p-1">
                        <CloseIcon />
                    </button>
                 )}
            </div>
            
            <div className="flex bg-white/5 border border-white/10 rounded-xl p-1 gap-1 backdrop-blur-sm">
                {[
                    { id: 'grid', label: 'Grid', Icon: ViewGridIcon },
                    { id: 'list', label: 'List', Icon: ViewListIcon },
                    { id: 'journal', label: 'Journal', Icon: CommentIcon }
                ].map(({ id, label, Icon }) => (
                    <button key={id} onClick={() => setViewMode(id)} title={label} aria-label={label} aria-pressed={viewMode === id}
                        className={`px-2 py-1 rounded-lg transition-colors ${viewMode === id ? "bg-white/10 text-white" : "text-gray-500 hover:text-white"}`}>
                        <Icon className="h-4 w-4" />
                    </button>
                ))}
                <div className="w-px bg-white/10 mx-1"></div>
                {[
                    { id: 'updated', label: 'New' },
                    { id: 'score', label: 'Top' },
                    { id: 'title', label: 'A-Z' }
                ].map(opt => (
                    <button 
                        key={opt.id}
                        aria-pressed={sortBy === opt.id}
                        onClick={() => setSortBy(opt.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${sortBy === opt.id ? 'bg-white/10 text-white' : 'text-gray-500 hover:text-gray-300'}`}
                    >
                        {opt.label}
                    </button>
                ))}
            </div>
        <details className="max-w-full rounded-xl border border-white/10 bg-white/[0.03] open:w-full">
          <summary className="cursor-pointer px-3 py-2 text-xs font-bold text-gray-400 hover:text-white">
            Library Tools{collectionFilter !== 'all' || tagFilter !== 'all' || selectionMode ? ' · Active' : ''}
          </summary>
          <div className="space-y-3 border-t border-white/5 p-3">
        {savedViews.length > 0 && <div className="flex flex-wrap items-center gap-2"><span className="mr-1 text-[10px] font-black uppercase tracking-wider text-gray-600">Saved views</span>{savedViews.map(view => <span key={view.id} className="inline-flex overflow-hidden rounded-lg border border-white/10 bg-white/[0.03]"><button onClick={() => applySavedView(view)} className="px-3 py-2 text-xs font-bold capitalize text-gray-300 hover:bg-white/5 hover:text-white">{view.name}</button><button aria-label={`Remove saved view ${view.name}`} title={`Remove saved view ${view.name}`} onClick={() => setSavedViews(current => current.filter(item => item.id !== view.id))} className="border-l border-white/10 px-2 text-gray-600 hover:text-red-400"><CloseIcon size={13} /></button></span>)}</div>}

            <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-2 rounded-xl border border-white/10 bg-white/5 p-1">
            {[{ id: 'all', label: 'Everything' }, { id: 'favorites', label: 'Favorites' }, { id: 'priority', label: 'Priority' }, { id: 'unrated', label: 'Unrated' }, { id: 'stale', label: 'Stale 14d' }].map(tab => (
                <button key={tab.id} aria-pressed={collectionFilter === tab.id} onClick={() => setCollectionFilter(tab.id)} className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${collectionFilter === tab.id ? 'bg-pink-500/20 text-pink-300' : 'text-gray-500 hover:text-white'}`}>{tab.label}</button>
            ))}
        </div>
        {availableTags.length > 0 && <select aria-label="Filter library by tag" value={tagFilter} onChange={event => setTagFilter(event.target.value)} className="rounded-xl border border-white/10 bg-[#0b0b0d] px-3 py-2 text-xs font-bold text-gray-300"><option value="all">All tags</option>{availableTags.map(tag => <option key={tag} value={tag}>#{tag}</option>)}</select>}
        <span className="ml-auto text-xs font-semibold text-gray-600">{filteredList.length} {filteredList.length === 1 ? 'title' : 'titles'}</span>
        {(mediaFilter !== 'all' || collectionFilter !== 'all' || tagFilter !== 'all' || localQuery) && (
          <button onClick={() => { setMediaFilter('all'); setCollectionFilter('all'); setTagFilter('all'); setLocalQuery(''); }} className="rounded-lg px-2 py-1 text-xs font-semibold text-gray-500 transition-colors hover:bg-white/5 hover:text-white">Clear filters</button>
        )}
        <button onClick={saveCurrentView} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs font-semibold text-gray-500 hover:bg-white/5 hover:text-white">Save view</button>
        <button onClick={() => { setSelectionMode(value => !value); setSelectedIds([]); }} className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${selectionMode ? 'border-blue-500/40 bg-blue-500/10 text-blue-300' : 'border-white/10 text-gray-500 hover:bg-white/5 hover:text-white'}`}>{selectionMode ? 'Cancel select' : 'Select multiple'}</button>
        </div>

        {selectionMode && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-500/20 bg-blue-500/[0.06] p-3"><span className="mr-auto text-xs font-bold text-blue-200">{selectedIds.length} selected</span><button disabled={!selectedIds.length} onClick={() => runBulkUpdate({ status: 'watching' })} className="rounded-lg bg-white/5 px-3 py-2 text-xs font-bold text-gray-300 disabled:opacity-30">Watching</button><button disabled={!selectedIds.length} onClick={() => runBulkUpdate({ status: 'completed', completedAt: new Date().toISOString().slice(0, 10) })} className="rounded-lg bg-white/5 px-3 py-2 text-xs font-bold text-gray-300 disabled:opacity-30">Completed</button><button disabled={!selectedIds.length} onClick={() => runBulkUpdate({ status: 'planned' })} className="rounded-lg bg-white/5 px-3 py-2 text-xs font-bold text-gray-300 disabled:opacity-30">Planned</button><button disabled={!selectedIds.length} onClick={() => runBulkUpdate({ favorite: true })} className="rounded-lg bg-pink-500/15 px-3 py-2 text-xs font-bold text-pink-300 disabled:opacity-30">Favorite</button></div>}


          </div>
        </details>
        </div>
      </div>

      <div className="home-results-bar" aria-live="polite"><span>{loading ? 'Loading library...' : `${filteredList.length} ${filteredList.length === 1 ? 'title' : 'titles'}`}<span className="ml-2 text-gray-600">{homeStatusLabel(statusFilter, mediaFilter)}</span></span>
        {collectionFilter !== 'all' && <button type="button" className="home-filter-chip" title="Clear collection filter" onClick={() => setCollectionFilter('all')}>{collectionFilter}<CloseIcon size={12} /></button>}
        {tagFilter !== 'all' && <button type="button" className="home-filter-chip" title="Clear tag filter" onClick={() => setTagFilter('all')}>#{tagFilter}<CloseIcon size={12} /></button>}
      </div>

      {viewMode === 'journal' && !selectionMode && !loading && !error ? <JournalView list={filteredList} /> : (
      <LayoutGroup>
        <AnimatePresence mode="popLayout">
            <LibraryGrid
                key={`${statusFilter}-${viewMode}`}
                variants={gridVariants}
                className={viewMode === 'grid' ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-6" : "flex flex-col gap-3"}
            >
                {loading && Array.from({ length: 10 }).map((_, index) => <AnimeCardSkeleton key={index} />)}
                {error && <p className="text-red-400 col-span-full text-center py-8 bg-red-900/20 rounded-xl border border-red-900/50">{error}</p>}
                
                {!loading && !error && filteredList.length === 0 && (
                    <motion.div initial={{opacity: 0}} animate={{opacity: 1}} className="col-span-full flex flex-col items-center justify-center py-20 text-gray-600">
                        <div className="text-7xl mb-4 opacity-50 grayscale">📺</div>
                        <p className="text-lg font-medium">{localQuery || mediaFilter !== 'all' || collectionFilter !== 'all' || tagFilter !== 'all' ? 'Nothing matches these filters.' : statusFilter === 'all' ? 'Your library is empty.' : `No ${homeStatusLabel(statusFilter, mediaFilter).toLowerCase()} titles.`}</p>
                        {(localQuery || mediaFilter !== 'all' || collectionFilter !== 'all' || tagFilter !== 'all') && <button onClick={() => { setMediaFilter('all'); setCollectionFilter('all'); setTagFilter('all'); setLocalQuery(''); }} className="mt-3 rounded-lg bg-white/5 px-3 py-2 text-xs font-bold text-gray-300 transition-colors hover:bg-white/10 hover:text-white">Clear filters</button>}
                    </motion.div>
                )}
                {!loading && !error && libraryCards}
            </LibraryGrid>
        </AnimatePresence>
      </LayoutGroup>
      )}

      {selectedAnimeData && (
        <AnimeDetailsModal 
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
            onClose={() => setShowDecider(false)} 
            onSelect={(anime) => {
                setShowDecider(false);
                setSelectedAnimeKitsuId(anime.kitsuId);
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

function VnCatalogue({ onSelect }) {
    return <VnDiscovery onSelect={onSelect} renderSkeleton={() => <AnimeCardSkeleton />}
        renderTile={(novel, open) => <AnimeCard anime={novel} onCardClick={open} catalogueMeta={vnCatalogueMeta(novel)} />} />;
}

const searchTypes = [['all', 'All titles'], ['anime', 'Anime'], ['manga', 'Manga'], ['vn', 'Visual novels']] as const;
const mediaNames = { anime: 'Anime', manga: 'Manga', vn: 'Visual novel' };
const catalogueTitle = (item: Awaited<ReturnType<typeof searchAniListTitles>>[number]) => ({
    ...item.attributes, id: item.id, kitsuId: item.id, mediaType: item.mediaType,
});
type CatalogueSearchTitle = ReturnType<typeof catalogueTitle> | Awaited<ReturnType<typeof browseVns>>['items'][number];

export function SearchPage({ db, userId, username, onConfetti = undefined, onSignIn = undefined, onDismissSharedTitle = undefined, readOnly = false }) {
    const [query, setQuery] = useState('');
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
    const [browseStarted, setBrowseStarted] = useState(linkedTitle === null);
    const input = useRef<HTMLInputElement>(null);
    const { theme } = useContext(ThemeContext);
    const term = query.trim();
    const ready = term.length >= 2;
    const key = JSON.stringify([term, searchAttempt]);
    const current = ready && result?.key === key ? result : null;
    const counts = { all: current?.titles.length || 0, anime: 0, manga: 0, vn: 0 };
    for (const title of current?.titles || []) counts[title.mediaType]++;
    const visible = (current?.titles || []).filter(title => filter === 'all' || title.mediaType === filter);

    useEffect(() => {
        if (linkedTitle === null) setBrowseStarted(true);
    }, [linkedTitle]);

    useEffect(() => {
        if (!ready) return;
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
                titles: rankTitles(term, settled.flatMap(item => item.status === 'fulfilled' ? item.value : [])).map(match => match.title),
                failures: settled.flatMap((item, index) => item.status === 'rejected' ? [requests[index][0]] : []),
            });
        }, 350);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [key, ready, term]);

    function search(value: string) {
        setQuery(value);
        setFilter('all');
    }
    function closeLinkedTitle() {
        const next = new URLSearchParams(params);
        next.delete('title');
        if (sharedTitleId(linkedTitle)) onDismissSharedTitle?.();
        setParams(next, { replace: true });
    }
    function openResult(media) {
        setSelected(media);
        const next = [term, ...recentSearches.filter(value => value.toLowerCase() !== term.toLowerCase())].slice(0, 5);
        setRecentSearches(next);
        try { localStorage.setItem('anilog_recent_title_search', JSON.stringify(next)); } catch { /* Search still works without local storage. */ }
    }

    return <div className="min-w-0 space-y-5">
        <header className="space-y-4">
            <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">Discover</h1>
            <div className="relative">
                <SearchIcon aria-hidden="true" className={`pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 ${theme.accentText}`} />
                <input ref={input} type="search" aria-label="Search titles" maxLength={100} value={query} onChange={event => search(event.target.value)}
                    placeholder="Search anime, manga, and visual novels…"
                    className="block min-h-12 w-full min-w-0 rounded-xl border border-white/15 bg-white/5 py-2 pl-11 pr-14 text-white placeholder:text-gray-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/70 [&::-webkit-search-cancel-button]:appearance-none" />
                {query && <button type="button" aria-label="Clear search" onClick={() => { search(''); input.current?.focus(); }} className="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-gray-400 hover:bg-white/10 hover:text-white"><CloseIcon size={17} aria-hidden="true" /></button>}
            </div>
        </header>
        {!ready && term && <p className="text-sm text-gray-400">Enter at least 2 characters.</p>}
        {!term && !linkedTitle && recentSearches.length > 0 && <details className="rounded-xl border border-white/10 bg-white/[0.035] px-4">
            <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-gray-300">Recent searches</summary>
            <div className="flex flex-wrap items-center gap-2 pb-3">
                {recentSearches.map(value => <button key={value} type="button" onClick={() => search(value)} className="min-h-11 max-w-full rounded-lg bg-white/5 px-3 text-sm text-gray-200 [overflow-wrap:anywhere] hover:bg-white/10">{value}</button>)}
                <button type="button" className="min-h-11 px-2 text-xs text-gray-300 hover:text-white" onClick={() => {
                    setRecentSearches([]);
                    try { localStorage.removeItem('anilog_recent_title_search'); } catch { /* Storage may be disabled. */ }
                }}>Clear recent searches</button>
            </div>
        </details>}
        {(browseStarted || linkedTitle === null) && <div hidden={Boolean(term || linkedTitle)}>
            <DiscoveryPage db={db} userId={userId} readOnly={readOnly} onSelect={setSelected} />
        </div>}
        {ready && !current && <p role="status" className="py-10 text-sm text-gray-400">Searching anime, manga, and visual novels…</p>}
        {current && <div role="group" aria-label="Filter search results" className="flex w-fit max-w-full flex-wrap gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
            {searchTypes.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id}
                onClick={() => setFilter(id)} className={`min-h-11 rounded-lg px-3 text-xs font-bold transition-colors sm:px-4 ${filter === id ? 'bg-white text-black' : 'text-gray-300 hover:bg-white/10 hover:text-white'}`}>
                {label} <span className="ml-1 tabular-nums opacity-60">{counts[id]}</span>
            </button>)}
        </div>}
        {current?.failures.length > 0 && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-rose-500/25 p-3 text-sm text-rose-200">
            <span>Could not search {current.failures.join(', ').toLowerCase()}.</span>
            <button type="button" onClick={() => setSearchAttempt(value => value + 1)} className="min-h-10 rounded-lg bg-white/10 px-3 font-semibold text-white">Retry</button>
        </div>}
        {current && !visible.length && (!current.failures.length || current.titles.length > 0) &&
            <p role="status" className="break-words py-10 text-gray-400">{filter === 'all' ? 'No' : `No ${searchTypes.find(([id]) => id === filter)[1].toLowerCase()}`} results for “{term}”.</p>}
        {visible.length > 0 && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {visible.map(media => {
                const rating = 'averageRating' in media ? Number(media.averageRating) : 0;
                const meta = media.mediaType === 'vn' ? vnCatalogueMeta(media) : {
                    communityScore: rating > 0 ? `${(rating / 10).toFixed(1)}/10` : '',
                };
                return <div key={media.id} className="min-w-0">
                    <AnimeCard anime={media} onCardClick={() => openResult(media)} catalogueMeta={{ ...meta, mediaLabel: filter === 'all' ? mediaNames[media.mediaType] : undefined }} />
                    {filter === 'all' && <p className="mt-1"><ActivityMediaBadge mediaId={media.id} /></p>}
                </div>;
            })}
        </div>}
        {linkedTitle !== null ? <SharedTitlePopup key={linkedTitle} id={sharedTitleId(linkedTitle)} onClose={closeLinkedTitle}
            {...{ db, userId, username, onConfetti, onSignIn, readOnly }} /> :
            selected && <AnimeDetailsModal key={selected.kitsuId || selected.id} anime={selected} db={db} userId={userId} ownerId={userId} username={username}
                onClose={() => setSelected(null)} onComplete={onConfetti} onSignIn={onSignIn} readOnly={readOnly} />}
    </div>;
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

    if (media) return <AnimeDetailsModal anime={media} preloaded db={db} userId={userId} ownerId={userId} username={username}
        readOnly={readOnly} onSignIn={onSignIn} onComplete={onConfetti} onClose={onClose} />;

    return <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-4 text-sm">
        <p role="status" className="min-w-0 flex-1 text-gray-300">{!id ? 'This title link is invalid.' : failed ? 'This title could not be loaded.' : 'Opening shared title…'}</p>
        {failed && <button type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1); }} className="min-h-10 rounded-lg bg-white/10 px-3 font-semibold text-white">Retry</button>}
        <button type="button" onClick={onClose} className="min-h-10 rounded-lg border border-white/10 px-3 font-semibold text-white">Dismiss</button>
    </div>;
}

const recentInteractionLimit = 50;
const reviewScores = Array.from({ length: 20 }, (_, index) => 10 - index / 2);

function compareInteractionTime(a: QueryDocumentSnapshot, b: QueryDocumentSnapshot) {
    const timeA = a.get('timestamp'), timeB = b.get('timestamp');
    return (timeA?.seconds ?? 0) - (timeB?.seconds ?? 0)
        || (timeA?.nanoseconds ?? 0) - (timeB?.nanoseconds ?? 0)
        || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function SocialActions({ db, activityId, userId, username, readOnly, initiallyOpen = false }) {
    const [interactions, setInteractions] = useState<QueryDocumentSnapshot[]>([]);
    const [inView, setInView] = useState(false);
    const [showComments, setShowComments] = useState(initiallyOpen);
    const [loaded, setLoaded] = useState(false);
    const [replyError, setReplyError] = useState(false);
    const [olderReplies, setOlderReplies] = useState<QueryDocumentSnapshot[]>([]);
    const [olderStatus, setOlderStatus] = useState<'idle' | 'loading' | 'empty-page' | 'end' | 'error'>('idle');
    const olderCursor = useRef<QueryDocumentSnapshot | null>(null);
    const olderRequest = useRef<AbortController | null>(null);
    const lastLivePage = useRef<QueryDocumentSnapshot[]>([]);
    const repliesOpen = useRef(initiallyOpen);
    const [actionError, setActionError] = useState('');
    const [draft, setDraft] = useState('');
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
    }, [db, activityId, interactionPath, listen, resetOlderReplies]);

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
    const capped = interactions.length === recentInteractionLimit;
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
        const text = draft.trim().slice(0, 500);
        if (readOnly || !userId || !db || saving.current || (type === 'comment' && !text)) return;
        saving.current = true;
        setPending(type);
        setActionError('');
        try {
            await saveActivityInteraction(db, appId, activityId, userId, username, type, text);
            if (type === 'comment') setDraft('');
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
        {showComments && <div className="mt-2 space-y-2 rounded-lg border border-white/5 bg-black/20 p-3">
            {replyError && <p role="alert" className="text-xs text-gray-400">Replies could not be loaded.</p>}
            {!replyError && !loaded && <p role="status" className="text-xs text-gray-400">Loading replies…</p>}
            {loaded && capped && olderStatus !== 'end' && <button type="button" disabled={olderStatus === 'loading'} onClick={loadOlderReplies} className="min-h-9 rounded px-2 text-xs font-semibold text-white/80 hover:bg-white/10 disabled:opacity-60">{olderStatus === 'loading' ? 'Loading older replies…' : 'Load older replies'}</button>}
            {olderStatus === 'error' && <p role="alert" className="text-xs text-rose-200">Older replies could not be loaded. Try again.</p>}
            {olderStatus === 'empty-page' && <p role="status" className="text-xs text-gray-400">No replies in that batch. You can keep loading older replies.</p>}
            {loaded && !comments.length && <p className="text-xs text-gray-400">{capped && olderStatus !== 'end' ? 'No recent replies.' : 'No replies yet.'}</p>}
            {comments.map(comment => <p key={comment.id} className="break-words text-xs text-gray-400"><b className="text-gray-200">{comment.data().username}</b> {comment.data().text}</p>)}
            {!readOnly && <form className="flex gap-2" onSubmit={event => { event.preventDefault(); interact('comment'); }}>
                <input value={draft} onChange={event => setDraft(event.target.value)} disabled={pending === 'comment'} maxLength={500} aria-label="Write a reply" placeholder="Write a reply…" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-white" />
                <button type="submit" disabled={!draft.trim() || pending !== null} className="rounded-lg bg-blue-600 px-3 text-xs font-bold text-white disabled:opacity-40">{pending === 'comment' ? 'Sending…' : 'Send'}</button>
            </form>}
        </div>}
    </div>;
}

export function SocialPage({ db, userId, username, showToast, openUserProfile, readOnly = false }) {
    const [feed, setFeed] = useState([]);
    const [searchParams, setSearchParams] = useSearchParams();
    const requestedActivity = searchParams.get('activity') || '';
    const activityId = /^[^/]{1,128}$/.test(requestedActivity) ? requestedActivity : '';
    const [focusedActivity, setFocusedActivity] = useState<{ id: string; item: any } | null>(null);
    const [selectedTitle, setSelectedTitle] = useState<ReturnType<typeof activityTitle>>(null);
    const [users, setUsers] = useState([]);
    const [friends, setFriends] = useState([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [peopleStatus, setPeopleStatus] = useState('idle');
    const [view, setView] = useState("feed");
    const [composerType, setComposerType] = useState("post");
    const [postText, setPostText] = useState("");
    const [reviewTitle, setReviewTitle] = useState("");
    const [reviewLibrary, setReviewLibrary] = useState([]);
    const [spoiler, setSpoiler] = useState(false);
    const [reviewScore, setReviewScore] = useState(0);
    const [posting, setPosting] = useState(false);
    const { theme } = useContext(ThemeContext);

    const [feedStatus, setFeedStatus] = useState('loading');
    const authorKey = JSON.stringify(followedIds([userId, ...friends]).sort());
    useEffect(() => {
        if (!db || !userId || readOnly || view !== 'feed' || activityId) return;
        setFeed([]); setFeedStatus('loading');
        return subscribeCommunityActivity(db, appId, userId, JSON.parse(authorKey), 40, items => {
            setFeed(items); setFeedStatus('ready');
        }, () => setFeedStatus('error'));
    }, [db, userId, readOnly, view, authorKey, activityId]);

    useEffect(() => {
        if (!db || !userId || readOnly || !activityId) return;
        setFocusedActivity(null);
        setView('feed');
        const ref = doc(db, `artifacts/${appId}/public/data/activity/${activityId}`);
        return onSnapshot(ref, { includeMetadataChanges: true }, snapshot => {
            setFocusedActivity(snapshot.metadata.fromCache ? null : { id: activityId, item: snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } : null });
        }, () => setFocusedActivity({ id: activityId, item: null }));
    }, [db, userId, readOnly, activityId]);

    useEffect(() => {
        if (!db || !userId || readOnly) return;
        const unsubscribe = onSnapshot(doc(db, `artifacts/${appId}/public/data/users/${userId}`), snapshot => {
            setFriends(followingPeople(snapshot.data()));
        });
        return () => unsubscribe();
    }, [db, userId, readOnly]);

    useEffect(() => {
        if (!db || !userId || readOnly || view !== 'feed' || composerType !== 'review') return;
        let active = true;
        getDocs(collection(db, `artifacts/${appId}/public/data/users/${userId}/animeList`))
            .then(snapshot => { if (active) setReviewLibrary(snapshot.docs.map(entry => ({ id: entry.id, ...entry.data() })).sort((a: any, b: any) => String(a.title || '').localeCompare(String(b.title || '')))); })
            .catch(() => { if (active) showToast('Could not load your review library.', 'error'); });
        return () => { active = false; };
    }, [db, readOnly, userId, composerType, view, showToast]);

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
        if (!db || !userId || !postText.trim() || posting) return;
        const linkedMedia = composerType === 'review' ? reviewLibrary.find(item => String(item.kitsuId || item.id) === reviewTitle) : null;
        const linkedMediaId = linkedMedia ? mediaFollowingId(linkedMedia) : '';
        if (composerType === 'review' && !linkedMediaId) { showToast('Choose a title from your library.', 'error'); return; }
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
            setPostText(''); setReviewTitle(''); setReviewScore(0); setSpoiler(false);
            showToast(composerType === 'review' ? 'Review published!' : 'Post published!', 'success');
        } catch (error) { console.error(error); showToast('Could not publish.', 'error'); }
        setPosting(false);
    };

    const people = (view === 'friends' ? friends : users).flatMap(person => {
        const uid = typeof person === 'string' ? person : person?.uid;
        return uid ? [{ uid, username: person?.username || 'AniLog member' }] : [];
    });
    const focusedItem = focusedActivity?.id === activityId ? focusedActivity.item : null;
    const visibleFeed = activityId ? (focusedItem ? [focusedItem] : []) : feed;
    const portraits = useCommunityPortraits(db, appId, view === 'feed' ? visibleFeed.map(item => item.userId) : people.map(person => person.uid));

    return (
        <div className="space-y-6 max-w-4xl mx-auto">
            <h1 className="text-3xl font-bold">Community</h1>
            <nav aria-label="Community views" className="flex flex-wrap gap-2 border-b border-white/10">
                {[['feed', 'Activity'], ...(!readOnly ? [['friends', 'Following']] : []), ['search', 'Find people']].map(([id, label]) => <button type="button" key={id} aria-pressed={view === id} onClick={() => { if (activityId) setSearchParams({}, { replace: true }); setView(id); }} className={`border-b-2 px-3 py-3 text-sm font-semibold ${view === id ? 'border-white text-white' : 'border-transparent text-gray-400 hover:text-white'}`}>{label}{id === 'friends' && <span className="ml-2 text-xs opacity-60">{friends.length}</span>}</button>)}
            </nav>

            {view === 'feed' && (
                <div className="space-y-4">
                    {activityId && <button type="button" onClick={() => setSearchParams({}, { replace: true })} className={`rounded-md px-2 py-1 text-sm font-semibold hover:underline ${theme.accentText}`}>Back to activity feed</button>}
                    {!readOnly && !activityId && <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-md">
                        <p className="mb-3 text-xs text-gray-400">Followers can see new tracking updates, posts, and reviews. Personal notes are private.</p>
                        <div className="mb-4 flex gap-2">{[{ id: 'post', label: 'Post' }, { id: 'review', label: 'Micro-review' }].map(option => <button key={option.id} onClick={() => setComposerType(option.id)} className={`rounded-xl px-4 py-2 text-xs font-black ${composerType === option.id ? 'bg-white text-black' : 'bg-white/5 text-gray-500'}`}>{option.label}</button>)}</div>
                        {composerType === 'review' && <div className="mb-3 grid gap-3 sm:grid-cols-[1fr_auto]"><select value={reviewTitle} onChange={event => setReviewTitle(event.target.value)} className="min-w-0 rounded-xl border border-white/10 bg-[#0b0b0d] px-4 py-3 text-sm text-white"><option value="">Choose from your library…</option>{reviewLibrary.map(item => <option key={item.id} value={String(item.kitsuId || item.id)}>{item.mediaType === 'vn' ? 'VN · ' : item.mediaType === 'manga' ? 'Manga · ' : ''}{item.title}</option>)}</select><select value={reviewScore} onChange={event => setReviewScore(Number(event.target.value))} className="rounded-xl border border-white/10 bg-[#0b0b0d] px-4 py-3 text-sm text-white"><option value="0">No score</option>{reviewScores.map(value => <option key={value} value={value}>{value}/10</option>)}</select></div>}
                        <textarea value={postText} onChange={event => setPostText(event.target.value)} maxLength={composerType === 'review' ? 1000 : 500} placeholder={composerType === 'review' ? 'Your spoiler-free quick take…' : 'Share what you are watching or thinking…'} className="h-24 w-full resize-none rounded-xl border border-white/10 bg-black/30 p-4 text-sm text-white placeholder-gray-600" />
                        <div className="mt-3 flex items-center gap-3"><label className="flex items-center gap-2 text-[10px] font-bold text-gray-500"><input type="checkbox" checked={spoiler} onChange={event => setSpoiler(event.target.checked)} className="accent-red-500" /> Contains spoilers</label><span className="ml-auto text-[10px] text-gray-600">{postText.length}/{composerType === 'review' ? 1000 : 500}</span><button onClick={publishPost} disabled={!postText.trim() || posting || (composerType === 'review' && !reviewTitle)} className={`rounded-xl px-5 py-2 text-xs font-black text-white disabled:opacity-40 ${theme.button}`}>{posting ? 'Publishing…' : 'Publish'}</button></div>
                    </div>}
                    {visibleFeed.map(item => {
                        const media = activityTitle(item);
                        const openTitle = media ? () => setSelectedTitle(media) : undefined;
                        return (
                            <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                key={activityId ? `focused-${item.id}` : item.id}
                                className="bg-white/[0.035] border border-white/10 p-4 rounded-lg flex gap-3 items-start hover:bg-white/5 transition-colors group"
                            >
                                <CommunityAvatar name={item.username} portrait={portraits[item.userId]} />
                                <div className="min-w-0 flex-grow break-words">
                                    <p className="text-gray-300 text-sm leading-relaxed">
                                        <button type="button" className="font-semibold text-white hover:underline" onClick={() => openUserProfile({ uid: item.userId, username: item.username })}>{item.username || 'AniLog member'}</button>{' '}
                                        <span className="opacity-60 mr-1">{item.context}</span>{' '}
                                        <ActivityMediaBadge mediaId={media?.kitsuId} />
                                        {openTitle && item.animeTitle ? (
                                            <button type="button" aria-haspopup="dialog" onClick={openTitle} className={`max-w-full rounded-sm break-words text-left font-bold hover:underline focus-visible:outline focus-visible:outline-2 ${theme.accentText}`}>{item.animeTitle}</button>
                                        ) : <span className={`font-bold ${theme.accentText}`}>{item.animeTitle}</span>}
                                    </p>
                                    {item.noteContent && !item.spoiler && (
                                        <div className="mt-2 bg-black/40 border-l-2 border-white/20 p-2 rounded text-xs text-gray-400 italic">
                                            "{item.noteContent}"
                                        </div>
                                    )}
                                    {item.noteContent && item.spoiler && <details className="mt-2 rounded-lg border border-red-500/15 bg-red-500/[0.04] p-2 text-xs text-gray-400"><summary className="cursor-pointer font-bold text-red-300">Spoiler — click to reveal</summary><p className="mt-2 italic">“{item.noteContent}”</p></details>}
                                    <ActivityTime timestamp={item.timestamp} />
                                    <SocialActions db={db} activityId={item.id} userId={userId} username={username} readOnly={readOnly} initiallyOpen={Boolean(activityId)} />
                                    {item.progressUpdates && <details className="mt-2 text-xs text-gray-400">
                                        <summary className="cursor-pointer hover:text-white">{item.progressKind === 'reading' ? 'Individual reading updates' : item.progressKind === 'chapter' ? 'Individual chapter updates' : 'Individual episode activity'}</summary>
                                        {item.progressUpdates.slice(1).map(update => <div key={update.id} className="mt-2 border-l border-white/10 pl-3">
                                            <p>{item.progressKind === 'reading' ? `${update.value}% read` : item.progressKind === 'chapter' ? (update.start < update.value ? `Chapters ${update.start}–${update.value}` : `Chapter ${update.value}`) : `Episode ${update.value}`}</p>
                                            <SocialActions db={db} activityId={update.id} userId={userId} username={username} readOnly={readOnly} />
                                        </div>)}
                                    </details>}
                                </div>
                                {item.animeImageUrl && (openTitle ? (
                                    <button type="button" onClick={openTitle} aria-haspopup="dialog" aria-label={`Open details for ${item.animeTitle || 'this title'}`} className="shrink-0 rounded-lg">
                                        <img src={item.animeImageUrl} className="h-14 w-10 rounded-lg border border-white/10 object-cover transition-transform hover:scale-105" loading="lazy" decoding="async" alt="" referrerPolicy="no-referrer" />
                                    </button>
                                ) : <img src={item.animeImageUrl} className="h-14 w-10 shrink-0 rounded-lg border border-white/10 object-cover" loading="lazy" decoding="async" alt="" referrerPolicy="no-referrer" />)}
                            </motion.div>
                        );
                    })}
                    {(activityId ? focusedActivity?.id !== activityId : feedStatus === 'loading') && <p role="status" className="py-8 text-sm text-gray-400">Loading activity…</p>}
                    {(activityId ? focusedActivity?.id === activityId && !focusedItem : feedStatus === 'error') && <p role="alert" className="py-8 text-sm text-gray-400">Activity could not be loaded.</p>}
                    {!activityId && feedStatus === 'ready' && !feed.length && <div className="text-center py-20 text-gray-500 font-medium">No recent activity from you or the people you follow.</div>}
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

            {selectedTitle && <AnimeDetailsModal key={selectedTitle.kitsuId} anime={selectedTitle} db={db} userId={userId} ownerId={userId} username={username} readOnly={readOnly} onClose={() => setSelectedTitle(null)} />}
        </div>
    )
}

function AnimeDetailsModal({ anime, onClose, db, userId, ownerId, username, onComplete = undefined, readOnly = false, hideFollowing = false, sharedProgress = undefined, preloaded = false, onSignIn = undefined }) {
    const { theme } = useContext(ThemeContext);
    const savingRef = useRef(false);
    const [status, setStatus] = useState("watching");
    const [episodes, setEpisodes] = useState(0);
    const [score, setScore] = useState(0);
    const [hoverScore, setHoverScore] = useState(null);
    const [notes, setNotes] = useState("");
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
    
    // Voice Actor Feature
    const [selectedCharacter, setSelectedCharacter] = useState(null);

    const requestClose = useCallback(() => {
        if (journalDirty) setDiscardJournal(current => !current);
        else onClose();
    }, [journalDirty, onClose]);
    const dialogRef = useDialogFocus(requestClose, loading);
    const title = anime.title || anime.canonicalTitle || hydratedMedia?.attributes?.canonicalTitle || anime.attributes?.canonicalTitle;
    const poster = hydratedMedia?.attributes?.posterImage?.original || hydratedMedia?.attributes?.posterImage?.large || anime.imageUrl ||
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
    const details = hydratedMedia?.attributes || anime.attributes || anime;
    const relatedMedia = details.relations || [];
    const recommendations = details.recommendations || [];
    const anilistCharacters = details.characters || [];
    const kitsuId = anime.kitsuId || anime.id || anime.attributes?.kitsuId || anime.attributes?.id;
    const mediaType = profileMediaType(anime);
    const isVn = mediaType === 'vn', isManga = mediaType === 'manga';
    const reading = mediaType !== 'anime';
    const totalEps = isManga
        ? Number(hydratedMedia?.attributes?.chapterCount ?? anime.chapterCount ?? anime.attributes?.chapterCount ?? anime.totalEpisodes) || 0
        : Number(hydratedMedia?.attributes?.episodeCount) > 0 ? Number(hydratedMedia.attributes.episodeCount) : anime.totalEpisodes || anime.episodeCount || anime.attributes?.episodeCount || 0;
    const chapterLimit = Number(totalEps) || Number.MAX_SAFE_INTEGER;
    const streamingLinks = isManga ? [] : [...(details.streamingEpisodes || []), ...(details.externalLinks || []).filter(link => link.type === 'STREAMING')];
    const synopsisText = details.synopsis || anime.synopsis || anime.attributes?.synopsis;
    const synopsis = isVn ? vnSynopsis(synopsisText) : synopsisText;
    const isAniList = anime.provider === 'anilist' || anime.attributes?.provider === 'anilist' || /^(?:anilist|manga):/.test(String(kitsuId));
    const isKitsu = !reading && !isAniList;
    const resolvedRuntime = runtimeFor({ ...anime, totalEpisodes: totalEps, durationMinutes: Number(details.episodeLength || anime.durationMinutes || 0), showType: details.showType || anime.showType });
    const backdrop = details.coverImage?.original || anime.attributes?.coverImage?.original || poster;

    const isOwner = Boolean(userId) && userId === ownerId && !readOnly;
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
        setLogLoaded(false);
        setLogError("");
        if (!db || !ownerId || !kitsuId) { setLogLoaded(true); return; }
        const fetchUserData = async () => {
            try {
                const docRef = doc(db, `artifacts/${appId}/public/data/users/${ownerId}/${isOwner ? 'animeList' : 'publicLibrary'}`, String(kitsuId));
                const snap = await getDocFromServer(docRef);
                if (!active) return;
                if (isOwner && isVn) setVnJournal(readVnJournal(snap.exists() ? snap.data() : null));
                if (snap.exists()) {
                    const data = snap.data();
                    setExistingData(data);
                    setStatus(data.status === 'reading' ? 'watching' : data.status === 'planning' ? 'planned' : data.status === 'on_hold' ? 'paused' : data.status || 'watching');
                    setEpisodes(Number(data.watchedEpisodes || 0));
                    setScore(Number(data.score || 0));
                    setNotes(data.notes || "");
                    setFavorite(Boolean(data.favorite));
                    setPriority(data.priority || "normal");
                    setRepeatCount(Number(data.repeatCount || 0));
                    setStartedAt(data.startedAt || "");
                    setCompletedAt(data.completedAt || "");
                    setPersonalTags(Array.isArray(data.personalTags) ? data.personalTags : []);
                    setShareNoteActivity(data.shareNoteActivity === true);
                    if(data.genres) setFetchedGenres(data.genres); 
                } else if (isOwner) {
                    setExistingData(null);
                    setStatus("watching");
                    setEpisodes(0);
                    setScore(0);
                }
                setLogLoaded(true);
            } catch(e) {
                console.error(e);
                if (active) setLogError("Your log could not be loaded. Retry before making changes.");
            }
        };
        fetchUserData();
        return () => { active = false; };
    }, [db, ownerId, kitsuId, isOwner, isVn, loadAttempt]);

    const handleSave = async (journalToSave = vnJournal, keepOpen = false, session?: { progress?: number }) => {
        if (!isOwner || readOnly || !db || !kitsuId || !logLoaded || savingRef.current) return false;
        if (session?.progress !== undefined && !validVnProgress(session.progress)) return false;
        if ((!session || !existingData) && startedAt && completedAt && completedAt < startedAt) {
            setLogError("The finish date cannot be earlier than the start date.");
            return false;
        }
        setLogError("");
        savingRef.current = true;
        setLoading(true);
        try {
            const docRef = doc(db, `artifacts/${appId}/public/data/users/${userId}/animeList`, String(kitsuId));
            const today = new Date().toISOString().slice(0, 10);
            const resolvedStartedAt = startedAt || (status === 'watching' || status === 'completed' ? today : '');
            const resolvedCompletedAt = completedAt || (status === 'completed' ? today : '');
            const journalFields = isVn ? vnJournalFields(journalToSave) : {};
            const sessionProgress = session?.progress;
            const progress = session ? sessionProgress ?? (Number(existingData?.watchedEpisodes) || 0) : episodes;
            const data = {
                kitsuId: String(kitsuId),
                title,
                imageUrl: poster,
                totalEpisodes: totalEps,
                status,
                watchedEpisodes: Math.max(0, Math.min(isVn ? 100 : Number(totalEps) > 0 ? Number(totalEps) : Infinity, Math.floor(Number(progress) || 0))),
                score: Number(score),
                notes,
                favorite,
                priority,
                repeatCount: Number(repeatCount),
                startedAt: resolvedStartedAt || null,
                completedAt: resolvedCompletedAt || null,
                personalTags,
                shareNoteActivity,
                ...journalFields,
                genres: fetchedGenres, 
                mediaType,
                showType: isVn ? 'Visual Novel' : isManga ? (details.showType || 'Manga') : (anime.showType || anime.attributes?.showType || ''),
                provider: anime.provider || anime.attributes?.provider || (isVn ? 'vndb' : isAniList ? 'anilist' : 'kitsu'),
                anilistId: anime.anilistId || anime.attributes?.anilistId || null,
                durationMinutes: Number(details.episodeLength || anime.durationMinutes || 0),
                nextAiringEpisode: details.nextAiringEpisode || anime.nextAiringEpisode || null,
                updatedAt: Date.now(),
            };
            // Existing sessions save only journal changes and explicitly entered progress.
            const sessionFields = {
                ...journalFields,
                ...(sessionProgress === undefined ? {} : { watchedEpisodes: sessionProgress }),
                updatedAt: data.updatedAt,
            };
            const previousProgress = Math.max(0, Math.floor(Number(existingData?.watchedEpisodes) || 0));
            const advancingTogether = sessionProgress > previousProgress || (isManga && data.watchedEpisodes > previousProgress);
            const activities = advancingTogether ? collection(db, `artifacts/${appId}/public/data/activity`) : null;
            const activityRef = activities ? doc(activities, recentActivityId(doc(activities).id)) : null;
            
            if (reading) {
                const saved = await runTransaction(db, async tx => {
                    const latest = await tx.get(docRef);
                    const current = latest.exists() ? latest.data() : null;
                    const updated = value => value?.toMillis?.() ?? value;
                    if (Boolean(current) !== Boolean(existingData) || (current?.vnJournal?.revision || 0) !== journalToSave.revision ||
                        !Object.is(current?.watchedEpisodes, existingData?.watchedEpisodes) ||
                        updated(current?.updatedAt) !== updated(existingData?.updatedAt)) return false;
                    tx.set(docRef, session && existingData ? sessionFields : data, { merge: true });
                    if (activityRef) tx.set(activityRef, progressActivityData(userId, username, title, kitsuId, poster, mediaType, data.watchedEpisodes, previousProgress));
                    return true;
                });
                if (!saved) {
                    setLogError("This reading log changed in another tab or device. Reopen it to load the latest version.");
                    return false;
                }
            } else await setDoc(docRef, data, { merge: true });

            if (!existingData && !activityRef) {
                const activityContext = `added to ${reading && status === 'watching' ? 'reading' : status}`;
                await logActivity({ userId, username, type: 'add', animeTitle: title, animeKitsuId: kitsuId, animeImageUrl: poster, context: activityContext });
            } else if (existingData && !session) {
                if (existingData.status !== status) {
                     const activityContext = `moved to ${reading && status === 'watching' ? 'reading' : status}`;
                     await logActivity({ userId, username, type: 'status_change', animeTitle: title, animeKitsuId: kitsuId, animeImageUrl: poster, context: activityContext });
                }
                if (existingData.score !== score && score > 0) {
                     await logActivity({ userId, username, type: 'rate', animeTitle: title, animeKitsuId: kitsuId, animeImageUrl: poster, context: `rated ${score}/10` });
                }
                if (existingData.notes !== notes && notes && shareNoteActivity) {
                     await logActivity({ userId, username, type: 'note', animeTitle: title, animeKitsuId: kitsuId, animeImageUrl: poster, context: `added a note to`, noteContent: notes });
                }
                if (!activityRef && data.watchedEpisodes > previousProgress) {
                     const context = progressActivityContext(mediaType, data.watchedEpisodes, previousProgress);
                     await logActivity({ userId, username, type: 'progress', animeTitle: title, animeKitsuId: kitsuId, animeImageUrl: poster, context });
                }
            }

            if ((!session || !existingData) && status === 'completed' && (!existingData || existingData.status !== 'completed')) {
                if (onComplete) onComplete();
            }

            if (keepOpen) {
                const savedData = session && existingData ? { ...existingData, ...sessionFields } : data;
                setExistingData(savedData);
                setVnJournal(readVnJournal(savedData));
                if (sessionProgress !== undefined) setEpisodes(sessionProgress);
                setJournalDirty(false);
                setDiscardJournal(false);
            } else onClose();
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
    </div>;

    return createPortal(
        <div className="fixed inset-0 z-[100] flex justify-center items-center p-4 fade-in" onClick={() => { if (!loading) requestClose(); }}>
            <div className="absolute inset-0 bg-black/80 backdrop-blur-xl" />
            <motion.div 
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 20 }}
                className="bg-[#0b0d15]/95 backdrop-blur-2xl w-full max-w-5xl max-h-[90dvh] rounded-2xl overflow-hidden relative shadow-2xl flex flex-col md:flex-row border border-white/15"
                role="dialog"
                ref={dialogRef}
                tabIndex={-1}
                aria-modal="true"
                aria-label={title || 'Media details'}
                onClick={e => e.stopPropagation()}
            >
                <button onClick={requestClose} disabled={loading} aria-label="Close details" title="Close details" className="absolute right-3 top-3 z-20 grid size-11 place-items-center rounded-full border border-white/10 bg-black/50 text-white backdrop-blur-md transition-colors hover:bg-black/70 focus-visible:outline focus-visible:outline-2">
                    <CloseIcon />
                </button>
                {discardJournal && <div role="group" aria-label="Unsaved journal changes" className="absolute inset-x-3 bottom-3 z-30 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/20 bg-[#141722] p-3 shadow-xl sm:inset-x-auto sm:right-4">
                    <p role="status" className="text-sm text-white">Discard unsaved journal changes?</p>
                    <div className="flex gap-2"><button type="button" onClick={() => setDiscardJournal(false)} className="rounded-md bg-white/10 px-3 py-2 text-xs font-semibold text-white">Keep editing</button><button type="button" onClick={onClose} className="rounded-md px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-white/10">Discard</button></div>
                </div>}

                <div className="absolute inset-x-0 top-0 h-64 pointer-events-none overflow-hidden" aria-hidden="true">{backdrop && <img src={backdrop} alt="" className="w-full h-full object-cover opacity-[0.12]" referrerPolicy="no-referrer" />}<div className="absolute inset-0 bg-gradient-to-t from-[#0b0d15] to-transparent" /></div>
                <div className="hidden md:flex relative w-56 flex-col gap-4 p-5 flex-shrink-0 border-r border-white/10 bg-white/[0.02] [@media(max-height:450px)]:hidden">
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

                <div className="relative flex-1 min-h-0 min-w-0 p-5 sm:p-6 md:p-8 overflow-y-auto overscroll-contain custom-scrollbar">
                    <div className="space-y-6">
                        <div>
                            <div className="flex items-start gap-4 pr-8 mb-4"><MediaPoster src={poster} alt="" loading="eager" className="md:hidden w-16 sm:w-20 h-24 sm:h-28 shrink-0 object-cover rounded-lg border border-white/15 [@media(max-height:450px)]:hidden" /><div className="min-w-0"><p className="text-[10px] font-semibold uppercase text-cyan-200/70 mb-2">{isVn ? 'Visual novel' : isManga ? 'Manga' : String(details.showType || anime.showType || 'Anime').replaceAll('_', ' ')}</p><h2 className="text-2xl sm:text-3xl font-bold text-white leading-tight [overflow-wrap:anywhere]">{title}</h2>{!reading && resolvedRuntime.duration > 0 && <p className="text-xs text-gray-400 mt-3 flex items-center gap-2"><ClockIcon size={13} />{resolvedRuntime.film ? `${exactTime(resolvedRuntime.duration)} film` : `${resolvedRuntime.duration} min / episode${resolvedRuntime.total ? ` · ${resolvedRuntime.total} episodes` : ''}`}</p>}</div></div>
                            {sharePath && <div className="mb-3 flex flex-wrap items-center gap-x-3">
                                <button type="button" onClick={copyTitleLink} className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-xs font-semibold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 ${theme.accentText}`}>
                                    <CopyIcon size={15} aria-hidden="true" />Copy title link
                                </button>
                                {copyState === 'copied' && <p role="status" className="text-xs text-gray-300">Link copied.</p>}
                                {copyState === 'manual' && <input aria-label="Title link" value={new URL(sharePath, window.location.origin).href} readOnly onFocus={event => event.currentTarget.select()} className="min-h-11 min-w-0 flex-1 rounded-lg border border-white/15 bg-black/30 px-2 text-xs text-white" />}
                            </div>}
                            {detailsError && <p role="status" className="mb-3 text-xs text-amber-300">{detailsError}</p>}
                            {isVn && isOwner && logLoaded && <VnJournal key={kitsuId} journal={vnJournal} progress={Number(existingData?.watchedEpisodes) || 0} busy={loading} onSave={(value, session) => handleSave(value, true, session)} onChange={value => { setVnJournal(value); setJournalDirty(true); }} />}
                            {isVn && isOwner && logLoaded && <fieldset disabled={loading} className="mb-4 mt-3 flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3 disabled:opacity-60">
                                <label htmlFor="vn-reading-progress" className="text-sm font-semibold text-gray-200">Reading progress</label>
                                <div className="flex items-center gap-2 text-xs font-semibold text-gray-300">
                                    <button type="button" aria-label="Decrease reading progress by 5 percent" disabled={episodes <= 0} onClick={() => setEpisodes(current => Math.max(0, current - 5))} className="min-h-9 rounded-md bg-white/5 px-2 hover:bg-white/10 disabled:opacity-40">−5%</button>
                                    <span className="flex items-center gap-1"><input id="vn-reading-progress" aria-label="Reading progress" type="number" min="0" max="100" value={episodes} onChange={event => setEpisodes(Math.min(100, Math.max(0, Math.floor(Number(event.target.value) || 0))))} className="w-16 rounded-md border border-white/10 bg-black/30 px-2 py-2 text-sm text-white" />%</span>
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

                        {(isKitsu || streamingLinks.length > 0 || cast.length > 0 || anilistCharacters.length > 0 || relatedMedia.length > 0 || recommendations.length > 0) && <details onToggle={event => setExtraDetailsOpen(event.currentTarget.open)} className="rounded-2xl border border-white/10 bg-white/5 p-4"><summary className="cursor-pointer text-xs font-bold uppercase tracking-widest text-gray-400 hover:text-white">Cast, streaming & related</summary><div className="mt-5 space-y-6">
                        {streamingLinks.length > 0 && <div><h4 className="mb-3 text-xs font-bold uppercase tracking-widest text-gray-500">Watch legally</h4><div className="flex flex-wrap gap-2">{streamingLinks.slice(0, 6).map((link, index) => <a key={`${link.url}-${index}`} href={link.url} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-blue-300 hover:bg-white/10">{link.site || link.title || 'Watch'} ↗</a>)}</div></div>}

                        {/* Cast Section */}
                        {cast.length > 0 && (
                            <div>
                                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-3">Main Cast</h4>
                                <div className="flex gap-4 overflow-x-auto pb-2 no-scrollbar">
                                    {cast.map(c => (
                                        <div key={c.id} className="flex-shrink-0 w-20 text-center group cursor-pointer" onClick={() => setSelectedCharacter(c)}>
                                            <div className="relative">
                                                <img src={c.image || "https://placehold.co/100"} className="w-16 h-16 rounded-full object-cover mx-auto border border-white/10 group-hover:border-white/50 transition-colors" referrerPolicy="no-referrer" />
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
                                    {anilistCharacters.map(({ character, voiceActor, role }) => <a key={character.id} href={character.siteUrl} target="_blank" rel="noopener noreferrer" className="w-24 shrink-0 text-center"><img src={character.image?.large} alt="" className="mx-auto h-20 w-20 rounded-2xl object-cover" referrerPolicy="no-referrer" /><p className="mt-2 line-clamp-1 text-[10px] font-bold text-white">{character.name?.full}</p><p className="line-clamp-1 text-[9px] uppercase text-gray-600">{role}{voiceActor ? ` · ${voiceActor.name?.full}` : ''}</p></a>)}
                                </div>
                            </div>
                        )}

                        {relatedMedia.length > 0 && (
                            <div>
                                <h4 className="mb-3 text-xs font-bold uppercase tracking-widest text-gray-500">Franchise & related</h4>
                                <div className="grid gap-2 sm:grid-cols-2">{relatedMedia.slice(0, 8).map(({ relationType, media }) => <a key={`${relationType}-${media.id}`} href={media.attributes.siteUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-2 text-left hover:bg-white/10"><img src={media.attributes.posterImage.medium} alt="" className="h-14 w-10 rounded-lg object-cover" /><span className="min-w-0"><span className="block text-[9px] font-black uppercase text-blue-400">{String(relationType).replaceAll('_', ' ')}</span><span className="block truncate text-xs font-bold text-white">{media.attributes.canonicalTitle}</span></span></a>)}</div>
                            </div>
                        )}

                        {recommendations.length > 0 && (
                            <div><h4 className="mb-3 text-xs font-bold uppercase tracking-widest text-gray-500">You may also like</h4><div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">{recommendations.map(media => <div key={media.id} className="w-24 shrink-0"><img src={media.attributes.posterImage.medium} alt="" className="aspect-[2/3] w-full rounded-xl object-cover" referrerPolicy="no-referrer" /><p className="mt-2 line-clamp-2 text-[10px] font-bold text-white">{media.attributes.canonicalTitle}</p></div>)}</div></div>
                        )}
                        </div></details>}

                        {sharedProgress && <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
                            <h3 className="break-words text-sm font-semibold text-white">{sharedProgress.username}’s library</h3>
                            <p className="text-xs text-gray-400"><span className="capitalize">{sharedProgress.status}</span>{' · '}{sharedProgress.progress}{sharedProgress.score > 0 && ` · ${sharedProgress.score}/10`}</p>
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
                                {!logLoaded && !logError && <p role="status" className="text-sm text-gray-400">Loading your log...</p>}
                                {logError && (!isVn || !logLoaded) && <div role="alert" className="text-sm text-red-300">{logError}</div>}
                                <div className="flex justify-between items-center">
                                    <label className="text-xs font-bold text-gray-500 uppercase tracking-widest">Status</label>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                        {['watching', 'completed', 'planned', 'paused', 'dropped'].map(s => (
                                            <button 
                                                key={s} 
                                                aria-pressed={status === s}
                                                onClick={() => { setStatus(s); if (s === 'completed' && (isVn || Number(totalEps) > 0)) setEpisodes(isVn ? 100 : Number(totalEps)); }}
                                                className={`min-h-10 px-3 py-2 rounded-lg text-xs font-semibold capitalize transition-colors border ${status === s ? `bg-white text-black border-white shadow-lg` : 'bg-transparent text-gray-400 border-white/10 hover:border-white/30'}`}
                                            >
                                                {s === 'watching' && reading ? 'reading' : s}
                                            </button>
                                        ))}
                                    </div>

                                <div className={isVn ? 'max-w-sm' : 'grid grid-cols-1 sm:grid-cols-2 gap-6'}>
                                    {isManga ? <div className="space-y-3">
                                        <label htmlFor="manga-chapters" className="block text-xs font-semibold text-gray-200">Chapters read</label>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <input id="manga-chapters" aria-label="Chapters read" type="number" inputMode="numeric" step="1" min={0} max={chapterLimit} value={episodes}
                                                onChange={event => setEpisodes(Math.max(0, Math.min(chapterLimit, Math.floor(Number(event.target.value) || 0))))}
                                                className="min-h-11 w-24 rounded-lg border border-white/10 bg-black/30 px-3 text-white" />
                                            <button type="button" onClick={() => setEpisodes(value => Math.min(chapterLimit, value + 1))} disabled={episodes >= chapterLimit} className="min-h-11 rounded-lg border border-white/10 px-3 text-xs font-bold text-white hover:bg-white/10 disabled:opacity-40">+1 chapter</button>
                                        </div>
                                        <p className="text-xs text-gray-400">{totalEps ? `${totalEps} total chapters` : 'Total chapters unknown'}</p>
                                    </div> : !isVn && (
                                        <div className="space-y-3">
                                            <label className="text-xs font-bold text-gray-500 uppercase tracking-widest flex justify-between">
                                                <span>Progress</span>
                                                <span className="text-white">{episodes} / {totalEps || '?'}</span>
                                            </label>
                                            <input 
                                                type="range" 
                                                min="0" 
                                                max={totalEps || 100} 
                                                value={episodes}
                                                onChange={(e) => setEpisodes(Number(e.target.value))}
                                                className={`w-full h-2 rounded-lg appearance-none cursor-pointer ${theme.progressbar.replace('bg-', 'bg-')}/30`}
                                                aria-label="Episodes watched"
                                            />
                                            <div className="flex gap-2">
                                                <button aria-label="Decrease episodes" title="Decrease episodes" onClick={() => setEpisodes(Math.max(0, episodes - 1))} className="flex-1 bg-white/5 hover:bg-white/10 rounded-lg py-2 text-white grid place-items-center"><MinusIcon size={15} /></button>
                                                <button aria-label="Increase episodes" title="Increase episodes" onClick={() => setEpisodes(Math.min(Number(totalEps) > 0 ? Number(totalEps) : Infinity, episodes + 1))} className="flex-1 bg-white/5 hover:bg-white/10 rounded-lg py-2 text-white grid place-items-center"><PlusIcon size={15} /></button>
                                            </div>
                                        </div>
                                    )}

                                    <div className="space-y-3">
                                        <label className="text-xs font-bold text-gray-500 uppercase tracking-widest flex justify-between">
                                            <span>Score</span>
                                            <span className={score > 0 ? "text-yellow-400" : "text-gray-600"}>{score > 0 ? score : '-'}</span>
                                        </label>
                                        <div className="grid grid-cols-10 gap-1 h-10" onMouseLeave={() => setHoverScore(null)}>
                                            {[1,2,3,4,5,6,7,8,9,10].map(s => (
                                                <button 
                                                    key={s}
                                                    onMouseEnter={() => setHoverScore(s)}
                                                    onClick={() => setScore(s)}
                                                    aria-label={`Rate ${s} out of 10`}
                                                    aria-pressed={s === score}
                                                    title={`${s}/10`}
                                                    className={`h-10 w-full min-w-0 rounded text-[10px] font-semibold transition-colors ${s <= (hoverScore ?? score) ? 'bg-yellow-300 text-black shadow-sm' : 'bg-white/5 text-gray-500 hover:bg-white/10'}`}
                                                >
                                                    {s}
                                                </button>
                                            ))}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-300">
                                            <button type="button" aria-label="Decrease score by half a point" disabled={score <= 0} onClick={() => setScore(value => Math.max(0, (Math.ceil(value * 2) - 1) / 2))} className="rounded-md bg-white/5 px-3 py-2 hover:bg-white/10 disabled:opacity-40">−0.5</button>
                                            <button type="button" aria-label="Increase score by half a point" disabled={score >= 10} onClick={() => setScore(value => Math.min(10, (Math.floor(value * 2) + 1) / 2))} className="rounded-md bg-white/5 px-3 py-2 hover:bg-white/10 disabled:opacity-40">+0.5</button>
                                            {score > 0 && <button type="button" onClick={() => setScore(0)} className="text-xs text-gray-400 hover:text-white">Clear rating</button>}
                                        </div>
                                    </div>
                                </div>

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
                                    <label className="space-y-2"><span className="text-[10px] font-black uppercase tracking-wider text-gray-500">Started</span><input type="date" value={startedAt} onChange={event => setStartedAt(event.target.value)} className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white" /></label>
                                    <label className="space-y-2"><span className="text-[10px] font-black uppercase tracking-wider text-gray-500">Finished</span><input type="date" value={completedAt} onChange={event => setCompletedAt(event.target.value)} className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white" /></label>
                                    <label className="space-y-2"><span className="text-[10px] font-black uppercase tracking-wider text-gray-500">{isVn ? 'Previously logged rereads' : 'Rewatches'}</span><input type="number" min="0" max="999" value={repeatCount} onChange={event => setRepeatCount(Math.max(0, Number(event.target.value)))} className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white" /></label>
                                </div>


                                <div className="space-y-3">
                                    <div className="flex items-center justify-between"><label className="text-xs font-bold uppercase tracking-widest text-gray-500">Personal tags</label><span className="text-[10px] text-gray-600">{personalTags.length}/8</span></div>
                                    <div className="flex gap-2"><input value={tagDraft} onChange={event => setTagDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addTag(); } }} placeholder="e.g. comfort watch" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white placeholder-gray-600" /><button onClick={addTag} className="rounded-xl bg-white/10 px-4 text-xs font-black text-white hover:bg-white/20">Add</button></div>
                                    {personalTags.length > 0 && <div className="flex flex-wrap gap-2">{personalTags.map(tag => <button key={tag} onClick={() => setPersonalTags(current => current.filter(item => item !== tag))} className="rounded-full border border-blue-500/20 bg-blue-500/10 px-3 py-1 text-[10px] font-bold text-blue-300">#{tag} ×</button>)}</div>}
                                </div>

                                {isVn && noteFields}
                                </div></details>
                                {!isVn && noteFields}

                                <div className="sticky bottom-0 z-10 bg-[#0b0d15]/95 backdrop-blur-xl border-t border-white/10 pt-4 pb-1">
                                <motion.button 
                                    whileTap={{ scale: 0.98 }}
                                    onClick={() => handleSave()}
                                    disabled={loading || !logLoaded}
                                    className={`w-full py-3 rounded-lg font-bold text-white shadow-lg ${theme.button} ${loading ? 'opacity-50 cursor-not-allowed' : ''}`}
                                >
                                    {loading ? "Saving..." : "Update Log"}
                                </motion.button>
                                </div>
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
                                {isOwner && notes && (
                                    <div className="bg-black/30 p-4 rounded-xl border-l-4 border-gray-600">
                                        <p className="text-gray-300 italic">"{notes}"</p>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </motion.div>
        </div>,
        document.body
    );
}

// --- Discovery Page (Seasonal Hub) ---
function DiscoveryPage({ db, userId, readOnly, onSelect }) {
    const [type, setType] = useState('anime');
    return <section aria-label="Browse catalogue" className="min-w-0 space-y-5">
        <div role="group" aria-label="Browse media type" className="flex w-fit max-w-full flex-wrap gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
            {searchTypes.slice(1).map(([value, label]) => <button key={value} type="button" aria-pressed={type === value} onClick={() => setType(value)} className={`min-h-11 rounded-lg px-4 text-xs font-bold transition-colors ${type === value ? 'bg-white text-black' : 'text-gray-300 hover:bg-white/10 hover:text-white'}`}>{label}</button>)}
        </div>
        {type === 'anime' ? <AnimeDiscoveryPage db={db} userId={userId} readOnly={readOnly} onSelect={onSelect} />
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
    return <AnimeCarousel title="Popular manga" animeList={manga} onAnimeClick={onSelect} isKitsuList />;
}

function SeasonalCharts({ onSelect }) {
    const [open, setOpen] = useState(false);
    const [titles, setTitles] = useState(null);
    const [failed, setFailed] = useState(false);
    const pending = useRef(false);

    async function loadSeason() {
        if (pending.current) return;
        pending.current = true;
        setFailed(false);
        try { setTitles(await getAniListSeasonal()); }
        catch { setFailed(true); }
        finally { pending.current = false; }
    }

    return <section>
        <button type="button" aria-expanded={open} onClick={() => {
            setOpen(!open);
            if (!open && titles === null && !failed) void loadSeason();
        }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 text-sm font-semibold text-white hover:bg-white/10">
            <CalendarIcon size={16} aria-hidden="true" />Seasonal charts
        </button>
        {open && <div className="mt-4">
            {failed ? <p role="alert" className="text-sm text-rose-200">Seasonal anime could not be loaded. <button type="button" onClick={loadSeason} className="min-h-10 px-2 underline">Retry</button></p>
                : titles === null ? <p role="status" className="text-sm text-gray-400">Loading seasonal anime…</p>
                    : titles.length ? <AnimeCarousel title="Current season top charts" animeList={titles} onAnimeClick={onSelect} isKitsuList />
                        : <p role="status" className="text-sm text-gray-400">No seasonal anime found.</p>}
        </div>}
    </section>;
}

function AnimeDiscoveryPage({ db, userId, readOnly, onSelect }) {
    const [discovery, setDiscovery] = useState<Awaited<ReturnType<typeof getAniListDiscovery>>>(null);
    const [chartError, setChartError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [recommend, setRecommend] = useState(false);
    const [recommendations, setRecommendations] = useState<{ items: Awaited<ReturnType<typeof getAniListPersonalized>>; genres: string[] } | null>(null);
    const [recommendError, setRecommendError] = useState(false);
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
                const snapshot = await getDocsFromServer(collection(db, `artifacts/${appId}/public/data/users/${userId}/animeList`));
                if (!active) return;
                const entries = snapshot.docs.map(entry => ({ ...entry.data(), id: entry.id })).filter(entry => profileMediaType(entry) === 'anime');
                const ids = new Set(entries.map(profileMediaId));
                const genreScores = new Map<string, number>();
                entries.forEach((entry: any) => (entry.genres || []).forEach(genre => {
                    genreScores.set(genre, (genreScores.get(genre) || 0) + Math.max(1, Number(entry.score || 5)));
                }));
                const genres = [...genreScores].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([genre]) => genre);
                const items = (await getAniListPersonalized(genres, 18)).filter(media => !ids.has(media.id));
                if (active) setRecommendations({ items, genres });
            } catch { if (active) setRecommendError(true); }
        };
        void load();
        return () => { active = false; };
    }, [db, userId, readOnly, recommend]);

    if (chartError) return <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-500/25 p-4 text-sm text-rose-200">
        Anime charts could not be loaded.
        <button type="button" onClick={() => { setChartError(false); setAttempt(value => value + 1); }} className="min-h-11 rounded-lg bg-white/10 px-3 font-semibold text-white">Retry</button>
    </div>;
    if (!discovery) return <AnimeCarouselSkeleton title="Loading anime charts…" />;

    const { trending, airing: topAiring, upcoming, rated: topRated } = discovery;
    const heroAnime = trending[0];

    return (
        <div className="space-y-12 pb-20">
            {heroAnime && (
                <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="discover-feature group" aria-label="Trending spotlight">
                    <img src={heroAnime.attributes.coverImage?.original || heroAnime.attributes.coverImage?.large || heroAnime.attributes.posterImage?.large}
                        className="absolute inset-0 w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105"
                        alt="" {...{ fetchpriority: 'high' }} decoding="async" referrerPolicy="no-referrer" />
                    <div className="discover-feature-shade" />
                    <div className="discover-feature-copy space-y-3">
                        <p className="text-xs font-semibold uppercase text-cyan-200">Trending now</p>
                        <h2 className="discover-feature-title text-white">{heroAnime.attributes.canonicalTitle}</h2>
                        {heroAnime.attributes.synopsis && <p className="max-w-xl text-sm text-gray-200 leading-relaxed line-clamp-2">{heroAnime.attributes.synopsis}</p>}
                        <div className="flex flex-wrap items-center gap-4 pt-2">
                            <button type="button" onClick={() => onSelect(heroAnime)} className="rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-black transition hover:bg-gray-200 active:scale-[0.98]">View details</button>
                            {Number(heroAnime.attributes.averageRating) > 0 && <span className="flex items-center gap-1.5 text-sm font-semibold text-white"><StarIcon size={16} className="text-amber-300" />{heroAnime.attributes.averageRating}%</span>}
                        </div>
                    </div>
                </motion.section>
            )}

            <SeasonalCharts onSelect={onSelect} />

            <AnimeCarousel title="Trending Now" animeList={trending} onAnimeClick={onSelect} isKitsuList={true} />
            
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
                <div className="space-y-6">
                    <h3 className="text-2xl font-black text-white tracking-tight flex items-center gap-3">
                        <div className="w-1.5 h-8 bg-emerald-500 rounded-full"></div>
                        Top Airing
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                        {topAiring.slice(0, 6).map(anime => (
                            <AnimeCard key={anime.id} anime={{...anime.attributes, id: anime.id, kitsuId: anime.id}} onCardClick={() => onSelect(anime)} />
                        ))}
                    </div>
                </div>
                <div className="space-y-6">
                    <h3 className="text-2xl font-black text-white tracking-tight flex items-center gap-3">
                        <div className="w-1.5 h-8 bg-purple-500 rounded-full"></div>
                        Upcoming Hype
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                        {upcoming.slice(0, 6).map(anime => (
                            <AnimeCard key={anime.id} anime={{...anime.attributes, id: anime.id, kitsuId: anime.id}} onCardClick={() => onSelect(anime)} />
                        ))}
                    </div>
                </div>
            </div>

            <AnimeCarousel title="All-Time Masterpieces" animeList={topRated} onAnimeClick={onSelect} isKitsuList={true} />

            {!readOnly && db && userId && <section className="space-y-4 rounded-xl border border-white/10 bg-white/[0.035] p-4 sm:p-5">
                <h3 className="text-lg font-bold text-white">Personalized picks</h3>
                {!recommend && <button type="button" onClick={() => { setRecommendError(false); setRecommend(true); }} className={`min-h-11 rounded-lg px-4 text-sm font-semibold text-white ${theme.button}`}>Show recommendations</button>}
                {recommend && !recommendations && !recommendError && <p role="status" className="text-sm text-gray-400">Finding anime for your library…</p>}
                {recommendError && <p role="alert" className="text-sm text-rose-200">Recommendations could not be loaded. <button type="button" className="min-h-11 px-2 underline" onClick={() => { setRecommendError(false); setRecommend(false); }}>Try again</button></p>}
                {recommendations && (recommendations.items.length ? <>
                    <AnimeCarousel title="Recommended anime" animeList={recommendations.items} onAnimeClick={onSelect} isKitsuList />
                    {recommendations.genres.length > 0 && <p className={`text-xs ${theme.accentText}`}>{recommendations.genres.join(' · ')}</p>}
                </> : <p role="status" className="text-sm text-gray-400">No new recommendations for your library right now.</p>)}
            </section>}
        </div>
    );
}

export function SchedulePage({ db, userId, username, readOnly = false }) {
    const [slots, setSlots] = useState([]);
    const [myIds, setMyIds] = useState(new Set());
    const [mineOnly, setMineOnly] = useState(!readOnly);
    const [selectedAnime, setSelectedAnime] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const { theme } = useContext(ThemeContext);

    useEffect(() => {
        let active = true;
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        Promise.all([
            getAniListAiringSchedule(start, 7),
            !readOnly && db && userId
                ? getDocs(collection(db, `artifacts/${appId}/public/data/users/${userId}/animeList`))
                : Promise.resolve(null),
        ]).then(([schedule, listSnapshot]) => {
            if (!active) return;
            setSlots(schedule);
            if (listSnapshot) setMyIds(new Set(listSnapshot.docs.map(entry => String(entry.data().kitsuId || entry.id))));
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
        {selectedAnime && <AnimeDetailsModal anime={selectedAnime} onClose={() => setSelectedAnime(null)} db={db} userId={userId} ownerId={userId} username={username} readOnly={readOnly} />}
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

export function DecksPage({ db, userId, username, showToast, readOnly = false }) {
    const [params, setParams] = useSearchParams();
    const linkedDeck = params.get('deck');
    const [decks, setDecks] = useState([]);
    const [library, setLibrary] = useState([]);
    const [view, setView] = useState(readOnly ? 'browse' : 'mine');
    const [deckQuery, setDeckQuery] = useState('');
    const [editing, setEditing] = useState(null);
    const [selectedDeck, setSelectedDeck] = useState(null);
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [tags, setTags] = useState('');
    const [selectedIds, setSelectedIds] = useState([]);
    const [saving, setSaving] = useState(false);
    const [deleteArmed, setDeleteArmed] = useState(false);
    const { theme } = useContext(ThemeContext);

    useEffect(() => {
        if (!db) return;
        return onSnapshot(collection(db, `artifacts/${appId}/public/data/grids`), snapshot => {
            const next: any[] = snapshot.docs.map(entry => ({ id: entry.id, ...entry.data() } as any)).filter(item => item.type === 'deck').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
            setDecks(next);
        }, error => console.error('Deck listener failed:', error));
    }, [db]);

    useEffect(() => {
        if (!db || !userId || readOnly) return;
        return onSnapshot(collection(db, `artifacts/${appId}/public/data/users/${userId}/animeList`), snapshot => setLibrary(snapshot.docs.map(entry => ({ id: entry.id, ...entry.data() } as any)).sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')))));
    }, [db, readOnly, userId]);

    useEffect(() => {
        if (linkedDeck) setSelectedDeck(decks.find(item => item.id === linkedDeck) || null);
    }, [linkedDeck, decks]);
    function closeDeck() {
        setSelectedDeck(null);
        if (linkedDeck) {
            const next = new URLSearchParams(params);
            next.delete('deck');
            setParams(next, { replace: true });
        }
    }

    const startEditor = (deck = null) => {
        setEditing(deck || { id: null });
        setDeleteArmed(false);
        setTitle(deck?.title || ''); setDescription(deck?.description || ''); setTags((deck?.tags || []).join(', ')); setSelectedIds((deck?.items || []).map(item => String(item.id)));
    };
    const saveDeck = async () => {
        if (!title.trim() || !selectedIds.length || saving) { showToast('Add a title and at least one library entry.', 'error'); return; }
        setSaving(true);
        try {
            const items = selectedIds.map(id => library.find(item => String(item.id) === id)).filter(Boolean).map(item => ({ id: String(item.id), kitsuId: String(item.kitsuId || item.id), title: item.title, imageUrl: item.imageUrl || '', mediaType: item.mediaType || 'anime', score: Number(item.score || 0), totalEpisodes: Number(item.totalEpisodes || 0) }));
            const payload = { type: 'deck', userId, username, title: title.trim().slice(0, 80), description: description.trim().slice(0, 500), tags: tags.split(',').map(tag => tag.trim().replace(/^#/, '')).filter(Boolean).slice(0, 6), items, updatedAt: Date.now() };
            if (editing?.id) await updateDoc(doc(db, `artifacts/${appId}/public/data/grids/${editing.id}`), payload); else await addDoc(collection(db, `artifacts/${appId}/public/data/grids`), { ...payload, createdAt: Date.now() });
            setEditing(null); showToast(editing?.id ? 'Deck updated.' : 'Deck published.');
        } catch (error) { console.error(error); showToast('Could not save this deck.', 'error'); }
        setSaving(false);
    };
    const copyDeck = async deck => {
        const url = `${window.location.origin}/decks?deck=${encodeURIComponent(deck.id)}`;
        try { await navigator.clipboard.writeText(url); showToast('Deck link copied.'); } catch { showToast(url); }
    };
    const removeDeck = async () => {
        if (!editing?.id || !deleteArmed) { setDeleteArmed(true); return; }
        try { await deleteDoc(doc(db, `artifacts/${appId}/public/data/grids/${editing.id}`)); setEditing(null); showToast('Deck deleted.'); }
        catch (error) { console.error(error); showToast('Could not delete this deck.', 'error'); }
    };
    const addDeckToLibrary = async deck => {
        if (readOnly || !db || !userId) return;
        try {
            let added = 0;
            for (const item of deck.items) {
                const id = String(item.kitsuId || item.id || '');
                if (!id || id.includes('/')) continue;
                const ref = doc(db, `artifacts/${appId}/public/data/users/${userId}/animeList`, id);
                const created = await runTransaction(db, async transaction => {
                    const current = await transaction.get(ref);
                    if (current.exists()) return false;
                    transaction.set(ref, {
                        kitsuId: id, title: item.title || 'Unknown', imageUrl: item.imageUrl || '',
                        mediaType: item.mediaType || 'anime', totalEpisodes: Math.max(0, Number(item.totalEpisodes) || 0),
                        status: 'planned', watchedEpisodes: 0, score: 0, notes: '', updatedAt: Date.now(),
                    });
                    return true;
                });
                if (created) added++;
            }
            showToast(added ? `Added ${added} ${added === 1 ? 'title' : 'titles'} to Planned.` : 'Every title in this deck is already in your library.');
        } catch (error) { console.error(error); showToast('Could not add this deck.', 'error'); }
    };
    const visibleDecks = (view === 'mine' ? decks.filter(deck => deck.userId === userId) : decks).filter(deck => {
        const haystack = [deck.title, deck.description, deck.username, ...(deck.tags || [])].join(' ').toLowerCase();
        return haystack.includes(deckQuery.trim().toLowerCase());
    });

    return <div className="space-y-8"><div className="flex flex-col gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end sm:justify-between"><div><p className={`text-[10px] font-black uppercase tracking-[0.2em] ${theme.accentText}`}>Community collections</p><h1 className="mt-2 text-3xl font-black text-white sm:text-4xl">Decks</h1><p className="mt-2 max-w-xl text-sm text-gray-500">Publish themed anime and VN collections, share them anywhere, or add someone’s picks to Planned in one tap.</p></div>{!readOnly && <button onClick={() => startEditor()} className={`flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-xs font-black text-white ${theme.button}`}><PlusIcon className="h-4 w-4" /> New deck</button>}</div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">{!readOnly && <div className="flex gap-2">{[{ id: 'mine', label: 'My decks' }, { id: 'browse', label: 'Explore all' }].map(option => <button key={option.id} onClick={() => setView(option.id)} className={`rounded-lg px-4 py-2 text-xs font-bold ${view === option.id ? 'bg-white text-black' : 'bg-white/5 text-gray-500 hover:text-white'}`}>{option.label}</button>)}</div>}<div className="relative sm:ml-auto"><SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-600" /><input value={deckQuery} onChange={event => setDeckQuery(event.target.value)} placeholder="Search titles, tags, creators…" className="w-full rounded-lg border border-white/10 bg-black/20 py-2.5 pl-9 pr-3 text-xs text-white sm:w-72" /></div></div>
        {visibleDecks.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visibleDecks.map(deck => <article key={deck.id} className="overflow-hidden rounded-xl border border-white/10 bg-white/5 backdrop-blur-md"><button onClick={() => setSelectedDeck(deck)} className="block w-full text-left"><div className="grid h-36 grid-cols-4 bg-black/30">{deck.items.slice(0, 4).map(item => <img key={item.id} src={item.imageUrl} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />)}</div><div className="p-4"><div className="flex items-start justify-between gap-3"><h2 className="line-clamp-2 font-black text-white">{deck.title}</h2><span className="shrink-0 text-[10px] font-bold text-gray-600">{deck.items.length}</span></div><p className="mt-1 line-clamp-2 text-xs leading-relaxed text-gray-500">{deck.description || 'A curated AniLog collection.'}</p>{deck.tags?.length > 0 && <div className="mt-3 flex flex-wrap gap-1">{deck.tags.slice(0, 3).map(tag => <span key={tag} className="rounded bg-white/5 px-2 py-1 text-[9px] font-bold text-gray-500">#{tag}</span>)}</div>}<p className="mt-3 text-[10px] font-bold text-gray-600">by {deck.username || 'AniLog user'}</p></div></button><div className="flex border-t border-white/5"><button onClick={() => copyDeck(deck)} className="flex flex-1 items-center justify-center gap-2 p-3 text-[10px] font-bold text-gray-400 hover:bg-white/5 hover:text-white"><CopyIcon className="h-3.5 w-3.5" /> Share</button>{deck.userId === userId && <button onClick={() => startEditor(deck)} className="flex-1 border-l border-white/5 p-3 text-[10px] font-bold text-blue-400 hover:bg-white/5">Edit</button>}</div></article>)}</div> : <div className="rounded-xl border border-dashed border-white/10 p-12 text-center"><DeckIcon className="mx-auto h-7 w-7 text-gray-700" /><p className="mt-3 font-bold text-white">{deckQuery ? 'No decks match that search' : 'No decks here yet'}</p><p className="mt-1 text-sm text-gray-500">{deckQuery ? 'Try a broader title, tag, or creator.' : 'Create the first collection worth sharing.'}</p></div>}
        {editing && <DeckDialog label={editing.id ? 'Edit deck' : 'Create a deck'} onClose={() => setEditing(null)} busy={saving}>
            <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-black text-white">{editing.id ? 'Edit deck' : 'Create a deck'}</h2>
                <button type="button" disabled={saving} aria-label="Close deck editor" onClick={() => setEditing(null)} className="grid size-11 shrink-0 place-items-center rounded-lg text-gray-300 hover:bg-white/10"><CloseIcon size={20} /></button>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <input aria-label="Deck title" value={title} onChange={event => setTitle(event.target.value)} maxLength={80} placeholder="Deck title" className="min-w-0 rounded-lg border border-white/10 bg-black/30 px-4 py-3 text-sm text-white" />
                <input aria-label="Tags, comma separated" value={tags} onChange={event => setTags(event.target.value)} placeholder="Tags, comma separated" className="min-w-0 rounded-lg border border-white/10 bg-black/30 px-4 py-3 text-sm text-white" />
                <textarea aria-label="Deck description" value={description} onChange={event => setDescription(event.target.value)} maxLength={500} placeholder="What makes this collection useful?" className="h-24 min-w-0 rounded-lg border border-white/10 bg-black/30 p-4 text-sm text-white sm:col-span-2" />
            </div>
            <div className="mt-5 flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-gray-400">Choose titles · {selectedIds.length}/40</p>
                <button type="button" onClick={() => setSelectedIds([])} disabled={!selectedIds.length || saving} className="min-h-11 rounded-lg px-2 text-xs font-bold text-gray-300 hover:bg-white/10 disabled:opacity-40">Clear</button>
            </div>
            <div className="mt-3 grid max-h-72 grid-cols-1 gap-2 overflow-y-auto min-[390px]:grid-cols-2 sm:grid-cols-3">
                {library.map(item => {
                    const id = String(item.id);
                    const checked = selectedIds.includes(id);
                    return <button key={item.id} type="button" aria-pressed={checked} disabled={saving || (!checked && selectedIds.length >= 40)}
                        onClick={() => setSelectedIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])}
                        className={`flex min-h-11 min-w-0 items-center gap-2 rounded-lg border p-2 text-left disabled:opacity-40 ${checked ? theme.accentBorder + ' bg-white/10' : 'border-white/10 bg-black/20'}`}>
                        <MediaPoster src={item.imageUrl} alt="" className="h-12 w-9 shrink-0 rounded object-cover" />
                        <span className="min-w-0 text-xs font-semibold text-gray-200 [overflow-wrap:anywhere]">{item.title}</span>
                    </button>;
                })}
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
                {editing.id && <button type="button" onClick={removeDeck} disabled={saving} className={`min-h-11 rounded-lg border px-4 text-xs font-bold ${deleteArmed ? 'border-red-500 bg-red-500 text-white' : 'border-red-500/20 text-red-400'}`}>{deleteArmed ? 'Confirm delete' : 'Delete'}</button>}
                <button type="button" onClick={saveDeck} disabled={saving || !title.trim() || !selectedIds.length} className={`min-h-11 flex-1 rounded-lg px-4 text-xs font-bold text-white disabled:opacity-40 ${theme.button}`}>{saving ? 'Saving…' : editing.id ? 'Save changes' : 'Publish deck'}</button>
            </div>
        </DeckDialog>}
        {selectedDeck && !editing && <DeckDialog label={selectedDeck.title} onClose={closeDeck} wide>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className={`text-xs font-bold [overflow-wrap:anywhere] ${theme.accentText}`}>Deck by {selectedDeck.username}</p>
                    <h2 className="mt-2 text-2xl font-black text-white [overflow-wrap:anywhere]">{selectedDeck.title}</h2>
                    <p className="mt-2 max-w-2xl text-sm text-gray-400 [overflow-wrap:anywhere]">{selectedDeck.description}</p>
                </div>
                <button type="button" aria-label="Close deck" onClick={closeDeck} className="grid size-11 shrink-0 place-items-center rounded-lg text-gray-300 hover:bg-white/10"><CloseIcon size={20} /></button>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
                {selectedDeck.items.map(item => <div key={item.id} className="min-w-0">
                    <MediaPoster src={item.imageUrl} alt="" className="aspect-[2/3] w-full rounded-lg object-cover" />
                    <p className="mt-2 text-xs font-semibold text-white [overflow-wrap:anywhere]">{item.title}</p>
                </div>)}
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
                <button type="button" onClick={() => copyDeck(selectedDeck)} className="min-h-11 rounded-lg border border-white/10 px-4 text-xs font-bold text-gray-200"><CopyIcon className="mr-2 inline size-4" aria-hidden="true" />Copy link</button>
                {!readOnly && <button type="button" onClick={() => addDeckToLibrary(selectedDeck)} className={`min-h-11 rounded-lg px-4 text-xs font-bold text-white ${theme.button}`}>Add missing titles to Planned</button>}
            </div>
        </DeckDialog>}
    </div>;
}

export function StatsPage({ db, userId, username }) {
  const [myList, setMyList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedAnimeData, setSelectedAnimeData] = useState(null);
  useEffect(() => {
    setMyList([]); setError(""); setLoading(true);
    if (!db || !userId) { setLoading(false); return; }
    return onSnapshot(collection(db, `artifacts/${appId}/public/data/users/${userId}/animeList`), snapshot => {
      setMyList(snapshot.docs.map(item => ({ ...item.data(), id: item.id })));
      setLoading(false); setError("");
    }, () => { setError("Your statistics could not be loaded. Please reload to retry."); setLoading(false); });
  }, [db, userId]);
  if (loading) return <div className="py-20 text-center text-gray-400" role="status">Loading your stats…</div>;
  if (error) return <div role="alert" className="py-20 text-center text-rose-300">{error}</div>;
  return <><AnalyticsDashboard key={userId} entries={myList} userId={userId} onSelect={setSelectedAnimeData} />{selectedAnimeData && <AnimeDetailsModal key={selectedAnimeData.kitsuId || selectedAnimeData.id} anime={selectedAnimeData} onClose={() => setSelectedAnimeData(null)} db={db} userId={userId} ownerId={userId} username={username} />}</>;
}



function AniListImportPanel({ db, userId, myList, onImported, showToast }) {
  const storageKey = `anilog:anilist-import:${userId}`;
  const [anilistUsername, setAniListUsername] = useState(() => {
    try { return localStorage.getItem(storageKey) || ''; } catch { return ''; }
  });
  const [preview, setPreview] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [error, setError] = useState("");
  const [lastImport, setLastImport] = useState(null);

  const [freshList, setFreshList] = useState(null);
  const importPlan = useMemo(() => planImport(preview?.entries || [], freshList || myList, updateExisting, normalizeTitle), [preview, freshList, myList, updateExisting]);
  const importableEntries = importPlan.filter(item => item.importable).map(item => item.entry);
  const conflictingEntries = importPlan.filter(item => item.reason !== 'Add');

  const statusCounts = useMemo(() => {
    if (!preview) return {};
    return preview.entries.reduce((counts, entry) => {
      counts[entry.status] = (counts[entry.status] || 0) + 1;
      return counts;
    }, {});
  }, [preview]);

  const loadPreview = async (event) => {
    event.preventDefault();
    const cleanName = anilistUsername.trim();
    if (!cleanName) return;
    setLoadingPreview(true);
    setError("");
    setPreview(null);
    try {
      const result = await getAniListUserAnimeList(cleanName);
      if (!result.user) throw new Error("AniList user not found or their anime list is private.");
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
    if (!preview || importing || importableEntries.length === 0) return;
    setImporting(true);
    setError("");
    try {
      const current = await getDocsFromServer(collection(db, `artifacts/${appId}/public/data/users/${userId}/animeList`));
      const currentList = current.docs.map(entry => ({ ...entry.data(), id: entry.id }));
      setFreshList(currentList);
      const plan = planImport(preview.entries, currentList, updateExisting, normalizeTitle);
      const imported = [];
      for (const { entry, importable } of plan) {
        if (!importable) continue;
        const entryRef = doc(db, `artifacts/${appId}/public/data/users/${userId}/animeList`, String(entry.kitsuId));
        const saved = await runTransaction(db, async transaction => {
          const snapshot = await transaction.get(entryRef);
          if (snapshot.exists() && !updateExisting) return null;
          const existing = snapshot.exists() ? snapshot.data() : undefined;
          const payload = importPayload(entry, existing);
          transaction.set(entryRef, payload, { merge: true });
          return { ...existing, ...payload, id: entryRef.id };
        });
        if (saved) imported.push(saved);
      }
      onImported(imported);
      setLastImport({ username: preview.user.name, imported: imported.length, skipped: preview.entries.length - imported.length });
      showToast(`Imported ${imported.length} AniList ${imported.length === 1 ? 'entry' : 'entries'}!`, 'success');
      setPreview(null);
    } catch (importError) {
      console.error("AniList import failed", importError);
      setPreview(null);
      setError("The import stopped before completion. Entries already written are safe; you can run it again to continue.");
      showToast("AniList import could not finish.", 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 backdrop-blur-xl p-8 md:col-span-2">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-blue-400">Move in without starting over</p>
          <h3 className="mt-2 text-2xl font-black text-white">Import from AniList</h3>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-gray-400">Review changes from a public AniList anime list before importing. This won’t change your AniList account.</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-xs text-gray-400">
          Existing AniLog entries are preserved by default.
        </div>
      </div>

      <form onSubmit={loadPreview} className="mt-6 flex flex-col gap-3 sm:flex-row">
        <input
          type="text"
          value={anilistUsername}
          disabled={loadingPreview || importing}
          onChange={event => { setAniListUsername(event.target.value); setPreview(null); setError(''); }}
          placeholder="AniList username"
          className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-black/40 px-5 py-4 text-white placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        />
        <button type="submit" disabled={importing || loadingPreview || !anilistUsername.trim()} className="rounded-2xl bg-blue-600 px-6 py-4 text-sm font-black text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50">
          {loadingPreview ? "Checking…" : "Review Import"}
        </button>
      </form>

      {error && <p className="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>}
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
              <p className="font-black text-white">{preview.user.name} · {preview.entries.length} anime</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(statusCounts).map(([status, count]) => (
                  <span key={status} className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-bold uppercase text-gray-300">{status}: {String(count)}</span>
                ))}
              </div>
            </div>
            <a href={preview.user.siteUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-blue-400 hover:text-blue-300">View on AniList ↗</a>
          </div>

          <div className="mt-5 flex items-center justify-between gap-4 rounded-xl bg-white/5 p-4">
            <label className="flex cursor-pointer items-center gap-3 text-sm text-gray-300">
              <input type="checkbox" checked={updateExisting} disabled={importing} onChange={event => setUpdateExisting(event.target.checked)} className="h-4 w-4 accent-blue-500" />
              Overwrite exact AniList IDs (keep local notes and settings)
            </label>
            <span className="whitespace-nowrap text-xs text-gray-500">{preview.entries.length - importableEntries.length} skipped</span>
          </div>

          {conflictingEntries.length > 0 && <details className="mt-3 rounded-xl border border-amber-500/15 bg-amber-500/[0.04] p-4"><summary className="cursor-pointer text-xs font-bold text-amber-300">Review {conflictingEntries.length} existing matches or duplicates</summary><div className="mt-3 grid gap-2 sm:grid-cols-2">{conflictingEntries.slice(0, 12).map(({ entry, reason }, index) => <div key={`${entry.kitsuId}-${index}`} className="flex items-center justify-between gap-3 rounded-lg bg-black/20 px-3 py-2"><span className="truncate text-xs text-gray-300">{entry.title}</span><span className="shrink-0 text-[9px] font-black uppercase text-amber-300">{reason}</span></div>)}</div>{conflictingEntries.length > 12 && <p className="mt-2 text-[10px] text-gray-600">And {conflictingEntries.length - 12} more matches.</p>}</details>}

          <button onClick={importList} disabled={importing || importableEntries.length === 0} className="mt-4 w-full rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 px-6 py-4 text-sm font-black text-white shadow-lg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
            {importing ? "Importing…" : `Import ${importableEntries.length} ${importableEntries.length === 1 ? 'Entry' : 'Entries'}`}
          </button>
        </div>
      )}
    </div>
  );
}

function LibraryResetPanel({ db, userId, username, onReset, showToast }) {
  const confirmationPhrase = 'DELETE MY LIBRARY';
  const [isOpen, setIsOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [backupReady, setBackupReady] = useState(true);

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
      const [listSnapshot, activitySnapshot] = await Promise.all([
        getDocsFromServer(collection(db, `artifacts/${appId}/public/data/users/${userId}/animeList`)),
        getDocsFromServer(query(collection(db, `artifacts/${appId}/public/data/activity`), where('userId', '==', userId))),
      ]);
      if (backupReady) {
        const fullActivity = await Promise.all(activitySnapshot.docs.map(async activityDoc => {
          const interactions = await getDocsFromServer(collection(activityDoc.ref, 'interactions'));
          return { ...activityDoc.data(), id: activityDoc.id, interactions: interactions.docs.map(item => ({ ...item.data(), id: item.id })) };
        }));
        const fullList = listSnapshot.docs.map(item => ({ ...item.data(), id: item.id }));
        downloadBackup(resetBackup(username, fullList, fullActivity));
      }

      const records = [...listSnapshot.docs, ...activitySnapshot.docs];
      for (let offset = 0; offset < records.length; offset += 400) {
        const chunk = records.slice(offset, offset + 400);
        await runTransaction(db, async transaction => {
          const current = await Promise.all(chunk.map(record => transaction.get(record.ref)));
          if (current.some((record, index) => record.exists() && !snapshotEqual(record, chunk[index]))) {
            throw new Error('Tracking data changed during reset. Download a fresh backup and try again.');
          }
          current.forEach(record => { if (record.exists()) transaction.delete(record.ref); });
        });
      }
      onReset();
      setConfirmation('');
      setIsOpen(false);
      showToast(`Library reset complete. ${listSnapshot.size} entries removed.`, 'success');
    } catch (resetError) {
      console.error('Library reset failed', resetError);
      showToast('Reset stopped. Some entries may already be removed. Download a fresh backup before retrying.', 'error');
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="rounded-xl border border-red-500/20 bg-[#181214] p-8">
      <h3 className="text-xl font-black text-white mb-3 flex items-center gap-3">
        <TrashIcon className="text-red-400" size={20} />
        Reset Library
      </h3>
      <p className="text-xs text-gray-400 leading-relaxed font-medium">Remove your library and tracking activity while keeping your account, profile favorites, and follows. Useful before a clean AniList re-import.</p>
      <button onClick={() => setIsOpen(true)} className="mt-6 w-full py-4 flex items-center justify-center gap-3 bg-red-500/10 border border-red-500/25 rounded-2xl text-sm font-black text-red-300 uppercase tracking-widest transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40">
        <ResetIcon size={18} /> Reset Tracking Data
      </button>

      {isOpen && createPortal(
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/90 p-4 backdrop-blur-xl" onClick={() => !isResetting && setIsOpen(false)}>
          <div className="w-full max-w-lg rounded-xl border border-red-500/25 bg-[#0b0b0d] p-7 shadow-2xl" onClick={event => event.stopPropagation()}>
            <div className="flex items-start gap-4">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-red-500/10 text-red-400"><AlertTriangleIcon /></div>
              <div>
                <h4 className="text-2xl font-black text-white">Start with a clean library?</h4>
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
    </div>
  );
}

export function ProfilePage({ db, userId, username, setUsername, showToast, openUserProfile }) {
  const { theme, setThemeId, viewMode, setViewMode, density, setDensity, showTrail, setShowTrail, showAmbient, setShowAmbient, backdrop, setBackdrop } = useContext(ThemeContext);
  const [newUsername, setNewUsername] = useState(username);
  const [activityData, setActivityData] = useState([]); 
  const [myList, setMyList] = useState([]);
  const [exporting, setExporting] = useState(false);
  const exportPending = useRef(false);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountDataError, setAccountDataError] = useState('');
  const [libraryVisibility, setLibraryVisibility] = useState<LibraryVisibility>('friends');
  const [privacySaving, setPrivacySaving] = useState(false);
  
  const [profileSelection, setProfileSelection] = useState(null);
  const [activeTab, setActiveTab] = useState("settings");

  useEffect(() => {
      if(!db || !userId) return;
      const unsub = onSnapshot(doc(db, `artifacts/${appId}/public/data/users/${userId}`), (doc) => {
          setLibraryVisibility(getLibraryVisibility(doc.data()));
      });
      return () => unsub();
  }, [db, userId]);

  useEffect(() => {
    if (!db || !userId || activeTab === 'settings') return;
    let active = true;
    setAccountLoading(true);
    setAccountDataError('');
    const library = getDocs(collection(db, `artifacts/${appId}/public/data/users/${userId}/animeList`));
    const activity = activeTab === 'overview'
      ? getDocs(query(collection(db, `artifacts/${appId}/public/data/activity`), where('userId', '==', userId), limit(100)))
      : Promise.resolve(null);
    Promise.all([library, activity]).then(([entries, history]) => {
      if (!active) return;
      setMyList(entries.docs.map(entry => ({ ...entry.data(), id: entry.id })));
      if (history) setActivityData(history.docs.map(entry => entry.data()));
    }).catch(() => { if (active) setAccountDataError('Could not load your account data.'); })
      .finally(() => { if (active) setAccountLoading(false); });
    return () => { active = false; };
  }, [db, userId, activeTab]);

  const handleExport = async () => {
    if (exportPending.current) return;
    exportPending.current = true;
    setExporting(true);
    try {
      const { library, activity, decks, profile } = await loadAccountExport(db, appId, userId);
      exportUserData(library, username, activity, { decks, profile, preferences: { libraryVisibility, libraryPublic: libraryVisibility === 'public', theme: theme.id, viewMode, density, backdrop, showAmbient, showTrail } });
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
    if (name === username || name.length < 3 || name.length > 80) return;
    try {
      if (await isUsernameTaken(db, appId, name, userId)) { showToast("Username taken.", 'error'); return; }
      await updateDoc(doc(db, `artifacts/${appId}/public/data/users/${userId}`), { username: name, usernameSearch: usernameSearchKey(name) });
      setUsername(name);
      showToast("Profile Updated!", 'success');
    } catch { showToast('Could not update your username. Please try again.', 'error'); }
  };

  const { catalogue, state: runtimeState } = useFranchiseCatalogue(activeTab === 'overview' ? myList : []);
  const stats = useMemo(() => {
      const summary = analyze(activeTab === 'overview' ? myList : [], {}, false, { catalogue });
      const completed = summary.statuses.completed;
      return { 
          total: myList.length,
          daysWatched: (summary.minutes / 1440).toFixed(1),
          timePending: runtimeState.loading && summary.missingAnimeTime > 0,
          meanScore: summary.mean.toFixed(1),
          completed,
          completionRate: myList.length ? Math.round((completed / myList.length) * 100) : 0
      };
  }, [activeTab, myList, catalogue, runtimeState.loading]);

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
    <div className="max-w-6xl mx-auto space-y-8 pt-6">
      {/* Profile Header & Tabs */}
      <div className="flex flex-col sm:flex-row justify-between items-end pb-4 border-b border-white/10 gap-4">
           <div>
               <div className="flex items-center gap-3">
                   <h2 className="text-4xl font-black text-white tracking-tighter">{username}</h2>
                   <button 
                       onClick={() => openUserProfile({uid: userId, username})}
                       className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors flex items-center gap-1"
                   >
                       <UserIcon size={14} /> Back to profile
                   </button>
               </div>
               <p className="text-gray-400 text-xs mt-2">Account settings · Library: {libraryVisibilityLabels[libraryVisibility]}</p>
           </div>
           <div className="flex flex-wrap gap-1 bg-white/5 p-1 rounded-lg">
               {([['settings', 'Settings'], ['overview', 'Library overview'], ['statistics', 'Statistics'], ['journal', 'Private journal']] as const).map(([tab, label]) => (
                   <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    aria-pressed={activeTab === tab}
                    className={`min-h-10 rounded-lg px-3 text-xs font-bold transition-colors ${activeTab === tab ? 'bg-white text-black' : 'text-gray-300 hover:text-white'}`}
                   >
                       {label}
                   </button>
               ))}
           </div>
      </div>
      {activeTab !== 'settings' && accountDataError && <p role="alert" className="text-sm text-rose-300">{accountDataError}</p>}
      {activeTab !== 'settings' && accountLoading && <p role="status" className="text-sm text-gray-400">Loading account data…</p>}
      {activeTab === 'statistics' && !accountLoading && !accountDataError && <AnalyticsDashboard key={userId} entries={myList} userId={userId} onSelect={setProfileSelection} />}
      {profileSelection && <AnimeDetailsModal key={profileSelection.kitsuId || profileSelection.id} anime={profileSelection} onClose={() => setProfileSelection(null)} db={db} userId={userId} ownerId={userId} username={username} />}
      {activeTab === 'overview' && !accountLoading && !accountDataError && <section className="border-b border-white/10 pb-6"><div className="flex items-center justify-between gap-4 mb-4"><h3 className="text-lg font-semibold">Library activity</h3><button onClick={() => setActiveTab('statistics')} className="text-sm text-cyan-200 hover:text-white">View statistics</button></div><div className="grid grid-cols-2 sm:grid-cols-5 gap-3">{Object.entries(analyze(myList, {}, false, { catalogue }).statuses).map(([status, count]) => <div key={status} className="border-l-2 border-cyan-300/40 pl-3"><p className="text-2xl font-semibold">{count}</p><p className="text-xs text-gray-400 capitalize">{status === 'watching' ? 'Watching / reading' : status}</p></div>)}</div><div className="mt-5 flex flex-wrap gap-3">{myList.filter(entry => entry.status === 'watching').map(entry => <button key={entry.kitsuId || entry.id} onClick={() => setProfileSelection(entry)} className="flex items-center gap-3 text-left min-w-0 max-w-full"><img src={entry.imageUrl} alt="" className="w-10 h-14 object-cover rounded" /><span className="text-sm break-words">{entry.title}</span></button>)}</div></section>}
      
      {activeTab === 'overview' && !accountLoading && !accountDataError && (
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
                <ActivityHeatmap data={activityData} />
            </section>
          </div>
      )}

      {activeTab === 'journal' && !accountLoading && !accountDataError && (
           <JournalView list={myList} />
      )}

      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <AniListImportPanel
              db={db}
              userId={userId}
              myList={myList}
              onImported={(entries) => setMyList(current => {
                const importedIds = new Set(entries.map(entry => String(entry.kitsuId)));
                return [...current.filter(item => !importedIds.has(String(item.kitsuId || item.id))), ...entries];
              })}
              showToast={showToast}
            />
            <div className="p-6 bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl shadow-2xl space-y-6">
                <div>
                    <h3 className="text-xl font-black text-white mb-4">Themes</h3>
                    <div className="grid grid-cols-2 gap-3">
                        {Object.values(THEMES).map(t => (
                            <button 
                                key={t.id} 
                                onClick={() => setThemeId(t.id)}
                                className={`relative p-3 rounded-xl border transition-all overflow-hidden group text-left ${theme.id === t.id ? 'border-white ring-1 ring-white/50' : 'border-white/10 hover:border-white/30'}`}
                            >
                                <div className={`absolute inset-0 bg-gradient-to-br ${t.gradient} opacity-20 group-hover:opacity-30 transition-opacity`}></div>
                                <div className="relative flex items-center justify-between mb-2">
                                    <span className="font-bold text-xs text-white uppercase tracking-wider">{t.name}</span>
                                    {theme.id === t.id && <div className="w-1.5 h-1.5 rounded-full bg-white shadow-[0_0_8px_white]"></div>}
                                </div>
                                <div className={`h-1 w-full rounded-full ${t.progressbar}`}></div>
                            </button>
                        ))}
                    </div>
                </div>
                <div className="border-t border-white/5 pt-5">
                    <h3 className="mb-4 text-sm font-black text-white">Display Preferences</h3>
                    <div className="space-y-3">
                        <label className="block"><span className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-gray-500">Content density</span><span className="grid grid-cols-2 gap-2 rounded-lg bg-black/25 p-1">{['comfortable', 'compact'].map(option => <button type="button" key={option} onClick={() => setDensity(option)} className={`rounded-md px-3 py-2 text-xs font-bold capitalize transition-colors ${density === option ? 'bg-white text-black' : 'text-gray-500 hover:text-white'}`}>{option}</button>)}</span></label>
                        <label className="block"><span className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-gray-500">Default library view</span><span className="grid grid-cols-3 gap-2 rounded-lg bg-black/25 p-1">{['grid', 'list', 'journal'].map(option => <button type="button" key={option} onClick={() => setViewMode(option)} className={`rounded-md px-3 py-2 text-xs font-bold capitalize transition-colors ${viewMode === option ? 'bg-white text-black' : 'text-gray-500 hover:text-white'}`}>{option}</button>)}</span></label>
                        <div role="group" aria-label="Backdrop">
                            <span className="mb-2 block text-xs font-semibold text-gray-400">Backdrop</span>
                            <div className="grid grid-cols-2 gap-2 rounded-lg bg-black/25 p-1">{[['tinted', 'Theme tint'], ['graphite', 'Graphite']].map(([id, label]) => <button key={id} type="button" aria-pressed={backdrop === id} onClick={() => setBackdrop(id)} className={`rounded-md px-3 py-2 text-xs font-semibold ${backdrop === id ? 'bg-white text-black' : 'text-gray-400 hover:text-white'}`}>{label}</button>)}</div>
                        </div>
                        <div className="divide-y divide-white/10 border-y border-white/10">
                            {([['Ambient stars', showAmbient, setShowAmbient], ['Pointer glow', showTrail, setShowTrail]] as const).map(([label, checked, update]) => <label key={label} className="flex items-center justify-between gap-4 py-3 text-sm text-gray-200"><span>{label}</span><input type="checkbox" role="switch" className="anilog-switch" checked={checked} onChange={event => update(event.target.checked)} /></label>)}
                        </div>
                    </div>
                </div>
            </div>

            <div className="space-y-8">
                <div className="p-8 bg-white/5 backdrop-blur-xl border border-white/10 rounded-[2rem] shadow-2xl">
                    <h3 className="text-xl font-black text-white mb-6 flex items-center gap-3">
                        <UserIcon className="text-blue-400" size={20} />
                        Identity
                    </h3>
                    <form onSubmit={handleUpdate} className="space-y-6">
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em]">Display Name</label>
                            <input 
                                type="text" 
                                value={newUsername} 
                                onChange={e => setNewUsername(e.target.value)}
                                className="w-full bg-black/40 border border-white/10 rounded-2xl px-5 py-4 text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all font-medium"
                                placeholder="Enter new username..."
                            />
                        </div>
                        <motion.button 
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            type="submit" 
                            disabled={newUsername === username}
                            className={`w-full py-4 rounded-2xl font-black uppercase tracking-widest text-white shadow-xl transition-all disabled:opacity-50 ${theme.button}`}
                        >
                            Update Profile
                        </motion.button>
                    </form>
                </div>

                <div className="p-8 bg-white/5 backdrop-blur-xl border border-white/10 rounded-[2rem] shadow-2xl">
                    <h3 className="text-xl font-black text-white mb-6 flex items-center gap-3">
                        <ShieldIcon className="text-emerald-400" size={20} />
                        Security & Privacy
                    </h3>
                    <div className="space-y-4 relative z-10">
                        <div className="grid gap-3 rounded-lg border border-white/10 bg-white/5 p-5 sm:grid-cols-[1fr_auto] sm:items-center">
                            <div><label htmlFor="library-visibility" className="text-sm font-bold text-white">Library visibility</label><p id="library-visibility-help" className="mt-1 text-xs text-gray-400">Who can see your tracked titles and stats. Personal notes and journal entries stay private.</p></div>
                            <select id="library-visibility" aria-describedby="library-visibility-help" value={libraryVisibility} disabled={privacySaving} onChange={event => void handleLibraryVisibility(event.target.value as LibraryVisibility)} className="rounded-lg border border-white/15 bg-neutral-900 px-3 py-2 text-sm text-white disabled:opacity-50">
                                {Object.entries(libraryVisibilityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                            </select>
                        </div>
                        <div className="p-5 bg-black/40 rounded-2xl border border-white/5 hover:border-emerald-500/30 transition-colors">
                            <p className="text-sm font-bold text-white mb-1 flex items-center gap-2">
                                <LockIcon size={14} className="text-emerald-500" />
                                Encrypted Session
                            </p>
                            <p className="text-xs text-gray-400 leading-relaxed font-medium">Your session is protected by Firebase Authentication. We never store or see your password.</p>
                        </div>
                        <div className="p-5 bg-black/40 rounded-2xl border border-white/5 hover:border-emerald-500/30 transition-colors">
                            <p className="text-sm font-bold text-white mb-1 flex items-center gap-2">
                                <EyeOffIcon size={14} className="text-emerald-500" />
                                Privacy First
                            </p>
                            <p className="text-xs text-gray-400 leading-relaxed font-medium">Only your public username and anime list are visible to others. Your email remains strictly private.</p>
                        </div>
                        <div className="p-5 bg-black/40 rounded-2xl border border-white/5 hover:border-emerald-500/30 transition-colors">
                            <p className="text-sm font-bold text-white mb-1 flex items-center gap-2">
                                <GlobeIcon size={14} className="text-emerald-500" />
                                Safe Sharing
                            </p>
                            <p className="text-xs text-gray-400 leading-relaxed font-medium">Shared profile URLs do not contain any sensitive API keys or personal identifiers.</p>
                        </div>
                    </div>
                </div>

                <div className="p-8 bg-white/5 backdrop-blur-xl border border-white/10 rounded-[2rem] shadow-2xl">
                    <h3 className="text-xl font-black text-white mb-6 flex items-center gap-3">
                        <DownloadIcon className="text-orange-400" size={20} />
                        Data Portability
                    </h3>
                    <p className="text-xs text-gray-400 mb-6 leading-relaxed font-medium">
                        Download your anime and VN library, including private notes, plus your activity, decks, profile customization, and current display preferences. Keep the file private.
                    </p>
                    <motion.button 
                        whileHover={{ scale: 1.02, backgroundColor: 'rgba(255,255,255,0.1)' }}
                        whileTap={{ scale: 0.98 }}
                        onClick={handleExport}
                        disabled={exporting}
                        aria-busy={exporting}
                        className="w-full py-4 flex items-center justify-center gap-3 bg-white/5 border border-white/10 rounded-2xl text-sm font-black text-white uppercase tracking-widest transition-all"
                    >
                        <DownloadIcon size={18} />
                        {exporting ? 'Preparing export…' : 'Export my data'}
                    </motion.button>
                </div>

                <LibraryResetPanel
                    db={db}
                    userId={userId}
                    username={username}
                    onReset={() => {
                        setMyList([]);
                        setActivityData([]);
                    }}
                    showToast={showToast}
                />
            </div>
        </div>
      )}
      
    </div>
  );
}

function ActivityHeatmap({ data }) {
    const days = useMemo(() => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const d = Array.from({ length: 60 }, (_, index) => {
            const date = new Date(today);
            date.setDate(today.getDate() - (59 - index));
            return { count: 0, key: date.toISOString().slice(0, 10), label: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) };
        });
        const dayMap = new Map(d.map(day => [day.key, day]));
        data.forEach(item => {
             const raw = item.timestamp?.toDate?.() || (item.timestamp ? new Date(item.timestamp) : null);
             if (!raw || Number.isNaN(raw.getTime())) return;
             const key = new Date(raw.getFullYear(), raw.getMonth(), raw.getDate()).toISOString().slice(0, 10);
             const day = dayMap.get(key);
             if (day) day.count++;
        });
        return d;
    }, [data]);

    return (
        <div className="flex gap-1 flex-wrap">
            {days.map((day, i) => {
                let color = "bg-white/5";
                if(day.count > 0) color = "bg-blue-900";
                if(day.count > 2) color = "bg-blue-600";
                if(day.count > 5) color = "bg-blue-400";
                
                return (
                    <motion.div 
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        transition={{ delay: i * 0.01 }}
                        key={i} 
                        className={`w-3 h-3 rounded-sm ${color}`} 
                        title={`${day.label}: ${day.count} ${day.count === 1 ? 'activity' : 'activities'}`}
                    />
                )
            })}
        </div>
    )
}

export function UserProfilePage({ db, currentUserId, currentUsername, targetUser, showToast, setPage, onLogout = undefined, readOnly = false }) {
    const targetUid = targetUser?.uid;
    const targetUsername = targetUser?.username;
    const [visitorPreview, setVisitorPreview] = useState(false);
    const [editingIdentity, setEditingIdentity] = useState(false);
    const identityState = useProfileIdentity(db, appId, targetUid);
    const identity = identityState.identity;
    const visitor = readOnly || visitorPreview || targetUid !== currentUserId;
    const canEditOwnLog = Boolean(currentUserId) && !readOnly && !visitorPreview;
    const [loadedTarget, setLoadedTarget] = useState(null);
    const [list, setList] = useState([]);
    const [myList, setMyList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [status, setStatus] = useState("all");
    const [tab, setTab] = useState("overview"); // 'overview', 'library', 'compare'
    const [selectedAnimeData, setSelectedAnimeData] = useState(null);
    const [selectedOwnerId, setSelectedOwnerId] = useState(null);
    const [mediaFilter, setMediaFilter] = useState('all');
    const [sort, setSort] = useState('updated');
    const [viewMode, setViewMode] = useState('grid');
    const [loadError, setLoadError] = useState('');
    const [activityLoading, setActivityLoading] = useState(true);
    const [activityError, setActivityError] = useState('');
    const [compareLoading, setCompareLoading] = useState(false);
    const [compareError, setCompareError] = useState('');
    const [refresh, setRefresh] = useState(0);
    const [friendBusy, setFriendBusy] = useState(false);
    const [searchQuery, setSearchQuery] = useState(""); 
    const { theme } = useContext(ThemeContext);
    const [isFriend, setIsFriend] = useState(false);
    const [activityData, setActivityData] = useState([]);
    const [libraryPrivate, setLibraryPrivate] = useState(false);
    const [targetLibraryPublic, setTargetLibraryPublic] = useState(false);

    useEffect(() => {
        let isMounted = true;
        setLoadedTarget({ targetUid, currentUserId, readOnly, visitorPreview });
        setList([]);
        setMyList([]);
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
        setTab('overview');
        setStatus('all');
        setMediaFilter('all');
        setSearchQuery('');
        setSort('updated');
        setViewMode('grid');
        if (!targetUid) return;
        const fetchData = async () => {
            try {
                const friendUserSnap = await getDocFromServer(doc(db, `artifacts/${appId}/public/data/users/${targetUid}`));
                if (!isMounted) return;
                const audience = getLibraryVisibility(friendUserSnap.data());
                setTargetLibraryPublic(audience === 'public');
                const targetIsPrivate = visitor && (!friendUserSnap.exists() || audience === 'private'
                    || (audience === 'friends' && (readOnly || visitorPreview || !currentUserId)));
                setLibraryPrivate(targetIsPrivate);
                if (!targetIsPrivate) {
                    const friendSnap = await getDocsFromServer(collection(db, `artifacts/${appId}/public/data/users/${targetUid}/${visitor ? 'publicLibrary' : 'animeList'}`));
                    if (isMounted) {
                        const friendData = friendSnap.docs.map(d => profileEntry({...d.data(), id: d.id}));
                        setList(friendData);
                    }
                }
            } catch (e) {
                if (isMounted) {
                    if (visitor && (e as { code?: string }).code === 'permission-denied') setLibraryPrivate(true);
                    else setLoadError('Unable to load this library. Please try again.');
                }
            } finally {
                if (isMounted) setLoading(false);
            }
        };
        fetchData();
        if (!visitor) {
          const activityQ = query(collection(db, `artifacts/${appId}/public/data/activity`), where('userId', '==', targetUid), orderBy('timestamp', 'desc'), limit(20));
          getDocs(activityQ).then(snapshot => {
            if (isMounted) setActivityData(snapshot.docs.map(d => ({ ...d.data(), id: d.id })));
          }).catch(() => {
            if (isMounted) setActivityError('Recent activity is unavailable.');
          }).finally(() => { if (isMounted) setActivityLoading(false); });
        }
        if (!readOnly && currentUserId) {
            getDoc(doc(db, `artifacts/${appId}/public/data/users/${currentUserId}`)).then(snapshot => {
                if (isMounted) setIsFriend((snapshot.data()?.friends || []).some(friend => (friend.uid || friend) === targetUid));
            }).catch(error => console.error('Unable to load following', error));
        }
        return () => { isMounted = false; };
    }, [db, targetUid, currentUserId, readOnly, refresh, visitorPreview, visitor]);

    useEffect(() => {
        setMyList([]);
        setCompareError('');
        setCompareLoading(false);
        if (tab !== 'compare' || loading || libraryPrivate || loadError || readOnly || !currentUserId || targetUid === currentUserId) return;
        let isMounted = true;
        setCompareLoading(true);
        getDocs(collection(db, `artifacts/${appId}/public/data/users/${currentUserId}/animeList`)).then(snapshot => {
            if (isMounted) setMyList(snapshot.docs.map(d => profileEntry({ ...d.data(), id: d.id })));
        }).catch(() => { if (isMounted) setCompareError('Unable to load comparison.'); })
            .finally(() => { if (isMounted) setCompareLoading(false); });
        return () => { isMounted = false; };
    }, [db, tab, targetUid, currentUserId, readOnly, loading, libraryPrivate, loadError, refresh]);

    const openEntry = (entry) => {
        const id = profileMediaId(entry);
        if (!id || libraryPrivate) return;
        const saved = list.find(item => profileMediaId(item) === id);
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

    const { catalogue, state: runtimeState } = useFranchiseCatalogue(libraryPrivate || loadError ? [] : list);
    const stats = useMemo(() => {
        const summary = analyze(list, {}, false, { catalogue });
        const completed = summary.statuses.completed;
        return { 
            hours: Math.round(summary.minutes / 60),
            timePending: runtimeState.loading && summary.missingAnimeTime > 0,
            daysConsumed: (summary.minutes / 1440).toFixed(1),
            eps: summary.episodes,
            completed,
            completionRate: list.length ? Math.round((completed / list.length) * 100) : 0,
            meanScore: summary.mean.toFixed(1)
        };
    }, [list, catalogue, runtimeState.loading]);

    const compatibility = useMemo(() => {
        if (loading || !myList.length || !list.length || targetUid === currentUserId) return null;
        
        const myIds = new Set(myList.map(a => a.kitsuId));
        const shared = list.filter(a => myIds.has(a.kitsuId));
        
        let scoreDiffSum = 0;
        let scoredCount = 0;
        
        shared.forEach(friendItem => {
             const myItem = myList.find(m => m.kitsuId === friendItem.kitsuId);
             if(friendItem.score > 0 && myItem.score > 0) {
                 scoreDiffSum += Math.abs(friendItem.score - myItem.score);
                 scoredCount++;
             }
        });

        const avgDiff = scoredCount > 0 ? scoreDiffSum / scoredCount : 0;
        const tasteScore = Math.max(0, 100 - (avgDiff * 20));
        
        return {
            sharedCount: shared.length,
            tasteScore: scoredCount > 0 ? tasteScore.toFixed(0) : "N/A",
            sharedList: shared
        };
    }, [list, myList, loading, targetUid, currentUserId]);

    const { items: filtered, counts } = useMemo(() => profileLibrary(list, mediaFilter, status, searchQuery, sort), [list, mediaFilter, status, searchQuery, sort]);
    const statusLabel = (value) => value === 'watching' ? (mediaFilter === 'anime' ? 'Watching' : mediaFilter === 'all' ? 'Watching / Reading' : 'Reading') : value === 'all' ? 'All statuses' : value;
    const openLibrary = (media = 'all', nextStatus = 'all') => { setMediaFilter(media); setStatus(nextStatus); setSearchQuery(''); setSort('updated'); setTab('library'); };

    if(!targetUser) return null;
    if (loadedTarget?.targetUid !== targetUid || loadedTarget?.currentUserId !== currentUserId || loadedTarget?.readOnly !== readOnly || Boolean(loadedTarget?.visitorPreview) !== visitorPreview) return <div role="status" className="mx-auto max-w-5xl pt-6 text-gray-500">Loading profile...</div>;

    return (
  <div className="profile-identity min-w-0 max-w-6xl mx-auto space-y-7 pb-8" style={{ '--profile-accent': ACCENTS[identity.accent] } as React.CSSProperties}>
    {identityState.error && <p role="alert" className="text-amber-300">{identityState.error}</p>}
    {targetUid === currentUserId && !readOnly && <ProfileOwnerTools preview={visitorPreview} busy={loading || identityState.loading || !!identityState.error} onPreview={() => setVisitorPreview(value => !value)} onCustomize={() => setEditingIdentity(true)} onAccount={() => setPage('profile')} onLogout={onLogout} />}
    {editingIdentity && !visitor && <ProfileIdentityEditor db={db} appId={appId} uid={currentUserId} name={targetUsername} initial={identity} revision={identityState.revision} entries={list} libraryPublic={targetLibraryPublic} onClose={() => setEditingIdentity(false)} onSaved={result => { setEditingIdentity(false); showToast(result.cleanupPending ? 'Profile saved. Image cleanup will retry next time.' : 'Profile saved.'); }} />}
    <PublicProfileHeader identity={identity} name={targetUsername} entries={list} stats={stats} privateLibrary={libraryPrivate} loading={loading} tab={tab} onTab={setTab} onBack={() => setPage('social')} onRefresh={() => setRefresh(value => value + 1)} canFollow={targetUid !== currentUserId && currentUserId && !readOnly} following={isFriend} followBusy={friendBusy} onFollow={handleFriendAction} canCompare={targetUid !== currentUserId && currentUserId && !readOnly} />
    {loadError && <p role="alert" className="text-rose-300">{loadError}</p>}
    {libraryPrivate && <div className="border-y border-white/10 py-12 text-center"><LockIcon className="mx-auto h-6 w-6 text-gray-600" /><p className="mt-3 font-semibold text-white">This library isn’t shared with you</p></div>}
    {tab === 'overview' && <div className="flex flex-col gap-9">
      {identity.modules.map(module => <React.Fragment key={module}>
      {module === 'bio' && identity.modules[0] !== 'bio' && identity.bio && <section className="profile-reordered-bio"><h2 className="text-lg font-semibold mb-3">About</h2><ProfileBio text={identity.bio} /></section>}
      {module === 'progress' && (loading ? <p role="status" className="py-12 text-gray-400">Loading profile...</p> : !loadError && !libraryPrivate && <PublicProfileOverview entries={list} stats={stats} onSelect={openEntry} onLibrary={openLibrary} onStats={() => setTab('stats')} />)}
      {(['anime', 'vn', 'characters']).includes(module) && <IdentityShowcase kind={module as 'anime' | 'vn' | 'characters'} identity={identity} />}
      {!visitor && module === 'activity' && <div className="grid lg:grid-cols-2 gap-8 border-t border-white/10 pt-7">
        <section className="min-w-0"><h2 className="text-lg font-semibold mb-4">Recent activity</h2>
          {activityLoading ? <p className="text-sm text-gray-400">Loading activity…</p> : activityError ? <p role="alert" className="text-sm text-gray-400">{activityError}</p> : groupProgressActivity(activityData).slice(0, 5).map(item => {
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
          {!activityLoading && !activityError && !activityData.length && <p className="text-sm text-gray-500">No recent activity.</p>}
        </section>
        <section className="min-w-0"><h2 className="text-lg font-semibold mb-4">Activity</h2><div className="overflow-x-auto">{!activityLoading && !activityError && <ActivityHeatmap data={activityData} />}</div><p className="text-xs text-gray-500 mt-3">Based on the most recent 20 activity events.</p></section>
      </div>}
      </React.Fragment>)}
    </div>}
    {tab === "library" && !libraryPrivate && (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-3">
                        <div aria-label="Media type" className="flex flex-wrap rounded-lg bg-white/5 p-1">{[{ id: 'all', label: 'All media' }, { id: 'anime', label: 'Anime' }, { id: 'manga', label: 'Manga' }, { id: 'vn', label: 'Visual novels' }].map(option => <button key={option.id} aria-pressed={mediaFilter === option.id} onClick={() => setMediaFilter(option.id)} className={`rounded px-3 py-2 text-xs font-bold ${mediaFilter === option.id ? 'bg-white text-black' : 'text-gray-400 hover:text-white'}`}>{option.label}</button>)}</div>
                        <div className="relative min-w-0 flex-[1_1_12rem]"><SearchIcon size={14} className="pointer-events-none absolute left-3 top-3 text-gray-400" /><input aria-label="Search profile library" value={searchQuery} onChange={event => setSearchQuery(event.target.value)} placeholder="Search library..." className="w-full min-w-0 rounded-lg border border-white/10 bg-white/5 py-2 pl-9 pr-3 text-sm text-white" /></div>
                        <select aria-label="Sort library" value={sort} onChange={event => setSort(event.target.value)} className="rounded-lg border border-white/10 bg-[#0f111a] p-2 text-sm text-white"><option value="updated">Recently updated</option><option value="title">Title</option><option value="score">Highest score</option></select>
                        <div className="flex gap-1">{[{ id: 'grid', Icon: ViewGridIcon }, { id: 'list', Icon: ViewListIcon }].map(({ id, Icon }) => <button key={id} onClick={() => setViewMode(id)} aria-label={`${id} view`} title={`${id === 'grid' ? 'Grid' : 'List'} view`} aria-pressed={viewMode === id} className={`rounded-lg p-2 ${viewMode === id ? 'bg-white text-black' : 'bg-white/5 text-gray-400'}`}><Icon size={18} /></button>)}</div>
                    </div>
                    <div className="flex flex-wrap gap-2 border-b border-white/5 pb-4">{PROFILE_STATUSES.map(value => <button key={value} onClick={() => setStatus(value)} aria-pressed={status === value} className={`rounded-lg px-3 py-2 text-xs font-bold capitalize ${status === value ? 'bg-[#3db4f2] text-black' : 'bg-white/5 text-gray-400 hover:text-white'}`}>{statusLabel(value)} <span className="ml-1 opacity-70">{counts[value]}</span></button>)}</div>
                    <p className="text-xs text-gray-500" aria-live="polite">{filtered.length} {filtered.length === 1 ? 'title' : 'titles'}</p>
                    <div className={viewMode === 'grid' ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-6' : 'space-y-2'}>
                        {loading && <p className="text-gray-500 col-span-full">Loading library...</p>}
                        {!loading && filtered.map(a => <div key={a.id} className="min-w-0">
                            <AnimeCard anime={a} onCardClick={() => openEntry(a)} viewMode={viewMode} />
                            {(profileIsVn(a) ? !(Number(a.watchedEpisodes) > 0) : !(Number(a.totalEpisodes || a.episodeCount || a.attributes?.episodeCount || (profileMediaType(a) === 'manga' && a.watchedEpisodes)) > 0)) && <p className="mt-1 px-1 text-xs text-gray-400">{profileProgress(a)}</p>}
                        </div>)}
                        {!loading && !loadError && filtered.length === 0 && <p className="col-span-full text-center text-gray-500 py-20 font-medium">No matching titles.</p>}
                    </div>
                </div>
            )}
    {tab === 'stats' && !libraryPrivate && !loadError && (loading ? <p role="status" className="py-12 text-gray-400">Loading statistics…</p> : <AnalyticsDashboard key={targetUid} entries={list} userId={targetUid} title={visitor ? `${targetUsername}'s Statistics` : 'Your Stats'} editableGroups={!visitor} onSelect={openEntry} />)}
    {tab === "compare" && !libraryPrivate && !readOnly && currentUserId && targetUid !== currentUserId && (
                <div className="space-y-6">
                    {compareLoading && <p role="status" className="text-gray-400">Loading comparison...</p>}
                    {compareError && <p role="alert" className="text-red-300">{compareError}</p>}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="bg-white/5 p-8 rounded-3xl border border-white/5 text-center">
                            <p className="text-gray-400 text-xs font-bold uppercase mb-2 tracking-widest">Shared Titles</p>
                            <p className="text-5xl font-black text-white">{compatibility?.sharedCount || 0}</p>
                        </div>
                        <div className="bg-white/5 p-8 rounded-3xl border border-white/5 text-center">
                            <p className="text-gray-400 text-xs font-bold uppercase mb-2 tracking-widest">Taste Match</p>
                            <p className={`text-5xl font-black ${Number(compatibility?.tasteScore) > 80 ? "text-green-400" : "text-blue-400"}`}>{compatibility && compatibility.tasteScore !== 'N/A' ? `${compatibility.tasteScore}%` : 'N/A'}</p>
                        </div>
                    </div>
                    
                    <h4 className="text-white font-bold mb-4 flex items-center gap-2 text-xl"><HeartIcon className="text-red-500" /> Shared Titles</h4>
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4">
                        {compatibility?.sharedList.length > 0 ? (
                            compatibility.sharedList.map(a => (
                                <div key={a.id}>
                                    <AnimeCard anime={a} onCardClick={() => openEntry(a)} viewMode="grid" />
                                    {profileMediaType(a) === 'manga' && <p className="mt-1 text-xs text-gray-400">Manga</p>}
                                    <div className="flex justify-between text-xs px-2 mt-2 font-bold bg-white/5 p-2 rounded-lg">
                                        <span className="text-gray-400">Them: <span className="text-white">{a.score || '-'}</span></span>
                                        <span className="text-gray-400">You: <span className="text-white">{myList.find(m => m.kitsuId === a.kitsuId)?.score || '-'}</span></span>
                                    </div>
                                </div>
                            ))
                        ) : (
                            <p className="text-gray-500 text-sm col-span-full">{compareLoading ? 'Loading shared titles...' : compareError || 'No shared titles found.'}</p>
                        )}
                    </div>
                </div>
            )}
    {selectedAnimeData && selectedOwnerId === targetUid && !libraryPrivate && (
                <AnimeDetailsModal
                    key={selectedAnimeData.kitsuId || selectedAnimeData.id}
                    anime={selectedAnimeData} 
                    onClose={() => { setSelectedAnimeData(null); setSelectedOwnerId(null); }}
                    db={db} 
                    userId={currentUserId} 
                    ownerId={canEditOwnLog ? currentUserId : selectedOwnerId}
                    username={currentUsername}
                    readOnly={!canEditOwnLog}
                    hideFollowing={visitorPreview || readOnly}
                    sharedProgress={visitor && canEditOwnLog ? {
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
