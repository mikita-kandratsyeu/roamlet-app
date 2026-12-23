import { version as appVersion } from '../../package.json';
import { Button } from './components/ui/button';
import { GlobalErrorHandlers } from './components/GlobalErrorHandlers';
import { Toaster } from './components/ui/sonner';
import { Notification } from './components/Notification';
import { RoutingStatusNotice } from './components/RoutingStatusNotice';
import { toast } from 'sonner';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Slider } from './components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from './components/ui/toggle-group';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './components/ui/dropdown-menu';
import { Badge } from './components/ui/badge';
import { Alert } from './components/ui/alert';
import { Card } from './components/ui/card';
import { waypointKind } from './components/waypointStyle';
import { useTranslation } from 'react-i18next';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
} from 'react';
import { useRouteEditor } from './hooks/useRouteEditor';
import { usePointRouting } from './hooks/usePointRouting';
import { useRoutingToast } from './hooks/useRoutingToast';
import { useManualDetour } from './hooks/useManualDetour';
import { ManualDetourToolbar } from './components/ManualDetourToolbar';
import { PlannerTools } from './components/PlannerTools';
import { AiConnection } from './components/AiConnection';
import { useRouteChatResize } from './hooks/useRouteChatResize';
import { CHAT_POINT_LIMIT } from '../../shared/ai-chat.mjs';
import { TimeScenarioDialog } from './components/TimeScenarioDialog';
import { RouteDetailsDialog } from './components/RouteDetailsDialog';
import { useAiConnection } from './hooks/useAiConnection';
import { PlannerPanel } from './components/PlannerPanel';
import { PlannerDetails } from './components/PlannerDetails';
import { RouteStopList } from './components/RouteStopList';
import { PlannerChoice } from './components/PlannerChoice';
import { CoordinateInput, type CoordinateInputHandle } from './components/CoordinateInput';
import { PlaceSearch } from './components/PlaceSearch';
import { DraftPrompt } from './components/DraftPrompt';
import { OnboardingDialog } from './components/OnboardingDialog';
import { useOnboarding } from './hooks/useOnboarding';
import { initialEditor, newIdentity, withEditorSchedule } from './domain/editorSnapshot';
import { estimatePersonalTime } from './domain/time';
import { draftWriter, loadDraft, type DraftRecord } from './domain/drafts';
import { loadPreferences, savePreferences } from './domain/preferences';
import { optionalLazy } from './components/OptionalPanel';
import { deviceTimeZone } from './domain/zonedTime';
import { ClimbAnalysis } from './components/ClimbAnalysis';
import { RouteSchedule } from './components/RouteSchedule';
import { RouteWeather } from './components/RouteWeather';
import { Statistics, formatTimeRange } from './components/Statistics';
import { formatDistance, formatDuration } from './domain/format';
import {
  Crosshair,
  MapPin,
  MapPinPlus,
  Plus,
  ArrowDownUp,
  ArrowUp,
  ArrowDown,
  X,
  FileOutput,
  Timer,
  BotMessageSquare,
  FileUp,
  Trash2,
  Bookmark,
  Sparkles,
  Check,
  Pencil,
  LoaderCircle,
  Info,
  PanelLeftOpen,
  PanelLeftClose,
  Route as RouteIcon,
  Ruler,
  WifiOff,
  MoreHorizontal,
} from 'lucide-react';
import type { Activity, Coordinate, PlannedRoute, RoutingResult, Waypoint } from './domain/types';
import { useGpxImport } from './hooks/useGpxImport';
import { RouteDescription } from './components/RouteDescription';
import { calculateStats } from './domain/stats';
import { MANUAL_STOP_LIMIT } from './domain/manualRoute';
import {
  AUTOMATIC_POINT_LIMIT,
  reverseWaypoints,
  reorderWaypoints,
  insertWaypoint,
} from './domain/waypointLegs';
import { isRouteResultCurrent, routingCalculationKey } from './domain/editorRouting';
import { DEFAULT_ROUTING_OPTIONS } from './domain/routingOptions';
import { routeSectionSegments } from './domain/routeInsertion';
type PlanningMode = 'point' | 'loop' | 'manual';
import {
  bikeEditorPatch,
  bikeForNewRoute,
  cyclingProfileForBikeType,
  cyclingProfileLabelKey,
  type Bike,
} from './domain/bike';
import { getBike, listBikes, saveRoute } from './domain/storage';
import { BikeTypeIcon, bikeTypeLabelKey } from './components/BikeTypeIcon';
import { Garage } from './components/Garage';
import {
  checkRoutingConfiguration,
  routingDiagnostics,
  routingProvider,
  type RoutingDiagnostics,
} from './services/routing';
import { RouteMap } from './components/RouteMap';
import './route-editing.css';
import './components/AiRouteChat.css';
import { Dialog } from './components/Dialog';
import { HeaderMenu } from './components/HeaderMenu';
import { PwaDialog } from './components/PwaDialog';
import { usePwa } from './hooks/usePwa';
import i18n, { formatNumber, translateMessage } from './i18n';
import { routeNameSuggestionKey } from './domain/routeName';

const Library = optionalLazy<ComponentProps<typeof import('./components/Library').Library>>(
  () => import('./components/Library').then(({ Library }) => ({ default: Library })),
  'screen',
);
const ComparisonScreen = optionalLazy<
  ComponentProps<typeof import('./components/ComparisonScreen').ComparisonScreen>
>(
  () =>
    import('./components/ComparisonScreen').then(({ ComparisonScreen }) => ({
      default: ComparisonScreen,
    })),
  'screen',
  'Loading panel…',
  'Compare saved routes',
  'Back to routes',
);
const ExportDialog = optionalLazy<
  ComponentProps<typeof import('./components/ExportDialog').ExportDialog>
>(
  () => import('./components/ExportDialog').then(({ ExportDialog }) => ({ default: ExportDialog })),
  'dialog',
  'Export route',
);
const AiRouteChat = optionalLazy<
  ComponentProps<typeof import('./components/AiRouteChat').AiRouteChat>
>(
  () => import('./components/AiRouteChat').then(({ AiRouteChat }) => ({ default: AiRouteChat })),
  'route-chat',
);
const AiRouteReview = optionalLazy<
  ComponentProps<typeof import('./components/AiRouteReview').AiRouteReview>
>(
  () =>
    import('./components/AiRouteReview').then(({ AiRouteReview }) => ({ default: AiRouteReview })),
  'dialog',
  'Quick route review',
);
const StorageConnections = optionalLazy<
  ComponentProps<typeof import('./components/StorageConnections').StorageConnections>
>(
  () =>
    import('./components/StorageConnections').then(({ StorageConnections }) => ({
      default: StorageConnections,
    })),
  'screen',
  'Loading panel…',
  'Connections',
);

const emptySegments: Coordinate[][] = [];
const cyclingChoices = [
  { value: 'cycling-regular', label: 'Regular cycling' },
  { value: 'cycling-road', label: 'Road cycling' },
  { value: 'cycling-mountain', label: 'Mountain biking' },
  { value: 'cycling-gravel', label: 'Gravel cycling' },
] as const;
const sectionChoices = [
  { value: 'automatic', label: 'Road/path routing' },
  { value: 'direct', label: 'Direct line — unverified' },
] as const;
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please try again.';
interface Confirmation {
  title: string;
  text: string;
  label: string;
  action: () => void;
  secondaryAction?: {
    label: string;
    action: () => void;
    disabled: boolean;
    description: string;
  };
}

