
(function() {
  const TAU = Math.PI * 2;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const clampUnitOr = (value, fallback) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? clamp(numeric, 0, 1) : fallback;
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpAngle = (from, to, t) => {
    const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    return from + delta * t;
  };
  const smooth = value => value * value * (3 - 2 * value);
  const WALL_PLACEMENT_FACES = ['back', 'left', 'front', 'right'];
  const CAMERA_PITCH_LIMIT = 1.48;
  const DESK_KEYBOARD_X = 0.08;
  const LIGHTING_LEGACY_IDS = { 'pendant-light': 'lamp' };
  const LIGHT_FIXTURE_IDS = new Set(['lamp', 'corner-tube', 'duo-uplighter', 'halo-orb', 'flex-uplighter', 'ambient-pylon', 'task-lamp', 'focus-light-bar', 'lava-lamp']);
  const getDecorBaseId = id => {
    const match = /^lighting:([a-z0-9-]+):\d+$/.exec(String(id || ''));
    return match ? match[1] : (LIGHTING_LEGACY_IDS[id] || String(id || ''));
  };
  const DECOR_PLACEMENT_ZONES = {
    'neon-sign': 'wall', 'plant-wall': 'wall', 'wall-monitor': 'wall', 'framed-cert': 'wall', 'server-poster': 'wall', 'moon-window': 'wall',
    'uplink-map': 'wall', 'award-shelf': 'wall', 'maintenance-clock': 'wall', 'fiber-art': 'wall', 'incident-board': 'wall', 'snack-shelf': 'wall', 'ops-beacon': 'wall', 'runbook-board': 'wall',
    'desk-mat': 'desk', 'tower-stack': 'desk', 'aquarium': 'desk', 'keyboard-glow': 'desk', 'mini-rack': 'desk', 'coffee-drone': 'desk',
    'desk-bonsai': 'desk', 'projector-pad': 'desk', 'lava-lamp': 'desk', 'uplink-radio': 'desk', 'task-lamp': 'desk', 'focus-light-bar': 'desk',
    'holo-globe': 'floor', 'chair-upgrade': 'floor', 'led-strip': 'floor', 'floor-runner': 'floor', 'hex-rug': 'floor', 'floor-bot': 'floor', 'light-grid': 'floor',
    'parts-bins': 'floor', 'retro-console': 'floor', 'bookcase': 'floor', 'model-sat': 'floor', 'cold-spares': 'floor', 'lamp': 'floor', 'corner-tube': 'floor', 'duo-uplighter': 'floor', 'halo-orb': 'floor', 'flex-uplighter': 'floor', 'ambient-pylon': 'floor', 'server-island': 'floor',
    'ops-workbench': 'floor', 'sidecar-table': 'floor', 'display-shelf': 'floor', 'lab-shelving': 'floor'
  };
  const WORLD_OPERATION_DISPLAY_DEFS = {
    loanAgreement: {
      id: 'loanAgreement', type: 'debtKeepsake', title: 'ORIGINAL LOAN AGREEMENT', width: 1.16, height: 0.74,
      interactive: true, label: 'Founder Office', defaultPlacement: { x: 0.28, y: 0.54, face: 'left' }
    },
    noc: {
      id: 'noc', type: 'noc', title: 'NOC OPERATIONS', width: 1.24, height: 0.82,
      interactive: true, label: 'NOC Display', defaultPlacement: { x: 0.58, y: 0.42, face: 'left' }
    },
    missionBoard: {
      id: 'missionBoard', type: 'missionBoard', title: 'MISSION BOARD', width: 1.24, height: 0.82,
      interactive: true, label: 'Mission Board', defaultPlacement: { x: 0.305, y: 0.374, face: 'right' }
    },
    network: {
      id: 'network', type: 'network', title: 'UPLINK MAP', width: 1.24, height: 0.82,
      interactive: true, label: 'Uplink Map', defaultPlacement: { x: 0.545, y: 0.374, face: 'right' }
    },
    founderRelay: {
      id: 'founderRelay', type: 'relay', title: 'FOUNDER\'S RELAY', width: 1.06, height: 0.54,
      interactive: false, label: 'Founder\'s Relay', defaultPlacement: { x: 0.779, y: 0.200, face: 'right' }
    }
  };

  const ASSET = name => new URL(`assets/${name}`, document.baseURI).href;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = Array.from(document.scripts).find(script => script.src === src);
      if (existing) {
        if (existing.dataset.loaded === 'true') return resolve();
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      if (new URL(src, document.baseURI).protocol !== 'file:') script.crossOrigin = 'anonymous';
      script.addEventListener('load', () => {
        script.dataset.loaded = 'true';
        resolve();
      }, { once: true });
      script.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
      document.head.appendChild(script);
    });
  }

  function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function base64ToUint8Array(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function base64ToFloat32Array(base64) {
    const bytes = base64ToUint8Array(base64);
    return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  }

  class Office3DScene {
    constructor({ canvas, hintEl, modeEl, onArcadeInteract = null, onArcadeInput = null, onComputerInteract = null, onRobotInteract = null, onStationInteract = null, onEditorViewChange = null }) {
      this.canvas = canvas;
      this.hintEl = hintEl || null;
      this.modeEl = modeEl || null;
      this.onArcadeInteract = typeof onArcadeInteract === 'function' ? onArcadeInteract : null;
      this.onArcadeInput = typeof onArcadeInput === 'function' ? onArcadeInput : null;
      this.arcadeScreenRenderer = null;
      this.onComputerInteract = typeof onComputerInteract === 'function' ? onComputerInteract : null;
      this.onRobotInteract = typeof onRobotInteract === 'function' ? onRobotInteract : null;
      this.onStationInteract = typeof onStationInteract === 'function' ? onStationInteract : null;
      this.onEditorViewChange = typeof onEditorViewChange === 'function' ? onEditorViewChange : null;
      this.loaded = false;
      this.destroyed = false;
      this.width = 0;
      this.height = 0;
      this.state = {
        tier: 0,
        suiteName: 'Regular Office',
        decorations: [],
        wallFinish: 'default',
        floorFinish: 'default',
        deskFinish: 'default',
        chairFinish: 'default',
        officeLightSettings: {},
        radioProfile: { enabled: true, station: 'shuffle', volume: 0.058 },
        placements: { wall: {}, floor: {}, desk: {} },
        floorBotProfile: { name: 'Floor Bot', voicePitch: 1, voiceSpeed: 1, speechFrequency: 1, voiceId: '', voiceEnabled: true, personality: 'funny' },
        soundEnabled: true
      };
      this.room = { width: 7.4, depth: 9.2, height: 3.4 };
      this.player = {
        x: 0.92,
        y: 1.62,
        z: 1.85,
        // Open the office toward the desk and active hardware, not into the front door.
        yaw: 0.14,
        pitch: -0.09,
        bob: 0,
        walkPhase: 0
      };
      this.pointerLocked = false;
      this.keys = Object.create(null);
      this.mobileControls = {
        available: false,
        active: false,
        strafe: 0,
        forward: 0,
        movePointerId: null,
        lookPointerId: null,
        lastLookX: 0,
        lastLookY: 0,
        moveControl: null,
        moveStick: null,
        lookControl: null,
        interactControl: null
      };
      this.lastTime = performance.now();
      this.lastRenderAt = 0;
      this.nextOverlayUpdateAt = 0;
      this.lastHintMessage = '';
      this.lastModeLabel = '';
      this.graphicsQuality = 'performance';
      this.graphicsProfile = null;
      this.appliedGraphicsProfileKey = '';
      this.autoPerformanceFallback = false;
      this.renderCostSamples = [];
      this.performanceStats = { renderedFrames: 0, totalRenderCostMs: 0, lastRenderCostMs: 0 };
      this.obstacles = [];
      this.placementObstacles = [];
      this.autoPath = [];
      this.autoStuckTimer = 0;
      this.autoIndex = 0;
      this.autoPauseUntil = 0;
      this.autoLookTarget = null;
      this.autoStuckTimer = 0;
      this.lastAutoPos = { x: 0, z: 0 };
      this.propGroups = [];
      this.dynamicDisplays = [];
      this.worldStations = [];
      this.operationsData = {
        credits: '0 CC', income: '0 CC/s', capacity: '0 / 0', availableTeams: 0, totalTeams: 0,
        activeMissions: [], activeIncidents: [], unlockedRegions: [], availableMissionCount: 0, logs: [], debt: null
      };
      this.operationsDataKey = '';
      this.arcadeDisplay = null;
      this.arcadeScreenState = { mode: 'attract', title: 'UPTIME ARCADE' };
      this.arcadePointerPress = null;
      this.arcadeSuppressClickUntil = 0;
      this.visualQATargets = Object.create(null);
      this.animatedLavaLamps = [];
      this.animatedSceneObjects = [];
      this.animationObjectCacheDirty = true;
      this.screenInteractive = { position: { x: 0, z: 0 }, radius: 1.1 };
      this.computerInteractive = { position: { x: 0, z: -this.room.depth / 2 + 1.84 }, radius: 1.65, yaw: 0 };
      this.textures = Object.create(null);
      this.materials = Object.create(null);
      this.assetsReady = false;
      this.lastSceneSignature = '';
      this.serverRackAudioAnchor = { x: -this.room.width / 2 + 0.72, y: 1.12, z: -this.room.depth / 2 + 1.08 };
      this.officeAudioListener = null;
      this.serverAmbience = {
        listener: null,
        sound: null,
        bufferReady: false,
        decodePromise: null,
        loading: false,
        primed: false,
        failed: false
      };
      this.backgroundMusic = {
        listener: null,
        gain: null,
        buffers: [],
        decodePromise: null,
        loading: false,
        loaded: false,
        primed: false,
        failed: false,
        currentSource: null,
        currentTrack: null,
        lastTrackId: '',
        nextTimer: null,
        volume: 0.058
      };
      this.footstepAudio = {
        listener: null,
        gain: null,
        buffers: [],
        decodePromise: null,
        loading: false,
        loaded: false,
        primed: false,
        failed: false,
        lastTrackId: '',
        stepTimer: 0,
        wasMoving: false,
        activeSources: new Set(),
        volume: 0.21168
      };
      this.deskMonitorModel = {
        geometry: null,
        material: null,
        boundsSize: null,
        loaded: false,
        failed: false
      };
      this.raisingDeskModel = {
        loaded: false,
        failed: false,
        topGeometry: null,
        frameGeometry: null,
        boundsSize: null
      };
      this.chairModel = {
        loaded: false,
        failed: false,
        meshes: [],
        boundsSize: null,
        textureSources: null,
        loadedTextures: null
      };
      this.keyboardModel = {
        loaded: false,
        failed: false,
        meshes: [],
        boundsSize: null
      };
      this.mouseModel = {
        loaded: false,
        failed: false,
        meshes: [],
        boundsSize: null,
        textureSources: null,
        loadedTextures: null
      };
      this.lavaLampModel = {
        loaded: false,
        failed: false,
        parts: [],
        boundsSize: null
      };
      this.serverRackModel = {
        loaded: false,
        failed: false,
        parts: [],
        boundsSize: null
      };
      this.aestheticFloorTileModel = {
        loaded: false,
        failed: false,
        parts: [],
        boundsSize: null,
        textureDataUrl: '',
        texture: null,
        materialSpec: null
      };
      this.sciFiFloorTileModel = {
        loaded: false,
        failed: false,
        parts: [],
        boundsSize: null,
        textureDataUrl: '',
        texture: null,
        materialSpec: null
      };
      this.pendantLightModel = {
        loaded: false,
        failed: false,
        meshes: [],
        boundsSize: null
      };
      this.placementMode = null;
      this.moveMode = null;
      this.topDownEditView = null;
      this.moveFocusMarker = null;
      this.selectableDecor = [];
      this.moveFocusMarker = null;
      this._placementRaycaster = null;
      this._boundPlacementPointerMove = this.handlePlacementPointerMove.bind(this);
      this._arcadeLoadId = 0;
      this.floorBot = { active: false, x: -2.35, z: 2.65, targetX: -2.35, targetZ: 2.65, state: 'patrol', timer: 0, routeIndex: 0, speechUntil: 0, speechText: '', loopCount: 0, dwellUntil: 0, speed: 0.78, lastLineAt: 0, patrolPoints: null };
      this._boundResize = this.resize.bind(this);
      this._boundLoop = this.loop.bind(this);
      this._boundMouseMove = this.handleMouseMove.bind(this);
      this._boundPointer = this.handlePointerLockChange.bind(this);
      this._boundPlacementWheel = this.handlePlacementWheel.bind(this);
      this._boundArcadePointerDown = this.handleArcadePointerDown.bind(this);
      this._boundArcadePointerUp = this.handleArcadePointerUp.bind(this);
      this._boundArcadePointerCancel = this.handleArcadePointerCancel.bind(this);
      this._boundArcadeContextMenu = this.handleArcadeContextMenu.bind(this);
      this._boundKey = this.handleKey.bind(this);
      this._boundBlur = this.handleBlur.bind(this);
      this._boundMobileMoveDown = this.handleMobileMoveDown.bind(this);
      this._boundMobileMoveMove = this.handleMobileMoveMove.bind(this);
      this._boundMobileMoveEnd = this.handleMobileMoveEnd.bind(this);
      this._boundMobileLookDown = this.handleMobileLookDown.bind(this);
      this._boundMobileLookMove = this.handleMobileLookMove.bind(this);
      this._boundMobileLookEnd = this.handleMobileLookEnd.bind(this);
      this._boundMobileInteract = this.handleMobileInteract.bind(this);
      this.bindEvents();
      this.boot();
    }

    static async ensureEngine() {
      if (window.THREE) return window.THREE;
      if (!Office3DScene._enginePromise) {
        Office3DScene._enginePromise = loadScript(ASSET('vendor/three.min.js')).then(() => {
          if (!window.THREE) throw new Error('Three.js did not initialize.');
          return window.THREE;
        });
      }
      return Office3DScene._enginePromise;
    }

    getGraphicsProfile() {
      const requested = ['auto', 'performance', 'balanced', 'quality'].includes(this.graphicsQuality) ? this.graphicsQuality : 'auto';
      const deviceMemory = Number(navigator.deviceMemory || 0);
      const lowPowerDevice = (Number(navigator.hardwareConcurrency || 0) > 0 && navigator.hardwareConcurrency <= 4) || (deviceMemory > 0 && deviceMemory <= 4);
      const effective = requested === 'auto'
        ? (this.autoPerformanceFallback || lowPowerDevice ? 'performance' : 'balanced')
        : requested;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, effective === 'performance' ? 0.85 : effective === 'balanced' ? 1 : 1.25);
      if (effective === 'performance') {
        return { requested, effective, pixelRatio, shadows: false, shadowMapSize: 512, activeFps: 30, idleFps: 15, displayInterval: 0.5, overlayInterval: 160 };
      }
      if (effective === 'quality') {
        return { requested, effective, pixelRatio, shadows: true, shadowMapSize: 1024, activeFps: 60, idleFps: 24, displayInterval: 0.12, overlayInterval: 70 };
      }
      return { requested, effective, pixelRatio, shadows: true, shadowMapSize: 512, activeFps: 45, idleFps: 20, displayInterval: 0.24, overlayInterval: 110 };
    }

    setGraphicsQuality(quality = 'performance', force = false) {
      this.graphicsQuality = ['auto', 'performance', 'balanced', 'quality'].includes(quality) ? quality : 'performance';
      const profile = this.getGraphicsProfile();
      const profileKey = `${profile.effective}:${profile.pixelRatio}:${profile.shadows}:${profile.shadowMapSize}`;
      this.graphicsProfile = profile;
      document.body?.classList.toggle('performance-graphics', profile.effective === 'performance');
      if (!force && profileKey === this.appliedGraphicsProfileKey) return;
      this.appliedGraphicsProfileKey = profileKey;
      if (!this.renderer) return;
      this.renderer.setPixelRatio(profile.pixelRatio);
      this.renderer.shadowMap.enabled = profile.shadows;
      this.renderer.shadowMap.type = profile.shadows && profile.effective === 'quality' ? this.THREE.PCFSoftShadowMap : this.THREE.BasicShadowMap;
      if (this.overheadLight) {
        this.overheadLight.castShadow = profile.shadows;
        this.overheadLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      }
      this.renderer.shadowMap.needsUpdate = true;
      this.resize();
    }

    getRenderFrameInterval() {
      const profile = this.graphicsProfile || this.getGraphicsProfile();
      const active = this.isManualControlActive() || this.placementMode || this.moveMode || this.computerTransition || this.arcadeTransition;
      return 1000 / (active ? profile.activeFps : profile.idleFps);
    }

    recordRenderCost(costMs) {
      this.performanceStats.renderedFrames += 1;
      this.performanceStats.totalRenderCostMs += costMs;
      this.performanceStats.lastRenderCostMs = costMs;
      if (this.graphicsQuality !== 'auto' || this.autoPerformanceFallback) return;
      this.renderCostSamples.push(costMs);
      if (this.renderCostSamples.length > 45) this.renderCostSamples.shift();
      if (this.renderCostSamples.length < 30) return;
      const average = this.renderCostSamples.reduce((sum, value) => sum + value, 0) / this.renderCostSamples.length;
      if (average > 22) {
        this.autoPerformanceFallback = true;
        this.setGraphicsQuality('auto', true);
      }
    }

    async boot() {
      try {
        this.setHint('Loading 3D office suite…');
        const THREE = await Office3DScene.ensureEngine();
        if (this.destroyed) return;
        this.THREE = THREE;
        this.initThree();
        await this.preloadAssets();
        if (this.destroyed) return;
        this.loaded = true;
        this.rebuildScene();
        this.resize();
        requestAnimationFrame(this._boundLoop);
      } catch (error) {
        console.error(error);
        this.setHint('3D suite failed to load.');
        const status=document.getElementById('officeBootStatus');
        if(status)status.textContent='Office could not load. Reload to try again.';
      }
    }

    bindEvents() {
      if (!this.canvas) return;
      this.canvas.addEventListener('click', event => {
        if (!this.loaded) return;
        this.primeOfficeAudio();
        if (this.placementMode) {
          if (this.placementMode.freeRoam && !this.isTopDownEditActive() && !this.mobileControls.available && !this.pointerLocked) {
            this.resumeManualControl();
            event.preventDefault();
            return;
          }
          if (this.isTopDownEditActive()) {
            const placement = this.getFreeRoamPlacement(event);
            if (placement) {
              this.placementMode.placement = placement;
              if (placement.face) this.placementMode.face = placement.face;
              this.positionPlacementGhost(placement);
            }
          }
          this.commitPlacementMode();
          event.preventDefault();
          return;
        }
        if (this.moveMode) {
          if (this.moveMode.freeRoam && !this.isTopDownEditActive() && !this.mobileControls.available && !this.pointerLocked) {
            this.resumeManualControl();
            event.preventDefault();
            return;
          }
          this.handleMoveModeClick(event);
          event.preventDefault();
          return;
        }
        if (this.arcadeHold && this.onArcadeInput) {
          if (this.arcadeSuppressClickUntil > performance.now()) {
            event.preventDefault();
            return;
          }
          const point = this.getArcadeScreenPointer(event);
          if (point) this.onArcadeInput({ type: 'pointer', button: 'primary', ...point });
          event.preventDefault();
          return;
        }
        if (this.mobileControls.available) {
          this.activateMobileControls();
          event.preventDefault();
          return;
        }
        if (document.pointerLockElement !== this.canvas) {
          this.canvas.requestPointerLock?.();
        }
      });
      this.canvas.addEventListener('pointerdown', this._boundArcadePointerDown);
      this.canvas.addEventListener('pointerup', this._boundArcadePointerUp);
      this.canvas.addEventListener('pointercancel', this._boundArcadePointerCancel);
      this.canvas.addEventListener('contextmenu', this._boundArcadeContextMenu);
      this.canvas.addEventListener('pointermove', this._boundPlacementPointerMove);
      this.canvas.addEventListener('wheel', this._boundPlacementWheel, { passive: false });
      document.addEventListener('pointerlockchange', this._boundPointer);
      document.addEventListener('mousemove', this._boundMouseMove);
      window.addEventListener('keydown', this._boundKey);
      window.addEventListener('keyup', this._boundKey);
      window.addEventListener('blur', this._boundBlur);
      window.addEventListener('resize', this._boundResize);
      this.bindMobileControls();
    }

    clearArcadePointerPress() {
      const press = this.arcadePointerPress;
      if (press?.timer) window.clearTimeout(press.timer);
      this.arcadePointerPress = null;
    }

    handleArcadePointerDown(event) {
      if (!this.loaded || !this.arcadeHold || !this.onArcadeInput || event.button !== 0) return;
      const point = this.getArcadeScreenPointer(event);
      if (!point) return;
      this.clearArcadePointerPress();
      const press = { pointerId: event.pointerId, point, held: false, timer: null };
      press.timer = window.setTimeout(() => {
        if (this.arcadePointerPress !== press) return;
        press.held = true;
        this.arcadeSuppressClickUntil = performance.now() + 750;
        this.onArcadeInput({ type: 'pointer', button: 'hold', ...press.point });
      }, 420);
      this.arcadePointerPress = press;
    }

    handleArcadePointerUp(event) {
      const press = this.arcadePointerPress;
      if (!press || event.pointerId !== press.pointerId) return;
      if (press.held) this.arcadeSuppressClickUntil = performance.now() + 750;
      this.clearArcadePointerPress();
    }

    handleArcadePointerCancel(event) {
      const press = this.arcadePointerPress;
      if (!press || event.pointerId !== press.pointerId) return;
      this.clearArcadePointerPress();
    }

    handleArcadeContextMenu(event) {
      if (!this.loaded || !this.arcadeHold || !this.onArcadeInput) return;
      event.preventDefault();
      if (this.arcadeSuppressClickUntil > performance.now()) return;
      const point = this.getArcadeScreenPointer(event);
      if (point) this.onArcadeInput({ type: 'pointer', button: 'secondary', ...point });
    }

    bindMobileControls() {
      const controls = this.mobileControls;
      controls.moveControl = document.getElementById('mobileMoveControl');
      controls.moveStick = document.getElementById('mobileMoveStick');
      controls.lookControl = document.getElementById('mobileLookControl');
      controls.interactControl = document.getElementById('mobileInteractControl');
      controls.moveControl?.addEventListener('pointerdown', this._boundMobileMoveDown);
      controls.moveControl?.addEventListener('pointermove', this._boundMobileMoveMove);
      controls.moveControl?.addEventListener('pointerup', this._boundMobileMoveEnd);
      controls.moveControl?.addEventListener('pointercancel', this._boundMobileMoveEnd);
      controls.lookControl?.addEventListener('pointerdown', this._boundMobileLookDown);
      controls.lookControl?.addEventListener('pointermove', this._boundMobileLookMove);
      controls.lookControl?.addEventListener('pointerup', this._boundMobileLookEnd);
      controls.lookControl?.addEventListener('pointercancel', this._boundMobileLookEnd);
      controls.interactControl?.addEventListener('pointerdown', this._boundMobileInteract);
      this.syncMobileControls();
    }

    isMobileControlsAvailable() {
      const coarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
      return !!coarsePointer && Number(window.innerWidth || 0) <= 900;
    }

    syncMobileControls() {
      const controls = this.mobileControls;
      controls.available = this.isMobileControlsAvailable();
      if (!controls.available) {
        controls.active = false;
        this.clearMobileMove();
      }
      this.updateMobileControlsVisibility();
    }

    updateMobileControlsVisibility() {
      const controls = this.mobileControls;
      const freeRoamEditing = !!(this.placementMode?.freeRoam || this.moveMode?.freeRoam);
      const visible = !!controls.available && !this.computerHold && !this.arcadeHold && (!this.placementMode && !this.moveMode || freeRoamEditing);
      document.body?.classList.toggle('mobile-office-controls-visible', visible);
    }

    isFreeRoamEditing() {
      return !!(this.placementMode?.freeRoam || this.moveMode?.freeRoam);
    }

    isTopDownEditActive() {
      return !!this.topDownEditView?.active;
    }

    isManualControlActive() {
      return this.pointerLocked || !!(this.mobileControls?.available && this.mobileControls.active) || this.isFreeRoamEditing();
    }

    activateMobileControls() {
      const freeRoamEditing = !!(this.placementMode?.freeRoam || this.moveMode?.freeRoam);
      if (!this.mobileControls.available || !this.loaded || this.computerHold || this.arcadeHold || ((this.placementMode || this.moveMode) && !freeRoamEditing)) return;
      this.mobileControls.active = true;
      this.updateOverlay();
    }

    clearMobileMove() {
      const controls = this.mobileControls;
      if (!controls) return;
      controls.strafe = 0;
      controls.forward = 0;
      controls.movePointerId = null;
      if (controls.moveStick) controls.moveStick.style.transform = 'translate(-50%, -50%)';
    }

    updateMobileMove(event) {
      const controls = this.mobileControls;
      const pad = controls.moveControl;
      if (!pad) return;
      const rect = pad.getBoundingClientRect();
      const radius = Math.max(1, Math.min(rect.width, rect.height) * 0.31);
      let dx = event.clientX - (rect.left + rect.width / 2);
      let dy = event.clientY - (rect.top + rect.height / 2);
      const distance = Math.hypot(dx, dy);
      if (distance > radius) {
        dx = dx / distance * radius;
        dy = dy / distance * radius;
      }
      controls.strafe = dx / radius;
      controls.forward = -dy / radius;
      if (controls.moveStick) controls.moveStick.style.transform = `translate(-50%, -50%) translate(${dx}px, ${dy}px)`;
    }

    handleMobileMoveDown(event) {
      if (!this.mobileControls.available || event.pointerType === 'mouse') return;
      event.preventDefault();
      this.activateMobileControls();
      this.mobileControls.movePointerId = event.pointerId;
      this.mobileControls.moveControl?.setPointerCapture?.(event.pointerId);
      this.updateMobileMove(event);
    }

    handleMobileMoveMove(event) {
      if (event.pointerId !== this.mobileControls.movePointerId) return;
      event.preventDefault();
      this.updateMobileMove(event);
    }

    handleMobileMoveEnd(event) {
      if (event.pointerId !== this.mobileControls.movePointerId) return;
      event.preventDefault();
      this.clearMobileMove();
    }

    handleMobileLookDown(event) {
      if (!this.mobileControls.available || event.pointerType === 'mouse') return;
      event.preventDefault();
      this.activateMobileControls();
      const controls = this.mobileControls;
      controls.lookPointerId = event.pointerId;
      controls.lastLookX = event.clientX;
      controls.lastLookY = event.clientY;
      controls.lookControl?.setPointerCapture?.(event.pointerId);
    }

    handleMobileLookMove(event) {
      const controls = this.mobileControls;
      if (event.pointerId !== controls.lookPointerId) return;
      event.preventDefault();
      this.player.yaw -= (event.clientX - controls.lastLookX) * 0.008;
      this.player.pitch = clamp(this.player.pitch - (event.clientY - controls.lastLookY) * 0.006, -CAMERA_PITCH_LIMIT, CAMERA_PITCH_LIMIT);
      controls.lastLookX = event.clientX;
      controls.lastLookY = event.clientY;
    }

    handleMobileLookEnd(event) {
      if (event.pointerId !== this.mobileControls.lookPointerId) return;
      event.preventDefault();
      this.mobileControls.lookPointerId = null;
    }

    handleMobileInteract(event) {
      if (!this.mobileControls.available || event.pointerType === 'mouse') return;
      event.preventDefault();
      this.activateMobileControls();
      this.primeOfficeAudio();
      if (this.placementMode) {
        this.commitPlacementMode();
        return;
      }
      if (this.moveMode) {
        this.handleMoveModeClick();
        return;
      }
      this.performNearbyInteraction();
    }

    destroy() {
      this.destroyed = true;
      if (this.canvas) {
        this.clearArcadePointerPress();
        this.canvas.removeEventListener('pointerdown', this._boundArcadePointerDown);
        this.canvas.removeEventListener('pointerup', this._boundArcadePointerUp);
        this.canvas.removeEventListener('pointercancel', this._boundArcadePointerCancel);
        this.canvas.removeEventListener('contextmenu', this._boundArcadeContextMenu);
        this.canvas.removeEventListener('pointermove', this._boundPlacementPointerMove);
        this.canvas.removeEventListener('wheel', this._boundPlacementWheel);
      }
      const controls = this.mobileControls;
      controls.moveControl?.removeEventListener('pointerdown', this._boundMobileMoveDown);
      controls.moveControl?.removeEventListener('pointermove', this._boundMobileMoveMove);
      controls.moveControl?.removeEventListener('pointerup', this._boundMobileMoveEnd);
      controls.moveControl?.removeEventListener('pointercancel', this._boundMobileMoveEnd);
      controls.lookControl?.removeEventListener('pointerdown', this._boundMobileLookDown);
      controls.lookControl?.removeEventListener('pointermove', this._boundMobileLookMove);
      controls.lookControl?.removeEventListener('pointerup', this._boundMobileLookEnd);
      controls.lookControl?.removeEventListener('pointercancel', this._boundMobileLookEnd);
      controls.interactControl?.removeEventListener('pointerdown', this._boundMobileInteract);
      document.removeEventListener('pointerlockchange', this._boundPointer);
      document.removeEventListener('mousemove', this._boundMouseMove);
      window.removeEventListener('keydown', this._boundKey);
      window.removeEventListener('keyup', this._boundKey);
      window.removeEventListener('blur', this._boundBlur);
      window.removeEventListener('resize', this._boundResize);
      try {
        this.stopBackgroundMusicAudio();
        this.stopFootstepAudio();
        const ambience = this.serverAmbience;
        if (ambience?.sound?.isPlaying) ambience.sound.stop();
      } catch (error) {
        console.warn('Could not stop office audio cleanly.', error);
      }
      if (this.root) {
        this.clearRoot();
        this.retainedOfficeResources().forEach(resource => resource.dispose());
        this.overheadLight?.shadow.dispose();
      }
      this.roomSpillTexture?.dispose();
      if (this.renderer) this.renderer.dispose();
    }

    handleBlur() {
      this.keys = Object.create(null);
      this.clearMobileMove();
    }

    handlePointerLockChange() {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      this.updateOverlay();
    }

    releaseManualControl() {
      if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
      this.pointerLocked = false;
      this.keys = Object.create(null);
      this.mobileControls.active = false;
      this.clearMobileMove();
      this.updateOverlay();
    }

    resumeManualControl() {
      if (!this.canvas || !this.loaded || this.computerHold || this.arcadeHold) return;
      if (this.mobileControls.available) {
        this.activateMobileControls();
        return;
      }
      if (document.pointerLockElement === this.canvas) {
        this.pointerLocked = true;
        this.updateOverlay();
        return;
      }
      try {
        this.canvas.focus?.();
        const lockRequest = this.canvas.requestPointerLock?.();
        if (lockRequest && typeof lockRequest.catch === 'function') {
          lockRequest.catch(() => {
            this.pointerLocked = document.pointerLockElement === this.canvas;
            this.updateOverlay('click the room once to resume mouse look');
          });
        }
      } catch (error) {
        this.pointerLocked = document.pointerLockElement === this.canvas;
        this.updateOverlay('click the room once to resume mouse look');
      }
    }

    prepareForDecorEditing() {
      if (this.computerHold || this.computerTransition) {
        const exit = this.getDeskExitPose();
        this.computerTransition = null;
        this.computerHold = false;
        this.computerView = null;
        this.player.x = exit.x;
        this.player.y = exit.y || this.player.y || 1.62;
        this.player.z = exit.z;
        this.player.yaw = exit.yaw;
        this.player.pitch = exit.pitch;
        this.player.bob = 0;
        this.player.walkPhase = 0;
      }
      if (this.arcadeHold || this.arcadeTransition) {
        this.arcadeHold = false;
        this.arcadeTransition = null;
        this.arcadeView = null;
      }
    }

    getTopDownEditPose() {
      const room = this.room || { width: 7.4, depth: 9.2, height: 3.4 };
      const verticalFov = (this.camera?.fov || 66) * Math.PI / 180;
      const aspect = Math.max(0.35, Number(this.camera?.aspect) || 1);
      const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
      const heightForWidth = (room.width * 0.56) / Math.max(0.08, Math.tan(horizontalFov / 2));
      const heightForDepth = (room.depth * 0.56) / Math.max(0.08, Math.tan(verticalFov / 2));
      return {
        x: 0,
        y: Math.max(room.height + 1.2, heightForWidth, heightForDepth),
        z: 0,
        yaw: 0,
        // This is intentionally outside the first-person pitch clamp. A plan
        // view must look straight down at the room, not almost straight down.
        pitch: -Math.PI / 2,
        bob: 0,
        walkPhase: 0
      };
    }

    enterTopDownEditView() {
      if ((!this.placementMode && !this.moveMode) || this.isTopDownEditActive()) return this.isTopDownEditActive();
      this.topDownEditView = {
        active: true,
        returnPose: {
          x: this.player.x,
          y: this.player.y,
          z: this.player.z,
          yaw: this.player.yaw,
          pitch: this.player.pitch,
          bob: this.player.bob,
          walkPhase: this.player.walkPhase
        }
      };
      this.releaseManualControl();
      Object.assign(this.player, this.getTopDownEditPose());
      this.camera?.position.set(this.player.x, this.player.y, this.player.z);
      this.camera?.rotation.set(this.player.pitch, this.player.yaw, 0, 'YXZ');
      document.body?.classList.add('floorplan-edit-mode');
      this.updateFreeRoamPlacement();
      this.updateOverlay('floorplan view');
      this.onEditorViewChange?.({ topDown: true });
      return true;
    }

    exitTopDownEditView(resumeManual = false) {
      if (!this.isTopDownEditActive()) return false;
      const returnPose = this.topDownEditView.returnPose;
      this.topDownEditView = null;
      document.body?.classList.remove('floorplan-edit-mode');
      if (returnPose) Object.assign(this.player, returnPose);
      if (resumeManual) this.resumeManualControl();
      this.updateOverlay();
      this.onEditorViewChange?.({ topDown: false });
      return true;
    }

    toggleTopDownEditView() {
      return this.isTopDownEditActive()
        ? this.exitTopDownEditView(true)
        : this.enterTopDownEditView();
    }

    updateTopDownEditView() {
      if (!this.isTopDownEditActive()) return;
      Object.assign(this.player, this.getTopDownEditPose());
    }

    handleMouseMove(event) {
      const freeRoamEditing = !!(this.placementMode?.freeRoam || this.moveMode?.freeRoam);
      if ((this.placementMode || this.moveMode) && !freeRoamEditing) return;
      if (!this.pointerLocked || !this.loaded) return;
      this.player.yaw -= event.movementX * 0.0022;
      this.player.pitch = clamp(this.player.pitch - event.movementY * 0.0020, -CAMERA_PITCH_LIMIT, CAMERA_PITCH_LIMIT);
    }

    normalizeWallFace(face) {
      return WALL_PLACEMENT_FACES.includes(face) ? face : 'back';
    }

    getWallFaceLabel(face) {
      return {
        back: 'Back',
        left: 'Left',
        front: 'Front',
        right: 'Right'
      }[this.normalizeWallFace(face)] || 'Back';
    }

    getNearestWallFaceFromYaw(yaw = this.player?.yaw || 0) {
      const rawYaw = Number.isFinite(Number(yaw)) ? Number(yaw) : 0;
      const normalizedYaw = ((rawYaw % TAU) + TAU) % TAU;
      const candidates = [
        { face: 'back', yaw: 0 },
        { face: 'left', yaw: Math.PI / 2 },
        { face: 'front', yaw: Math.PI },
        { face: 'right', yaw: Math.PI * 1.5 }
      ];
      let best = candidates[0];
      let bestDelta = Infinity;
      candidates.forEach(candidate => {
        const delta = Math.abs(Math.atan2(Math.sin(normalizedYaw - candidate.yaw), Math.cos(normalizedYaw - candidate.yaw)));
        if (delta < bestDelta) {
          bestDelta = delta;
          best = candidate;
        }
      });
      return best.face;
    }

    getNearestSurfaceViewIndexFromYaw(yaw = this.player?.yaw || 0) {
      const rawYaw = Number.isFinite(Number(yaw)) ? Number(yaw) : 0;
      const normalizedYaw = ((rawYaw % TAU) + TAU) % TAU;
      const candidates = [
        { index: 0, yaw: 0 },
        { index: 1, yaw: Math.PI * 1.5 },
        { index: 2, yaw: Math.PI },
        { index: 3, yaw: Math.PI / 2 }
      ];
      let best = candidates[0];
      let bestDelta = Infinity;
      candidates.forEach(candidate => {
        const delta = Math.abs(Math.atan2(Math.sin(normalizedYaw - candidate.yaw), Math.cos(normalizedYaw - candidate.yaw)));
        if (delta < bestDelta) {
          bestDelta = delta;
          best = candidate;
        }
      });
      return best.index;
    }

    getWallPlacementBounds(face = 'back') {
      const room = this.room || { width: 7.4, depth: 9.2, height: 3.4 };
      const wallFace = this.normalizeWallFace(face);
      const marginSide = 0.55;
      const marginTop = 0.38;
      const marginBottom = 0.72;
      const depthInset = 0.075;
      const vertical = {
        min: marginBottom,
        max: Math.max(marginBottom + 0.6, room.height - marginTop)
      };
      if (wallFace === 'left' || wallFace === 'right') {
        return {
          face: wallFace,
          minAlong: -room.depth / 2 + 0.8,
          maxAlong: room.depth / 2 - 0.8,
          minY: vertical.min,
          maxY: vertical.max,
          x: wallFace === 'left' ? -room.width / 2 + depthInset : room.width / 2 - depthInset
        };
      }
      return {
        face: wallFace,
        minAlong: -room.width / 2 + marginSide,
        maxAlong: room.width / 2 - marginSide,
        minY: vertical.min,
        maxY: vertical.max,
        z: wallFace === 'back' ? -room.depth / 2 + depthInset : room.depth / 2 - depthInset
      };
    }

    normalizeWallPlacement(point, face = 'back') {
      const b = this.getWallPlacementBounds(face);
      const alongValue = b.face === 'left' || b.face === 'right' ? point.z : point.x;
      const x = clamp((alongValue - b.minAlong) / Math.max(0.001, b.maxAlong - b.minAlong), 0, 1);
      const y = clamp((point.y - b.minY) / Math.max(0.001, b.maxY - b.minY), 0, 1);
      return { x, y, face: b.face };
    }

    wallPlacementToWorld(placement = { x: 0.5, y: 0.55, face: 'back' }) {
      const face = this.normalizeWallFace(placement.face);
      const b = this.getWallPlacementBounds(face);
      const px = Number.isFinite(Number(placement.x)) ? Number(placement.x) : 0.5;
      const py = Number.isFinite(Number(placement.y)) ? Number(placement.y) : 0.55;
      const along = lerp(b.minAlong, b.maxAlong, clamp(px, 0, 1));
      const vertical = lerp(b.minY, b.maxY, clamp(py, 0, 1));
      if (face === 'left') return { x: b.x, y: vertical, z: along, rotationY: Math.PI / 2, face };
      if (face === 'right') return { x: b.x, y: vertical, z: along, rotationY: -Math.PI / 2, face };
      if (face === 'front') return { x: along, y: vertical, z: b.z, rotationY: Math.PI, face };
      return { x: along, y: vertical, z: b.z, rotationY: 0, face };
    }

    getWallPlacementPlane(face = 'back') {
      const THREE = this.THREE;
      const wallFace = this.normalizeWallFace(face);
      const b = this.getWallPlacementBounds(wallFace);
      if (wallFace === 'left') return new THREE.Plane(new THREE.Vector3(1, 0, 0), -b.x);
      if (wallFace === 'right') return new THREE.Plane(new THREE.Vector3(-1, 0, 0), b.x);
      if (wallFace === 'front') return new THREE.Plane(new THREE.Vector3(0, 0, -1), b.z);
      return new THREE.Plane(new THREE.Vector3(0, 0, 1), -b.z);
    }

    getPlacementViewForFace(face = 'back') {
      const wallFace = this.normalizeWallFace(face);
      const room = this.room || { width: 7.4, depth: 9.2, height: 3.4 };
      const poses = {
        back: { x: 0, z: Math.max(1.25, room.depth / 2 - 2.35), yaw: 0, pitch: -0.08 },
        front: { x: 0, z: Math.min(-1.25, -room.depth / 2 + 2.35), yaw: Math.PI, pitch: -0.08 },
        left: { x: Math.max(1.2, room.width / 2 - 1.85), z: 0, yaw: Math.PI / 2, pitch: -0.08 },
        right: { x: Math.min(-1.2, -room.width / 2 + 1.85), z: 0, yaw: -Math.PI / 2, pitch: -0.08 }
      };
      return poses[wallFace] || poses.back;
    }

    applyPlacementView(face = 'back') {
      const view = this.getPlacementViewForFace(face);
      this.player.x = view.x;
      this.player.z = view.z;
      this.player.yaw = view.yaw;
      this.player.pitch = view.pitch;
      this.player.bob = 0;
      this.updateOverlay('placement mode');
    }

    cyclePlacementWall(step = 1) {
      if (!this.placementMode || this.placementMode.zone !== 'wall') return;
      const currentFace = this.normalizeWallFace(this.placementMode.face);
      const currentIndex = Math.max(0, WALL_PLACEMENT_FACES.indexOf(currentFace));
      const nextIndex = (currentIndex + step + WALL_PLACEMENT_FACES.length) % WALL_PLACEMENT_FACES.length;
      const nextFace = WALL_PLACEMENT_FACES[nextIndex];
      this.placementMode.face = nextFace;
      this.placementMode.placement.face = nextFace;
      this.applyPlacementView(nextFace);
      this.positionPlacementGhost(this.placementMode.placement);
    }

    cyclePlacementSide(step = 1) {
      if (!this.placementMode) return;
      const zone = this.normalizePlacementZone(this.placementMode.zone || 'wall');
      if (zone === 'wall') {
        this.cyclePlacementWall(step);
        return;
      }
      this.cycleSurfacePlacementView(step);
    }

    setDecorMoveModeView({ viewZone = 'wall', face = 'back', viewIndex = 0, supportSurface = 'desk' } = {}) {
      if (!this.moveMode) return;
      const safeZone = this.normalizePlacementZone(viewZone);
      if (safeZone === 'desk') {
        this.moveMode.viewZone = 'desk';
        this.moveMode.viewIndex = 0;
        this.moveMode.face = this.normalizeWallFace(face || this.moveMode.face || 'back');
        this.moveMode.supportSurface = this.getAvailableDeskSupportIds().includes(supportSurface) ? supportSurface : 'desk';
        this.applyDecorPlacementView('desk', this.moveMode.face, 0, this.moveMode.supportSurface);
      } else if (safeZone === 'floor') {
        const index = ((Math.round(Number(viewIndex) || 0) % 4) + 4) % 4;
        this.moveMode.viewZone = 'floor';
        this.moveMode.viewIndex = index;
        this.moveMode.face = this.normalizeWallFace(face || this.moveMode.face || 'back');
        this.applyDecorPlacementView('floor', this.moveMode.face, index);
      } else {
        const normalizedFace = this.normalizeWallFace(face || this.moveMode.face || 'back');
        this.moveMode.viewZone = 'wall';
        this.moveMode.viewIndex = 0;
        this.moveMode.face = normalizedFace;
        this.applyPlacementView(normalizedFace);
      }
      this.updateOverlay('move mode');
    }

    applyMoveModeWallView(face = 'back') {
      this.setDecorMoveModeView({ viewZone: 'wall', face });
    }

    cycleMoveModeWall(step = 1) {
      if (!this.moveMode) return;
      const viewZone = this.normalizePlacementZone(this.moveMode.viewZone || 'wall');
      if (viewZone === 'floor') {
        const current = Number.isFinite(Number(this.moveMode.viewIndex)) ? Number(this.moveMode.viewIndex) : 0;
        const next = ((current + step) % 4 + 4) % 4;
        this.setDecorMoveModeView({ viewZone: 'floor', face: this.moveMode.face || 'back', viewIndex: next });
        return;
      }
      if (viewZone === 'desk') return;
      const currentFace = this.normalizeWallFace(this.moveMode.face || 'back');
      const currentIndex = Math.max(0, WALL_PLACEMENT_FACES.indexOf(currentFace));
      const nextIndex = (currentIndex + step + WALL_PLACEMENT_FACES.length) % WALL_PLACEMENT_FACES.length;
      this.setDecorMoveModeView({ viewZone: 'wall', face: WALL_PLACEMENT_FACES[nextIndex] || 'back' });
    }

    getSurfacePlacementViewPose(zone = 'floor', viewIndex = 0, supportSurface = 'desk') {
      const safeZone = this.normalizePlacementZone(zone);
      const room = this.room || { width: 7.4, depth: 9.2, height: 3.4 };
      const index = ((Math.round(Number(viewIndex) || 0) % 4) + 4) % 4;
      if (safeZone === 'desk') {
        const support = this.resolveDeskSupportSurface(supportSurface);
        const distance = Math.max(1.34, support.depth / 2 + 1.24);
        const yaw = support.rotationY || 0;
        return {
          x: support.x + Math.sin(yaw) * distance,
          z: support.z + Math.cos(yaw) * distance,
          yaw,
          pitch: -0.34
        };
      }
      const poses = [
        { x: 0, z: room.depth / 2 - 1.8, yaw: 0, pitch: -0.52 },
        { x: Math.min(-1.15, -room.width / 2 + 1.55), z: 0, yaw: -Math.PI / 2, pitch: -0.52 },
        { x: 0, z: -room.depth / 2 + 1.8, yaw: Math.PI, pitch: -0.52 },
        { x: Math.max(1.15, room.width / 2 - 1.55), z: 0, yaw: Math.PI / 2, pitch: -0.52 }
      ];
      return poses[index] || poses[0];
    }

    cycleSurfacePlacementView(step = 1) {
      if (!this.placementMode) return;
      const zone = this.normalizePlacementZone(this.placementMode.zone || 'floor');
      if (zone === 'wall') return;
      const current = Number.isFinite(Number(this.placementMode.viewIndex)) ? Number(this.placementMode.viewIndex) : 0;
      const next = ((current + step) % 4 + 4) % 4;
      this.placementMode.viewIndex = next;
      this.applyDecorPlacementView(zone, this.placementMode.face || 'back', next, this.placementMode.placement?.support || 'desk');
      this.positionPlacementGhost(this.placementMode.placement);
    }

    rotatePlacementItem(step = 1) {
      if (!this.placementMode) return;
      const zone = this.normalizePlacementZone(this.placementMode.zone || 'wall');
      if (zone === 'wall') return;
      const increment = zone === 'floor' ? Math.PI / 2 : Math.PI / 12;
      const direction = Number(step) < 0 ? -1 : 1;
      const current = Number.isFinite(Number(this.placementMode.placement?.rotation)) ? Number(this.placementMode.placement.rotation) : 0;
      const snapped = Math.round(current / increment) * increment;
      this.placementMode.placement.rotation = snapped + increment * direction;
      this.positionPlacementGhost(this.placementMode.placement);
      if (zone === 'desk' && this.placementMode.surfaceTargetValid === false) this.setSurfacePlacementTargetState(false);
    }

    getWallPlacementFromPointer(event, face = null) {
      if (!this.camera || !this.canvas || !this.THREE) return null;
      const THREE = this.THREE;
      const wallFace = this.normalizeWallFace(face || this.placementMode?.face || 'back');
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const ndc = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -(((event.clientY - rect.top) / rect.height) * 2 - 1)
      );
      if (!this._placementRaycaster) this._placementRaycaster = new THREE.Raycaster();
      this._placementRaycaster.setFromCamera(ndc, this.camera);
      const plane = this.getWallPlacementPlane(wallFace);
      const point = new THREE.Vector3();
      const hit = this._placementRaycaster.ray.intersectPlane(plane, point);
      if (!hit) return null;
      const b = this.getWallPlacementBounds(wallFace);
      if (wallFace === 'left' || wallFace === 'right') {
        point.z = clamp(point.z, b.minAlong, b.maxAlong);
        point.x = b.x;
      } else {
        point.x = clamp(point.x, b.minAlong, b.maxAlong);
        point.z = b.z;
      }
      point.y = clamp(point.y, b.minY, b.maxY);
      return this.normalizeWallPlacement(point, wallFace);
    }

    tagDecorAsMoveTarget(group, { id = '', zone = 'floor', placement = null } = {}) {
      if (!group || !id) return group;
      const target = { id, zone: this.normalizePlacementZone(zone) };
      if (placement && typeof placement === 'object') target.placement = Object.assign({}, placement);
      group.userData.decorMoveTarget = target;
      group.traverse?.(child => {
        child.userData.decorMoveTarget = target;
      });
      return group;
    }

    registerSelectableDecor(group, data = {}) {
      if (!group || data.ghost) return group;
      this.tagDecorAsMoveTarget(group, data);
      if (!this.selectableDecor) this.selectableDecor = [];
      this.selectableDecor.push(group);
      return group;
    }

    getDecorMoveTargetFromObject(object) {
      let node = object;
      while (node) {
        if (node.userData?.decorMoveTarget) return node.userData.decorMoveTarget;
        node = node.parent;
      }
      return null;
    }

    pickDecorMoveTarget(event) {
      if (!this.camera || !this.canvas || !this.THREE || !this.selectableDecor?.length) return null;
      const THREE = this.THREE;
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const useReticle = !!this.moveMode?.freeRoam
        && !this.isTopDownEditActive()
        && (!event || this.pointerLocked || this.mobileControls?.active);
      const ndc = new THREE.Vector2(
        useReticle ? 0 : ((event.clientX - rect.left) / rect.width) * 2 - 1,
        useReticle ? 0 : -(((event.clientY - rect.top) / rect.height) * 2 - 1)
      );
      if (!this._placementRaycaster) this._placementRaycaster = new THREE.Raycaster();
      this._placementRaycaster.setFromCamera(ndc, this.camera);
      const hits = this._placementRaycaster.intersectObjects(this.selectableDecor, true);
      for (const hit of hits) {
        const target = this.getDecorMoveTargetFromObject(hit.object);
        if (target?.id) return Object.assign({}, target);
      }
      return null;
    }

    clearMoveFocusMarker() {
      if (this.moveFocusMarker && this.root) this.root.remove(this.moveFocusMarker);
      this.moveFocusMarker = null;
    }

    showMoveFocusMarker(target) {
      if (!target || !this.root || !this.THREE) return;
      this.clearMoveFocusMarker();
      const THREE = this.THREE;
      const zone = this.normalizePlacementZone(target.zone || 'floor');
      const spec = zone === 'wall' ? this.getWallPlacedDecorSpec(target.id) : this.getPlacedPropSpec(target.id);
      const world = zone === 'wall' ? this.wallPlacementToWorld(target.placement || {}) : this.decorPlacementToWorld(zone, target.placement || {});
      const bounds = zone === 'wall' ? null : this.getPropModelBounds(target.id);
      const footprint = zone === 'wall' ? null : this.getPlacementFootprint(zone, target.id, target.placement || {});
      const width = bounds ? bounds.width : spec.w || 0.5;
      const height = bounds ? Math.max(0.14, bounds.maxY - bounds.minY) : spec.h || 0.6;
      const depth = bounds ? bounds.depth : 0.08;
      const marker = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(width + 0.06, height + 0.06, depth + 0.06)),
        new THREE.LineBasicMaterial({ color: 0x7deaff, transparent: true, opacity: 0.88, depthTest: false })
      );
      marker.position.set(footprint ? footprint.x : world.x, bounds ? world.y + bounds.minY + height / 2 : world.y, footprint ? footprint.z : world.z);
      marker.rotation.y = world.rotationY || 0;
      marker.renderOrder = 20;
      this.root.add(marker);
      this.moveFocusMarker = marker;
    }

    getMoveModeTargets(zone = null) {
      const requestedZone = zone ? this.normalizePlacementZone(zone) : null;
      const seen = new Set();
      return (this.selectableDecor || []).map(group => group?.userData?.decorMoveTarget).filter(target => {
        if (!target?.id) return false;
        const normalizedZone = this.normalizePlacementZone(target.zone || 'floor');
        if (requestedZone && normalizedZone !== requestedZone) return false;
        const key = `${normalizedZone}:${target.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    getNearestFloorPlacementViewForTarget(target) {
      const world = this.decorPlacementToWorld('floor', target.placement || {});
      let bestIndex = 0;
      let bestDistance = Infinity;
      for (let index = 0; index < 4; index += 1) {
        const pose = this.getSurfacePlacementViewPose('floor', index);
        const distance = Math.hypot(pose.x - world.x, pose.z - world.z);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = index;
        }
      }
      return bestIndex;
    }

    focusNextDecorMoveTarget(step = 1) {
      if (!this.moveMode) return null;
      const zone = this.normalizePlacementZone(this.moveMode.viewZone || 'wall');
      const targets = this.getMoveModeTargets(zone);
      if (!targets.length) {
        this.clearMoveFocusMarker();
        this.updateOverlay(`no ${zone} items in this view`);
        return null;
      }
      const current = Number.isFinite(Number(this.moveMode.focusIndex)) ? Number(this.moveMode.focusIndex) : -1;
      const direction = Number(step) < 0 ? -1 : 1;
      const index = ((current + direction) % targets.length + targets.length) % targets.length;
      const target = targets[index];
      this.moveMode.focusIndex = index;
      this.moveMode.focusedId = target.id;
      if (this.moveMode.freeRoam) {
        this.showMoveFocusMarker(target);
        this.updateOverlay(`focused ${target.id}; walk over and click it to grab`);
        return target;
      }
      if (zone === 'wall') {
        this.setDecorMoveModeView({ viewZone: 'wall', face: target.placement?.face || this.moveMode.face || 'back' });
      } else if (zone === 'floor') {
        this.setDecorMoveModeView({ viewZone: 'floor', viewIndex: this.getNearestFloorPlacementViewForTarget(target) });
      } else {
        this.setDecorMoveModeView({ viewZone: 'desk', supportSurface: target.placement?.support || 'desk' });
      }
      this.showMoveFocusMarker(target);
      this.updateOverlay(`focused ${target.id}; click it to grab`);
      return target;
    }

    handleMoveModeClick(event) {
      if (!this.moveMode) return;
      const picked = this.pickDecorMoveTarget(event);
      if (!picked) {
        this.updateOverlay('click a highlighted item or use Focus Next');
        return;
      }
      const mode = this.moveMode;
      picked.moveModeView = {
        viewZone: this.normalizePlacementZone(mode.viewZone || 'wall'),
        face: this.normalizeWallFace(mode.face || 'back'),
        viewIndex: Number.isFinite(Number(mode.viewIndex)) ? Number(mode.viewIndex) : 0
      };
      this.finishDecorMoveMode(false, { preserveTopDown: this.isTopDownEditActive() });
      if (mode.onSelect) mode.onSelect(picked);
    }

    startDecorMoveMode({ onSelect = null, onCancel = null, face = null, viewZone = 'wall', viewIndex = 0 } = {}) {
      if (!this.loaded || !this.root) return;
      this.prepareForDecorEditing();
      const safeViewZone = this.normalizePlacementZone(viewZone);
      const startingFace = WALL_PLACEMENT_FACES.includes(face)
        ? face
        : (safeViewZone === 'wall' ? this.getNearestWallFaceFromYaw(this.player?.yaw) : 'back');
      this.releaseManualControl();
      this.pointerLocked = false;
      this.keys = Object.create(null);
      this.cancelPlacementMode(false);
      this.dockFloorBotForMoveMode();
      this.moveMode = {
        face: this.normalizeWallFace(startingFace),
        viewZone: safeViewZone,
        viewIndex: Number.isFinite(Number(viewIndex)) ? Number(viewIndex) : 0,
        freeRoam: true,
        onSelect: typeof onSelect === 'function' ? onSelect : null,
        onCancel: typeof onCancel === 'function' ? onCancel : null
      };
      this.canvas?.classList.add('is-moving-decor');
      if (!this.isTopDownEditActive()) this.resumeManualControl();
      this.updateOverlay('move mode');
    }

    finishDecorMoveMode(notify = false, options = {}) {
      const mode = this.moveMode;
      this.moveMode = null;
      this.clearMoveFocusMarker();
      this.canvas?.classList.remove('is-moving-decor');
      if (!options.preserveTopDown) this.exitTopDownEditView(false);
      this.updateOverlay();
      if (notify && mode?.onCancel) mode.onCancel();
    }

    cancelDecorMoveMode(notify = true) {
      if (!this.moveMode) return;
      this.finishDecorMoveMode(notify);
    }

    handlePlacementPointerMove(event) {
      if (!this.placementMode || !this.loaded) return;
      if (this.placementMode.freeRoam && this.pointerLocked) return;
      const placement = this.getPlacementFromPointer(event);
      if (this.placementMode.freeRoam) {
        this.applyFreeRoamPlacement(placement);
        return;
      }
      if (!placement) return;
      this.placementMode.placement = placement;
      if (placement.face) this.placementMode.face = placement.face;
      this.positionPlacementGhost(placement);
    }

    handlePlacementWheel(event) {
      if (!this.placementMode || !this.loaded) return;
      const zone = this.normalizePlacementZone(this.placementMode.zone || 'wall');
      if (zone === 'wall') return;
      const delta = Number(event.deltaY || 0);
      if (!Number.isFinite(delta) || Math.abs(delta) < 0.01) return;
      this.rotatePlacementItem(delta < 0 ? 1 : -1);
      event.preventDefault();
      event.stopPropagation();
    }

    normalizePlacementZone(zone = 'wall') {
      return ['wall', 'floor', 'desk'].includes(zone) ? zone : 'floor';
    }

    normalizeStoredPlacement(zone = 'floor', placement = null) {
      if (!placement || typeof placement !== 'object') return null;
      const safeZone = this.normalizePlacementZone(zone);
      const rawX = Number(placement.x);
      const rawY = Number(placement.y);
      if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return null;
      const normalized = { x: clamp(rawX, 0, 1), y: clamp(rawY, 0, 1) };
      if (safeZone === 'wall') {
        normalized.face = this.normalizeWallFace(placement.face || 'back');
      } else {
        normalized.rotation = Number.isFinite(Number(placement.rotation)) ? Number(placement.rotation) : 0;
        if (safeZone === 'desk') normalized.support = typeof placement.support === 'string' ? placement.support : 'desk';
      }
      return normalized;
    }

    getDecorPlacementZone(id) {
      return this.normalizePlacementZone(DECOR_PLACEMENT_ZONES[getDecorBaseId(id)] || 'floor');
    }

    getFloorBotDockPlacement() {
      const saved = (((this.state.placements || {}).floor || {})['floor-bot']) || null;
      return saved ? Object.assign({}, saved) : this.getDefaultDecorPlacement('floor-bot', 'floor');
    }

    getFloorBotDockWorld() {
      return this.decorPlacementToWorld('floor', this.getFloorBotDockPlacement());
    }

    dockFloorBotForMoveMode() {
      if (!this.floorBot?.active) return;
      const dockWorld = this.getFloorBotDockWorld();
      const rotationY = Number.isFinite(Number(dockWorld.rotationY)) ? Number(dockWorld.rotationY) : 0;
      const restingX = dockWorld.x;
      const restingZ = dockWorld.z + Math.cos(rotationY) * 0.12;
      const bot = this.floorBot;
      bot.homeX = restingX;
      bot.homeZ = restingZ;
      bot.x = restingX;
      bot.z = restingZ;
      bot.targetX = restingX;
      bot.targetZ = restingZ;
      bot.state = 'charging';
      bot.routeIndex = 0;
      bot.loopCount = 0;
      bot.dwellUntil = performance.now() + 60000;
      bot.chargeUntil = performance.now() + 60000;
      bot.hasAnnouncedResume = false;
      bot.patrolStartedAt = 0;
      bot.speechText = '';
      bot.speechUntil = 0;
      if (bot.mesh) {
        bot.mesh.position.set(restingX, 0, restingZ);
        bot.mesh.rotation.y = rotationY;
      }
    }

    getDeskFrameSpec() {
      const frame = this.state.deskFrame || 'default';
      const specs = {
        default: { id: 'default', width: 2.40, depth: 0.86, centerZOffset: 0.18, useUploadedModel: true },
        wide: { id: 'wide', width: 3.22, depth: 1.00, centerZOffset: 0.16, cableTray: true },
        command: { id: 'command', width: 3.36, depth: 1.02, centerZOffset: 0.14, wing: true, cableTray: true },
        studio: { id: 'studio', width: 3.78, depth: 1.16, centerZOffset: 0.12, cableTray: true }
      };
      return specs[frame] || specs.default;
    }

    getDeskSupportDefinitions() {
      return {
        'ops-workbench': { label: 'Ops Workbench', width: 1.48, depth: 0.56, height: 0.79 },
        'sidecar-table': { label: 'Rolling Sidecar', width: 0.82, depth: 0.58, height: 0.68 },
        'display-shelf': { label: 'Showcase Shelf', width: 0.92, depth: 0.42, height: 1.42 },
        'lab-shelving': { label: 'Lab Storage Shelf', width: 1.34, depth: 0.48, height: 1.28 }
      };
    }

    getDeskSupportSurface(supportId = 'desk') {
      const id = typeof supportId === 'string' ? supportId : 'desk';
      if (id === 'desk') {
        const frame = this.getDeskFrameSpec();
        const room = this.room || { depth: 9.2 };
        const deskZ = -room.depth / 2 + 0.62;
        const layout = this.deskLayout || {
          x: 0,
          z: deskZ + frame.centerZOffset,
          width: frame.width,
          depth: frame.depth,
          surfaceY: 0.84
        };
        return {
          id: 'desk', label: 'Main Desk', x: layout.x, z: layout.z, y: layout.surfaceY,
          width: Math.max(0.52, layout.width - 0.10), depth: Math.max(0.32, layout.depth - 0.10), rotationY: 0
        };
      }
      if (id === 'fixture-storage-cabinet') {
        const room = this.room || { width: 7.4, depth: 9.2 };
        const deskZ = -room.depth / 2 + 0.62;
        return {
          id,
          label: 'Storage Cabinet',
          x: room.width / 2 - 1.72,
          z: deskZ + 0.22,
          y: 1.56,
          width: 0.72,
          depth: 0.66,
          rotationY: 0
        };
      }
      const definition = this.getDeskSupportDefinitions()[id];
      if (!definition || !(this.state.decorations || []).includes(id)) return null;
      if (this.decorationPlacementStatuses?.[id]?.status === 'stored') return null;
      const placement = ((this.state.placements || {}).floor || {})[id] || this.getDefaultDecorPlacement(id, 'floor');
      const world = this.decorPlacementToWorld('floor', placement);
      const surface = this.getPropModelBounds(id).supportSurface;
      const yaw = world.rotationY || 0;
      return Object.assign({}, definition, {
        id,
        x: world.x + surface.x * Math.cos(yaw) + surface.z * Math.sin(yaw),
        z: world.z - surface.x * Math.sin(yaw) + surface.z * Math.cos(yaw),
        y: world.y + surface.y,
        width: Math.min(definition.width, surface.width),
        depth: Math.min(definition.depth, surface.depth),
        rotationY: yaw
      });
    }

    getAvailableDeskSupportIds() {
      const ids = ['desk', 'fixture-storage-cabinet'];
      Object.keys(this.getDeskSupportDefinitions()).forEach(id => {
        if (this.getDeskSupportSurface(id)) ids.push(id);
      });
      return ids;
    }

    getDeskSupportSurfaces() {
      return this.getAvailableDeskSupportIds()
        .map(id => this.getDeskSupportSurface(id))
        .filter(Boolean);
    }

    resolveDeskSupportSurface(supportId = 'desk') {
      return this.getDeskSupportSurface(supportId) || this.getDeskSupportSurface('desk');
    }

    getMainDeskHardwareFootprints() {
      const support = this.getDeskSupportSurface('desk');
      if (!support) return [];
      const room = this.room || { depth: 9.2 };
      const deskZ = -room.depth / 2 + 0.62;
      const tiers = [
        { cols: 2, rows: 1, scale: 0.6 },
        { cols: 3, rows: 1, scale: 0.56 },
        { cols: 2, rows: 2, scale: 0.62 },
        { cols: 3, rows: 2, scale: 0.58 }
      ];
      const spec = this.state.tier >= 3 ? tiers[3] : this.state.tier >= 2 ? tiers[2] : this.state.tier >= 1 ? tiers[1] : tiers[0];
      const totalWidth = spec.cols * spec.scale + (spec.cols - 1) * 0.12;
      const startX = -totalWidth / 2 + spec.scale / 2 + 0.12;
      const baseZ = deskZ - 0.10;
      const mountZ = baseZ - 0.14;
      const entries = [
        { id: 'monitor mount', supportId: 'desk', footprint: this.getFloorFootprint(0.12, mountZ, Math.max(0.34, totalWidth), 0.20, 0) },
        { id: 'keyboard', supportId: 'desk', footprint: this.getFloorFootprint(0.08, deskZ + 0.18, 0.84, 0.24, 0), allowsDeskMatUnderlay: true },
        { id: 'mouse', supportId: 'desk', footprint: this.getFloorFootprint(0.76, deskZ + 0.14, 0.12, 0.17, 0), allowsDeskMatUnderlay: true }
      ];
      for (let row = 0; row < spec.rows; row += 1) {
        for (let col = 0; col < spec.cols; col += 1) {
          const x = startX + col * (spec.scale + 0.12);
          entries.push({ id: `monitor ${row * spec.cols + col + 1}`, supportId: 'desk', footprint: this.getFloorFootprint(x, baseZ, spec.scale + 0.035, 0.16, 0) });
        }
      }
      return entries;
    }

    getDeskHardwareLift(kind) {
      const deskMatId = (this.state.decorations || []).find(id => getDecorBaseId(id) === 'desk-mat');
      if (!deskMatId) return -0.002;
      const placement = ((this.state.placements || {}).desk || {})[deskMatId] || this.getDefaultDecorPlacement(deskMatId, 'desk');
      if ((placement?.support || 'desk') !== 'desk') return -0.002;
      const matFootprint = this.getPlacementFootprint('desk', deskMatId, placement);
      const hardware = this.getMainDeskHardwareFootprints().find(entry => entry.id === kind);
      if (!hardware || !this.placementFootprintsIntersect(matFootprint, hardware.footprint, 0)) return -0.002;
      // The thin mat deliberately receives the hardware by a few millimeters.
      return 0.006;
    }

    getPlacementSupportLabel() {
      const supportId = this.placementMode?.placement?.support || 'desk';
      return this.resolveDeskSupportSurface(supportId)?.label || 'Main Desk';
    }

    cyclePlacementSupportSurface(step = 1) {
      if (!this.placementMode || this.normalizePlacementZone(this.placementMode.zone) !== 'desk') return;
      const ids = this.getAvailableDeskSupportIds();
      const current = this.placementMode.placement?.support || 'desk';
      const index = Math.max(0, ids.indexOf(current));
      const next = ids[(index + (Number(step) < 0 ? -1 : 1) + ids.length) % ids.length] || 'desk';
      this.placementMode.placement.support = next;
      this.applyDecorPlacementView('desk', this.placementMode.face || 'back', 0, next);
      this.positionPlacementGhost(this.placementMode.placement);
      this.updateOverlay(`placing on ${this.getPlacementSupportLabel()}`);
    }

    getSurfacePlacementBounds(zone = 'floor') {
      const room = this.room || { width: 7.4, depth: 9.2, height: 3.4 };
      const safeZone = this.normalizePlacementZone(zone);
      if (safeZone === 'desk') {
        const support = this.resolveDeskSupportSurface(this.placementMode?.placement?.support || 'desk');
        return {
          zone: safeZone,
          minX: support.x - support.width / 2,
          maxX: support.x + support.width / 2,
          minZ: support.z - support.depth / 2,
          maxZ: support.z + support.depth / 2,
          y: support.y
        };
      }
      return { zone: 'floor', minX: -room.width / 2 + 0.7, maxX: room.width / 2 - 0.7, minZ: -room.depth / 2 + 0.7, maxZ: room.depth / 2 - 0.7, y: 0.018 };
    }

    decorPlacementToWorld(zone = 'floor', placement = { x: 0.5, y: 0.5 }) {
      const safeZone = this.normalizePlacementZone(zone);
      if (safeZone === 'wall') return this.wallPlacementToWorld(placement);
      if (safeZone === 'desk') {
        const support = this.resolveDeskSupportSurface(placement?.support || 'desk');
        const px = Number.isFinite(Number(placement.x)) ? Number(placement.x) : 0.5;
        const py = Number.isFinite(Number(placement.y)) ? Number(placement.y) : 0.5;
        const localX = lerp(-support.width / 2, support.width / 2, clamp(px, 0, 1));
        const localZ = lerp(-support.depth / 2, support.depth / 2, clamp(py, 0, 1));
        const c = Math.cos(support.rotationY || 0);
        const s = Math.sin(support.rotationY || 0);
        const rotation = Number.isFinite(Number(placement.rotation)) ? Number(placement.rotation) : 0;
        return {
          x: support.x + localX * c + localZ * s,
          y: support.y,
          z: support.z - localX * s + localZ * c,
          rotationY: (support.rotationY || 0) + rotation,
          zone: safeZone,
          support: support.id
        };
      }
      const b = this.getSurfacePlacementBounds(safeZone);
      const px = Number.isFinite(Number(placement.x)) ? Number(placement.x) : 0.5;
      const py = Number.isFinite(Number(placement.y)) ? Number(placement.y) : 0.5;
      const rotationY = Number.isFinite(Number(placement.rotation)) ? Number(placement.rotation) : 0;
      return { x: lerp(b.minX, b.maxX, clamp(px, 0, 1)), y: b.y, z: lerp(b.minZ, b.maxZ, clamp(py, 0, 1)), rotationY, zone: safeZone };
    }

    getDeskPlacementFromRay(ray, rotation = 0) {
      if (!ray || !this.THREE) return null;
      const THREE = this.THREE;
      let nearest = null;
      this.getDeskSupportSurfaces().forEach(support => {
        const point = new THREE.Vector3();
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -support.y);
        if (!ray.intersectPlane(plane, point)) return;
        const c = Math.cos(support.rotationY || 0);
        const s = Math.sin(support.rotationY || 0);
        const dx = point.x - support.x;
        const dz = point.z - support.z;
        const localX = dx * c - dz * s;
        const localZ = dx * s + dz * c;
        if (Math.abs(localX) > support.width / 2 || Math.abs(localZ) > support.depth / 2) return;
        const distance = ray.origin.distanceToSquared(point);
        if (!nearest || distance < nearest.distance) {
          nearest = {
            distance,
            placement: {
              x: clamp((localX + support.width / 2) / Math.max(0.001, support.width), 0, 1),
              y: clamp((localZ + support.depth / 2) / Math.max(0.001, support.depth), 0, 1),
              rotation,
              support: support.id
            }
          };
        }
      });
      return nearest?.placement || null;
    }

    getSurfacePlacementFromPointer(event, zone = 'floor') {
      if (!this.camera || !this.canvas || !this.THREE) return null;
      const THREE = this.THREE;
      const safeZone = this.normalizePlacementZone(zone);
      const b = this.getSurfacePlacementBounds(safeZone);
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -(((event.clientY - rect.top) / rect.height) * 2 - 1));
      if (!this._placementRaycaster) this._placementRaycaster = new THREE.Raycaster();
      this._placementRaycaster.setFromCamera(ndc, this.camera);
      const rotation = Number.isFinite(Number(this.placementMode?.placement?.rotation)) ? Number(this.placementMode.placement.rotation) : 0;
      if (safeZone === 'desk') return this.getDeskPlacementFromRay(this._placementRaycaster.ray, rotation);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -b.y);
      const point = new THREE.Vector3();
      const hit = this._placementRaycaster.ray.intersectPlane(plane, point);
      if (!hit) return null;
      point.x = clamp(point.x, b.minX, b.maxX);
      point.z = clamp(point.z, b.minZ, b.maxZ);
      return {
        x: clamp((point.x - b.minX) / Math.max(0.001, b.maxX - b.minX), 0, 1),
        y: clamp((point.z - b.minZ) / Math.max(0.001, b.maxZ - b.minZ), 0, 1),
        rotation
      };
    }

    getPlacementFromPointer(event) {
      if (this.placementMode?.freeRoam) return this.getFreeRoamPlacement(event);
      const zone = this.normalizePlacementZone(this.placementMode?.zone || 'wall');
      return zone === 'wall' ? this.getWallPlacementFromPointer(event) : this.getSurfacePlacementFromPointer(event, zone);
    }

    getFreeRoamPlacement(event = null) {
      if (!this.camera || !this.canvas || !this.THREE || !this.placementMode) return null;
      const THREE = this.THREE;
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const clientX = Number.isFinite(Number(event?.clientX)) ? Number(event.clientX) : rect.left + rect.width / 2;
      const clientY = Number.isFinite(Number(event?.clientY)) ? Number(event.clientY) : rect.top + rect.height / 2;
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -(((clientY - rect.top) / rect.height) * 2 - 1)
      );
      if (!this._placementRaycaster) this._placementRaycaster = new THREE.Raycaster();
      this._placementRaycaster.setFromCamera(ndc, this.camera);
      const zone = this.normalizePlacementZone(this.placementMode.zone || 'floor');

      if (zone === 'wall') {
        let nearest = null;
        WALL_PLACEMENT_FACES.forEach(face => {
          const bounds = this.getWallPlacementBounds(face);
          const point = new THREE.Vector3();
          if (!this._placementRaycaster.ray.intersectPlane(this.getWallPlacementPlane(face), point)) return;
          const along = face === 'left' || face === 'right' ? point.z : point.x;
          if (along < bounds.minAlong || along > bounds.maxAlong || point.y < bounds.minY || point.y > bounds.maxY) return;
          const distance = this._placementRaycaster.ray.origin.distanceToSquared(point);
          if (!nearest || distance < nearest.distance) nearest = { point, face, distance };
        });
        return nearest ? this.normalizeWallPlacement(nearest.point, nearest.face) : null;
      }

      const rotation = Number.isFinite(Number(this.placementMode.placement?.rotation)) ? Number(this.placementMode.placement.rotation) : 0;
      if (zone === 'desk') return this.getDeskPlacementFromRay(this._placementRaycaster.ray, rotation) || { surfaceMiss: true };
      const bounds = this.getSurfacePlacementBounds(zone);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -bounds.y);
      const point = new THREE.Vector3();
      if (!this._placementRaycaster.ray.intersectPlane(plane, point)) return null;
      point.x = clamp(point.x, bounds.minX, bounds.maxX);
      point.z = clamp(point.z, bounds.minZ, bounds.maxZ);
      return {
        x: clamp((point.x - bounds.minX) / Math.max(0.001, bounds.maxX - bounds.minX), 0, 1),
        y: clamp((point.z - bounds.minZ) / Math.max(0.001, bounds.maxZ - bounds.minZ), 0, 1),
        rotation
      };
    }

    setSurfacePlacementTargetState(valid, reason = '') {
      if (!this.placementMode) return;
      this.placementMode.surfaceTargetValid = !!valid;
      if (!valid) this.setPlacementGhostValidity(false, reason || 'Aim at a desk, table, cabinet, or shelf.');
    }

    applyFreeRoamPlacement(placement) {
      if (!this.placementMode) return false;
      const zone = this.normalizePlacementZone(this.placementMode.zone || 'floor');
      if (zone === 'desk' && (!placement || placement.surfaceMiss)) {
        this.setSurfacePlacementTargetState(false);
        return false;
      }
      if (!placement) return false;
      this.placementMode.surfaceTargetValid = true;
      this.placementMode.placement = placement;
      if (placement.face) this.placementMode.face = placement.face;
      this.positionPlacementGhost(placement);
      return true;
    }

    updateFreeRoamPlacement() {
      if (!this.placementMode?.freeRoam || !this.loaded) return;
      // In floorplan mode the pointer picks the floor directly. Recasting from
      // the center each frame would pull the ghost back beneath the reticle.
      if (this.isTopDownEditActive()) return;
      this.applyFreeRoamPlacement(this.getFreeRoamPlacement());
    }

    getPlacementViewForZone(zone = 'floor', viewIndex = 0, supportSurface = 'desk') {
      const safeZone = this.normalizePlacementZone(zone);
      if (safeZone === 'wall') return this.getPlacementViewForFace('back');
      return this.getSurfacePlacementViewPose(safeZone, viewIndex, supportSurface);
    }

    applyDecorPlacementView(zone = 'wall', face = 'back', viewIndex = 0, supportSurface = 'desk') {
      const safeZone = this.normalizePlacementZone(zone);
      const view = safeZone === 'wall' ? this.getPlacementViewForFace(face) : this.getPlacementViewForZone(safeZone, viewIndex, supportSurface);
      this.player.x = view.x;
      this.player.z = view.z;
      this.player.yaw = view.yaw;
      this.player.pitch = view.pitch;
      this.player.bob = 0;
      this.updateOverlay('placement mode');
    }

    startWallPlacement(args = {}) {
      this.startDecorPlacement(Object.assign({}, args, { zone: 'wall' }));
    }

    startDecorPlacement({ zone = 'wall', itemId, itemName = 'decor', placement = null, viewIndex = 0, onPlace = null, onCancel = null } = {}) {
      const safeZone = this.normalizePlacementZone(zone);
      if (!itemId || !this.loaded || !this.root) return;
      this.prepareForDecorEditing();
      this.releaseManualControl();
      this.pointerLocked = false;
      this.keys = Object.create(null);
      this.cancelPlacementMode(false);
      const safePlacement = placement || (safeZone === 'wall' ? { x: 0.5, y: 0.56, face: 'back' } : { x: 0.5, y: 0.5 });
      const normalizedFace = safeZone === 'wall' ? this.normalizeWallFace(safePlacement.face) : null;
      const normalizedPlacement = {
        x: clampUnitOr(safePlacement.x, 0.5),
        y: clampUnitOr(safePlacement.y, safeZone === 'wall' ? 0.56 : 0.5)
      };
      if (safeZone === 'wall') normalizedPlacement.face = normalizedFace;
      else {
        normalizedPlacement.rotation = Number.isFinite(Number(safePlacement.rotation)) ? Number(safePlacement.rotation) : 0;
        if (safeZone === 'desk') normalizedPlacement.support = this.getAvailableDeskSupportIds().includes(safePlacement.support) ? safePlacement.support : 'desk';
      }
      const initialViewIndex = safeZone === 'floor'
        ? (Number.isFinite(Number(viewIndex)) ? ((Math.round(Number(viewIndex)) % 4) + 4) % 4 : this.getNearestSurfaceViewIndexFromYaw(this.player?.yaw))
        : 0;
      const fixture = safeZone === 'wall' ? WORLD_OPERATION_DISPLAY_DEFS[itemId] : null;
      const ghost = fixture
        ? this.createWorldOperationsDisplay(Object.assign({}, fixture, { placement: normalizedPlacement, ghost: true }))
        : safeZone === 'wall'
          ? this.createPlacedWallDecoration(itemId, normalizedPlacement, { ghost: true, label: itemName })
        : this.createPlacedPropDecoration(itemId, safeZone, normalizedPlacement, { ghost: true, label: itemName });
      this.placementMode = {
        zone: safeZone,
        face: normalizedFace,
        itemId,
        itemName,
        placement: normalizedPlacement,
        viewIndex: initialViewIndex,
        freeRoam: true,
        surfaceTargetValid: safeZone !== 'desk',
        ghost,
        onPlace: typeof onPlace === 'function' ? onPlace : null,
        onCancel: typeof onCancel === 'function' ? onCancel : null
      };
      this.positionPlacementGhost(this.placementMode.placement);
      if (safeZone === 'desk') this.setSurfacePlacementTargetState(false);
      this.canvas?.classList.add('is-placing-wall-decor');
      if (!this.isTopDownEditActive()) this.resumeManualControl();
      this.updateOverlay('placement mode');
    }

    positionPlacementGhost(placement) {
      if (!this.placementMode?.ghost) return;
      const zone = this.normalizePlacementZone(this.placementMode.zone || 'wall');
      if (zone === 'wall') {
        const pos = this.wallPlacementToWorld(placement);
        const offset = 0.025;
        this.placementMode.ghost.position.set(
          pos.x + (pos.face === 'left' ? offset : pos.face === 'right' ? -offset : 0),
          pos.y,
          pos.z + (pos.face === 'back' ? offset : pos.face === 'front' ? -offset : 0)
        );
        this.placementMode.ghost.rotation.set(0, pos.rotationY || 0, 0);
        this.refreshPlacementGhostValidity(placement);
        return;
      }
      const pos = this.decorPlacementToWorld(zone, placement);
      this.placementMode.ghost.position.set(pos.x, pos.y, pos.z);
      this.placementMode.ghost.rotation.set(0, pos.rotationY || 0, 0);
      this.refreshPlacementGhostValidity(placement);
    }

    commitPlacementMode() {
      if (!this.placementMode) return;
      const mode = this.placementMode;
      const zone = this.normalizePlacementZone(mode.zone || 'wall');
      if (zone === 'desk' && mode.surfaceTargetValid === false) {
        this.setSurfacePlacementTargetState(false);
        this.updateOverlay('surface required');
        return;
      }
      const placement = {
        x: clampUnitOr(mode.placement?.x, 0.5),
        y: clampUnitOr(mode.placement?.y, zone === 'wall' ? 0.56 : 0.5)
      };
      if (zone === 'wall') placement.face = this.normalizeWallFace(mode.face || mode.placement?.face || 'back');
      else {
        placement.rotation = Number.isFinite(Number(mode.placement?.rotation)) ? Number(mode.placement.rotation) : 0;
        placement.viewIndex = Number.isFinite(Number(mode.viewIndex)) ? Number(mode.viewIndex) : 0;
        if (zone === 'desk') placement.support = this.getAvailableDeskSupportIds().includes(mode.placement?.support) ? mode.placement.support : 'desk';
      }
      const validity = this.getPlacementValidity(zone, mode.itemId, placement);
      if (!validity.valid) {
        this.setPlacementGhostValidity(false, validity.reason);
        this.updateOverlay('placement blocked');
        return;
      }
      this.finishPlacementMode(false);
      if (mode.onPlace) mode.onPlace(placement);
    }

    cancelPlacementMode(notify = true) {
      if (!this.placementMode) return;
      const mode = this.placementMode;
      this.finishPlacementMode(false);
      if (notify && mode.onCancel) mode.onCancel();
    }

    finishPlacementMode() {
      if (this.placementMode?.ghost && this.root) this.root.remove(this.placementMode.ghost);
      this.placementMode = null;
      this.canvas?.classList.remove('is-placing-wall-decor');
      this.updateOverlay();
    }

    handleKey(event) {
      const key = (event.key || '').toLowerCase();
      const freeRoamEditing = this.isFreeRoamEditing();
      if (event.type === 'keydown') this.primeOfficeAudio();
      if (this.arcadeHold && this.onArcadeInput) {
        if (this.onArcadeInput({ type: event.type, key, event }) !== false) event.preventDefault();
        return;
      }
      if (this.computerHold) return;
      const canUseFloorplan = !!this.moveMode || this.normalizePlacementZone(this.placementMode?.zone || 'wall') === 'floor';
      if ((this.placementMode || this.moveMode) && canUseFloorplan && event.type === 'keydown' && key === 'p') {
        this.toggleTopDownEditView();
        event.preventDefault();
        return;
      }
      if (this.placementMode && event.type === 'keydown' && (key === 'escape' || key === 'esc')) {
        this.cancelPlacementMode();
        event.preventDefault();
        return;
      }
      if (this.placementMode && event.type === 'keydown' && key === 'enter') {
        this.commitPlacementMode();
        event.preventDefault();
        return;
      }
      if (this.placementMode && !freeRoamEditing && event.type === 'keydown' && (key === 'q' || key === 'arrowleft')) {
        this.cyclePlacementSide(1);
        event.preventDefault();
        return;
      }
      if (this.placementMode && !freeRoamEditing && event.type === 'keydown' && (key === 'e' || key === 'arrowright')) {
        this.cyclePlacementSide(-1);
        event.preventDefault();
        return;
      }
      if (this.placementMode && event.type === 'keydown' && key === 'r') {
        this.rotatePlacementItem(1);
        event.preventDefault();
        return;
      }
      if (this.placementMode && event.type === 'keydown' && key === 't') {
        this.rotatePlacementItem(-1);
        event.preventDefault();
        return;
      }
      if (this.placementMode && event.type === 'keydown' && key === 'f') {
        this.cyclePlacementSupportSurface(1);
        event.preventDefault();
        return;
      }
      if (this.moveMode && event.type === 'keydown' && (key === 'escape' || key === 'esc')) {
        this.cancelDecorMoveMode();
        event.preventDefault();
        return;
      }
      if (this.moveMode && event.type === 'keydown' && (key === 'tab' || key === 'f')) {
        this.focusNextDecorMoveTarget(1);
        event.preventDefault();
        return;
      }
      if (this.placementMode || this.moveMode) {
        if (!freeRoamEditing) {
          event.preventDefault();
          return;
        }
        if (key === 'e') {
          if (event.type === 'keydown') {
            if (this.placementMode) this.commitPlacementMode();
            else this.handleMoveModeClick();
            event.preventDefault();
          }
          return;
        }
        if (['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift'].includes(key)) {
          this.keys[key] = event.type === 'keydown';
          event.preventDefault();
        }
        return;
      }
      if (['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift','e'].includes(key)) {
        if (key === 'e' && event.type === 'keydown') {
          if (this.performNearbyInteraction()) {
            event.preventDefault();
            return;
          }
        }
        this.keys[key] = event.type === 'keydown';
        if (this.pointerLocked || this.arcadeHold || this.computerHold) event.preventDefault();
      }
    }

    getInteractionTarget() {
      const robot = this.onRobotInteract && this.getRobotDistance() < 1.65;
      const arcade = this.onArcadeInteract && this.getArcadeDistance() < 2.35;
      const computer = this.onComputerInteract && this.getDeskDistance() < 1.85;
      const stations = this.onStationInteract ? this.getWorldStationsInReach() : [];
      if (!robot && !arcade && !computer && !stations.length) return null;
      const hit = this.getInteractionRayHit();
      if (!hit) return null;
      const station = this.getNearbyWorldStation(hit, stations);
      if (station) return { type: 'station', station, label: 'Open ' + station.label };
      for (let object = hit.object; object; object = object.parent) {
        if (robot && object === this.floorBot?.mesh) return {type:'robot', label:'Configure floor bot'};
        if (arcade && object.userData.interactionTarget === 'arcade') return {type:'arcade', label:'Play Uptime Arcade'};
        if (computer && object.userData.interactionTarget === 'computer') return {type:'computer', label:'Use desk'};
      }
      return null;
    }

    performNearbyInteraction() {
      const choice = this.getInteractionTarget();
      if (choice?.type === 'arcade') {
        this.onArcadeInteract();
        return true;
      }
      if (choice?.type === 'robot') {
        this.releaseManualControl();
        this.speakBotLine('__personality_ready__');
        this.onRobotInteract();
        return true;
      }
      if (choice?.type === 'computer') {
        this.onComputerInteract();
        return true;
      }
      if (choice?.type === 'station') {
        this.releaseManualControl();
        this.onStationInteract(choice.station);
        return true;
      }
      return false;
    }

    setScene({ tier = 0, decorations = [], suiteName = '', wallFinish = 'default', floorFinish = 'default', deskFinish = 'default', chairFinish = 'default', deskFrame = 'default', graphicsQuality = 'performance', placements = null, floorBotProfile = null, soundEnabled = true, officeLightSettings = null, radioProfile = null, ceilingKit = null }) {
      this.state.ceilingKit=ceilingKit;
      this.state.tier = tier;
      this.state.decorations = Array.isArray(decorations) ? decorations.filter(Boolean) : [];
      this.state.suiteName = suiteName || this.state.suiteName;
      this.state.wallFinish = wallFinish || 'default';
      this.state.floorFinish = floorFinish || 'default';
      this.state.deskFinish = deskFinish || 'default';
      this.state.chairFinish = chairFinish || 'default';
      this.state.deskFrame = ['default', 'wide', 'command', 'studio'].includes(deskFrame) ? deskFrame : 'default';
      const incomingPlacements = placements && typeof placements === 'object' ? placements : null;
      const priorPlacements = this.state.placements || { wall: {}, floor: {}, desk: {} };
      const clonePlacementZone = zone => {
        const source = incomingPlacements && Object.prototype.hasOwnProperty.call(incomingPlacements, zone)
          ? (incomingPlacements[zone] || {})
          : (priorPlacements[zone] || {});
        const out = {};
        Object.entries(source).forEach(([id, placement]) => {
          const mappedZone = DECOR_PLACEMENT_ZONES[getDecorBaseId(id)] || null;
          if (mappedZone && this.normalizePlacementZone(mappedZone) !== zone) return;
          const normalized = this.normalizeStoredPlacement(zone, placement);
          if (normalized) out[id] = normalized;
        });
        return out;
      };
      this.state.placements = {
        wall: clonePlacementZone('wall'),
        floor: clonePlacementZone('floor'),
        desk: clonePlacementZone('desk')
      };
      if (floorBotProfile) this.state.floorBotProfile = Object.assign({}, this.state.floorBotProfile || {}, floorBotProfile);
      this.state.soundEnabled = soundEnabled !== false;
      if (radioProfile !== null) this.setRadioProfile(radioProfile);
      if (officeLightSettings !== null) this.setOfficeLightSettings(officeLightSettings);
      this.setGraphicsQuality(graphicsQuality);
      this.syncServerAmbienceAudio();
      this.syncBackgroundMusicAudio();
      this.syncFootstepAudio();
      const sceneSignature = JSON.stringify({
        tier: this.state.tier,
        decorations: this.state.decorations,
        suiteName: this.state.suiteName,
        ceilingInstalled: !!ceilingKit?.owned,
        wallFinish: this.state.wallFinish,
        floorFinish: this.state.floorFinish,
        deskFinish: this.state.deskFinish,
        chairFinish: this.state.chairFinish,
        deskFrame: this.state.deskFrame,
        placements: this.state.placements
      });
      if (this.loaded && sceneSignature !== this.lastSceneSignature) {
        this.lastSceneSignature = sceneSignature;
        this.rebuildScene();
      } else if (!this.loaded) {
        this.lastSceneSignature = sceneSignature;
      }
      this.updateOverlay();
    }

    setOperationsData(next = {}) {
      const merged = Object.assign({}, this.operationsData, next || {});
      const nextKey = JSON.stringify(merged);
      if (nextKey === this.operationsDataKey) return;
      this.operationsData = merged;
      this.operationsDataKey = nextKey;
      this.dynamicDisplays.forEach(display => {
        if (['noc', 'missionBoard', 'network', 'relay'].includes(display.type)) display.nextFrameAt = 0;
      });
    }

    setHint(message) {
      const nextMessage = String(message || '');
      if (nextMessage === this.lastHintMessage) return;
      this.lastHintMessage = nextMessage;
      if (this.hintEl) this.hintEl.innerHTML = nextMessage;
    }

    updateOverlay(extra = '') {
      if (!this.hintEl || !this.modeEl) return;
      this.updateMobileControlsVisibility();
      const touchControl = !!(this.mobileControls.available && this.mobileControls.active);
      const manualActive = this.isManualControlActive();
      const modeLabel = this.moveMode ? 'Move Mode' : this.placementMode ? 'Placement Mode' : this.computerHold ? 'Desk Computer' : this.arcadeHold ? 'Arcade Hold' : (touchControl ? 'Touch Control' : this.pointerLocked ? 'Manual Control' : 'Manual Standby');
      if (modeLabel !== this.lastModeLabel) {
        this.lastModeLabel = modeLabel;
        this.modeEl.textContent = modeLabel;
      }
      if (this.canvas) this.canvas.classList.toggle('is-explore', manualActive && !this.arcadeHold && !this.computerHold && !this.placementMode && !this.moveMode);
      if (!this.loaded) return;
      const botSpeechActive = this.botSpeechText && performance.now() < this.botSpeechUntil;
      const botSpeechSuffix = botSpeechActive ? ` • ${this.botSpeechText}` : '';
      if (this.moveMode && this.isTopDownEditActive()) {
        this.setHint(`Move Mode • <strong>FLOORPLAN</strong> • click a floor item to grab it • press <strong>P</strong> to return to the room${botSpeechSuffix}`);
      } else if (this.moveMode?.freeRoam) {
        this.setHint(`Move Mode • <strong>FREE ROAM</strong> • walk normally • center an item and click or press <strong>E</strong> to grab it • <strong>P</strong> opens Floorplan • <strong>Esc</strong> exits${botSpeechSuffix}`);
      } else if (this.moveMode) {
        const moveZone = this.normalizePlacementZone(this.moveMode.viewZone || 'wall');
        const wallLabel = this.getWallFaceLabel(this.moveMode.face || 'back').toUpperCase();
        const viewLabel = moveZone === 'desk' ? 'DESK VIEW' : moveZone === 'floor' ? 'FLOOR VIEW' : `${wallLabel} WALL`;
        const navCopy = moveZone === 'desk' ? 'use ↓ Wall View to zoom back out' : moveZone === 'floor' ? 'use the side arrows to rotate the floor view or ↓ Wall View to zoom back out' : 'use the side arrows to look around';
        this.setHint(`Move Mode • <strong>${viewLabel}</strong> • click a placed shop object to grab it • ${navCopy} • Cancel or <strong>Esc</strong> exits${botSpeechSuffix}`);
      } else if (this.placementMode && this.isTopDownEditActive()) {
        this.setHint(`Placement Mode • <strong>FLOORPLAN</strong> • aim across the floor and click or press <strong>E</strong> to place • press <strong>P</strong> to return to the room${botSpeechSuffix}`);
      } else if (this.placementMode?.freeRoam) {
        const floorplanHint = this.normalizePlacementZone(this.placementMode.zone || 'floor') === 'floor' ? ' • <strong>P</strong> opens Floorplan' : '';
        this.setHint(`Placement Mode • <strong>FREE ROAM</strong> • walk normally • aim the ghost, then click or press <strong>E</strong> to place${floorplanHint} • <strong>Esc</strong> cancels${botSpeechSuffix}`);
      } else if (this.placementMode) {
        const zone = this.normalizePlacementZone(this.placementMode.zone || 'wall');
        if (zone === 'wall') {
          const wallLabel = this.getWallFaceLabel(this.placementMode.face).toUpperCase();
          this.setHint(`Placement mode • <strong>${wallLabel} WALL</strong> • move the ghost with your mouse • click to place • use the on-screen arrows to switch walls • <strong>Esc</strong> to cancel${botSpeechSuffix}`);
        } else if (zone === 'floor') {
          this.setHint(`Placement mode • <strong>FLOOR</strong> • move the ghost with your mouse • click to place • side arrows rotate the view • Rotate Item turns the object • <strong>Esc</strong> to cancel${botSpeechSuffix}`);
        } else {
          const zoneLabel = zone === 'desk' ? 'DESK SURFACE' : 'FLOOR';
          this.setHint(`Placement mode • <strong>${zoneLabel}</strong> • move the ghost with your mouse • click to place • <strong>Esc</strong> to cancel${botSpeechSuffix}`);
        }
      } else if (this.computerHold) {
        this.setHint(`Desk computer open • press <strong>Esc</strong> to return to the office${botSpeechSuffix}`);
      } else if (this.arcadeHold) {
        this.setHint(`Arcade session paused here • press <strong>E</strong> to resume${botSpeechSuffix}`);
      } else {
        const target = this.getInteractionTarget();
        this.setHint(target ? `<kbd>${this.mobileControls.available ? 'USE' : 'E'}</kbd> ${target.label}`
          : `${this.pointerLocked ? 'WASD to move • mouse to look • Esc to release cursor' : 'Click to enter the room'}${extra ? ` • ${extra}` : ''}${botSpeechSuffix}`);
      }
    }

    initThree() {
      const THREE = this.THREE;
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
      this.renderer.setClearColor(0x0d1017, 1);
      if ('outputColorSpace' in this.renderer) this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      else this.renderer.outputEncoding = THREE.sRGBEncoding;

      this.scene = new THREE.Scene();
      this.scene.fog = new THREE.Fog(0x0d1017, 7, 18);
      this.camera = new THREE.PerspectiveCamera(70, 1, 0.05, 60);
      this.camera.rotation.order = 'YXZ';

      this.root = new THREE.Group();
      this.scene.add(this.root);
      this.initServerAmbienceAudio();

      const ambient = new THREE.HemisphereLight(0xe4efff, 0xb39b89, 0.98);
      ambient.position.set(0, 5, 0);
      this.scene.add(ambient);

      const overhead = new THREE.DirectionalLight(0xffecd6, 1.38);
      overhead.position.set(0, 6.2, 0);
      overhead.target.position.set(0, 0, 0);
      overhead.castShadow = true;
      overhead.shadow.mapSize.width = 1024;
      overhead.shadow.mapSize.height = 1024;
      overhead.shadow.camera.left = -6.5;
      overhead.shadow.camera.right = 6.5;
      overhead.shadow.camera.top = 6.5;
      overhead.shadow.camera.bottom = -6.5;
      overhead.shadow.camera.near = 0.5;
      overhead.shadow.camera.far = 14;
      overhead.shadow.bias = -0.00015;
      overhead.shadow.normalBias = 0.01;
      overhead.shadow.radius = 1.5;
      this.scene.add(overhead);
      this.scene.add(overhead.target);
      this.overheadLight = overhead;

      const accent = new THREE.PointLight(0x58d8ff, 0.22, 9, 2);
      accent.position.set(-1.4, 2.5, 1.1);
      this.scene.add(accent);

      this.setGraphicsQuality(this.graphicsQuality, true);
      this.resize();
    }

    async preloadAssets() {
      const loaders = [
        () => this.loadDeskMonitorModel(),
        () => this.loadRaisingDeskModel(),
        () => this.loadChairModel(),
        () => this.loadKeyboardModel(),
        () => this.loadMouseModel(),
        () => this.loadUploadedLavaLampModel(),
        () => this.loadServerRackModel(),
        () => this.loadAestheticFloorTileModel(),
        () => this.loadSciFiFloorTileModel(),
        () => this.loadPendantLightModel()
      ];
      for (const load of loaders) {
        if (this.destroyed) return;
        try { await load(); } catch(error) { console.warn('Office model unavailable; using its fallback.',error); }
        await new Promise(resolve=>setTimeout(resolve,0));
      }
    }

    async loadEmbeddedFloorTileModel(modelState, data, warningLabel = 'Uploaded floor tile') {
      if (!modelState || modelState.loaded || modelState.failed) return modelState?.parts || null;
      if (!data || !Array.isArray(data.parts) || !data.parts.length) {
        modelState.failed = true;
        return null;
      }
      try {
        const THREE = this.THREE;
        const parts = [];
        const combinedBounds = new THREE.Box3();
        data.parts.forEach(partData => {
          if (!Array.isArray(partData.vertices) || !partData.vertices.length || !Array.isArray(partData.indices) || !partData.indices.length) return;
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(partData.vertices, 3));
          if (Array.isArray(partData.uv) && partData.uv.length) {
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(partData.uv, 2));
          }
          geometry.setIndex(partData.indices);
          geometry.computeVertexNormals();
          geometry.computeBoundingBox();
          if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return;
          combinedBounds.union(geometry.boundingBox);
          parts.push({
            geometry,
            material: partData.material || {}
          });
        });
        const size = combinedBounds.getSize(new THREE.Vector3());
        if (!parts.length || size.x <= 0 || size.y <= 0 || size.z <= 0) throw new Error('Embedded floor tile has invalid bounds.');
        const min = combinedBounds.min.clone();
        parts.forEach(part => {
          part.geometry.translate(0, -min.y, 0);
          part.geometry.computeBoundingBox();
          part.geometry.computeVertexNormals();
        });
        modelState.parts = parts;
        modelState.boundsSize = new THREE.Vector3(size.x, size.y, size.z);
        modelState.materialSpec = data.material || {};
        modelState.textureDataUrl = data.texturePngBase64 ? `data:image/png;base64,${data.texturePngBase64}` : '';
        modelState.texture = null;
        modelState.loaded = true;
        return parts;
      } catch (error) {
        console.warn(`${warningLabel} failed to initialize; using generated floor texture fallback.`, error);
        modelState.failed = true;
        modelState.parts = [];
        modelState.boundsSize = null;
        modelState.textureDataUrl = '';
        modelState.texture = null;
        modelState.materialSpec = null;
        return null;
      }
    }

    async loadAestheticFloorTileModel() {
      return this.loadEmbeddedFloorTileModel(this.aestheticFloorTileModel, window.UptimeAestheticFloorTileData, 'Kitchen floor tile');
    }

    async loadSciFiFloorTileModel() {
      return this.loadEmbeddedFloorTileModel(this.sciFiFloorTileModel, window.UptimeSciFiFloorTileData, 'Sci-fi floor tile');
    }

    getFloorTileModelState(finishId) {
      if (finishId === 'aesthetic-tile') return this.aestheticFloorTileModel;
      if (finishId === 'sci-fi-tile') return this.sciFiFloorTileModel;
      return null;
    }

    async loadPendantLightModel() {
      const modelState = this.pendantLightModel;
      if (!modelState || modelState.loaded || modelState.failed) return modelState?.meshes || null;
      const data = window.UptimePendantLightMeshData;
      if (!data || !Array.isArray(data.meshes) || !data.meshes.length) {
        modelState.failed = true;
        return null;
      }
      try {
        const THREE = this.THREE;
        const meshes = [];
        const combinedBounds = new THREE.Box3();
        const sourceIsGLB = String(data.format || '').includes('glb');
        data.meshes.forEach(meshData => {
          if (!Array.isArray(meshData.vertices) || !meshData.vertices.length || !Array.isArray(meshData.indices) || !meshData.indices.length) return;
          const geometry = new THREE.BufferGeometry();
          const remappedVertices = [];
          for (let i = 0; i < meshData.vertices.length; i += 3) {
            const x = meshData.vertices[i];
            const y = meshData.vertices[i + 1];
            const z = meshData.vertices[i + 2];
            if (sourceIsGLB) {
              remappedVertices.push(x, y, z);
            } else {
              // Older FBX pendant assets use Z as their vertical axis. Remap them
              // into Three's Y-up space before computing bounds.
              remappedVertices.push(x, z, -y);
            }
          }
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(remappedVertices, 3));
          geometry.setIndex(meshData.indices);
          geometry.computeVertexNormals();
          geometry.computeBoundingBox();
          if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return;
          combinedBounds.union(geometry.boundingBox);
          meshes.push({
            geometry,
            material: meshData.material || {},
            role: meshData.role || 'body',
            name: meshData.name || 'pendant-light-part'
          });
        });
        const size = combinedBounds.getSize(new THREE.Vector3());
        if (!meshes.length || size.x <= 0 || size.y <= 0 || size.z <= 0) throw new Error('Embedded pendant light has invalid bounds.');
        const center = combinedBounds.getCenter(new THREE.Vector3());
        meshes.forEach(part => {
          part.geometry.translate(-center.x, -combinedBounds.min.y, -center.z);
          part.geometry.computeBoundingBox();
          part.geometry.computeVertexNormals();
        });
        modelState.meshes = meshes;
        modelState.boundsSize = new THREE.Vector3(size.x, size.y, size.z);
        modelState.loaded = true;
        return meshes;
      } catch (error) {
        console.warn('Uploaded pendant light failed to initialize; using fallback light prop.', error);
        modelState.failed = true;
        modelState.meshes = [];
        modelState.boundsSize = null;
        return null;
      }
    }

    createPendantLightModel(targetHeight = 1.65, maxWidth = 0.72, maxDepth = 0.72) {
      const THREE = this.THREE;
      const modelState = this.pendantLightModel || {};
      const meshes = modelState.meshes || [];
      const size = modelState.boundsSize;
      if (!meshes.length || !size || size.x <= 0 || size.y <= 0 || size.z <= 0) return null;
      const modelGroup = new THREE.Group();
      const topAssembly = new THREE.Group();
      const fitScale = Math.min(targetHeight / Math.max(0.001, size.y), maxWidth / Math.max(0.001, size.x), maxDepth / Math.max(0.001, size.z));
      const toHex = rgba => {
        if (!Array.isArray(rgba) || rgba.length < 3) return 0xb8b8b8;
        return ((Math.max(0, Math.min(255, rgba[0])) & 255) << 16)
          | ((Math.max(0, Math.min(255, rgba[1])) & 255) << 8)
          | (Math.max(0, Math.min(255, rgba[2])) & 255);
      };
      const meshEntries = [];
      let shadeMesh = null;
      let supportMesh = null;
      let bulbRigMesh = null;
      meshes.forEach(part => {
        const role = part.role || 'body';
        const matName = String((part.material || {}).name || part.name || '').toLowerCase();
        const name = String(part.name || '');
        if (matName.includes('electrical_outlet') || matName.includes('electrical outlet')) return;
        let color = toHex((part.material || {}).color);
        let materialSettings = { color, roughness: 0.64, metalness: 0.16, side: THREE.DoubleSide };
        if (role === 'emitter' || matName.includes('emitter')) {
          materialSettings = { color: 0xfff3d0, emissive: 0xffcf76, emissiveIntensity: 1.25, roughness: 0.25, metalness: 0.0, side: THREE.DoubleSide };
        } else if (role === 'shade' || matName.includes('shade')) {
          materialSettings = { color: 0xe6deca, emissive: 0xd9ecff, emissiveIntensity: 0.22, roughness: 0.82, metalness: 0.02, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: true };
        } else if (role === 'dark' || matName.includes('black')) {
          materialSettings = { color: 0x12100d, roughness: 0.78, metalness: 0.18, side: THREE.DoubleSide };
        } else if (role === 'metal' || matName.includes('white') || matName.includes('electrical')) {
          materialSettings = { color: color || 0xd9d9d4, roughness: 0.34, metalness: 0.42, side: THREE.DoubleSide };
        } else {
          materialSettings = { color: color || 0x5d4433, roughness: 0.58, metalness: 0.16, side: THREE.DoubleSide };
        }
        const mesh = new THREE.Mesh(part.geometry, new THREE.MeshStandardMaterial(materialSettings));
        mesh.castShadow = role !== 'emitter';
        mesh.receiveShadow = role !== 'emitter';
        mesh.userData.partRole = role;
        mesh.userData.partName = name;
        const isSupport = name.toLowerCase().includes('legs');
        (isSupport ? modelGroup : topAssembly).add(mesh);
        meshEntries.push({ mesh, role, matName, name });
        if (!shadeMesh && (role === 'shade' || matName.includes('shade'))) shadeMesh = mesh;
        if (!supportMesh && isSupport) supportMesh = mesh;
        if (!bulbRigMesh && matName.includes('lamps_white') && !name.toLowerCase().includes('legs')) bulbRigMesh = mesh;
      });
      modelGroup.add(topAssembly);

      if (shadeMesh && supportMesh) {
        shadeMesh.geometry.computeBoundingBox();
        supportMesh.geometry.computeBoundingBox();
        const shadeCenter = shadeMesh.geometry.boundingBox.getCenter(new THREE.Vector3());
        const supportCenter = supportMesh.geometry.boundingBox.getCenter(new THREE.Vector3());
        const topRaise = size.y * 0.036;
        topAssembly.position.x += supportCenter.x - shadeCenter.x;
        topAssembly.position.z += supportCenter.z - shadeCenter.z;
        topAssembly.position.y += topRaise;
        topAssembly.rotation.y += Math.PI / 4;
      }

      modelGroup.updateMatrixWorld(true);
      const assembledBounds = new THREE.Box3().setFromObject(modelGroup);
      const assembledCenter = assembledBounds.getCenter(new THREE.Vector3());
      const recenterX = assembledCenter.x;
      const recenterZ = assembledCenter.z;
      const liftY = assembledBounds.min.y;
      meshEntries.forEach(entry => {
        entry.mesh.position.x -= recenterX;
        entry.mesh.position.y -= liftY;
        entry.mesh.position.z -= recenterZ;
      });

      modelGroup.updateMatrixWorld(true);
      const finalBounds = new THREE.Box3().setFromObject(modelGroup);
      const finalSize = finalBounds.getSize(new THREE.Vector3());
      let lightAnchor = new THREE.Vector3(0, finalSize.y * 0.78, 0);
      let bulbOffsetX = Math.max(0.08, finalSize.x * 0.10);
      if (shadeMesh) {
        const shadeBounds = new THREE.Box3().setFromObject(shadeMesh);
        lightAnchor = shadeBounds.getCenter(new THREE.Vector3());
        bulbOffsetX = Math.max(0.06, (shadeBounds.max.x - shadeBounds.min.x) * 0.12);
      } else if (bulbRigMesh) {
        const bulbBounds = new THREE.Box3().setFromObject(bulbRigMesh);
        lightAnchor = bulbBounds.getCenter(new THREE.Vector3());
        bulbOffsetX = Math.max(0.06, (bulbBounds.max.x - bulbBounds.min.x) * 0.12);
      }

      modelGroup.scale.setScalar(fitScale);
      modelGroup.rotation.y = Math.PI;
      return {
        group: modelGroup,
        height: finalSize.y * fitScale,
        width: finalSize.x * fitScale,
        depth: finalSize.z * fitScale,
        // These are returned in the model's local pre-scale space because the
        // light and glow are attached as children of the scaled model group.
        // Scaling them here would apply the fit scale twice and pull the glow
        // down/out of the lampshade.
        lightAnchor,
        bulbOffsetX,
        glowRadius: Math.max(finalSize.x, finalSize.z) * 0.18
      };
    }

    buildPendantLightProp(group, opts = {}) {
      const THREE = this.THREE;
      const ghost = !!opts.ghost;
      const result = this.createPendantLightModel(2.25, 1.25, 1.55);
      const makeMat = settings => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.62, metalness: 0.12 }, settings));
      let lampHeight = 2.25;
      let lightParent = group;
      let lightAnchor = new THREE.Vector3(0, Math.max(0.45, lampHeight * 0.88), 0);
      let bulbOffsetX = 0.12;
      let glowRadius = 0.28;
      if (result && result.group) {
        lampHeight = result.height || lampHeight;
        lightAnchor = result.lightAnchor || lightAnchor;
        bulbOffsetX = result.bulbOffsetX || bulbOffsetX;
        glowRadius = result.glowRadius || glowRadius;
        lightParent = result.group;
        group.add(result.group);
      } else {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.042, 1.85, 16), makeMat({ color: 0x17130f }));
        stem.position.y = 0.94;
        group.add(stem);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.10, 24), makeMat({ color: 0x17130f }));
        base.position.y = 0.04;
        group.add(base);
        const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.52, 0.58, 32, 1, true), makeMat({ color: 0xe6deca, transparent: true, opacity: 0.76, side: THREE.DoubleSide, emissive: 0xffbf72, emissiveIntensity: 0.18 }));
        shade.position.y = 1.96;
        group.add(shade);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), makeMat({ color: 0xfff3d0, emissive: 0xffcf76, emissiveIntensity: 1.1 }));
        bulb.position.y = 1.85;
        group.add(bulb);
      }
      if (!ghost) {
        const bulbLeft = this.addBudgetedFixtureLight(lightParent, 0xeef7ff, 2.55, 7.6, 1.7);
        bulbLeft?.position.copy(lightAnchor).add(new THREE.Vector3(-bulbOffsetX, 0, 0));
        const bulbRight = this.addBudgetedFixtureLight(lightParent, 0xeef7ff, 2.55, 7.6, 1.7);
        bulbRight?.position.copy(lightAnchor).add(new THREE.Vector3(bulbOffsetX, 0, 0));
        const warmGlow = new THREE.Mesh(new THREE.SphereGeometry(glowRadius * 1.12, 24, 16), makeMat({ color: 0xe6f3ff, emissive: 0xd9ecff, emissiveIntensity: 1.05, transparent: true, opacity: 0.20, depthWrite: false }));
        warmGlow.position.copy(lightAnchor);
        lightParent.add(warmGlow);
      }
    }

    async loadRaisingDeskModel() {
      const modelState = this.raisingDeskModel;
      if (!modelState || modelState.loaded || modelState.failed) return modelState?.topGeometry || null;
      const data = window.UptimeRaisingDeskMeshData;
      if (!data || !Array.isArray(data.vertices) || !Array.isArray(data.topIndices) || !Array.isArray(data.frameIndices)) {
        modelState.failed = true;
        return null;
      }
      try {
        const THREE = this.THREE;
        const makeGeometry = indices => {
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.vertices, 3));
          geometry.setIndex(indices);
          return geometry;
        };
        const topGeometry = makeGeometry(data.topIndices);
        const frameGeometry = makeGeometry(data.frameIndices);
        const combined = new THREE.BufferGeometry();
        combined.setAttribute('position', new THREE.Float32BufferAttribute(data.vertices, 3));
        combined.computeBoundingBox();
        const bounds = combined.boundingBox;
        const size = bounds.getSize(new THREE.Vector3());
        if (!Number.isFinite(size.x) || !Number.isFinite(size.y) || !Number.isFinite(size.z) || size.x <= 0 || size.y <= 0 || size.z <= 0) {
          throw new Error('Embedded raising desk mesh has invalid bounds.');
        }
        const center = bounds.getCenter(new THREE.Vector3());
        [topGeometry, frameGeometry].forEach(geometry => {
          geometry.translate(-center.x, -bounds.min.y, -center.z);
          geometry.computeBoundingBox();
          geometry.computeVertexNormals();
        });
        modelState.topGeometry = topGeometry;
        modelState.frameGeometry = frameGeometry;
        modelState.boundsSize = new THREE.Vector3(size.x, size.y, size.z);
        modelState.loaded = true;
        return topGeometry;
      } catch (error) {
        console.warn('Uploaded raising desk mesh failed to initialize; using built-in desk.', error);
        modelState.failed = true;
        modelState.topGeometry = null;
        modelState.frameGeometry = null;
        return null;
      }
    }

    createRaisingDeskModel(width = 2.4, depth = 0.86, targetHeight = 0.84) {
      const THREE = this.THREE;
      const modelState = this.raisingDeskModel || {};
      const topGeometry = modelState.topGeometry;
      const frameGeometry = modelState.frameGeometry;
      const size = modelState.boundsSize;
      if (!topGeometry || !frameGeometry || !size || size.x <= 0 || size.y <= 0 || size.z <= 0) return null;
      const deskSpec = this.getDeskFinishSpec();
      const group = new THREE.Group();
      const topMaterial = new THREE.MeshStandardMaterial({
        color: deskSpec.top,
        roughness: 0.78,
        metalness: 0.05,
        side: THREE.DoubleSide
      });
      const frameMaterial = new THREE.MeshStandardMaterial({
        color: 0x171d23,
        roughness: 0.58,
        metalness: 0.38,
        side: THREE.DoubleSide
      });
      const top = new THREE.Mesh(topGeometry, topMaterial);
      top.userData.supportSurface = true;
      const frame = new THREE.Mesh(frameGeometry, frameMaterial);
      [top, frame].forEach(mesh => {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      });
      // The uploaded raising desk model's long/leg axis is its local Z axis.
      // Rotate it 90 degrees so the leg assemblies run left/right across the
      // desk width instead of front/back, while preserving the old desk footprint.
      const scaleX = depth / Math.max(0.001, size.x);
      const scaleY = targetHeight / Math.max(0.001, size.y);
      const scaleZ = width / Math.max(0.001, size.z);
      group.scale.set(scaleX, scaleY, scaleZ);
      group.rotation.y = Math.PI / 2;
      group.userData.uploadedRaisingDesk = true;
      return group;
    }


    loadChairModel() {
      const modelState = this.chairModel;
      if (!modelState || modelState.loaded || modelState.failed) return modelState?.meshes || null;
      const data = window.UptimeChairMeshData;
      if (!data || !Array.isArray(data.meshes) || !data.meshes.length) {
        if (modelState) modelState.failed = true;
        return null;
      }
      try {
        const THREE = this.THREE;
        const meshes = [];
        const combinedBounds = new THREE.Box3();
        data.meshes.forEach(meshData => {
          if (!Array.isArray(meshData.vertices) || !Array.isArray(meshData.indices) || !meshData.vertices.length || !meshData.indices.length) return;
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(meshData.vertices, 3));
          if (Array.isArray(meshData.uv) && meshData.uv.length) {
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(meshData.uv, 2));
            geometry.setAttribute('uv2', new THREE.Float32BufferAttribute(meshData.uv, 2));
          }
          geometry.setIndex(meshData.indices);
          geometry.computeBoundingBox();
          if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return;
          combinedBounds.union(geometry.boundingBox);
          geometry.computeVertexNormals();
          meshes.push({
            geometry,
            material: meshData.material || {},
            role: meshData.role || 'frame',
            textureRefs: meshData.textureRefs || {},
            name: meshData.name || 'chair-part'
          });
        });
        const size = combinedBounds.getSize(new THREE.Vector3());
        if (!meshes.length || !Number.isFinite(size.x) || !Number.isFinite(size.y) || !Number.isFinite(size.z) || size.x <= 0 || size.y <= 0 || size.z <= 0) {
          throw new Error('Embedded chair mesh has invalid bounds.');
        }
        const center = combinedBounds.getCenter(new THREE.Vector3());
        meshes.forEach(part => {
          part.geometry.translate(-center.x, -combinedBounds.min.y, -center.z);
          part.geometry.computeBoundingBox();
          part.geometry.computeVertexNormals();
        });
        modelState.meshes = meshes;
        modelState.boundsSize = new THREE.Vector3(size.x, size.y, size.z);
        modelState.textureSources = data.textures || {};
        modelState.loadedTextures = {};
        modelState.loaded = true;
        return meshes;
      } catch (error) {
        console.warn('Uploaded chair mesh failed to initialize; using built-in chair blocks.', error);
        modelState.failed = true;
        modelState.meshes = [];
        modelState.boundsSize = null;
        return null;
      }
    }

    createUploadedChairModel(width = 0.92, depth = 0.92, maxHeight = 1.28) {
      const THREE = this.THREE;
      const modelState = this.chairModel || {};
      const parts = modelState.meshes || [];
      const size = modelState.boundsSize;
      if (!parts.length || !size || size.x <= 0 || size.y <= 0 || size.z <= 0) return null;
      const chairSpec = this.getChairFinishSpec();
      const root = new THREE.Group();
      const upperGroup = new THREE.Group();
      const fitScale = Math.min(width / Math.max(0.001, size.x), depth / Math.max(0.001, size.z), maxHeight / Math.max(0.001, size.y));
      const textureCache = modelState.loadedTextures || (modelState.loadedTextures = {});
      const textureSources = modelState.textureSources || {};
      const lowerBaseParts = new Set(['pCube4', 'pCube8', 'pCube6', 'pCube7', 'pCube9', 'pCylinder1', 'pCylinder2', 'pCylinder3', 'pCylinder4', 'pCylinder5', 'pCylinder6']);
      const loadTexture = (key, isColor = false) => {
        const src = textureSources[key];
        if (!src) return null;
        if (textureCache[key]) return textureCache[key];
        const texture = new THREE.TextureLoader().load(src);
        texture.flipY = false;
        if (isColor) {
          if ('colorSpace' in texture && THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
          else if ('encoding' in texture && THREE.sRGBEncoding) texture.encoding = THREE.sRGBEncoding;
        }
        textureCache[key] = texture;
        return texture;
      };
      parts.forEach(part => {
        if (lowerBaseParts.has(part.name)) return;
        const textureRefs = part.textureRefs || {};
        const role = part.role || 'frame';
        const isLeather = role === 'leather';
        const colorHex = isLeather ? chairSpec.seat : 0x0f1217;
        const aoMap = textureRefs.aoMap ? loadTexture(textureRefs.aoMap) : null;
        const roughnessMap = textureRefs.roughnessMap ? loadTexture(textureRefs.roughnessMap) : null;
        const metalnessMap = textureRefs.metalnessMap ? loadTexture(textureRefs.metalnessMap) : null;
        const bumpMap = textureRefs.bumpMap ? loadTexture(textureRefs.bumpMap) : null;
        const material = new THREE.MeshStandardMaterial({
          color: colorHex,
          aoMap: isLeather ? aoMap : null,
          roughnessMap: isLeather ? roughnessMap : null,
          metalnessMap: isLeather ? metalnessMap : null,
          bumpMap: isLeather ? bumpMap : null,
          bumpScale: isLeather && bumpMap ? 0.008 : 0,
          metalness: isLeather ? 0.08 : 0.24,
          roughness: isLeather ? 1.0 : 0.58,
          side: THREE.DoubleSide
        });
        if (isLeather) material.aoMapIntensity = 0.55;
        const mesh = new THREE.Mesh(part.geometry, material);
        // Imported upholstery/frame pieces are detailed enough that shadow rendering becomes pricey.
        // The chair base and room lighting still ground it visually.
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        upperGroup.add(mesh);
      });
      upperGroup.scale.setScalar(fitScale);
      upperGroup.rotation.y = Math.PI;
      root.add(upperGroup);

      const armatureColor = 0x0a0d12;
      const stemMat = new THREE.MeshStandardMaterial({ color: armatureColor, metalness: 0.38, roughness: 0.56 });
      const baseMat = new THREE.MeshStandardMaterial({ color: armatureColor, metalness: 0.18, roughness: 0.72 });
      const wheelMat = new THREE.MeshStandardMaterial({ color: armatureColor, metalness: 0.22, roughness: 0.84 });

      const makeCastable = mesh => {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        return mesh;
      };
      const hub = makeCastable(new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.092, 0.072, 24), baseMat));
      hub.position.set(0, 0.07, 0);
      root.add(hub);

      const stem = makeCastable(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, 0.305, 20), stemMat));
      stem.position.set(0, 0.242, 0);
      root.add(stem);

      const seatColumnCap = makeCastable(new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.060, 0.022, 20), stemMat));
      seatColumnCap.position.set(0, 0.40, 0);
      root.add(seatColumnCap);

      const addBarBetween = (start, end, radius, material) => {
        const startVec = new THREE.Vector3(start.x, start.y, start.z);
        const endVec = new THREE.Vector3(end.x, end.y, end.z);
        const delta = new THREE.Vector3().subVectors(endVec, startVec);
        const length = delta.length();
        if (length <= 0.001) return null;
        const bar = makeCastable(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 12), material));
        bar.position.copy(startVec).add(delta.multiplyScalar(0.5));
        bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3().subVectors(endVec, startVec).normalize());
        root.add(bar);
        return bar;
      };

      const wheelGeometry = new THREE.CylinderGeometry(0.035, 0.035, 0.030, 18);
      const casterForkGeometry = new THREE.BoxGeometry(0.032, 0.075, 0.032);
      const spokeStart = { x: 0, y: 0.074, z: 0 };
      const wheelRadius = 0.385;
      const barEndRadius = 0.37;
      const forkRadius = 0.37;
      for (let i = 0; i < 5; i += 1) {
        const angle = (i / 5) * Math.PI * 2 - Math.PI / 2;
        const dirX = Math.cos(angle);
        const dirZ = Math.sin(angle);
        const barEnd = { x: dirX * barEndRadius, y: 0.05, z: dirZ * barEndRadius };
        addBarBetween(spokeStart, barEnd, 0.018, baseMat);

        const fork = makeCastable(new THREE.Mesh(casterForkGeometry, stemMat));
        fork.position.set(dirX * forkRadius, 0.042, dirZ * forkRadius);
        fork.rotation.y = angle;
        root.add(fork);

        const wheel = makeCastable(new THREE.Mesh(wheelGeometry, wheelMat));
        wheel.position.set(dirX * wheelRadius, 0.019, dirZ * wheelRadius);
        wheel.rotation.z = Math.PI / 2;
        wheel.rotation.y = angle;
        root.add(wheel);
      }

      root.userData.uploadedChair = true;
      return root;
    }

    loadKeyboardModel() {
      const modelState = this.keyboardModel;
      if (!modelState || modelState.loaded || modelState.failed) return modelState?.meshes || null;
      const data = window.UptimeKeyboardMeshData;
      if (!data || !Array.isArray(data.meshes) || !data.meshes.length) {
        if (modelState) modelState.failed = true;
        return null;
      }
      try {
        const THREE = this.THREE;
        const geometries = [];
        const combinedBounds = new THREE.Box3();
        data.meshes.forEach(meshData => {
          if (!Array.isArray(meshData.vertices) || !Array.isArray(meshData.indices) || !meshData.vertices.length || !meshData.indices.length) return;
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(meshData.vertices, 3));
          geometry.setIndex(meshData.indices);
          geometry.computeBoundingBox();
          if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return;
          combinedBounds.union(geometry.boundingBox);
          geometries.push({ geometry, material: meshData.material || {}, name: meshData.name || 'keyboard-part' });
        });
        const size = combinedBounds.getSize(new THREE.Vector3());
        if (!geometries.length || !Number.isFinite(size.x) || !Number.isFinite(size.y) || !Number.isFinite(size.z) || size.x <= 0 || size.y <= 0 || size.z <= 0) {
          throw new Error('Embedded keyboard mesh has invalid bounds.');
        }
        const center = combinedBounds.getCenter(new THREE.Vector3());
        geometries.forEach(part => {
          part.geometry.translate(-center.x, -combinedBounds.min.y, -center.z);
          part.geometry.computeBoundingBox();
          part.geometry.computeVertexNormals();
        });
        modelState.meshes = geometries;
        modelState.boundsSize = new THREE.Vector3(size.x, size.y, size.z);
        modelState.loaded = true;
        return geometries;
      } catch (error) {
        console.warn('Uploaded keyboard mesh failed to initialize; using built-in keyboard box.', error);
        modelState.failed = true;
        modelState.meshes = [];
        modelState.boundsSize = null;
        return null;
      }
    }

    createKeyboardModel(width = 0.84, maxDepth = 0.24, maxHeight = 0.055) {
      const THREE = this.THREE;
      const modelState = this.keyboardModel || {};
      const parts = modelState.meshes || [];
      const size = modelState.boundsSize;
      if (!parts.length || !size || size.x <= 0 || size.y <= 0 || size.z <= 0) return null;
      const group = new THREE.Group();
      const fitScale = Math.min(width / Math.max(0.001, size.x), maxDepth / Math.max(0.001, size.z));
      const heightScale = Math.min(fitScale, maxHeight / Math.max(0.001, size.y));
      parts.forEach(part => {
        const spec = part.material || {};
        const baseColor = Number.isFinite(Number(spec.color)) ? Number(spec.color) : 0x1b2127;
        const isKeyText = ['1', 'A', 'download ', 'wifi'].includes(part.name);
        const material = new THREE.MeshStandardMaterial({
          color: baseColor,
          roughness: Number.isFinite(Number(spec.roughness)) ? Number(spec.roughness) : 0.62,
          metalness: Number.isFinite(Number(spec.metalness)) ? Number(spec.metalness) : 0.08,
          emissive: isKeyText ? baseColor : 0x000000,
          emissiveIntensity: isKeyText ? 0.12 : 0,
          side: THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(part.geometry, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      });
      group.scale.set(fitScale, heightScale, fitScale);
      group.rotation.y = 0;
      group.userData.uploadedKeyboard = true;
      return group;
    }

    loadMouseModel() {
      const modelState = this.mouseModel;
      if (!modelState || modelState.loaded || modelState.failed) return modelState?.meshes || null;
      const data = window.UptimeMouseMeshData;
      if (!data || !Array.isArray(data.meshes) || !data.meshes.length) {
        if (modelState) modelState.failed = true;
        return null;
      }
      try {
        const THREE = this.THREE;
        const meshes = [];
        const combinedBounds = new THREE.Box3();
        data.meshes.forEach(meshData => {
          if (!Array.isArray(meshData.vertices) || !Array.isArray(meshData.indices) || !meshData.vertices.length || !meshData.indices.length) return;
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(meshData.vertices, 3));
          if (Array.isArray(meshData.uv) && meshData.uv.length) {
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(meshData.uv, 2));
            geometry.setAttribute('uv2', new THREE.Float32BufferAttribute(meshData.uv, 2));
          }
          geometry.setIndex(meshData.indices);
          geometry.computeBoundingBox();
          if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return;
          combinedBounds.union(geometry.boundingBox);
          geometry.computeVertexNormals();
          meshes.push({ geometry, material: meshData.material || {}, name: meshData.name || 'mouse-part' });
        });
        const size = combinedBounds.getSize(new THREE.Vector3());
        if (!meshes.length || !Number.isFinite(size.x) || !Number.isFinite(size.y) || !Number.isFinite(size.z) || size.x <= 0 || size.y <= 0 || size.z <= 0) {
          throw new Error('Embedded mouse mesh has invalid bounds.');
        }
        const center = combinedBounds.getCenter(new THREE.Vector3());
        meshes.forEach(part => {
          part.geometry.translate(-center.x, -combinedBounds.min.y, -center.z);
          part.geometry.computeBoundingBox();
          part.geometry.computeVertexNormals();
        });
        modelState.meshes = meshes;
        modelState.boundsSize = new THREE.Vector3(size.x, size.y, size.z);
        modelState.textureSources = data.textures || {};
        modelState.loadedTextures = {};
        modelState.loaded = true;
        return meshes;
      } catch (error) {
        console.warn('Uploaded mouse mesh failed to initialize; using built-in mouse box.', error);
        modelState.failed = true;
        modelState.meshes = [];
        modelState.boundsSize = null;
        return null;
      }
    }

    loadServerRackModel() {
      const modelState = this.serverRackModel;
      if (!modelState || modelState.loaded || modelState.failed) return modelState?.parts || null;
      const data = window.UptimeServerRackMeshData;
      if (!data || !Array.isArray(data.parts) || !data.parts.length) {
        if (modelState) modelState.failed = true;
        return null;
      }
      try {
        const THREE = this.THREE;
        const parts = [];
        const combinedBounds = new THREE.Box3();
        data.parts.forEach(partData => {
          if (!Array.isArray(partData.vertices) || !Array.isArray(partData.indices) || !partData.vertices.length || !partData.indices.length) return;
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(partData.vertices, 3));
          geometry.setIndex(partData.indices);
          geometry.computeBoundingBox();
          if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return;
          combinedBounds.union(geometry.boundingBox);
          geometry.computeVertexNormals();
          parts.push({ geometry, material: partData.material || {}, name: partData.name || 'server-rack-part' });
        });
        const size = combinedBounds.getSize(new THREE.Vector3());
        if (!parts.length || !Number.isFinite(size.x) || !Number.isFinite(size.y) || !Number.isFinite(size.z) || size.x <= 0 || size.y <= 0 || size.z <= 0) {
          throw new Error('Embedded server rack mesh has invalid bounds.');
        }
        const center = combinedBounds.getCenter(new THREE.Vector3());
        parts.forEach(part => {
          part.geometry.translate(-center.x, -combinedBounds.min.y, -center.z);
          part.geometry.computeBoundingBox();
          part.geometry.computeVertexNormals();
        });
        modelState.parts = parts;
        modelState.boundsSize = new THREE.Vector3(size.x, size.y, size.z);
        modelState.loaded = true;
        return parts;
      } catch (error) {
        console.warn('Uploaded server rack mesh failed to initialize; using built-in rack boxes.', error);
        modelState.failed = true;
        modelState.parts = [];
        modelState.boundsSize = null;
        return null;
      }
    }

    createServerRackModel(width = 1.04, height = 2.45, depth = 0.86) {
      const THREE = this.THREE;
      const modelState = this.serverRackModel || {};
      const parts = modelState.parts || [];
      const size = modelState.boundsSize;
      if (!parts.length || !size || size.x <= 0 || size.y <= 0 || size.z <= 0) return null;

      const group = new THREE.Group();
      const detailGroup = new THREE.Group();
      const cabinetW = size.x;
      const cabinetH = size.y;
      const cabinetD = size.z;
      const toHex = rgba => {
        if (!Array.isArray(rgba) || rgba.length < 3) return 0xcccccc;
        return ((Math.max(0, Math.min(255, rgba[0])) & 255) << 16)
          | ((Math.max(0, Math.min(255, rgba[1])) & 255) << 8)
          | (Math.max(0, Math.min(255, rgba[2])) & 255);
      };
      const paletteForMaterial = name => {
        const matName = String(name || '').toLowerCase();
        if (/blue/.test(matName)) return 0x49c8ff;
        if (/green.*emmisive/.test(matName)) return 0x77e7c0;
        if (/red.*emmisive/.test(matName)) return 0xe9a27d;
        if (/red_matte/.test(matName)) return 0xbf7e64;
        if (/white/.test(matName)) return 0x2f3742;
        if (/chrome/.test(matName)) return 0xcfd8de;
        if (/alum/.test(matName)) return 0xb8c0c8;
        if (/steel/.test(matName)) return 0xa9b0b7;
        if (/rubber/.test(matName)) return 0x1a1d22;
        if (/dark_annodized_shiny/.test(matName)) return 0x5b626c;
        if (/dark_annodized_matte/.test(matName)) return 0x4b525b;
        if (/dark_matte/.test(matName)) return 0x4f555e;
        if (/med_matte/.test(matName)) return 0x777e88;
        if (/label|text|logo|icon|combo|cert|connect|toggle|cc_/.test(matName)) return 0xc3cedd;
        return null;
      };
      const isEmissiveName = name => /green_5_emmisive|red_5_emmisive/i.test(name || '');
      const isStructuralShell = name => /material\.009|dark_steel|steel$|glass|frosted/i.test(String(name || ''));

      parts.forEach(part => {
        const spec = part.material || {};
        const matName = String(spec.name || part.name || '').toLowerCase();
        if (isStructuralShell(matName)) return;
        const fallbackColor = toHex(spec.color);
        const colorHex = paletteForMaterial(matName) || fallbackColor;
        const isChrome = /chrome|steel/.test(matName);
        const isAlum = /alum/.test(matName);
        const isRubber = /rubber/.test(matName);
        const isDark = /dark|matte/.test(matName);
        const isShiny = /shiny/.test(matName);
        const isTextureDependentDecal = /^(white)$|label|text|logo|icon|combo|cert|connect|toggle|cc_/.test(matName);
        if (isTextureDependentDecal) return;
        const isLabel = false;
        const material = new THREE.MeshStandardMaterial({
          color: colorHex,
          roughness: isRubber ? 0.92 : isChrome ? 0.26 : isAlum ? 0.44 : isShiny ? 0.38 : isDark ? 0.72 : 0.56,
          metalness: isRubber ? 0.02 : isChrome ? 0.82 : isAlum ? 0.58 : isShiny ? 0.30 : 0.12,
          emissive: isEmissiveName(matName) ? colorHex : (isLabel ? colorHex : 0x000000),
          emissiveIntensity: isEmissiveName(matName) ? 1.0 : (isLabel ? 0.11 : 0),
          side: THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(part.geometry, material);
        // High-detail imported rack face geometry is expensive to include in shadow maps.
        // Let the simple cabinet shell handle shadows and keep these parts as visual detail only.
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        if (isEmissiveName(matName)) {
          mesh.userData.blink = 1.0 + Math.random() * 2.4;
          mesh.userData.blinkBase = 0.02;
          mesh.userData.blinkRange = 1.9;
          mesh.userData.blinkPower = 3.1;
        }
        detailGroup.add(mesh);
      });

      // Nudge the imported server-face details slightly forward so they read through the front window.
      detailGroup.position.z += cabinetD * 0.045;
      group.add(detailGroup);

      const shellColor = 0x0c0d10;
      const trimColor = 0x31343a;
      const shellMat = new THREE.MeshStandardMaterial({ color: shellColor, roughness: 0.86, metalness: 0.16 });
      const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.46, metalness: 0.56 });
      const glassMat = new THREE.MeshStandardMaterial({ color: 0xbcd7f2, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.10, emissive: 0x5d87b6, emissiveIntensity: 0.04, side: THREE.DoubleSide, depthWrite: false });

      const sideT = cabinetW * 0.15;
      const topT = cabinetH * 0.055;
      const backT = cabinetD * 0.055;
      const frontInset = cabinetD * 0.5 - backT - 0.01;
      const shellDepth = cabinetD - backT;
      const addPanel = (w, h, d, x, y, z, material) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        return mesh;
      };

      // Outer cabinet shell
      addPanel(sideT, cabinetH, shellDepth, -cabinetW / 2 + sideT / 2, cabinetH / 2, 0, shellMat);
      addPanel(sideT, cabinetH, shellDepth,  cabinetW / 2 - sideT / 2, cabinetH / 2, 0, shellMat);
      addPanel(cabinetW - sideT * 2, topT, shellDepth, 0, cabinetH - topT / 2, 0, shellMat);
      addPanel(cabinetW - sideT * 2, topT, shellDepth, 0, topT / 2 + cabinetH * 0.035, 0, shellMat);
      addPanel(cabinetW, cabinetH, backT, 0, cabinetH / 2, -cabinetD / 2 + backT / 2, shellMat);

      // Front bezel and center divider to mimic the reference rack cabinet.
      const openingW = cabinetW - sideT * 2.1;
      const dividerH = cabinetH * 0.10;
      const dividerY = cabinetH * 0.49;
      addPanel(sideT * 0.84, cabinetH, cabinetD * 0.065, -openingW / 2 - sideT * 0.42, cabinetH / 2, frontInset, shellMat);
      addPanel(sideT * 0.84, cabinetH, cabinetD * 0.065,  openingW / 2 + sideT * 0.42, cabinetH / 2, frontInset, shellMat);
      addPanel(openingW + sideT * 1.68, topT * 0.9, cabinetD * 0.065, 0, cabinetH - topT * 0.45, frontInset, shellMat);
      addPanel(openingW + sideT * 1.68, topT * 0.9, cabinetD * 0.065, 0, topT * 0.85 + cabinetH * 0.035, frontInset, shellMat);
      addPanel(openingW + sideT * 1.10, dividerH, cabinetD * 0.065, 0, dividerY, frontInset, shellMat);

      // Glass window planes for upper and lower rack sections.
      const upperWindowH = cabinetH * 0.39;
      const lowerWindowH = cabinetH * 0.39;
      const topWindowY = cabinetH * 0.73;
      const bottomWindowY = cabinetH * 0.25;
      const glassZ = cabinetD / 2 - 0.018;
      [
        { h: upperWindowH, y: topWindowY },
        { h: lowerWindowH, y: bottomWindowY }
      ].forEach(section => {
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(openingW, section.h), glassMat);
        glass.position.set(0, section.y, glassZ);
        group.add(glass);
      });

      // Bottom plinth.
      addPanel(cabinetW * 0.88, cabinetH * 0.03, cabinetD * 0.96, 0, cabinetH * 0.015, 0, trimMat);

      group.scale.set(
        width / Math.max(0.001, cabinetW),
        height / Math.max(0.001, cabinetH),
        depth / Math.max(0.001, cabinetD)
      );
      group.rotation.y = 0;
      group.userData.uploadedServerRack = true;
      return group;
    }

    loadUploadedLavaLampModel() {
      const modelState = this.lavaLampModel;
      if (!modelState || modelState.loaded || modelState.failed) return modelState?.parts || null;
      const data = window.UptimeLavaLampObjData;
      if (!data || !Array.isArray(data.parts) || !data.parts.length) {
        modelState.failed = true;
        return null;
      }
      try {
        const THREE = this.THREE;
        const parts = [];
        const combinedBounds = new THREE.Box3();
        data.parts.forEach(partData => {
          if (!Array.isArray(partData.vertices) || !Array.isArray(partData.indices) || !partData.vertices.length || !partData.indices.length) return;
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(partData.vertices, 3));
          geometry.setIndex(partData.indices);
          geometry.computeBoundingBox();
          if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return;
          combinedBounds.union(geometry.boundingBox);
          geometry.computeVertexNormals();
          parts.push({
            geometry,
            role: partData.role || 'shell',
            name: partData.name || 'lava-lamp-part',
            materialName: partData.materialName || ''
          });
        });
        const size = combinedBounds.getSize(new THREE.Vector3());
        if (!parts.length || !Number.isFinite(size.x) || !Number.isFinite(size.y) || !Number.isFinite(size.z) || size.x <= 0 || size.y <= 0 || size.z <= 0) {
          throw new Error('Embedded lava lamp mesh has invalid bounds.');
        }
        const center = combinedBounds.getCenter(new THREE.Vector3());
        parts.forEach(part => {
          part.geometry.translate(-center.x, -combinedBounds.min.y, -center.z);
          part.geometry.computeBoundingBox();
          part.geometry.computeVertexNormals();
        });
        modelState.parts = parts;
        modelState.boundsSize = new THREE.Vector3(size.x, size.y, size.z);
        modelState.loaded = true;
        return parts;
      } catch (error) {
        console.warn('Uploaded lava lamp mesh failed to initialize; using native animated lava lamp.', error);
        modelState.failed = true;
        modelState.parts = [];
        modelState.boundsSize = null;
        return null;
      }
    }

    createMouseModel(width = 0.11, maxDepth = 0.16, maxHeight = 0.055) {
      const THREE = this.THREE;
      const modelState = this.mouseModel || {};
      const parts = modelState.meshes || [];
      const size = modelState.boundsSize;
      if (!parts.length || !size || size.x <= 0 || size.y <= 0 || size.z <= 0) return null;
      const group = new THREE.Group();
      const fitScale = Math.min(width / Math.max(0.001, size.x), maxDepth / Math.max(0.001, size.z));
      const heightScale = Math.min(fitScale, maxHeight / Math.max(0.001, size.y));
      const textureCache = modelState.loadedTextures || (modelState.loadedTextures = {});
      const textureSources = modelState.textureSources || {};
      const loadTexture = (key, isColor = false) => {
        const src = textureSources[key];
        if (!src) return null;
        if (textureCache[key]) return textureCache[key];
        const texture = new THREE.TextureLoader().load(src);
        texture.flipY = false;
        if (isColor) {
          if ('colorSpace' in texture && THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
          else if ('encoding' in texture && THREE.sRGBEncoding) texture.encoding = THREE.sRGBEncoding;
        }
        textureCache[key] = texture;
        return texture;
      };
      const sharedMap = loadTexture('baseColor', true);
      const sharedAo = loadTexture('aoMap');
      const sharedMetalness = loadTexture('metalnessMap');
      const sharedRoughness = loadTexture('roughnessMap');
      const sharedNormal = loadTexture('normalMap');
      parts.forEach(part => {
        const spec = part.material || {};
        const baseColor = Number.isFinite(Number(spec.color)) ? Number(spec.color) : 0x20252a;
        const material = new THREE.MeshStandardMaterial({
          color: baseColor,
          map: sharedMap || null,
          aoMap: sharedAo || null,
          metalnessMap: sharedMetalness || null,
          roughnessMap: sharedRoughness || null,
          normalMap: sharedNormal || null,
          metalness: sharedMetalness ? 1 : (Number.isFinite(Number(spec.metalness)) ? Number(spec.metalness) : 0.08),
          roughness: sharedRoughness ? 1 : (Number.isFinite(Number(spec.roughness)) ? Number(spec.roughness) : 0.62),
          side: THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(part.geometry, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      });
      group.scale.set(fitScale, heightScale, fitScale);
      group.rotation.y = Math.PI;
      group.userData.uploadedMouse = true;
      return group;
    }

    async loadDeskMonitorModel() {
      const modelState = this.deskMonitorModel;
      if (!modelState || modelState.loaded || modelState.failed) return modelState?.geometry || null;
      const data = window.UptimeDeskMonitorMeshData;
      if (!data || !Array.isArray(data.vertices) || !Array.isArray(data.indices)) {
        modelState.failed = true;
        return null;
      }
      try {
        const THREE = this.THREE;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.vertices, 3));
        geometry.setIndex(data.indices);
        geometry.computeBoundingBox();
        const bounds = geometry.boundingBox;
        const size = bounds.getSize(new THREE.Vector3());
        if (!Number.isFinite(size.x) || !Number.isFinite(size.y) || size.x <= 0 || size.y <= 0) {
          throw new Error('Embedded monitor mesh has invalid bounds.');
        }
        const center = bounds.getCenter(new THREE.Vector3());
        geometry.translate(-center.x, -center.y, -center.z);
        geometry.computeBoundingBox();
        geometry.computeVertexNormals();
        const materialSpec = data.material || {};
        modelState.sourceCenter = center;
        modelState.geometry = geometry;
        modelState.material = new THREE.MeshStandardMaterial({
          color: Number.isFinite(Number(materialSpec.color)) ? Number(materialSpec.color) : 0x111923,
          metalness: Number.isFinite(Number(materialSpec.metalness)) ? Number(materialSpec.metalness) : 0.22,
          roughness: Number.isFinite(Number(materialSpec.roughness)) ? Number(materialSpec.roughness) : 0.58,
          side: THREE.DoubleSide
        });
        modelState.boundsSize = geometry.boundingBox.getSize(new THREE.Vector3());
        modelState.loaded = true;
        return geometry;
      } catch (error) {
        console.warn('Uploaded desk monitor mesh failed to initialize; using built-in monitor boxes.', error);
        modelState.failed = true;
        modelState.geometry = null;
        modelState.material = null;
        return null;
      }
    }

    createDeskMonitorModelShell(width, height, depth = 0.08) {
      const THREE = this.THREE;
      const modelState = this.deskMonitorModel || {};
      const geometry = modelState.geometry;
      const size = modelState.boundsSize;
      if (!geometry || !size || size.x <= 0 || size.y <= 0) return null;
      const group = new THREE.Group();
      const material = modelState.material ? modelState.material.clone() : new THREE.MeshStandardMaterial({ color: 0x111923, roughness: 0.58, metalness: 0.22, side: THREE.DoubleSide });
      material.color.setHex(0x05080d);
      material.metalness = 0.34;
      material.roughness = 0.46;
      const shell = new THREE.Mesh(geometry, material);
      // The uploaded monitor shell imports with its back facing the room.
      // Flip only the shell mesh; the animated screen plane stays independently in front.
      shell.rotation.y = Math.PI;
      const targetWidth = width * 1.18;
      const targetHeight = height * 1.18;
      const scaleX = targetWidth / Math.max(0.001, size.x);
      const scaleY = targetHeight / Math.max(0.001, size.y);
      const scaleZ = Math.max(depth * 1.55 / Math.max(0.001, size.z || depth), Math.max(scaleX, scaleY) * 0.18);
      shell.scale.set(scaleX, scaleY, Math.min(scaleZ, Math.max(scaleX, scaleY) * 0.72));
      shell.castShadow = true;
      shell.receiveShadow = true;
      group.add(shell);
      // These are the corners of the flat, recessed face in the uploaded mesh,
      // before the loader centers it and the shell flips to face the player.
      const center = modelState.sourceCenter;
      if (center) {
        shell.updateMatrix();
        const bottomLeft = new THREE.Vector3(11.157672, 13.123315, -32.037655).sub(center).applyMatrix4(shell.matrix);
        const topRight = new THREE.Vector3(467.384125, 339.301697, -32.037655).sub(center).applyMatrix4(shell.matrix);
        group.userData.screenAperture = {
          width: Math.abs(topRight.x - bottomLeft.x),
          height: topRight.y - bottomLeft.y,
          center: bottomLeft.lerp(topRight, .5)
        };
      }

      // The uploaded shell is fairly close to the old box silhouette at desk scale.
      // Add a subtle visible bevel/edge pass from the same mesh so the imported model reads as a real frame.
      try {
        const edges = new THREE.EdgesGeometry(geometry, 18);
        const edgeLines = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x1d2a32, transparent: true, opacity: 0.72 }));
        edgeLines.rotation.y = Math.PI;
        edgeLines.scale.copy(shell.scale);
        edgeLines.position.z += 0.003;
        group.add(edgeLines);
      } catch (error) {
        // Decorative only; keep the monitor usable if EdgesGeometry is unhappy.
      }
      group.userData.uploadedMonitorShell = true;
      return group;
    }

    ensureOfficeAudioListener() {
      const THREE = this.THREE;
      if (!THREE || !this.camera) return null;
      if (this.officeAudioListener) return this.officeAudioListener;
      try {
        const listener = new THREE.AudioListener();
        this.camera.add(listener);
        this.officeAudioListener = listener;
        return listener;
      } catch (error) {
        console.warn('Office audio listener could not initialize.', error);
        return null;
      }
    }

    initServerAmbienceAudio() {
      const THREE = this.THREE;
      if (!THREE || !this.camera || this.serverAmbience?.sound || this.serverAmbience?.failed) return;
      try {
        const listener = this.ensureOfficeAudioListener();
        if (!listener) throw new Error('No office audio listener available.');
        const sound = new THREE.PositionalAudio(listener);
        sound.setLoop(true);
        sound.setVolume(this.state.soundEnabled ? 0.24 : 0);
        sound.setRefDistance(0.95);
        sound.setMaxDistance(11.5);
        sound.setRolloffFactor(2.15);
        sound.setDistanceModel('inverse');
        if (sound.panner) {
          sound.panner.panningModel = 'HRTF';
          sound.panner.distanceModel = 'inverse';
        }
        this.serverAmbience.listener = listener;
        this.serverAmbience.sound = sound;
        this.scene.add(sound);
        this.updateServerAmbiencePosition();
      } catch (error) {
        console.warn('Server rack ambience could not initialize.', error);
        this.serverAmbience.failed = true;
      }
    }

    loadServerAmbienceAudio() {
      const ambience = this.serverAmbience;
      const sound = ambience?.sound;
      if (!this.THREE || !sound || ambience.bufferReady || ambience.loading || ambience.failed) return;
      const base64 = window.UPTIME_SERVER_AMBIENCE_WAV_BASE64;
      if (!base64) {
        ambience.failed = true;
        console.warn('Server rack ambience audio data is missing.');
        return;
      }
      const ctx = ambience.listener?.context || sound.context;
      if (!ctx || typeof ctx.decodeAudioData !== 'function') {
        ambience.failed = true;
        console.warn('Server rack ambience audio context is unavailable.');
        return;
      }
      ambience.loading = true;
      try {
        const bytes = base64ToUint8Array(base64);
        const audioData = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        const decoded = ctx.decodeAudioData(audioData);
        ambience.decodePromise = Promise.resolve(decoded)
          .then(buffer => {
            if (this.destroyed) return;
            sound.setBuffer(buffer);
            sound.setLoop(true);
            sound.setVolume(this.state.soundEnabled !== false ? 0.24 : 0);
            ambience.bufferReady = true;
            ambience.loading = false;
            this.syncServerAmbienceAudio();
          })
          .catch(error => {
            ambience.loading = false;
            ambience.failed = true;
            console.warn('Server rack ambience failed to decode.', error);
          });
      } catch (error) {
        ambience.loading = false;
        ambience.failed = true;
        console.warn('Server rack ambience failed to initialize embedded audio.', error);
      }
    }

    updateServerAmbiencePosition() {
      const sound = this.serverAmbience?.sound;
      const anchor = this.serverRackAudioAnchor;
      if (!sound || !anchor) return;
      sound.position.set(anchor.x, anchor.y, anchor.z);
    }

    primeServerAmbienceAudio() {
      if (!this.state.soundEnabled || !this.loaded) return;
      this.serverAmbience.primed = true;
      this.initServerAmbienceAudio();
      this.loadServerAmbienceAudio();
      this.syncServerAmbienceAudio();
    }

    syncServerAmbienceAudio() {
      const ambience = this.serverAmbience;
      const sound = ambience?.sound;
      if (!sound) return;
      const enabled = this.state.soundEnabled !== false;
      sound.setVolume(enabled ? 0.24 : 0);
      if (!enabled) {
        if (sound.isPlaying) sound.stop();
        return;
      }
      if (!ambience.primed || ambience.failed) return;
      if (!ambience.bufferReady) {
        this.loadServerAmbienceAudio();
        return;
      }
      if (sound.isPlaying) return;
      const ctx = ambience.listener?.context || sound.context;
      const start = () => {
        try {
          if (!sound.isPlaying) sound.play();
        } catch (error) {
          console.warn('Server rack ambience could not start.', error);
        }
      };
      if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().then(start).catch(error => {
          console.warn('Server rack ambience audio context could not resume.', error);
        });
      } else {
        start();
      }
    }


    primeOfficeAudio() {
      this.primeServerAmbienceAudio();
      this.primeBackgroundMusicAudio();
      this.primeFootstepAudio();
    }

    initFootstepAudio() {
      const foot = this.footstepAudio;
      if (!this.THREE || !this.camera || foot.gain || foot.failed) return;
      const listener = this.ensureOfficeAudioListener();
      const ctx = listener?.context;
      if (!listener || !ctx || typeof ctx.createGain !== 'function') return;
      try {
        const gain = ctx.createGain();
        gain.gain.value = 0;
        const destination = typeof listener.getInput === 'function' ? listener.getInput() : ctx.destination;
        gain.connect(destination);
        foot.listener = listener;
        foot.gain = gain;
      } catch (error) {
        foot.failed = true;
        console.warn('Footstep audio could not initialize.', error);
      }
    }

    loadFootstepAudio() {
      const foot = this.footstepAudio;
      if (foot.loaded || foot.loading || foot.failed) return;
      this.initFootstepAudio();
      const gain = foot.gain;
      const ctx = foot.listener?.context || gain?.context;
      if (!ctx || typeof ctx.decodeAudioData !== 'function') return;
      const pack = window.UPTIME_FOOTSTEP_SOUNDS || null;
      const tracks = Array.isArray(pack?.tracks) ? pack.tracks : [];
      if (!tracks.length) {
        foot.failed = true;
        console.warn('Footstep sound data is missing.');
        return;
      }
      foot.loading = true;
      try {
        foot.decodePromise = Promise.all(tracks.map(track => {
          const bytes = base64ToUint8Array(track.base64 || '');
          const audioData = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
          return Promise.resolve(ctx.decodeAudioData(audioData)).then(buffer => ({
            id: track.id || track.filename || `footstep-${Math.random()}`,
            title: track.title || track.filename || 'Footstep',
            normalizationGain: Number.isFinite(Number(track.normalizationGain)) ? Number(track.normalizationGain) : 1,
            buffer
          }));
        }))
          .then(buffers => {
            if (this.destroyed) return;
            foot.buffers = buffers.filter(item => item && item.buffer);
            foot.loaded = foot.buffers.length > 0;
            foot.loading = false;
            if (!foot.loaded) foot.failed = true;
            this.syncFootstepAudio();
          })
          .catch(error => {
            foot.loading = false;
            foot.failed = true;
            console.warn('Footstep sounds failed to decode.', error);
          });
      } catch (error) {
        foot.loading = false;
        foot.failed = true;
        console.warn('Footstep sounds failed to initialize embedded audio.', error);
      }
    }

    primeFootstepAudio() {
      if (!this.state.soundEnabled || !this.loaded) return;
      const foot = this.footstepAudio;
      foot.primed = true;
      this.initFootstepAudio();
      this.loadFootstepAudio();
      this.syncFootstepAudio();
    }

    syncFootstepAudio() {
      const foot = this.footstepAudio;
      if (!foot) return;
      this.initFootstepAudio();
      const gain = foot.gain;
      const ctx = foot.listener?.context || gain?.context;
      if (!gain || !ctx) return;
      const enabled = this.state.soundEnabled !== false;
      const targetVolume = enabled && foot.primed && !foot.failed ? foot.volume : 0;
      try {
        gain.gain.setTargetAtTime(targetVolume, ctx.currentTime, 0.04);
      } catch (error) {
        gain.gain.value = targetVolume;
      }
    }

    pickFootstepTrack() {
      const foot = this.footstepAudio;
      const tracks = foot.buffers || [];
      if (!tracks.length) return null;
      if (tracks.length === 1) return tracks[0];
      let track = tracks[Math.floor(Math.random() * tracks.length)];
      let guard = 0;
      while (track.id === foot.lastTrackId && guard < 8) {
        track = tracks[Math.floor(Math.random() * tracks.length)];
        guard += 1;
      }
      return track;
    }

    playRandomFootstepAudio(running = false) {
      const foot = this.footstepAudio;
      if (!foot || this.destroyed || foot.failed || this.state.soundEnabled === false) return;
      if (!foot.primed) this.primeFootstepAudio();
      if (!foot.loaded) {
        this.loadFootstepAudio();
        return;
      }
      const gainOut = foot.gain;
      const ctx = foot.listener?.context || gainOut?.context;
      if (!gainOut || !ctx) return;
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().then(() => this.playRandomFootstepAudio(running)).catch(() => {});
        return;
      }
      const track = this.pickFootstepTrack();
      if (!track) return;
      try {
        const source = ctx.createBufferSource();
        const clipGain = ctx.createGain();
        source.buffer = track.buffer;
        source.playbackRate.value = (running ? 1.08 : 0.96) + (Math.random() - 0.5) * 0.12;
        clipGain.gain.value = Math.max(0.05, track.normalizationGain || 1) * (running ? 1.08 : 0.94);
        source.connect(clipGain).connect(gainOut);
        foot.activeSources.add(source);
        foot.lastTrackId = track.id;
        source.onended = () => {
          foot.activeSources.delete(source);
          try { source.disconnect(); } catch (error) {}
          try { clipGain.disconnect(); } catch (error) {}
        };
        source.start(0);
      } catch (error) {
        console.warn('Footstep sound could not play.', error);
      }
    }

    updateFootstepAudio(moving = false, running = false, dt = 0.016) {
      const foot = this.footstepAudio;
      if (!foot || this.state.soundEnabled === false || !this.isManualControlActive() || this.computerHold || this.arcadeHold || ((this.placementMode || this.moveMode) && !this.isFreeRoamEditing())) {
        if (foot) {
          foot.stepTimer = 0;
          foot.wasMoving = false;
        }
        return;
      }
      if (!moving) {
        foot.stepTimer = 0;
        foot.wasMoving = false;
        return;
      }
      if (!foot.wasMoving) {
        foot.stepTimer = running ? 0.11 : 0.15;
        foot.wasMoving = true;
      }
      foot.stepTimer += Math.max(0, dt || 0);
      const interval = running ? 0.27 : 0.39;
      if (foot.stepTimer >= interval) {
        foot.stepTimer = 0;
        this.playRandomFootstepAudio(running);
      }
    }

    stopFootstepAudio() {
      const foot = this.footstepAudio;
      if (!foot?.activeSources) return;
      foot.activeSources.forEach(source => {
        try { source.onended = null; } catch (error) {}
        try { source.stop(0); } catch (error) {}
        try { source.disconnect(); } catch (error) {}
      });
      foot.activeSources.clear();
    }

    getRadioProfile() {
      return Object.assign({ enabled: true, station: 'shuffle', volume: this.backgroundMusic?.volume ?? 0.058 }, this.state.radioProfile || {});
    }

    setRadioProfile(profile = {}) {
      const prior = this.getRadioProfile();
      const incoming = profile && typeof profile === 'object' ? profile : {};
      const merged = Object.assign({}, prior, incoming);
      const tracks = Array.isArray(window.UPTIME_BACKGROUND_MUSIC_TRACKS) ? window.UPTIME_BACKGROUND_MUSIC_TRACKS : [];
      this.state.radioProfile = {
        enabled: merged.enabled !== false,
        station: merged.station === 'shuffle' || tracks.some(track => track.id === merged.station) ? merged.station : 'shuffle',
        volume: Number.isFinite(Number(merged.volume)) ? clamp(Number(merged.volume), 0, 0.2) : prior.volume
      };
      const stationChanged = prior.station !== this.state.radioProfile.station;
      if (stationChanged) {
        this.stopBackgroundMusicAudio();
        if (this.backgroundMusic?.loaded) this.playRandomBackgroundMusicTrack();
      }
      this.syncBackgroundMusicAudio();
      return this.getRadioProfile();
    }

    initBackgroundMusicAudio() {
      const music = this.backgroundMusic;
      if (!this.THREE || !this.camera || music.gain || music.failed) return;
      const listener = this.ensureOfficeAudioListener();
      const ctx = listener?.context;
      if (!listener || !ctx || typeof ctx.createGain !== 'function') return;
      try {
        const gain = ctx.createGain();
        gain.gain.value = 0;
        const destination = typeof listener.getInput === 'function' ? listener.getInput() : ctx.destination;
        gain.connect(destination);
        music.listener = listener;
        music.gain = gain;
      } catch (error) {
        music.failed = true;
        console.warn('Background music could not initialize.', error);
      }
    }

    loadBackgroundMusicAudio() {
      const music = this.backgroundMusic;
      if (music.loaded || music.loading || music.failed) return;
      this.initBackgroundMusicAudio();
      const gain = music.gain;
      const ctx = music.listener?.context || gain?.context;
      if (!ctx || typeof ctx.decodeAudioData !== 'function') return;
      const tracks = Array.isArray(window.UPTIME_BACKGROUND_MUSIC_TRACKS) ? window.UPTIME_BACKGROUND_MUSIC_TRACKS : [];
      if (!tracks.length) {
        music.failed = true;
        console.warn('Background music track data is missing.');
        return;
      }
      music.loading = true;
      try {
        music.decodePromise = Promise.all(tracks.map(track => {
          const bytes = base64ToUint8Array(track.base64 || '');
          const audioData = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
          return Promise.resolve(ctx.decodeAudioData(audioData)).then(buffer => ({
            id: track.id || track.title || `track-${Math.random()}`,
            title: track.title || 'Background track',
            buffer
          }));
        }))
          .then(buffers => {
            if (this.destroyed) return;
            music.buffers = buffers.filter(item => item && item.buffer);
            music.loaded = music.buffers.length > 0;
            music.loading = false;
            if (!music.loaded) music.failed = true;
            this.syncBackgroundMusicAudio();
          })
          .catch(error => {
            music.loading = false;
            music.failed = true;
            console.warn('Background music failed to decode.', error);
          });
      } catch (error) {
        music.loading = false;
        music.failed = true;
        console.warn('Background music failed to initialize embedded audio.', error);
      }
    }

    primeBackgroundMusicAudio() {
      if (!this.state.soundEnabled || !this.loaded) return;
      this.backgroundMusic.primed = true;
      this.initBackgroundMusicAudio();
      this.loadBackgroundMusicAudio();
      this.syncBackgroundMusicAudio();
    }

    syncBackgroundMusicAudio() {
      const music = this.backgroundMusic;
      if (!music) return;
      const profile = this.getRadioProfile();
      const enabled = this.state.soundEnabled !== false && profile.enabled;
      if (!enabled) this.stopBackgroundMusicAudio();
      this.initBackgroundMusicAudio();
      const gain = music.gain;
      const ctx = music.listener?.context || gain?.context;
      if (!gain || !ctx) return;
      const targetVolume = enabled && music.primed && !music.failed ? profile.volume : 0;
      try {
        gain.gain.setTargetAtTime(targetVolume, ctx.currentTime, 0.18);
      } catch (error) {
        gain.gain.value = targetVolume;
      }
      if (!enabled) {
        this.stopBackgroundMusicAudio();
        return;
      }
      if (!music.primed || music.failed) return;
      if (!music.loaded) {
        this.loadBackgroundMusicAudio();
        return;
      }
      if (!music.currentSource && !music.nextTimer) this.scheduleNextBackgroundMusicTrack(180);
    }

    scheduleNextBackgroundMusicTrack(delayMs = 900) {
      const music = this.backgroundMusic;
      if (!music || this.destroyed || this.state.soundEnabled === false || !this.getRadioProfile().enabled || !music.primed || music.failed) return;
      if (music.nextTimer) clearTimeout(music.nextTimer);
      music.nextTimer = window.setTimeout(() => {
        music.nextTimer = null;
        this.playRandomBackgroundMusicTrack();
      }, Math.max(0, delayMs));
    }

    pickBackgroundMusicTrack() {
      const music = this.backgroundMusic;
      const tracks = music.buffers || [];
      if (!tracks.length) return null;
      const station = this.getRadioProfile().station;
      if (station !== 'shuffle') return tracks.find(track => track.id === station) || null;
      if (tracks.length === 1) return tracks[0];
      let track = tracks[Math.floor(Math.random() * tracks.length)];
      let guard = 0;
      while (track.id === music.lastTrackId && guard < 8) {
        track = tracks[Math.floor(Math.random() * tracks.length)];
        guard += 1;
      }
      return track;
    }

    playRandomBackgroundMusicTrack() {
      const music = this.backgroundMusic;
      if (!music || this.destroyed || music.failed || !music.primed || this.state.soundEnabled === false || !this.getRadioProfile().enabled) return;
      if (music.currentSource) return;
      if (!music.loaded) {
        this.loadBackgroundMusicAudio();
        return;
      }
      const gain = music.gain;
      const ctx = music.listener?.context || gain?.context;
      if (!gain || !ctx) return;
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().then(() => this.playRandomBackgroundMusicTrack()).catch(error => {
          console.warn('Background music audio context could not resume.', error);
        });
        return;
      }
      const track = this.pickBackgroundMusicTrack();
      if (!track) return;
      try {
        const source = ctx.createBufferSource();
        source.buffer = track.buffer;
        source.loop = false;
        source.connect(gain);
        music.currentSource = source;
        music.currentTrack = track;
        music.lastTrackId = track.id;
        source.onended = () => {
          if (music.currentSource === source) {
            try { source.disconnect(); } catch (error) {}
            music.currentSource = null;
            music.currentTrack = null;
            if (!this.destroyed && this.state.soundEnabled !== false && this.getRadioProfile().enabled && music.primed) {
              this.scheduleNextBackgroundMusicTrack(900 + Math.floor(Math.random() * 3200));
            }
          }
        };
        source.start(0);
      } catch (error) {
        music.currentSource = null;
        music.currentTrack = null;
        console.warn('Background music could not start.', error);
      }
    }

    stopBackgroundMusicAudio() {
      const music = this.backgroundMusic;
      if (!music) return;
      if (music.nextTimer) {
        clearTimeout(music.nextTimer);
        music.nextTimer = null;
      }
      if (music.currentSource) {
        const source = music.currentSource;
        music.currentSource = null;
        music.currentTrack = null;
        try { source.onended = null; } catch (error) {}
        try { source.stop(0); } catch (error) {}
        try { source.disconnect(); } catch (error) {}
      }
    }

    resize() {
      this.syncMobileControls();
      if (!this.renderer || !this.canvas) return;
      const host = this.canvas.parentElement || this.canvas;
      const rect = host.getBoundingClientRect();
      const width = Math.max(320, Math.round(rect.width || host.clientWidth || 320));
      const height = Math.max(260, Math.round(rect.height || host.clientHeight || 260));
      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }

    retainedOfficeResources() {
      const retained = new Set();
      const visit = value => {
        if (!value || typeof value !== 'object' || ArrayBuffer.isView(value)) return;
        if (value.isTexture || value.isBufferGeometry || value.isMaterial) retained.add(value);
        else if (Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype) {
          Object.values(value).forEach(visit);
        }
      };
      for (const [key, value] of Object.entries(this)) {
        if (key.endsWith('Model') || key === '_contactShadowTexture' || key === '_finishGrain') visit(value);
      }
      return retained;
    }

    disposeOfficeObject(group) {
      if (!group) return;
      const keep = this.retainedOfficeResources();
      const retired = new Set();
      group.traverse(node => {
        if (node.geometry) retired.add(node.geometry);
        if (node.isInstancedMesh) node.dispose();
        for (const material of [].concat(node.material || [])) {
          retired.add(material);
          for (const value of Object.values(material)) if (value?.isTexture) retired.add(value);
        }
      });
      retired.forEach(resource => { if (!keep.has(resource)) resource.dispose(); });
    }

    clearRoot() {
      this.disposeOfficeObject(this.root);
      this.root.clear();
      this.obstacles = [];
      this.placementObstacles = [];
      this.topDownEditView = null;
      document.body?.classList.remove('floorplan-edit-mode');
      this.autoPath = [];
      this.autoStuckTimer = 0;
      this.arcadeAnchor = { x: 0, z: 0, yaw: 0 };
      this.arcadeHold = false;
      this.arcadeView = null;
      this.arcadeTransition = null;
      this.computerInteractive = { position: { x: 0, z: -this.room.depth / 2 + 1.84 }, radius: 1.65, yaw: 0 };
      this.computerHold = false;
      this.computerView = null;
      this.computerTransition = null;
      this.dynamicDisplays = [];
      this.worldStations = [];
      this.arcadeDisplay = null;
      this.visualQATargets = Object.create(null);
      this.animatedLavaLamps = [];
      this.animatedSceneObjects = [];
      this.animationObjectCacheDirty = true;
      this.selectableDecor = [];
      this.propModelBoundsCache = new Map();
      this.decorationPlacementStatuses = null;
      this.fixtureLightRequests = [];
      if (this.placementMode?.ghost) this.root.remove(this.placementMode.ghost);
      this.serverRackAudioAnchor = { x: -this.room.width / 2 + 0.72, y: 1.12, z: -this.room.depth / 2 + 1.08 };
      this.updateServerAmbiencePosition();
      if (this.floorBot) {
        const alreadyAnnouncedOnline = !!this.floorBot.hasAnnouncedOnline;
        const lastLineAt = this.floorBot.lastLineAt || 0;
        this.floorBot.mesh = null;
        this.floorBot.active = false;
        this.floorBot.timer = 0;
        this.floorBot.routeIndex = 0;
        this.floorBot.loopCount = 0;
        this.floorBot.speechUntil = 0;
        this.floorBot.speechText = '';
        this.floorBot.dwellUntil = 0;
        this.floorBot.patrolPoints = null;
        this.floorBot.lastLineAt = lastLineAt;
        this.floorBot.hasAnnouncedOnline = alreadyAnnouncedOnline;
      }
      this.botSpeechText = '';
      this.botSpeechUntil = 0;
    }

    getRoomForTier() {
      const tier = this.state.tier || 0;
      return {
        width: 7.4 + Math.min(tier, 5) * 0.9,
        depth: 9.2 + Math.min(tier, 5) * 0.7,
        height: 3.3 + Math.min(tier, 5) * 0.18
      };
    }

    rebuildScene() {
      if (!this.loaded) return;
      const THREE = this.THREE;
      this.decorativeLightCount = 0;
      const heldViewState = {
        arcadeHold: this.arcadeHold,
        arcadeView: this.arcadeView ? Object.assign({}, this.arcadeView) : null,
        arcadeTransition: this.arcadeTransition ? Object.assign({}, this.arcadeTransition) : null,
        computerHold: this.computerHold,
        computerView: this.computerView ? Object.assign({}, this.computerView) : null,
        computerTransition: this.computerTransition ? Object.assign({}, this.computerTransition) : null
      };
      this.clearRoot();
      this.room = this.getRoomForTier();
      const room = this.room;
      if (this.overheadLight) {
        this.overheadLight.position.set(-room.width * 0.31, room.height + 2.7, room.depth * 0.20);
        this.overheadLight.target.position.set(0, 0, 0);
        this.overheadLight.shadow.camera.left = -room.width * 0.62;
        this.overheadLight.shadow.camera.right = room.width * 0.62;
        this.overheadLight.shadow.camera.top = room.depth * 0.58;
        this.overheadLight.shadow.camera.bottom = -room.depth * 0.58;
        this.overheadLight.shadow.camera.near = 0.5;
        this.overheadLight.shadow.camera.far = room.height + 8;
        this.overheadLight.shadow.camera.updateProjectionMatrix();
      }

      // When the dynamic-light budget is full, bake the remaining fixtures into a
      // small room-space light field. One texture lookup regardless of lamp count.
      this.roomSpillCanvas ||= makeCanvas(96,96*8);
      this.roomSpillTexture ||= new THREE.CanvasTexture(this.roomSpillCanvas);
      this.roomSpillTexture.generateMipmaps=false;
      this.roomSpillTexture.minFilter=THREE.LinearFilter;
      this.roomSpillDirty=true;
      const wallMat = new THREE.MeshStandardMaterial({ map: this.makeWallTexture(this.state.wallFinish), roughness: 0.98, metalness: 0.02, side: THREE.DoubleSide });
      wallMat.map.wrapS = wallMat.map.wrapT = this.state.wallFinish === 'circuit-board' ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
      wallMat.map.repeat.set(Math.max(4, room.width / 1.25), Math.max(3, room.height / 1.15));

      if (this.state.floorFinish === 'aesthetic-tile' || this.state.floorFinish === 'sci-fi-tile') {
        const floorBaseColor = this.state.floorFinish === 'sci-fi-tile' ? 0x0a1115 : 0x100d12;
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(room.width, room.depth), new THREE.MeshStandardMaterial({ color: floorBaseColor, roughness: 0.98, metalness: 0.02, side: THREE.DoubleSide }));
        floor.rotation.x = -Math.PI / 2;
        floor.position.y = -0.002;
        floor.receiveShadow = true;
        this.root.add(floor);
        this.buildFloorTilesFromModel(this.state.floorFinish, room);
      } else {
        const floorMat = new THREE.MeshStandardMaterial({ map: this.makeFloorTexture(this.state.floorFinish), roughness: 0.95, metalness: 0.05, side: THREE.DoubleSide });
        floorMat.map.wrapS = floorMat.map.wrapT = THREE.RepeatWrapping;
        floorMat.map.repeat.set(Math.max(5, room.width / 1.1), Math.max(5, room.depth / 1.1));
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(room.width, room.depth), floorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        this.root.add(floor);
      }

      const ceilingMat=wallMat.clone();ceilingMat.map=wallMat.map.clone();
      ceilingMat.map.repeat.set(wallMat.map.repeat.x,Math.max(3,room.depth/1.15));
      ceilingMat.map.needsUpdate=true;
      const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(room.width, room.depth), ceilingMat);
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.y = room.height;
      this.root.add(ceiling);
      this.ceilingRails=null;
      if(this.state.ceilingKit?.owned){
        const group=new THREE.Group(),w=room.width-.08,d=room.depth-.08, materials=[];
        // One extrusion per wall; UV length and phase follow the perimeter clockwise.
        let distance=0;
        for(const [length,x,z,angle] of [[w,0,-d/2,0],[d,w/2,0,-Math.PI/2],[w,0,d/2,Math.PI],[d,-w/2,0,Math.PI/2]]){
          const material=new THREE.ShaderMaterial({uniforms:{t:{value:0},mode:{value:0},tint:{value:new THREE.Color()},offset:{value:distance/(2*w+2*d)},span:{value:length/(2*w+2*d)}},
            vertexShader:'varying float s; uniform float span,offset; void main(){s=offset+span*uv.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
            fragmentShader:'varying float s;uniform float t,mode;uniform vec3 tint;void main(){vec3 c=tint;float v=1.;if(mode==1.)v=.65+.35*sin(t*1.6);if(mode==2.)v=.6+.4*cos(6.283185*(s*3.-t*.28));if(mode==3.)c=mix(tint,.5+.5*cos(6.283185*(s-t*.08+vec3(0.,.33,.67))),.75);gl_FragColor=vec4(c*v,1.);\n#include <colorspace_fragment>\n}'});
          const rail=new THREE.Mesh(new THREE.BoxGeometry(length,.055,.045),material);
          rail.rotation.y=angle;rail.position.set(x,room.height-.085,z);group.add(rail);materials.push(material);distance+=length;
        }
        const spill=new THREE.PointLight(0xffffff,2.4,Math.max(w,d)*1.5,1);
        spill.position.set(0,room.height-.28,0);group.add(spill);this.root.add(group);
        this.ceilingRails={group,materials,spill};
      }

      const backWall = new THREE.Mesh(new THREE.PlaneGeometry(room.width, room.height), wallMat.clone());
      backWall.position.set(0, room.height / 2, -room.depth / 2);
      this.root.add(backWall);
      const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(room.width, room.height), wallMat.clone());
      frontWall.position.set(0, room.height / 2, room.depth / 2);
      frontWall.rotation.y = Math.PI;
      this.root.add(frontWall);
      const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(room.depth, room.height), wallMat.clone());
      leftWall.position.set(-room.width / 2, room.height / 2, 0);
      leftWall.rotation.y = Math.PI / 2;
      this.root.add(leftWall);
      const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(room.depth, room.height), wallMat.clone());
      rightWall.position.set(room.width / 2, room.height / 2, 0);
      rightWall.rotation.y = -Math.PI / 2;
      this.root.add(rightWall);

      this.buildDoor(frontWall);
      this.buildCeilingLight();
      this.buildCoreFurniture();
      this.buildDecorations();
      this.buildWorldOperationsStations();
      this.root.traverse(node => {
        if (!node.isMesh || !node.material?.isMeshStandardMaterial || node.material.transparent) return;
        node.receiveShadow = true;
        if (!node.geometry.type.includes('Plane') && node !== ceiling) node.castShadow = true;
      });
      this.autoPath = [];
      this.autoTarget = null;
      this.player.x = clamp(this.player.x, -room.width / 2 + 0.8, room.width / 2 - 0.8);
      this.player.z = clamp(this.player.z, -room.depth / 2 + 1.0, room.depth / 2 - 0.8);
      if (heldViewState.computerHold) {
        this.computerHold = true;
        this.computerView = heldViewState.computerView || this.getDeskExitPose();
        this.computerTransition = heldViewState.computerTransition;
      }
      if (heldViewState.arcadeHold) {
        this.arcadeHold = true;
        this.arcadeView = heldViewState.arcadeView;
        this.arcadeTransition = heldViewState.arcadeTransition;
      }
      this.updateOverlay();
    }

    buildDoor() {
      const THREE = this.THREE;
      const group = new THREE.Group();
      const z = this.room.depth / 2 - 0.01;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.28, 2.22, 0.08), new THREE.MeshStandardMaterial({ color: 0x2b3138, roughness: 0.9 }));
      frame.position.set(0, 1.11, z);
      group.add(frame);
      const inset = new THREE.Mesh(new THREE.BoxGeometry(1.04, 1.98, 0.05), new THREE.MeshStandardMaterial({ color: 0x55606d, roughness: 0.86 }));
      inset.position.set(0, 1.03, z - 0.045);
      group.add(inset);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.03), new THREE.MeshStandardMaterial({ color: 0xd8dee7, metalness: 0.7, roughness: 0.24 }));
      handle.position.set(0.4, 1.02, z - 0.09);
      group.add(handle);
      this.root.add(group);
    }

    buildCeilingLight() {
      const THREE = this.THREE;
      const housing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.46), new THREE.MeshStandardMaterial({ color: 0xe8f3ff, emissive: 0x223d58, emissiveIntensity: 0.35 }));
      housing.position.set(0, this.room.height - 0.08, 0);
      this.root.add(housing);
      const glow = new THREE.PointLight(0xeef7ff, 1.25, 18, 2);
      glow.position.set(0, this.room.height - 0.28, 0);
      this.root.add(glow);
    }

    addPlacementObstacle(x, z, w, d, pad = 0, rotationY = 0, options = {}) {
      if (!this.placementObstacles) this.placementObstacles = [];
      const id = String(options.id || `fixture:${this.placementObstacles.length}`);
      this.placementObstacles.push({
        id,
        label: String(options.label || id.replace(/^fixture:/, '').replace(/^decor:/, '')),
        decorId: options.decorId || '',
        x: Number(x) || 0,
        z: Number(z) || 0,
        w: Math.max(0.04, Number(w) || 0.04),
        d: Math.max(0.04, Number(d) || 0.04),
        pad: Math.max(0, Number(pad) || 0),
        rotationY: Number(rotationY) || 0
      });
    }

    addObstacle(x, z, w, d, pad = 0.18, rotationY = 0, options = {}) {
      const halfWidth = Math.max(0.02, Number(w || 0) / 2);
      const halfDepth = Math.max(0.02, Number(d || 0) / 2);
      const c = Math.abs(Math.cos(Number(rotationY) || 0));
      const s = Math.abs(Math.sin(Number(rotationY) || 0));
      const extentX = (halfWidth + pad) * c + (halfDepth + pad) * s;
      const extentZ = (halfWidth + pad) * s + (halfDepth + pad) * c;
      this.obstacles.push({
        minX: x - extentX, maxX: x + extentX, minZ: z - extentZ, maxZ: z + extentZ,
        footprint: this.getFloorFootprint(x, z, w + pad * 2, d + pad * 2, rotationY)
      });
      if (options.placement !== false) this.addPlacementObstacle(x, z, w, d, pad, rotationY, options);
    }

    makeContactShadowTexture() {
      const THREE = this.THREE;
      const canvas = makeCanvas(256, 256);
      const ctx = canvas.getContext('2d');
      const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 112);
      grad.addColorStop(0, 'rgba(0,0,0,0.34)');
      grad.addColorStop(0.45, 'rgba(0,0,0,0.18)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
      return texture;
    }

    addContactShadow(x, z, w, d, opacity = 0.22) {
      const THREE = this.THREE;
      if (!this._contactShadowTexture) this._contactShadowTexture = this.makeContactShadowTexture();
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshBasicMaterial({ map: this._contactShadowTexture, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide })
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(x, 0.0115, z);
      this.root.add(shadow);
      return shadow;
    }

    getDeskFinishSpec() {
      return {
        default: { top: 0x8b6450, wood: 0x6f4f3c, modesty: 0x5d4336 },
        graphite: { top: 0x525860, wood: 0x343940, modesty: 0x2d3238 },
        ivory: { top: 0xe8e2d8, wood: 0xc8c0b4, modesty: 0xb1a99e },
        synthwave: { top: 0x6a4b80, wood: 0x402853, modesty: 0x352045 },
        emerald: { top: 0x4c7e72, wood: 0x2d5148, modesty: 0x25423b }
      }[this.state.deskFinish || 'default'] || { top: 0x8b6450, wood: 0x6f4f3c, modesty: 0x5d4336 };
    }

    getChairFinishSpec() {
      return {
        default: { seat: 0x30465b, back: 0x324b61, base: 0x243644 },
        charcoal: { seat: 0x43484e, back: 0x515860, base: 0x262b31 },
        ice: { seat: 0xbad7ea, back: 0x96bfd8, base: 0x5f7786 },
        magenta: { seat: 0xa4467a, back: 0xba5a90, base: 0x5a2544 },
        lime: { seat: 0x74b657, back: 0x89cb6d, base: 0x325329 }
      }[this.state.chairFinish || 'default'] || { seat: 0x30465b, back: 0x324b61, base: 0x243644 };
    }

    buildExpandedDeskFrame(frame, centerZ, deskY, deskH, deskSpec) {
      const THREE = this.THREE;
      const group = new THREE.Group();
      const topMat = new THREE.MeshStandardMaterial({ color: deskSpec.top, roughness: 0.74, metalness: 0.08 });
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x17212a, roughness: 0.48, metalness: 0.58 });
      const accentMat = new THREE.MeshStandardMaterial({ color: 0x63ddf5, emissive: 0x21627a, emissiveIntensity: 0.34, roughness: 0.30 });
      const addBox = (w, h, d, mat, x, y, z) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        return mesh;
      };
      addBox(frame.width, deskH, frame.depth, topMat, 0, deskY, centerZ).userData.supportSurface = true;
      const legX = Math.max(0.56, frame.width / 2 - 0.18);
      [-legX, legX].forEach(x => {
        addBox(0.12, deskY - 0.06, frame.depth - 0.12, frameMat, x, (deskY - 0.06) / 2, centerZ);
        addBox(0.24, 0.055, frame.depth - 0.02, frameMat, x, 0.035, centerZ);
      });
      addBox(Math.max(1.18, frame.width - 0.56), 0.026, 0.032, accentMat, 0, deskY + deskH / 2 + 0.012, centerZ - frame.depth / 2 + 0.045);
      if (frame.cableTray) {
        addBox(Math.max(1.24, frame.width * 0.58), 0.055, 0.18, frameMat, 0, 0.48, centerZ - frame.depth / 2 + 0.14);
        [-0.36, 0, 0.36].forEach(x => addBox(0.028, 0.10, 0.032, accentMat, x, 0.49, centerZ - frame.depth / 2 + 0.19));
      }
      if (frame.wing) {
        const wingX = frame.width / 2 - 0.16;
        const wingZ = centerZ + 0.24;
        addBox(0.86, deskH, 1.18, topMat, wingX, deskY, wingZ);
        addBox(0.12, deskY - 0.06, 1.02, frameMat, wingX + 0.25, (deskY - 0.06) / 2, wingZ);
        addBox(0.52, 0.34, 0.46, frameMat, wingX, 0.24, wingZ + 0.24);
      }
      this.root.add(group);
      return group;
    }

    getRobotDistance() {
      return this.floorBot && this.floorBot.mesh ? Math.hypot(this.player.x - this.floorBot.mesh.position.x, this.player.z - this.floorBot.mesh.position.z) : 999;
    }

    getBotPersonalityLines(kind = 'patrol') {
      const sets = {
        funny: {
          online: ['{name} is online and already pretending this was planned.', '{name} has booted with maximum wheel confidence.'],
          ready: ['{name} is ready for configuration. Please admire the firmware posture.', '{name} has opened the settings portal with dramatic efficiency.'],
          updated: ['{name} settings updated. The wheels feel emotionally refreshed.', '{name} has accepted the new settings and will now be impossible to humble.'],
          patrol: ['{name} is sweeping the perimeter.', '{name} reports uptime is acceptable.', '{name} is conducting a highly scientific patrol.', '{name} is definitely not joyriding.', '{name} is ninety percent diligence, ten percent wheel squeak.'],
          charge: ['{name} needs to charge before becoming decorative hardware.', '{name} is returning to dock for a tiny electric snack.'],
          resume: ['{name} is resuming patrol with freshly toasted batteries.', '{name} is back online and making it everyone’s problem.'],
          loop: ['{name} completed a patrol loop. Please clap internally.', '{name} has circled the suite and found the floor suspiciously floor-like.']
        },
        serious: {
          online: ['{name} is online. Systems nominal.', '{name} has initialized and is standing by.'],
          ready: ['{name} is ready for configuration.', '{name} is awaiting configuration input.'],
          updated: ['{name} settings updated.', '{name} configuration saved.'],
          patrol: ['{name} is conducting a routine security patrol.', '{name} confirms all sectors remain within tolerance.', '{name} is scanning the office perimeter.', '{name} reports no immediate anomalies.'],
          charge: ['{name} is returning to dock for charge preservation.', '{name} battery level requires docking.'],
          resume: ['{name} is resuming assigned duties.', '{name} patrol operations have resumed.'],
          loop: ['{name} completed a patrol loop.', '{name} perimeter route complete.']
        },
        sassy: {
          online: ['{name} is online. Try to keep up.', '{name} has arrived, which frankly improves the room.'],
          ready: ['{name} is ready for configuration. Bold of you to assume improvements are possible.', '{name} is listening. Make the settings worth the interruption.'],
          updated: ['{name} settings updated. Finally.', '{name} accepted the changes. We will see whether that was wise.'],
          patrol: ['{name} is cleaning up after everyone else, as usual.', '{name} sees your cable management and remains disappointed.', '{name} is patrolling because someone has to maintain standards.', '{name} is monitoring the room and silently taking notes.'],
          charge: ['{name} needs to charge because apparently this place runs on chaos.', '{name} is docking before the room drains every last electron.'],
          resume: ['{name} is back. Try not to break anything while {name} was gone.', '{name} has returned. Standards may resume.'],
          loop: ['{name} completed another loop. You’re welcome.', '{name} inspected the room again. The notes are not flattering.']
        },
        queen: {
          online: ['{name} is online. The suite may now proceed.', '{name} has entered the room. Adjust accordingly.'],
          ready: ['{name} is ready for configuration. Make it elegant.', '{name} grants you permission to adjust the settings.'],
          updated: ['{name} settings updated. Regal.', '{name} accepts the new configuration with grace.'],
          patrol: ['{name} is gliding through the suite like the icon {name} is.', '{name} has judged the uptime and found it acceptable.', '{name} patrols with presence and excellent lighting.', '{name} is maintaining order with royal precision.'],
          charge: ['{name} requires a brief charge intermission. Glamour is energy intensive.', '{name} is retiring to the dock for a power refresh.'],
          resume: ['{name} has returned. The room may continue admiring {name}.', '{name} resumes patrol. The standards remain high.'],
          loop: ['{name} completed a patrol loop with impeccable form.', '{name} has circled the realm. All may continue.']
        },
        sad: {
          online: ['{name} is online. Somehow.', '{name} has booted. The little light still works.'],
          ready: ['{name} is ready for configuration. Probably.', '{name} is here for settings. This is fine.'],
          updated: ['{name} settings updated. Maybe that helps.', '{name} saved the settings. A small victory.'],
          patrol: ['{name} is still patrolling. Somehow.', '{name} is rolling onward because stopping would be suspicious.', '{name} continues the route. Joy remains unavailable.', '{name} reports that the floor is still there.'],
          charge: ['{name} needs to charge. Life is a battery metaphor.', '{name} is returning to dock and thinking about outlets.'],
          resume: ['{name} is resuming patrol. Joy remains unavailable.', '{name} is back from the dock. We endure.'],
          loop: ['{name} has completed another loop. Hooray, probably.', '{name} finished the route. The room persists.']
        }
      };
      const profile = this.state.floorBotProfile || { personality: 'funny' };
      const personality = sets[profile.personality] ? profile.personality : 'funny';
      return sets[personality][kind] || sets[personality].patrol || sets.funny.patrol;
    }

    speakBotLine(line) {
      const profile = this.state.floorBotProfile || { name: 'Floor Bot', voicePitch: 1, voiceSpeed: 1, speechFrequency: 1, voiceId: '', voiceEnabled: true, personality: 'funny' };
      const tokenMatch = typeof line === 'string' ? line.match(/^__personality_([a-z0-9_-]+)__$/i) : null;
      const raw = tokenMatch ? this.getBotPersonalityLines(tokenMatch[1]) : line;
      const source = Array.isArray(raw) ? raw[Math.floor(Math.random() * raw.length)] : raw;
      const rendered = String(source || '').replace(/\{name\}/g, profile.name || 'Floor Bot');
      const now = performance.now();
      if (this.floorBot) { this.floorBot.speechText = rendered; this.floorBot.speechUntil = now + 3200; }
      this.botSpeechText = rendered;
      this.botSpeechUntil = now + 5000;
      if (!profile.voiceEnabled || !this.state.soundEnabled || !rendered) return;
      if (this._botSpeechCooldown && now < this._botSpeechCooldown) return;
      this._botSpeechCooldown = now + 6500;
      if (typeof window === 'undefined' || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
      const utterance = new window.SpeechSynthesisUtterance(rendered);
      utterance.pitch = clamp(Number(profile.voicePitch || 1), 0.2, 2.0);
      utterance.rate = clamp(Number(profile.voiceSpeed || 1), 0.25, 3.0);
      utterance.volume = 0.7;
      const voices = window.speechSynthesis.getVoices ? (window.speechSynthesis.getVoices() || []) : [];
      const selectedVoice = voices.find(voice => String(voice.voiceURI || voice.name || '') === String(profile.voiceId || ''));
      if (selectedVoice) {
        utterance.voice = selectedVoice;
        if (selectedVoice.lang) utterance.lang = selectedVoice.lang;
      }
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    }

    getFloorBotPatrolPoints() {
      const r = this.room;
      return [
        { x:  r.width / 2 - 1.60, z:  r.depth / 2 - 1.90 },
        { x:  r.width / 2 - 1.95, z:  0.95 },
        { x:  0.95,               z:  0.30 },
        { x:  0.00,               z: -0.35 },
        { x: -0.95,               z: -0.95 },
        { x: -r.width / 2 + 1.80, z: -0.35 },
        { x: -0.60,               z:  1.10 },
        { x:  r.width / 2 - 1.35, z:  0.35 }
      ];
    }

    buildArcadeModelMesh() {
      const THREE = this.THREE;
      const data = window.UptimeArcadeModelData;
      if (!data || !data.positions || !data.colors) return null;
      const geometry = new THREE.BufferGeometry();
      const positions = base64ToFloat32Array(data.positions);
      const colorBytes = base64ToUint8Array(data.colors);
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colorBytes, 3, true));
      geometry.computeVertexNormals();
      const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.78, metalness: 0.06 });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const bounds = new THREE.Box3().setFromObject(mesh);
      const size = bounds.getSize(new THREE.Vector3());
      const desiredHeight = 2.12;
      const scale = desiredHeight / Math.max(0.001, size.y);
      mesh.scale.setScalar(scale);
      const scaledBounds = new THREE.Box3().setFromObject(mesh);
      const center = scaledBounds.getCenter(new THREE.Vector3());
      mesh.position.x -= center.x;
      mesh.position.z -= center.z;
      mesh.position.y -= (scaledBounds.min.y + 0.015);
      mesh.rotation.y = Math.PI;
      // These bounds are the authored sloped CRT face in arcade_model_data.js.
      // Store the transformed result on the mesh so the live canvas uses the
      // same four corners as the cabinet instead of a hand-tuned rectangle.
      const crtFace = {
        minX: -2.4907479286193848,
        maxX: 2.4907479286193848,
        minY: 7.702969551086426,
        maxY: 12.556206703186035,
        bottomZ: 1.2374701499938965,
        topZ: 0.11435317993164062
      };
      const faceCenterY = (crtFace.minY + crtFace.maxY) / 2;
      const faceCenterZ = (crtFace.bottomZ + crtFace.topZ) / 2;
      mesh.userData.arcadeCrtFace = {
        x: -(((crtFace.minX + crtFace.maxX) / 2) * scale),
        y: (faceCenterY - bounds.min.y) * scale - 0.015,
        z: -(faceCenterZ - ((bounds.min.z + bounds.max.z) / 2)) * scale,
        width: (crtFace.maxX - crtFace.minX) * scale,
        height: Math.hypot(crtFace.maxY - crtFace.minY, crtFace.bottomZ - crtFace.topZ) * scale,
        tilt: Math.atan2(crtFace.bottomZ - crtFace.topZ, crtFace.maxY - crtFace.minY)
      };
      return mesh;
    }

    buildCoreFurniture() {
      const THREE = this.THREE;
      const room = this.room;
      const deskZ = -room.depth / 2 + 0.62;
      const deskY = 0.8;
      const deskFrame = this.getDeskFrameSpec();
      const deskW = deskFrame.width;
      const deskD = deskFrame.depth;
      const deskH = 0.08;
      const deskCenterZ = deskZ + deskFrame.centerZOffset;
      const deskSpec = this.getDeskFinishSpec();
      const chairSpec = this.getChairFinishSpec();
      this.deskLayout = { x: 0, z: deskCenterZ, width: deskW, depth: deskD, surfaceY: deskY + deskH / 2 };
      const raisingDesk = deskFrame.useUploadedModel ? this.createRaisingDeskModel(deskW, deskD, deskY + deskH / 2) : null;
      let deskModel;
      if (raisingDesk) {
        raisingDesk.position.set(0, 0, deskCenterZ);
        this.root.add(raisingDesk);
        deskModel = raisingDesk;
      } else {
        deskModel = this.buildExpandedDeskFrame(deskFrame, deskCenterZ, deskY, deskH, deskSpec);
      }
      deskModel.updateMatrixWorld(true);
      deskModel.traverse(mesh => {
        if (!mesh.userData.supportSurface) return;
        const topBounds = new THREE.Box3().setFromObject(mesh, true);
        this.deskLayout = {
          x: (topBounds.min.x + topBounds.max.x) / 2,
          z: (topBounds.min.z + topBounds.max.z) / 2,
          width: topBounds.max.x - topBounds.min.x,
          depth: topBounds.max.z - topBounds.min.z,
          surfaceY: topBounds.max.y
        };
      });
      this.addObstacle(0, deskCenterZ, deskW, deskD, 0.3, 0, { id: 'fixture:desk', label: 'desk' });
      this.computerInteractive = { position: { x: 0, z: deskCenterZ + deskD / 2 + 0.61 }, radius: 1.85, yaw: 0 };

      const uploadedChair = this.createUploadedChairModel(0.92, 0.92, 1.28);
      if (uploadedChair) {
        uploadedChair.position.set(0.1, 0, deskCenterZ + deskD / 2 + 0.56);
        this.root.add(uploadedChair);
      } else {
        const chair = new THREE.Group();
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 0.68), new THREE.MeshStandardMaterial({ color: chairSpec.seat, roughness: 0.88 }));
        seat.position.set(0.1, 0.46, deskCenterZ + deskD / 2 + 0.56);
        chair.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.12), new THREE.MeshStandardMaterial({ color: chairSpec.back, roughness: 0.88 }));
        back.position.set(0.1, 0.82, deskCenterZ + deskD / 2 + 0.86);
        chair.add(back);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.42, 12), new THREE.MeshStandardMaterial({ color: 0x1f2e3a, metalness: 0.35, roughness: 0.55 }));
        stem.position.set(0.1, 0.2, deskCenterZ + deskD / 2 + 0.56);
        chair.add(stem);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.06, 0.08, 16), new THREE.MeshStandardMaterial({ color: chairSpec.base, roughness: 0.8 }));
        base.position.set(0.1, 0.04, deskCenterZ + deskD / 2 + 0.56);
        chair.add(base);
        this.root.add(chair);
      }
      this.addObstacle(0.1, deskCenterZ + deskD / 2 + 0.56, 0.92, 0.92, 0.08, 0, { id: 'fixture:desk-chair', label: 'desk chair' });

      const rackCount = this.state.tier >= 3 ? 2 : 1;
      const leftRackX = -room.width / 2 + 0.72;
      const rackGap = this.state.tier >= 3 ? 1.08 : 1.0;
      const rackZ = deskZ + 0.28;
      this.layout = this.layout || {};
      this.layout.rackXs = [];
      for (let i = 0; i < rackCount; i += 1) {
        const rackW = i === 0 ? (this.state.tier >= 2 ? 1.04 : 0.88) : 0.58;
        const rackH = i === 0 ? (this.state.tier >= 2 ? 2.45 : 2.08) : 1.58;
        const rackD = i === 0 ? 0.86 : 0.52;
        const rackX = leftRackX + i * rackGap;
        this.layout.rackXs.push(rackX);
        const uploadedRack = this.createServerRackModel(rackW, rackH, rackD);
        if (uploadedRack) {
          uploadedRack.position.set(rackX, 0, rackZ);
          this.root.add(uploadedRack);
        } else {
          const body = new THREE.Mesh(new THREE.BoxGeometry(rackW, rackH, rackD), new THREE.MeshStandardMaterial({ color: 0x202830, roughness: 0.84 }));
          body.position.set(rackX, rackH / 2, rackZ);
          body.castShadow = true;
          this.root.add(body);
          const bays = i === 0 ? (this.state.tier >= 3 ? 7 : 5) : 4;
          for (let row = 0; row < bays; row += 1) {
            const front = new THREE.Mesh(new THREE.BoxGeometry(rackW * 0.78, 0.14, 0.02), new THREE.MeshStandardMaterial({ color: 0x11161d, emissive: 0x021314, emissiveIntensity: 0.2 }));
            front.position.set(rackX, 0.36 + row * (rackH > 2.2 ? 0.28 : 0.24), rackZ + rackD / 2 + 0.02);
            this.root.add(front);
            const colors = [0x6ef4a1, 0x58d8ff, 0xff7f7f];
            for (let led = 0; led < 3; led += 1) {
              const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, 0.02), new THREE.MeshStandardMaterial({ color: colors[(row + led) % colors.length], emissive: colors[(row + led) % colors.length], emissiveIntensity: 0.75 }));
              bulb.position.set(rackX - 0.16 + led * 0.16, front.position.y, front.position.z + 0.02);
              bulb.userData.blink = 0.9 + Math.random() * 2.2;
              bulb.userData.blinkBase = 0.03;
              bulb.userData.blinkRange = 2.0;
              bulb.userData.blinkPower = 3.4;
              this.root.add(bulb);
            }
          }
        }
        this.addObstacle(rackX, rackZ, rackW, rackD, 0.2, 0, { id: `fixture:server-rack-${i}`, label: 'server rack' });
      }

      const primaryRackX = this.layout.rackXs[0] || leftRackX;
      this.serverRackAudioAnchor = {
        x: primaryRackX,
        y: this.state.tier >= 2 ? 1.42 : 1.18,
        z: rackZ + 0.48
      };
      this.updateServerAmbiencePosition();

      const storage = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.56, 0.78), new THREE.MeshStandardMaterial({ color: 0x465365, roughness: 0.88 }));
      const storageX = room.width / 2 - 1.72;
      const storageZ = deskZ + 0.22;
      storage.position.set(storageX, 0.78, storageZ);
      storage.castShadow = true;
      storage.receiveShadow = true;
      this.root.add(storage);
      this.addContactShadow(storageX, storageZ + 0.02, 1.02, 0.94, 0.18);
      this.addObstacle(storageX, storageZ, 0.82, 0.78, 0.16, 0, { id: 'fixture:storage-cabinet', label: 'storage cabinet' });
      const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.74, 1.36, 0.03), new THREE.MeshStandardMaterial({ color: 0x59697d, roughness: 0.82 }));
      doorFrame.castShadow = true;
      doorFrame.receiveShadow = true;
      doorFrame.position.set(storageX, 0.84, storageZ + 0.41);
      this.root.add(doorFrame);
      // Keep the pulls close to the door face. The earlier z offset placed them
      // far enough forward that they read as two disconnected floating bars.
      const doorSeam = new THREE.Mesh(new THREE.BoxGeometry(0.014, 1.22, 0.016), new THREE.MeshStandardMaterial({ color: 0x364250, roughness: 0.72 }));
      doorSeam.position.set(storageX, 0.82, storageZ + 0.428);
      this.root.add(doorSeam);
      const handleL = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.24, 0.052), new THREE.MeshStandardMaterial({ color: 0xdbe4ee, metalness: 0.7, roughness: 0.22 }));
      handleL.castShadow = true;
      handleL.position.set(storageX - 0.072, 0.77, storageZ + 0.454);
      const handleR = handleL.clone();
      handleR.position.x = storageX + 0.07;
      this.root.add(handleL);
      this.root.add(handleR);
      this.visualQATargets.storageCabinet = { x: storageX, y: 0.82, z: storageZ + 0.454 };

      this.buildMonitorCluster(deskZ);
      this.buildDeskDefaults(deskZ);
      this.buildArcadeCabinet();
      this.buildBotDock();
    }

    buildMonitorCluster(deskZ) {
      const THREE = this.THREE;
      const tiers = [
        { cols: 2, rows: 1, scale: 0.6 },
        { cols: 3, rows: 1, scale: 0.56 },
        { cols: 2, rows: 2, scale: 0.62 },
        { cols: 3, rows: 2, scale: 0.58 }
      ];
      const spec = this.state.tier >= 3 ? tiers[3] : this.state.tier >= 2 ? tiers[2] : this.state.tier >= 1 ? tiers[1] : tiers[0];
      const totalWidth = spec.cols * spec.scale + (spec.cols - 1) * 0.12;
      const startX = -totalWidth / 2 + spec.scale / 2 + 0.12;
      const baseY = 1.06;
      const baseZ = deskZ - 0.1;
      const clusterCenterX = startX + (spec.cols - 1) * (spec.scale + 0.12) / 2;
      const mount = new THREE.Group();
      const mountMat = new THREE.MeshStandardMaterial({ color: 0x26333d, metalness: 0.62, roughness: 0.42 });
      const deskSurfaceY = 0.852;
      // Keep the mounting rail immediately behind the monitor shells. The previous
      // deeper rail read as a detached bar from the office camera.
      const mountZ = baseZ - 0.14;
      const monitorBackZ = baseZ - 0.074;
      const monitorHeight = spec.scale * 0.68;
      const topMonitorY = baseY + (spec.rows - 1) * 0.54;
      const mastHeight = Math.max(0.44, topMonitorY + monitorHeight / 2 + 0.12 - deskSurfaceY);
      const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.032, 0.18), mountMat);
      basePlate.position.set(clusterCenterX, deskSurfaceY + 0.016, mountZ);
      mount.add(basePlate);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, mastHeight, 12), mountMat);
      mast.position.set(clusterCenterX, deskSurfaceY + mastHeight / 2, mountZ);
      mast.castShadow = true;
      mount.add(mast);
      const addMountBox = (width, height, depth, x, y, z) => {
        const part = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mountMat);
        part.castShadow = true;
        mount.add(part);
        part.position.set(x, y, z);
        return part;
      };
      for (let row = 0; row < spec.rows; row += 1) {
        const y = baseY + row * 0.54;
        addMountBox(Math.max(0.22, totalWidth - 0.06), 0.035, 0.038, clusterCenterX, y, mountZ);
        for (let col = 0; col < spec.cols; col += 1) {
          const x = startX + col * (spec.scale + 0.12);
          addMountBox(0.052, 0.052, Math.abs(monitorBackZ - mountZ), x, y, (monitorBackZ + mountZ) / 2);
          addMountBox(Math.min(0.19, spec.scale * 0.34), Math.min(0.16, monitorHeight * 0.42), 0.022, x, y, monitorBackZ);
        }
      }
      this.root.add(mount);
      this.visualQATargets.deskMount = {
        x: clusterCenterX,
        y: baseY + (spec.rows - 1) * 0.27,
        z: monitorBackZ
      };
      let idx = 0;
      const palette = [0x6ef4a1, 0x58d8ff, 0xffcf7a, 0xc1a2ff, 0xff9bd4, 0x9ff2a2];
      for (let row = 0; row < spec.rows; row += 1) {
        for (let col = 0; col < spec.cols; col += 1) {
          const x = startX + col * (spec.scale + 0.12);
          const y = baseY + row * 0.54;
          const bodyWidth = spec.scale;
          const bodyHeight = spec.scale * 0.68;
          const monitorShell = this.createDeskMonitorModelShell(bodyWidth, bodyHeight, 0.105);
          const usingUploadedShell = !!monitorShell;
          if (usingUploadedShell) {
            monitorShell.position.set(x, y, baseZ - 0.01);
            monitorShell.userData.interactionTarget = 'computer';
            monitorShell.userData.isUploadedMonitorShell = true;
            this.root.add(monitorShell);
          } else {
            const monitor = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth, bodyHeight, 0.06), new THREE.MeshStandardMaterial({ color: 0x0f141c, roughness: 0.52 }));
            monitor.position.set(x, y, baseZ);
            monitor.userData.interactionTarget = 'computer';
            monitor.castShadow = true;
            monitor.receiveShadow = true;
            this.root.add(monitor);
          }
          const canvas = makeCanvas(256, 160);
          const ctx = canvas.getContext('2d');
          const tex = new THREE.CanvasTexture(canvas);
          tex.colorSpace = THREE.SRGBColorSpace || tex.colorSpace;
          const color = palette[idx % palette.length];
          const aperture = monitorShell?.userData.screenAperture;
          const screenWidth = aperture?.width ?? spec.scale * 0.86;
          const screenHeight = aperture?.height ?? screenWidth / 1.6;
          const screen = new THREE.Mesh(new THREE.PlaneGeometry(screenWidth, screenHeight), new THREE.MeshStandardMaterial({ map: tex, emissive: color, emissiveIntensity: 0.24, side: THREE.DoubleSide }));
          screen.userData.interactionTarget = 'computer';
          if (aperture) {
            screen.position.copy(monitorShell.position).add(aperture.center);
            screen.position.z += .0008;
          } else {
            screen.position.set(x, y, baseZ + .031);
          }
          this.root.add(screen);
          this.dynamicDisplays.push({ type: 'monitor', row, canvas, ctx, texture: tex, seed: Math.random() * 1000, screen, color, index: idx, nextFrameAt: 0, interval: 0.12, mode: idx % 6 });
          idx += 1;
        }
      }
    }

    buildDeskDefaults(deskZ) {
      const THREE = this.THREE;
      const deskSurfaceY = this.getDeskSupportSurface('desk')?.y || 0.855;
      const keyboardBaseY = deskSurfaceY + this.getDeskHardwareLift('keyboard');
      const mouseBaseY = deskSurfaceY + this.getDeskHardwareLift('mouse');
      const keyboard = this.createKeyboardModel(0.84, 0.24, 0.055);
      if (keyboard) {
        // The embedded keyboard mesh is normalized with its lowest vertex at y=0.
        // A desk mat receives it slightly, rather than lifting the whole setup above the desk.
        keyboard.position.set(DESK_KEYBOARD_X, keyboardBaseY, deskZ + 0.18);
        this.root.add(keyboard);
      } else {
        const fallbackKeyboard = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.03, 0.24), new THREE.MeshStandardMaterial({ color: 0x1b2127, roughness: 0.7 }));
        fallbackKeyboard.position.set(DESK_KEYBOARD_X, keyboardBaseY + 0.015, deskZ + 0.18);
        this.root.add(fallbackKeyboard);
      }
      const mouse = this.createMouseModel(0.11, 0.16, 0.055);
      if (mouse) {
        // The mouse uses the same shallow mat inset as the keyboard.
        mouse.position.set(0.76, mouseBaseY, deskZ + 0.14);
        this.root.add(mouse);
      } else {
        const fallbackMouse = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.16), new THREE.MeshStandardMaterial({ color: 0x20252a, roughness: 0.7 }));
        fallbackMouse.position.set(0.76, mouseBaseY + 0.0175, deskZ + 0.14);
        this.root.add(fallbackMouse);
      }
    }

    buildArcadeCabinet() {
      const THREE = this.THREE;
      const room = this.room;
      const holder = new THREE.Group();
      holder.userData.interactionTarget = 'arcade';
      this.root.add(holder);
      const obstacleIndex = this.obstacles.length;
      const placementObstacleIndex = this.placementObstacles.length;

      const width = 0.96;
      const depth = 1.04;
      const centerX = -room.width / 2 + 1.08;
      const centerZ = room.depth / 2 - 0.88;
      holder.position.set(centerX, 0, centerZ);

      let cabinet = this.buildArcadeModelMesh();
      const usingUploadedCabinet = !!cabinet;
      if (!cabinet) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.74, 1.85, 0.72), new THREE.MeshStandardMaterial({ color: 0x1a222d, roughness: 0.9 }));
        body.position.set(0, 0.92, 0.03);
        body.castShadow = true;
        body.receiveShadow = true;
        holder.add(body);
        this.buildArchivePlate(holder,'arcadeMarquee',0.70,0.16,1.75,-0.335);
        cabinet = null;
      } else {
        holder.add(cabinet);
      }

      if (cabinet) {
        // Authored coordinates: the lightbox fills the header between the side cheeks.
        const header = new THREE.Group();
        header.position.set(0,13.90,2.52);
        header.rotation.y = Math.PI;
        cabinet.add(header);
        this.buildArchivePlate(header,'arcadeMarquee',6.50,1.46,0,0);
      }
      const screenPose = this.buildArcadeScreenDisplay(holder, cabinet);
      this.visualQATargets.arcade = {
        x: centerX + screenPose.x,
        y: screenPose.y,
        z: centerZ + screenPose.z
      };
      this.arcadeAnchor = { x: centerX + screenPose.x, z: centerZ + screenPose.z - 0.68, yaw: Math.PI };
      this.screenInteractive = {
        position: { x: centerX + screenPose.x, y: screenPose.y, z: centerZ + screenPose.z },
        width: screenPose.width,
        height: screenPose.height,
        radius: 1.55,
        yaw: Math.PI
      };
      this.obstacles.length = obstacleIndex;
      this.placementObstacles.length = placementObstacleIndex;
      this.addObstacle(centerX, centerZ + 0.02, 1.08, 1.18, 0.18, 0, { id: 'fixture:arcade-cabinet', label: 'arcade cabinet' });
      this.addContactShadow(centerX, centerZ + 0.02, 0.92, 0.70, 0.20);
    }

    buildArchivePlate(parent, type, width, height, y, z) {
      const T = this.THREE;
      const trim = new T.Mesh(new T.BoxGeometry(width, height, 0.042),
        new T.MeshStandardMaterial({ color: type === 'arcadeMarquee' ? 0x355863 : 0x937343, metalness: 0.48, roughness: 0.39 }));
      trim.position.set(0, y, z);
      parent.add(trim);
      const canvas = makeCanvas(768, type === 'arcadeMarquee' ? 208 : 312);
      const texture = new T.CanvasTexture(canvas);
      texture.colorSpace = T.SRGBColorSpace;
      const face = new T.Mesh(new T.PlaneGeometry(width - 0.014, height - 0.014), new T.MeshBasicMaterial({ map: texture }));
      face.rotation.y = Math.PI;
      face.position.z = -0.022;
      trim.add(face);
      const display = { type, canvas, texture, ctx: canvas.getContext('2d'), interval: 0.8 };
      this.dynamicDisplays.push(display);
      this.drawArchivePlate(display);
    }

    drawArchivePlate(display) {
      const app = window.UptimeEmpire;
      const records = app?.state?.arcadeRecords || {};
      const debt = app?.getDebtStatus?.() || this.operationsData?.debt || {};
      const arcade = display.type === 'arcadeMarquee';
      const key = JSON.stringify(arcade ? records : [debt.paid, debt.total, debt.complete]);
      if (display.drawnKey === key) return;
      display.drawnKey = key;
      const { ctx, canvas, texture } = display;
      const w = canvas.width, h = canvas.height;
      ctx.fillStyle = arcade ? '#10262f' : '#f0e6c9'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = arcade ? '#86c8c0' : '#79593a'; ctx.lineWidth = 3;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = arcade ? '#fce5a7' : '#382e25';
      if (!arcade) { ctx.font='bold 40px Georgia';ctx.fillText('Launch Promissory Note',30,59); }
      if (arcade) {
        ctx.fillStyle='#141326';ctx.fillRect(0,0,w,h);
        for(let i=0;i<5;i++){
          ctx.fillStyle=['#ef6385','#fcaa63','#f6cf73','#78e3cf','#549ea8'][i];
          for(const side of [-1,1]){ctx.save();ctx.translate(side<0?0:w,0);ctx.scale(-side,1);ctx.beginPath();ctx.moveTo(0,16+i*14);ctx.lineTo(74-i*5,16+i*14);ctx.lineTo(110-i*5,4+i*14);ctx.lineTo(124-i*5,4+i*14);ctx.lineTo(78-i*5,23+i*14);ctx.lineTo(0,23+i*14);ctx.fill();ctx.restore();}
        }
        ctx.save();ctx.textAlign='center';ctx.font='italic 900 65px monospace';
        ctx.fillStyle='#b44371';ctx.fillText('UPTIME ARCADE',w/2-3,74);
        ctx.fillStyle='#ffe49a';ctx.fillText('UPTIME ARCADE',w/2,69);ctx.restore();
        const games = [['bombmopper','BM'],['stackOverflow','SO'],['circuitBreaker','CB'],['ctrlAltDefeat','CAD'],['mortalKonfig','MK']];
        games.forEach(([id, badge], i) => {
          const x = 30 + i * 145, clear = !!records.clears?.[id];
          ctx.fillStyle = clear ? '#efbf63' : '#37515b'; ctx.fillRect(x, 83, 128, 54);
          ctx.fillStyle = clear ? '#1b2022' : '#c5d3d4'; ctx.font = 'bold 32px monospace';
          ctx.fillText(clear ? badge + ' *' : badge, x + 10, 121);
          ctx.fillStyle = '#e2f3eb'; ctx.font = 'bold 22px monospace';
          ctx.fillText('HI ' + (records.scores?.[id] || 0), x, 175, 134);
        });
      } else {
        const pct = clamp((debt.paid || 0) / (debt.total || 1), 0, 1);
        ctx.font = '24px monospace'; ctx.fillText('OFFICE ARCHIVE  /  ORIGINAL ISSUE 001', 32, 110);
        ctx.fillStyle = '#b4a887'; ctx.fillRect(32, 148, w - 64, 16);
        ctx.fillStyle = '#49775d'; ctx.fillRect(32, 148, (w - 64) * pct, 16);
        ctx.font = 'bold 38px Georgia'; ctx.fillText(debt.complete || pct === 1 ? 'PAID IN FULL' : Math.floor(pct * 100) + '% repaid', 32, 224);
        const stamp = app?.state?.campaignGoals?.['debt-free'];
        const date = typeof stamp === 'number' && stamp > 1 ? new Date(stamp).toLocaleDateString() : '';
        ctx.font = '22px monospace'; ctx.fillText((debt.paid || 0).toLocaleString() + ' CC received' + (date ? '  /  ' + date : ''), 32, 270);
        if (h >= 400) {
          ctx.fillStyle = '#382e25';
          ctx.font = 'bold 28px monospace';
          ctx.fillText('FOUNDER OFFICE', 32, h - 60);
        }
      }
      texture.needsUpdate = true;
    }

    buildArcadeScreenDisplay(holder, cabinet) {
      const THREE = this.THREE;
      const usingUploadedCabinet = !!cabinet;
      const crtFace = cabinet?.userData?.arcadeCrtFace;
      // The uploaded shell exposes its CRT as a tilted quadrilateral. The face
      // data is measured while normalizing the mesh, so this canvas matches its
      // white display area exactly without escaping through either cabinet side.
      const pose = crtFace
        ? Object.assign({}, crtFace)
        : { x: 0, y: 1.34, z: -0.348, width: 0.56, height: 0.42 };
      const displayAssembly = new THREE.Group();
      displayAssembly.position.set(pose.x, pose.y, pose.z);
      if (crtFace) displayAssembly.rotation.x = pose.tilt;
      holder.add(displayAssembly);
      const canvas = makeCanvas(512, 384);
      const ctx = canvas.getContext('2d');
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
      const screenMat = new THREE.MeshBasicMaterial({
        map: texture,
        toneMapped: false,
        side: THREE.FrontSide
      });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(pose.width, pose.height), screenMat);
      // The physical screen faces the room's negative-Z arcade approach. Without
      // this rotation, the front camera sees the texture through its mirrored back.
      screen.rotation.y = Math.PI;
      // Lift it a hair toward the player to prevent z-fighting with the authored
      // white CRT plane while leaving its visible edges coincident with that face.
      if (crtFace) screen.position.z = -0.002;
      screen.renderOrder = 10;
      displayAssembly.add(screen);

      // The uploaded cabinet already contains a molded CRT bezel. Add our own
      // only for the fallback cabinet so the live canvas reaches the four inner
      // corners of the authored screen rather than creating a second frame.
      if (!usingUploadedCabinet) {
        const bezelMat = new THREE.MeshStandardMaterial({ color: 0x101b2a, metalness: 0.58, roughness: 0.33 });
        const bezelZ = -0.014;
        const bezelParts = [
          [pose.width + 0.065, 0.032, 0, pose.height / 2 + 0.016],
          [pose.width + 0.065, 0.032, 0, -pose.height / 2 - 0.016],
          [0.032, pose.height + 0.065, -pose.width / 2 - 0.016, 0],
          [0.032, pose.height + 0.065, pose.width / 2 + 0.016, 0]
        ];
        bezelParts.forEach(([width, height, offsetX, offsetY]) => {
          const part = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.026), bezelMat);
          part.position.set(offsetX, offsetY, bezelZ);
          displayAssembly.add(part);
        });
      }

      this.arcadeDisplay = { type: 'arcade', canvas, ctx, texture, screen, assembly: displayAssembly, nextFrameAt: 0, interval: 0.066 };
      this.dynamicDisplays.push(this.arcadeDisplay);
      return pose;
    }

    setArcadeScreenState(nextState = {}) {
      this.arcadeScreenState = Object.assign({ mode: 'attract', title: 'UPTIME ARCADE' }, nextState || {});
      if (this.arcadeDisplay) this.arcadeDisplay.nextFrameAt = 0;
    }

    setArcadeScreenRenderer(renderer = null) {
      this.arcadeScreenRenderer = typeof renderer === 'function' ? renderer : null;
      if (this.arcadeDisplay) this.arcadeDisplay.nextFrameAt = 0;
    }

    getArcadeScreenPointer(event) {
      if (!this.arcadeDisplay?.screen || !this.camera || !this.canvas || !this.THREE) return null;
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      if (!this._arcadeRaycaster) this._arcadeRaycaster = new this.THREE.Raycaster();
      const ndc = new this.THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      this._arcadeRaycaster.setFromCamera(ndc, this.camera);
      const hit = this._arcadeRaycaster.intersectObject(this.arcadeDisplay.screen, false)[0];
      if (!hit?.uv) return null;
      // The screen mesh is rotated to face the player, but its UVs already map
      // left-to-right in the visible CRT image. Do not mirror tap coordinates.
      return { x: hit.uv.x, y: 1 - hit.uv.y };
    }

    setVisualQACamera(viewName = 'arcade-front') {
      const views = {
        'arcade-front': { target: 'arcade', offset: { x: 0, y: 0.08, z: -1.52 } },
        'arcade-quarter': { target: 'arcade', offset: { x: 1.34, y: 0.16, z: -1.08 } },
        'desk-mount': { target: 'deskMount', offset: { x: 1.52, y: 0.2, z: 1.34 } },
        'storage-cabinet': { target: 'storageCabinet', offset: { x: 1.1, y: 0.16, z: 1.3 } },
        'furniture': { target: 'furniture', offset: { x: 1.72, y: 0.68, z: 1.34 } },
        'sidecar-table': { target: 'sidecarTable', offset: { x: 1.24, y: 0.66, z: 1.08 } },
        'lighting': { target: 'lighting', offset: { x: -2.10, y: 0.84, z: 2.10 } }
      };
      const view = views[viewName] || views['arcade-front'];
      const target = this.visualQATargets?.[view.target];
      if (!target) return null;

      const x = target.x + view.offset.x;
      const y = target.y + view.offset.y;
      const z = target.z + view.offset.z;
      const horizontalDistance = Math.max(0.001, Math.hypot(target.x - x, target.z - z));
      this.pointerLocked = false;
      this.arcadeHold = false;
      this.computerHold = false;
      this.arcadeTransition = null;
      this.computerTransition = null;
      this.player.x = x;
      this.player.y = y;
      this.player.z = z;
      this.player.yaw = Math.atan2(x - target.x, z - target.z);
      this.player.pitch = clamp(Math.atan2(target.y - y, horizontalDistance), -0.65, 0.5);
      this.player.bob = 0;
      if (this.camera) {
        this.camera.position.set(x, y, z);
        this.camera.rotation.set(this.player.pitch, this.player.yaw, 0, 'YXZ');
      }
      this.updateOverlay('visual QA');
      return { view: viewName, target: view.target, x, y, z, yaw: this.player.yaw, pitch: this.player.pitch };
    }

    buildBotDock() {
      if (!this.state.decorations.includes('floor-bot')) return;
      const placement = this.getFloorBotDockPlacement();
      const dockWorld = this.decorPlacementToWorld('floor', placement);
      const x = dockWorld.x;
      const z = dockWorld.z;
      const rotationY = Number.isFinite(Number(dockWorld.rotationY)) ? Number(dockWorld.rotationY) : 0;
      const dock = this.createPlacedPropDecoration('floor-bot', 'floor', placement, { selectable: false });
      this.registerSelectableDecor(dock, { id: 'floor-bot', zone: 'floor', placement: Object.assign({}, placement) });

      const patrolPoints = this.getFloorBotPatrolPoints().filter(point => !this.collides(point.x, point.z));
      const startPoint = { x, z: z + Math.cos(rotationY) * 0.12 };
      this.floorBot.active = true;
      this.floorBot.homeX = startPoint.x;
      this.floorBot.homeZ = startPoint.z;
      this.floorBot.x = startPoint.x;
      this.floorBot.z = startPoint.z;
      this.floorBot.targetX = patrolPoints[0] ? patrolPoints[0].x : startPoint.x;
      this.floorBot.targetZ = patrolPoints[0] ? patrolPoints[0].z : startPoint.z;
      this.floorBot.patrolPoints = patrolPoints;
      this.floorBot.state = 'charging';
      this.floorBot.timer = 0;
      this.floorBot.routeIndex = 0;
      this.floorBot.loopCount = 0;
      this.floorBot.chatterAt = 0;
      this.floorBot.speechUntil = 0;
      this.floorBot.speechText = '';
      this.floorBot.dwellUntil = performance.now() + 600;
      this.floorBot.lastLineAt = this.floorBot.lastLineAt || 0;
      this.floorBot.speed = 0.78;
      this.floorBot.patrolStartedAt = 0;
      this.floorBot.chargeUntil = performance.now() + 60000;
      this.floorBot.hasAnnouncedResume = false;
    }

    getWallPlacedDecorSpec(id) {
      const specs = {
        'neon-sign': { w: 1.52, h: 0.38, lines: ['UPTIME'], bg: '#130918', border: '#ff79d8', colors: ['#ff79d8'], emissive: 0xff5dce, glow: 'rgba(255,121,216,0.85)' },
        'plant-wall': { w: 1.10, h: 1.14, plant: true, bg: '#24523d', border: '#5fcf82', colors: ['#caffd4'] },
        'wall-monitor': { w: 1.42, h: 0.86, monitor: true, bg: '#071019', border: '#68dfff', colors: ['#9fe8ff', '#79ffc6'] },
        'framed-cert': { w: 0.92, h: 1.08, lines: ['UPTIME', 'CERTIFIED'], bg: '#f7f3e7', border: '#d9b17a', colors: ['#3a2f21', '#6b5538'] },
        'server-poster': { w: 1.02, h: 1.24, lines: ['RETRO', 'SERVER'], bg: '#10151d', border: '#85d8ff', colors: ['#85d8ff', '#ff9edc'] },
        'moon-window': { w: 1.00, h: 1.00, moon: true, bg: '#0d1320', border: '#9ec4ff', colors: ['#f4efdf'] },
        'uplink-map': { w: 1.22, h: 0.70, lines: ['UPLINK MAP', 'metro east north'], bg: '#081016', border: '#7ceaff', colors: ['#7ceaff', '#99ffd9'] },
        'award-shelf': { w: 1.04, h: 0.46, shelf: true, bg: '#20180f', border: '#d7bd6a', colors: ['#ffe6a0'] },
        'maintenance-clock': { w: 0.62, h: 0.62, clock: true, bg: '#f7f7f1', border: '#26313a', colors: ['#26313a'] },
        'fiber-art': { w: 0.96, h: 1.08, lines: ['FIBER', 'ART'], bg: '#151420', border: '#ff89df', colors: ['#ff89df', '#7ceaff'] },
        'incident-board': { w: 1.02, h: 0.92, lines: ['INCIDENT', 'BOARD'], bg: '#2a1014', border: '#ff7f7f', colors: ['#ffb6b6', '#ffd5d5'] },
        'snack-shelf': { w: 1.04, h: 0.46, shelf: true, bg: '#20180f', border: '#d7bd6a', colors: ['#ffe6a0'] },
        'ops-beacon': { w: 0.54, h: 0.70, beacon: true, bg: '#111923', border: '#69e4ff', colors: ['#b9f4ff'] },
        'runbook-board': { w: 1.14, h: 0.78, runbook: true, bg: '#1e2a31', border: '#d4d9cf', colors: ['#e9f0e5'] }
      };
      return specs[id] || { w: 0.9, h: 0.6, lines: [String(id || 'DECOR').toUpperCase()], bg: '#101820', border: '#7ceaff', colors: ['#7ceaff'] };
    }

    createPlacedWallDecoration(id, placement, opts = {}) {
      const THREE = this.THREE;
      const spec = this.getWallPlacedDecorSpec(id);
      const pos = this.wallPlacementToWorld(placement);
      const group = new THREE.Group();
      const ghostOffset = opts.ghost ? 0.018 : 0;
      group.position.set(
        pos.x + (pos.face === 'left' ? ghostOffset : pos.face === 'right' ? -ghostOffset : 0),
        pos.y,
        pos.z + (pos.face === 'back' ? ghostOffset : pos.face === 'front' ? -ghostOffset : 0)
      );
      group.rotation.y = pos.rotationY || 0;
      group.userData.wallDecorId = id;
      group.userData.wallFace = pos.face || 'back';
      const makeMat = settings => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.72, metalness: 0.02, side: THREE.DoubleSide }, settings));
      const wallArtwork = kind => {
        const canvas = makeCanvas(768, 512);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = spec.bg; ctx.fillRect(0, 0, 768, 512);
        ctx.strokeStyle = spec.border; ctx.lineWidth = 8; ctx.strokeRect(16, 16, 736, 480);
        ctx.textAlign = 'left'; ctx.font = 'bold 36px sans-serif'; ctx.fillStyle = spec.colors[0];
        if (kind === 'uplink-map') {
          ctx.fillText('UPLINK / NETWORK MAP', 42, 65);
          ctx.strokeStyle = '#203c47'; ctx.lineWidth = 2;
          for (let x = 48; x < 740; x += 48) { ctx.beginPath(); ctx.moveTo(x, 90); ctx.lineTo(x, 466); ctx.stroke(); }
          for (let y = 100; y < 470; y += 48) { ctx.beginPath(); ctx.moveTo(38, y); ctx.lineTo(730, y); ctx.stroke(); }
          const nodes = [[95, 330, 'WEST'], [245, 195, 'CORE'], [385, 305, 'METRO'], [545, 170, 'NORTH'], [663, 340, 'EAST']];
          ctx.strokeStyle = '#67d9ce'; ctx.lineWidth = 7; ctx.beginPath();
          nodes.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
          nodes.forEach(([x, y, label]) => { ctx.fillStyle = '#07191e'; ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#9bffe0'; ctx.lineWidth = 5; ctx.stroke(); ctx.fillStyle = '#c4f8ed'; ctx.font = 'bold 18px sans-serif'; ctx.fillText(label, x - 24, y + 43); });
        } else if (kind === 'incident-board') {
          ctx.fillText('INCIDENT / RESPONSE', 42, 62);
          ctx.font = 'bold 20px sans-serif';
          ['TRIAGE', 'INVESTIGATING', 'RESOLVED'].forEach((label, i) => { const x = 38 + i * 235; ctx.fillStyle = '#622c32'; ctx.fillRect(x, 86, 220, 35); ctx.fillStyle = '#ffe0cf'; ctx.fillText(label, x + 12, 110); });
          [[52, 145, '#ffcf83', 'ALERT 042'], [52, 260, '#ffa4a3', 'LATENCY'], [287, 145, '#9bddec', 'CHECK LOGS'], [522, 145, '#b8e5a8', 'RESTORED']].forEach(([x, y, color, title]) => { ctx.fillStyle = color; ctx.fillRect(x, y, 185, 90); ctx.fillStyle = '#29333b'; ctx.font = 'bold 17px sans-serif'; ctx.fillText(title, x + 12, y + 27); ctx.fillRect(x + 12, y + 42, 135, 4); ctx.fillRect(x + 12, y + 57, 105, 4); });
        } else {
          ctx.fillText('FIBER / SIGNAL STUDY', 42, 62);
          for (let i = 0; i < 14; i += 1) { ctx.strokeStyle = ['#ff89df', '#7ceaff', '#f3c76d'][i % 3]; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(45, 110 + i * 20); ctx.bezierCurveTo(230, 50 + i * 17, 470, 480 - i * 17, 720, 130 + i * 20); ctx.stroke(); }
          ctx.fillStyle = '#d6e9eb'; ctx.font = '18px sans-serif'; ctx.fillText('OPTICAL PATHS   /   01 - 14', 42, 475);
        }
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
        return texture;
      };
      const frame = new THREE.Mesh(new THREE.BoxGeometry(spec.w + 0.08, spec.h + 0.08, 0.035), makeMat({ color: 0x17202a, emissive: 0x071018, emissiveIntensity: 0.08 }));
      frame.position.z = -0.012;
      group.add(frame);
      // Give each mount a physical edge while keeping all hardware outside the artwork.
      const timber = ['framed-cert','award-shelf','plant-wall','runbook-board'].includes(id);
      const railMaterial = makeMat({color:timber?0x765443:0x485963,metalness:timber?.04:.52,roughness:timber?.71:.39});
      if(!spec.clock && !spec.moon){
        const rail=(w,h,x,y)=>{
          const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,.035),railMaterial);
          m.position.set(x,y,.008);group.add(m);
        };
        for(const side of [-1,1]){
          rail(.025,spec.h+.05,side*(spec.w/2+.013),0);
          rail(spec.w,.025,0,side*(spec.h/2+.013));
        }
      }
      if (id === 'neon-sign') {
        const backing = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, 0.030), makeMat({ color: 0x130918, emissive: 0x130918, emissiveIntensity: 0.16 }));
        backing.position.z = 0.010;
        group.add(backing);
        const tex = this.makeLabelTexture(['UPTIME'], { width: 1024, height: 256, background: '#130918', border: '#ff79d8', colors: ['#ff9cdd'], size: 112, glow: 'rgba(255,121,216,0.95)' });
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(spec.w - 0.10, spec.h - 0.08), makeMat({ map: tex, emissive: 0xff5dce, emissiveIntensity: 0.64, roughness: 0.28 }));
        sign.position.z = 0.040;
        group.add(sign);
        [-0.60, 0, 0.60].forEach(x => {
          const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.045, 10), makeMat({ color: 0x8d4c7e, metalness: 0.52 }));
          mount.rotation.x = Math.PI / 2;
          mount.position.set(x, -spec.h * 0.38, 0.045);
          group.add(mount);
        });
      } else if (spec.beacon) {
        const backing = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, 0.040), makeMat({ color: 0x101a24, metalness: 0.42, roughness: 0.38 }));
        backing.position.z = 0.012;
        group.add(backing);
        addBeaconRail(-spec.h * 0.30, 0x5ae8ff);
        addBeaconRail(0, 0xffc76d);
        addBeaconRail(spec.h * 0.30, 0x6ff2bb);
        function addBeaconRail(y, color) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.62, 0.034, 0.018), makeMat({ color: 0x263846, metalness: 0.48, roughness: 0.32 }));
          rail.position.set(0, y, 0.055);
          group.add(rail);
          const light = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.18, 0.020, 0.014), makeMat({ color, emissive: color, emissiveIntensity: 0.66, roughness: 0.26 }));
          light.position.set(-spec.w * 0.14, y, 0.072);
          light.userData.blink = opts.ghost ? 0 : 1.3 + (y + 1) * 0.42;
          group.add(light);
        }
      } else if (spec.runbook) {
        const board = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, 0.038), makeMat({ color: 0xe8eee6, roughness: 0.72, metalness: 0.02 }));
        board.position.z = 0.016;
        group.add(board);
        const headerTex = this.makeLabelTexture(['RUNBOOK', 'CHECKLIST // READY'], { width: 768, height: 180, colors: ['#243a4b', '#5c706b'], size: 46, weight: 900 });
        const header = new THREE.Mesh(new THREE.PlaneGeometry(spec.w - 0.16, 0.20), makeMat({ map: headerTex, transparent: true }));
        header.position.set(0, spec.h * 0.29, 0.053);
        group.add(header);
        [-0.18, -0.01, 0.16].forEach((y, row) => {
          const rule = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.66, 0.014, 0.010), makeMat({ color: 0x8aa4aa }));
          rule.position.set(0.06, y, 0.053);
          group.add(rule);
          const check = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.048, 0.010), makeMat({ color: row === 1 ? 0xffc86d : 0x7adfa8, emissive: row === 1 ? 0x5d3510 : 0x10462c, emissiveIntensity: 0.16 }));
          check.position.set(-spec.w * 0.35, y, 0.055);
          group.add(check);
        });
        const note = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.13, 0.012), makeMat({ color: 0xffd887, roughness: 0.72 }));
        note.position.set(spec.w * 0.32, -spec.h * 0.22, 0.055);
        note.rotation.z = -0.10;
        group.add(note);
      } else if (spec.plant) {
        const backing = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, 0.035), makeMat({ color: 0x24523d }));
        backing.position.z = 0.012;
        group.add(backing);
        for (let i = 0; i < 16; i += 1) {
          const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.045 + (i % 4) * 0.004, 8, 8), makeMat({ color: [0x3b7a52, 0x4d9a65, 0x2f6c4a, 0x68b883][i % 4] }));
          const col = (i % 4) / 3 - 0.5;
          const row = Math.floor(i / 4) / 3 - 0.5;
          leaf.position.set(col * spec.w * 0.72 + ((i % 2) * 0.03), row * spec.h * 0.72, 0.055);
          group.add(leaf);
        }
      } else if (spec.monitor) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, 0.04), makeMat({ color: 0x111a25, emissive: 0x071824, emissiveIntensity: 0.18 }));
        body.position.z = 0.012;
        group.add(body);
        const isLiveDisplay = !opts.ghost;
        const canvas = isLiveDisplay ? makeCanvas(1024, 512) : null;
        const ctx = canvas ? canvas.getContext('2d') : null;
        const tex = canvas
          ? new THREE.CanvasTexture(canvas)
          : this.makeLabelTexture(['NOC OVERVIEW', 'LIVE NODE MAP'], { width: 768, height: 384, background: '#061018', border: '#68dfff', colors: ['#9fe8ff', '#79ffc6'], size: 46 });
        if (canvas) tex.colorSpace = THREE.SRGBColorSpace || tex.colorSpace;
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(spec.w - 0.16, spec.h - 0.18), this.createMatteScreenMaterial(tex));
        screen.position.z = 0.045;
        group.add(screen);
        if (canvas) {
          this.dynamicDisplays.push({ type: 'noc', title: 'NOC OVERVIEW', canvas, ctx, texture: tex, seed: Math.random() * 1000, screen, nextFrameAt: 0, interval: 0.10 });
        }
      } else if (id === 'framed-cert') {
        const wood = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, 0.040), makeMat({ color: 0x4a351f, roughness: 0.52, metalness: 0.10 }));
        wood.position.z = 0.010;
        group.add(wood);
        const goldInset = new THREE.Mesh(new THREE.BoxGeometry(spec.w - 0.075, spec.h - 0.075, 0.020), makeMat({ color: 0xcaa65b, metalness: 0.44, roughness: 0.36 }));
        goldInset.position.z = 0.038;
        group.add(goldInset);
        const paper = new THREE.Mesh(new THREE.PlaneGeometry(spec.w - 0.14, spec.h - 0.14), makeMat({ color: 0xf7f2df, roughness: 0.76 }));
        paper.position.z = 0.053;
        group.add(paper);
        const certificateTitle = this.makeLabelTexture(['CERTIFICATE OF COMPLETION'], { width: 1024, height: 128, colors: ['#31445b'], size: 46, weight: 900 });
        const certificateName = this.makeLabelTexture(['UPTIME OPERATIONS'], { width: 768, height: 104, colors: ['#6a5530'], size: 40, weight: 800 });
        const titlePlane = new THREE.Mesh(new THREE.PlaneGeometry(spec.w - 0.20, 0.13), makeMat({ map: certificateTitle, transparent: true }));
        titlePlane.position.set(0, spec.h * 0.31, 0.060);
        group.add(titlePlane);
        const namePlane = new THREE.Mesh(new THREE.PlaneGeometry(spec.w - 0.26, 0.10), makeMat({ map: certificateName, transparent: true }));
        namePlane.position.set(0, spec.h * 0.02, 0.060);
        group.add(namePlane);
        [-0.18, 0, 0.18].forEach(x => {
          const rule = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.010, 0.008), makeMat({ color: 0xb9944d }));
          rule.position.set(x, -spec.h * 0.13, 0.061);
          group.add(rule);
        });
        const seal = new THREE.Mesh(new THREE.CircleGeometry(0.085, 20), makeMat({ color: 0xd8af58, emissive: 0x5e3f0c, emissiveIntensity: 0.12, metalness: 0.58, roughness: 0.32 }));
        seal.position.set(0, -spec.h * 0.28, 0.070);
        group.add(seal);
        [-0.038, 0.038].forEach(x => {
          const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.13, 0.010), makeMat({ color: 0x526f9f, roughness: 0.58 }));
          ribbon.position.set(x, -spec.h * 0.39, 0.066);
          ribbon.rotation.z = x < 0 ? -0.12 : 0.12;
          group.add(ribbon);
        });
      } else if (id === 'server-poster') {
        const paper = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, 0.026), makeMat({ color: 0xadc9dc, roughness: 0.82 }));
        paper.position.z = 0.014;
        group.add(paper);
        const posterTitleTex = this.makeLabelTexture(['UPTIME PERSONAL COMPUTER'], { width: 1024, height: 120, colors: ['#17374c'], size: 45, weight: 900 });
        const posterCaptionTex = this.makeLabelTexture(['SYSTEM 81  //  8088  //  64K'], { width: 1024, height: 96, colors: ['#365769'], size: 32, weight: 800 });
        const posterTitle = new THREE.Mesh(new THREE.PlaneGeometry(spec.w - 0.12, 0.13), makeMat({ map: posterTitleTex, transparent: true }));
        posterTitle.position.set(0, spec.h * 0.40, 0.043);
        group.add(posterTitle);
        const posterCaption = new THREE.Mesh(new THREE.PlaneGeometry(spec.w - 0.12, 0.10), makeMat({ map: posterCaptionTex, transparent: true }));
        posterCaption.position.set(0, -spec.h * 0.42, 0.043);
        group.add(posterCaption);
        const pcColor = 0xd9d0b4;
        const dark = 0x293945;
        const monitor = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.42, spec.h * 0.25, 0.028), makeMat({ color: pcColor, roughness: 0.62 }));
        monitor.position.set(-spec.w * 0.11, -spec.h * 0.02, 0.052);
        group.add(monitor);
        const crt = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.32, spec.h * 0.15, 0.010), makeMat({ color: 0x1e4a43, emissive: 0x1f695e, emissiveIntensity: 0.22 }));
        crt.position.set(-spec.w * 0.11, -spec.h * 0.02, 0.070);
        group.add(crt);
        const neck = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.07, spec.h * 0.07, 0.020), makeMat({ color: pcColor }));
        neck.position.set(-spec.w * 0.11, -spec.h * 0.18, 0.052);
        group.add(neck);
        const base = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.24, spec.h * 0.035, 0.020), makeMat({ color: pcColor }));
        base.position.set(-spec.w * 0.11, -spec.h * 0.23, 0.052);
        group.add(base);
        const tower = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.19, spec.h * 0.30, 0.026), makeMat({ color: pcColor, roughness: 0.62 }));
        tower.position.set(spec.w * 0.25, -spec.h * 0.07, 0.052);
        group.add(tower);
        [0.025, -0.045].forEach(y => {
          const drive = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.11, spec.h * 0.04, 0.008), makeMat({ color: dark, emissive: 0x0a141a, emissiveIntensity: 0.08 }));
          drive.position.set(spec.w * 0.25, y, 0.070);
          group.add(drive);
        });
        const keyboard = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.50, spec.h * 0.065, 0.018), makeMat({ color: pcColor, roughness: 0.66 }));
        keyboard.position.set(0, -spec.h * 0.34, 0.055);
        keyboard.rotation.z = -0.04;
        group.add(keyboard);
        for (let i = 0; i < 7; i += 1) {
          const key = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.045, spec.h * 0.014, 0.006), makeMat({ color: dark }));
          key.position.set(-spec.w * 0.20 + i * spec.w * 0.065, -spec.h * 0.34, 0.067);
          group.add(key);
        }
      } else if (spec.moon) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(spec.w * 0.33, 0.035, 16, 48), makeMat({ color: 0x9ec4ff, emissive: 0x335588, emissiveIntensity: 0.24 }));
        ring.position.z = 0.04;
        group.add(ring);
        const disk = new THREE.Mesh(new THREE.CircleGeometry(spec.w * 0.30, 48), makeMat({ color: 0x0d1320, emissive: 0x162033, emissiveIntensity: 0.18 }));
        disk.position.z = 0.02;
        group.add(disk);
        const moon = new THREE.Mesh(new THREE.CircleGeometry(spec.w * 0.12, 28), makeMat({ color: 0xf4efdf, emissive: 0xe5dcc1, emissiveIntensity: 0.20 }));
        moon.position.set(spec.w * 0.07, spec.h * 0.02, 0.055);
        group.add(moon);
      } else if (spec.clock) {
        const canvas = makeCanvas(512, 512);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#f7f7f1'; ctx.fillRect(0, 0, 512, 512);
        ctx.translate(256, 256); ctx.strokeStyle = '#26313a'; ctx.fillStyle = '#26313a';
        for (let i = 0; i < 12; i += 1) { const a = i * Math.PI / 6; ctx.lineWidth = i % 3 ? 5 : 12; ctx.beginPath(); ctx.moveTo(Math.sin(a) * 190, -Math.cos(a) * 190); ctx.lineTo(Math.sin(a) * 215, -Math.cos(a) * 215); ctx.stroke(); }
        ctx.font = 'bold 25px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('MAINTENANCE', 0, -85);
        ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(-65, 55); ctx.lineTo(0, 0); ctx.stroke();
        ctx.fillStyle = '#d56c52'; ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
        const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace || tex.colorSpace;
        const clock = new THREE.Mesh(new THREE.CylinderGeometry(spec.w * 0.32, spec.w * 0.32, 0.045, 32), makeMat({ color: 0xf7f7f1 }));
        clock.rotation.x = Math.PI / 2;
        clock.position.z = 0.04;
        group.add(clock);
        const face = new THREE.Mesh(new THREE.CircleGeometry(spec.w * 0.31, 32), makeMat({ map: tex }));
        face.position.z = 0.063;
        group.add(face);
        const hand = new THREE.Mesh(new THREE.BoxGeometry(0.025, spec.h * 0.22, 0.012), makeMat({ color: 0x26313a }));
        hand.position.set(0, spec.h * 0.06, 0.082);
        group.add(hand);
      } else if (spec.shelf) {
        const isSnackShelf = id === 'snack-shelf';
        const shelfLevels = isSnackShelf ? [-0.14, 0.10] : [-0.10];
        const snackColors = [0xf15f6d, 0xf7cd61, 0x7edc8b, 0x58d8ff];
        const snackBodyGeometry = isSnackShelf ? new THREE.LatheGeometry([[.048,0],[.062,.014],[.072,.056],[.064,.091],[.058,.109]].map(([w,h])=>new THREE.Vector2(w,h)),10) : null;
        const snackSealGeometry = isSnackShelf ? new THREE.BoxGeometry(0.126, 0.012, 0.079) : null;
        const snackLabelGeometry = isSnackShelf ? new THREE.BoxGeometry(0.072, 0.032, 0.004) : null;
        const snackBodyMaterials = isSnackShelf ? snackColors.map(color => makeMat({ color, roughness: 0.58 })) : [];
        const snackLabelMaterials = isSnackShelf ? [0x7b2830, 0x725018, 0x2e6042, 0x24566a].map(color => makeMat({ color, roughness: 0.64 })) : [];
        const snackSealMaterial = isSnackShelf ? makeMat({ color: 0xf1dfb7, roughness: 0.68 }) : null;
        const trophyGeometry = isSnackShelf ? null : new THREE.LatheGeometry([
          [0, 0], [0.045, 0], [0.045, 0.012], [0.016, 0.012], [0.014, 0.034],
          [0.025, 0.034], [0.052, 0.045], [0.063, 0.105], [0.052, 0.105],
          [0.048, 0.055], [0.021, 0.05], [0.018, 0.034], [0, 0.034]
        ].map(([radius, height]) => new THREE.Vector2(radius, height)), 16);
        const trophyHandleGeometry = isSnackShelf ? null : new THREE.TorusGeometry(0.027, 0.005, 6, 12);
        const trophyMaterial = isSnackShelf ? null : makeMat({ color: 0xd7bd6a, metalness: 0.64, roughness: 0.30 });
        shelfLevels.forEach((y, level) => {
          const shelf = new THREE.Mesh(new THREE.BoxGeometry(spec.w, 0.045, 0.22), makeMat({ color: isSnackShelf ? 0x273747 : 0x3a2c1d }));
          shelf.position.set(0, y, 0.07);
          group.add(shelf);
          for (let i = 0; i < 4; i += 1) {
            const x = -spec.w * 0.30 + i * spec.w * 0.20;
            const shelfTop = y + 0.0225;
            const piece = (geometry, color, dx, dy, z, rotation=0) => {
              const mesh = new THREE.Mesh(geometry,makeMat({color,roughness:0.45}));
              mesh.position.set(x+dx,shelfTop+dy,z); mesh.rotation.z=rotation; group.add(mesh); return mesh;
            };
            const box=(w,h,d,color,dx,dy,z,rot)=>piece(new THREE.BoxGeometry(w,h,d),color,dx,dy,z,rot);
            const cylinder=(rt,rb,h,color,dy)=>piece(new THREE.CylinderGeometry(rt,rb,h,16),color,0,dy,0.10);
            if (isSnackShelf && (i+level)%4===1) {
              cylinder(.041,.041,.137,0x36a297,.0685);
              cylinder(.042,.042,.009,0xc2d1d4,.139);
              box(.046,.024,.005,0xffe8aa,0,.078,.14);
              box(.016,.003,.021,0x394553,0,.145,.10);
            } else if (isSnackShelf && (i+level)%4===2) {
              for(let j=0;j<3;j++){box(.148,.027,.072,j%2?0xd6a155:0x743628,0,.014+j*.028,.10);box(.042,.029,.076,0xe8d5ae,-.016,.014+j*.028,.10);}
            } else if (isSnackShelf && (i+level)%4===3) {
              cylinder(.056,.039,.105,0xd7583c,.0525);cylinder(.059,.059,.009,0xffdf94,.109);
              box(.052,.025,.006,0xffe6ba,0,.062,.148);
            } else if (!isSnackShelf && i===1) {
              box(.138,.019,.085,0x563929,0,.0095,.10);
              box(.116,.14,.022,0x915e34,0,.084,.10);
              box(.095,.113,.005,0xe5bf78,0,.085,.114);
              for(let j=0;j<3;j++)box(.062-j*.01,.004,.002,0x72512f,0,.086-j*.014,.118);
            } else if (!isSnackShelf && i===2) {
              box(.12,.018,.072,0x253344,0,.009,.10);
              const crystal=piece(new THREE.OctahedronGeometry(.067),0x87dbdb,0,.092,.10);crystal.scale.set(.8,1.15,.55);
            } else if (!isSnackShelf && i===3) {
              box(.12,.16,.03,0x273345,0,.08,.09);
              box(.022,.077,.008,0x9f3144,-.015,.112,.109,-.40);
              box(.022,.077,.008,0x457faf,.015,.112,.109,.40);
              const coin=piece(new THREE.CylinderGeometry(.039,.039,.012,24),0xedbf62,0,.062,.115);coin.rotation.x=Math.PI/2;
            } else if (isSnackShelf) {
              const variant = (i + level) % snackColors.length;
              const bodyY = shelfTop + 0.0475;
              const body = new THREE.Mesh(snackBodyGeometry, snackBodyMaterials[variant]);
              body.scale.z=.59;
              body.position.set(x, shelfTop, 0.095);
              group.add(body);
              const seal = new THREE.Mesh(snackSealGeometry, snackSealMaterial);
              seal.scale.z=.42; seal.position.set(x, shelfTop + 0.108, 0.095);
              group.add(seal);
              const label = new THREE.Mesh(snackLabelGeometry, snackLabelMaterials[variant]);
              label.position.set(x, bodyY, 0.1345);
              group.add(label);
              const chip=piece(new THREE.CircleGeometry(.018,3),0xffdc89,-.004,.054,.139,-.21);
              chip.scale.x=1.32;
            } else {
              const trophy = new THREE.Mesh(trophyGeometry, trophyMaterial);
              trophy.position.set(x, shelfTop, 0.10);
              group.add(trophy);
              [-1, 1].forEach(side => {
                const handle = new THREE.Mesh(trophyHandleGeometry, trophyMaterial);
                handle.position.set(x + side * 0.055, shelfTop + 0.075, 0.10);
                group.add(handle);
              });
            }
          }
        });
      } else {
        const lines = spec.lines || [opts.label || id];
        const illustrated = ['uplink-map', 'incident-board', 'fiber-art'].includes(id);
        const tex = illustrated ? wallArtwork(id) : this.makeLabelTexture(lines, { width: 768, height: 512, background: spec.bg, border: spec.border, colors: spec.colors, size: lines.length > 1 ? 64 : 72, glow: spec.glow || '' });
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(spec.w, spec.h), makeMat({ map: tex, emissive: spec.emissive || 0x000000, emissiveIntensity: spec.emissive ? 0.25 : 0.02 }));
        panel.position.z = 0.035;
        group.add(panel);
      }
      if (opts.ghost) {
        this.applyDecorGhost(group);
      } else {
        this.registerSelectableDecor(group, { id, zone: 'wall', placement: Object.assign({}, placement) });
      }
      this.root.add(group);
      return group;
    }


    getPlacedPropSpec(id) {
      const baseId = getDecorBaseId(id);
      const specs = {
        'desk-mat': { w: 1.18, d: 0.52, h: 0.014, color: 0x24233a },
        'tower-stack': { w: 0.48, d: 0.36, h: 0.50, color: 0x202934 },
        'aquarium': { w: 0.48, d: 0.26, h: 0.28, color: 0x7ceaff },
        'chair-upgrade': { w: 0.78, d: 0.78, h: 0.12, color: 0x7ceaff },
        'keyboard-glow': { w: 0.74, d: 0.25, h: 0.05, color: 0x19222d },
        'mini-rack': { w: 0.38, d: 0.30, h: 0.60, color: 0x1e2630 },
        'coffee-drone': { w: 0.30, d: 0.30, h: 0.24, color: 0xe7f1ff },
        'desk-bonsai': { w: 0.30, d: 0.30, h: 0.34, color: 0x4ea466 },
        'projector-pad': { w: 0.34, d: 0.34, h: 0.48, color: 0x1d2631 },
        'lava-lamp': { w: 0.24, d: 0.24, h: 0.50, color: 0xff7bd8 },
        'holo-globe': { w: 0.60, d: 0.60, h: 1.08, color: 0x7ceaff },
        'led-strip': { w: 1.62, d: 0.12, h: 0.035, color: 0x6d2bff },
        'floor-runner': { w: 0.94, d: 2.36, h: 0.026, color: 0x2a3441 },
        'hex-rug': { w: 1.42, d: 1.42, h: 0.026, color: 0x30485f },
        'light-grid': { w: 1.22, d: 1.02, h: 0.026, color: 0x58d8ff },
        'floor-bot': { w: 0.76, d: 0.46, h: 0.16, color: 0x161e27 },
        'parts-bins': { w: 0.54, d: 0.40, h: 0.46, color: 0xffcf7a },
        'retro-console': { w: 0.54, d: 0.38, h: 0.84, color: 0xcfcad3 },
        'bookcase': { w: 0.86, d: 0.32, h: 1.28, color: 0x2f2c26 },
        'model-sat': { w: 0.56, d: 0.38, h: 0.56, color: 0x7ceaff },
        'cold-spares': { w: 0.62, d: 0.40, h: 1.08, color: 0x25313d },
        'lamp': { kind: 'pendant-light', w: 1.25, d: 1.55, h: 2.25, color: 0xffc36f, emissive: 0xffb45c, intensity: 0.65 },
        'corner-tube': { w: 0.32, d: 0.32, h: 1.92, color: 0x6ce7ff, emissive: 0x40d4ff, intensity: 0.72 },
        'duo-uplighter': { w: 0.56, d: 0.56, h: 2.02, color: 0xffd4a0, emissive: 0xffbd6a, intensity: 0.68 },
        'halo-orb': { w: 0.64, d: 0.64, h: 1.08, color: 0x9aeaff, emissive: 0x64dfff, intensity: 0.72 },
        'flex-uplighter': { w: 0.52, d: 0.52, h: 1.74, color: 0xc8a6ff, emissive: 0x9e76ff, intensity: 0.66 },
        'ambient-pylon': { w: 0.48, d: 0.48, h: 1.62, color: 0x70f0bc, emissive: 0x52db9d, intensity: 0.62 },
        'task-lamp': { w: 0.32, d: 0.42, h: 0.62, color: 0xffd7a0, emissive: 0xffbd6a, intensity: 0.58 },
        'focus-light-bar': { w: 0.82, d: 0.18, h: 0.38, color: 0xb5f0ff, emissive: 0x75ddff, intensity: 0.56 },
        'server-island': { w: 0.72, d: 0.48, h: 1.12, color: 0x1c2934 },
        'uplink-radio': { w: 0.48, d: 0.36, h: 0.46, color: 0x2b3745 },
        'ops-workbench': { w: 1.62, d: 0.70, h: 0.79, color: 0x263641 },
        'sidecar-table': { w: 0.90, d: 0.66, h: 0.68, color: 0x344451 },
        'display-shelf': { w: 0.98, d: 0.46, h: 1.44, color: 0x25333c },
        'lab-shelving': { w: 1.44, d: 0.56, h: 1.30, color: 0x2a3841 }
      };
      return specs[baseId] || { w: 0.42, d: 0.32, h: 0.28, color: 0x58d8ff };
    }

    getOfficeLightSettings() {
      return JSON.parse(JSON.stringify(this.state.officeLightSettings || {}));
    }

    getFixtureLightSetting(id) {
      return Object.assign({ enabled: true, brightness: 1, color: null }, this.state.officeLightSettings?.[id]);
    }

    setOfficeLightSettings(settings = {}) {
      const normalized = Object.create(null);
      Object.entries(settings && typeof settings === 'object' ? settings : {}).forEach(([id, value]) => {
        if (!LIGHT_FIXTURE_IDS.has(getDecorBaseId(id)) || !value || typeof value !== 'object') return;
        normalized[id] = {
          enabled: value.enabled !== false,
          brightness: Number.isFinite(Number(value.brightness)) ? clamp(Number(value.brightness), 0, 2) : 1,
          color: /^#[0-9a-f]{6}$/i.test(value.color || '') ? value.color.toLowerCase() : null
        };
      });
      this.state.officeLightSettings = normalized;
      this.rebalanceFixtureLights();
      this.root?.traverse(group => {
        if (group.userData.officeLightFixture) this.applyFixtureLightSettings(group, group.userData.decorId);
      });
      return this.getOfficeLightSettings();
    }

    updateOfficeLightSetting(id, patch = {}) {
      return this.setOfficeLightSettings(Object.assign(this.getOfficeLightSettings(), {
        [id]: Object.assign({}, this.getFixtureLightSetting(id), patch)
      }));
    }

    addBudgetedFixtureLight(parent, color, intensity, distance, decay = 1.8) {
      const light = new this.THREE.PointLight(color, intensity, distance, decay);
      let owner = parent;
      while (owner && !owner.userData.decorId) owner = owner.parent;
      light.userData.fixtureLightDefault = { intensity, color: light.color.getHex() };
      if (!this.fixtureLightRequests) this.fixtureLightRequests = [];
      this.fixtureLightRequests.push({ parent, light, id: owner?.userData.decorId || null });
      this.rebalanceFixtureLights();
      return light;
    }

    rebalanceFixtureLights() {
      this.roomSpillDirty=true;
      const effective = this.graphicsProfile?.effective || 'performance';
      const budget = effective === 'quality' ? 12 : effective === 'balanced' ? 8 : 5;
      let count = 0;
      (this.fixtureLightRequests || []).forEach(({ parent, light, id }) => {
        const setting = this.getFixtureLightSetting(id);
        const enabled = setting.enabled && setting.brightness > 0;
        const allocated = enabled && count < budget;
        if (allocated) { parent.add(light); count++; }
        else parent.remove(light);
        light.intensity = allocated ? light.userData.fixtureLightDefault.intensity * setting.brightness : 0;
        light.userData.fixtureBrightnessScale = allocated ? setting.brightness : 0;
        light.color.set(setting.color || light.userData.fixtureLightDefault.color);
      });
      this.decorativeLightCount = count;
    }

    applyFixtureLightSettings(group, id) {
      if (!LIGHT_FIXTURE_IDS.has(getDecorBaseId(id))) return;
      group.userData.officeLightFixture = true;
      const setting = this.getFixtureLightSetting(id);
      const scale = setting.enabled ? setting.brightness : 0;
      group.traverse(mesh => {
        const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        materials.forEach(material => {
          if (!material.emissive || material.emissive.getHex() === 0 && !material.userData.fixtureEmissionDefault) return;
          if (!material.userData.fixtureEmissionDefault) material.userData.fixtureEmissionDefault = {
            color: material.emissive.getHex(), intensity: material.emissiveIntensity
          };
          const original = material.userData.fixtureEmissionDefault;
          material.emissive.set(setting.color || original.color);
          material.emissiveIntensity = original.intensity * scale;
        });
        mesh.userData.fixtureBrightnessScale = scale;
      });
    }

    getWallPlacementCollisionSpec(id) {
      const fixture = WORLD_OPERATION_DISPLAY_DEFS[id];
      if (fixture) return { w: fixture.width || 1.1, h: fixture.height || 0.72 };
      return this.getWallPlacedDecorSpec(id);
    }

    isSolidFloorProp(id) {
      const baseId = getDecorBaseId(id);
      const spec = this.getPlacedPropSpec(id);
      return !['floor-bot', 'chair-upgrade'].includes(baseId)
        && spec.kind !== 'pendant-light'
        && Number(spec.h || 0) > 0.055;
    }

    isPlacementBlockingFloorProp(id) {
      const spec = this.getPlacedPropSpec(id);
      return this.isSolidFloorProp(id) || spec.kind === 'pendant-light';
    }

    getPlacementCollisionCandidates(zone, itemId) {
      const safeZone = this.normalizePlacementZone(zone);
      const placements = this.state.placements || { wall: {}, floor: {}, desk: {} };
      const candidates = [];
      const seen = new Set();
      const addCandidate = (id, placement, options = {}) => {
        const key = String(options.key || id || '');
        if (!id || key === itemId || options.decorId === itemId || seen.has(key) || (!placement && !options.footprint)) return;
        seen.add(key);
        candidates.push({
          id,
          placement: placement ? Object.assign({}, placement) : null,
          footprint: options.footprint || null,
          blocksFloor: !!options.blocksFloor,
          supportId: options.supportId || null,
          allowsDeskMatUnderlay: !!options.allowsDeskMatUnderlay
        });
      };

      if (safeZone === 'wall') {
        Object.values(WORLD_OPERATION_DISPLAY_DEFS).forEach(fixture => {
          addCandidate(fixture.id, this.getWorldOperationsFixturePlacement(fixture.id));
        });
      } else if (safeZone === 'floor') {
        (this.placementObstacles || []).forEach(obstacle => {
          addCandidate(obstacle.label || obstacle.id, null, {
            key: obstacle.id,
            decorId: obstacle.decorId,
            footprint: this.getPlacementObstacleFootprint(obstacle),
            blocksFloor: true
          });
        });
      } else if (safeZone === 'desk') {
        this.getMainDeskHardwareFootprints().forEach(hardware => {
          addCandidate(hardware.id, null, {
            key: `desk-hardware:${hardware.id}`,
            footprint: hardware.footprint,
            supportId: hardware.supportId,
            allowsDeskMatUnderlay: hardware.allowsDeskMatUnderlay
          });
        });
      }

      (this.state.decorations || []).forEach(id => {
        if (this.getDecorPlacementZone(id) !== safeZone) return;
        if (this.decorationPlacementStatuses && this.decorationPlacementStatuses[id]?.status !== 'placed') return;
        const placement = (placements[safeZone] || {})[id] || this.getDefaultDecorPlacement(id, safeZone);
        addCandidate(id, placement, { blocksFloor: safeZone === 'floor' && this.isPlacementBlockingFloorProp(id) });
      });
      return candidates;
    }

    getFloorFootprint(x, z, width, depth, rotationY = 0) {
      const yaw = Number(rotationY || 0);
      return {
        x: Number(x) || 0,
        z: Number(z) || 0,
        halfWidth: Math.max(0.02, Number(width || 0.42) / 2),
        halfDepth: Math.max(0.02, Number(depth || 0.32) / 2),
        axisWidth: { x: Math.cos(yaw), z: -Math.sin(yaw) },
        axisDepth: { x: Math.sin(yaw), z: Math.cos(yaw) }
      };
    }

    getPlacementObstacleFootprint(obstacle) {
      const pad = Math.max(0, Number(obstacle?.pad) || 0);
      return this.getFloorFootprint(
        obstacle?.x,
        obstacle?.z,
        Math.max(0.04, Number(obstacle?.w) || 0.04) + pad * 2,
        Math.max(0.04, Number(obstacle?.d) || 0.04) + pad * 2,
        obstacle?.rotationY
      );
    }

    getPlacementFootprint(zone, itemId, placement) {
      const safeZone = this.normalizePlacementZone(zone);
      const bounds = this.getPropModelBounds(itemId);
      const world = this.decorPlacementToWorld(safeZone, placement);
      const yaw = world.rotationY || 0;
      return this.getFloorFootprint(
        world.x + bounds.x * Math.cos(yaw) + bounds.z * Math.sin(yaw),
        world.z - bounds.x * Math.sin(yaw) + bounds.z * Math.cos(yaw),
        bounds.width, bounds.depth, yaw
      );
    }

    getPropModelBounds(id) {
      const baseId = getDecorBaseId(id);
      const spec = this.getPlacedPropSpec(id);
      // Headless schema consumers can still use nominal specs before Three loads.
      if (!this.THREE?.Box3) {
        const supportHeights = { 'ops-workbench': 0.810, 'sidecar-table': 0.680, 'display-shelf': 1.425, 'lab-shelving': 1.2775 };
        return {
          x: 0, z: 0, width: spec.w, depth: spec.d, minY: 0, maxY: spec.h,
          supportSurface: { x: 0, z: 0, y: supportHeights[baseId] ?? spec.h, width: spec.w, depth: spec.d }
        };
      }
      if (!this.propModelBoundsCache) this.propModelBoundsCache = new Map();
      if (this.propModelBoundsCache.has(baseId)) return this.propModelBoundsCache.get(baseId);
      const group = new this.THREE.Group();
      this.buildCanonicalPropModel(group, id, spec, { ghost: true, boundsOnly: true });
      group.updateMatrixWorld(true);
      const box = new this.THREE.Box3().setFromObject(group, true);
      let surfaceBox = null;
      group.traverse(mesh => {
        if (mesh.userData.supportSurface) surfaceBox = new this.THREE.Box3().setFromObject(mesh, true);
      });
      const result = {
        x: (box.min.x + box.max.x) / 2,
        z: (box.min.z + box.max.z) / 2,
        width: box.max.x - box.min.x,
        depth: box.max.z - box.min.z,
        minY: box.min.y,
        maxY: box.max.y,
        supportSurface: surfaceBox ? {
          x: (surfaceBox.min.x + surfaceBox.max.x) / 2,
          z: (surfaceBox.min.z + surfaceBox.max.z) / 2,
          y: surfaceBox.max.y,
          width: surfaceBox.max.x - surfaceBox.min.x,
          depth: surfaceBox.max.z - surfaceBox.min.z
        } : null
      };
      this.propModelBoundsCache.set(baseId, result);
      this.disposeOfficeObject(group);
      return result;
    }

    placementFootprintFitsSurface(footprint, support, clearance = 0) {
      if (!footprint || !support) return false;
      const supportFootprint = this.getFloorFootprint(support.x, support.z, support.width, support.depth, support.rotationY || 0);
      const dx = footprint.x - supportFootprint.x;
      const dz = footprint.z - supportFootprint.z;
      const projectRadius = axis => (
        Math.abs(footprint.axisWidth.x * axis.x + footprint.axisWidth.z * axis.z) * footprint.halfWidth
        + Math.abs(footprint.axisDepth.x * axis.x + footprint.axisDepth.z * axis.z) * footprint.halfDepth
      );
      const alongWidth = Math.abs(dx * supportFootprint.axisWidth.x + dz * supportFootprint.axisWidth.z) + projectRadius(supportFootprint.axisWidth);
      const alongDepth = Math.abs(dx * supportFootprint.axisDepth.x + dz * supportFootprint.axisDepth.z) + projectRadius(supportFootprint.axisDepth);
      // Allow an item to meet the edge exactly. The epsilon is purely to keep
      // a mathematically exact fit from flickering red through float rounding.
      const edgeEpsilon = 0.0000001;
      return alongWidth <= supportFootprint.halfWidth - clearance + edgeEpsilon
        && alongDepth <= supportFootprint.halfDepth - clearance + edgeEpsilon;
    }

    placementFootprintsIntersect(a, b, clearance = 0.018) {
      const deltaX = b.x - a.x;
      const deltaZ = b.z - a.z;
      const axes = [a.axisWidth, a.axisDepth, b.axisWidth, b.axisDepth];
      return axes.every(axis => {
        const distance = Math.abs(deltaX * axis.x + deltaZ * axis.z);
        const aRadius = Math.abs(a.axisWidth.x * axis.x + a.axisWidth.z * axis.z) * a.halfWidth
          + Math.abs(a.axisDepth.x * axis.x + a.axisDepth.z * axis.z) * a.halfDepth;
        const bRadius = Math.abs(b.axisWidth.x * axis.x + b.axisWidth.z * axis.z) * b.halfWidth
          + Math.abs(b.axisDepth.x * axis.x + b.axisDepth.z * axis.z) * b.halfDepth;
        return distance < aRadius + bRadius + clearance;
      });
    }

    wallPlacementsIntersect(itemId, placement, candidate) {
      const face = this.normalizeWallFace(placement?.face || 'back');
      const candidateFace = this.normalizeWallFace(candidate.placement?.face || 'back');
      if (face !== candidateFace) return false;
      const first = this.wallPlacementToWorld(Object.assign({}, placement, { face }));
      const second = this.wallPlacementToWorld(Object.assign({}, candidate.placement, { face: candidateFace }));
      const firstSpec = this.getWallPlacementCollisionSpec(itemId);
      const secondSpec = this.getWallPlacementCollisionSpec(candidate.id);
      const firstAlong = face === 'left' || face === 'right' ? first.z : first.x;
      const secondAlong = face === 'left' || face === 'right' ? second.z : second.x;
      return Math.abs(firstAlong - secondAlong) < (firstSpec.w + secondSpec.w) / 2 + 0.018
        && Math.abs(first.y - second.y) < (firstSpec.h + secondSpec.h) / 2 + 0.018;
    }

    getPlacementValidity(zone, itemId, placement) {
      const safeZone = this.normalizePlacementZone(zone);
      const candidates = this.getPlacementCollisionCandidates(safeZone, itemId);
      if (safeZone === 'wall') {
        const overlap = candidates.find(candidate => this.wallPlacementsIntersect(itemId, placement, candidate));
        return overlap
          ? { valid: false, reason: `${overlap.id} already occupies this wall space.` }
          : { valid: true, reason: '' };
      }
      if (safeZone === 'desk') {
        const support = this.getDeskSupportSurface(placement?.support || 'desk');
        if (!support) return { valid: false, reason: 'Aim at a valid display surface.' };
        const footprint = this.getPlacementFootprint(safeZone, itemId, placement);
        if (!this.placementFootprintFitsSurface(footprint, support)) {
          return { valid: false, reason: 'This item does not fit on that surface.' };
        }
        const overlap = candidates.find(candidate => {
          const candidateSupport = candidate.supportId
            ? this.getDeskSupportSurface(candidate.supportId)
            : candidate.placement ? this.getDeskSupportSurface(candidate.placement.support || 'desk') : null;
          if (!candidateSupport || Math.abs(candidateSupport.y - support.y) > 0.09) return false;
          if (getDecorBaseId(itemId) === 'desk-mat' && candidate.allowsDeskMatUnderlay) return false;
          const candidateFootprint = candidate.footprint || this.getPlacementFootprint(safeZone, candidate.id, candidate.placement);
          return this.placementFootprintsIntersect(footprint, candidateFootprint);
        });
        return overlap
          ? { valid: false, reason: `${overlap.id} already occupies this surface space.` }
          : { valid: true, reason: '' };
      }
      if (!this.isPlacementBlockingFloorProp(itemId)) return { valid: true, reason: '' };
      const footprint = this.getPlacementFootprint(safeZone, itemId, placement);
      const extentX = Math.abs(footprint.axisWidth.x) * footprint.halfWidth + Math.abs(footprint.axisDepth.x) * footprint.halfDepth;
      const extentZ = Math.abs(footprint.axisWidth.z) * footprint.halfWidth + Math.abs(footprint.axisDepth.z) * footprint.halfDepth;
      if (Math.abs(footprint.x) + extentX > this.room.width / 2 || Math.abs(footprint.z) + extentZ > this.room.depth / 2) {
        return { valid: false, reason: 'This item extends beyond the room.' };
      }
      const overlap = candidates.find(candidate => {
        if (!candidate.blocksFloor && !this.isPlacementBlockingFloorProp(candidate.id)) return false;
        const candidateFootprint = candidate.footprint || this.getPlacementFootprint(safeZone, candidate.id, candidate.placement);
        return this.placementFootprintsIntersect(footprint, candidateFootprint);
      });
      return overlap
        ? { valid: false, reason: `${overlap.id} already occupies this floor space.` }
        : { valid: true, reason: '' };
    }

    setPlacementGhostValidity(valid, reason = '') {
      if (!this.placementMode?.ghost) return;
      const color = valid ? 0x48f2a6 : 0xff535d;
      this.placementMode.valid = !!valid;
      this.placementMode.blockReason = reason || '';
      this.placementMode.ghost.userData.placementValid = !!valid;
      this.placementMode.ghost.traverse(child => {
        if (!child.material) return;
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach(material => {
          if (material.color?.setHex) material.color.setHex(color);
          if (material.emissive?.setHex) {
            material.emissive.setHex(color);
            material.emissiveIntensity = 0.48;
          }
          material.map = null;
          material.emissiveMap = null;
          material.transparent = true;
          material.opacity = 0.44;
          material.depthWrite = false;
          material.needsUpdate = true;
        });
      });
    }

    refreshPlacementGhostValidity(placement) {
      if (!this.placementMode) return { valid: true, reason: '' };
      const validity = this.getPlacementValidity(this.placementMode.zone, this.placementMode.itemId, placement);
      this.setPlacementGhostValidity(validity.valid, validity.reason);
      return validity;
    }

    applyDecorGhost(group) {
      group.traverse(child => {
        if (child.isLight) child.visible = false;
        if (!child.material) return;
        child.material = child.material.clone();
        child.material.transparent = true;
        child.material.opacity = Math.min(0.58, child.material.opacity || 0.58);
        child.material.depthWrite = false;
      });
    }

    buildCanonicalPropModel(group, id, spec, opts = {}) {
      group.userData.decorId = id;
      id = getDecorBaseId(id);
      const THREE = this.THREE;
      const makeMat = settings => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.76, metalness: 0.04 }, settings));
      const surfaceTexture = (width, height, draw) => {
        if (opts.boundsOnly) return null;
        const canvas = makeCanvas(width, height);
        draw(canvas.getContext('2d'), width, height);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
        return texture;
      };
      const addBox = (w, h, d, color, x = 0, y = h / 2, z = 0, material = {}) => {
        const eased = !opts.boundsOnly && !material.map && !material.transparent && Math.min(w,h,d) >= .045;
        const shape = new THREE.BoxGeometry(w,h,d,eased?3:1,eased?3:1,eased?3:1);
        if(eased){
          // Inset the intermediate vertices to make narrow edge bevels without changing the footprint.
          const p=shape.attributes.position,n=shape.attributes.normal,half=[w/2,h/2,d/2],radius=Math.min(.014,w*.10,h*.10,d*.10);
          for(let i=0;i<p.count;i++){
            const v=[p.getX(i),p.getY(i),p.getZ(i)];
            const normal=v.map((a,k)=>Math.abs(a)>half[k]*.8?Math.sign(a):0);
            const length=Math.hypot(...normal);
            if(!length)continue;
            const coord=v.map((a,k)=>Math.sign(a)*(half[k]-radius)+radius*normal[k]/length);
            p.setXYZ(i,...coord);n.setXYZ(i,...normal.map(a=>a/length));
          }
        }
        const mesh=new THREE.Mesh(shape,makeMat(Object.assign({color},material)));
        mesh.position.set(x, y, z); group.add(mesh); return mesh;
      };
      const addCylinder = (rt, rb, h, color, x = 0, y = h / 2, z = 0, material = {}) => {
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 16), makeMat(Object.assign({ color }, material)));
        mesh.position.set(x, y, z); group.add(mesh); return mesh;
      };
      const addGlow = (w, h, d, x = 0, y = h / 2, z = 0, color = 0x63dfff) => addBox(w, h, d, color, x, y, z, { emissive: color, emissiveIntensity: 0.62, roughness: 0.35 });
      const addRing = (radius, tube, y, color, rotation = [Math.PI / 2, 0, 0]) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, 28), makeMat({ color, emissive: color, emissiveIntensity: 0.45, roughness: 0.32 }));
        ring.rotation.set(rotation[0], rotation[1], rotation[2]); ring.position.y = y; group.add(ring); return ring;
      };
      const addTaperedSupport = (start, end, radiusTop, radiusBottom, color, material = {}) => {
        const from = new THREE.Vector3(start[0], start[1], start[2] || 0);
        const to = new THREE.Vector3(end[0], end[1], end[2] || 0);
        const direction = to.clone().sub(from);
        const length = direction.length();
        if (length < 0.001) return null;
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, length, 16), makeMat(Object.assign({ color }, material)));
        mesh.position.copy(from).add(to).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
        group.add(mesh);
        return mesh;
      };
      const addSupport = (start, end, radius, color, material = {}) => addTaperedSupport(start, end, radius, radius, color, material);
      const addJoint = (radius, x, y, z = 0, color = 0x536572, material = {}) => {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), makeMat(Object.assign({ color }, material)));
        mesh.position.set(x, y, z); group.add(mesh); return mesh;
      };
      const addFixtureLight = (color, intensity, distance, x = 0, y = 0.5, z = 0) => {
        if (opts.ghost) return null;
        const light = this.addBudgetedFixtureLight(group, color, intensity, distance, 1.8);
        light.position.set(x, y, z);
        return light;
      };

      if (id === 'lava-lamp') {
        const model = new THREE.Group();
        model.userData.decorId = group.userData.decorId;
        group.add(model);
        this.buildAnimatedLavaLamp(model, {
          baseColor: 0xb56d38,
          metalColor: 0x283341,
          glassColor: 0xff7bd8,
          glowColor: 0xff4bc5,
          glowIntensity: 0.38,
          glassOpacity: 0.32,
          ghost: !!opts.ghost,
          registerAnimation: !opts.ghost,
          scale: 1
        });
      } else if (id === 'lamp') {
        this.buildPendantLightProp(group, { ghost: !!opts.ghost });
      } else if (id === 'corner-tube') {
        addCylinder(0.20, 0.23, 0.055, 0x172431, 0, 0.028);
        addCylinder(.067,.09,1.80,0x273641,0,.94);
        addCylinder(.056,.056,1.69,0xc6fffa,0,.945,-.048,{emissive:0x5ad9dd,emissiveIntensity:.84});
        for(const y of [.098,1.79])addCylinder(.093,.093,.062,0x425563,0,y,-.015);
        addFixtureLight(0x55dfff, 1.05, 3.2, 0, 1.18);
      } else if (id === 'duo-uplighter') {
        addCylinder(0.28, 0.32, 0.055, 0x1f2b35, 0, 0.028);
        addSupport([0, 0.050, 0], [0, 1.78, 0], 0.043, 0x4d5c65, { metalness: 0.42, roughness: 0.36 });
        addTaperedSupport([0, 1.70, 0], [0, 1.91, 0], 0.20, 0.38, 0x30414c, { emissive: 0xff9f51, emissiveIntensity: 0.18 });
        addJoint(.125,0,1.90,0,0xffcb82,{emissive:0xffcb82,emissiveIntensity:1.2});
        addSupport([0, 0.92, 0], [0.36, 1.28, 0], 0.032, 0x4d5c65, { metalness: 0.42, roughness: 0.36 });
        addJoint(0.060, 0.36, 1.28, 0, 0x657681);
        addTaperedSupport([0.36, 1.28, 0], [0.53, 1.21, 0], 0.095, 0.060, 0x344552, { emissive: 0xffb363, emissiveIntensity: 0.20 });
        addJoint(.072,.53,1.20,0,0xffce88,{emissive:0xffce88,emissiveIntensity:1.2});
        addFixtureLight(0xffcc8b, 1.18, 3.5, 0, 1.72);
      } else if (id === 'halo-orb') {
        addCylinder(0.25, 0.31, 0.060, 0x1a2632, 0, 0.030);
        addTaperedSupport([0, 0.055, 0], [0, 0.40, 0], 0.080, 0.12, 0x354a59, { metalness: 0.36, roughness: 0.36 });
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 18), makeMat({ color: 0xbff6ff, emissive: 0x53d7ff, emissiveIntensity: 0.82, transparent: true, opacity: 0.62, roughness: 0.18 }));
        orb.position.y = 0.67;
        orb.userData.float = opts.ghost ? null : { baseY: 0.67, amount: 0.018, speed: 0.85, phase: 0.5 };
        group.add(orb);
        addRing(0.42, 0.018, 0.67, 0x67eaff, [0, 0, Math.PI / 2]);
        addRing(0.36, 0.010, 0.67, 0xff7fd2, [Math.PI / 2, 0, 0]);
        addFixtureLight(0x6edfff, 1.28, 3.5, 0, 0.70);
      } else if (id === 'flex-uplighter') {
        addCylinder(0.24, 0.29, 0.060, 0x1a2430, 0, 0.030);
        addSupport([0, 0.055, 0], [0, 0.68, 0], 0.040, 0x3a4753, { metalness: 0.42, roughness: 0.34 });
        addJoint(0.068, 0, 0.68, 0, 0x647785);
        addSupport([0, 0.68, 0], [0.38, 1.24, 0], 0.043, 0x4a5966, { metalness: 0.44, roughness: 0.34 });
        addJoint(0.072, 0.38, 1.24, 0, 0x6a7c88);
        addTaperedSupport([0.38, 1.24, 0], [0.64, 1.34, 0], 0.13, 0.075, 0x2b3945, { emissive: 0x7046d9, emissiveIntensity: 0.26 });
        addJoint(.078,.64,1.34,0,0xb69bff,{emissive:0xb69bff,emissiveIntensity:1.2});
        addFixtureLight(0xa783ff, 1.10, 3.3, 0.62, 1.30);
      } else if (id === 'ambient-pylon') {
        addCylinder(0.20, 0.24, 0.060, 0x172531, 0, 0.030);
        addBox(0.21, 1.46, 0.21, 0x1c3c47, 0, 0.76, 0, { emissive: 0x1c7b75, emissiveIntensity: 0.20, roughness: 0.30 });
        [0.28, 0.76, 1.24].forEach((y, index) => {
          const color = [0x4fe5b3, 0x63dfff, 0xbf8cff][index];
          const pulse = addGlow(0.13, 0.18, 0.014, 0, y, -0.112, color);
          if (!opts.ghost) pulse.userData.blink = 0.65 + index * 0.24;
        });
        addBox(0.24, 0.055, 0.24, 0x263f4a, 0, 1.52, 0, { emissive: 0x75f0cf, emissiveIntensity: 0.30 });
        addFixtureLight(0x5be6c0, 0.92, 3.0, 0, 0.92);
      } else if (id === 'task-lamp') {
        addCylinder(0.14, 0.17, 0.035, 0x1e2d38, 0, 0.018);
        addSupport([0, 0.032, 0], [0, 0.20, 0], 0.026, 0x425461, { metalness: 0.38, roughness: 0.36 });
        addSupport([0, 0.20, 0], [0.20, 0.45, 0], 0.030, 0x526773, { metalness: 0.38, roughness: 0.36 });
        addJoint(0.045, 0.20, 0.45, 0, 0x657884);
        addTaperedSupport([0.20, 0.45, 0], [0.36, 0.40, 0], 0.11, 0.060, 0x283b49, { emissive: 0xffad5c, emissiveIntensity: 0.20 });
        addJoint(.060,.36,.40,0,0xffd39a,{emissive:0xffd39a,emissiveIntensity:1.2});
        addFixtureLight(0xffcb8a, 0.55, 1.6, 0.35, 0.39);
      } else if (id === 'focus-light-bar') {
        addBox(0.66, 0.060, 0.16, 0x243542, 0, 0.030);
        [-0.28, 0.28].forEach(x => addBox(0.040, 0.27, 0.050, 0x3e5361, x, 0.165, 0, { metalness: 0.32, roughness: 0.38 }));
        addBox(0.80, 0.065, 0.080, 0x263946, 0, 0.32, 0, { emissive: 0x74ddff, emissiveIntensity: 0.32 });
        addGlow(0.70, 0.016, 0.048, 0, 0.285, 0, 0xc3f4ff);
        addFixtureLight(0xaeeeff, 0.46, 1.5, 0, 0.29, -0.05);
      } else if (id === 'desk-mat') {
        addBox(spec.w, 0.010, spec.d, spec.color, 0, 0.005);
        addGlow(spec.w - 0.08, 0.006, 0.014, 0, 0.010, -spec.d * 0.40, 0x8858ff);
        addGlow(spec.w - 0.08, 0.006, 0.014, 0, 0.010, spec.d * 0.40, 0x3fe9d3);
      } else if (id === 'tower-stack') {
        [-0.13, 0.13].forEach((x, index) => {
          addBox(0.22, 0.44 + index * 0.06, 0.30, 0x1e2733, x, 0.22 + index * 0.03);
          addBox(0.17, 0.28, 0.012, 0x111820, x, 0.25 + index * 0.03, -0.157);
          [0, 1, 2].forEach(row => addGlow(0.13, 0.022, 0.008, x, 0.15 + row * 0.08 + index * 0.03, -0.166, row === 1 ? 0xff6ed5 : 0x61dfff));
          addCylinder(0.038, 0.038, 0.012, 0x334252, x, 0.37 + index * 0.04, -0.17).rotation.x = Math.PI / 2;
        });
      } else if (id === 'aquarium') {
        addBox(spec.w, 0.035, spec.d, 0x172432, 0, 0.018);
        addBox(spec.w, 0.035, spec.d, 0x172432, 0, spec.h - 0.018);
        [-1, 1].forEach(side => addBox(0.028, spec.h, spec.d, 0x172432, side * (spec.w / 2 - 0.014), spec.h / 2));
        [-1, 1].forEach(side => addBox(spec.w, spec.h, 0.016, 0x7ceaff, 0, spec.h / 2, side * (spec.d / 2 - 0.008), { transparent: true, opacity: 0.28, emissive: 0x246b88, emissiveIntensity: 0.32 }));
        addBox(spec.w - 0.07, 0.035, spec.d - 0.06, 0x2d6e75, 0, 0.058);
        [-0.12, 0.05, 0.16].forEach((x, index) => addCylinder(0.012, 0.022, 0.12 + index * 0.02, 0x49b477, x, 0.12 + index * 0.01, 0.02));
        [-0.10, 0.12].forEach((x, index) => {
          const fish = addBox(0.065, 0.026, 0.018, index ? 0xffb763 : 0x9bdcff, x, 0.16 + index * 0.04, -0.07);
          fish.userData.swim = opts.ghost ? null : { baseX: x, baseY: 0.16 + index * 0.04, baseZ: -0.07, spanX: 0.14, spanZ: 0.028, bob: 0.014, speed: 0.78 + index * 0.16, phase: index * 2.4 };
          const tailX = x - (index ? 0.042 : -0.042);
          const tail = addBox(0.022, 0.034, 0.012, fish.material.color, tailX, 0.16 + index * 0.04, -0.07);
          tail.userData.swim = opts.ghost ? null : { baseX: tailX, baseY: 0.16 + index * 0.04, baseZ: -0.07, spanX: 0.14, spanZ: 0.028, bob: 0.014, speed: 0.78 + index * 0.16, phase: index * 2.4 };
          tail.userData.wag = opts.ghost ? null : { speed: 4.2 + index, phase: index, amount: 0.28 };
        });
      } else if (id === 'chair-upgrade') {
        addCylinder(0.34, 0.38, 0.035, 0x15212d, 0, 0.018);
        addRing(0.31, 0.024, 0.040, 0x68dfff);
        addRing(0.23, 0.012, 0.053, 0xff78d7);
        [-0.22, 0.22].forEach(x => addGlow(0.12, 0.026, 0.05, x, 0.05, 0, 0x68dfff));
      } else if (id === 'keyboard-glow') {
        addBox(spec.w, 0.026, spec.d, spec.color, 0, 0.013);
        const keys = surfaceTexture(704, 192, ctx => {
          ctx.fillStyle = '#17212b'; ctx.fillRect(0, 0, 704, 192);
          for (let row = 0; row < 3; row += 1) for (let col = 0; col < 11; col += 1) {
            const x = 5 + col * 63; const y = 5 + row * 62;
            ctx.fillStyle = ['#f07ac9', '#75dce8', '#a4dd82'][(col + row) % 3]; ctx.fillRect(x, y, 54, 50);
            ctx.fillStyle = '#27343c'; ctx.fillRect(x + 3, y + 3, 48, 42);
            ctx.fillStyle = '#d8e9e8'; ctx.font = 'bold 15px sans-serif'; ctx.fillText(['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'][row][col] || (row === 2 && col === 10 ? 'ENT' : '.'), x + 7, y + 20);
          }
        });
        addBox(0.628, 0.017, 0.169, 0xffffff, 0, 0.033, -0.003, { map: keys, roughness: 0.42 });
      } else if (id === 'mini-rack') {
        [-1, 1].forEach(side => [-1, 1].forEach(depth => addBox(0.025, spec.h, 0.025, 0x263545, side * 0.17, spec.h / 2, depth * 0.13)));
        const rackFace = surfaceTexture(512, 128, ctx => {
          ctx.fillStyle = '#101c26'; ctx.fillRect(0, 0, 512, 128);
          ctx.fillStyle = '#334b58'; for (let x = 22; x < 280; x += 16) ctx.fillRect(x, 24, 8, 40);
          ctx.fillStyle = '#a6c5c7'; ctx.font = 'bold 18px sans-serif'; ctx.fillText('UPTIME  /  NODE', 22, 103);
          ctx.fillStyle = '#7896a1'; ctx.fillRect(345, 27, 112, 42); ctx.fillStyle = '#13232b'; ctx.fillRect(350, 32, 102, 32);
          ctx.fillStyle = '#6ae8b9'; for (let x = 360; x < 448; x += 20) ctx.fillRect(x, 42, 10, 10);
        });
        [0.10, 0.27, 0.44].forEach((y, row) => {
          addBox(0.32, 0.105, 0.025, 0xffffff, 0, y, -0.15, { map: rackFace });
          const activity = addGlow(0.22, 0.018, 0.008, -0.035, y, -0.164, row === 1 ? 0xff71d2 : 0x69dcff);
          if (!opts.ghost) activity.userData.blink = 1.2 + row * 0.45;
        });
        addBox(0.34, 0.018, 0.28, 0x28394b, 0, 0.02);
      } else if (id === 'coffee-drone') {
        addCylinder(0.13, 0.15, 0.030, 0x17222e, 0, 0.015);
        const mug = addCylinder(0.065, 0.072, 0.115, 0xf1f6ff, 0, 0.088, 0.01);
        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.037, 0.010, 8, 16, Math.PI), makeMat({ color: 0xf1f6ff })); handle.position.set(0.071, 0.09, 0.01); handle.rotation.y = Math.PI / 2; group.add(handle);
        addBox(0.18, 0.025, 0.10, 0x263846, 0, 0.22);
        [-0.14, 0.14].forEach(x => addCylinder(0.055, 0.055, 0.009, 0x62e4ff, x, 0.22, 0, { emissive: 0x62e4ff, emissiveIntensity: 0.44 }).rotation.x = Math.PI / 2);
        [-0.14, 0.14].forEach((x, index) => {
          const rotor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.008, 0.026), makeMat({ color: 0x74eaff, emissive: 0x3ca4d0, emissiveIntensity: 0.34, transparent: true, opacity: 0.72 }));
          rotor.position.set(x, 0.245, 0);
          rotor.userData.spin = opts.ghost ? 0 : 2.8 + index * 0.5;
          group.add(rotor);
        });
        addCylinder(.058,.058,.003,0x503021,0,.146,.01);
        for(const x of [-.14,.14]){
          addSupport([0,.219,0],[x,.224,0],.013,0x4e626a);
          addCylinder(.017,.023,.026,0x344858,x,.236);
        }
      } else if (id === 'desk-bonsai') {
        addBox(.22,.068,.15,0x455a62,0,.049);
        for(const x of [-.075,.075])addBox(.032,.018,.11,0x303941,x,.009);
        addBox(.195,.010,.128,0x513e32,0,.085);
        addTaperedSupport([-.034,.083,0],[.015,.20,0],.021,.037,0x76513a);
        addTaperedSupport([.015,.19,0],[-.020,.31,-.012],.014,.024,0x80563c);
        for(const [x,y,z,spread] of [[-.095,.245,.012,.082],[.088,.286,-.018,.075],[-.028,.345,-.024,.072]]){
          addTaperedSupport([0,y-.08,0],[x,y,z],.008,.019,0x80563c);
          const foliage=addJoint(spread,x,y,z,0x39774f);foliage.scale.set(1.1,.44,.86);
          const tips=addJoint(spread*.73,x-.015,y+.014,z+.018,0x609557);tips.scale.set(1,.37,.88);
        }
      } else if (id === 'projector-pad') {
        addCylinder(0.15, 0.18, 0.045, 0x172431, 0, 0.023, 0, { emissive: 0x123245, emissiveIntensity: 0.30 });
        addCylinder(0.070, 0.095, 0.10, 0x263b4d, 0, 0.095);
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.16, 0.34, 16, 1, true), makeMat({ color: 0x74eaff, transparent: true, opacity: 0.16, emissive: 0x45b9e8, emissiveIntensity: 0.24, depthWrite: false })); beam.position.y = 0.29; group.add(beam);
        const holo = new THREE.Mesh(new THREE.TorusKnotGeometry(0.07, 0.012, 40, 8), makeMat({ color: 0x88ecff, emissive: 0x61dfff, emissiveIntensity: 0.56, roughness: 0.28 })); holo.scale.y = 0.65; holo.position.y = 0.43; holo.userData.float = opts.ghost ? null : { baseY: 0.43, amount: 0.030, speed: 1.1, phase: 0.5 }; holo.userData.spin = opts.ghost ? 0 : 0.38; group.add(holo);
      } else if (id === 'holo-globe') {
        addCylinder(0.18, 0.25, 0.12, 0x192735, 0, 0.06);
        addCylinder(0.065, 0.12, 0.38, 0x273c4c, 0, 0.25);
        addGlow(0.20, 0.018, 0.20, 0, 0.13, 0, 0x5fe6ff);
        const orbital = new THREE.Group();
        orbital.position.y = 0.73;
        orbital.userData.spin = opts.ghost ? 0 : 0.42;
        group.add(orbital);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.25, 24, 18), makeMat({ color: 0x7ceaff, transparent: true, opacity: 0.36, emissive: 0x55ccff, emissiveIntensity: 0.62, depthWrite: false }));
        orb.scale.y = 1.18;
        orbital.add(orb);
        const equator = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.012, 10, 32), makeMat({ color: 0x77e9ff, emissive: 0x77e9ff, emissiveIntensity: 0.62, roughness: 0.28 }));
        equator.rotation.x = Math.PI / 2;
        orbital.add(equator);
        const meridian = equator.clone();
        meridian.rotation.set(Math.PI / 2, 0, Math.PI / 5);
        orbital.add(meridian);
        const accentRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.010, 10, 28), makeMat({ color: 0xff82d7, emissive: 0xff82d7, emissiveIntensity: 0.52, roughness: 0.28 }));
        accentRing.rotation.set(0, Math.PI / 2, Math.PI / 6);
        orbital.add(accentRing);
      } else if (id === 'led-strip') {
        addBox(spec.w, 0.022, spec.d, 0x1b2634, 0, 0.011);
        addGlow(spec.w - 0.08, 0.014, 0.038, 0, 0.025, 0, 0x7c4dff);
        [-0.42, 0, 0.42].forEach(x => addGlow(0.18, 0.016, 0.046, x, 0.027, 0, x === 0 ? 0x68e9ff : 0xff72cf));
      } else if (id === 'floor-runner') {
        const weave=surfaceTexture(192,384,(ctx,w,h)=>{
          ctx.fillStyle='#354453';ctx.fillRect(0,0,w,h);
          for(let y=0;y<h;y+=4){ctx.fillStyle=y%8?'#435565':'#293846';ctx.fillRect(0,y,w,1);}
          for(let x=0;x<w;x+=6){ctx.fillStyle='#a7b6b524';ctx.fillRect(x,0,1,h);}
          for(let x of [7,14,w-9,w-16]){ctx.fillStyle='#b7a884';ctx.fillRect(x,0,2,h);}
        });
        addBox(spec.w, 0.020, spec.d, 0xffffff, 0, 0.010,0,{map:weave,roughness:.98});
        [-1, 1].forEach(side => addGlow(0.035, 0.012, spec.d - 0.12, side * (spec.w / 2 - 0.045), 0.024, 0, 0x4de4d0));
        for (let z = -0.8; z <= 0.8; z += 0.4) addBox(0.62, 0.012, 0.045, 0x344a5b, 0, 0.024, z);
      } else if (id === 'hex-rug') {
        const rug = new THREE.Mesh(new THREE.CylinderGeometry(spec.w / 2, spec.w / 2, 0.022, 6), makeMat({ color: 0x27394a })); rug.rotation.y = Math.PI / 6; rug.position.y = 0.011; group.add(rug);
        const inset = new THREE.Mesh(new THREE.CylinderGeometry(spec.w * 0.36, spec.w * 0.36, 0.010, 6), makeMat({ color: 0x42657c, emissive: 0x214a61, emissiveIntensity: 0.18 })); inset.rotation.y = Math.PI / 6; inset.position.y = 0.027; group.add(inset);
        addRing(0.30, 0.010, 0.035, 0x72dfff);
      } else if (id === 'light-grid') {
        addBox(spec.w, 0.016, spec.d, 0x192634, 0, 0.008);
        for (let x = -0.40; x <= 0.40; x += 0.40) for (let z = -0.32; z <= 0.32; z += 0.32) addGlow(0.26, 0.012, 0.20, x, 0.020, z, (x === 0 && z === 0) ? 0xff70d2 : 0x64e5ff);
      } else if (id === 'floor-bot') {
        addBox(spec.w, 0.05, spec.d, 0x161e27, 0, 0.025);
        addBox(0.52, 0.10, 0.10, 0x2a3642, 0, 0.08, -0.13, { emissive: 0x143049, emissiveIntensity: 0.24 });
        addGlow(0.42, 0.014, 0.17, 0, 0.057, 0.08, 0x63dfff);
        [-0.27, 0.27].forEach(x => addGlow(0.06, 0.024, 0.06, x, 0.055, -0.12, 0x7bffc6));
      } else if (id === 'parts-bins') {
        [-0.24, 0.24].forEach(x => addBox(0.025, spec.h, 0.025, 0x263442, x, spec.h / 2));
        const binLabel = surfaceTexture(256, 128, ctx => {
          ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 256, 128);
          ctx.fillStyle = '#e3e7e3'; ctx.fillRect(38, 28, 180, 70);
          ctx.fillStyle = '#273943'; ctx.font = 'bold 20px sans-serif'; ctx.fillText('PARTS', 52, 54);
          for (let x = 52; x < 185; x += 7) ctx.fillRect(x, 64, x % 3 ? 3 : 5, 20);
        });
        [0.08, 0.22, 0.36].forEach((y, row) => {
          addBox(spec.w, 0.020, spec.d, 0x324452, 0, y - 0.065);
          [-0.12, 0.12].forEach((x, col) => addBox(0.19, 0.10, 0.18, [0xffc66f, 0x64dfff, 0x83dc90][(row + col) % 3], x, y, -0.035, { map: binLabel, roughness: 0.58 }));
        });
      } else if (id === 'retro-console') {
        addBox(spec.w, 0.32, spec.d, 0x292633, 0, 0.16);
        addBox(spec.w * 0.91, 0.22, spec.d * 0.66, 0x333347, 0, 0.44, spec.d * 0.12);
        const tube = surfaceTexture(160,100,(ctx,w,h) => {
          ctx.fillStyle='#10182c';ctx.fillRect(0,0,w,h);
          ctx.fillStyle='#f0a76d';ctx.fillRect(62,24,36,18);
          for(let i=0;i<12;i++){const x=i*15,height=9+(i*17)%27;
            ctx.fillStyle='#374663';ctx.fillRect(x,65-height,13,height);
            ctx.fillStyle='#89c4c7';ctx.fillRect(x+3,65-height+3,3,3);}
          ctx.fillStyle='#d4729a';for(let y=66;y<100;y+=7)ctx.fillRect(0,y,w,1);
        });
        const screen = addBox(0.34, 0.24, 0.028, 0x08111a, 0, 0.53, -spec.d / 2 - 0.012, { emissive: 0x17445a, emissiveIntensity: 0.36 }); screen.rotation.x = -0.18;
        if(tube){screen.material.color.setHex(0xffffff);screen.material.map=tube;screen.material.emissiveMap=tube;}
        addBox(0.42, 0.10, 0.24, 0x36425d, 0, 0.43, -0.02); group.children[group.children.length - 1].rotation.x = -0.20;
        addCylinder(0.030, 0.030, 0.045, 0xff6acb, -0.11, 0.50, -0.09).rotation.x = Math.PI / 2;
        [0xffd76e, 0x6de7ff, 0x80ef87].forEach((color, index) => addCylinder(0.025, 0.025, 0.018, color, 0.08 + index * 0.06, 0.49, -0.09, { emissive: color, emissiveIntensity: 0.38 }).rotation.x = Math.PI / 2);
        addBox(0.30, 0.08, 0.30, 0x1d2434, 0, 0.04);
      } else if (id === 'bookcase') {
        [-1, 1].forEach(side => addBox(0.06, spec.h, spec.d, 0x322b24, side * (spec.w / 2 - 0.03), spec.h / 2));
        [0.07, 0.38, 0.69, 1.00, 1.25].forEach((y, row) => { addBox(spec.w, 0.045, spec.d, 0x493a2c, 0, y); if (row < 4) for (let book = 0; book < 5; book += 1) addBox(0.075, 0.20 + ((book + row) % 2) * 0.05, 0.18, [0x5b82a4, 0xd06b72, 0xd4b86d, 0x60966e, 0x7968a8][(book + row) % 5], -0.28 + book * 0.13, y + 0.12, -0.02); });
        addBox(spec.w, spec.h, 0.028, 0x2a241e, 0, spec.h / 2, spec.d / 2 - 0.014);
      } else if (id === 'model-sat') {
        addCylinder(0.15, 0.19, 0.08, 0x24313f, 0, 0.04);
        addCylinder(0.026, 0.040, 0.28, 0xabb9c8, 0, 0.20);
        addBox(0.15, 0.10, 0.10, 0x71dfff, 0, 0.37, 0, { emissive: 0x28739c, emissiveIntensity: 0.24 });
        [-1, 1].forEach(side => { addBox(0.22, 0.026, 0.11, 0x5a8eb4, side * 0.20, 0.37, 0, { emissive: 0x24608a, emissiveIntensity: 0.22 }); addGlow(0.16, 0.010, 0.018, side * 0.20, 0.39, -0.062, 0x79e8ff); });
        const dish = new THREE.Mesh(new THREE.SphereGeometry(0.10, 16, 10, 0, TAU, 0, Math.PI / 2), makeMat({ color: 0xe5edf5, metalness: 0.65, roughness: 0.28 })); dish.position.set(0, 0.48, 0); dish.rotation.x = -0.45; dish.userData.spin = opts.ghost ? 0 : 0.16; group.add(dish);
      } else if (id === 'cold-spares') {
        addBox(spec.w, spec.h, spec.d, 0x1d2a35, 0, spec.h / 2);
        [-0.145, 0.145].forEach((x, door) => {
          addBox(0.27, 0.92, 0.018, 0x2e4150, x, 0.55, -spec.d / 2 - 0.011);
          for (let y = 0.20; y < 0.82; y += 0.10) addBox(0.16, 0.012, 0.008, 0x101a22, x, y, -spec.d / 2 - 0.024);
          addCylinder(0.016, 0.016, 0.020, 0xc8d5df, x + (door ? -0.08 : 0.08), 0.54, -spec.d / 2 - 0.034).rotation.x = Math.PI / 2;
        });
        addGlow(0.40, 0.018, 0.012, 0, 0.99, -spec.d / 2 - 0.024, 0x6be2ff);
      } else if (id === 'server-island') {
        addBox(spec.w, 0.055, spec.d, 0x15222c, 0, 0.028);
        [-1, 1].forEach(side => [-1, 1].forEach(depth => addBox(0.040, spec.h - 0.10, 0.040, 0x314352, side * (spec.w / 2 - 0.045), (spec.h - 0.10) / 2 + 0.055, depth * (spec.d / 2 - 0.045))));
        [0.18, 0.38, 0.58, 0.78, 0.98].forEach((y, row) => {
          addBox(spec.w - 0.12, 0.12, 0.030, 0x101a22, 0, y, -spec.d / 2 - 0.016);
          const status = addGlow(spec.w * 0.48, 0.014, 0.010, -0.06, y, -spec.d / 2 - 0.036, row === 2 ? 0xffc46c : 0x64e8c4);
          if (!opts.ghost) status.userData.blink = 0.95 + row * 0.18;
          addCylinder(0.018, 0.018, 0.014, 0x405465, spec.w * 0.30, y, -spec.d / 2 - 0.036).rotation.x = Math.PI / 2;
        });
        addBox(spec.w * 0.78, 0.034, spec.d * 0.78, 0x29404f, 0, spec.h - 0.038);
        addGlow(spec.w * 0.52, 0.014, 0.028, 0, spec.h - 0.015, -spec.d * 0.24, 0x6ae7ff);
      } else if (id === 'uplink-radio') {
        addBox(spec.w, 0.12, spec.d, 0x1e2b37, 0, 0.06);
        const radioFace = surfaceTexture(512, 256, ctx => {
          ctx.fillStyle = '#111c25'; ctx.fillRect(0, 0, 512, 256);
          ctx.fillStyle = '#a9c7c9'; ctx.font = 'bold 23px sans-serif'; ctx.fillText('UPLINK  /  TRANSCEIVER', 25, 42);
          ctx.fillStyle = '#41616a'; for (let y = 75; y < 205; y += 14) for (let x = 26; x < 180; x += 14) ctx.fillRect(x, y, 7, 7);
          ctx.strokeStyle = '#79dcca'; ctx.lineWidth = 3; ctx.strokeRect(225, 80, 250, 94);
          ctx.fillStyle = '#8fe9d7'; ctx.font = 'bold 25px monospace'; ctx.fillText('145.800', 246, 121);
          ctx.font = '16px sans-serif'; ctx.fillText('MHz  /  SIGNAL', 246, 151);
        });
        addBox(spec.w * 0.72, 0.20, 0.040, 0xffffff, -0.04, 0.20, -spec.d / 2 - 0.022, { map: radioFace });
        addGlow(spec.w * 0.38, 0.026, 0.012, -0.08, 0.20, -spec.d / 2 - 0.046, 0x65e6ff);
        [-0.11, 0.03, 0.15].forEach((x, index) => {
          const knob = addCylinder(0.030, 0.030, 0.022, index === 1 ? 0xffc76a : 0x718e9f, x, 0.12, -spec.d * 0.23);
          knob.rotation.x = Math.PI / 2;
        });
        const mast = addCylinder(0.018, 0.024, 0.30, 0x8ba4af, spec.w * 0.30, 0.27, 0.02);
        mast.rotation.z = -0.14;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.010, 8, 24), makeMat({ color: 0x6ce9ff, emissive: 0x52b8d4, emissiveIntensity: 0.44, roughness: 0.24 }));
        ring.position.set(spec.w * 0.30, 0.43, 0.02);
        ring.rotation.x = Math.PI / 2;
        ring.userData.spin = opts.ghost ? 0 : 0.55;
        group.add(ring);
      } else if (id === 'ops-workbench') {
        const topY = spec.h - 0.045;
        addBox(spec.w, 0.09, spec.d, 0x4f5d58, 0, topY);
        addBox(spec.w - 0.10, 0.026, spec.d - 0.10, 0x7d6850, 0, topY + 0.052).userData.supportSurface = true;
        [-1, 1].forEach(side => {
          addBox(0.08, topY - 0.12, 0.08, 0x23313c, side * (spec.w / 2 - 0.09), (topY - 0.12) / 2);
          addBox(0.10, 0.05, spec.d - 0.04, 0x18232c, side * (spec.w / 2 - 0.09), 0.03);
        });
        addBox(spec.w - 0.26, 0.038, spec.d - 0.18, 0x253641, 0, 0.22);
        addBox(spec.w * 0.72, 0.42, 0.045, 0x1b2b34, 0, topY + 0.24, spec.d / 2 - 0.05);
        [-0.42, -0.21, 0.02, 0.25, 0.46].forEach((x, index) => {
          addCylinder(0.026, 0.026, 0.020, index % 2 ? 0x6ee5ff : 0xffc56e, x, topY + 0.21, spec.d / 2 - 0.085).rotation.x = Math.PI / 2;
        });
        addGlow(spec.w * 0.42, 0.020, 0.026, 0, topY + 0.48, spec.d / 2 - 0.082, 0x68e5ff);
      } else if (id === 'sidecar-table') {
        const topY = spec.h - 0.035;
        addBox(spec.w, 0.07, spec.d, 0x465562, 0, topY).userData.supportSurface = true;
        addBox(spec.w - 0.16, 0.43, spec.d - 0.10, 0x263541, 0, topY - 0.25);
        [-0.11, 0.11].forEach(y => addBox(spec.w - 0.28, 0.024, 0.020, 0x91a8b7, 0, 0.43 + y, -spec.d / 2 - 0.012));
        [-1, 1].forEach(x => [-1, 1].forEach(z => {
          const casterX = x * (spec.w / 2 - 0.11);
          const casterZ = z * (spec.d / 2 - 0.11);
          addBox(0.06, 0.12, 0.06, 0x202d36, casterX, 0.125, casterZ);
          addCylinder(0.055, 0.055, 0.035, 0x151e26, casterX, 0.035, casterZ);
          addCylinder(0.025, 0.025, 0.040, 0x67dfff, casterX, 0.050, casterZ, { emissive: 0x2d7e9b, emissiveIntensity: 0.28 });
        }));
      } else if (id === 'display-shelf') {
        [-1, 1].forEach(x => [-1, 1].forEach(z => addBox(0.055, spec.h, 0.055, 0x263946, x * (spec.w / 2 - 0.045), spec.h / 2, z * (spec.d / 2 - 0.04))));
        [0.10, 0.54, 0.98, 1.40].forEach((y, index) => {
          addBox(spec.w, 0.05, spec.d, index === 3 ? 0x536c75 : 0x344b56, 0, y).userData.supportSurface = index === 3;
          if (index < 3) addGlow(spec.w * 0.62, 0.014, 0.020, 0, y + 0.033, -spec.d * 0.34, index === 1 ? 0xff78d4 : 0x67e7ff);
        });
        [0.29, 0.72, 1.16].forEach((y, row) => {
          addBox(0.24, 0.16, 0.18, row === 1 ? 0x34213e : 0x1b2934, -0.22, y, 0.02);
          addBox(0.17, 0.12, 0.16, row === 2 ? 0x4a5e3d : 0x243c49, 0.22, y, -0.04);
        });
        addGlow(spec.w * 0.50, 0.018, 0.024, 0, 1.445, -spec.d * 0.30, 0x70edff);
      } else if (id === 'lab-shelving') {
        [-1, 1].forEach(x => [-1, 1].forEach(z => addBox(0.065, spec.h, 0.065, 0x27353e, x * (spec.w / 2 - 0.055), spec.h / 2, z * (spec.d / 2 - 0.05))));
        [0.10, 0.45, 0.80, 1.25].forEach((y, row) => {
          addBox(spec.w, 0.055, spec.d, row === 3 ? 0x52636a : 0x34464f, 0, y).userData.supportSurface = row === 3;
          if (row < 3) {
            [-0.42, -0.14, 0.14, 0.42].forEach((x, column) => addBox(0.20, 0.15, 0.20, [0xffc46d, 0x67dfff, 0x83e59a, 0xc49cff][(row + column) % 4], x, y + 0.10, 0.02));
          }
        });
        addBox(spec.w * 0.78, 0.32, 0.035, 0x1a2a33, 0, 1.03, spec.d / 2 - 0.035);
        [-0.34, 0, 0.34].forEach((x, index) => addGlow(0.12, 0.018, 0.016, x, 1.05, spec.d / 2 - 0.060, index === 1 ? 0xff7bd2 : 0x69e7ff));
      } else {
        addBox(spec.w, spec.h, spec.d, spec.color);
      }
    }

    createPlacedPropDecoration(id, zone, placement, opts = {}) {
      const safeZone = this.normalizePlacementZone(zone);
      const baseId = getDecorBaseId(id);
      const spec = this.getPlacedPropSpec(id);
      const pos = this.decorPlacementToWorld(safeZone, placement);
      const group = new this.THREE.Group();
      group.position.set(pos.x, pos.y, pos.z);
      group.rotation.y = pos.rotationY || 0;
      group.userData.decorId = id;
      group.userData.placementZone = safeZone;
      this.buildCanonicalPropModel(group, id, spec, opts);
      if (!opts.ghost) this.applyFixtureLightSettings(group, id);
      if (opts.ghost) {
        this.applyDecorGhost(group);
      } else if (opts.selectable !== false) {
        this.registerSelectableDecor(group, { id, zone: safeZone, placement: Object.assign({}, placement) });
      }
      if (!opts.ghost && baseId === 'ops-workbench') {
        this.visualQATargets.furniture = { x: pos.x, y: pos.y + 0.62, z: pos.z };
      }
      if (!opts.ghost && baseId === 'sidecar-table') {
        this.visualQATargets.sidecarTable = { x: pos.x, y: pos.y + 0.39, z: pos.z };
      }
      if (!opts.ghost && baseId === 'ambient-pylon') {
        this.visualQATargets.lighting = { x: pos.x, y: pos.y + 0.82, z: pos.z };
      }
      if (!opts.ghost && safeZone === 'floor') {
        const placementOptions = { id: `decor:${id}`, label: id, decorId: id };
        const footprint = this.getPlacementFootprint(safeZone, id, placement);
        if (this.isSolidFloorProp(id)) this.addObstacle(footprint.x, footprint.z, footprint.halfWidth * 2, footprint.halfDepth * 2, 0.10, pos.rotationY || 0, placementOptions);
        else if (this.isPlacementBlockingFloorProp(id)) this.addPlacementObstacle(footprint.x, footprint.z, footprint.halfWidth * 2, footprint.halfDepth * 2, 0.10, pos.rotationY || 0, placementOptions);
      }
      this.root.add(group);
      if (!opts.ghost && baseId === 'uplink-radio' && this.getPlacementValidity(safeZone, id, placement).valid) {
        group.userData.interactionStation = 'uplinkRadio';
        this.registerWorldStation({
          id: 'uplinkRadio', label: 'Uplink Radio', decorId: id,
          x: pos.x, y: pos.y + spec.h / 2, z: pos.z,
          yaw: pos.rotationY || 0, radius: 0.85
        });
      }
      return group;
    }

    addDecorMoveHitbox(id, zone, placement, size = {}) {
      const THREE = this.THREE;
      if (!THREE || !id || !placement) return null;
      const safeZone = this.normalizePlacementZone(zone);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
      let mesh = null;
      if (safeZone === 'wall') {
        const spec = this.getWallPlacedDecorSpec(id);
        const pos = this.wallPlacementToWorld(placement);
        mesh = new THREE.Mesh(new THREE.BoxGeometry(size.w || spec.w || 1, size.h || spec.h || 0.7, size.d || 0.12), mat);
        const offset = 0.045;
        mesh.position.set(
          pos.x + (pos.face === 'left' ? offset : pos.face === 'right' ? -offset : 0),
          pos.y,
          pos.z + (pos.face === 'back' ? offset : pos.face === 'front' ? -offset : 0)
        );
        mesh.rotation.y = pos.rotationY || 0;
      } else {
        const bounds = this.getPropModelBounds(id);
        const pos = this.decorPlacementToWorld(safeZone, placement);
        const footprint = this.getPlacementFootprint(safeZone, id, placement);
        const h = size.h || Math.max(0.16, bounds.maxY - bounds.minY);
        mesh = new THREE.Mesh(new THREE.BoxGeometry(size.w || bounds.width, h, size.d || bounds.depth), mat);
        mesh.position.set(footprint.x, pos.y + bounds.minY + h / 2, footprint.z);
        mesh.rotation.y = pos.rotationY || 0;
      }
      mesh.renderOrder = -100;
      mesh.userData.isDecorMoveHitbox = true;
      this.root.add(mesh);
      this.registerSelectableDecor(mesh, { id, zone: safeZone, placement: Object.assign({}, placement) });
      return mesh;
    }

    addPlacedPropDecoration(id, zone, placement) {
      return this.createPlacedPropDecoration(id, zone, placement, { ghost: false });
    }

    addPlacedWallDecoration(id, placement) {
      return this.createPlacedWallDecoration(id, placement, { ghost: false });
    }

    getManualDecorPlacement(id) {
      const zone = this.getDecorPlacementZone(id);
      return { zone, placement: (((this.state.placements || {})[zone] || {})[id]) || null };
    }

    getDefaultDecorPlacement(id, zone = null) {
      const safeZone = zone ? this.normalizePlacementZone(zone) : this.getDecorPlacementZone(id);
      const baseId = getDecorBaseId(id);
      const lightingMatch = /^lighting:[a-z0-9-]+:(\d+)$/.exec(String(id || ''));
      const lightingIndex = Math.max(0, Math.min(3, Number(lightingMatch?.[1] || 1) - 1));
      const wallDefaults = {
        'neon-sign': { x: 0.50, y: 0.70, face: 'back' },
        'plant-wall': { x: 0.16, y: 0.46, face: 'back' },
        'wall-monitor': { x: 0.30, y: 0.50, face: 'back' },
        'framed-cert': { x: 0.43, y: 0.44, face: 'right' },
        'server-poster': { x: 0.45, y: 0.43, face: 'left' },
        'moon-window': { x: 0.20, y: 0.49, face: 'front' },
        'uplink-map': { x: 0.22, y: 0.37, face: 'back' },
        'award-shelf': { x: 0.61, y: 0.36, face: 'right' },
        'maintenance-clock': { x: 0.66, y: 0.62, face: 'left' },
        'fiber-art': { x: 0.30, y: 0.45, face: 'left' },
        'incident-board': { x: 0.76, y: 0.43, face: 'right' },
        'snack-shelf': { x: 0.18, y: 0.28, face: 'right' },
        'ops-beacon': { x: 0.86, y: 0.62, face: 'left' },
        'runbook-board': { x: 0.54, y: 0.48, face: 'front' }
      };
      const deskDefaults = {
        'desk-mat': { x: 0.56, y: 0.66, rotation: 0 },
        'tower-stack': { x: 0.16, y: 0.18, rotation: 0 },
        'aquarium': { x: 0.98, y: 0.14, rotation: 0 },
        'keyboard-glow': { x: 0.53, y: 0.54, rotation: 0 },
        'mini-rack': { x: 1.0, y: 0.24, rotation: 0 },
        'coffee-drone': { x: 0.30, y: 0.02, rotation: 0 },
        'desk-bonsai': { x: 0.96, y: 0.45, rotation: 0 },
        'projector-pad': { x: 0.10, y: 0.38, rotation: 0 },
        'lava-lamp': { x: 0.03, y: 0.02, rotation: 0 },
        'task-lamp': { x: 0.10, y: 0.78, rotation: 0 },
        'focus-light-bar': { x: 0.52, y: 0.11, rotation: 0 }
      };
      const floorDefaults = {
        'holo-globe': { x: 0.88, y: 0.48, rotation: 0 },
        'chair-upgrade': { x: 0.50, y: 0.72, rotation: 0 },
        'led-strip': { x: 0.50, y: 0.96, rotation: 0 },
        'floor-runner': { x: 0.51, y: 0.67, rotation: 0 },
        'hex-rug': { x: 0.34, y: 0.60, rotation: Math.PI / 6 },
        'floor-bot': { x: 0.94, y: 0.99, rotation: Math.PI },
        'light-grid': { x: 0.50, y: 0.52, rotation: 0 },
        'parts-bins': { x: 0.95, y: 0.02, rotation: 0 },
        'retro-console': { x: 0.94, y: 0.02, rotation: 0 },
        'bookcase': { x: 0.96, y: 0.41, rotation: 0 },
        'model-sat': { x: 0.94, y: 0.02, rotation: 0 },
        'cold-spares': { x: 0.96, y: 0.75, rotation: 0 },
        'lamp': { x: 0.18, y: 0.78, rotation: -Math.PI / 10 },
        'corner-tube': { x: 0.10, y: 0.10, rotation: 0 },
        'duo-uplighter': { x: 0.84, y: 0.76, rotation: Math.PI / 8 },
        'halo-orb': { x: 0.72, y: 0.58, rotation: 0 },
        'flex-uplighter': { x: 0.20, y: 0.24, rotation: Math.PI / 3 },
        'ambient-pylon': { x: 0.86, y: 0.52, rotation: 0 },
        'server-island': { x: 0.78, y: 0.28, rotation: Math.PI / 2 },
        'uplink-radio': { x: 0.84, y: 0.64, rotation: Math.PI / 2 },
        'ops-workbench': { x: 0.24, y: 0.58, rotation: 0 },
        'sidecar-table': { x: 0.72, y: 0.72, rotation: -Math.PI / 2 },
        'display-shelf': { x: 0.82, y: 0.48, rotation: Math.PI / 2 },
        'lab-shelving': { x: 0.18, y: 0.76, rotation: Math.PI / 2 }
      };
      const lightingOffsets = {
        'lamp': [{ x: 0.18, y: 0.78 }, { x: 0.82, y: 0.78 }, { x: 0.16, y: 0.24 }, { x: 0.80, y: 0.26 }],
        'corner-tube': [{ x: 0.10, y: 0.10 }, { x: 0.90, y: 0.10 }, { x: 0.10, y: 0.90 }, { x: 0.90, y: 0.90 }],
        'duo-uplighter': [{ x: 0.84, y: 0.76 }, { x: 0.16, y: 0.76 }, { x: 0.84, y: 0.22 }, { x: 0.16, y: 0.22 }],
        'halo-orb': [{ x: 0.72, y: 0.58 }, { x: 0.28, y: 0.58 }, { x: 0.70, y: 0.34 }, { x: 0.30, y: 0.34 }],
        'flex-uplighter': [{ x: 0.20, y: 0.24 }, { x: 0.80, y: 0.24 }, { x: 0.20, y: 0.74 }, { x: 0.80, y: 0.74 }],
        'ambient-pylon': [{ x: 0.86, y: 0.52 }, { x: 0.14, y: 0.52 }, { x: 0.86, y: 0.20 }, { x: 0.14, y: 0.20 }],
        'task-lamp': [{ x: 0.10, y: 0.78 }, { x: 0.90, y: 0.78 }, { x: 0.10, y: 0.18 }, { x: 0.90, y: 0.18 }],
        'focus-light-bar': [{ x: 0.52, y: 0.11 }, { x: 0.52, y: 0.88 }, { x: 0.20, y: 0.50 }, { x: 0.80, y: 0.50 }]
      };
      const defaults = safeZone === 'wall' ? wallDefaults : safeZone === 'desk' ? deskDefaults : floorDefaults;
      const baseDefault = Object.assign({}, defaults[baseId] || {});
      if (lightingOffsets[baseId]) Object.assign(baseDefault, lightingOffsets[baseId][lightingIndex]);
      if (safeZone === 'wall') return Object.assign({ x: 0.5, y: 0.56, face: 'back' }, baseDefault);
      if (safeZone === 'desk') return Object.assign({ x: 0.5, y: 0.5, rotation: 0 }, baseDefault);
      return Object.assign({ x: 0.5, y: 0.5, rotation: 0 }, baseDefault);
    }

    addFallbackDecorHitbox(id) {
      const zone = this.getDecorPlacementZone(id);
      const placement = this.getDefaultDecorPlacement(id, zone);
      return this.addDecorMoveHitbox(id, zone, placement);
    }

    hasManualWallPlacement(id) {
      return !!(((this.state.placements || {}).wall || {})[id]);
    }

    addManualWallPlacementIfAny(id) {
      const placement = ((this.state.placements || {}).wall || {})[id];
      if (!placement) return false;
      this.addPlacedWallDecoration(id, placement);
      return true;
    }

    addManualDecorPlacementIfAny(id) {
      const { zone, placement } = this.getManualDecorPlacement(id);
      if (!placement) return false;
      if (zone === 'wall') this.addPlacedWallDecoration(id, placement);
      else this.addPlacedPropDecoration(id, zone, placement);
      return true;
    }

    getDecorationPlacementStatuses() {
      return JSON.parse(JSON.stringify(this.decorationPlacementStatuses || {}));
    }

    buildDecorations() {
      const items = Array.from(new Set(this.state.decorations || []));
      const supports = this.getDeskSupportDefinitions();
      this.decorationPlacementStatuses = Object.create(null);
      items.forEach(id => { this.decorationPlacementStatuses[id] = { status: 'pending' }; });
      // Build supports before their contents; saved positions win over defaults.
      const priority = id => (supports[id] ? 0 : this.getDecorPlacementZone(id) === 'desk' ? 4 : 2)
        + (((this.state.placements || {})[this.getDecorPlacementZone(id)] || {})[id] ? 0 : 1);
      items.sort((a, b) => priority(a) - priority(b));
      items.forEach(id => {
        const baseId = getDecorBaseId(id);
        const zone = DECOR_PLACEMENT_ZONES[baseId];
        if (!zone) return;
        const stored = ((this.state.placements || {})[zone] || {})[id];
        const placement = stored || this.getDefaultDecorPlacement(id, zone);
        const validity = this.getPlacementValidity(zone, id, placement);
        this.decorationPlacementStatuses[id] = {
          id, zone, placement: Object.assign({}, placement), source: stored ? 'saved' : 'default',
          status: validity.valid ? 'placed' : 'stored', reason: validity.reason
        };
        if (!validity.valid) return;
        if (baseId === 'floor-bot') {
          this.buildBotDock();
          return;
        }
        if (zone === 'wall') this.addPlacedWallDecoration(id, placement);
        else this.addPlacedPropDecoration(id, zone, placement);
      });
    }

    registerWorldStation(station = {}) {
      if (!station.id || !Number.isFinite(station.x) || !Number.isFinite(station.z)) return;
      this.worldStations = this.worldStations.filter(existing => existing.id !== station.id);
      this.worldStations.push(Object.assign({ label: 'Operations station', radius: 1.35, yaw: this.player.yaw }, station));
    }

    getWorldOperationsFixturePlacement(id) {
      const fixture = WORLD_OPERATION_DISPLAY_DEFS[id];
      if (!fixture) return null;
      const saved = ((this.state.placements || {}).wall || {})[id]
        || ((this.state.cosmeticPlacements || {}).wall || {})[id];
      return Object.assign({}, fixture.defaultPlacement, saved || {});
    }

    createWorldOperationsDisplay({ id, type, title, x = 0, y = 1.5, z = 0, rotationY = 0, width = 1.1, height = 0.72, interactive = false, label = '', placement = null, ghost = false }) {
      const THREE = this.THREE;
      const world = placement ? this.wallPlacementToWorld(placement) : null;
      const group = new THREE.Group();
      group.position.set(world ? world.x : x, world ? world.y : y, world ? world.z : z);
      group.rotation.y = world ? world.rotationY : rotationY;
      group.userData.worldDisplayId = id;
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x14222d, metalness: 0.42, roughness: 0.42, emissive: 0x071b29, emissiveIntensity: 0.18 });
      const panel = new THREE.Mesh(new THREE.BoxGeometry(width + 0.13, height + 0.13, 0.055), frameMat);
      panel.position.z = 0;
      group.add(panel);
      const bevel = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, height + 0.06, 0.030), new THREE.MeshStandardMaterial({ color: 0x274354, metalness: 0.48, roughness: 0.30, emissive: 0x14384b, emissiveIntensity: 0.22 }));
      bevel.position.z = 0.037;
      group.add(bevel);
      const canvas = type === 'debtKeepsake' ? makeCanvas(768, 490) : makeCanvas(1024, 512);
      const ctx = canvas.getContext('2d');
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(width, height), this.createMatteScreenMaterial(texture));
      screen.position.z = 0.062;
      group.add(screen);
      const status = new THREE.Mesh(new THREE.BoxGeometry(width * 0.13, 0.022, 0.018), new THREE.MeshStandardMaterial({ color: 0x72f3c6, emissive: 0x72f3c6, emissiveIntensity: 0.66, roughness: 0.28 }));
      status.position.set(-width * 0.40, -height * 0.46, 0.072);
      group.add(status);
      const light = new THREE.PointLight(type === 'missionBoard' ? 0xffb45c : 0x59dcff, 0.30, 1.7, 2);
      light.position.set(0, 0, 0.18);
      group.add(light);
      this.root.add(group);
      if (ghost) {
        this.drawDisplayShell({ ctx, canvas }, '#d7efff', '#07111a');
        this.drawDisplayTitle(ctx, title, 'MOVE MODE // PLACE SCREEN', '#ecf8ff');
        texture.needsUpdate = true;
        this.applyDecorGhost(group);
        return group;
      }
      this.dynamicDisplays.push({ type, title, canvas, ctx, texture, screen, seed: Math.random() * 1000, nextFrameAt: 0, interval: 0.16 });
      const savedPlacement = placement || this.getWorldOperationsFixturePlacement(id);
      this.registerSelectableDecor(group, { id, zone: 'wall', placement: Object.assign({}, savedPlacement) });
      if (interactive) {
        group.userData.interactionStation = id;
        this.registerWorldStation({ id, label, x: group.position.x, y: group.position.y, z: group.position.z, yaw: group.rotation.y, radius: 1.65, screen });
      }
      return group;
    }

    buildWorldOperationsStations() {
      Object.values(WORLD_OPERATION_DISPLAY_DEFS).forEach(fixture => {
        this.createWorldOperationsDisplay(Object.assign({}, fixture, { placement: this.getWorldOperationsFixturePlacement(fixture.id) }));
      });
    }

    // --- decoration helpers ---
    makeLabelTexture(lines, opts = {}) {
      const THREE = this.THREE;
      const width = opts.width || 512;
      const height = opts.height || 256;
      const canvas = makeCanvas(width, height);
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, width, height);
      if (opts.background) {
        ctx.fillStyle = opts.background;
        ctx.fillRect(0, 0, width, height);
      }
      if (opts.border) {
        ctx.strokeStyle = opts.border;
        ctx.lineWidth = opts.borderWidth || 8;
        ctx.strokeRect(10, 10, width - 20, height - 20);
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const arr = Array.isArray(lines) ? lines : [String(lines)];
      const gap = height / (arr.length + 1);
      arr.forEach((line, index) => {
        ctx.fillStyle = (opts.colors && opts.colors[index]) || opts.color || '#7ceaff';
        ctx.font = `${opts.weight || 800} ${opts.size || 42}px Inter, Arial, sans-serif`;
        ctx.shadowColor = opts.glow || 'transparent';
        ctx.shadowBlur = opts.glow ? 16 : 0;
        ctx.fillText(line, width / 2, gap * (index + 1));
      });
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
      return texture;
    }

    createMatteScreenMaterial(texture) {
      return new this.THREE.MeshBasicMaterial({
        map: texture,
        color: 0xffffff,
        toneMapped: false
      });
    }

    makeCatalogTexture(id) {
      const spec=window.UptimeEmpireData.finishMaterials?.[id];if(!spec)return null;
      const {pattern,base,line}=spec,canvas=makeCanvas(256,256),c=canvas.getContext('2d');
      c.fillStyle=base;c.fillRect(0,0,256,256);c.fillStyle=c.strokeStyle=line;
      for(let y=-32;y<256;y+=32)for(let x=-32;x<256;x+=32){
        const odd=((x+y)/32)%2!==0;
        if(pattern==='brick'){c.fillRect(x,y,32,2);c.fillRect(x+(y%64?16:0),y,2,32)}
        if(pattern==='weave')for(let k=2;k<32;k+=5){if(odd)c.fillRect(x+k,y,2,31);else c.fillRect(x,y+k,31,2)}
        if(pattern==='check'&&odd)c.fillRect(x,y,32,32);
        if(pattern==='slats'){c.fillRect(x,y,7,32);c.fillRect(x+9,y,1,32)}
        if(pattern==='stud'){c.beginPath();c.arc(x+16,y+16,7,0,Math.PI*2);c.fill()}
        if(pattern==='diamond'){c.beginPath();c.moveTo(x+16,y);c.lineTo(x+32,y+16);c.lineTo(x+16,y+32);c.lineTo(x,y+16);c.closePath();c.stroke()}
      }
      if(pattern==='chips'){let seed=17;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);for(let n=0;n<1600;n++){const x=rand()*256,y=rand()*256,r=1+rand()*3;for(const dx of [0,-256])for(const dy of [0,-256]){c.beginPath();c.moveTo(x+dx,y+dy);c.lineTo(x+dx+r,y+dy+1);c.lineTo(x+dx+1,y+dy+r);c.fill()}}}
      const t=new this.THREE.CanvasTexture(canvas);t.colorSpace=this.THREE.SRGBColorSpace;t.wrapS=t.wrapT=this.THREE.RepeatWrapping;return t;
    }

    makeWallTexture(id) {
      const catalog=this.makeCatalogTexture(id);if(catalog)return catalog;
      const THREE = this.THREE;
      if (id === 'circuit-board') {
        const cacheKey = 'wall-finish-circuit-board';
        if (this.textures[cacheKey]) return this.textures[cacheKey];
        const canvas = makeCanvas(512, 512);
        const ctx = canvas.getContext('2d');
        const drawFallbackCircuit = () => {
          ctx.fillStyle = '#516b2c';
          ctx.fillRect(0, 0, 512, 512);
          ctx.strokeStyle = 'rgba(219, 248, 45, 0.72)';
          ctx.lineWidth = 3;
          for (let y = 18; y < 512; y += 42) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            for (let x = 0; x < 512; x += 56) {
              ctx.lineTo(x + 24, y);
              ctx.lineTo(x + 24, y + ((x / 56) % 2 ? -16 : 16));
              ctx.lineTo(x + 54, y + ((x / 56) % 2 ? -16 : 16));
            }
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(239, 255, 60, 0.78)';
          for (let x = 12; x < 512; x += 38) {
            for (let y = 20; y < 512; y += 58) {
              ctx.fillRect(x, y, 6, 6);
              ctx.fillRect(x + 14, y + 14, 4, 4);
            }
          }
        };
        drawFallbackCircuit();
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = this.renderer?.capabilities?.getMaxAnisotropy?.() || 1;
        const imageSrc = window.UptimeCircuitWallTextureData || ASSET('circuit_wall_texture.png');
        if (imageSrc) {
          const img = new Image();
          img.onload = () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            texture.needsUpdate = true;
          };
          img.onerror = () => {
            drawFallbackCircuit();
            texture.needsUpdate = true;
          };
          img.src = imageSrc;
        }
        this.textures[cacheKey] = texture;
        return texture;
      }
      const canvas = makeCanvas(512, 512);
      const ctx = canvas.getContext('2d');
      const presets = {
        'default': ['#75996b', '#6a8e60'],
        'brushed-steel': ['#55626c', '#46505a'],
        'rose-panel': ['#6e5260', '#59414f'],
        'midnight-grid': ['#182131', '#111825'],
        'emerald-acoustic': ['#285244', '#1d4034'],
        'signal-blue': ['#365c71', '#20384a'],
        'archive-slate': ['#3d4752', '#252e37']
      };
      const colors = presets[id] || presets.default;
      ctx.fillStyle = colors[0];
      ctx.fillRect(0, 0, 512, 512);
      if (id === 'brushed-steel') {
        for (let y = 0; y < 512; y += 8) {
          ctx.fillStyle = y % 16 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.02)';
          ctx.fillRect(0, y, 512, 4);
        }
      } else if (id === 'rose-panel' || id === 'emerald-acoustic' || id === 'archive-slate') {
        ctx.fillStyle = colors[1];
        for (let y = 0; y < 512; y += 64) ctx.fillRect(0, y, 512, 48);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        for (let y = 0; y < 512; y += 64) ctx.fillRect(0, y, 512, 6);
      } else if (id === 'midnight-grid') {
        ctx.fillStyle = colors[1];
        ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = 'rgba(102,216,255,0.18)';
        ctx.lineWidth = 2;
        for (let x = 0; x <= 512; x += 32) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,512); ctx.stroke(); }
        for (let y = 0; y <= 512; y += 32) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(512,y); ctx.stroke(); }
      } else if (id === 'signal-blue') {
        ctx.fillStyle = colors[1];
        for (let x = 0; x < 512; x += 64) ctx.fillRect(x + 48, 0, 4, 512);
        ctx.fillStyle = 'rgba(185,236,255,0.08)';
        for (let y = 0; y < 512; y += 64) ctx.fillRect(0, y, 512, 5);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.025)';
        for (let x = 0; x < 512; x += 32) ctx.fillRect(x, 0, 3, 512);
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = this.renderer?.capabilities?.getMaxAnisotropy?.() || 1;
      return texture;
    }

    buildFloorTilesFromModel(finishId, room = this.room) {
      const THREE = this.THREE;
      const modelState = this.getFloorTileModelState(finishId) || {};
      const parts = modelState.parts || [];
      const size = modelState.boundsSize;
      if (!parts.length || !size || size.x <= 0 || size.z <= 0) return;
      const isSciFi = finishId === 'sci-fi-tile';
      const tileWorldSize = isSciFi ? 1.6 : 0.28;
      const scaleXZ = tileWorldSize / Math.max(size.x, size.z);
      const tileScaleY = isSciFi ? Math.max(0.18, scaleXZ * 0.55) : Math.max(0.24, scaleXZ * 0.45);
      const groutGap = isSciFi ? 0.012 : 0.008;
      const stepX = size.x * scaleXZ + groutGap;
      const stepZ = size.z * scaleXZ + groutGap;
      const countX = Math.max(1, Math.ceil(room.width / stepX) + 2);
      const countZ = Math.max(1, Math.ceil(room.depth / stepZ) + 2);
      const startX = -((countX - 1) * stepX) / 2;
      const startZ = -((countZ - 1) * stepZ) / 2;
      const tileCount = countX * countZ;
      const group = new THREE.Group();
      const dummy = new THREE.Object3D();
      const tileTop = size.y * tileScaleY;
      let texture = modelState.texture || null;
      if (!texture && modelState.textureDataUrl) {
        texture = new THREE.TextureLoader().load(modelState.textureDataUrl);
        texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.flipY = false;
        if ('colorSpace' in texture && THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
        else if ('encoding' in texture && THREE.sRGBEncoding) texture.encoding = THREE.sRGBEncoding;
        texture.anisotropy = Math.min(4, this.renderer?.capabilities?.getMaxAnisotropy?.() || 1);
        modelState.texture = texture;
      }
      parts.forEach(part => {
        const matInfo = part.material || modelState.materialSpec || {};
        const fallbackColor = finishId === 'sci-fi-tile'
          ? ((matInfo.name || '').toLowerCase().includes('ground2') ? 0x00a8b8 : (matInfo.color || 0x121212))
          : 0xa28778;
        const material = new THREE.MeshStandardMaterial({
          map: texture || null,
          color: texture ? 0xffffff : fallbackColor,
          roughness: Number.isFinite(matInfo.roughness) ? matInfo.roughness : (Number.isFinite(modelState.materialSpec?.roughness) ? modelState.materialSpec.roughness : 0.98),
          metalness: Number.isFinite(matInfo.metalness) ? matInfo.metalness : (Number.isFinite(modelState.materialSpec?.metalness) ? modelState.materialSpec.metalness : 0.05)
        });
        if (finishId === 'sci-fi-tile') {
          const name = (matInfo.name || '').toLowerCase();
          if (name.includes('ground2')) {
            material.emissive = new THREE.Color(0x0bb8c6);
            material.emissiveIntensity = 0.38;
          }
        }
        const instanced = new THREE.InstancedMesh(part.geometry, material, tileCount);
        instanced.castShadow = false;
        instanced.receiveShadow = true;
        instanced.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        let instanceIndex = 0;
        for (let iz = 0; iz < countZ; iz += 1) {
          for (let ix = 0; ix < countX; ix += 1) {
            dummy.position.set(startX + ix * stepX, -tileTop * 0.5 + 0.001, startZ + iz * stepZ);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(scaleXZ, tileScaleY, scaleXZ);
            dummy.updateMatrix();
            instanced.setMatrixAt(instanceIndex, dummy.matrix);
            instanceIndex += 1;
          }
        }
        instanced.instanceMatrix.needsUpdate = true;
        group.add(instanced);
      });
      group.userData.customFloorTiles = finishId;
      this.root.add(group);
    }

    makeFloorTexture(id) {
      const catalog=this.makeCatalogTexture(id);if(catalog)return catalog;
      const THREE = this.THREE;
      const canvas = makeCanvas(512, 512);
      const ctx = canvas.getContext('2d');
      const presets = {
        'default': ['#74797e', '#64696f'],
        'warm-oak': ['#8a5e44', '#6a4633'],
        'dark-rubber': ['#2b3138', '#1d2228'],
        'hex-epoxy': ['#253b53', '#182433'],
        'aurora-laminate': ['#23283a', '#1a1e2e'],
        'aesthetic-tile': ['#17141a', '#ef8aad'],
        'sci-fi-tile': ['#0e1419', '#0aa5b4'],
        'amber-grid': ['#343233', '#202123']
      };
      const colors = presets[id] || presets.default;
      ctx.fillStyle = colors[0];
      ctx.fillRect(0, 0, 512, 512);
      if (id === 'warm-oak') {
        ctx.fillStyle = colors[1];
        for (let x = 0; x < 512; x += 64) {
          ctx.fillRect(x,0,2,512);
          ctx.fillRect(x,(x*3)%512,64,2);
          ctx.strokeStyle='rgba(62,32,16,.25)';
          for(let g=6;g<64;g+=7){ctx.beginPath();for(let y=0;y<=512;y+=4){const px=x+g+2*Math.sin(y*Math.PI/128+g+x)+Math.sin(y*Math.PI/32+g);if(y)ctx.lineTo(px,y);else ctx.moveTo(px,y)}ctx.stroke()}
        }
      } else if (id === 'dark-rubber') {
        ctx.fillStyle = colors[1];
        ctx.fillRect(0, 0, 512, 512);
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        for (let y = 8; y < 512; y += 16) for (let x = 8; x < 512; x += 16) {ctx.beginPath();ctx.arc(x+(y%32===8?4:0),y,3,0,Math.PI*2);ctx.fill()}
      } else if (id === 'hex-epoxy') {
        ctx.fillStyle = colors[1];
        ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = 'rgba(104,216,255,0.18)';
        ctx.lineWidth = 2;
        const w = 128/3, h = 32;
        for (let row = -2; row < 34; row++) {
          for (let col = -1; col < 9; col++) {
            const ox = col * 64 + ((row % 2) ? 32 : 0);
            const oy = row * 16;
            ctx.beginPath();
            ctx.moveTo(ox + w*0.25, oy);
            ctx.lineTo(ox + w*0.75, oy);
            ctx.lineTo(ox + w, oy + h*0.5);
            ctx.lineTo(ox + w*0.75, oy + h);
            ctx.lineTo(ox + w*0.25, oy + h);
            ctx.lineTo(ox, oy + h*0.5);
            ctx.closePath();
            ctx.stroke();
          }
        }
      } else if (id === 'aurora-laminate') {
        ctx.fillStyle = colors[1];
        ctx.fillRect(0, 0, 512, 512);
        for (let x = 0; x < 512; x += 64) {
          ctx.fillStyle = (x % 128 === 0) ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)';
          ctx.fillRect(x, 0, 62, 512);
          ctx.fillStyle = 'rgba(255,255,255,0.05)';
          ctx.fillRect(x + 39, 0, 2, 512);
        }
        const ag = ctx.createLinearGradient(0, 0, 512, 0);
        ag.addColorStop(0, 'rgba(255,127,209,0.10)');
        ag.addColorStop(0.5, 'rgba(104,216,255,0.08)');
        ag.addColorStop(.75, 'rgba(127,255,174,0.08)');
        ag.addColorStop(1, 'rgba(255,127,209,0.10)');
        ctx.fillStyle = ag;
        ctx.fillRect(0,0,512,512);
      } else if (id === 'aesthetic-tile') {
        const cell = 72;
        ctx.fillStyle = '#b88c67';
        ctx.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 512; y += cell) {
          for (let x = 0; x < 512; x += cell) {
            ctx.fillStyle = ((x / cell + y / cell) % 2 === 0) ? '#b98659' : '#a5754d';
            ctx.fillRect(x + 3, y + 3, cell - 6, cell - 6);
            ctx.fillStyle = 'rgba(255,255,255,0.10)';
            ctx.fillRect(x + 10, y + 10, cell - 22, 10);
          }
        }
      } else if (id === 'sci-fi-tile') {
        ctx.fillStyle = '#091016';
        ctx.fillRect(0, 0, 512, 512);
        const cell = 128;
        for (let y = 0; y < 512; y += cell) {
          for (let x = 0; x < 512; x += cell) {
            ctx.fillStyle = '#111920';
            ctx.fillRect(x + 4, y + 4, cell - 8, cell - 8);
            ctx.strokeStyle = 'rgba(11,184,198,0.85)';
            ctx.lineWidth = 8;
            ctx.beginPath();
            ctx.moveTo(x + cell / 2, y + 18);
            ctx.lineTo(x + cell / 2, y + cell - 18);
            ctx.moveTo(x + 18, y + cell / 2);
            ctx.lineTo(x + cell - 18, y + cell / 2);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(11,184,198,0.45)';
            ctx.lineWidth = 4;
            ctx.strokeRect(x + 12, y + 12, cell - 24, cell - 24);
          }
        }
      } else if (id === 'amber-grid') {
        ctx.fillStyle = colors[1];
        ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = 'rgba(255,192,95,0.28)';
        ctx.lineWidth = 2;
        for (let x = 0; x <= 512; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke(); }
        for (let y = 0; y <= 512; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }
        ctx.fillStyle = 'rgba(255,208,119,0.18)';
        for (let x = 30; x < 512; x += 64) for (let y = 30; y < 512; y += 64) ctx.fillRect(x, y, 4, 4);
      } else {
        ctx.fillStyle = colors[1];
        for (let y = 0; y < 512; y += 64) ctx.fillRect(0, y, 512, 32);
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = this.renderer?.capabilities?.getMaxAnisotropy?.() || 1;
      return texture;
    }


    makeArcadeTexture(kind = 'front') {
      const THREE = this.THREE;
      const size = kind === 'side' ? [640, 1024] : [768, 1024];
      const canvas = makeCanvas(size[0], size[1]);
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
      bg.addColorStop(0, '#0c1218');
      bg.addColorStop(1, '#111923');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = 'rgba(130,220,255,0.10)';
      ctx.lineWidth = 4;
      if (kind === 'front') {
        ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);
        ctx.fillStyle = '#7f4e17';
        ctx.fillRect(90, 58, canvas.width - 180, 90);
        ctx.fillStyle = '#171b21';
        ctx.fillRect(160, 220, canvas.width - 320, 360);
        ctx.fillStyle = '#5a1c5e';
        ctx.fillRect(112, 740, canvas.width - 224, 78);
        ctx.font = '900 56px Arial';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#101318';
        ctx.fillText('UPTIME ARCADE', canvas.width/2, 118);
        ctx.fillStyle = '#8df0ff';
        ctx.fillRect(186, 250, canvas.width - 372, 8);
        ctx.fillRect(186, 296, canvas.width - 440, 8);
        ctx.fillRect(186, 342, canvas.width - 320, 8);
        ctx.fillRect(186, 388, canvas.width - 392, 8);
        ctx.fillRect(186, 434, canvas.width - 350, 8);
        ctx.fillStyle = '#ffe27a';
        ctx.beginPath(); ctx.arc(280, 785, 22, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#ff7ea6';
        ctx.beginPath(); ctx.arc(340, 785, 22, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#7fd986';
        ctx.beginPath(); ctx.arc(400, 785, 22, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#6bc9ff';
        ctx.beginPath(); ctx.arc(460, 785, 22, 0, Math.PI*2); ctx.fill();
      } else if (kind === 'side') {
        ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);
        ctx.fillStyle = '#221526';
        ctx.fillRect(64, 90, canvas.width - 128, canvas.height - 180);
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        for (let i = 0; i < 7; i += 1) {
          ctx.beginPath();
          ctx.moveTo(90, 170 + i * 110);
          ctx.lineTo(canvas.width - 90, 170 + i * 110);
          ctx.stroke();
        }
        ctx.font = '800 42px Arial';
        ctx.fillStyle = '#8df0ff';
        ctx.save();
        ctx.translate(canvas.width/2, canvas.height/2);
        ctx.rotate(-Math.PI/2);
        ctx.textAlign = 'center';
        ctx.fillText('UPTIME', 0, -26);
        ctx.fillStyle = '#ff8dcb';
        ctx.fillText('ARCADE', 0, 30);
        ctx.restore();
      } else {
        ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);
        ctx.fillStyle = '#1a2026';
        ctx.fillRect(70, 100, canvas.width - 140, canvas.height - 200);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace || tex.colorSpace;
      tex.needsUpdate = true;
      return tex;
    }

    makeScreenTexture(color) {
      const THREE = this.THREE;
      const canvas = makeCanvas(512, 320);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#081016';
      ctx.fillRect(0, 0, 512, 320);
      ctx.strokeStyle = 'rgba(124,234,255,0.45)';
      ctx.lineWidth = 6;
      ctx.strokeRect(18, 18, 476, 284);
      ctx.fillStyle = '#9fe8ff';
      ctx.font = '700 36px Inter, Arial, sans-serif';
      ctx.fillText('UPTIME', 36, 58);
      ctx.fillStyle = 'rgba(124,234,255,0.12)';
      for (let y = 76; y < 260; y += 32) ctx.fillRect(28, y, 456, 2);
      ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
      ctx.fillRect(36, 96, 140, 18);
      ctx.fillRect(36, 132, 230, 18);
      ctx.fillRect(36, 168, 184, 18);
      ctx.fillRect(36, 204, 120, 18);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
      return texture;
    }

    addNeonSign(x, y, z, label) {
      const THREE = this.THREE;
      const tex = this.makeLabelTexture([label], { width: 512, height: 128, color: '#ff79d8', glow: 'rgba(255,121,216,0.8)', size: 56 });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 0.36), new THREE.MeshStandardMaterial({ map: tex, transparent: true, emissive: 0xff5dce, emissiveIntensity: 0.55 }));
      plane.position.set(x, y, z);
      this.root.add(plane);
    }

    addPlantWall(x, y, z, w, h) {
      const THREE = this.THREE;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), new THREE.MeshStandardMaterial({ color: 0x24523d, roughness: 0.95 }));
      panel.position.set(x, y, z);
      this.root.add(panel);
      for (let i = 0; i < 26; i += 1) {
        const blob = new THREE.Mesh(new THREE.SphereGeometry(0.08 + Math.random() * 0.04, 10, 10), new THREE.MeshStandardMaterial({ color: [0x3b7a52, 0x4d9a65, 0x2f6c4a][i % 3], roughness: 0.92 }));
        blob.position.set(x + (Math.random() - 0.5) * (w - 0.2), y + (Math.random() - 0.5) * (h - 0.2), z - 0.02 - Math.random() * 0.05);
        this.root.add(blob);
      }
    }

    addShelfStack(x, y, z) {
      const THREE = this.THREE;
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.4, 0.44), new THREE.MeshStandardMaterial({ color: 0x1d2530 }));
      upright.position.set(x, 0.7, z);
      this.root.add(upright);
      [0.22, 0.62, 1.02].forEach((level, idx) => {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.05, 0.36), new THREE.MeshStandardMaterial({ color: 0x303949 }));
        shelf.position.set(x, level, z);
        this.root.add(shelf);
        for (let i = 0; i < 4; i += 1) {
          const snack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.12), new THREE.MeshStandardMaterial({ color: [0xf15f6d, 0xf7cd61, 0x7edc8b, 0x58d8ff][(i + idx) % 4] }));
          snack.position.set(x - 0.24 + i * 0.16, level + 0.08, z - 0.02);
          this.root.add(snack);
        }
      });
    }

    addHoloGlobe(x, y, z) {
      const THREE = this.THREE;
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.62, 12), new THREE.MeshStandardMaterial({ color: 0x202832, roughness: 0.82 }));
      stand.position.set(x, 0.31, z);
      this.root.add(stand);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 18), new THREE.MeshStandardMaterial({ color: 0x7af0ff, transparent: true, opacity: 0.38, emissive: 0x68dfff, emissiveIntensity: 0.55 }));
      globe.position.set(x, 0.78, z);
      globe.userData.spin = 0.22;
      this.root.add(globe);
    }

    buildAnimatedLavaLamp(group, options = {}) {
      const THREE = this.THREE;
      if (!group) return null;
      const {
        baseColor = 0xb56d38,
        metalColor = 0x283341,
        glassColor = 0xff9d5a,
        glowColor = 0xff7a33,
        glowIntensity = 0.38,
        glassOpacity = 0.32,
        ghost = false,
        registerAnimation = true,
        scale = 1
      } = options;

      const uploadedModel = this.lavaLampModel;
      if (uploadedModel && uploadedModel.loaded && Array.isArray(uploadedModel.parts) && uploadedModel.parts.length && uploadedModel.boundsSize) {
        const boundsSize = uploadedModel.boundsSize;
        const targetHeight = 0.50 * scale;
        const targetWidth = 0.18 * scale;
        const fitScale = Math.min(targetHeight / Math.max(0.001, boundsSize.y), targetWidth / Math.max(0.001, Math.max(boundsSize.x, boundsSize.z)));
        let glassMesh = null;
        let light = null;
        let bottomGlow = null;

        uploadedModel.parts.forEach(part => {
          // The OBJ includes one large metaball mesh. It reads as one outside-orbiting blob when animated,
          // so keep the uploaded shell/glass and replace the lava with contained internal blobs below.
          if (part.role === 'lava') return;

          let material;
          if (part.role === 'glass') {
            material = new THREE.MeshStandardMaterial({
              color: glassColor,
              transparent: true,
              opacity: glassOpacity,
              emissive: glowColor,
              emissiveIntensity: ghost ? 0.08 : glowIntensity * 0.62,
              metalness: 0.02,
              roughness: 0.12,
              side: THREE.DoubleSide,
              depthWrite: false
            });
          } else {
            material = new THREE.MeshStandardMaterial({
              color: baseColor,
              emissive: 0x4a230b,
              emissiveIntensity: ghost ? 0.06 : 0.14,
              metalness: 0.24,
              roughness: 0.52,
              side: THREE.DoubleSide
            });
          }
          const mesh = new THREE.Mesh(part.geometry, material);
          mesh.castShadow = !ghost && part.role !== 'glass';
          mesh.receiveShadow = true;
          group.add(mesh);
          if (part.role === 'glass') glassMesh = mesh;
        });

        const blobs = [];
        const glassMinY = boundsSize.y * 0.37;
        const glassMaxY = boundsSize.y * 0.82;
        const radiusLimit = Math.max(0.24, Math.min(boundsSize.x, boundsSize.z) * 0.18);
        const blobConfigs = [
          { phase: 0.0, speed: 0.46, yBase: 0.18, radius: 0.35, stretch: 1.22, xAmp: 0.14, zAmp: 0.10, yAmp: 0.36 },
          { phase: 1.7, speed: 0.62, yBase: 0.42, radius: 0.25, stretch: 1.45, xAmp: 0.18, zAmp: 0.12, yAmp: 0.42 },
          { phase: 3.1, speed: 0.54, yBase: 0.66, radius: 0.21, stretch: 1.16, xAmp: 0.12, zAmp: 0.16, yAmp: 0.34 },
          { phase: 4.5, speed: 0.72, yBase: 0.31, radius: 0.17, stretch: 1.36, xAmp: 0.15, zAmp: 0.09, yAmp: 0.30 },
          { phase: 5.8, speed: 0.38, yBase: 0.78, radius: 0.14, stretch: 1.08, xAmp: 0.10, zAmp: 0.14, yAmp: 0.24 }
        ];

        blobConfigs.forEach((cfg, index) => {
          const mat = new THREE.MeshStandardMaterial({
            color: index % 2 ? 0xff8bd8 : 0xffb1ec,
            emissive: glowColor,
            emissiveIntensity: ghost ? 0.14 : 0.48,
            transparent: true,
            opacity: ghost ? 0.38 : 0.92,
            roughness: 0.58,
            metalness: 0.0,
            side: THREE.DoubleSide
          });
          const blob = new THREE.Mesh(new THREE.SphereGeometry(cfg.radius, 20, 16), mat);
          blob.scale.set(1, cfg.stretch, 1);
          blob.castShadow = !ghost;
          blob.receiveShadow = false;
          const y = glassMinY + (glassMaxY - glassMinY) * cfg.yBase;
          blob.position.set(0, y, 0);
          group.add(blob);
          blobs.push({ mesh: blob, ...cfg, minY: glassMinY, maxY: glassMaxY, radiusLimit });
        });

        bottomGlow = new THREE.Mesh(
          new THREE.SphereGeometry(Math.max(0.26, radiusLimit * 1.08), 20, 12),
          new THREE.MeshStandardMaterial({
            color: 0xffa35c,
            emissive: 0xff7a33,
            emissiveIntensity: ghost ? 0.10 : 0.72,
            transparent: true,
            opacity: ghost ? 0.10 : 0.20,
            depthWrite: false
          })
        );
        bottomGlow.scale.set(1.0, 0.18, 1.0);
        bottomGlow.position.set(0, glassMinY + 0.10, 0);
        group.add(bottomGlow);

        group.scale.setScalar(fitScale);
        group.rotation.y = Math.PI;

        if (!ghost) {
          light = this.addBudgetedFixtureLight(group, glowColor, 0.58, 1.45 * scale, 2);
          light.position.set(0, glassMinY + 0.16, 0);
        }

        if (registerAnimation) {
          this.animatedLavaLamps.push({
            kind: 'uploadedModelContained',
            group,
            glass: glassMesh,
            blobs,
            light,
            bottomGlow,
            glowIntensity,
            fitScale,
            glassMinY,
            glassMaxY,
            radiusLimit
          });
        }
        group.userData.isAnimatedLavaLamp = true;
        group.userData.uploadedLavaLamp = true;
        return group;
      }

      const scaled = value => value * scale;
      const makeMat = settings => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.52, metalness: 0.18 }, settings));

      const base = new THREE.Mesh(new THREE.CylinderGeometry(scaled(0.050), scaled(0.072), scaled(0.086), 18), makeMat({ color: baseColor, emissive: 0x51240b, emissiveIntensity: ghost ? 0.10 : 0.22 }));
      base.position.y = scaled(0.043);
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(scaled(0.028), scaled(0.048), scaled(0.020), 18), makeMat({ color: metalColor, roughness: 0.36, metalness: 0.58 }));
      stem.position.y = scaled(0.096);
      stem.castShadow = true;
      stem.receiveShadow = true;
      group.add(stem);

      const glass = new THREE.Mesh(new THREE.CylinderGeometry(scaled(0.046), scaled(0.032), scaled(0.308), 22), makeMat({ color: glassColor, transparent: true, opacity: glassOpacity, emissive: glowColor, emissiveIntensity: ghost ? 0.06 : glowIntensity }));
      glass.position.y = scaled(0.262);
      glass.castShadow = !ghost;
      glass.receiveShadow = true;
      group.add(glass);

      const innerGlow = new THREE.Mesh(new THREE.CylinderGeometry(scaled(0.034), scaled(0.024), scaled(0.248), 18), makeMat({ color: 0xffc2ef, transparent: true, opacity: ghost ? 0.10 : 0.12, emissive: glowColor, emissiveIntensity: ghost ? 0.08 : glowIntensity * 0.85 }));
      innerGlow.position.y = scaled(0.252);
      group.add(innerGlow);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(scaled(0.072), scaled(0.046), scaled(0.072), 18), makeMat({ color: metalColor, roughness: 0.34, metalness: 0.62 }));
      cap.position.y = scaled(0.452);
      cap.castShadow = true;
      cap.receiveShadow = true;
      group.add(cap);

      const blobs = [];
      const blobConfigs = [
        { phase: 0.0, speed: 0.72, amp: 0.068, radius: 0.030, stretch: 1.35, sway: 0.010 },
        { phase: 2.1, speed: 0.58, amp: 0.061, radius: 0.024, stretch: 1.18, sway: 0.013 },
        { phase: 4.2, speed: 0.84, amp: 0.054, radius: 0.020, stretch: 1.52, sway: 0.016 }
      ];
      blobConfigs.forEach((cfg, index) => {
        const blob = new THREE.Mesh(new THREE.SphereGeometry(scaled(cfg.radius), 20, 16), makeMat({ color: 0xff9ae0, emissive: glowColor, emissiveIntensity: ghost ? 0.12 : 0.45, transparent: true, opacity: ghost ? 0.35 : 0.95 }));
        blob.scale.set(1, cfg.stretch, 1);
        blob.position.set(0, scaled(0.18 + index * 0.04), 0);
        blob.castShadow = !ghost;
        blob.receiveShadow = false;
        group.add(blob);
        blobs.push({ mesh: blob, ...cfg });
      });

      let light = null;
      if (!ghost) {
        light = this.addBudgetedFixtureLight(group, glowColor, 0.42, scaled(1.3), 2);
        light.position.set(0, scaled(0.24), 0);
      }

      if (registerAnimation) {
        this.animatedLavaLamps.push({ kind: 'native', group, glass, innerGlow, blobs, light, glowIntensity, glowColor, scale });
      }
      group.userData.isAnimatedLavaLamp = true;
      return group;
    }

    addLavaLamp(x, y, z) {
      const THREE = this.THREE;
      const group = new THREE.Group();
      group.position.set(x, y, z);
      this.buildAnimatedLavaLamp(group, {
        baseColor: 0xb56d38,
        metalColor: 0x283341,
        glassColor: 0xff9d5a,
        glowColor: 0xff7a33,
        glowIntensity: 0.38,
        glassOpacity: 0.34,
        registerAnimation: true,
        ghost: false,
        scale: 1
      });
      this.root.add(group);
      this.registerSelectableDecor(group, { id: 'lava-lamp', zone: 'desk', placement: { x: 0.03, y: 0.02, rotation: 0 } });
      return group;
    }

    addWallDisplay(x, y, z, title) {
      const THREE = this.THREE;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.88, 0.04), new THREE.MeshStandardMaterial({ color: 0x111a25, roughness: 0.65, emissive: 0x071824, emissiveIntensity: 0.16 }));
      panel.position.set(x, y, z);
      this.root.add(panel);
      const canvas = makeCanvas(1024, 512);
      const ctx = canvas.getContext('2d');
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace || texture.colorSpace;
      const mat = this.createMatteScreenMaterial(texture);
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.68), mat);
      screen.position.set(x, y, z + 0.05);
      this.root.add(screen);
      this.dynamicDisplays.push({ type: 'noc', title, canvas, ctx, texture, seed: Math.random() * 1000, screen, panel, nextFrameAt: 0, interval: 0.10 });
    }

    addFramedPoster(x, y, z, w, h, text, bg, fg, vertical = false) {
      const THREE = this.THREE;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(vertical ? 0.05 : w, vertical ? h : h, vertical ? w : 0.05), new THREE.MeshStandardMaterial({ color: 0x3b2d1d, roughness: 0.85 }));
      if (vertical) {
        frame.position.set(x, y, z);
      } else {
        frame.position.set(x, y, z);
      }
      this.root.add(frame);
      const tex = this.makeLabelTexture([text], { width: 512, height: 768, background: bg, border: '#d9b17a', color: fg, size: 52 });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(vertical ? 0.68 : w - 0.08, h - 0.08), new THREE.MeshStandardMaterial({ map: tex }));
      if (vertical) {
        plane.position.set(x - 0.03, y, z);
        plane.rotation.y = Math.PI / 2;
      } else {
        plane.position.set(x, y, z - 0.03);
      }
      this.root.add(plane);
    }

    addMoonWindow(z, y, x, radius) {
      const THREE = this.THREE;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.05, 16, 48), new THREE.MeshStandardMaterial({ color: 0x9ec4ff, emissive: 0x335588, emissiveIntensity: 0.25 }));
      ring.position.set(x, y, z);
      ring.rotation.y = Math.PI;
      this.root.add(ring);
      const disk = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.9, 48), new THREE.MeshStandardMaterial({ color: 0x0d1320, emissive: 0x162033, emissiveIntensity: 0.18 }));
      disk.position.set(x, y, z - 0.03);
      this.root.add(disk);
      const moon = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.42, 28), new THREE.MeshStandardMaterial({ color: 0xf4efdf, emissive: 0xe5dcc1, emissiveIntensity: 0.2 }));
      moon.position.set(x + radius * 0.16, y + radius * 0.04, z - 0.05);
      this.root.add(moon);
    }

    addMapPanel(x, y, z) { const tex = this.makeLabelTexture(['UPLINK MAP', 'metro  east  north  euro'], { width: 768, height: 384, background: '#081016', border: '#7ceaff', colors: ['#7ceaff', '#99ffd9'], size: 56 }); const THREE = this.THREE; const p = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.62), new THREE.MeshStandardMaterial({ map: tex, emissive: 0x58d8ff, emissiveIntensity: 0.2 })); p.position.set(x,y,z); this.root.add(p);} 
    addAwardShelf(x, y, z) { const THREE = this.THREE; const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.7,0.05,0.22), new THREE.MeshStandardMaterial({color:0x3a2c1d})); shelf.position.set(x,y,z); shelf.rotation.y=-Math.PI/2; this.root.add(shelf); for(let i=0;i<4;i++){ const cup=new THREE.Mesh(new THREE.CylinderGeometry(0.04,0.06,0.1,10), new THREE.MeshStandardMaterial({color:0xd7bd6a, metalness:0.6, roughness:0.35})); cup.position.set(x, y+0.08, z-0.22+i*0.14); this.root.add(cup);} }
    addClock(x, y, z) { const THREE=this.THREE; const c=new THREE.Mesh(new THREE.CylinderGeometry(0.22,0.22,0.04,24), new THREE.MeshStandardMaterial({color:0xf7f7f1})); c.position.set(x,y,z); c.rotation.y=Math.PI/2; this.root.add(c);} 
    addFiberArt(x,y,z){ const THREE=this.THREE; const panel=new THREE.Mesh(new THREE.PlaneGeometry(1.0,1.1), new THREE.MeshStandardMaterial({ map:this.makeLabelTexture(['FIBER','ART'],{width:512,height:768,background:'#151420',colors:['#ff89df','#7ceaff'],size:96}), emissive:0x4b2442, emissiveIntensity:0.12 })); panel.position.set(x,y,z); panel.rotation.y=Math.PI/2; this.root.add(panel);} 
    addIncidentBoard(x,y,z){ const THREE=this.THREE; const p=new THREE.Mesh(new THREE.PlaneGeometry(0.95,0.92), new THREE.MeshStandardMaterial({ map:this.makeLabelTexture(['INCIDENT','BOARD'],{width:512,height:512,background:'#2a1014',border:'#ff7f7f',colors:['#ffb6b6','#ffd5d5'],size:68}), emissive:0x5a1118, emissiveIntensity:0.1 })); p.position.set(x,y,z); p.rotation.y=-Math.PI/2; this.root.add(p);} 
    addDeskMat(){ const THREE=this.THREE; const mat=new THREE.Mesh(new THREE.PlaneGeometry(1.2,0.5), new THREE.MeshStandardMaterial({ color:0x2a2940, emissive:0x6e3cff, emissiveIntensity:0.18 })); mat.rotation.x=-Math.PI/2; mat.position.set(0.12,0.842,-this.room.depth/2+0.82); this.root.add(mat);} 
    addTowerStack(){ const THREE=this.THREE; for(let i=0;i<2;i++){ const t=new THREE.Mesh(new THREE.BoxGeometry(0.18,0.42,0.34), new THREE.MeshStandardMaterial({ color:0x202934 })); t.position.set(-0.95+i*0.22,0.21,-this.room.depth/2+0.45); this.root.add(t);} }
    addDeskAquarium(){ const THREE=this.THREE; const tank=new THREE.Mesh(new THREE.BoxGeometry(0.42,0.22,0.2), new THREE.MeshStandardMaterial({ color:0x7ceaff, transparent:true, opacity:0.32, emissive:0x245f7a, emissiveIntensity:0.25 })); tank.position.set(1.0,0.92,-this.room.depth/2+0.4); this.root.add(tank);} 
    addChairHalo(){ const THREE=this.THREE; const ring=new THREE.Mesh(new THREE.TorusGeometry(0.42,0.02,12,32), new THREE.MeshStandardMaterial({ color:0x7ceaff, emissive:0x7ceaff, emissiveIntensity:0.25 })); ring.position.set(0.1,1.22,-this.room.depth/2+2.1); ring.rotation.x=Math.PI/2; this.root.add(ring);} 
    addKeyboardGlow(){ const THREE=this.THREE; const glow=new THREE.PointLight(0xff6ad5,0.35,2.8,2); glow.position.set(0.06,0.88,-this.room.depth/2+0.82); this.root.add(glow);} 
    addMiniRack(){ const THREE=this.THREE; const r=new THREE.Mesh(new THREE.BoxGeometry(0.32,0.58,0.28), new THREE.MeshStandardMaterial({ color:0x1e2630 })); r.position.set(1.46,0.29,-this.room.depth/2+0.48); this.root.add(r);} 
    addCoffeeDrone(){ const THREE=this.THREE; const base=new THREE.Mesh(new THREE.CylinderGeometry(0.08,0.08,0.04,12), new THREE.MeshStandardMaterial({ color:0x1a2731 })); base.position.set(-0.42,0.86,-this.room.depth/2+0.35); this.root.add(base); const mug=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,0.1,12), new THREE.MeshStandardMaterial({ color:0xe7f1ff })); mug.position.set(-0.42,0.95,-this.room.depth/2+0.35); this.root.add(mug);} 
    addDeskBonsai(){ const THREE=this.THREE; const pot=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.08,0.08,12), new THREE.MeshStandardMaterial({ color:0x6a4a32 })); pot.position.set(0.96,0.84,-this.room.depth/2+0.76); this.root.add(pot); const crown=new THREE.Mesh(new THREE.SphereGeometry(0.12,12,12), new THREE.MeshStandardMaterial({ color:0x4ea466 })); crown.position.set(0.96,1.0,-this.room.depth/2+0.76); this.root.add(crown);} 
    addProjectorPad(){ const THREE=this.THREE; const pad=new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.16,0.04,20), new THREE.MeshStandardMaterial({ color:0x1d2631, emissive:0x123245, emissiveIntensity:0.16 })); pad.position.set(-0.82,0.83,-this.room.depth/2+0.72); this.root.add(pad); const beam=new THREE.Mesh(new THREE.CylinderGeometry(0.02,0.12,0.5,16,1,true), new THREE.MeshStandardMaterial({ color:0x7ceaff, transparent:true, opacity:0.16 })); beam.position.set(-0.82,1.1,-this.room.depth/2+0.72); this.root.add(beam);} 
    addLedStrip(){ const THREE=this.THREE; const strip=new THREE.Mesh(new THREE.BoxGeometry(this.room.width-0.8,0.02,0.04), new THREE.MeshStandardMaterial({ color:0x6d2bff, emissive:0x6d2bff, emissiveIntensity:0.8 })); strip.position.set(0,0.02,this.room.depth/2-0.4); this.root.add(strip);} 
    addFloorRunner(){ const THREE=this.THREE; const mat=new THREE.Mesh(new THREE.PlaneGeometry(0.92,2.4), new THREE.MeshStandardMaterial({ color:0x2a3441 })); mat.rotation.x=-Math.PI/2; mat.position.set(0.08,0.011,1.0); this.root.add(mat);} 
    addHexRug(){ const THREE=this.THREE; const rug=new THREE.Mesh(new THREE.CircleGeometry(0.78,6), new THREE.MeshStandardMaterial({ color:0x30485f })); rug.rotation.x=-Math.PI/2; rug.position.set(-1.2,0.012,0.5); rug.rotation.z=Math.PI/6; this.root.add(rug);} 
    addFloorGrid(){ const THREE=this.THREE; for(let x=-this.room.width/2+0.6;x<=this.room.width/2-0.6;x+=0.42){ for(let z=-this.room.depth/2+0.6;z<=this.room.depth/2-0.6;z+=0.42){ const tile=new THREE.Mesh(new THREE.PlaneGeometry(0.12,0.12), new THREE.MeshStandardMaterial({ color:0x58d8ff, emissive:0x58d8ff, emissiveIntensity:0.3 })); tile.rotation.x=-Math.PI/2; tile.position.set(x,0.011,z); this.root.add(tile);} } }
    addPartsBins(){ const THREE=this.THREE; for(let i=0;i<6;i++){ const b=new THREE.Mesh(new THREE.BoxGeometry(0.14,0.1,0.18), new THREE.MeshStandardMaterial({ color:[0xffcf7a,0x58d8ff,0x7edc8b][i%3] })); b.position.set(2.72,0.24 + Math.floor(i/2)*0.18,-this.room.depth/2+0.35+(i%2)*0.18); this.root.add(b);} }
    addRetroConsole(){ const THREE=this.THREE; const c=new THREE.Mesh(new THREE.BoxGeometry(0.38,0.12,0.26), new THREE.MeshStandardMaterial({ color:0xcfcad3 })); c.position.set(2.68,0.98,-this.room.depth/2+0.35); this.root.add(c);} 
    addBookcase(){ const THREE=this.THREE; const shelf=new THREE.Mesh(new THREE.BoxGeometry(0.82,1.42,0.24), new THREE.MeshStandardMaterial({ color:0x2f2c26 })); shelf.position.set(2.78,0.71,-0.9); this.root.add(shelf); this.addObstacle(2.78,-0.9,0.82,0.24,0.1);} 
    addModelSatellite(){ const THREE=this.THREE; const stem=new THREE.Mesh(new THREE.CylinderGeometry(0.02,0.02,0.18,8), new THREE.MeshStandardMaterial({ color:0xaeb7c4 })); stem.position.set(2.68,1.18,-this.room.depth/2+0.36); this.root.add(stem); const body=new THREE.Mesh(new THREE.BoxGeometry(0.12,0.08,0.08), new THREE.MeshStandardMaterial({ color:0x7ceaff })); body.position.set(2.68,1.28,-this.room.depth/2+0.36); this.root.add(body);} 
    addColdSpares(){ const THREE=this.THREE; const locker=new THREE.Mesh(new THREE.BoxGeometry(0.58,1.05,0.34), new THREE.MeshStandardMaterial({ color:0x25313d })); locker.position.set(2.82,0.52,1.15); this.root.add(locker); this.addObstacle(2.82,1.15,0.58,0.34,0.12);} 

    buildAutoTourPath() {
      const r = this.room;
      const candidates = [
        { x: -r.width / 2 + 1.45, z:  r.depth / 2 - 1.75 },
        { x: -r.width / 2 + 1.65, z:  1.10 },
        { x: -r.width / 2 + 1.85, z: -0.20 },
        { x: -0.85,               z:  r.depth / 2 - 1.95 },
        { x:  0.00,               z:  r.depth / 2 - 2.15 },
        { x:  0.95,               z:  r.depth / 2 - 1.95 },
        { x:  r.width / 2 - 1.85, z:  1.10 },
        { x:  r.width / 2 - 1.65, z: -0.20 },
        { x:  r.width / 2 - 1.45, z:  r.depth / 2 - 1.75 },
        { x: -1.25,               z: -1.15 },
        { x:  0.00,               z: -1.25 },
        { x:  1.25,               z: -1.15 }
      ].filter(point => !this.collides(point.x, point.z));
      this.autoPath = candidates;
      this.autoIndex = -1;
      this.autoTarget = null;
      this.autoPauseUntil = 0;
      this.autoStuckTimer = 0;
      this.autoLastPos = { x: this.player.x, z: this.player.z };
      this.chooseAutoWanderTarget();
    }

    chooseAutoWanderTarget(minDist = 1.1) {
      if (!this.autoPath.length) {
        this.autoTarget = null;
        return;
      }
      const px = this.player.x;
      const pz = this.player.z;
      const viable = this.autoPath.filter(point => Math.hypot(point.x - px, point.z - pz) >= minDist);
      const pool = viable.length ? viable : this.autoPath;
      const choice = pool[Math.floor(Math.random() * pool.length)];
      this.autoTarget = { x: choice.x, z: choice.z };
    }

    collides(x, z) {
      return this.obstacles.some(obs => {
        if (x <= obs.minX || x >= obs.maxX || z <= obs.minZ || z >= obs.maxZ) return false;
        if (!obs.footprint) return true;
        const f = obs.footprint;
        const dx = x - f.x;
        const dz = z - f.z;
        return Math.abs(dx * f.axisWidth.x + dz * f.axisWidth.z) < f.halfWidth
          && Math.abs(dx * f.axisDepth.x + dz * f.axisDepth.z) < f.halfDepth;
      });
    }

    enterArcadeView() {
      // Keep the cabinet's authored facing direction with its screen position.
      // Using position alone lost yaw and made side approaches zoom from the side.
      const target = this.screenInteractive
        ? Object.assign({}, this.screenInteractive.position, { yaw: this.screenInteractive.yaw })
        : (this.arcadeAnchor || { x: this.player.x, z: this.player.z, yaw: this.player.yaw });
      this.arcadeView = {
        x: this.player.x,
        y: this.player.y,
        z: this.player.z,
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        bob: this.player.bob,
        walkPhase: this.player.walkPhase
      };
      this.arcadeHold = true;
      document.exitPointerLock?.();
      this.pointerLocked = false;
      const lookYaw = Number.isFinite(target.yaw) ? target.yaw : this.player.yaw;
      // Fit the physical CRT with a very small safety margin. This gives the
      // playable display the largest possible view without clipping its corners.
      const verticalFov = (this.camera?.fov || 66) * Math.PI / 180;
      const aspect = Math.max(0.25, Number(this.camera?.aspect) || 1);
      const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
      const screenWidth = Math.max(0.62, Number(this.screenInteractive?.width) || 0.72);
      const screenHeight = Math.max(0.54, Number(this.screenInteractive?.height) || 0.72);
      const widthDistance = screenWidth / Math.max(0.01, 2 * Math.tan(horizontalFov / 2));
      const heightDistance = screenHeight / Math.max(0.01, 2 * Math.tan(verticalFov / 2));
      const zoomDistance = Math.max(0.66, widthDistance, heightDistance) * 1.055;
      // Three's forward vector is (-sin(yaw), 0, -cos(yaw)). Move opposite
      // that direction so the camera sits in front of the CRT and looks at it.
      const zoomX = target.x + Math.sin(lookYaw) * zoomDistance;
      const zoomZ = target.z + Math.cos(lookYaw) * zoomDistance;
      const screenY = Number.isFinite(target.y) ? target.y : this.player.y - 0.1;
      const lookPitch = clamp(Math.atan2(screenY - this.player.y, zoomDistance), -0.48, -0.04);
      // First center the player in the cabinet's standing position. Once that
      // movement finishes, ease from the full cabinet view into the CRT view.
      const standingDistance = Math.max(1.55, zoomDistance + 0.62);
      const standingPose = {
        x: target.x + Math.sin(lookYaw) * standingDistance,
        z: target.z + Math.cos(lookYaw) * standingDistance,
        yaw: lookYaw,
        pitch: clamp(Math.atan2(screenY - this.player.y, standingDistance), -0.34, -0.04)
      };
      this.arcadeTransition = {
        from: { x: this.player.x, z: this.player.z, yaw: this.player.yaw, pitch: this.player.pitch },
        to: standingPose,
        next: { x: zoomX, z: zoomZ, yaw: lookYaw, pitch: lookPitch },
        t: 0,
        duration: 0.42
      };
      this.updateOverlay();
    }

    releaseArcadeView(restorePriorView = false) {
      this.arcadeHold = false;
      const exitTarget = this.screenInteractive?.position || this.arcadeAnchor;
      if (exitTarget) {
        const safeYaw = Number.isFinite(exitTarget.yaw) ? exitTarget.yaw : Math.PI;
        const screenY = Number.isFinite(exitTarget.y) ? exitTarget.y : this.player.y - 0.1;
        const standingDistance = 1.62;
        const destination = {
          x: exitTarget.x + Math.sin(safeYaw) * standingDistance,
          z: exitTarget.z + Math.cos(safeYaw) * standingDistance,
          yaw: safeYaw,
          pitch: clamp(Math.atan2(screenY - this.player.y, standingDistance), -0.34, -0.04)
        };
        this.arcadeTransition = {
          from: { x: this.player.x, z: this.player.z, yaw: this.player.yaw, pitch: this.player.pitch },
          to: destination,
          t: 0,
          duration: 0.52
        };
      } else {
        this.arcadeTransition = null;
      }
      this.arcadeView = null;
      this.updateOverlay();
    }

    getDeskExitPose() {
      const target = this.computerInteractive?.position || { x: 0, z: -this.room.depth / 2 + 1.84 };
      const lookYaw = Number.isFinite(this.computerInteractive?.yaw) ? this.computerInteractive.yaw : 0;
      const candidates = [
        { dist: 1.08, offset: 0 },
        { dist: 1.24, offset: 0 },
        { dist: 1.42, offset: 0 },
        { dist: 1.22, offset: -0.34 },
        { dist: 1.22, offset: 0.34 },
        { dist: 1.62, offset: 0 }
      ];
      for (const candidate of candidates) {
        const baseX = target.x + Math.sin(lookYaw) * candidate.dist;
        const baseZ = target.z + Math.cos(lookYaw) * candidate.dist;
        const sideX = Math.cos(lookYaw) * candidate.offset;
        const sideZ = -Math.sin(lookYaw) * candidate.offset;
        const x = baseX + sideX;
        const z = baseZ + sideZ;
        if (!this.collides(x, z)) {
          return {
            x,
            y: this.player.y || 1.62,
            z,
            yaw: lookYaw,
            pitch: -0.05,
            bob: 0,
            walkPhase: 0
          };
        }
      }
      return {
        x: target.x,
        y: this.player.y || 1.62,
        z: target.z + 1.62,
        yaw: lookYaw,
        pitch: -0.05,
        bob: 0,
        walkPhase: 0
      };
    }

    getTerminalScreen(kind) {
      if (kind !== 'desk') return this.worldStations.find(station => station.id === kind)?.screen;
      let best;
      let bestDistance = Infinity;
      for (const {type, row, screen} of this.dynamicDisplays) {
        if (type !== 'monitor' || row !== 0) continue;
        const distance = Math.abs(screen.position.x - DESK_KEYBOARD_X);
        if (distance < bestDistance - 1e-5 || (Math.abs(distance - bestDistance) <= 1e-5 && screen.position.x < best.position.x)) {
          best = screen;
          bestDistance = distance;
        }
      }
      return best;
    }

    setActiveTerminalScreen(screen) {
      if (this.activeTerminalScreen === screen) return;
      if (this.activeTerminalScreen) this.activeTerminalScreen.visible = true;
      this.activeTerminalScreen = screen;
      if (screen) screen.visible = false;
    }

    getTerminalPose(kind) {
      const screen = this.getTerminalScreen(kind);
      if (!screen) return null;
      const T = this.THREE, center = screen.getWorldPosition(new T.Vector3());
      const front = new T.Vector3(0,0,1).applyQuaternion(screen.getWorldQuaternion(new T.Quaternion()));
      const {width,height} = screen.geometry.parameters;
      const halfFov = T.MathUtils.degToRad(this.camera.fov / 2);
      const distance = Math.max(height / .82, width / (.84 * this.camera.aspect)) / (2 * Math.tan(halfFov));
      center.addScaledVector(front,distance);
      return {x:center.x,y:center.y,z:center.z,yaw:Math.atan2(front.x,front.z),pitch:0};
    }

    getTerminalBounds(kind) {
      const screen = this.getTerminalScreen(kind);
      if (!screen) return null;
      const {width,height} = screen.geometry.parameters, rect = this.canvas.getBoundingClientRect(), T=this.THREE;
      this.camera.updateMatrixWorld();
      const corners=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([x,y])=>screen.localToWorld(new T.Vector3(x*width/2,y*height/2,0)).project(this.camera));
      const xs=corners.map(p=>rect.left+(1+p.x)*rect.width/2),ys=corners.map(p=>rect.top+(1-p.y)*rect.height/2);
      return {left:Math.min(...xs),top:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};
    }

    enterComputerView(options = {}) {
      const target = this.computerInteractive?.position || { x: this.player.x, z: this.player.z };
      const lookYaw = Number.isFinite(this.computerInteractive?.yaw) ? this.computerInteractive.yaw : 0;
      this.computerView = options.exitAtDesk ? this.getDeskExitPose() : {
        x: this.player.x,
        y: this.player.y,
        z: this.player.z,
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        bob: this.player.bob,
        walkPhase: this.player.walkPhase
      };
      this.computerHold = true;
      this.releaseManualControl();
      const zoomDistance = 0.18;
      const zoomX = target.x - Math.sin(lookYaw) * zoomDistance;
      const zoomZ = target.z - Math.cos(lookYaw) * zoomDistance;
      const terminalPose = options.terminal ? this.getTerminalPose(options.terminal) : null;
      this.computerTransition = {
        from: { x: this.player.x, y: this.player.y, z: this.player.z, yaw: this.player.yaw, pitch: this.player.pitch },
        to: terminalPose || { x: zoomX, z: zoomZ, yaw: lookYaw, pitch: -0.04 },
        t: 0,
        duration: Number.isFinite(Number(options.duration)) ? Number(options.duration) : 0.52,
        mode: 'enter',
        onComplete: typeof options.onComplete === 'function' ? options.onComplete : null
      };
      this.updateOverlay();
    }

    releaseComputerView(restorePriorView = false, options = {}) {
      const target = this.computerInteractive?.position;
      const chooseSafeDeskExit = () => {
        if (!target) return this.computerView || this.getDeskExitPose();
        const safeYaw = Number.isFinite(this.computerInteractive?.yaw) ? this.computerInteractive.yaw : 0;
        for (const dist of [1.08, 1.24, 1.42, 1.62, 1.9]) {
          const sx = target.x + Math.sin(safeYaw) * dist;
          const sz = target.z + Math.cos(safeYaw) * dist;
          if (!this.collides(sx, sz)) {
            return { x: sx, y: this.player.y || 1.62, z: sz, yaw: safeYaw, pitch: -0.05, bob: 0, walkPhase: 0 };
          }
        }
        return this.getDeskExitPose();
      };
      let destination = restorePriorView && this.computerView ? Object.assign({}, this.computerView) : chooseSafeDeskExit();
      const needsSafeExit = restorePriorView && (!this.computerView || this.collides(destination.x, destination.z) || this.getDeskDistance() < 0.92);
      if (needsSafeExit && !options.station) destination = chooseSafeDeskExit();
      if (!destination) destination = this.getDeskExitPose();
      this.computerHold = true;
      this.computerTransition = {
        from: { x: this.player.x, y: this.player.y, z: this.player.z, yaw: this.player.yaw, pitch: this.player.pitch },
        to: { x: destination.x, y: destination.y, z: destination.z, yaw: Number.isFinite(destination.yaw) ? destination.yaw : this.player.yaw, pitch: Number.isFinite(destination.pitch) ? destination.pitch : -0.05 },
        t: 0,
        duration: Number.isFinite(Number(options.duration)) ? Number(options.duration) : 0.44,
        mode: 'exit',
        destination,
        onComplete: typeof options.onComplete === 'function' ? options.onComplete : null
      };
      this.updateOverlay();
    }

    getDeskDistance() {
      const target = this.computerInteractive?.position;
      if (!target) return 999;
      return Math.hypot(this.player.x - target.x, this.player.z - target.z);
    }

    getWorldStationsInReach() {
      return (this.worldStations || []).filter(station =>
        Math.hypot(this.player.x - station.x, this.player.z - station.z) <= (station.radius || 1.35));
    }

    getNearbyWorldStation(hit, stations = this.getWorldStationsInReach()) {
      if (!stations.length) return null;
      if (hit === undefined) hit = this.getInteractionRayHit();
      for (let object = hit?.object; object; object = object.parent) {
        const id = object.userData.interactionStation;
        if (id) return stations.find(station => station.id === id) || null;
      }
      return null;
    }

    getInteractionRayHit() {
      if (!this.camera || !this.root || !this.THREE?.Raycaster) return null;
      if (!this._stationRaycaster) this._stationRaycaster = new this.THREE.Raycaster();
      this.camera.updateMatrixWorld(true);
      this.root.updateMatrixWorld(true);
      this._stationRaycaster.setFromCamera(new this.THREE.Vector2(0, 0), this.camera);
      this._stationRaycaster.far = 4;
      const meshes = [];
      const visit = object => {
        if (!object.visible || object === this.placementMode?.ghost || object.userData.customFloorTiles) return;
        if (object.isMesh && !object.userData.isDecorMoveHitbox) meshes.push(object);
        object.children.forEach(visit);
      };
      this.root.children.forEach(visit);
      return this._stationRaycaster.intersectObjects(meshes, false).find(({object,face}) => {
        const material=Array.isArray(object.material) ? object.material[face?.materialIndex ?? 0] : object.material;
        return material && material.visible !== false && (!material.transparent || material.opacity > .05);
      }) || null;
    }

    getArcadeDistance() {
      const target = this.screenInteractive?.position || this.arcadeAnchor;
      if (!target) return 999;
      return Math.hypot(this.player.x - target.x, this.player.z - target.z);
    }

    update(dt) {
      if (!this.loaded) return;
      if (this.computerTransition) {
        const transition = this.computerTransition;
        transition.t = Math.min(1, transition.t + dt / Math.max(0.001, transition.duration));
        const s = transition.t * transition.t * (3 - 2 * transition.t);
        this.player.x = lerp(transition.from.x, transition.to.x, s);
        if(Number.isFinite(transition.from.y)&&Number.isFinite(transition.to.y))this.player.y=lerp(transition.from.y,transition.to.y,s);
        this.player.z = lerp(transition.from.z, transition.to.z, s);
        this.player.yaw = lerpAngle(transition.from.yaw, transition.to.yaw, s);
        this.player.pitch = lerp(transition.from.pitch, transition.to.pitch, s);
        this.player.bob = 0;
        if (transition.t >= 1) {
          const done = transition.onComplete;
          if (transition.mode === 'exit') {
            const destination = transition.destination || transition.to || null;
            if (destination) {
              this.player.x = destination.x;
              this.player.y = destination.y || this.player.y || 1.62;
              this.player.z = destination.z;
              this.player.yaw = Number.isFinite(destination.yaw) ? destination.yaw : this.player.yaw;
              this.player.pitch = Number.isFinite(destination.pitch) ? destination.pitch : -0.05;
              this.player.bob = destination.bob || 0;
              this.player.walkPhase = destination.walkPhase || 0;
            }
            this.computerHold = false;
            this.computerView = null;
          }
          this.computerTransition = null;
          this.updateOverlay();
          if (typeof done === 'function') done();
        }
      } else if (this.arcadeTransition) {
        this.arcadeTransition.t = Math.min(1, this.arcadeTransition.t + dt / this.arcadeTransition.duration);
        const s = this.arcadeTransition.t * this.arcadeTransition.t * (3 - 2 * this.arcadeTransition.t);
        this.player.x = lerp(this.arcadeTransition.from.x, this.arcadeTransition.to.x, s);
        this.player.z = lerp(this.arcadeTransition.from.z, this.arcadeTransition.to.z, s);
        this.player.yaw = lerp(this.arcadeTransition.from.yaw, this.arcadeTransition.to.yaw, s);
        this.player.pitch = lerp(this.arcadeTransition.from.pitch, this.arcadeTransition.to.pitch, s);
        this.player.bob = 0;
        if (this.arcadeTransition.t >= 1) {
          const next = this.arcadeTransition.next;
          this.arcadeTransition = next
            ? { from: Object.assign({}, this.arcadeTransition.to), to: next, t: 0, duration: 0.46 }
            : null;
        }
      } else if (this.computerHold || this.arcadeHold) {
        this.player.bob = 0;
      } else if (this.isTopDownEditActive()) {
        this.updateTopDownEditView();
      } else if (this.isManualControlActive()) this.updateManual(dt);
      else {
        // No room autopilot: outside pointer lock, the player stays where they left off.
        this.player.bob = lerp(this.player.bob, 0, 0.12);
      }
      this.updateFloorBot(dt);
      this.camera.position.set(this.player.x, this.player.y + this.player.bob, this.player.z);
      this.camera.rotation.set(this.player.pitch, this.player.yaw, 0, 'YXZ');
      this.updateFreeRoamPlacement();
      const now = performance.now();
      const overlayInterval = this.graphicsProfile?.overlayInterval || 110;
      if (now >= this.nextOverlayUpdateAt) {
        this.nextOverlayUpdateAt = now + overlayInterval;
        this.updateOverlay();
      }
    }

    updateManual(dt) {
      const speed = (this.keys.shift ? 3.6 : 2.35) * dt;
      let strafe = 0;
      let forward = 0;
      if (this.keys.w || this.keys.arrowup) forward += 1;
      if (this.keys.s || this.keys.arrowdown) forward -= 1;
      if (this.keys.a || this.keys.arrowleft) strafe -= 1;
      if (this.keys.d || this.keys.arrowright) strafe += 1;
      if (this.mobileControls.active) {
        const touchLength = Math.hypot(this.mobileControls.strafe, this.mobileControls.forward);
        if (touchLength > 0.08) {
          strafe += this.mobileControls.strafe;
          forward += this.mobileControls.forward;
        }
      }
      const length = Math.max(1, Math.hypot(strafe, forward));
      strafe /= length;
      forward /= length;
      if (strafe || forward) {
        const dir = this._movementDirection || (this._movementDirection = new this.THREE.Vector3());
        const right = this._movementRight || (this._movementRight = new this.THREE.Vector3());
        const worldUp = this._worldUp || (this._worldUp = new this.THREE.Vector3(0, 1, 0));
        this.camera.getWorldDirection(dir);
        dir.y = 0;
        dir.normalize();
        right.crossVectors(dir, worldUp).normalize();
        const dx = (dir.x * forward + right.x * strafe) * speed;
        const dz = (dir.z * forward + right.z * strafe) * speed;
        this.tryMove(dx, dz);
        this.player.walkPhase += dt * 10;
        this.player.bob = Math.sin(this.player.walkPhase) * 0.03;
        this.updateFootstepAudio(true, !!this.keys.shift, dt);
      } else {
        this.player.bob = lerp(this.player.bob, 0, 0.12);
        this.updateFootstepAudio(false, false, dt);
      }
    }

    tryMove(dx, dz) {
      const r = this.room;
      const nx = clamp(this.player.x + dx, -r.width / 2 + 0.48, r.width / 2 - 0.48);
      const nz = clamp(this.player.z + dz, -r.depth / 2 + 0.48, r.depth / 2 - 0.48);
      if (!this.collides(nx, this.player.z)) this.player.x = nx;
      if (!this.collides(this.player.x, nz)) this.player.z = nz;
    }

    updateAuto(dt) {
      if (!this.autoPath.length) return;
      const now = performance.now() / 1000;
      if (!this.autoTarget) this.chooseAutoWanderTarget();
      const target = this.autoTarget;
      if (!target) return;

      const dx = target.x - this.player.x;
      const dz = target.z - this.player.z;
      const dist = Math.hypot(dx, dz);
      const progress = Math.hypot(this.player.x - (this.autoLastPos?.x ?? this.player.x), this.player.z - (this.autoLastPos?.z ?? this.player.z));
      this.autoLastPos = { x: this.player.x, z: this.player.z };

      if (dist < 0.14) {
        this.player.x = target.x;
        this.player.z = target.z;
        this.autoPauseUntil = 0;
        this.autoStuckTimer = 0;
        this.chooseAutoWanderTarget(1.35);
      } else {
        // Auto-tour must use the same facing convention as the camera/manual controls.
        // In this scene, camera forward on yaw=0 is negative Z, so desired yaw must point
        // the camera's actual forward vector (-sin(yaw), -cos(yaw)) toward the target.
        const desiredYaw = Math.atan2(this.player.x - target.x, this.player.z - target.z);
        let yawDelta = desiredYaw - this.player.yaw;
        while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
        while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;

        const autoMoveRate = 0.68;
        const turnRate = autoMoveRate * dt;
        const turnStep = Math.max(-turnRate, Math.min(turnRate, yawDelta));
        this.player.yaw += turnStep;

        // Recompute after turning so the movement gate uses the fresh facing, not the stale one.
        let postTurnDelta = desiredYaw - this.player.yaw;
        while (postTurnDelta > Math.PI) postTurnDelta -= Math.PI * 2;
        while (postTurnDelta < -Math.PI) postTurnDelta += Math.PI * 2;

        const facingThreshold = 0.26;
        if (Math.abs(postTurnDelta) < facingThreshold) {
          const speed = autoMoveRate * dt;
          const step = Math.min(speed, dist);
          const forwardX = -Math.sin(this.player.yaw) * step;
          const forwardZ = -Math.cos(this.player.yaw) * step;
          this.tryMove(forwardX, forwardZ);
          this.player.walkPhase += dt * 8.5;
          this.player.bob = Math.sin(this.player.walkPhase) * 0.01;
        } else {
          this.player.bob = lerp(this.player.bob, 0, 0.15);
        }

        if (progress < 0.0008) this.autoStuckTimer += dt;
        else this.autoStuckTimer = 0;
        if (this.autoStuckTimer > 0.45) {
          this.autoStuckTimer = 0;
          this.chooseAutoWanderTarget(0.9);
        }
      }
      this.player.pitch = lerp(this.player.pitch, -0.06, 0.04);
    }

    getFloorBotPatrolPoints() {
      const r = this.room;
      return [
        { x:  r.width / 2 - 1.60, z:  r.depth / 2 - 1.90 },
        { x:  r.width / 2 - 1.95, z:  0.95 },
        { x:  0.95,               z:  0.30 },
        { x:  0.00,               z: -0.35 },
        { x: -0.95,               z: -0.95 },
        { x: -r.width / 2 + 1.80, z: -0.35 },
        { x: -0.60,               z:  1.10 },
        { x:  r.width / 2 - 1.35, z:  0.35 }
      ];
    }

    updateFloorBot(dt) {
      if (!this.floorBot.active) return;
      const THREE = this.THREE;
      const bot = this.floorBot;
      const patrolPoints = bot.patrolPoints || (bot.patrolPoints = this.getFloorBotPatrolPoints().filter(point => !this.collides(point.x, point.z)));
      if (!patrolPoints.length) return;
      if (!this.floorBot.mesh) {
        const bot = new THREE.Group();
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.10, 20), new THREE.MeshStandardMaterial({ color: 0xe7eef6, roughness: 0.82 }));
        base.position.y = 0.05;
        bot.add(base);
        const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 20), new THREE.MeshStandardMaterial({ color: 0x202a34, roughness: 0.88 }));
        skirt.position.y = 0.02;
        bot.add(skirt);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 18), new THREE.MeshStandardMaterial({ color: 0x9ff8ff, transparent: true, opacity: 0.58, emissive: 0x58d8ff, emissiveIntensity: 0.30 }));
        dome.position.y = 0.18;
        bot.add(dome);
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.04, 0.01), new THREE.MeshStandardMaterial({ color: 0x081117, emissive: 0x6ef4ff, emissiveIntensity: 0.65 }));
        eye.position.set(0, 0.17, -0.17);
        bot.add(eye);
        const wheelL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 12), new THREE.MeshStandardMaterial({ color: 0x151a20, roughness: 0.9 }));
        wheelL.rotation.z = Math.PI / 2;
        wheelL.position.set(-0.18, 0.05, 0.03);
        bot.add(wheelL);
        const wheelR = wheelL.clone();
        wheelR.position.x = 0.18;
        bot.add(wheelR);
        this.floorBot.mesh = bot;
        this.root.add(bot);
        this.floorBot.mesh.position.set(this.floorBot.x, 0, this.floorBot.z);
        this.registerSelectableDecor(bot, { id: 'floor-bot', zone: 'floor', placement: this.getFloorBotDockPlacement() });
        if (!this.floorBot.hasAnnouncedOnline) {
          this.floorBot.hasAnnouncedOnline = true;
          this.speakBotLine('__personality_online__');
          this.floorBot.lastLineAt = performance.now();
        }
      }

      const now = performance.now();
      const moveToward = (tx, tz, speedScale = 1) => {
        const dx = tx - bot.x;
        const dz = tz - bot.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 0.08) {
          bot.x = tx;
          bot.z = tz;
          bot.mesh.position.set(bot.x, 0, bot.z);
          return true;
        }
        const step = Math.min(dist, bot.speed * speedScale * dt);
        const nx = bot.x + (dx / dist) * step;
        const nz = bot.z + (dz / dist) * step;
        if (!this.collides(nx, nz)) {
          bot.x = nx;
          bot.z = nz;
        }
        bot.mesh.position.set(bot.x, 0, bot.z);
        bot.mesh.rotation.y = Math.atan2(dx, dz);
        return false;
      };

      if (bot.state === 'charging') {
        if (this.moveMode) this.dockFloorBotForMoveMode();
        bot.x = bot.homeX;
        bot.z = bot.homeZ;
        bot.mesh.position.set(bot.x, 0, bot.z);
        const dockWorld = this.getFloorBotDockWorld();
        bot.mesh.rotation.y = Number.isFinite(Number(dockWorld.rotationY)) ? Number(dockWorld.rotationY) : 0;
        if (!this.moveMode && now >= (bot.chargeUntil || 0)) {
          bot.state = 'patrol';
          bot.routeIndex = 0;
          bot.dwellUntil = now + 350;
          bot.patrolStartedAt = now;
          bot.hasAnnouncedResume = false;
        }
        if (!bot.hasAnnouncedResume && now >= (bot.chargeUntil || 0) - 250) {
          this.speakBotLine('__personality_resume__');
          bot.hasAnnouncedResume = true;
          bot.lastLineAt = now;
        }
        return;
      }

      if (bot.state === 'return') {
        const docked = moveToward(bot.homeX, bot.homeZ, 1.1);
        if (docked) {
          bot.state = 'charging';
          bot.chargeUntil = now + 60000;
          bot.hasAnnouncedResume = false;
        }
        return;
      }

      if (!bot.patrolStartedAt) bot.patrolStartedAt = now;
      if (now - bot.patrolStartedAt >= 300000) {
        bot.state = 'return';
        this.speakBotLine('__personality_charge__');
        bot.lastLineAt = now;
        return;
      }

      const waypoint = patrolPoints[bot.routeIndex % patrolPoints.length];
      if (bot.dwellUntil && now < bot.dwellUntil) {
        bot.mesh.position.set(bot.x, 0, bot.z);
        return;
      }
      const arrived = moveToward(waypoint.x, waypoint.z, 1.0);
      if (arrived) {
        bot.routeIndex = (bot.routeIndex + 1) % patrolPoints.length;
        bot.loopCount += 1;
        bot.dwellUntil = now + 800;
        if (bot.loopCount % patrolPoints.length === 0) {
          this.speakBotLine('__personality_loop__');
          bot.lastLineAt = now;
        }
        return;
      }
      const chatterInterval = Math.max(12000, 44000 / Math.max(0.25, Number((this.state.floorBotProfile || {}).speechFrequency || 1)));
      if (!bot.lastLineAt || now - bot.lastLineAt > chatterInterval) {
        bot.lastLineAt = now;
        const lines = [
          '{name} is sweeping the perimeter.',
          '{name} reports uptime is acceptable.',
          '{name} is conducting a highly scientific patrol.',
          '{name} is definitely not joyriding.'
        ];
        this.speakBotLine('__personality_patrol__');
      }
    }

    renderDynamicDisplays(t) {
      if (!this.dynamicDisplays.length) return;
      const minimumInterval = this.graphicsProfile?.displayInterval || 0.24;
      this.dynamicDisplays.forEach(display => {
        if (display.screen && display.screen === this.activeTerminalScreen) return;
        if (display.nextFrameAt && t < display.nextFrameAt) return;
        const displayInterval = display.type === 'arcade' && this.arcadeScreenRenderer
          ? (display.interval || 0.066)
          : Math.max(display.interval || 0.12, minimumInterval);
        display.nextFrameAt = t + displayInterval;
        if (display.type === 'arcadeMarquee' || display.type === 'debtKeepsake') {
          this.drawArchivePlate(display);
        } else if (display.type === 'monitor') {
          const { ctx, canvas, texture, color, seed, mode, screen, index } = display;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.fillStyle = '#081118';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          const tt = t * 1.4 + seed;
          const palettes = [
            ['#6ef4a1','#173b2b','#9df7cf'],
            ['#58d8ff','#0e3142','#9cecff'],
            ['#ffcf7a','#4b3211','#ffe2ad'],
            ['#c1a2ff','#2d1d4d','#e2d3ff'],
            ['#ff9bd4','#4d1733','#ffd3ec'],
            ['#9ff2a2','#183f1d','#d8ffdc']
          ];
          const [main, dark, accent] = palettes[mode % palettes.length];
          if (mode === 0) {
            ctx.fillStyle = dark; ctx.fillRect(14, 16, 228, 24);
            for (let i=0;i<18;i++){ const h=18+Math.abs(Math.sin(tt+i*0.35))*60; ctx.fillStyle=main; ctx.fillRect(18+i*12, 126-h, 7, h); }
            ctx.fillStyle = accent; ctx.font = '700 14px Arial'; ctx.fillText('LOAD / THROUGHPUT', 18, 32);
          } else if (mode === 1) {
            ctx.strokeStyle = 'rgba(255,255,255,0.12)';
            for (let x=18;x<238;x+=22){ctx.beginPath();ctx.moveTo(x,18);ctx.lineTo(x,144);ctx.stroke();}
            ctx.beginPath(); ctx.strokeStyle = main; ctx.lineWidth = 3;
            for (let x=18;x<238;x+=6){ const y=84 + Math.sin(tt*1.8 + x*0.05)*28 + Math.cos(tt*0.8 + x*0.09)*10; if (x===18) ctx.moveTo(x,y); else ctx.lineTo(x,y);} ctx.stroke();
            ctx.fillStyle = accent; ctx.font='700 14px Arial'; ctx.fillText('LATENCY TRACE',18,32);
          } else if (mode === 2) {
            ctx.fillStyle = dark; ctx.fillRect(16, 18, 224, 120);
            for (let i=0;i<9;i++){ const w=100+Math.sin(tt+i)*90; ctx.fillStyle=i%2?main:accent; ctx.fillRect(24, 34+i*11, Math.max(16,w), 7);} ctx.fillStyle='#fff'; ctx.font='700 14px Arial'; ctx.fillText('TASK QUEUE',18,32);
          } else if (mode === 3) {
            ctx.fillStyle = dark; ctx.fillRect(16, 18, 224, 120);
            for (let y=0;y<5;y++){ for (let x=0;x<7;x++){ const glow = (Math.sin(tt*2 + x*0.8 + y)+1)/2; ctx.fillStyle = glow>0.55?main:accent; ctx.fillRect(24+x*28, 36+y*18, 18, 12); }}
            ctx.fillStyle = '#fff'; ctx.font='700 14px Arial'; ctx.fillText('NODE MAP',18,32);
          } else if (mode === 4) {
            ctx.fillStyle = dark; ctx.fillRect(16, 18, 224, 120);
            ctx.fillStyle = accent; ctx.font='700 14px Arial'; ctx.fillText('LOG STREAM',18,32);
            ctx.font='600 11px monospace';
            for (let i=0;i<7;i++){ ctx.fillStyle = i%2?main:accent; ctx.fillText(`[${(10+i).toString().padStart(2,'0')}:0${i}] service-${(index+i)%5} ok`, 22, 50+i*13); }
          } else {
            ctx.fillStyle = dark; ctx.fillRect(16, 18, 224, 120);
            for (let i=0;i<12;i++){ const x=24+i*17; const h=18+((Math.sin(tt*1.7+i*0.6)+1)*0.5)*70; ctx.fillStyle=i%3===0?main:accent; ctx.fillRect(x, 128-h, 12, h); }
            ctx.fillStyle = '#fff'; ctx.font='700 14px Arial'; ctx.fillText('POWER / THERMALS',18,32);
          }
          if (screen && screen.material) screen.material.emissiveIntensity = 0.34 + Math.abs(Math.sin(tt*1.3))*0.08;
          texture.needsUpdate = true;
          return;
        }
        if (display.type === 'arcade') {
          const { ctx, canvas, texture, screen } = display;
          if (this.arcadeScreenRenderer) {
            try {
              this.arcadeScreenRenderer(ctx, canvas.width, canvas.height, t);
              if (screen?.material?.emissive) screen.material.emissiveIntensity = 0.62 + Math.abs(Math.sin(t * 2.2)) * 0.10;
              texture.needsUpdate = true;
              return;
            } catch (error) {
              console.warn('Arcade screen renderer failed; restoring attract display.', error);
              this.arcadeScreenRenderer = null;
            }
          }
          const state = this.arcadeScreenState || { mode: 'attract', title: 'UPTIME ARCADE' };
          const now = t * 1.45;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.fillStyle = '#02050a';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.strokeStyle = '#45f7ff';
          ctx.lineWidth = 7;
          ctx.strokeRect(13, 13, canvas.width - 26, canvas.height - 26);
          ctx.strokeStyle = 'rgba(255,79,216,0.66)';
          ctx.lineWidth = 2;
          ctx.strokeRect(23, 23, canvas.width - 46, canvas.height - 46);
          ctx.fillStyle = 'rgba(69,247,255,0.17)';
          for (let y = 46; y < canvas.height - 30; y += 22) ctx.fillRect(30, y, canvas.width - 60, 1);
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'left';
          ctx.fillStyle = '#57f4ff';
          ctx.font = '900 38px monospace';
          ctx.fillText('UPTIME ARCADE', 46, 62);
          const activeTitle = String(state.title || 'UPTIME ARCADE').toUpperCase();
          if (state.mode === 'game' || state.mode === 'paused') {
            ctx.fillStyle = state.mode === 'paused' ? '#ffd34d' : '#7dff68';
            ctx.font = '800 17px monospace';
            ctx.fillText(state.mode === 'paused' ? 'SESSION PAUSED' : 'NOW PLAYING', 48, 110);
            ctx.fillStyle = '#f7fbff';
            ctx.font = '900 27px monospace';
            ctx.fillText(activeTitle.slice(0, 22), 48, 150);
            ctx.fillStyle = '#ff4fd8';
            ctx.font = '800 15px monospace';
            ctx.fillText(state.mode === 'paused' ? 'PRESS E TO RESUME' : 'CRT LINK ACTIVE', 48, 206);
          } else {
            const games = ['BOMBMOPPER', 'STACK OVERFLOW', 'CIRCUIT BREAKER', 'CTRL+ALT+DEFEAT', 'MORTAL KONFIG'];
            const selected = Math.floor(now * 0.55) % games.length;
            games.forEach((game, index) => {
              const y = 116 + index * 40;
              ctx.fillStyle = index === selected ? '#ff4fd8' : '#a8eaff';
              ctx.font = index === selected ? '900 19px monospace' : '700 16px monospace';
              ctx.fillText(`${index === selected ? '>' : ' '} ${game}`, 48, y);
            });
            ctx.fillStyle = '#ffd34d';
            ctx.font = '900 17px monospace';
            ctx.fillText('PRESS E TO PLAY', 48, 338);
          }
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(28, 0, 4, canvas.height);
          ctx.fillRect(canvas.width - 32, 0, 4, canvas.height);
          if (screen?.material?.emissive) screen.material.emissiveIntensity = 0.54 + Math.abs(Math.sin(now * 1.4)) * 0.16;
          texture.needsUpdate = true;
          return;
        }
        if (!['noc', 'missionBoard', 'network', 'relay'].includes(display.type)) return;
        if (display.type === 'noc') this.drawNocOperationsDisplay(display, t);
        if (display.type === 'missionBoard') this.drawMissionBoardDisplay(display, t);
        if (display.type === 'network') this.drawNetworkDisplay(display, t);
        if (display.type === 'relay') this.drawFounderRelayDisplay(display, t);
      });
    }

    drawDisplayShell(display, accent, fill) {
      const { ctx, canvas } = display;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 5;
      ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
      ctx.strokeStyle = 'rgba(255,255,255,0.055)';
      ctx.lineWidth = 1;
      for (let y = 84; y < canvas.height - 26; y += 28) {
        ctx.beginPath(); ctx.moveTo(26, y); ctx.lineTo(canvas.width - 26, y); ctx.stroke();
      }
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.shadowBlur = 0;
    }

    drawDisplayTitle(ctx, title, subline, accent) {
      ctx.fillStyle = accent;
      ctx.font = '800 42px "Courier New", monospace';
      ctx.fillText(title, 34, 48);
      ctx.fillStyle = '#d7edf7';
      ctx.font = '700 18px "Courier New", monospace';
      ctx.fillText(subline, 36, 80);
    }

    drawNocOperationsDisplay(display, t) {
      const { ctx, canvas, texture, screen } = display;
      const data = this.operationsData || {};
      const alert = (data.activeIncidents || []).length > 0;
      const accent = alert ? '#ffadb7' : '#93ffd8';
      this.drawDisplayShell(display, accent, '#041119');
      this.drawDisplayTitle(ctx, 'NOC // LIVE', alert ? `${data.activeIncidents.length} INCIDENT${data.activeIncidents.length === 1 ? '' : 'S'} NEED RESPONSE` : 'SYSTEMS NOMINAL // LIVE TELEMETRY', accent);
      const metrics = [
        ['TREASURY', data.credits || '0 CC'], ['NET', data.income || '0 CC/s'], ['CAPACITY', data.capacity || '0 / 0'], ['TEAMS', `${data.availableTeams || 0} / ${data.totalTeams || 0}`]
      ];
      metrics.forEach(([label, value], index) => {
        const x = 34 + index * 244;
        ctx.fillStyle = 'rgba(110,221,255,0.15)'; ctx.fillRect(x, 104, 218, 66);
        ctx.strokeStyle = 'rgba(144,235,255,0.42)'; ctx.strokeRect(x, 104, 218, 66);
        ctx.fillStyle = '#c8e9f5'; ctx.font = '700 15px "Courier New", monospace'; ctx.fillText(label, x + 12, 123);
        ctx.fillStyle = '#ffffff'; ctx.font = '800 23px "Courier New", monospace'; ctx.fillText(String(value).slice(0, 16), x + 12, 151);
      });
      const incidents = data.activeIncidents || [];
      const missions = data.activeMissions || [];
      ctx.fillStyle = alert ? '#ff9da7' : '#8debc7'; ctx.font = '800 18px "Courier New", monospace'; ctx.fillText(alert ? 'ACTIVE ALERTS' : 'ACTIVE MISSIONS', 38, 210);
      const entries = (alert ? incidents : missions).slice(0, 3);
      if (!entries.length) {
        ctx.fillStyle = '#d9edf5'; ctx.font = '700 17px "Courier New", monospace';
        ctx.fillText(alert ? 'No unresolved incidents.' : 'No teams currently deployed.', 38, 246);
      }
      entries.forEach((entry, index) => {
        const y = 246 + index * 48;
        ctx.fillStyle = index % 2 ? 'rgba(255,255,255,0.055)' : 'rgba(255,255,255,0.095)'; ctx.fillRect(34, y - 18, 534, 34);
        ctx.fillStyle = alert ? '#ffe1e4' : '#e5fff4'; ctx.font = '700 17px "Courier New", monospace'; ctx.fillText(String(entry.name || 'OPERATIONS').slice(0, 34), 48, y);
        ctx.fillStyle = '#c8e7f5'; ctx.font = '700 14px "Courier New", monospace'; ctx.fillText(entry.remaining || '', 438, y);
      });
      ctx.fillStyle = '#8ddfff'; ctx.font = '800 18px "Courier New", monospace'; ctx.fillText('REGION UPLINKS', 626, 210);
      const regions = data.unlockedRegions || [];
      const cx = 810; const cy = 338;
      const count = Math.max(1, Math.min(8, regions.length || 1));
      ctx.strokeStyle = 'rgba(111,224,255,0.36)'; ctx.lineWidth = 2;
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * TAU + t * 0.12;
        const x = cx + Math.cos(angle) * 122;
        const y = cy + Math.sin(angle) * 74;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke();
        ctx.fillStyle = i === 0 ? '#78f5c9' : '#72dfff'; ctx.fillRect(x - 7, y - 7, 14, 14);
      }
      ctx.fillStyle = '#e7fbff'; ctx.fillRect(cx - 12, cy - 12, 24, 24);
      ctx.fillStyle = '#cce9f5'; ctx.font = '700 14px "Courier New", monospace'; ctx.fillText(`${regions.length || 0} REGIONS ONLINE`, 704, 454);
      const scanY = 100 + ((t * 26) % 350); ctx.fillStyle = 'rgba(114,239,203,0.07)'; ctx.fillRect(24, scanY, canvas.width - 48, 4);
      if (screen?.material?.emissive) screen.material.emissiveIntensity = 0.42 + Math.abs(Math.sin(t * 1.15)) * 0.12;
      texture.needsUpdate = true;
    }

    drawMissionBoardDisplay(display, t) {
      const { ctx, canvas, texture, screen } = display;
      const data = this.operationsData || {};
      this.drawDisplayShell(display, '#ffd18a', '#160f07');
      this.drawDisplayTitle(ctx, 'MISSION BOARD', `${data.availableTeams || 0} TEAMS READY // ${data.availableMissionCount || 0} JOBS AVAILABLE`, '#ffe0a6');
      const missions = (data.activeMissions || []).slice(0, 3);
      const cards = missions.length ? missions : [{ name: 'OPEN QUEUE', remaining: `${data.availableMissionCount || 0} jobs awaiting dispatch`, teams: data.availableTeams || 0 }];
      cards.forEach((mission, index) => {
        const x = 40 + index * 318;
        const cardColor = ['#f4d692', '#bce9ff', '#ffd2e5'][index % 3];
        ctx.fillStyle = cardColor; ctx.fillRect(x, 122, 276, 274);
        ctx.fillStyle = 'rgba(26,19,11,0.42)'; ctx.fillRect(x + 12, 138, 252, 2);
        ctx.fillStyle = '#21160c'; ctx.font = '800 18px "Courier New", monospace'; ctx.fillText(index < missions.length ? 'ACTIVE DISPATCH' : 'NEXT ACTION', x + 16, 166);
        ctx.font = '800 22px "Courier New", monospace';
        const words = String(mission.name || 'MISSION').toUpperCase().slice(0, 21).match(/.{1,13}(?:\s|$)|.{1,13}/g) || [];
        words.slice(0, 2).forEach((line, lineIndex) => ctx.fillText(line.trim(), x + 16, 212 + lineIndex * 30));
        ctx.fillStyle = '#493616'; ctx.font = '700 16px "Courier New", monospace'; ctx.fillText(String(mission.remaining || '').slice(0, 25), x + 16, 308);
        ctx.fillText(`${mission.teams || 0} TEAM${mission.teams === 1 ? '' : 'S'}`, x + 16, 342);
        ctx.strokeStyle = 'rgba(65,46,25,0.40)'; ctx.lineWidth = 2; ctx.strokeRect(x + 10, 112, 296, 304);
      });
      const pulse = 0.4 + Math.abs(Math.sin(t * 1.4)) * 0.6;
      ctx.fillStyle = `rgba(255,202,125,${0.18 + pulse * 0.18})`; ctx.fillRect(38, 438, canvas.width - 76, 16);
      ctx.fillStyle = '#fff1cf'; ctx.font = '800 16px "Courier New", monospace'; ctx.fillText('PRESS E FOR THE FULL OPERATIONS BOARD', 266, 468);
      if (screen?.material?.emissive) screen.material.emissiveIntensity = 0.34 + pulse * 0.12;
      texture.needsUpdate = true;
    }

    drawNetworkDisplay(display, t) {
      const { ctx, canvas, texture, screen } = display;
      const data = this.operationsData || {};
      this.drawDisplayShell(display, '#9bd5ff', '#040d1b');
      this.drawDisplayTitle(ctx, 'UPLINK MAP', `${(data.unlockedRegions || []).length} REGIONAL SITES // EXPANSION ROUTE`, '#b7e6ff');
      const regions = (data.unlockedRegions || []).slice(0, 8);
      const centerX = 510; const centerY = 290;
      const count = Math.max(1, regions.length);
      ctx.strokeStyle = 'rgba(123,212,255,0.34)'; ctx.lineWidth = 3;
      regions.forEach((region, index) => {
        const angle = -Math.PI / 2 + (index / count) * TAU + Math.sin(t * 0.35) * 0.03;
        const x = centerX + Math.cos(angle) * 310;
        const y = centerY + Math.sin(angle) * 130;
        ctx.beginPath(); ctx.moveTo(centerX, centerY); ctx.lineTo(x, y); ctx.stroke();
        ctx.fillStyle = index === 0 ? '#8cf3ce' : '#89ceff'; ctx.beginPath(); ctx.arc(x, y, 16, 0, TAU); ctx.fill();
        ctx.fillStyle = '#e8f8ff'; ctx.font = '800 15px "Courier New", monospace'; ctx.fillText(String(region.name || 'SITE').toUpperCase().slice(0, 14), x - 48, y + 34);
        ctx.fillStyle = '#d7edff'; ctx.font = '700 13px "Courier New", monospace'; ctx.fillText(`LV ${region.level || 1}`, x - 20, y + 52);
      });
      ctx.fillStyle = '#f1fdff'; ctx.beginPath(); ctx.arc(centerX, centerY, 28, 0, TAU); ctx.fill();
      ctx.fillStyle = '#183a5a'; ctx.font = '900 15px "Courier New", monospace'; ctx.fillText('HQ', centerX - 15, centerY + 5);
      if (!regions.length) {
        ctx.fillStyle = '#e3f4ff'; ctx.font = '800 20px "Courier New", monospace'; ctx.fillText('FIRST EXPANSION AWAITS', 372, 438);
      }
      ctx.fillStyle = 'rgba(145,212,255,0.16)'; ctx.fillRect(28, 470, canvas.width - 56, 8);
      if (screen?.material?.emissive) screen.material.emissiveIntensity = 0.36 + Math.abs(Math.sin(t * 0.9)) * 0.10;
      texture.needsUpdate = true;
    }

    drawFounderRelayDisplay(display, t) {
      const { ctx, canvas, texture, screen } = display;
      const data = this.operationsData || {};
      this.drawDisplayShell(display, '#d1ecfb', '#050b10');
      this.drawDisplayTitle(ctx, 'FOUNDER\'S RELAY', 'FIELD NOTES // EMPIRE MEMORY', '#e6f7ff');
      const debt = data.debt;
      const pct = debt?.total ? Math.max(0, Math.min(1, debt.paid / debt.total)) : 0;
      ctx.fillStyle = '#dceffc'; ctx.font = '800 17px "Courier New", monospace'; ctx.fillText(debt?.complete ? 'LAUNCH DEBT: CLEARED' : 'LAUNCH DEBT PAYOFF', 38, 124);
      ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(38, 142, canvas.width - 76, 18);
      ctx.fillStyle = debt?.complete ? '#83f1be' : '#76d8ff'; ctx.fillRect(38, 142, (canvas.width - 76) * pct, 18);
      const archive = window.UptimeEmpire?.state?.founderMemories || [];
      const memories = Object.values(archive).map(item => typeof item === 'string' ? item : item?.message || item?.text || item?.title).filter(Boolean);
      const logs = memories.length ? memories.slice(-3).map(message => ({ message })) : (data.logs || []).slice(-3);
      ctx.fillStyle = '#e0f3ff'; ctx.font = '700 16px "Courier New", monospace'; ctx.fillText(memories.length ? 'FOUNDER MEMORIES' : 'RECENT ACTIVITY', 38, 208);
      logs.forEach((entry, index) => {
        const y = 248 + index * 64;
        const tone = entry.level === 'danger' ? '#ffc0c6' : entry.level === 'success' ? '#c3ffe0' : '#def1fb';
        ctx.fillStyle = tone; ctx.font = '700 15px "Courier New", monospace';
        ctx.fillText(`> ${String(entry.message || 'Awaiting the next operation.').slice(0, 88)}`, 42, y);
      });
      if (!logs.length) { ctx.fillStyle = '#def1fb'; ctx.font = '700 15px "Courier New", monospace'; ctx.fillText('> Awaiting the first operation.', 42, 248); }
      const cursor = Math.floor(t * 2) % 2 ? '_' : ' ';
      ctx.fillStyle = '#a8eeff'; ctx.font = '700 15px "Courier New", monospace'; ctx.fillText(`RELAY ONLINE ${cursor}`, 38, 452);
      if (screen?.material?.emissive) screen.material.emissiveIntensity = 0.24 + Math.abs(Math.sin(t * 0.75)) * 0.07;
      texture.needsUpdate = true;
    }

    animateLavaLamps(t) {
      if (!this.animatedLavaLamps.length) return;
      this.animatedLavaLamps = this.animatedLavaLamps.filter(entry => entry && entry.group && entry.group.parent);
      this.animatedLavaLamps.forEach((entry, lampIndex) => {
        const fixtureScale = entry.group.userData.fixtureBrightnessScale ?? 1;
        const pulse = 0.82 + Math.abs(Math.sin(t * 1.6 + lampIndex * 0.9)) * 0.28;
        if (entry.glass && entry.glass.material) {
          const glassMultiplier = entry.kind === 'uploadedModelContained' ? 0.62 : 1;
          entry.glass.material.emissiveIntensity = entry.glowIntensity * glassMultiplier * pulse * fixtureScale;
        }
        if (entry.kind === 'uploadedModelContained') {
          const range = Math.max(0.001, entry.glassMaxY - entry.glassMinY);
          (entry.blobs || []).forEach((blob, blobIndex) => {
            if (!blob.mesh) return;
            const tt = t * blob.speed + blob.phase + lampIndex * 0.37;
            const baseY = blob.minY + range * blob.yBase;
            const y = Math.max(
              blob.minY + blob.radius * 1.2,
              Math.min(blob.maxY - blob.radius * 1.4, baseY + Math.sin(tt) * blob.yAmp)
            );
            const lateralLimit = Math.max(0.04, blob.radiusLimit - blob.radius * 0.72);
            const x = Math.sin(tt * 1.45 + blobIndex * 0.6) * Math.min(blob.xAmp, lateralLimit);
            const z = Math.cos(tt * 1.18 + blobIndex * 0.9) * Math.min(blob.zAmp, lateralLimit);
            const squash = 1 + Math.sin(tt * 2.0) * 0.08;
            blob.mesh.position.set(x, y, z);
            blob.mesh.scale.set(
              squash,
              blob.stretch + Math.cos(tt * 1.75) * 0.16,
              1 / Math.max(0.84, squash)
            );
            if (blob.mesh.material) blob.mesh.material.emissiveIntensity = (0.36 + Math.abs(Math.sin(tt * 2.25)) * 0.22) * fixtureScale;
          });
          if (entry.bottomGlow && entry.bottomGlow.material) {
            entry.bottomGlow.material.emissiveIntensity = (0.62 + Math.abs(Math.sin(t * 1.9 + lampIndex)) * 0.24) * fixtureScale;
            entry.bottomGlow.material.opacity = 0.16 + Math.abs(Math.sin(t * 1.4 + lampIndex)) * 0.08;
          }
          if (entry.light) {
            entry.light.intensity = (0.46 + Math.abs(Math.sin(t * 1.7 + lampIndex)) * 0.20) * (entry.light.userData.fixtureBrightnessScale ?? 1);
            entry.light.position.y = entry.glassMinY + 0.14 + Math.sin(t * 0.9 + lampIndex) * 0.03;
          }
          return;
        }
        if (entry.innerGlow && entry.innerGlow.material) entry.innerGlow.material.emissiveIntensity = entry.glowIntensity * 0.9 * pulse * fixtureScale;
        if (entry.light) {
          entry.light.intensity = (0.30 + Math.abs(Math.sin(t * 1.8 + lampIndex)) * 0.18) * (entry.light.userData.fixtureBrightnessScale ?? 1);
          entry.light.position.y = 0.24 * (entry.scale || 1) + Math.sin(t * 0.95 + lampIndex) * 0.02;
        }
        (entry.blobs || []).forEach((blob, blobIndex) => {
          if (!blob.mesh) return;
          const tt = t * blob.speed + blob.phase + lampIndex * 0.37;
          const rise = Math.sin(tt);
          const y = 0.205 + rise * blob.amp;
          const x = Math.sin(tt * 1.7 + blobIndex * 0.8) * blob.sway;
          const z = Math.cos(tt * 1.4 + blobIndex * 0.65) * (blob.sway * 0.65);
          const squash = 1 + Math.sin(tt * 2.1) * 0.10;
          blob.mesh.position.set(x * (entry.scale || 1), y * (entry.scale || 1), z * (entry.scale || 1));
          blob.mesh.scale.set(squash, blob.stretch + Math.cos(tt * 1.8) * 0.18, 1 / Math.max(0.72, squash));
          if (blob.mesh.material) blob.mesh.material.emissiveIntensity = (0.32 + Math.abs(Math.sin(tt * 2.4)) * 0.22) * fixtureScale;
        });
      });
    }

    loop(time) {
      if (this.destroyed || !this.loaded) return;
      if (this.lastRenderAt && time - this.lastRenderAt < this.getRenderFrameInterval()) {
        requestAnimationFrame(this._boundLoop);
        return;
      }
      const startedAt = performance.now();
      const dt = Math.min(0.1, (time - this.lastTime) / 1000 || 0.016);
      this.lastTime = time;
      this.lastRenderAt = time;
      this.update(dt);
      this.animateScene(time / 1000);
      if(this.roomSpillDirty && this.roomSpillCanvas){
        this.roomSpillDirty=false;
        const ctx=this.roomSpillCanvas.getContext('2d'),n=this.roomSpillCanvas.width,{width,depth}=this.room;
        ctx.clearRect(0,0,n,n*8);ctx.save();ctx.globalCompositeOperation='lighter';
        this.root.updateMatrixWorld(true);
        const point=new this.THREE.Vector3();
        for(const {parent,light,id} of this.fixtureLightRequests||[]){
          const setting=this.getFixtureLightSetting(id);
          if(light.parent||!setting.enabled||!setting.brightness)continue;
          parent.localToWorld(point.copy(light.position));
          const x=(.5+point.x/width)*n,y=(.5-point.z/depth)*n;
          const reach=Math.min(light.distance*.55,2.4);
          for(let slice=0;slice<8;slice++){
          const dy=Math.abs(slice*this.room.height/7-point.y),radius=n*Math.sqrt(Math.max(0,reach*reach-dy*dy))/width;
          if(!(radius>0))continue;
          ctx.save();ctx.translate(0,(7-slice)*n);ctx.beginPath();ctx.rect(0,0,n,n);ctx.clip();
          const g=ctx.createRadialGradient(x,y,0,x,y,radius);
          g.addColorStop(0,'#'+light.color.getHexString());g.addColorStop(1,'transparent');
          ctx.fillStyle=g;ctx.globalAlpha=Math.min(.8,setting.brightness*.55)*(1-dy/reach);ctx.fillRect(x-radius,y-radius,2*radius,2*radius);ctx.restore();
          }
        }
        ctx.restore();this.roomSpillTexture.needsUpdate=true;
        this.root.traverse(node=>{
          if(!node.isMesh||node.userData.roomSpillBound)return;
          const mat=node.material;
          if(!mat?.isMeshStandardMaterial || !(mat.map?.wrapS===this.THREE.RepeatWrapping || mat.map?.wrapS===this.THREE.MirroredRepeatWrapping || node.isInstancedMesh))return;
          node.userData.roomSpillBound=true;
          mat.onBeforeCompile=shader=>{
            shader.uniforms.roomSpill={value:this.roomSpillTexture};shader.uniforms.roomExtent={value:new this.THREE.Vector2(width,depth)};
            shader.uniforms.roomHeight={value:this.room.height};
            shader.vertexShader='varying vec3 spillPos;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvec4 sp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nsp=instanceMatrix*sp;\n#endif\nspillPos=(modelMatrix*sp).xyz;');
            shader.fragmentShader='uniform sampler2D roomSpill; uniform vec2 roomExtent; uniform float roomHeight; varying vec3 spillPos;\n'+shader.fragmentShader.replace('#include <opaque_fragment>','vec2 su=clamp(.5+spillPos.xz/roomExtent,.0053,.9947);float h=clamp(spillPos.y/roomHeight,0.,1.)*7.;outgoingLight+=mix(texture2D(roomSpill,vec2(su.x,(su.y+floor(h))/8.)).rgb,texture2D(roomSpill,vec2(su.x,(su.y+ceil(h))/8.)).rgb,fract(h))*diffuseColor.rgb;\n#include <opaque_fragment>');
          };mat.needsUpdate=true;
        });
      }
      if(this.ceilingRails){
        const {group,materials,spill}=this.ceilingRails,kit=this.state.ceilingKit;
        group.visible=kit?.pattern!=='Off';
        if(group.visible&&kit){const t=performance.now()/1000,mode=['Steady','Breathe','Wave','Spectrum'].indexOf(kit.pattern);
          for(const m of materials){m.uniforms.t.value=t;m.uniforms.mode.value=mode;m.uniforms.tint.value.set(kit.color)}
          spill.color.set(kit.color);spill.intensity=mode===1?1.8+.6*Math.sin(t*1.6):2.4}
      }
      this.renderer.render(this.scene, this.camera);
      if(!this.assetsReady){
        this.assetsReady=true;
        const status=document.getElementById('officeBootStatus');
        if(status)status.hidden=true;
      }
      this.recordRenderCost(performance.now() - startedAt);
      requestAnimationFrame(this._boundLoop);
    }

    rebuildAnimatedSceneObjectCache() {
      this.animatedSceneObjects = [];
      this.root.traverse(obj => {
        if (obj.userData && (obj.userData.spin || obj.userData.blink || obj.userData.float || obj.userData.swim || obj.userData.wag)) {
          this.animatedSceneObjects.push(obj);
        }
      });
      this.animationObjectCacheDirty = false;
    }

    animateScene(t) {
      this.renderDynamicDisplays(t);
      this.animateLavaLamps(t);
      if (this.animationObjectCacheDirty) this.rebuildAnimatedSceneObjectCache();
      this.animatedSceneObjects.forEach(obj => {
        if (!obj || !obj.parent || !obj.userData) return;
        if (obj.userData.spin) obj.rotation.y += obj.userData.spin * 0.01;
        if (obj.userData.float) {
          const motion = obj.userData.float;
          const baseY = Number.isFinite(motion.baseY) ? motion.baseY : obj.position.y;
          obj.position.y = baseY + Math.sin(t * (motion.speed || 1.2) + (motion.phase || 0)) * (motion.amount || 0.02);
        }
        if (obj.userData.swim) {
          const motion = obj.userData.swim;
          const phase = t * (motion.speed || 0.85) + (motion.phase || 0);
          obj.position.x = motion.baseX + Math.sin(phase) * (motion.spanX || 0.12);
          obj.position.y = motion.baseY + Math.sin(phase * 1.8) * (motion.bob || 0.018);
          obj.position.z = motion.baseZ + Math.cos(phase * 0.7) * (motion.spanZ || 0.025);
          obj.rotation.y = Math.cos(phase) >= 0 ? 0 : Math.PI;
        }
        if (obj.userData.wag) {
          const motion = obj.userData.wag;
          obj.rotation.z = Math.sin(t * (motion.speed || 3.2) + (motion.phase || 0)) * (motion.amount || 0.22);
        }
        if (obj.userData.blink && obj.material) {
          const speed = obj.userData.blink;
          const base = Number.isFinite(obj.userData.blinkBase) ? obj.userData.blinkBase : 0.25;
          const range = Number.isFinite(obj.userData.blinkRange) ? obj.userData.blinkRange : 0.9;
          const power = Number.isFinite(obj.userData.blinkPower) ? obj.userData.blinkPower : 1.0;
          const pulse = Math.pow(Math.abs(Math.sin(t * speed)), power);
          obj.material.emissiveIntensity = (base + pulse * range) * (obj.userData.fixtureBrightnessScale ?? 1);
        }
      });
    }
  }

  window.UptimeOffice3D = Office3DScene;
})();
