/**
 * SMART BIN OB PESDEKU - 3D Interactive Waste Sorting Simulation
 * Three.js Powered Real-Time Physics & Actuator Visualizer
 *
 * Simulates:
 * 1. Smart Bin chassis with dual compartments (Organik - Hijau, Anorganik - Biru)
 * 2. Load Cell HX711 with strain gauge beam & spring damping physics
 * 3. Micro Servo Motor with dynamic sorting flap (-45 deg Organik, +45 deg Anorganik)
 * 4. Dual Ultrasonic Sensors measuring bin capacity in real-time
 * 5. AI Vision Laser Scanner with holographic classification HUD
 * 6. Procedural 3D waste items (Apple, Banana, Leaf, Bottle, Can, Cardboard, Cup)
 * 7. Live 3D Digital OLED Screen updating weight in real-time
 * 8. Automatic synchronization with SQLite Database & WebSocket broadcast
 */

const Simulasi3DModule = {
  container: null,
  scene: null,
  camera: null,
  renderer: null,
  controls: null,
  animFrameId: null,

  // 3D Object References
  binGroup: null,
  scalePlatformGroup: null,
  loadCellBeamGroup: null,
  servoFlapGroup: null,
  outerChassisMesh: null,
  chassisDoorMesh: null,
  organicLevelMesh: null,
  anorganicLevelMesh: null,
  laserPlaneMesh: null,
  oledCanvas: null,
  oledCtx: null,
  oledTexture: null,
  sensorLabelsGroup: null,

  // State
  isAnimating: false,
  isXRayActive: true,
  isAutoRotate: false,
  showLabels: true,
  currentWeightDisplay: 0.0,
  currentStatusText: 'SIAP MENIMBANG',
  activeItemMesh: null,
  organicLevelPct: 38.0,
  anorganicLevelPct: 52.5,

  // Camera targets
  cameraViews: {
    front: { pos: [0, 2.3, 7.2], target: [0, 1.8, 0] },
    iso: { pos: [4.2, 4.5, 5.2], target: [0, 1.6, 0] },
    loadcell: { pos: [0, 2.7, 3.2], target: [0, 2.2, 0] },
    bins: { pos: [0, 1.3, 4.2], target: [0, 1.0, 0] }
  },

  init() {
    this.container = document.getElementById('canvas-container-3d');
    if (!this.container) return;

    this.initOledCanvas();
    this.setupScene();
    this.buildStudioEnvironment();
    this.buildSmartBinModel();
    this.buildSensorLabels();
    this.bindEvents();
    this.animate();

    // Fetch initial device state for levels
    this.syncInitialLevels();

    console.log('[Simulasi3D] 3D Smart Bin Sorter Visualizer Initialized.');
  },

  initOledCanvas() {
    this.oledCanvas = document.createElement('canvas');
    this.oledCanvas.width = 512;
    this.oledCanvas.height = 256;
    this.oledCtx = this.oledCanvas.getContext('2d');
    this.updateOledDisplay('SIAP (STANDBY)', 0.0, 'NETRAL (0°)');
    this.oledTexture = new THREE.CanvasTexture(this.oledCanvas);
    this.oledTexture.minFilter = THREE.LinearFilter;
  },

  updateOledDisplay(status, weight, catOrServo) {
    if (!this.oledCtx) return;
    const ctx = this.oledCtx;

    // Dark high-contrast OLED background
    ctx.fillStyle = '#050b14';
    ctx.fillRect(0, 0, 512, 256);

    // Glowing border
    ctx.strokeStyle = '#059669';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 240);

    // Header
    ctx.fillStyle = '#10b981';
    ctx.font = 'bold 22px "JetBrains Mono", monospace';
    ctx.fillText('SMART BIN OB PESDEKU • ESP32', 24, 42);

    // Separator line
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(20, 56);
    ctx.lineTo(492, 56);
    ctx.stroke();

    // Weight Readout (Large LED Digits)
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 18px "JetBrains Mono", monospace';
    ctx.fillText('LOAD CELL HX711:', 24, 88);

    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 54px "JetBrains Mono", monospace';
    const weightStr = (typeof weight === 'number' ? weight.toFixed(1) : weight) + ' g';
    ctx.fillText(weightStr, 24, 144);

    // Status pill
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`STATUS: ${status}`, 24, 188);

    // Footer info
    ctx.fillStyle = '#94a3b8';
    ctx.font = '16px "JetBrains Mono", monospace';
    ctx.fillText(`SERVO/KAT: ${catOrServo} | ORG: ${Math.round(this.organicLevelPct)}% ANORG: ${Math.round(this.anorganicLevelPct)}%`, 24, 226);

    if (this.oledTexture) {
      this.oledTexture.needsUpdate = true;
    }
  },

  setupScene() {
    const width = this.container.clientWidth || 800;
    const height = this.container.clientHeight || 550;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f172a); // sleek slate studio
    this.scene.fog = new THREE.FogExp2(0x0f172a, 0.04);

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    const initView = this.cameraViews.iso;
    this.camera.position.set(...initView.pos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // Orbit Controls
    this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.maxPolarAngle = Math.PI / 2 + 0.05; // Don't go below ground
    this.controls.minDistance = 2.5;
    this.controls.maxDistance = 18.0;
    this.controls.target.set(...initView.target);
    this.controls.update();

    // Window resize observer
    const resizeObserver = new ResizeObserver(() => {
      this.onResize();
    });
    resizeObserver.observe(this.container);
  },

  onResize() {
    if (!this.container || !this.renderer || !this.camera) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  },

  buildStudioEnvironment() {
    // 1. Studio Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    this.scene.add(ambientLight);

    // Directional Sunlight with Soft Shadows
    const sunLight = new THREE.DirectionalLight(0xffffff, 1.2);
    sunLight.position.set(6, 10, 6);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 0.5;
    sunLight.shadow.camera.far = 25;
    sunLight.shadow.camera.left = -6;
    sunLight.shadow.camera.right = 6;
    sunLight.shadow.camera.top = 6;
    sunLight.shadow.camera.bottom = -6;
    sunLight.shadow.bias = -0.0005;
    this.scene.add(sunLight);

    // Emerald Green Rim Light (Organic theme)
    const greenRim = new THREE.DirectionalLight(0x10b981, 1.3);
    greenRim.position.set(-6, 4, -4);
    this.scene.add(greenRim);

    // Cyan/Blue Rim Light (Anorganic theme)
    const blueRim = new THREE.DirectionalLight(0x38bdf8, 1.1);
    blueRim.position.set(6, 3, -4);
    this.scene.add(blueRim);

    // Overhead Accent Light
    const overheadSpot = new THREE.SpotLight(0xffffff, 1.5, 12, Math.PI / 4, 0.4);
    overheadSpot.position.set(0, 7, 1);
    overheadSpot.target.position.set(0, 2, 0);
    this.scene.add(overheadSpot);
    this.scene.add(overheadSpot.target);

    // 2. Studio Floor & Circular Podium
    const floorGeo = new THREE.PlaneGeometry(35, 35);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x090d16,
      roughness: 0.85,
      metalness: 0.2
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -0.01;
    floorMesh.receiveShadow = true;
    this.scene.add(floorMesh);

    // Circular Tech Podium
    const podiumGeo = new THREE.CylinderGeometry(2.4, 2.6, 0.2, 48);
    const podiumMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.6,
      roughness: 0.3
    });
    const podium = new THREE.Mesh(podiumGeo, podiumMat);
    podium.position.y = 0.1;
    podium.receiveShadow = true;
    this.scene.add(podium);

    // Glowing Podium Ring
    const ringGeo = new THREE.TorusGeometry(2.38, 0.02, 16, 64);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.205;
    this.scene.add(ring);
  },

  buildSmartBinModel() {
    this.binGroup = new THREE.Group();
    this.binGroup.position.y = 0.2; // Sit atop podium

    // -------------------------------------------------------------
    // A. Outer Chassis & Housing
    // -------------------------------------------------------------
    const chassisWidth = 2.4;
    const chassisHeight = 4.4;
    const chassisDepth = 1.8;

    // Outer Back & Side Shell (Matte Dark Slate with Emerald Trims)
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.5
    });

    // Back wall
    const backGeo = new THREE.BoxGeometry(chassisWidth, chassisHeight, 0.08);
    const backMesh = new THREE.Mesh(backGeo, shellMat);
    backMesh.position.set(0, chassisHeight / 2, -chassisDepth / 2);
    backMesh.castShadow = true;
    backMesh.receiveShadow = true;
    this.binGroup.add(backMesh);

    // Left wall
    const sideGeo = new THREE.BoxGeometry(0.08, chassisHeight, chassisDepth);
    const leftMesh = new THREE.Mesh(sideGeo, shellMat);
    leftMesh.position.set(-chassisWidth / 2, chassisHeight / 2, 0);
    leftMesh.castShadow = true;
    leftMesh.receiveShadow = true;
    this.binGroup.add(leftMesh);

    // Right wall
    const rightMesh = new THREE.Mesh(sideGeo, shellMat);
    rightMesh.position.set(chassisWidth / 2, chassisHeight / 2, 0);
    rightMesh.castShadow = true;
    rightMesh.receiveShadow = true;
    this.binGroup.add(rightMesh);

    // Base floor inside chassis
    const baseGeo = new THREE.BoxGeometry(chassisWidth, 0.1, chassisDepth);
    const baseMesh = new THREE.Mesh(baseGeo, shellMat);
    baseMesh.position.set(0, 0.05, 0);
    this.binGroup.add(baseMesh);

    // Top Header Roof
    const roofGeo = new THREE.BoxGeometry(chassisWidth + 0.1, 0.25, chassisDepth + 0.1);
    const roofMesh = new THREE.Mesh(roofGeo, shellMat);
    roofMesh.position.set(0, chassisHeight + 0.12, 0);
    roofMesh.castShadow = true;
    this.binGroup.add(roofMesh);

    // Front Acrylic / Glass Door Panel (Toggleable X-Ray / Transparent)
    const doorMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transmission: 0.88,
      opacity: 0.25,
      transparent: true,
      roughness: 0.1,
      ior: 1.5,
      thickness: 0.05,
      depthWrite: false
    });
    const doorGeo = new THREE.BoxGeometry(chassisWidth - 0.1, chassisHeight - 0.7, 0.04);
    this.chassisDoorMesh = new THREE.Mesh(doorGeo, doorMat);
    this.chassisDoorMesh.position.set(0, (chassisHeight - 0.7) / 2 + 0.1, chassisDepth / 2);
    this.binGroup.add(this.chassisDoorMesh);

    // Front Corner Metal Columns (Brushed Aluminum Bevels)
    const colGeo = new THREE.BoxGeometry(0.12, chassisHeight, 0.12);
    const colMat = new THREE.MeshStandardMaterial({ color: 0x059669, metalness: 0.8, roughness: 0.2 });
    const colFL = new THREE.Mesh(colGeo, colMat);
    colFL.position.set(-chassisWidth / 2, chassisHeight / 2, chassisDepth / 2);
    const colFR = new THREE.Mesh(colGeo, colMat);
    colFR.position.set(chassisWidth / 2, chassisHeight / 2, chassisDepth / 2);
    this.binGroup.add(colFL, colFR);

    // -------------------------------------------------------------
    // B. Top Intake Funnel (Where trash enters)
    // -------------------------------------------------------------
    const funnelGroup = new THREE.Group();
    funnelGroup.position.set(0, chassisHeight - 0.1, 0);

    const funnelMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.7,
      roughness: 0.3
    });

    // Inverted tapered funnel using CylinderGeometry
    const funnelGeo = new THREE.CylinderGeometry(0.65, 0.38, 0.6, 24, 1, true);
    const funnelMesh = new THREE.Mesh(funnelGeo, funnelMat);
    funnelMesh.position.y = -0.25;
    funnelGroup.add(funnelMesh);

    // Funnel Top Rim
    const rimGeo = new THREE.TorusGeometry(0.65, 0.04, 12, 32);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x10b981, metalness: 0.8, roughness: 0.2 });
    const funnelRim = new THREE.Mesh(rimGeo, rimMat);
    funnelRim.rotation.x = Math.PI / 2;
    funnelGroup.add(funnelRim);

    this.binGroup.add(funnelGroup);

    // -------------------------------------------------------------
    // C. OLED / LCD Digital Screen on Upper Bezel
    // -------------------------------------------------------------
    const screenGeo = new THREE.BoxGeometry(1.2, 0.55, 0.05);
    const screenMat = new THREE.MeshStandardMaterial({
      map: this.oledTexture,
      roughness: 0.2,
      metalness: 0.1,
      emissive: 0x050b14,
      emissiveIntensity: 0.2
    });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, chassisHeight - 0.35, chassisDepth / 2 + 0.03);
    this.binGroup.add(screenMesh);

    // -------------------------------------------------------------
    // D. Load Cell Sensor (HX711 Strain Gauge Beam) & Weighing Tray
    // -------------------------------------------------------------
    this.scalePlatformGroup = new THREE.Group();
    this.scalePlatformGroup.position.set(0, 2.5, 0);

    // 1. Crossbar Support inside Chassis
    const crossbarGeo = new THREE.BoxGeometry(chassisWidth - 0.2, 0.06, 0.25);
    const crossbarMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.4 });
    const crossbar = new THREE.Mesh(crossbarGeo, crossbarMat);
    crossbar.position.set(0, -0.15, 0);
    this.scalePlatformGroup.add(crossbar);

    // 2. Aluminum Load Cell Beam (Detailed with counterbores)
    const beamGeo = new THREE.BoxGeometry(0.8, 0.12, 0.18);
    const beamMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.9,
      roughness: 0.15
    });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.set(0, -0.05, 0);
    beamMesh.castShadow = true;
    this.scalePlatformGroup.add(beamMesh);

    // Load cell holes (twin cylindrical cutouts simulation)
    const holeGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.19, 16);
    const holeMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    const holeL = new THREE.Mesh(holeGeo, holeMat);
    holeL.rotation.x = Math.PI / 2;
    holeL.position.set(-0.15, -0.05, 0);
    const holeR = new THREE.Mesh(holeGeo, holeMat);
    holeR.rotation.x = Math.PI / 2;
    holeR.position.set(0.15, -0.05, 0);
    this.scalePlatformGroup.add(holeL, holeR);

    // Strain gauge 4 micro wires (Red, Black, White, Green)
    const wireMatColors = [0xef4444, 0x0f172a, 0xf8fafc, 0x10b981];
    wireMatColors.forEach((col, idx) => {
      const wireGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.45, 8);
      const wireMat = new THREE.MeshBasicMaterial({ color: col });
      const wire = new THREE.Mesh(wireGeo, wireMat);
      wire.rotation.z = Math.PI / 3;
      wire.position.set(0.28 + idx * 0.02, -0.08 - idx * 0.015, -0.05);
      this.scalePlatformGroup.add(wire);
    });

    // 3. Stainless Steel Weighing Plate / Hopper Catch Platform
    const plateGeo = new THREE.CylinderGeometry(0.48, 0.42, 0.04, 24);
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.85,
      roughness: 0.2
    });
    const plateMesh = new THREE.Mesh(plateGeo, plateMat);
    plateMesh.position.set(0, 0.06, 0);
    plateMesh.receiveShadow = true;
    plateMesh.castShadow = true;
    this.scalePlatformGroup.add(plateMesh);

    // Rubber standoffs between beam and plate
    const standoffGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.05, 12);
    const standoffMat = new THREE.MeshStandardMaterial({ color: 0x1e293b });
    const standoff1 = new THREE.Mesh(standoffGeo, standoffMat);
    standoff1.position.set(-0.15, 0.02, 0);
    const standoff2 = new THREE.Mesh(standoffGeo, standoffMat);
    standoff2.position.set(0.15, 0.02, 0);
    this.scalePlatformGroup.add(standoff1, standoff2);

    this.binGroup.add(this.scalePlatformGroup);

    // -------------------------------------------------------------
    // E. Micro Servo Motor & Sorting Flap (Actuator Sorter)
    // -------------------------------------------------------------
    const servoMount = new THREE.Group();
    servoMount.position.set(0, 2.1, 0);

    // Servo body (SG90 / MG996R)
    const servoBodyGeo = new THREE.BoxGeometry(0.18, 0.25, 0.32);
    const servoBodyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });
    const servoBody = new THREE.Mesh(servoBodyGeo, servoBodyMat);
    servoBody.position.set(0, 0, -0.4);
    servoMount.add(servoBody);

    // Brass Gear Pinion
    const gearGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.08, 16);
    const gearMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.9, roughness: 0.2 });
    const gear = new THREE.Mesh(gearGeo, gearMat);
    gear.rotation.x = Math.PI / 2;
    gear.position.set(0, 0.05, -0.22);
    servoMount.add(gear);

    // Sorting Flap Pivot Group (Tilts -45° to +45°)
    this.servoFlapGroup = new THREE.Group();
    this.servoFlapGroup.position.set(0, 0.05, 0);

    // Acrylic/Composite Sorting Blade/Paddle
    const flapGeo = new THREE.BoxGeometry(0.85, 0.035, 0.65);
    const flapMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      metalness: 0.5,
      roughness: 0.2,
      transparent: true,
      opacity: 0.9
    });
    const flapMesh = new THREE.Mesh(flapGeo, flapMat);
    flapMesh.position.set(0, 0, 0);
    flapMesh.castShadow = true;
    flapMesh.receiveShadow = true;
    this.servoFlapGroup.add(flapMesh);

    // Center pivot shaft
    const shaftGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.72, 16);
    const shaftMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.8 });
    const shaft = new THREE.Mesh(shaftGeo, shaftMat);
    shaft.rotation.x = Math.PI / 2;
    this.servoFlapGroup.add(shaft);

    // Direction indicators on flap (+/- arrows)
    const arrowOrgGeo = new THREE.ConeGeometry(0.04, 0.1, 8);
    const arrowOrgMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    const arrowOrg = new THREE.Mesh(arrowOrgGeo, arrowOrgMat);
    arrowOrg.rotation.z = Math.PI / 2;
    arrowOrg.position.set(-0.35, 0.03, 0);

    const arrowAnorgGeo = new THREE.ConeGeometry(0.04, 0.1, 8);
    const arrowAnorgMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    const arrowAnorg = new THREE.Mesh(arrowAnorgGeo, arrowAnorgMat);
    arrowAnorg.rotation.z = -Math.PI / 2;
    arrowAnorg.position.set(0.35, 0.03, 0);

    this.servoFlapGroup.add(arrowOrg, arrowAnorg);

    servoMount.add(this.servoFlapGroup);
    this.binGroup.add(servoMount);

    // -------------------------------------------------------------
    // F. Chute Ramps leading to each compartment
    // -------------------------------------------------------------
    const chuteMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.3 });

    // Left Chute Ramp (to Organic)
    const chuteLeftGeo = new THREE.BoxGeometry(0.55, 0.02, 0.6);
    const chuteLeft = new THREE.Mesh(chuteLeftGeo, chuteMat);
    chuteLeft.position.set(-0.55, 1.85, 0);
    chuteLeft.rotation.z = Math.PI / 5;
    this.binGroup.add(chuteLeft);

    // Right Chute Ramp (to Anorganic)
    const chuteRight = new THREE.Mesh(chuteLeftGeo, chuteMat);
    chuteRight.position.set(0.55, 1.85, 0);
    chuteRight.rotation.z = -Math.PI / 5;
    this.binGroup.add(chuteRight);

    // -------------------------------------------------------------
    // G. Dual Compartments: Bak Organik & Bak Anorganik
    // -------------------------------------------------------------
    const binWidth = 0.98;
    const binHeight = 1.6;
    const binDepth = 1.35;

    // 1. Bak Organik (Left Compartment, x = -0.58)
    const orgGroup = new THREE.Group();
    orgGroup.position.set(-0.58, binHeight / 2 + 0.1, 0);

    const orgMat = new THREE.MeshStandardMaterial({
      color: 0x065f46,
      roughness: 0.3,
      metalness: 0.4,
      transparent: true,
      opacity: 0.85
    });

    // Bucket walls (U-shape)
    const bucketGeo = new THREE.BoxGeometry(binWidth, binHeight, binDepth);
    const orgBucket = new THREE.Mesh(bucketGeo, orgMat);
    orgBucket.castShadow = true;
    orgBucket.receiveShadow = true;
    orgGroup.add(orgBucket);

    // Front Badge / Decal Plate: "ORGANIK"
    const orgDecalGeo = new THREE.PlaneGeometry(0.7, 0.25);
    const orgDecalMat = this.createLabelMaterial('ORGANIK', '#10b981', '🌿');
    const orgDecal = new THREE.Mesh(orgDecalGeo, orgDecalMat);
    orgDecal.position.set(0, 0.2, binDepth / 2 + 0.01);
    orgGroup.add(orgDecal);

    // Organic Waste Accumulation Fill Mesh
    const orgFillGeo = new THREE.BoxGeometry(binWidth - 0.08, binHeight - 0.1, binDepth - 0.08);
    const orgFillMat = new THREE.MeshStandardMaterial({
      color: 0x047857,
      roughness: 0.9,
      metalness: 0.1
    });
    this.organicLevelMesh = new THREE.Mesh(orgFillGeo, orgFillMat);
    this.organicLevelMesh.position.set(0, -binHeight / 2 + 0.05, 0);
    this.organicLevelMesh.scale.y = Math.max(0.05, this.organicLevelPct / 100);
    orgGroup.add(this.organicLevelMesh);

    // Top surface items inside organic bin (debris visuals)
    const appleDebris = this.createAppleMesh(0.12);
    appleDebris.position.set(0.1, 0.3, 0.1);
    this.organicLevelMesh.add(appleDebris);

    this.binGroup.add(orgGroup);

    // 2. Bak Anorganik (Right Compartment, x = +0.58)
    const anorgGroup = new THREE.Group();
    anorgGroup.position.set(0.58, binHeight / 2 + 0.1, 0);

    const anorgMat = new THREE.MeshStandardMaterial({
      color: 0x0369a1,
      roughness: 0.3,
      metalness: 0.4,
      transparent: true,
      opacity: 0.85
    });

    const anorgBucket = new THREE.Mesh(bucketGeo, anorgMat);
    anorgBucket.castShadow = true;
    anorgBucket.receiveShadow = true;
    anorgGroup.add(anorgBucket);

    // Front Badge / Decal Plate: "ANORGANIK"
    const anorgDecalGeo = new THREE.PlaneGeometry(0.7, 0.25);
    const anorgDecalMat = this.createLabelMaterial('ANORGANIK', '#0284c7', '🧴');
    const anorgDecal = new THREE.Mesh(anorgDecalGeo, anorgDecalMat);
    anorgDecal.position.set(0, 0.2, binDepth / 2 + 0.01);
    anorgGroup.add(anorgDecal);

    // Anorganic Waste Accumulation Fill Mesh
    const anorgFillGeo = new THREE.BoxGeometry(binWidth - 0.08, binHeight - 0.1, binDepth - 0.08);
    const anorgFillMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.7,
      metalness: 0.3
    });
    this.anorganicLevelMesh = new THREE.Mesh(anorgFillGeo, anorgFillMat);
    this.anorganicLevelMesh.position.set(0, -binHeight / 2 + 0.05, 0);
    this.anorganicLevelMesh.scale.y = Math.max(0.05, this.anorganicLevelPct / 100);
    anorgGroup.add(this.anorganicLevelMesh);

    // Top surface debris inside anorganic bin (can/bottle)
    const canDebris = this.createCanMesh(0.1);
    canDebris.position.set(-0.1, 0.3, -0.1);
    this.anorganicLevelMesh.add(canDebris);

    this.binGroup.add(anorgGroup);

    // -------------------------------------------------------------
    // H. Dual Ultrasonic Sensors (HC-SR04) for Bin Fill Levels
    // -------------------------------------------------------------
    const ultraMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.8, roughness: 0.2 });
    const transducerMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.1 });

    const createUltrasonicSensor = (xPos) => {
      const g = new THREE.Group();
      g.position.set(xPos, 1.82, 0);

      const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.1), ultraMat);
      const t1 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 16), transducerMat);
      t1.rotation.x = Math.PI / 2;
      t1.position.set(-0.055, -0.025, 0);
      const t2 = t1.clone();
      t2.position.set(0.055, -0.025, 0);

      g.add(pcb, t1, t2);
      return g;
    };

    this.binGroup.add(createUltrasonicSensor(-0.58)); // Ultrasonic Organik
    this.binGroup.add(createUltrasonicSensor(0.58));  // Ultrasonic Anorganik

    // -------------------------------------------------------------
    // I. AI Vision Laser Scanner Grid Plane
    // -------------------------------------------------------------
    const laserGeo = new THREE.PlaneGeometry(0.9, 0.6);
    const laserMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide
    });
    this.laserPlaneMesh = new THREE.Mesh(laserGeo, laserMat);
    this.laserPlaneMesh.rotation.x = Math.PI / 2;
    this.laserPlaneMesh.position.set(0, 2.7, 0);
    this.binGroup.add(this.laserPlaneMesh);

    // Add all to scene
    this.scene.add(this.binGroup);
  },

  createLabelMaterial(text, colorHex, icon = '') {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 88);

    ctx.fillStyle = colorHex;
    ctx.font = 'bold 36px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${icon} ${text}`, 128, 60);

    const texture = new THREE.CanvasTexture(canvas);
    return new THREE.MeshBasicMaterial({ map: texture, transparent: true });
  },

  buildSensorLabels() {
    this.sensorLabelsGroup = new THREE.Group();

    const create3DTag = (title, subtitle, position, colorHex) => {
      const canvas = document.createElement('canvas');
      canvas.width = 300;
      canvas.height = 100;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.roundRect ? ctx.roundRect(4, 4, 292, 92, 16) : ctx.fillRect(4, 4, 292, 92);
      ctx.fill();

      ctx.strokeStyle = colorHex;
      ctx.lineWidth = 4;
      ctx.roundRect ? ctx.roundRect(4, 4, 292, 92, 16) : ctx.strokeRect(4, 4, 292, 92);
      ctx.stroke();

      ctx.fillStyle = colorHex;
      ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(title, 18, 42);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '16px "JetBrains Mono", monospace';
      ctx.fillText(subtitle, 18, 74);

      const texture = new THREE.CanvasTexture(canvas);
      const spriteMat = new THREE.SpriteMaterial({ map: texture, depthTest: false });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(...position);
      sprite.scale.set(1.15, 0.38, 1);
      return sprite;
    };

    // Sensor pointers
    const tagLoadCell = create3DTag('LOAD CELL HX711', 'Timbangan Digital', [1.85, 2.7, 0.2], '#34d399');
    const tagServo = create3DTag('SERVO ACTUATOR', 'Pemilah Corong', [-1.85, 2.1, 0.2], '#38bdf8');
    const tagUltra = create3DTag('ULTRASONIC', 'Kapasitas Bak', [1.85, 1.3, 0.5], '#f59e0b');
    const tagEsp = create3DTag('ESP32 IoT CORE', 'Wi-Fi & API', [-1.85, 3.8, 0.2], '#a855f7');

    this.sensorLabelsGroup.add(tagLoadCell, tagServo, tagUltra, tagEsp);
    this.scene.add(this.sensorLabelsGroup);
  },

  // -------------------------------------------------------------
  // Procedural 3D Waste Items Factory
  // -------------------------------------------------------------
  createAppleMesh(scale = 1.0) {
    const group = new THREE.Group();
    // Apple body
    const bodyGeo = new THREE.SphereGeometry(0.18 * scale, 24, 24);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, metalness: 0.1 });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.scale.set(1, 0.9, 1);
    group.add(body);

    // Stem
    const stemGeo = new THREE.CylinderGeometry(0.015 * scale, 0.015 * scale, 0.08 * scale, 8);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x78350f });
    const stem = new THREE.Mesh(stemGeo, stemMat);
    stem.position.y = 0.18 * scale;
    stem.rotation.z = 0.15;
    group.add(stem);

    // Tiny leaf
    const leafGeo = new THREE.ConeGeometry(0.04 * scale, 0.09 * scale, 5);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e });
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.rotation.z = Math.PI / 3;
    leaf.position.set(0.04 * scale, 0.2 * scale, 0);
    group.add(leaf);

    return group;
  },

  createBananaMesh(scale = 1.0) {
    const group = new THREE.Group();
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.2 * scale, -0.05 * scale, 0),
      new THREE.Vector3(0, 0.12 * scale, 0),
      new THREE.Vector3(0.2 * scale, -0.05 * scale, 0)
    ]);
    const geo = new THREE.TubeGeometry(curve, 20, 0.045 * scale, 8, false);
    const mat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);
    return group;
  },

  createLeafMesh(scale = 1.0) {
    const group = new THREE.Group();
    const leafGeo = new THREE.CylinderGeometry(0, 0.14 * scale, 0.35 * scale, 4);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.6 });
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.scale.set(1, 1, 0.1);
    group.add(leaf);
    return group;
  },

  createBottleMesh(scale = 1.0) {
    const group = new THREE.Group();
    // Cylinder body
    const bodyGeo = new THREE.CylinderGeometry(0.12 * scale, 0.12 * scale, 0.36 * scale, 24);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x67e8f9,
      transmission: 0.85,
      transparent: true,
      roughness: 0.15,
      ior: 1.45
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    group.add(body);

    // Tapered neck
    const neckGeo = new THREE.CylinderGeometry(0.04 * scale, 0.12 * scale, 0.12 * scale, 16);
    const neck = new THREE.Mesh(neckGeo, bodyMat);
    neck.position.y = 0.24 * scale;
    group.add(neck);

    // Bottle cap
    const capGeo = new THREE.CylinderGeometry(0.045 * scale, 0.045 * scale, 0.05 * scale, 16);
    const capMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.3 });
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.y = 0.32 * scale;
    group.add(cap);

    return group;
  },

  createCanMesh(scale = 1.0) {
    const group = new THREE.Group();
    const canGeo = new THREE.CylinderGeometry(0.11 * scale, 0.11 * scale, 0.32 * scale, 24);
    const canMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      metalness: 0.85,
      roughness: 0.2
    });
    const body = new THREE.Mesh(canGeo, canMat);
    group.add(body);

    // Top silver rim & bottom rim
    const rimGeo = new THREE.TorusGeometry(0.105 * scale, 0.015 * scale, 8, 24);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.1 });
    const topRim = new THREE.Mesh(rimGeo, rimMat);
    topRim.rotation.x = Math.PI / 2;
    topRim.position.y = 0.16 * scale;

    const botRim = topRim.clone();
    botRim.position.y = -0.16 * scale;
    group.add(topRim, botRim);

    return group;
  },

  createBoxMesh(scale = 1.0) {
    const group = new THREE.Group();
    const boxGeo = new THREE.BoxGeometry(0.26 * scale, 0.22 * scale, 0.26 * scale);
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 });
    const box = new THREE.Mesh(boxGeo, boxMat);
    group.add(box);
    return group;
  },

  createCupMesh(scale = 1.0) {
    const group = new THREE.Group();
    const cupGeo = new THREE.CylinderGeometry(0.12 * scale, 0.08 * scale, 0.28 * scale, 20);
    const cupMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const cup = new THREE.Mesh(cupGeo, cupMat);
    group.add(cup);

    // Plastic lid
    const lidGeo = new THREE.CylinderGeometry(0.125 * scale, 0.125 * scale, 0.03 * scale, 20);
    const lidMat = new THREE.MeshStandardMaterial({ color: 0x0f172a });
    const lid = new THREE.Mesh(lidGeo, lidMat);
    lid.position.y = 0.15 * scale;
    group.add(lid);

    return group;
  },

  buildWasteMesh(itemName, category) {
    const nameLower = itemName.toLowerCase();
    let mesh;

    if (nameLower.includes('apel') || nameLower.includes('buah')) {
      mesh = this.createAppleMesh(1.0);
    } else if (nameLower.includes('pisang')) {
      mesh = this.createBananaMesh(1.0);
    } else if (nameLower.includes('daun')) {
      mesh = this.createLeafMesh(1.0);
    } else if (nameLower.includes('botol') || nameLower.includes('pet')) {
      mesh = this.createBottleMesh(1.0);
    } else if (nameLower.includes('kaleng') || nameLower.includes('soda')) {
      mesh = this.createCanMesh(1.0);
    } else if (nameLower.includes('kardus') || nameLower.includes('box')) {
      mesh = this.createBoxMesh(1.0);
    } else if (nameLower.includes('gelas') || nameLower.includes('cup')) {
      mesh = this.createCupMesh(1.0);
    } else {
      // General fallbacks
      mesh = category === 'Organik' ? this.createAppleMesh(1.0) : this.createBottleMesh(1.0);
    }

    mesh.castShadow = true;
    return mesh;
  },

  // -------------------------------------------------------------
  // Full 3D Multi-Stage Waste Sorting Animation Pipeline
  // -------------------------------------------------------------
  async dropAndSortItem(itemData) {
    if (this.isAnimating) {
      App.showToast('Tunggu Sebentar', 'Simulasi pemilahan sebelumnya sedang berjalan...', 'info');
      return;
    }
    this.isAnimating = true;

    const bannerEl = document.getElementById('sim-3d-status-banner');
    const setStatus = (title, desc, colorClass = 'text-emerald-400') => {
      if (bannerEl) {
        bannerEl.innerHTML = `<span class="${colorClass} font-bold">${title}</span> • <span class="text-slate-300">${desc}</span>`;
      }
    };

    const isOrg = itemData.category === 'Organik';
    // In Three.js right-handed coordinates (+X right, +Y up, +Z toward viewer):
    //   +PI/4 (CCW) -> left end goes DOWN, right end goes UP (/) -> slides LEFT to Organik (-X)
    //   -PI/4 (CW)  -> right end goes DOWN, left end goes UP (\) -> slides RIGHT to Anorganik (+X)
    const targetFlapAngle = isOrg ? Math.PI / 4 : -Math.PI / 4;
    const displayServoDeg = isOrg ? -45 : 45;
    const weightGram = parseFloat(itemData.weight_gram) || 150;

    // Create 3D Item
    const itemMesh = this.buildWasteMesh(itemData.item_name, itemData.category);
    this.binGroup.add(itemMesh);
    this.activeItemMesh = itemMesh;

    try {
      // -----------------------------------------------------------
      // Step 1: Objek Masuk ke Corong Atas (Free-Fall Drop)
      // -----------------------------------------------------------
      setStatus('LANGKAH 1 / 4', 'Sampah masuk ke corong...', 'text-cyan-400');
      this.updateOledDisplay('OBJEK MASUK...', 0.0, 'MENDETEKSI');

      itemMesh.position.set(0, 4.4, 0);
      itemMesh.rotation.set(0, 0, 0);

      // Play entry click sound
      SoundFX.playClick();

      // Drop physics animation to load cell platform (y = 2.62)
      await this.animateValue({
        start: 4.4,
        end: 2.62,
        duration: 650,
        easing: t => t * t, // gravity acceleration
        onUpdate: val => {
          itemMesh.position.y = val;
          itemMesh.rotation.x += 0.04;
          itemMesh.rotation.z += 0.02;
        }
      });

      // -----------------------------------------------------------
      // Step 2: Load Cell HX711 Menimbang (Spring Oscillation & LCD Counting)
      // -----------------------------------------------------------
      setStatus('LANGKAH 2 / 4', `Load Cell menimbang: ${weightGram} g`, 'text-emerald-400');

      // Platform deflection spring vibration
      const platBaseY = 2.5;
      const springPromise = this.animateValue({
        start: 0,
        end: Math.PI * 4,
        duration: 700,
        onUpdate: phase => {
          const decay = Math.exp(-phase / 2.5);
          const offset = -0.06 * Math.sin(phase) * decay;
          this.scalePlatformGroup.position.y = platBaseY + offset;
          itemMesh.position.y = 2.62 + offset;
        }
      });

      // Digital OLED LCD counter simulation
      const oledCountPromise = this.animateValue({
        start: 0,
        end: weightGram,
        duration: 700,
        onUpdate: val => {
          this.updateOledDisplay('MENIMBANG...', val, 'MENGUKUR');
        }
      });

      await Promise.all([springPromise, oledCountPromise]);
      this.scalePlatformGroup.position.y = platBaseY;
      SoundFX.playClick();

      // -----------------------------------------------------------
      // Step 3: AI Vision Laser Scanning Beam
      // -----------------------------------------------------------
      setStatus('LANGKAH 3 / 4', `Deteksi: ${itemData.category.toUpperCase()} (${itemData.classification_confidence || 98.7}%)`, isOrg ? 'text-emerald-400' : 'text-orange-400');
      this.updateOledDisplay('AI SCAN OK!', weightGram, itemData.category.toUpperCase());

      // Sweep glowing laser plane across the item
      this.laserPlaneMesh.material.color.setHex(isOrg ? 0x10b981 : 0x0284c7);
      this.laserPlaneMesh.material.opacity = 0.65;

      await this.animateValue({
        start: 2.8,
        end: 2.5,
        duration: 600,
        onUpdate: y => {
          this.laserPlaneMesh.position.y = y;
        }
      });

      this.laserPlaneMesh.material.opacity = 0.0;

      // -----------------------------------------------------------
      // Step 4: Servo Memutar Corong & Sampah Meluncur ke Bak
      // -----------------------------------------------------------
      setStatus('LANGKAH 4 / 4', `Servo ${isOrg ? '-45° (Organik)' : '+45° (Anorganik)'}`, 'text-cyan-400');

      // 1. Tilt servo flap
      await this.animateValue({
        start: 0,
        end: targetFlapAngle,
        duration: 450,
        easing: t => Math.sin((t * Math.PI) / 2),
        onUpdate: angle => {
          this.servoFlapGroup.rotation.z = angle;
          // Negate Three.js +Z rotation so Organik (+PI/4) displays as -45° and Anorganik (-PI/4) as +45°
          const degDisplay = Math.round((-angle * 180) / Math.PI);
          this.updateOledDisplay('MEMILAH JALUR', weightGram, `${degDisplay > 0 ? '+' : ''}${degDisplay}°`);
        }
      });

      // 2. Item drops from scale onto tilted ramp and slides into target bin
      const targetBinX = isOrg ? -0.58 : 0.58;
      const startItemPos = { x: 0, y: 2.62 };

      await this.animateValue({
        start: 0,
        end: 1,
        duration: 680,
        onUpdate: progress => {
          if (progress < 0.45) {
            const p1 = progress / 0.45;
            itemMesh.position.x = (targetBinX * 0.65) * p1;
            itemMesh.position.y = startItemPos.y - 0.65 * p1;
            itemMesh.rotation.z = (isOrg ? 0.5 : -0.5) * p1;
          } else {
            const p2 = (progress - 0.45) / 0.55;
            itemMesh.position.x = (targetBinX * 0.65) + (targetBinX * 0.35) * p2;
            itemMesh.position.y = (startItemPos.y - 0.65) - 0.85 * p2 * p2;
            itemMesh.rotation.x += 0.08;
          }
        }
      });

      // Remove item mesh once deep in bin
      if (itemMesh && itemMesh.parent) {
        itemMesh.parent.remove(itemMesh);
      }
      this.activeItemMesh = null;

      // 3. Smoothly return servo flap to neutral (0°)
      await this.animateValue({
        start: targetFlapAngle,
        end: 0,
        duration: 400,
        easing: t => t * t,
        onUpdate: angle => {
          this.servoFlapGroup.rotation.z = angle;
        }
      });

      // 4. Update internal 3D bin fill level
      if (isOrg) {
        this.organicLevelPct = Math.min(100, this.organicLevelPct + Math.max(1.5, weightGram / 120));
        if (this.organicLevelMesh) {
          this.organicLevelMesh.scale.y = this.organicLevelPct / 100;
        }
      } else {
        this.anorganicLevelPct = Math.min(100, this.anorganicLevelPct + Math.max(1.5, weightGram / 120));
        if (this.anorganicLevelMesh) {
          this.anorganicLevelMesh.scale.y = this.anorganicLevelPct / 100;
        }
      }

      // Reset OLED display
      this.updateOledDisplay('TERCATAT KE DB', weightGram, 'STANDBY');
      setTimeout(() => {
        this.updateOledDisplay('SIAP (STANDBY)', 0.0, 'NETRAL (0°)');
      }, 2000);

      // -----------------------------------------------------------
      // Step 5: Kirim ke Backend Database (Persistent SQLite & WebSocket)
      // -----------------------------------------------------------
      setStatus('SELESAI', `${itemData.item_name} (${weightGram}g) → ${itemData.category}`, 'text-emerald-400');

      const response = await fetch('/api/weigh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_id: 'ESP32-PESDEKU-01',
          category: itemData.category,
          item_name: itemData.item_name,
          weight_gram: weightGram,
          bin_level_organic: this.organicLevelPct,
          bin_level_anorganic: this.anorganicLevelPct,
          is_simulated: itemData.is_simulated ? 1 : 0,
          classification_confidence: itemData.classification_confidence || 98.5
        })
      });

      const resJson = await response.json();
      if (resJson.success) {
        SoundFX.playSuccess();
        App.showToast(
          'Pemilahan 3D Berhasil!',
          `[${itemData.category}] ${itemData.item_name} (${weightGram}g) berhasil dipilah dan disimpan ke database.`,
          'success'
        );
      }

    } catch (err) {
      console.error('Error during 3D sorting simulation:', err);
      App.showToast('Simulasi Error', err.message, 'error');
    } finally {
      this.isAnimating = false;
      setTimeout(() => {
        setStatus('SIAP', 'Pilih sampel sampah di bawah.', 'text-slate-300');
      }, 3500);
    }
  },

  animateValue({ start, end, duration, easing = t => t, onUpdate }) {
    return new Promise(resolve => {
      const startTime = performance.now();
      const step = now => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / duration);
        const eased = easing(progress);
        const current = start + (end - start) * eased;

        onUpdate(current);

        if (progress < 1) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  },

  // -------------------------------------------------------------
  // Camera Controls & Modes
  // -------------------------------------------------------------
  setCameraPreset(viewName) {
    const view = this.cameraViews[viewName];
    if (!view || !this.camera || !this.controls) return;

    const startPos = this.camera.position.clone();
    const targetPos = new THREE.Vector3(...view.pos);
    const startTarget = this.controls.target.clone();
    const targetTarget = new THREE.Vector3(...view.target);

    this.animateValue({
      start: 0,
      end: 1,
      duration: 750,
      easing: t => Math.sin((t * Math.PI) / 2),
      onUpdate: p => {
        this.camera.position.lerpVectors(startPos, targetPos, p);
        this.controls.target.lerpVectors(startTarget, targetTarget, p);
        this.controls.update();
      }
    });

    // Update preset buttons active state
    document.querySelectorAll('.cam-preset-btn').forEach(btn => {
      if (btn.dataset.view === viewName) {
        btn.classList.add('bg-emerald-600', 'text-white');
        btn.classList.remove('bg-slate-800', 'text-slate-300');
      } else {
        btn.classList.remove('bg-emerald-600', 'text-white');
        btn.classList.add('bg-slate-800', 'text-slate-300');
      }
    });
  },

  toggleXRay(forcedState) {
    if (forcedState !== undefined) {
      this.isXRayActive = forcedState;
    } else {
      this.isXRayActive = !this.isXRayActive;
    }

    if (this.chassisDoorMesh) {
      this.chassisDoorMesh.material.opacity = this.isXRayActive ? 0.25 : 0.95;
      this.chassisDoorMesh.material.needsUpdate = true;
    }

    const btn = document.getElementById('btn-toggle-xray');
    if (btn) {
      if (this.isXRayActive) {
        btn.classList.add('border-emerald-500', 'text-emerald-400', 'bg-emerald-500/10');
      } else {
        btn.classList.remove('border-emerald-500', 'text-emerald-400', 'bg-emerald-500/10');
      }
    }
  },

  toggleAutoRotate(forcedState) {
    if (forcedState !== undefined) {
      this.isAutoRotate = forcedState;
    } else {
      this.isAutoRotate = !this.isAutoRotate;
    }

    if (this.controls) {
      this.controls.autoRotate = this.isAutoRotate;
      this.controls.autoRotateSpeed = 1.2;
    }

    const btn = document.getElementById('btn-toggle-autorotate');
    if (btn) {
      if (this.isAutoRotate) {
        btn.classList.add('border-cyan-500', 'text-cyan-400', 'bg-cyan-500/10');
      } else {
        btn.classList.remove('border-cyan-500', 'text-cyan-400', 'bg-cyan-500/10');
      }
    }
  },

  toggleLabels(forcedState) {
    if (forcedState !== undefined) {
      this.showLabels = forcedState;
    } else {
      this.showLabels = !this.showLabels;
    }

    if (this.sensorLabelsGroup) {
      this.sensorLabelsGroup.visible = this.showLabels;
    }

    const btn = document.getElementById('btn-toggle-labels');
    if (btn) {
      if (this.showLabels) {
        btn.classList.add('border-purple-500', 'text-purple-400', 'bg-purple-500/10');
      } else {
        btn.classList.remove('border-purple-500', 'text-purple-400', 'bg-purple-500/10');
      }
    }
  },

  manualServoAngle(deg) {
    if (this.isAnimating) return;
    // deg: -45 = Organik (+PI/4 tilts left-down /), +45 = Anorganik (-PI/4 tilts right-down \)
    const rad = (-deg * Math.PI) / 180;
    if (this.servoFlapGroup) {
      this.servoFlapGroup.rotation.z = rad;
      this.updateOledDisplay('MANUAL TEST', 0.0, `SERVO: ${deg > 0 ? '+' : ''}${deg}°`);
    }
  },

  emptyBins3D() {
    this.organicLevelPct = 0.0;
    this.anorganicLevelPct = 0.0;
    if (this.organicLevelMesh) this.organicLevelMesh.scale.y = 0.05;
    if (this.anorganicLevelMesh) this.anorganicLevelMesh.scale.y = 0.05;
    this.updateOledDisplay('BAK DIKOSONGKAN', 0.0, 'ORG: 0% ANORG: 0%');
  },

  syncInitialLevels() {
    fetch('/api/device/status?id=ESP32-PESDEKU-01')
      .then(res => res.json())
      .then(data => {
        if (data.success && data.device) {
          this.organicLevelPct = data.device.organic_bin_level || 38.0;
          this.anorganicLevelPct = data.device.anorganic_bin_level || 52.5;
          if (this.organicLevelMesh) this.organicLevelMesh.scale.y = Math.max(0.05, this.organicLevelPct / 100);
          if (this.anorganicLevelMesh) this.anorganicLevelMesh.scale.y = Math.max(0.05, this.anorganicLevelPct / 100);
          this.updateOledDisplay('SIAP (STANDBY)', 0.0, 'NETRAL (0°)');
        }
      })
      .catch(() => {});
  },

  updateLevelsFromDevice(device) {
    if (!device) return;
    if (device.organic_bin_level !== undefined) {
      this.organicLevelPct = device.organic_bin_level;
      if (this.organicLevelMesh) this.organicLevelMesh.scale.y = Math.max(0.05, this.organicLevelPct / 100);
    }
    if (device.anorganic_bin_level !== undefined) {
      this.anorganicLevelPct = device.anorganic_bin_level;
      if (this.anorganicLevelMesh) this.anorganicLevelMesh.scale.y = Math.max(0.05, this.anorganicLevelPct / 100);
    }
  },

  bindEvents() {
    // 1. Camera Presets
    document.querySelectorAll('.cam-preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.setCameraPreset(btn.dataset.view);
      });
    });

    // 2. View Toggles
    const xrayBtn = document.getElementById('btn-toggle-xray');
    if (xrayBtn) {
      xrayBtn.addEventListener('click', () => this.toggleXRay());
    }

    const autoRotateBtn = document.getElementById('btn-toggle-autorotate');
    if (autoRotateBtn) {
      autoRotateBtn.addEventListener('click', () => this.toggleAutoRotate());
    }

    const labelsBtn = document.getElementById('btn-toggle-labels');
    if (labelsBtn) {
      labelsBtn.addEventListener('click', () => this.toggleLabels());
    }

    // 3. Quick Action Drop Buttons
    document.querySelectorAll('.btn-sim3d-sample').forEach(btn => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset.cat;
        const name = btn.dataset.name;
        const weight = parseFloat(btn.dataset.weight);
        const isSim = document.getElementById('sim3d-check-simulated') ? document.getElementById('sim3d-check-simulated').checked : false;

        this.dropAndSortItem({
          item_name: name,
          category: cat,
          weight_gram: weight,
          is_simulated: isSim,
          classification_confidence: 99.1
        });
      });
    });

    // 4. Custom Spawner Form
    const customForm = document.getElementById('form-sim3d-custom');
    if (customForm) {
      customForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const itemName = document.getElementById('sim3d-custom-name').value.trim();
        const category = document.getElementById('sim3d-custom-cat').value;
        const weight = parseFloat(document.getElementById('sim3d-custom-weight').value);
        const isSim = document.getElementById('sim3d-check-simulated').checked;

        if (!itemName || isNaN(weight) || weight <= 0) {
          App.showToast('Peringatan', 'Harap masukkan nama dan berat sampah yang valid.', 'warning');
          return;
        }

        this.dropAndSortItem({
          item_name: itemName,
          category: category,
          weight_gram: weight,
          is_simulated: isSim,
          classification_confidence: 98.4
        });
      });
    }

    // 5. Manual Servo Slider
    const servoSlider = document.getElementById('sim3d-manual-servo');
    const servoValText = document.getElementById('sim3d-manual-servo-val');
    if (servoSlider && servoValText) {
      servoSlider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value);
        servoValText.textContent = `${val}°`;
        this.manualServoAngle(val);
      });
    }

    // 6. Reset Empty Bins 3D
    const emptyBtn = document.getElementById('btn-sim3d-empty-bins');
    if (emptyBtn) {
      emptyBtn.addEventListener('click', async () => {
        if (!confirm('Kosongkan penampungan bak 3D sekarang?')) return;
        try {
          await fetch('/api/device/empty-bin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ device_id: 'ESP32-PESDEKU-01' })
          });
          this.emptyBins3D();
          SoundFX.playSuccess();
          App.showToast('Sukses', 'Bak sampah 3D berhasil dikosongkan.', 'success');
        } catch (e) {
          App.showToast('Error', e.message, 'error');
        }
      });
    }
  },

  animate() {
    this.animFrameId = requestAnimationFrame(() => this.animate());

    if (this.controls) {
      this.controls.update();
    }

    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  },

  destroy() {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
    }
  }
};

window.Simulasi3DModule = Simulasi3DModule;