export default function App() {
  const { t } = useTranslation();
  const [preferences] = useState(loadPreferences);
  const [timeSyncRevision, setTimeSyncRevision] = useState(0);
  const [editorInitial] = useState(() => ({
    ...initialEditor(),
    name: i18n.t(routeNameSuggestionKey()),
    activity: preferences.activity,
    planningMode: preferences.planningMode,
    automaticMode: preferences.planningMode === 'loop' ? ('loop' as const) : ('point' as const),
    targetKm: preferences.targetKm,
    speeds: preferences.speeds,
    stopsMinutes: preferences.stopsMinutes,
    fitness: preferences.fitness,
    routingOptions: preferences.routingOptions,
    selectedBikeId:
      preferences.activity === 'cycling' && preferences.defaultBikeId
        ? preferences.defaultBikeId
        : preferences.selectedBikeId,
  }));
  const editor = useRouteEditor(editorInitial);
  const {
    importFile,
    importing,
    cancelImport,
    prepareManualRoute,
    preparingManualRoute,
    cancelManualRoutePreparation,
  } = useGpxImport(editor.snapshot);
  const [applyingManualRoute, startManualRouteTransition] = useTransition();
  const preparingGpxRoute = preparingManualRoute || applyingManualRoute;
  const {
    activity,
    setActivity,
    waypoints,
    setWaypoints,
    result,
    setResult,
    mode,
    setMode,
    planningMode,
    setPlanningMode,
    setAutomaticMode,
    name,
    setName,
    description,
    setDescription,
    targetKm,
    setTargetKm,
    speeds,
    setSpeeds,
    stopsMinutes,
    setStopsMinutes,
    fitness,
    setFitness,
    surface,
    setSurface,
    routingOptions,
    setRoutingOptions,
    routeStale,
    setRouteStale,
    selectedBikeId,
    setSelectedBikeId,
  } = editor;
  const [garageBikes, setGarageBikes] = useState<Bike[]>([]);
  const selectedGarageBike = useMemo(
    () => (selectedBikeId ? garageBikes.find((bike) => bike.id === selectedBikeId) : undefined),
    [garageBikes, selectedBikeId],
  );
  const garageBikeLocksPlanner = activity === 'cycling' && Boolean(selectedGarageBike);
  const [panelHidden, setPanelHidden] = useState(preferences.panelHidden);
  const hidePlannerButton = useRef<HTMLButtonElement>(null);
  const showPlannerButton = useRef<HTMLButtonElement>(null);
  const plannerFocusRequested = useRef(false);
  useEffect(() => {
    if (!plannerFocusRequested.current) return;
    plannerFocusRequested.current = false;
    (panelHidden ? showPlannerButton : hidePlannerButton).current?.focus({ preventScroll: true });
  }, [panelHidden]);
  const automaticMode = editor.snapshot.automaticMode ?? 'point';
  const stopLimit = planningMode === 'manual' ? MANUAL_STOP_LIMIT : AUTOMATIC_POINT_LIMIT;
  const manualRouteClosed =
    waypoints.length > 1 &&
    waypoints[0].coordinate[0] === waypoints.at(-1)?.coordinate[0] &&
    waypoints[0].coordinate[1] === waypoints.at(-1)?.coordinate[1];
  const canAddStop = planningMode !== 'loop' && waypoints.length < stopLimit;
  const canReverseStops = planningMode !== 'loop' && waypoints.length > 1;
  const stopActionCount =
    Number(canAddStop) + Number(canReverseStops) + Number(waypoints.length > 0);
  const showStopActionLabels = stopActionCount < 3;
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [routeRevision, setRouteRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    text: string;
    error: boolean;
    kind?: 'routing' | 'map';
    requestId?: string;
    status?: number;
    outcome?: RoutingDiagnostics['outcome'];
  } | null>(null);
  const [serviceStatus, setServiceStatus] = useState<{
    diagnostics: RoutingDiagnostics;
    state: 'configured' | 'not-configured' | 'unavailable' | 'limited';
  } | null>(null);
  const [checkingRoutingStatus, setCheckingRoutingStatus] = useState(false);
  const reportRoutingHealth = useCallback((diagnostics: RoutingDiagnostics) => {
    setServiceStatus({
      diagnostics,
      state:
        diagnostics.outcome === 'limited'
          ? 'limited'
          : diagnostics.outcome === 'not-configured'
            ? 'not-configured'
            : diagnostics.outcome === 'available'
              ? 'configured'
              : 'unavailable',
    });
  }, []);
  const [mapRetryToken, setMapRetryToken] = useState(0);
  const [searchTarget, setSearchTarget] = useState<string | null>(null);
  const [selectedWaypointId, setSelectedWaypointId] = useState<string | null>(null);
  const [stopRevealToken, setStopRevealToken] = useState(0);
  const [focusWaypointToken, setFocusWaypointToken] = useState(0);
  const [elevationCoordinate, setElevationCoordinate] = useState<Coordinate | null>(null);
  const [elevationOpen, setElevationOpen] = useState<boolean | undefined>(undefined);
  const [fitToken, setFitToken] = useState(0);
  function selectWaypoint(id: string, focusMap = false) {
    setSelectedWaypointId(id);
    if (focusMap) setFocusWaypointToken((token) => token + 1);
    else {
      setPanelHidden(false);
      setCollapsed(false);
      setStopRevealToken((token) => token + 1);
    }
  }
  function replaceWaypoint(id: string) {
    const point = waypoints.find((waypoint) => waypoint.id === id);
    if (!point) return;
    selectWaypoint(id);
    setSearchTarget(id);
    searchInput.current?.setCoordinate(point.coordinate);
    searchInput.current?.focus();
    requestAnimationFrame(() => searchInput.current?.focus());
  }
  useEffect(() => {
    if (selectedWaypointId && !waypoints.some((point) => point.id === selectedWaypointId))
      setSelectedWaypointId(null);
  }, [waypoints, selectedWaypointId]);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [connectionsOpen, setConnectionsOpen] = useState(() =>
    ['github', 'google-drive', 'google-calendar'].includes(
      new URLSearchParams(window.location.search).get('connectors') || '',
    ),
  );
  const secondaryScreenOpen = libraryOpen || garageOpen || connectionsOpen;
  const [comparisonRoutes, setComparisonRoutes] = useState<PlannedRoute[]>([]);
  const [climbSegments, setClimbSegments] = useState<Coordinate[][]>([]);
  const mainNavigation = useRef<HTMLElement>(null);
  const libraryReturnFocus = useRef<HTMLElement | null>(null);
  const libraryWasOpen = useRef(false);
  function openLibrary() {
    libraryReturnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setLibraryOpen(true);
  }
  function closeLibrary() {
    setLibraryOpen(false);
  }
  function openGarage() {
    libraryReturnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setGarageOpen(true);
  }
  function closeGarage() {
    setGarageOpen(false);
    void listBikes()
      .then(setGarageBikes)
      .catch(() => undefined);
  }
  useEffect(() => {
    let active = true;
    void listBikes()
      .then((bikes) => {
        if (!active) return;
        setGarageBikes(bikes);
        const defaults = loadPreferences();
        if (defaults.defaultBikeId && !bikes.some((bike) => bike.id === defaults.defaultBikeId))
          savePreferences({ defaultBikeId: null });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (seededDefaultBike.current || garageBikes.length === 0) return;
    const defaults = loadPreferences();
    if (defaults.activity !== 'cycling' || !defaults.defaultBikeId) {
      seededDefaultBike.current = true;
      return;
    }
    const bike = bikeForNewRoute(garageBikes, defaults.defaultBikeId);
    seededDefaultBike.current = true;
    if (!bike) {
      if (
        selectedBikeId === defaults.defaultBikeId &&
        !dirty &&
        !result &&
        waypoints.length === 0 &&
        mode !== 'snapshot'
      )
        setSelectedBikeId(null);
      return;
    }
    if (dirty || result || waypoints.length > 0 || mode === 'snapshot') return;
    const patch = bikeEditorPatch(bike, speeds, routingOptions);
    if (
      selectedBikeId === patch.selectedBikeId &&
      speeds.cycling === patch.speeds.cycling &&
      routingOptions.cyclingProfile === patch.routingOptions.cyclingProfile
    )
      return;
    setSelectedBikeId(patch.selectedBikeId);
    setSpeeds(patch.speeds);
    setRoutingOptions(patch.routingOptions);
    setTimeSyncRevision((revision) => revision + 1);
  }, [
    garageBikes,
    dirty,
    result,
    waypoints.length,
    mode,
    selectedBikeId,
    speeds,
    routingOptions,
    setSelectedBikeId,
    setSpeeds,
    setRoutingOptions,
  ]);
  function openConnections() {
    libraryReturnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setConnectionsOpen(true);
  }
  const [saveOpen, setSaveOpen] = useState(false);
  const [exportRoute, setExportRoute] = useState<PlannedRoute | null>(null);
  const [aiReviewOpen, setAiReviewOpen] = useState(false);
  const [aiChatOpen, setAiChatOpen] = useState<boolean | null>(null);
  const [initialRouteReview, setInitialRouteReview] = useState<{
    question: string;
    review: string;
  } | null>(null);
  const [aiChatFocus, setAiChatFocus] = useState<{
    route: PlannedRoute;
    segments: Coordinate[][];
    token: number;
  } | null>(null);
  const [aiChatPreview, setAiChatPreview] = useState<{
    base: readonly Waypoint[];
    points: Waypoint[];
    coordinates: Coordinate[];
    token: number;
    origin?: 'reverse';
  } | null>(null);
  const aiChatTrigger = useRef<HTMLButtonElement>(null);
  const [timeScenarioRoute, setTimeScenarioRoute] = useState<PlannedRoute | null>(null);
  const routeActionsTrigger = useRef<HTMLButtonElement>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [pwaOpen, setPwaOpen] = useState(false);
  const pwa = usePwa();
  const [collapsed, setCollapsed] = useState(preferences.collapsed);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  useEffect(() => {
    if (libraryWasOpen.current && !secondaryScreenOpen) {
      const previous = libraryReturnFocus.current;
      const target =
        previous?.isConnected && !previous.closest('[hidden], [inert], [aria-hidden="true"]')
          ? previous
          : mainNavigation.current?.querySelector<HTMLButtonElement>('.header-menu-trigger');
      queueMicrotask(() =>
        (confirmation ? confirmationCancel.current : target)?.focus({ preventScroll: true }),
      );
    }
    libraryWasOpen.current = secondaryScreenOpen;
  }, [secondaryScreenOpen, confirmation]);
  const [alternatives, setAlternatives] = useState<RoutingResult[]>([]);
  const [selectedAlternative, setSelectedAlternative] = useState(-1);
  const routeIdentity = { current: editor.identity };
  const fileInput = useRef<HTMLInputElement>(null);
  const routeNameInput = useRef<HTMLInputElement>(null);
  const confirmationCancel = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<CoordinateInputHandle>(null);
  const request = useRef<AbortController | null>(null);
  const defaultRouteToken = useRef(0);
  const seededDefaultBike = useRef(false);
  const fail = (text: string, kind?: 'routing' | 'map') => setNotice({ text, error: true, kind });
  const [draft, setDraft] = useState<DraftRecord | null>(null);
  const [draftChecked, setDraftChecked] = useState(false);
  const onboarding = useOnboarding(draftChecked, Boolean(draft) || secondaryScreenOpen);
  const [draftError, setDraftError] = useState(false);
  const [writer] = useState(() => draftWriter(() => setDraftError(true)));
  const latestSnapshot = useRef(editor.snapshot);
  latestSnapshot.current = editor.snapshot;
  const [online, setOnline] = useState(navigator.onLine);
  const {
    connection: aiConnection,
    changeConnection: setAiConnection,
    restoreError: aiRestoreError,
  } = useAiConnection(online);
  const offlineAutomatic = !online && planningMode !== 'manual';
  const detour = useManualDetour(
    waypoints,
    mode === 'manual' &&
      planningMode === 'point' &&
      !offlineAutomatic &&
      !busy &&
      !routeStale &&
      !libraryOpen,
  );
  const drawingDetour = !!detour.active;
  const detourSectionIndex = detour.active?.index;
  const detourFitSegments = useMemo(() => {
    if (detourSectionIndex === undefined) return undefined;
    const section = routeSectionSegments(
      result?.segments ?? emptySegments,
      waypoints,
      detourSectionIndex,
    );
    return section.length
      ? section
      : [[waypoints[detourSectionIndex].coordinate, waypoints[detourSectionIndex + 1].coordinate]];
  }, [detourSectionIndex, result?.segments, waypoints]);
  const detourSegments = useMemo(
    () => (detour.active ? [detour.active.points.map((point) => point.coordinate)] : null),
    [detour.active],
  );
  const detourLocks = useMemo(
    () =>
      detour.active ? [detour.active.points[0].id, detour.active.points.at(-1)!.id] : undefined,
    [detour.active],
  );
  const detourBackground = useMemo(
    () =>
      drawingDetour && result
        ? [{ segments: result.segments, color: '#949494', dashed: false }]
        : undefined,
    [drawingDetour, result],
  );
  const wasDrawingDetour = useRef(false);
  useEffect(() => {
    if (wasDrawingDetour.current && !drawingDetour) setPanelHidden(false);
    wasDrawingDetour.current = drawingDetour;
  }, [drawingDetour]);
  const checkConnection = () => setOnline(navigator.onLine);
  useEffect(() => {
    let active = true;
    loadDraft()
      .then((value) => {
        if (active) {
          setDraft(value);
          setDraftChecked(true);
        }
      })
      .catch(() => {
        if (active) {
          setDraftError(true);
          setDraftChecked(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (draftChecked && !draft && dirty) writer.schedule(editor.snapshot, true);
  }, [draftChecked, draft, dirty, editor.snapshot, writer]);
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden') void writer.flush();
    };
    document.addEventListener('visibilitychange', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      writer.cancel();
    };
  }, [writer]);
  const writingPreferences = useRef(false);
  const applyingPreferences = useRef(false);
  const previousSettings = useRef({
    activity,
    planningMode,
    targetKm,
    speeds,
    stopsMinutes,
    fitness,
    routingOptions,
    panelHidden,
    collapsed,
  });
  useEffect(() => {
    const current = {
      activity,
      planningMode,
      targetKm,
      speeds,
      stopsMinutes,
      fitness,
      routingOptions,
      panelHidden,
      collapsed,
    };
    const patch = Object.fromEntries(
      Object.entries(current).filter(
        ([key, value]) =>
          JSON.stringify(value) !==
          JSON.stringify(previousSettings.current[key as keyof typeof current]),
      ),
    );
    previousSettings.current = current;
    if (applyingPreferences.current) {
      applyingPreferences.current = false;
      return;
    }
    if (!Object.keys(patch).length) return;
    writingPreferences.current = true;
    savePreferences(patch);
    writingPreferences.current = false;
  }, [
    activity,
    planningMode,
    targetKm,
    speeds,
    stopsMinutes,
    fitness,
    routingOptions,
    panelHidden,
    collapsed,
  ]);
  useEffect(() => {
    const apply = (event: Event) => {
      if (writingPreferences.current) return;
      const detail = (event as CustomEvent<{ reset?: boolean; patch?: Record<string, unknown> }>)
        .detail;
      if (
        detail?.patch &&
        !detail.reset &&
        !Object.keys(detail.patch).some((key) =>
          [
            'activity',
            'planningMode',
            'targetKm',
            'speeds',
            'stopsMinutes',
            'fitness',
            'routingOptions',
            'selectedBikeId',
            'panelHidden',
            'collapsed',
          ].includes(key),
        )
      )
        return;
      const next = loadPreferences();
      if (
        !detail ||
        detail.reset ||
        Object.keys(detail.patch ?? {}).some((key) => key === 'speeds' || key === 'stopsMinutes')
      )
        setTimeSyncRevision((revision) => revision + 1);
      applyingPreferences.current = true;
      if (!dirty && !result) {
        editor.routingAllowed.current = false;
        setActivity(next.activity);
        setRoutingOptions(next.routingOptions);
        setSelectedBikeId(next.selectedBikeId);
      }
      setSpeeds(next.speeds);
      setStopsMinutes(next.stopsMinutes);
      setFitness(next.fitness);
      if (detail?.reset) setSurface('unknown');
      setPanelHidden(next.panelHidden);
      setCollapsed(next.collapsed);
      setTargetKm(next.targetKm);
      if (!dirty && !result && mode !== 'snapshot') {
        setPlanningMode(next.planningMode);
        if (next.planningMode !== 'manual') setAutomaticMode(next.planningMode);
      }
    };
    const connection = () => setOnline(navigator.onLine);
    window.addEventListener('roamlet-preferences-change', apply);
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    return () => {
      window.removeEventListener('roamlet-preferences-change', apply);
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
    };
  }, [
    mode,
    dirty,
    result,
    setActivity,
    setRoutingOptions,
    setSelectedBikeId,
    setSpeeds,
    setStopsMinutes,
    setFitness,
    setSurface,
    setTargetKm,
    setPlanningMode,
    setAutomaticMode,
    editor.routingAllowed,
  ]);
  function selectGarageBike(value: string) {
    defaultRouteToken.current += 1;
    if (value === '__none__') {
      setSelectedBikeId(null);
      savePreferences({ selectedBikeId: null });
      return;
    }
    const bike = garageBikes.find((item) => item.id === value);
    if (!bike) return;
    const patch = bikeEditorPatch(bike, speeds, routingOptions);
    setSelectedBikeId(patch.selectedBikeId);
    setSpeeds(patch.speeds);
    setRoutingOptions(patch.routingOptions);
    setTimeSyncRevision((revision) => revision + 1);
    savePreferences({
      selectedBikeId: patch.selectedBikeId,
      speeds: patch.speeds,
      routingOptions: patch.routingOptions,
    });
  }
  function travelHistory(direction: 'undo' | 'redo') {
    if (drawingDetour) {
      detour[direction]();
      return;
    }
    if (direction === 'undo' ? !editor.canUndo : !editor.canRedo) return;
    const changesGeometry =
      direction === 'undo' ? editor.undoChangesGeometry : editor.redoChangesGeometry;
    if (!changesGeometry) {
      editor[direction]();
      setDirty(true);
      return;
    }
    request.current?.abort();
    setBusy(false);
    setAlternatives([]);
    setSelectedAlternative(-1);
    editor[direction]();
    setDirty(true);
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        secondaryScreenOpen ||
        document.querySelector('[role="dialog"], dialog[open], .global-map-loader')
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || target.closest('input, textarea, select'))
      )
        return;
      if (drawingDetour && event.key === 'Escape') {
        event.preventDefault();
        finishDetour(false);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.altKey) {
        event.preventDefault();
        travelHistory(event.shiftKey ? 'redo' : 'undo');
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  useEffect(() => {
    if (!online) setNotice((current) => (current?.kind ? null : current));
  }, [online]);
  async function recheckRoutingConfiguration() {
    if (!online || checkingRoutingStatus) return;
    const controller = new AbortController();
    setCheckingRoutingStatus(true);
    try {
      const { available, diagnostics } = await checkRoutingConfiguration(controller.signal);
      setServiceStatus({
        diagnostics,
        state: !available
          ? 'not-configured'
          : diagnostics.outcome === 'unavailable'
            ? 'unavailable'
            : 'configured',
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      const diagnostics = routingDiagnostics(error) ?? { outcome: 'unavailable' as const };
      setServiceStatus({ diagnostics, state: 'unavailable' });
      setNotice({
        text: errorMessage(error),
        error: true,
        kind: 'routing',
        ...diagnostics,
      });
    } finally {
      setCheckingRoutingStatus(false);
    }
  }

  const startRoutingToast = useRoutingToast(
    () => {
      if (online && !busy) retryRouting();
    },
    () => setHelpOpen(true),
  );
  usePointRouting({
    snapshot: editor.routingSnapshot,
    revision: routeRevision,
    online,
    allowed: editor.routingAllowed,
    request,
    setBusy,
    setResult,
    setRouteStale,
    setRoutingHealth: reportRoutingHealth,
    setNotice,
    onStart: startRoutingToast,
  });
  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    checkRoutingConfiguration(controller.signal)
      .then(({ available, diagnostics }) => {
        if (!controller.signal.aborted) {
          setServiceStatus({
            diagnostics,
            state: !available
              ? 'not-configured'
              : diagnostics.outcome === 'unavailable'
                ? 'unavailable'
                : 'configured',
          });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setServiceStatus({
            diagnostics: routingDiagnostics(error) ?? { outcome: 'unavailable' },
            state: 'unavailable',
          });
        }
      });
    return () => controller.abort();
  }, [online]);
  useEffect(
    () => () => {
      request.current?.abort();
    },
    [],
  );
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty || drawingDetour) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, drawingDetour]);

  function invalidate(preserveGeometry = false) {
    editor.checkpoint();
    editor.routingAllowed.current = true;
    request.current?.abort();
    setBusy(false);
    setRouteRevision((revision) => revision + 1);
    setRouteStale(preserveGeometry);
    setElevationCoordinate(null);
    if (!preserveGeometry) setResult(null);
    setAlternatives([]);
    setSelectedAlternative(-1);
    setNotice(null);
    setDirty(true);
  }
  function changeWaypoints(next: Waypoint[]) {
    if (offlineAutomatic) return;
    if (JSON.stringify(waypoints) === JSON.stringify(next)) return;
    if (
      routingCalculationKey(editor.snapshot) ===
        routingCalculationKey({ ...editor.snapshot, waypoints: next }) &&
      next.every(
        (point, index) =>
          point.id === waypoints[index].id && point.legMode === waypoints[index].legMode,
      )
    ) {
      editor.checkpoint(true);
      setWaypoints(next);
      setDirty(true);
      return;
    }
    invalidate(planningMode === 'point' && next.length >= 2);
    setWaypoints(next);
  }
  function toggleManualRouteClosure() {
    if (planningMode !== 'manual' || waypoints.length < 2) return;
    if (manualRouteClosed) {
      changeWaypoints(waypoints.slice(0, -1));
      return;
    }
    if (waypoints.length >= MANUAL_STOP_LIMIT) return;
    changeWaypoints([
      ...waypoints,
      { id: crypto.randomUUID(), name: t('Finish'), coordinate: waypoints[0].coordinate },
    ]);
  }
  function startDetour(index: number) {
    detour.start(index);
    setPanelHidden(true);
    setSelectedWaypointId(null);
    setSearchTarget(null);
    setFitToken((token) => token + 1);
    requestAnimationFrame(() =>
      document.querySelector<HTMLCanvasElement>('.maplibregl-canvas')?.focus(),
    );
  }
  function finishDetour(apply: boolean) {
    const index = detour.active?.index;
    if (index === undefined) return;
    if (apply) {
      try {
        const points = detour.apply();
        if (!points) return;
        changeWaypoints(points);
      } catch (error) {
        fail(errorMessage(error));
        return;
      }
    }
    detour.cancel();
    setPanelHidden(false);
    requestAnimationFrame(() =>
      document.querySelectorAll<HTMLButtonElement>('.leg-mode .planner-choice')[index]?.focus(),
    );
  }
  function changeRoutingOptions(next: typeof routingOptions) {
    if (mode !== 'manual' || planningMode === 'manual' || offlineAutomatic) return;
    invalidate(planningMode === 'point' && waypoints.length >= 2);
    setRoutingOptions(next);
  }
  function revealPlanner() {
    plannerFocusRequested.current = true;
    setPanelHidden(false);
    setCollapsed(false);
  }
  function changePlanningMode(next: PlanningMode) {
    if (next === planningMode || (!online && next !== 'manual')) return;
    const points =
      next === 'manual' && planningMode === 'loop' && result ? result.waypoints : waypoints;
    if (next === 'point' && waypoints.length > AUTOMATIC_POINT_LIMIT) {
      fail('Automatic routing supports up to 200 stops. Remove points or keep manual mode.');
      return;
    }
    const change = () => {
      invalidate();
      setSearchTarget(null);
      searchInput.current?.clear();
      if (next !== 'manual') editor.setAutomaticMode(next);
      setPlanningMode(next);
      if (next === 'loop') setWaypoints(points.slice(0, 1));
      else if (next === 'manual') setWaypoints(points);
    };
    if (next === 'loop' && waypoints.length > 1) {
      setConfirmation({
        title: 'Switch to a round trip?',
        text: 'Only your starting point will be kept. Save or export the current route first to keep it.',
        label: 'Switch to round trip',
        action: change,
      });
    } else if (points.length > 1 && (next === 'manual' || planningMode === 'manual')) {
      setConfirmation({
        title: next === 'manual' ? 'Switch to manual drawing?' : 'Switch to automatic routing?',
        text:
          next === 'manual'
            ? 'Stops are kept, but the current geometry will be replaced by straight lines. Save or export the original first.'
            : 'Stops are kept, but Directions will replace the straight lines with a road/path route. Save or export the original first.',
        label: 'Switch mode',
        action: change,
      });
    } else change();
  }
  function addLocation(coordinate: Coordinate, label?: string) {
    if (mode !== 'manual') return;
    const point: Waypoint = {
      id: crypto.randomUUID(),
      name: label || `${coordinate[1].toFixed(5)}, ${coordinate[0].toFixed(5)}`,
      coordinate,
    };
    if (searchTarget)
      changeWaypoints(
        waypoints.map((w) => (w.id === searchTarget ? { ...w, ...point, id: w.id } : w)),
      );
    else if (planningMode === 'loop') changeWaypoints([point]);
    else if (waypoints.length < stopLimit) changeWaypoints([...waypoints, point]);
    else {
      fail(
        planningMode === 'manual'
          ? 'A manual route supports up to 2,000 points. Remove a point before adding another.'
          : 'A route supports up to 200 stops. Remove a stop before adding another.',
      );
      return;
    }
    searchInput.current?.clear();
    setSearchTarget(null);
  }
  function guard(action: () => void) {
    if (dirty)
      setConfirmation({
        title: 'Leave this route?',
        text: 'Your unsaved changes will be lost. Save the route first if you want to keep it.',
        label: 'Discard changes',
        action,
      });
    else action();
  }
  function newRoute() {
    const generation = ++defaultRouteToken.current;
    setTimeSyncRevision((revision) => revision + 1);
    request.current?.abort();
    setBusy(false);
    void writer.clear();
    setDraft(null);
    const defaults = loadPreferences();
    const identity = newIdentity();
    const defaultBike =
      defaults.activity === 'cycling' ? bikeForNewRoute(garageBikes, defaults.defaultBikeId) : null;
    const patch = defaultBike
      ? bikeEditorPatch(defaultBike, defaults.speeds, defaults.routingOptions)
      : null;
    editor.reset({
      ...initialEditor(),
      identity,
      name: i18n.t(routeNameSuggestionKey()),
      activity: defaults.activity,
      planningMode: defaults.planningMode,
      targetKm: defaults.targetKm,
      speeds: patch?.speeds ?? defaults.speeds,
      stopsMinutes: defaults.stopsMinutes,
      fitness: defaults.fitness,
      routingOptions: patch?.routingOptions ?? defaults.routingOptions,
      selectedBikeId: patch?.selectedBikeId ?? null,
    });
    if (!patch && defaults.activity === 'cycling' && defaults.defaultBikeId) {
      const bikeId = defaults.defaultBikeId;
      void getBike(bikeId).then((loaded) => {
        if (!loaded || defaultRouteToken.current !== generation) return;
        const late = bikeEditorPatch(loaded, defaults.speeds, defaults.routingOptions);
        setSelectedBikeId(late.selectedBikeId);
        setSpeeds(late.speeds);
        setRoutingOptions(late.routingOptions);
        setTimeSyncRevision((revision) => revision + 1);
      });
    }
    setAlternatives([]);
    setSelectedAlternative(-1);
    setNotice(null);
    setPanelHidden(false);
    setCollapsed(false);
    editor.setAutomaticMode(defaults.planningMode === 'loop' ? 'loop' : 'point');
    setDirty(false);
    searchInput.current?.clear();
    setSearchTarget(null);
  }
  async function openRoute(route: PlannedRoute) {
    defaultRouteToken.current += 1;
    setTimeSyncRevision((revision) => revision + 1);
    request.current?.abort();
    setBusy(false);
    void writer.clear();
    setDraft(null);
    const bike =
      route.activity === 'cycling' && route.bikeId ? await getBike(route.bikeId) : undefined;
    const routeRouting = route.routingOptions ?? DEFAULT_ROUTING_OPTIONS;
    const bikePatch = bike ? bikeEditorPatch(bike, editor.snapshot.speeds, routeRouting) : null;
    editor.reset({
      ...editor.snapshot,
      surface: route.surface ?? 'unknown',
      identity: { id: route.id, createdAt: route.createdAt },
      savedRouteId: route.id,
      routeMetadata: { favorite: route.favorite, tags: route.tags },
      result: route,
      departureLocal: route.departureLocal,
      routeStale: false,
      routingOptions: bikePatch?.routingOptions ?? routeRouting,
      selectedBikeId:
        route.activity === 'cycling'
          ? (bikePatch?.selectedBikeId ?? (route.bikeId ? null : loadPreferences().selectedBikeId))
          : null,
      speeds: bikePatch?.speeds ?? editor.snapshot.speeds,
      waypoints: route.waypoints,
      name: route.name,
      description: route.description,
      activity: route.activity,
      mode: 'snapshot',
      planningMode: route.source === 'manual' ? 'manual' : 'point',
    });
    setAlternatives([]);
    setSelectedAlternative(-1);
    editor.setAutomaticMode('point');
    setDirty(false);
    setLibraryOpen(false);
    setCollapsed(false);
    setPanelHidden(false);
    setFitToken((token) => token + 1);
    setSearchTarget(null);
    searchInput.current?.clear();
  }
  function currentRoute(): PlannedRoute | null {
    return result && isRouteResultCurrent(editor.snapshot) && !routeStale && !busy
      ? {
          ...withEditorSchedule(result, editor.snapshot),
          ...editor.snapshot.routeMetadata,
          name: name.trim() || i18n.t('Untitled adventure'),
          description: description.trim(),
          activity,
          surface,
          ...(activity === 'cycling' && selectedBikeId ? { bikeId: selectedBikeId } : {}),
          updatedAt: new Date().toISOString(),
        }
      : null;
  }
  async function doSave() {
    const route = currentRoute();
    if (saving || !route || !name.trim()) return;
    const savedSnapshot = editor.snapshot;
    setSaving(true);
    const operation = async () => {
      await saveRoute(route);
      if (latestSnapshot.current === savedSnapshot) {
        setDirty(false);
        void writer.clear();
      }
      if (latestSnapshot.current.identity.id === savedSnapshot.identity.id)
        editor.setSavedRouteId(route.id);
      setSaveOpen(false);
    };
    await toast
      .promise(operation, {
        loading: t('Saving…'),
        success: t('Route saved on this device. Your next adventure is ready.'),
        error: (error) => translateMessage(errorMessage(error)),
      })
      .unwrap()
      .catch(() => undefined)
      .finally(() => setSaving(false));
  }
  function download(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    try {
      document.body.append(link);
      link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    setExportRoute(null);
    setNotice({
      text: 'GPX exported. Import it through your GPS device or compatible app’s GPX upload workflow.',
      error: false,
    });
  }
  async function handleFile(file?: File) {
    if (!file) return;
    cancelImport();
    if (file.size > 10 * 1024 * 1024) {
      fail('Choose a GPX file smaller than 10 MiB.');
      return;
    }
    try {
      const imported = await importFile(file);
      if (!imported) return;
      guard(() => {
        if (imported.signal.aborted) return;
        openRoute(imported.route);
        editor.setSavedRouteId(null);
        setDirty(true);
        setNotice({
          text: 'GPX imported. Original points and track segments are preserved. Save it to keep it on this device.',
          error: false,
        });
      });
    } catch (error) {
      fail(errorMessage(error));
    }
  }
  function changeActivity(next: Activity) {
    if (
      next === activity ||
      (!online && result?.source === 'openrouteservice') ||
      (offlineAutomatic && mode === 'manual')
    )
      return;
    if (mode === 'snapshot' && (result?.source === 'gpx' || result?.source === 'manual')) {
      editor.checkpoint();
      setActivity(next);
      setResult({ ...result, activity: next, stats: calculateStats(result.segments, next) });
      setDirty(true);
    } else if (mode === 'snapshot') {
      setConfirmation({
        title: `Recalculate for ${next === 'cycling' ? 'cycling' : 'hiking'}?`,
        text: 'This changes the routing profile and may change the route geometry. Save or export the original if you want to keep it.',
        label: 'Recalculate route',
        action: () => {
          invalidate();
          setMode('manual');
          setActivity(next);
        },
      });
    } else {
      invalidate();
      setActivity(next);
    }
  }
  function editSnapshot() {
    if (!result || (!online && result.source !== 'manual')) return;
    if (!result.segments.some((segment) => segment.length >= 2)) {
      fail(
        'This GPX contains only isolated points. They are preserved for saving and export; start a new route to plan between locations.',
      );
      return;
    }
    const source = result.source;
    if (source === 'manual') {
      invalidate();
      setMode('manual');
      setPlanningMode('manual');
      return;
    }
    const trackPoints = source === 'gpx' && result.segments.length === 1 ? result.segments[0] : [];
    const canKeepGpxPoints =
      source === 'gpx' &&
      result.segments.length === 1 &&
      trackPoints.length >= 2 &&
      trackPoints.length + result.waypoints.length <= MANUAL_STOP_LIMIT;
    const editEndpoints = () => {
      let next = result.waypoints;
      if (source === 'gpx' || next.length < 2) {
        const coordinates = result.segments.flat();
        next = [coordinates[0], coordinates[coordinates.length - 1]].map((coordinate, index) => ({
          id: crypto.randomUUID(),
          name: i18n.t(index ? 'Imported finish' : 'Imported start'),
          coordinate,
        }));
      }
      invalidate();
      setMode('manual');
      setWaypoints(next);
      setPlanningMode('point');
      editor.setAutomaticMode('point');
    };
    if (source === 'gpx') {
      const keepGpxPoints = async () => {
        if (!canKeepGpxPoints || preparingGpxRoute) return;
        try {
          const points = await prepareManualRoute(trackPoints, result.waypoints);
          if (!points) return;
          startManualRouteTransition(() => {
            invalidate();
            setMode('manual');
            setWaypoints(points);
            setPlanningMode('manual');
            editor.setAutomaticMode('point');
            setConfirmation(null);
          });
        } catch (error) {
          fail(errorMessage(error));
        }
      };
      setConfirmation({
        title: 'Convert GPX to an editable route?',
        text: 'Choose how to edit this GPX. Rebuilding a road/path route from its start and finish replaces the imported track. Keeping the track and GPX waypoints creates a local manual route; separate waypoints are inserted at their nearest positions along the track.',
        label: 'Route from start and finish',
        action: editEndpoints,
        secondaryAction: {
          label: 'Keep all GPX points',
          action: () => void keepGpxPoints(),
          disabled: !canKeepGpxPoints,
          description:
            'Keeping all GPX points is available for a single GPX segment and up to 2,000 combined track points and waypoints.',
        },
      });
      return;
    }
    setConfirmation({
      title: 'Edit this route?',
      text: 'Your saved waypoints will be routed again. Current map data may produce a different route.',
      label: 'Edit waypoints',
      action: editEndpoints,
    });
  }
  async function generatePointAlternatives() {
    if (!online || busy || waypoints.length !== 2 || waypoints[0].legMode === 'direct') return;
    invalidate(true);
    editor.routingAllowed.current = false;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    const notification = startRoutingToast(controller);
    try {
      const found = await routingProvider.calculatePointAlternatives!(
        waypoints,
        activity,
        controller.signal,
        routingOptions,
      );
      if (!controller.signal.aborted) {
        setAlternatives(found);
        selectAlternative(found[0], 0, false);
        notification.success();
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const text = errorMessage(error);
        fail(text, 'routing');
        const diagnostics = routingDiagnostics(error) ?? { outcome: 'unavailable' as const };
        reportRoutingHealth(diagnostics);
        notification.error(text, diagnostics);
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  async function generateLoops() {
    if (!online) return;
    if (!waypoints.length) {
      fail('Choose a starting point on the map or enter coordinates first.');
      return;
    }
    invalidate(Boolean(result));
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    const notification = startRoutingToast(controller);
    try {
      const found = await routingProvider.calculateAlternatives(
        waypoints[0],
        activity,
        targetKm * 1000,
        controller.signal,
        routingOptions,
      );
      if (!controller.signal.aborted) {
        setAlternatives(found);
        selectAlternative(found[0], 0, false);
        notification.success();
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const text = errorMessage(error);
        fail(text, 'routing');
        const diagnostics = routingDiagnostics(error) ?? { outcome: 'unavailable' as const };
        reportRoutingHealth(diagnostics);
        notification.error(text, diagnostics);
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function selectAlternative(calculated: RoutingResult, index: number, recordHistory = true) {
    if (recordHistory && selectedAlternative === index && result) return;
    if (recordHistory) editor.checkpoint();
    const coordinates = calculated.segments[0];
    const stops =
      planningMode === 'point'
        ? waypoints
        : [0, 0.25, 0.5, 0.75, 1].map((fraction, i) => ({
            id: crypto.randomUUID(),
            name:
              i === 0
                ? waypoints[0]?.name || i18n.t('Loop start')
                : i === 4
                  ? i18n.t('Return to start')
                  : i18n.t('Loop stop {{number}}', { number: formatNumber(i) }),
            coordinate: coordinates[Math.round(fraction * (coordinates.length - 1))],
          }));
    setResult({
      ...routeIdentity.current,
      name: name || i18n.t('Untitled adventure'),
      description: '',
      activity,
      waypoints: stops,
      routingOptions,
      ...calculated,
      updatedAt: new Date().toISOString(),
      source: 'openrouteservice',
    });
    setSelectedAlternative(index);
    setRouteStale(false);
    setElevationCoordinate(null);
    setDirty(true);
  }
  const mapWaypoints = useMemo(() => {
    if (result?.source === 'gpx') {
      const points = result.segments.flat();
      if (!points.length) return editor.scheduleWaypoints;
      // Display-only endpoint markers must never alter imported/exported GPX waypoints.
      const endpoints: Waypoint[] = [
        { id: `${result.id}-display-start`, name: 'Track start', coordinate: points[0] },
        {
          id: `${result.id}-display-finish`,
          name: 'Track finish',
          coordinate: points[points.length - 1],
        },
      ];
      return [endpoints[0], ...editor.scheduleWaypoints, endpoints[1]];
    }
    return editor.scheduleWaypoints;
  }, [result, editor.scheduleWaypoints]);
  const canUseRoute = isRouteResultCurrent(editor.snapshot) && !busy && !routeStale;
  const canSearchPlaces =
    online &&
    !importing &&
    !drawingDetour &&
    (searchTarget || planningMode === 'loop' || canAddStop);
  const showAiChat = Boolean(aiConnection && aiChatOpen && !drawingDetour && !secondaryScreenOpen);
  const chatResize = useRouteChatResize();
  const chatRoute = canUseRoute && !drawingDetour ? result : null;
  const chatFocus = showAiChat && aiChatFocus?.route === chatRoute ? aiChatFocus : null;
  const aiEditablePoints =
    online &&
    !importing &&
    !drawingDetour &&
    mode === 'manual' &&
    planningMode !== 'loop' &&
    waypoints.length <= CHAT_POINT_LIMIT
      ? waypoints
      : undefined;
  const chatPreview = showAiChat && aiChatPreview?.base === aiEditablePoints ? aiChatPreview : null;
  const speedKmh = speeds[activity];
  const personalTime = useMemo(
    () =>
      result
        ? estimatePersonalTime(result, {
            speedKmh,
            stopsMinutes,
            fitness,
            surface,
          })
        : null,
    [result, speedKmh, stopsMinutes, fitness, surface],
  );
  const plannerTitle = name || t('New route');
  const plannerSummary = result ? (
    routeStale ? (
      t(busy ? 'Updating route…' : 'Route needs recalculation')
    ) : (
      <>
        {formatDistance(result.stats.distance)}
        {' · '}
        <span title={t(personalTime ? 'Total time with stops' : 'Original time estimate')}>
          {personalTime
            ? formatTimeRange(personalTime.totalRange)
            : formatDuration(result.stats.duration)}
        </span>
      </>
    )
  ) : undefined;
  const compactPlannerSummary = plannerSummary ?? t('Start with two points on the map');
  const plannerStatus = busy
    ? routeStale && result
      ? t('Previous route shown while recalculating. Saving and export are paused.')
      : t('Unsaved changes')
    : routeStale && result
      ? t('Previous route shown. Recalculate successfully before saving or exporting.')
      : dirty
        ? t('Unsaved changes')
        : result
          ? t('Saved route, ready to explore')
          : t('Start with two points on the map');
  const retryRouting = () => {
    if (planningMode === 'loop') void generateLoops();
    else {
      editor.routingAllowed.current = true;
      setRouteStale(true);
      setRouteRevision((revision) => revision + 1);
    }
  };
  const alternativesHelp = !online
    ? 'Connect to the internet to find alternatives.'
    : waypoints.length !== 2
      ? 'Alternatives are available for routes with exactly two stops.'
      : waypoints[0]?.legMode === 'direct'
        ? 'Switch the section to road/path routing to find alternatives.'
        : busy
          ? 'Wait for the current calculation to finish.'
          : 'Compare different routes between the start and finish.';

  return (
    <div
      className="app"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        void handleFile(event.dataTransfer.files[0]);
      }}
    >
      <Toaster />
      {aiRestoreError && (
        <Notification
          title={t('AI assistant connection settings')}
          variant="error"
          message={t(aiRestoreError)}
        />
      )}
      <GlobalErrorHandlers />
      {notice && notice.kind !== 'routing' && (
        <Notification
          title={t(notice.kind === 'map' ? 'Map error' : 'Notification')}
          message={translateMessage(notice.text)}
          variant={notice.error ? 'error' : 'success'}
          onDismiss={() => setNotice(null)}
          actions={
            notice.kind && (
              <>
                {notice.kind === 'map' && (
                  <Button
                    variant="outline"
                    disabled={!online}
                    onClick={() => {
                      setMapRetryToken((value) => value + 1);
                      setNotice(null);
                    }}
                  >
                    {t('Retry map')}
                  </Button>
                )}
                <Button variant="ghost" onClick={openLibrary}>
                  {t('Open library')}
                </Button>
              </>
            )
          }
        />
      )}
      <div
        className="editor-screen"
        aria-hidden={secondaryScreenOpen || undefined}
        inert={secondaryScreenOpen || undefined}
      >
        <header
          className="app-header"
          data-standalone={pwa.standalone || undefined}
          inert={drawingDetour}
        >
          <a
            className="brand"
            href="#"
            onClick={(event) => {
              event.preventDefault();
              guard(newRoute);
            }}
            aria-label={t('Roamlet home')}
          >
            <span className="brand-mark">
              <img src="/icon.svg" alt="" />
            </span>
            <strong className="brand-wordmark">Roamlet</strong>
            <span className="brand-beta" title={t('Version {{version}}', { version: appVersion })}>
              beta
            </span>
          </a>
          <nav ref={mainNavigation} aria-label={t('Main navigation')}>
            <HeaderMenu
              onNewRoute={() => guard(newRoute)}
              onLibrary={openLibrary}
              onGarage={openGarage}
              onConnections={openConnections}
              onHelp={() => setHelpOpen(true)}
              onPwa={() => setPwaOpen(true)}
              pwaInstalled={pwa.installed}
              pwaInstallAvailable={pwa.installAvailable}
              updateAvailable={pwa.updateAvailable}
              connectionStatus={{ online, assistantConnected: Boolean(aiConnection) }}
              routeChat={
                aiConnection
                  ? {
                      open: showAiChat,
                      trigger: aiChatTrigger,
                      onToggle: () => {
                        setAiChatOpen(!showAiChat);
                        if (showAiChat) {
                          setAiChatFocus(null);
                          setAiChatPreview(null);
                        }
                      },
                    }
                  : undefined
              }
            />
          </nav>
        </header>
        {!online && (
          <Alert className="offline-banner" role="status">
            <WifiOff size={18} aria-hidden="true" />
            <div className="offline-banner-copy">
              <strong>{t('No network connection detected')}</strong>
              <span>
                {t(
                  'Saved routes, GPX and coordinate-based manual drawing remain available. Map loading and automatic routing need internet.',
                )}
              </span>
            </div>
            <div className="offline-banner-actions">
              {(mode !== 'manual' || planningMode !== 'manual') && (
                <Button
                  variant="outline"
                  onClick={() => {
                    if (mode === 'manual') changePlanningMode('manual');
                    else if (result?.source === 'manual') editSnapshot();
                    else
                      guard(() => {
                        newRoute();
                        setPlanningMode('manual');
                      });
                    if (mode === 'manual' || result?.source === 'manual' || !dirty) revealPlanner();
                  }}
                >
                  {t(
                    mode === 'snapshot' && result?.source !== 'manual'
                      ? 'New manual route'
                      : 'Use manual drawing',
                  )}
                </Button>
              )}
              <Button variant="outline" onClick={checkConnection}>
                {t('Refresh network status')}
              </Button>
            </div>
          </Alert>
        )}
        {draftError && (
          <Notification
            title={t('Notification')}
            variant="error"
            message={t(
              'The draft could not be loaded or saved. Your routes and settings are unchanged.',
            )}
            actions={
              <Button
                onClick={() => {
                  void writer.clear().then((ok) => {
                    if (ok) setDraftError(false);
                  });
                }}
              >
                {t('Delete draft')}
              </Button>
            }
          />
        )}
        <main
          className={`workspace ${!online ? 'workspace-offline' : ''} ${collapsed ? 'panel-collapsed' : ''} ${panelHidden ? 'desktop-panel-hidden' : ''} ${showAiChat ? 'workspace-route-chat' : ''}`}
          style={showAiChat ? chatResize.style : undefined}
        >
          {panelHidden && !drawingDetour && (
            <Button
              ref={showPlannerButton}
              variant="outline"
              className="planner-reopen"
              aria-label={t('Show planner')}
              aria-describedby="planner-reopen-title planner-reopen-summary"
              aria-controls="route-planner"
              aria-expanded={false}
              onClick={() => {
                plannerFocusRequested.current = true;
                setPanelHidden(false);
              }}
            >
              <PanelLeftOpen size={18} aria-hidden="true" />
              <span className="planner-reopen-copy">
                <strong id="planner-reopen-title" title={plannerTitle}>
                  {plannerTitle}
                </strong>
                <small id="planner-reopen-summary">{compactPlannerSummary}</small>
              </span>
            </Button>
          )}
          <PlannerPanel
            title={plannerTitle}
            summary={collapsed ? compactPlannerSummary : plannerSummary}
            collapsed={collapsed}
            onCollapsedChange={setCollapsed}
            inert={drawingDetour}
          >
            <div className="planner-heading">
              <div>
                <h1 title={plannerTitle}>{plannerTitle}</h1>
              </div>
              <div className="planner-heading-actions">
                {canUseRoute && (
                  <Button
                    variant="ghost"
                    className="icon-button"
                    aria-label={t('Edit route name')}
                    title={t('Edit route name')}
                    onClick={() => setSaveOpen(true)}
                  >
                    <Pencil size={16} />
                  </Button>
                )}
                <Button
                  ref={hidePlannerButton}
                  variant="ghost"
                  className="icon-button desktop-planner-toggle"
                  aria-label={t('Hide planner')}
                  title={t('Hide planner')}
                  aria-controls="route-planner"
                  onClick={() => {
                    plannerFocusRequested.current = true;
                    setPanelHidden(true);
                  }}
                >
                  <PanelLeftClose size={17} />
                </Button>
              </div>
            </div>
            <div id="planner-scroll" className="planner-scroll">
              <div
                className={`planner-route-status ${routeStale && result ? 'is-stale' : ''}`}
                role="status"
                aria-atomic="true"
              >
                <div className="planner-route-status-copy">
                  {routeStale && result ? (
                    <Info size={16} aria-hidden="true" />
                  ) : result && !dirty ? (
                    <Check size={16} aria-hidden="true" />
                  ) : null}
                  <div>
                    {(busy || dirty) && !(routeStale && result) ? (
                      <Badge
                        variant="outline"
                        className="planner-unsaved-badge"
                        title={t('Unsaved changes')}
                      >
                        <span className="planner-unsaved-dot" aria-hidden="true" />
                        {t('Not saved')}
                      </Badge>
                    ) : (
                      <p>{plannerStatus}</p>
                    )}
                  </div>
                </div>
              </div>
              <RouteDescription
                key={`description:${editor.identity.id}`}
                description={description}
                name={name}
                tags={editor.snapshot.routeMetadata?.tags}
              />
              <ToggleGroup
                type="single"
                value={activity}
                disabled={
                  !online &&
                  (mode === 'manual'
                    ? planningMode !== 'manual'
                    : result?.source === 'openrouteservice')
                }
                onValueChange={(value) => {
                  if (value === 'cycling' || value === 'hiking') changeActivity(value);
                }}
                className="activity-selector"
                aria-label={t('Activity profile')}
              >
                <ToggleGroupItem
                  value="cycling"
                  className={activity === 'cycling' ? 'selected' : ''}
                >
                  {t('Cycling')}
                </ToggleGroupItem>
                <ToggleGroupItem value="hiking" className={activity === 'hiking' ? 'selected' : ''}>
                  {t('Hiking')}
                </ToggleGroupItem>
              </ToggleGroup>
              {offlineAutomatic && mode === 'manual' && (
                <p className="fine-print" role="note">
                  {t('Connect to the internet to calculate routes.')}
                </p>
              )}
              {mode === 'manual' && planningMode === 'manual' && (
                <section className="manual-planning-section" aria-label={t('Manual route drawing')}>
                  <p className="fine-print manual-mode-note">
                    <Ruler size={14} aria-hidden="true" />
                    <strong>{t('Manual route drawing')}</strong>
                  </p>
                  <p className="fine-print">
                    {t('Straight lines between points. No road snapping.')}
                    {!online && (
                      <> {t('Enter coordinates to draw straight lines without an online map.')}</>
                    )}
                  </p>
                  <Button
                    variant="outline"
                    className="manual-planning-action"
                    disabled={!online}
                    aria-describedby={!online ? 'manual-return-offline' : undefined}
                    onClick={() => changePlanningMode(automaticMode)}
                  >
                    {t('Return to automatic routing')}
                  </Button>
                  {!online && (
                    <p id="manual-return-offline" className="fine-print">
                      {t('Connect to the internet to calculate routes.')}
                    </p>
                  )}
                </section>
              )}
              {mode === 'manual' ? (
                <fieldset className="planner-edit-fields" disabled={offlineAutomatic}>
                  {planningMode !== 'manual' && (
                    <ToggleGroup
                      type="single"
                      value={planningMode}
                      className="planning-tabs"
                      aria-label={t('Route style')}
                      onValueChange={(value) => {
                        if (value === 'point' || value === 'loop') changePlanningMode(value);
                      }}
                    >
                      <ToggleGroupItem
                        value="point"
                        className={planningMode === 'point' ? 'active' : ''}
                      >
                        {t('Point to point')}
                      </ToggleGroupItem>
                      <ToggleGroupItem
                        value="loop"
                        className={planningMode === 'loop' ? 'active' : ''}
                      >
                        {t('Round trip')}
                      </ToggleGroupItem>
                    </ToggleGroup>
                  )}
                  {planningMode !== 'manual' && online && (
                    <p className="fine-print">
                      {t(
                        'Automatic routing sends route points to OpenRouteService, including when edits trigger a recalculation.',
                      )}
                    </p>
                  )}
                  {planningMode !== 'manual' && online && !waypoints.length && (
                    <div className="manual-planning-discovery">
                      <Button
                        variant="outline"
                        className="manual-planning-action"
                        onClick={() => changePlanningMode('manual')}
                      >
                        <Ruler size={16} aria-hidden="true" />
                        {t('Draw a route manually')}
                      </Button>
                    </div>
                  )}
                  {planningMode !== 'manual' && (
                    <div className="routing-preferences">
                      {activity === 'cycling' && (
                        <div className="routing-profile-field ui-tab-panel">
                          <span className="personal-time-label">{t('Garage bike')}</span>
                          <PlannerChoice
                            label={t('Garage bike')}
                            value={selectedBikeId ?? '__none__'}
                            disabled={offlineAutomatic}
                            options={[
                              { value: '__none__', label: 'No garage bike' },
                              ...garageBikes.map((bike) => ({
                                value: bike.id,
                                label: bike.name.trim() || bikeTypeLabelKey(bike.type),
                                icon: <BikeTypeIcon type={bike.type} size={18} />,
                              })),
                            ]}
                            action={{
                              label: 'Open garage',
                              onSelect: openGarage,
                            }}
                            onChange={selectGarageBike}
                          />
                          {garageBikeLocksPlanner && selectedGarageBike ? (
                            <p className="garage-bike-planner-lock fine-print" role="status">
                              {t(
                                'Speed {{speed}} km/h and {{profile}} routing come from this garage bike. Change the bike type in the garage to switch profile.',
                                {
                                  speed: formatNumber(selectedGarageBike.speedKmh),
                                  profile: t(
                                    cyclingProfileLabelKey(
                                      cyclingProfileForBikeType(selectedGarageBike.type),
                                    ),
                                  ),
                                },
                              )}
                            </p>
                          ) : (
                            <>
                              <span className="personal-time-label">
                                {t('Cycling route profile')}
                              </span>
                              <PlannerChoice
                                label={t('Cycling route profile')}
                                value={routingOptions.cyclingProfile ?? 'cycling-regular'}
                                options={cyclingChoices}
                                disabled={offlineAutomatic}
                                onChange={(cyclingProfile) =>
                                  changeRoutingOptions({ ...routingOptions, cyclingProfile })
                                }
                              />
                            </>
                          )}
                          {(garageBikeLocksPlanner
                            ? cyclingProfileForBikeType(selectedGarageBike!.type)
                            : routingOptions.cyclingProfile) === 'cycling-gravel' && (
                            <p className="fine-print" role="note">
                              {t(
                                'Gravel uses the ORS mountain-biking profile. Surface suitability is not verified.',
                              )}
                            </p>
                          )}
                        </div>
                      )}
                      <div className="routing-avoid-options">
                        <label>
                          <input
                            type="checkbox"
                            checked={routingOptions.avoidFerries ?? false}
                            onChange={(event) =>
                              changeRoutingOptions({
                                ...routingOptions,
                                avoidFerries: event.target.checked,
                              })
                            }
                          />
                          {t('Avoid ferries')}
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={routingOptions.avoidSteps ?? false}
                            onChange={(event) =>
                              changeRoutingOptions({
                                ...routingOptions,
                                avoidSteps: event.target.checked,
                              })
                            }
                          />
                          {t('Avoid steps')}
                        </label>
                      </div>
                      <p className="fine-print">
                        {t('Routing preferences do not guarantee road surface or access.')}
                      </p>
                    </div>
                  )}
                  <section className="stop-entry" aria-labelledby="planner-stop-entry-title">
                    <h2 id="planner-stop-entry-title">
                      <MapPin size={16} aria-hidden="true" />
                      {searchTarget ? t('Replace route point') : t('Add a route point')}
                    </h2>
                    {canSearchPlaces && (
                      <>
                        <PlaceSearch
                          key={`${editor.identity.id}:${planningMode}:${searchTarget ?? ''}`}
                          replacing={Boolean(searchTarget)}
                          onAdd={(coordinate, label) => {
                            setNotice(null);
                            addLocation(coordinate, label);
                          }}
                        />
                        <p className="stop-entry-alternative">
                          <Crosshair size={14} aria-hidden="true" />
                          {t('Or enter coordinates')}
                        </p>
                      </>
                    )}
                    <CoordinateInput
                      ref={searchInput}
                      replacing={Boolean(searchTarget)}
                      onAdd={(coordinate) => {
                        setNotice(null);
                        addLocation(coordinate);
                      }}
                    />
                    {searchTarget && (
                      <Button
                        variant="ghost"
                        className="text-button"
                        onClick={() => {
                          searchInput.current?.clear();
                          setSearchTarget(null);
                        }}
                      >
                        {t('Cancel replacing stop')}
                      </Button>
                    )}
                  </section>
                  {!waypoints.length ? (
                    <Card className="stops-empty">
                      <MapPinPlus size={26} aria-hidden="true" />
                      <div>
                        <strong>{t('Where shall we go?')}</strong>
                        <p>{t('Click the map or enter coordinates to add a start and finish.')}</p>
                      </div>
                    </Card>
                  ) : (
                    <RouteStopList
                      key={editor.identity.id}
                      count={waypoints.length}
                      startName={waypoints[0].name}
                      finishName={waypoints[waypoints.length - 1].name}
                      directSections={
                        planningMode === 'point'
                          ? waypoints.slice(0, -1).filter((point) => point.legMode === 'direct')
                              .length
                          : 0
                      }
                      revealToken={stopRevealToken}
                      revealStopId={selectedWaypointId}
                      forceOpen={Boolean(searchTarget)}
                    >
                      <ol className="waypoint-list" aria-label={t('Route stops')}>
                        {waypoints.map((point, index) => (
                          <li
                            key={point.id}
                            data-stop-id={point.id}
                            className={
                              selectedWaypointId === point.id
                                ? 'waypoint-entry selected-stop'
                                : 'waypoint-entry'
                            }
                          >
                            <Card className="waypoint-card">
                              <Badge
                                className={`stop-badge ${waypointKind(index, waypoints.length)}`}
                                aria-hidden="true"
                              >
                                {formatNumber(index + 1)}
                              </Badge>
                              <Button
                                variant="ghost"
                                className="stop-name"
                                aria-pressed={selectedWaypointId === point.id}
                                onClick={() => selectWaypoint(point.id, true)}
                              >
                                <small>
                                  {index === 0
                                    ? t('Start')
                                    : index === waypoints.length - 1
                                      ? t('Finish')
                                      : t('Via')}
                                </small>
                                <span className="stop-name-value">{point.name}</span>
                              </Button>
                              <div className="stop-controls">
                                <Button
                                  variant="ghost"
                                  className="icon-button"
                                  aria-label={t('Replace stop {{number}}', {
                                    number: formatNumber(index + 1),
                                  })}
                                  onClick={() => replaceWaypoint(point.id)}
                                >
                                  <Pencil size={13} />
                                </Button>
                                {planningMode !== 'loop' && (
                                  <>
                                    <Button
                                      variant="ghost"
                                      className="icon-button"
                                      aria-label={t('Move stop {{number}} up', {
                                        number: formatNumber(index + 1),
                                      })}
                                      disabled={index === 0}
                                      onClick={() => {
                                        changeWaypoints(
                                          reorderWaypoints(waypoints, index, index - 1),
                                        );
                                      }}
                                    >
                                      <ArrowUp size={13} />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      className="icon-button"
                                      aria-label={t('Move stop {{number}} down', {
                                        number: formatNumber(index + 1),
                                      })}
                                      disabled={index === waypoints.length - 1}
                                      onClick={() => {
                                        changeWaypoints(
                                          reorderWaypoints(waypoints, index, index + 1),
                                        );
                                      }}
                                    >
                                      <ArrowDown size={13} />
                                    </Button>
                                  </>
                                )}
                                <Button
                                  variant="ghost"
                                  className="icon-button"
                                  aria-label={t('Remove stop {{number}}', {
                                    number: formatNumber(index + 1),
                                  })}
                                  onClick={() =>
                                    changeWaypoints(waypoints.filter((w) => w.id !== point.id))
                                  }
                                >
                                  <X size={15} />
                                </Button>
                              </div>
                            </Card>
                            {planningMode === 'point' && index < waypoints.length - 1 && (
                              <div className="leg-mode">
                                <span>
                                  {t('Section {{number}}', { number: formatNumber(index + 1) })}
                                </span>
                                <PlannerChoice
                                  label={t('Section {{number}} mode', {
                                    number: formatNumber(index + 1),
                                  })}
                                  value={point.legMode ?? 'automatic'}
                                  options={sectionChoices}
                                  disabled={offlineAutomatic}
                                  action={{
                                    label: 'Draw a detour',
                                    onSelect: () => startDetour(index),
                                    disabled:
                                      busy ||
                                      routeStale ||
                                      waypoints.length >= AUTOMATIC_POINT_LIMIT,
                                  }}
                                  onChange={(legMode) =>
                                    changeWaypoints(
                                      waypoints.map((candidate) =>
                                        candidate.id === point.id
                                          ? { ...candidate, legMode }
                                          : candidate,
                                      ),
                                    )
                                  }
                                />
                              </div>
                            )}
                          </li>
                        ))}
                      </ol>
                    </RouteStopList>
                  )}
                  {planningMode === 'point' &&
                    waypoints.slice(0, -1).some((point) => point.legMode === 'direct') && (
                      <p className="fine-print">
                        {t(
                          'Direct sections are unverified straight lines, not confirmed roads or trails.',
                        )}
                      </p>
                    )}
                  <div
                    className="waypoint-tools"
                    role="group"
                    aria-label={t('Route stop actions')}
                    data-action-count={stopActionCount}
                  >
                    {canAddStop && (
                      <Button
                        variant="outline"
                        className="add-stop"
                        title={t('Add a stop')}
                        onClick={() => {
                          setSearchTarget(null);
                          searchInput.current?.focus();
                        }}
                      >
                        <Plus size={18} aria-hidden="true" />
                        <span>{t('Add a stop')}</span>
                      </Button>
                    )}
                    {canReverseStops && (
                      <Button
                        variant="outline"
                        size={showStopActionLabels ? 'default' : 'icon'}
                        className="reverse-stops"
                        aria-label={t('Reverse')}
                        title={t('Reverse')}
                        onClick={() => changeWaypoints(reverseWaypoints(waypoints))}
                      >
                        <ArrowDownUp size={18} aria-hidden="true" />
                        {showStopActionLabels && <span>{t('Reverse')}</span>}
                      </Button>
                    )}
                    {!!waypoints.length && (
                      <Button
                        variant="outline"
                        size={showStopActionLabels ? 'default' : 'icon'}
                        className="clear-stops"
                        aria-label={t('Clear stops')}
                        title={t('Clear stops')}
                        onClick={() =>
                          setConfirmation({
                            title: 'Clear all stops?',
                            text: 'This removes all stops and the calculated route. Saved routes are not affected.',
                            label: 'Clear stops',
                            action: () => changeWaypoints([]),
                          })
                        }
                      >
                        <Trash2 size={18} aria-hidden="true" />
                        {showStopActionLabels && <span>{t('Clear stops')}</span>}
                      </Button>
                    )}
                  </div>
                  {planningMode === 'manual' && (
                    <div className="manual-route-closure-controls">
                      <Button
                        variant="outline"
                        disabled={!manualRouteClosed && waypoints.length < 2}
                        aria-describedby="manual-route-closure-help"
                        aria-pressed={manualRouteClosed}
                        onClick={toggleManualRouteClosure}
                      >
                        {t(manualRouteClosed ? 'Open route' : 'Close route to start')}
                      </Button>
                      <p id="manual-route-closure-help" className="fine-print">
                        {t('Adds the starting point as the finish with a straight line.')}
                      </p>
                    </div>
                  )}
                  {planningMode === 'point' && (
                    <div className="calculate-action">
                      <Button
                        className="primary full-width"
                        disabled={!online || busy || waypoints.length < 2}
                        onClick={() => {
                          editor.routingAllowed.current = true;
                          editor.checkpoint();
                          setRouteStale(true);
                          setDirty(true);
                          setRouteRevision((revision) => revision + 1);
                        }}
                      >
                        {busy ? (
                          <LoaderCircle size={17} className="spin" />
                        ) : (
                          <RouteIcon size={17} />
                        )}
                        {busy
                          ? t('Calculating route…')
                          : result
                            ? t('Update route')
                            : t('Calculate route')}
                      </Button>
                      <p className="fine-print">
                        {t('Routes update automatically as you edit stops.')}
                      </p>
                      {routingProvider.calculatePointAlternatives && (
                        <Button
                          variant="outline"
                          className="find-alternatives full-width"
                          aria-describedby="point-alternatives-help"
                          disabled={
                            !online ||
                            busy ||
                            waypoints.length !== 2 ||
                            waypoints[0]?.legMode === 'direct'
                          }
                          onClick={() => void generatePointAlternatives()}
                        >
                          <Sparkles size={16} aria-hidden="true" />
                          {t('Find alternatives')}
                        </Button>
                      )}
                      {routingProvider.calculatePointAlternatives && (
                        <p id="point-alternatives-help" className="fine-print alternatives-help">
                          {t(alternativesHelp)}
                        </p>
                      )}
                      {alternatives.length > 0 && (
                        <div className="alternatives point-alternatives">
                          {alternatives.map((alternative, index) => (
                            <Button
                              variant="ghost"
                              className={selectedAlternative === index ? 'chosen' : ''}
                              key={index}
                              aria-pressed={selectedAlternative === index}
                              onClick={() => selectAlternative(alternative, index)}
                            >
                              <span>
                                {t('Option')} {formatNumber(index + 1)}
                                <strong>{formatDistance(alternative.stats.distance)}</strong>
                              </span>
                              <span>
                                {formatDuration(alternative.stats.duration)}
                                {selectedAlternative === index && <Check size={16} />}
                              </span>
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {planningMode === 'loop' && (
                    <div className="loop-planner">
                      <Label htmlFor="distance">
                        {t('Target distance')}{' '}
                        <strong>
                          {formatNumber(targetKm)} {t('km')}
                        </strong>
                      </Label>
                      <Slider
                        id="distance"
                        aria-label={t('Target loop distance')}
                        disabled={!online}
                        min={2}
                        max={100}
                        step={1}
                        value={[targetKm]}
                        onValueChange={([distance]) => {
                          invalidate();
                          setTargetKm(distance);
                        }}
                        className="distance-slider"
                      />
                      <p className="fine-print">
                        {t(
                          'Up to two distinct routes, closest to your target first. Search takes up to 45 seconds; actual distance depends on roads and trails.',
                        )}
                      </p>
                      <Button
                        className="primary full-width"
                        disabled={!online || busy || !waypoints.length}
                        onClick={() => void generateLoops()}
                      >
                        <Sparkles size={17} />
                        {busy ? t('Finding your way…') : t('Discover round trips')}
                      </Button>
                      {alternatives.length > 0 && (
                        <div className="alternatives">
                          {alternatives.map((alternative, index) => (
                            <Button
                              variant="ghost"
                              className={selectedAlternative === index ? 'chosen' : ''}
                              key={index}
                              aria-pressed={selectedAlternative === index}
                              onClick={() => selectAlternative(alternative, index)}
                            >
                              <span>
                                {t('Option')} {formatNumber(index + 1)}
                                <strong>
                                  {t('Actual distance: {{distance}}', {
                                    distance: formatDistance(alternative.stats.distance),
                                  })}
                                </strong>
                                <small className="route-distance-delta">
                                  {t('Difference from target: {{distance}} ({{percent}})', {
                                    distance: formatDistance(
                                      Math.abs(alternative.stats.distance - targetKm * 1000),
                                    ),
                                    percent: formatNumber(
                                      (alternative.stats.distance - targetKm * 1000) /
                                        (targetKm * 1000),
                                      {
                                        style: 'percent',
                                        maximumFractionDigits: 1,
                                        signDisplay: 'exceptZero',
                                      },
                                    ),
                                  })}
                                </small>
                              </span>
                              <span>
                                {formatDuration(alternative.stats.duration)}
                                {selectedAlternative === index && <Check size={16} />}
                              </span>
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </fieldset>
              ) : (
                <div className="snapshot-panel">
                  <Alert className="snapshot-notice" role="note">
                    <Info size={18} aria-hidden="true" />
                    <div>
                      <strong>{t('Original geometry preserved')}</strong>
                      <p>
                        {t(
                          'Viewing and exporting do not recalculate the route. Switch to editing points separately.',
                        )}
                      </p>
                    </div>
                  </Alert>
                  <Button
                    variant="outline"
                    className="secondary snapshot-edit"
                    disabled={!online && result?.source !== 'manual'}
                    onClick={editSnapshot}
                  >
                    <Pencil size={18} aria-hidden="true" />
                    {t('Edit waypoints')}
                  </Button>
                </div>
              )}
              {online &&
                planningMode !== 'manual' &&
                serviceStatus &&
                serviceStatus.state !== 'configured' &&
                !notice?.error &&
                !panelHidden && (
                  <RoutingStatusNotice
                    state={serviceStatus.state}
                    diagnostics={serviceStatus.diagnostics}
                    checking={checkingRoutingStatus}
                    onSetup={() => setHelpOpen(true)}
                    onCheck={() => void recheckRoutingConfiguration()}
                  />
                )}
              {result && !routeStale && (
                <Statistics
                  route={result}
                  mapAvailable={online}
                  onElevationHover={setElevationCoordinate}
                  elevationOpen={elevationOpen}
                  onElevationOpenChange={setElevationOpen}
                  speedKmh={speeds[activity]}
                  stopsMinutes={stopsMinutes}
                  fitness={fitness}
                  surface={surface}
                  emptyHint={
                    planningMode === 'loop'
                      ? t('Choose a start and find round trips to see route details.')
                      : undefined
                  }
                />
              )}
              <PlannerTools
                key={`personal-time:${editor.identity.id}`}
                initiallyOpen={false}
                contextKey={`${editor.identity.id}:${activity}:${timeSyncRevision}`}
                speed={speeds[activity]}
                stops={stopsMinutes}
                activity={activity}
                fitness={fitness}
                surface={surface}
                lockCyclingSpeed={garageBikeLocksPlanner}
                onFitness={(value) => {
                  setFitness(value);
                  if (waypoints.length || result) setDirty(true);
                }}
                onSurface={(value) => {
                  setSurface(value);
                  if (waypoints.length || result) setDirty(true);
                }}
                onSpeed={(value) => {
                  setSpeeds((previous) => ({ ...previous, [activity]: value }));
                  if (waypoints.length || result) setDirty(true);
                }}
                onStops={(value) => {
                  setStopsMinutes(value);
                  if (waypoints.length || result) setDirty(true);
                }}
              />
              {routeStale && result ? null : result ? (
                <>
                  <PlannerDetails key={`climbs:${editor.identity.id}`} title={t('Climb analysis')}>
                    <ClimbAnalysis
                      route={result}
                      onHighlight={setClimbSegments}
                      showHeading={false}
                    />
                  </PlannerDetails>
                  <PlannerDetails
                    key={`schedule:${editor.identity.id}`}
                    title={t('Route schedule')}
                  >
                    <RouteSchedule
                      showHeading={false}
                      calendar={{
                        routeId: editor.identity.id,
                        name,
                        description,
                        canPublish: !dirty && !!editor.snapshot.savedRouteId,
                        online,
                      }}
                      route={result}
                      waypoints={editor.scheduleWaypoints}
                      departureLocal={editor.departureLocal}
                      movingSeconds={personalTime?.moving ?? null}
                      movingAtRangeTop={
                        personalTime?.warnings.includes('missing-elevation') ?? false
                      }
                      geometryCurrent={canUseRoute}
                      contextKey={editor.identity.id}
                      onDepartureLocal={(value) => {
                        editor.setDepartureLocal(value);
                        setDirty(true);
                      }}
                      onWaypointPause={(id, value) => {
                        editor.setWaypointPause(id, value);
                        setDirty(true);
                      }}
                      onWaypointStopKind={(id, value) => {
                        editor.setWaypointStopKind(id, value);
                        setDirty(true);
                      }}
                      timeZone={deviceTimeZone()}
                    />
                  </PlannerDetails>
                  <PlannerDetails
                    key={`weather:${editor.identity.id}`}
                    title={t('Weather along the route')}
                  >
                    <RouteWeather
                      segments={result.segments}
                      movingSeconds={personalTime?.moving ?? null}
                      timeZone={deviceTimeZone()}
                      departureLocal={editor.departureLocal}
                      contextKey={editor.identity.id}
                    />
                  </PlannerDetails>
                </>
              ) : (
                <section className="statistics statistics-empty" aria-label={t('Route statistics')}>
                  <Info size={18} aria-hidden="true" />
                  <p>
                    {planningMode === 'loop'
                      ? t('Choose a start and find round trips to see their distance and time.')
                      : t('Add two stops to see distance and time.')}
                  </p>
                </section>
              )}
            </div>
            <footer className={`planner-footer ${canUseRoute ? 'route-ready' : ''}`}>
              <div className="route-actions">
                <Button
                  className="primary"
                  disabled={!canUseRoute}
                  onClick={() => {
                    if (!name) setName(i18n.t(routeNameSuggestionKey()));
                    setSaveOpen(true);
                  }}
                >
                  <Bookmark size={17} aria-hidden="true" />
                  <span className="route-action-label">{t('Save route')}</span>
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      ref={routeActionsTrigger}
                      variant="outline"
                      size="icon"
                      className="footer-icon-action"
                      aria-label={t('Route actions')}
                    >
                      <MoreHorizontal size={19} aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" collisionPadding={12}>
                    <DropdownMenuItem
                      disabled={!canUseRoute}
                      onSelect={() => {
                        if (!busy) setExportRoute(currentRoute());
                      }}
                    >
                      <FileOutput aria-hidden="true" />
                      {t('Export')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={!canUseRoute || !personalTime}
                      aria-haspopup="dialog"
                      onSelect={() => setTimeScenarioRoute(result)}
                    >
                      <Timer aria-hidden="true" />
                      {t('Compare time scenarios')}
                    </DropdownMenuItem>
                    {aiConnection && (
                      <DropdownMenuItem
                        disabled={!canUseRoute}
                        aria-haspopup="dialog"
                        onSelect={() => setAiReviewOpen(true)}
                      >
                        <BotMessageSquare aria-hidden="true" />
                        {t('Quick route review')}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      disabled={importing}
                      aria-busy={importing}
                      title={t(importing ? 'Importing GPX…' : 'Import GPX')}
                      onSelect={() => fileInput.current?.click()}
                    >
                      {importing ? (
                        <LoaderCircle className="spin" aria-hidden="true" />
                      ) : (
                        <FileUp aria-hidden="true" />
                      )}
                      {t('Import GPX')}
                    </DropdownMenuItem>
                    {importing && (
                      <DropdownMenuItem onSelect={cancelImport}>
                        <X aria-hidden="true" />
                        {t('Cancel GPX import')}
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {importing && (
                <span className="sr-only" role="status">
                  {t('Importing GPX…')}
                </span>
              )}
            </footer>
          </PlannerPanel>
          <RouteMap
            loadingOverlayEnabled={
              onboarding.acknowledged && draftChecked && !draft && !onboarding.stage
            }
            key={mapRetryToken}
            online={online && onboarding.acknowledged}
            onLibrary={drawingDetour ? undefined : openLibrary}
            onCheckConnection={checkConnection}
            plannerHidden={panelHidden}
            segments={detourSegments ?? result?.segments ?? emptySegments}
            waypoints={detour.active?.points ?? mapWaypoints}
            lockedWaypointIds={detourLocks}
            comparisonLayers={detourBackground}
            proposalCoordinates={chatPreview?.coordinates}
            editingToolbar={
              detour.active ? (
                <ManualDetourToolbar
                  section={detour.active.index + 1}
                  canApply={detour.canApply}
                  canAdd={detour.canAdd}
                  onApply={() => finishDetour(true)}
                  onCancel={() => finishDetour(false)}
                />
              ) : undefined
            }
            selectedWaypointId={drawingDetour ? null : selectedWaypointId}
            focusWaypointToken={focusWaypointToken}
            onSelectWaypoint={drawingDetour ? undefined : selectWaypoint}
            onReplaceWaypoint={drawingDetour ? undefined : replaceWaypoint}
            onRemoveWaypoint={
              drawingDetour
                ? detour.remove
                : (id) => changeWaypoints(waypoints.filter((point) => point.id !== id))
            }
            onStartWaypoint={
              drawingDetour
                ? undefined
                : (id) => {
                    const point = waypoints.find((candidate) => candidate.id === id);
                    if (point && waypoints[0]?.id !== id)
                      changeWaypoints(reorderWaypoints(waypoints, waypoints.indexOf(point), 0));
                  }
            }
            elevationCoordinate={drawingDetour ? null : elevationCoordinate}
            slopeElevationSource={
              drawingDetour
                ? undefined
                : result?.source === 'gpx'
                  ? 'gpx'
                  : result?.source !== 'manual' && result?.source !== 'mapbox'
                    ? result?.elevationSource
                    : undefined
            }
            highlightSegments={
              drawingDetour ? emptySegments : (chatFocus?.segments ?? climbSegments)
            }
            routeStale={routeStale}
            directSegments={
              detourSegments ??
              (result?.source === 'manual' ? result.segments : result?.directSegments)
            }
            alternativeSegments={
              drawingDetour ? [] : alternatives.map((alternative) => alternative.segments)
            }
            selectedAlternativeIndex={selectedAlternative}
            editable={
              mode === 'manual' &&
              !busy &&
              !offlineAutomatic &&
              (planningMode !== 'loop' || !result)
            }
            manualDrawing={drawingDetour || (mode === 'manual' && planningMode === 'manual')}
            onToggleManualDrawing={
              drawingDetour
                ? undefined
                : mode === 'manual'
                  ? () => changePlanningMode(planningMode === 'manual' ? automaticMode : 'manual')
                  : result?.source === 'manual'
                    ? editSnapshot
                    : undefined
            }
            onUndo={() => travelHistory('undo')}
            onRedo={() => travelHistory('redo')}
            canUndo={drawingDetour ? detour.canUndo : editor.canUndo}
            canRedo={drawingDetour ? detour.canRedo : editor.canRedo}
            onInsert={
              drawingDetour
                ? detour.canAdd
                  ? detour.insert
                  : undefined
                : mode === 'manual' && planningMode !== 'loop' && !routeStale
                  ? (coordinate, index) => {
                      if (waypoints.length >= stopLimit) {
                        fail(
                          planningMode === 'manual'
                            ? 'A manual route supports up to 2,000 points. Remove a point before adding another.'
                            : 'A route supports up to 200 stops. Remove a stop before adding another.',
                        );
                        return;
                      }
                      changeWaypoints(
                        insertWaypoint(waypoints, index, {
                          id: crypto.randomUUID(),
                          name: `${coordinate[1].toFixed(5)}, ${coordinate[0].toFixed(5)}`,
                          coordinate,
                        }),
                      );
                    }
                  : undefined
            }
            fitToken={fitToken}
            fitSegments={
              chatPreview?.token === fitToken
                ? [chatPreview.coordinates]
                : chatFocus?.token === fitToken
                  ? chatFocus.segments
                  : detourFitSegments
            }
            fitMaxZoom={drawingDetour ? 18 : undefined}
            onAdd={drawingDetour ? detour.add : (coordinate) => addLocation(coordinate)}
            onMove={
              drawingDetour
                ? detour.move
                : (id, coordinate) =>
                    changeWaypoints(
                      waypoints.map((w) =>
                        w.id === id
                          ? {
                              ...w,
                              coordinate,
                              name: `${coordinate[1].toFixed(5)}, ${coordinate[0].toFixed(5)}`,
                            }
                          : w,
                      ),
                    )
            }
            onError={(text) => fail(text, 'map')}
          />
          {showAiChat && (
            <div
              {...chatResize.handle}
              className="route-chat-resize"
              aria-label={t('Resize route chat')}
              title={t('Resize route chat')}
            />
          )}
          {aiConnection && aiChatOpen !== null && (
            <AiRouteChat
              connection={aiConnection}
              route={chatRoute}
              waypoints={editor.scheduleWaypoints}
              timing={personalTime}
              stopsMinutes={stopsMinutes}
              online={online}
              open={showAiChat}
              initialRouteReview={initialRouteReview ?? undefined}
              onInitialRouteReviewConsumed={() => setInitialRouteReview(null)}
              onClearMap={() => {
                setAiChatFocus(null);
                setAiChatPreview(null);
              }}
              planning={
                aiEditablePoints && {
                  points: aiEditablePoints,
                  preview: chatPreview?.points,
                  previewOrigin: chatPreview?.origin,
                  onPreview: (points, origin) => {
                    const token = fitToken + 1;
                    setAiChatFocus(null);
                    setAiChatPreview({
                      base: aiEditablePoints,
                      points,
                      coordinates: points.map(({ coordinate }) => coordinate),
                      token,
                      origin,
                    });
                    setFitToken(token);
                  },
                  onDismiss: () => setAiChatPreview(null),
                  onApply: (points) => {
                    if (chatPreview?.points !== points) return;
                    setAiChatPreview(null);
                    setSelectedWaypointId(null);
                    setSearchTarget(null);
                    changeWaypoints(points);
                  },
                }
              }
              onClose={() => {
                setAiChatOpen(false);
                setAiChatFocus(null);
                setAiChatPreview(null);
                aiChatTrigger.current?.focus();
              }}
              onShowOnMap={(segments) => {
                if (!chatRoute) return;
                const token = fitToken + 1;
                setAiChatPreview(null);
                setAiChatFocus({ route: chatRoute, segments, token });
                setFitToken(token);
              }}
            />
          )}
        </main>
        {/* iOS may not recognize GPX file types; validate the selected file's XML instead. */}
        <Input
          ref={fileInput}
          hidden
          type="file"
          aria-label={t('Import GPX file')}
          onChange={(event) => {
            void handleFile(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </div>
      {connectionsOpen && (
        <StorageConnections
          open
          onClose={() => setConnectionsOpen(false)}
          assistant={
            <AiConnection connection={aiConnection} onChange={setAiConnection} online={online} />
          }
        />
      )}
      {garageOpen && (
        <Garage
          onClose={closeGarage}
          online={online}
          connection={aiConnection}
          focusBikeId={selectedBikeId}
        />
      )}
      {libraryOpen && (
        <Library
          onClose={closeLibrary}
          onExport={(route) => {
            setExportRoute(route);
          }}
          onCompare={(routes) => {
            setComparisonRoutes(routes);
          }}
          onOpen={(route) => {
            setLibraryOpen(false);
            guard(() => openRoute(route));
          }}
        />
      )}
      {comparisonRoutes.length >= 2 && (
        <ComparisonScreen
          routes={comparisonRoutes}
          online={online}
          connection={aiConnection}
          onClose={() => setComparisonRoutes([])}
          onReturnToPlanner={() => {
            setComparisonRoutes([]);
            closeLibrary();
          }}
        />
      )}
      {onboarding.stage && (
        <OnboardingDialog
          stage={onboarding.stage}
          onAcknowledge={onboarding.acknowledge}
          onClose={onboarding.dismiss}
        />
      )}
      {onboarding.storageError && (
        <Notification
          title={t('Notification')}
          message={t('The tour could not be saved as seen. It may appear again next time.')}
          variant="warning"
          onDismiss={onboarding.dismissStorageError}
        />
      )}
      {onboarding.acknowledgementError && (
        <Notification
          title={t('Notification')}
          message={t(
            'Your acknowledgement could not be saved. You can keep planning now, but this notice will appear again next time.',
          )}
          variant="warning"
          onDismiss={onboarding.dismissAcknowledgementError}
        />
      )}
      {onboarding.acknowledged && draft && !secondaryScreenOpen && (
        <DraftPrompt
          onDismiss={() => setDraft(null)}
          onDelete={() => {
            void writer.clear().then((ok) => {
              if (ok) setDraft(null);
            });
          }}
          onRestore={() => {
            setTimeSyncRevision((revision) => revision + 1);
            request.current?.abort();
            setBusy(false);
            editor.reset(draft.snapshot);
            setDirty(true);
            setDraft(null);
            setAlternatives([]);
            setSelectedAlternative(-1);
            setFitToken((token) => token + 1);
          }}
        />
      )}
      {timeScenarioRoute && timeScenarioRoute === result && canUseRoute && !secondaryScreenOpen && (
        <TimeScenarioDialog
          route={timeScenarioRoute}
          options={{ speedKmh, stopsMinutes, fitness, surface }}
          connection={aiConnection}
          online={online}
          returnFocusRef={routeActionsTrigger}
          onClose={() => setTimeScenarioRoute(null)}
        />
      )}
      {aiReviewOpen && (
        <AiRouteReview
          connection={aiConnection}
          route={canUseRoute && !secondaryScreenOpen ? result : null}
          timing={personalTime}
          waypoints={editor.scheduleWaypoints}
          stopsMinutes={stopsMinutes}
          online={online}
          returnFocusRef={routeActionsTrigger}
          onClose={() => setAiReviewOpen(false)}
          onContinueInChat={(question, review) => {
            setInitialRouteReview({ question, review });
            setAiReviewOpen(false);
            setAiChatOpen(true);
            requestAnimationFrame(() => aiChatTrigger.current?.focus({ preventScroll: true }));
          }}
        />
      )}
      {exportRoute && (!secondaryScreenOpen || libraryOpen) && (
        <ExportDialog
          route={exportRoute}
          connection={aiConnection}
          online={online}
          personalTime={{ speedKmh: speeds[exportRoute.activity], stopsMinutes, fitness, surface }}
          onDownload={download}
          onClose={() => setExportRoute(null)}
        />
      )}
      {saveOpen && !secondaryScreenOpen && (
        <RouteDetailsDialog
          name={name}
          description={description}
          nameInputRef={routeNameInput}
          busy={saving}
          onNameChange={(value) => {
            setName(value);
            setDirty(true);
          }}
          onDescriptionChange={(value) => {
            setDescription(value);
            setDirty(true);
          }}
          onClose={() => setSaveOpen(false)}
          onSave={() => void doSave()}
        />
      )}
      {confirmation && !secondaryScreenOpen && (
        <Dialog
          title={t(confirmation.title)}
          compact
          initialFocusRef={confirmationCancel}
          dismissible={!(confirmation.secondaryAction && applyingManualRoute)}
          onClose={() => {
            if (confirmation.secondaryAction) cancelManualRoutePreparation();
            setConfirmation(null);
          }}
        >
          {confirmation.secondaryAction ? (
            <div className="confirmation-dialog-copy">
              <p>{t(confirmation.text)}</p>
              <p className="fine-print" id="confirmation-secondary-description">
                {t(confirmation.secondaryAction.description)}
              </p>
              {preparingGpxRoute && (
                <p className="fine-print" role="status">
                  {t('Preparing manual route…')}
                </p>
              )}
            </div>
          ) : (
            <p>{t(confirmation.text)}</p>
          )}
          <div
            className={`button-row${confirmation.secondaryAction ? ' confirmation-actions' : ''}`}
          >
            {!confirmation.secondaryAction && (
              <Button
                variant="ghost"
                ref={confirmationCancel}
                className="secondary"
                onClick={() => setConfirmation(null)}
              >
                {t('Cancel')}
              </Button>
            )}
            {confirmation.secondaryAction && (
              <Button
                variant="outline"
                disabled={confirmation.secondaryAction.disabled || preparingGpxRoute}
                aria-busy={preparingGpxRoute}
                aria-describedby="confirmation-secondary-description"
                onClick={() => {
                  const action = confirmation.secondaryAction?.action;
                  if (!action) return;
                  action();
                }}
              >
                {preparingGpxRoute && <LoaderCircle className="spin" aria-hidden="true" />}
                {t(confirmation.secondaryAction.label)}
              </Button>
            )}
            <Button
              variant="destructive"
              className="danger"
              disabled={preparingGpxRoute}
              onClick={() => {
                const action = confirmation.action;
                setConfirmation(null);
                action();
              }}
            >
              {t(confirmation.label)}
            </Button>
          </div>
        </Dialog>
      )}
      {pwaOpen && !secondaryScreenOpen && (
        <PwaDialog
          pwa={pwa}
          online={online}
          onClose={() => setPwaOpen(false)}
          onLibrary={() => {
            setPwaOpen(false);
            openLibrary();
          }}
        />
      )}
      {helpOpen && !secondaryScreenOpen && (
        <Dialog
          title={t('A few helpful things')}
          onClose={() => setHelpOpen(false)}
          footer={
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setHelpOpen(false);
                onboarding.replay();
              }}
            >
              {t('Show quick tour')}
            </Button>
          }
        >
          <div className="help-content">
            <h3>{t('Planning routes')}</h3>
            <p>
              {t(
                'Choose cycling or hiking and add points on the map or enter coordinates. Automatic routing follows roads and paths using OpenRouteService and needs internet. No separate map or routing account is needed.',
              )}
            </p>
            <p>
              {t(
                'If automatic routing is unavailable, try again later, draw a route manually, or open a saved route. Manual drawing connects points with straight lines; it does not check roads or access.',
              )}
            </p>
            <h3>{t('Your route, your device')}</h3>
            <p>
              {t(
                'Routes stay only in this browser on this device. There is no cloud copy. Clearing browser data deletes them. Download a JSON library backup from My routes before clearing browser data; GPX exports contain individual routes, not a library backup.',
              )}
            </p>
            <h3>{t('Without an internet connection')}</h3>
            <p>
              {t(
                'Visit the app online first so its offline shell can be cached. No offline map regions are downloaded.',
              )}
            </p>
            <ul>
              <li>
                {t(
                  'Available offline: saved routes and statistics, GPX import and export, library backups, and manual drawing by coordinates.',
                )}
              </li>
              <li>
                {t(
                  'Internet required: loading the map, automatic routing and round trips. This app is not an offline navigation map.',
                )}
              </li>
            </ul>
            <h3>{t('Take it with you')}</h3>
            <p>
              {t(
                'Export a GPX, then use the file-import feature supported by your GPS device or app. Check the official Strava or Komoot help for GPX import availability. There is no direct publishing integration.',
              )}
            </p>
            <h3>{t('Real data, honest limits')}</h3>
            <p>
              {t(
                'Routes are planning suggestions, not a guarantee of access or safety. Check signs, access restrictions, weather and current trail conditions before travelling. Round trips may differ from the requested distance.',
              )}
            </p>
            <p>
              {t(
                'Travel times are approximate and depend on your pace, stops and conditions. Elevation is shown only when complete height data is available from an imported GPX or a supported automatic route. Heights may be estimates, and missing values are not filled in.',
              )}
            </p>
            <p>
              {t(
                'Automatic routing uses the server-configured OpenRouteService account. A configured service is not a guarantee of live availability or remaining quota. After a provider limit, wait before retrying and check the account limits in its dashboard; repeated retries may consume more quota.',
              )}
            </p>
            <p>
              {t(
                'For deployments with regular public traffic, choose a map tile provider whose service terms and capacity fit expected usage. Public OSM tiles are best-effort, have no SLA and must not be bulk-downloaded. Configure map styles only with sources whose attribution, caching and usage requirements can be met.',
              )}{' '}
              <a
                href="https://operations.osmfoundation.org/policies/tiles/"
                target="_blank"
                rel="noreferrer"
              >
                {t('OpenStreetMap tile usage policy')}
              </a>
            </p>
            <h3>{t('Data & attribution')}</h3>
            <p>
              {t('Map data ©')}{' '}
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                {t('OpenStreetMap contributors')}
              </a>{' '}
              {' · '}
              <a
                href="https://opendatacommons.org/licenses/odbl/1-0/"
                target="_blank"
                rel="noreferrer"
              >
                ODbL
              </a>
            </p>
            <p>
              {t('Standard map: OpenStreetMap. Light map:')}{' '}
              <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">
                OpenFreeMap
              </a>
              {' · '}
              <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">
                OpenMapTiles
              </a>
              {' · '}
              <a
                href="https://www.thunderforest.com/maps/opencyclemap/"
                target="_blank"
                rel="noreferrer"
              >
                Thunderforest OpenCycleMap
              </a>
              {'. '}
              {t('Custom maps may use other providers; their credits appear on the map.')}
            </p>
            <p>
              {t('Routing by')}{' '}
              <a href="https://openrouteservice.org/" target="_blank" rel="noreferrer">
                OpenRouteService
              </a>
              {' / '}
              <a href="https://heigit.org/" target="_blank" rel="noreferrer">
                HeiGIT
              </a>
              {t(
                ', based on OpenStreetMap data. Data licenses and provider terms apply; exporting a file does not grant additional rights to the underlying data.',
              )}
            </p>
            <h3>{t('Online requests and your data')}</h3>
            <p>
              {t(
                'Loading a map sends requests directly to its providers, which receive your IP address and the requested map area. When you calculate an automatic route, its points are sent through the Roamlet server to OpenRouteService. Manual calculations and GPX processing run on your device; your saved library is not automatically uploaded or synced.',
              )}
            </p>
          </div>
        </Dialog>
      )}
    </div>
  );
}
