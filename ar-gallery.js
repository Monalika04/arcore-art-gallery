// Add at the very top of ar-gallery.js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

class ARCoreArtGallery {
    constructor() {
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.xrSession = null;
        this.xrReferenceSpace = null;
        this.xrViewerSpace = null;
        this.hitTestSource = null;
        this.reticle = null;
        this.placedArtworks = [];
        this.selectedArtworkIndex = 0;
        this.isPlacementMode = true;
        
        // Artwork data with high-quality images
        this.artworkData = [
            {
                id: 'starry-night',
                title: 'The Starry Night',
                artist: 'Vincent van Gogh',
                year: '1889',
                description: 'A swirling night sky over a French town, painted during van Gogh\'s stay at the Saint-Paul-de-Mausole asylum.',
                imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/ea/Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg/1280px-Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg',
                width: 0.8,
                height: 0.6
            },
            {
                id: 'mona-lisa',
                title: 'Mona Lisa',
                artist: 'Leonardo da Vinci',
                year: '1503-1519',
                description: 'The world\'s most famous portrait, known for the subject\'s enigmatic smile and Leonardo\'s innovative painting techniques.',
                imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/ec/Mona_Lisa%2C_by_Leonardo_da_Vinci%2C_from_C2RMF_retouched.jpg/1024px-Mona_Lisa%2C_by_Leonardo_da_Vinci%2C_from_C2RMF_retouched.jpg',
                width: 0.6,
                height: 0.8
            },
            {
                id: 'great-wave',
                title: 'The Great Wave off Kanagawa',
                artist: 'Katsushika Hokusai',
                year: '1831',
                description: 'The most famous woodblock print from the series "Thirty-six Views of Mount Fuji", depicting a giant wave threatening boats.',
                imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/0a/The_Great_Wave_off_Kanagawa.jpg/1280px-The_Great_Wave_off_Kanagawa.jpg',
                width: 0.9,
                height: 0.6
            }
        ];

        this.init();
    }

    async init() {
        this.setupEventListeners();
        await this.checkARSupport();
        this.setupArtworkSelector();
    }

    setupEventListeners() {
        // Start AR button
        document.getElementById('start-ar').addEventListener('click', () => {
            this.startARExperience();
        });

        // Exit AR button
        document.getElementById('exit-ar').addEventListener('click', () => {
            this.exitAR();
        });

        // Artwork selector
        document.querySelectorAll('.selector-item').forEach((item, index) => {
            item.addEventListener('click', () => {
                this.selectArtwork(index);
            });
        });

        // Info panel controls
        document.getElementById('close-info').addEventListener('click', () => {
            this.hideArtworkInfo();
        });

        document.getElementById('remove-artwork').addEventListener('click', () => {
            this.removeSelectedArtwork();
        });

        document.getElementById('share-artwork').addEventListener('click', () => {
            this.shareArtwork();
        });

        // Retry button
        document.getElementById('retry-ar').addEventListener('click', () => {
            this.checkARSupport();
        });
    }

    async checkARSupport() {
        const statusElement = document.getElementById('arcore-status');
        const startButton = document.getElementById('start-ar');

        // Check if we're on mobile first
        const isMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        const isAndroid = /Android/i.test(navigator.userAgent);

        try {
            if (!navigator.xr) {
                throw new Error('WebXR not supported in this browser');
            }

            if (!isMobile) {
                throw new Error('ARCore requires an Android device. Use Chrome on Android to test AR features.');
            }

            if (!isAndroid) {
                throw new Error('ARCore requires Android. iOS devices should use WebXR with different AR frameworks.');
            }

            const isSupported = await navigator.xr.isSessionSupported('immersive-ar');
            
            if (isSupported) {
                statusElement.textContent = '✅ ARCore ready!';
                statusElement.style.color = '#4ecdc4';
                startButton.disabled = false;
            } else {
                throw new Error('AR not supported on this Android device. Make sure ARCore is installed.');
            }
        } catch (error) {
            console.error('AR support check failed:', error);
            statusElement.textContent = '❌ ' + error.message;
            statusElement.style.color = '#ff6b6b';
            startButton.disabled = true;
            
            // Add helpful message for desktop users
            if (!isMobile) {
                statusElement.innerHTML += '<br><small>💡 For desktop testing, you can explore the UI. AR features require an Android device.</small>';
            }
        }
    }

    async startARExperience() {
        this.showLoading(true);
        
        try {
            // Add 10-second timeout for professional handling
            const sessionPromise = navigator.xr.requestSession('immersive-ar', {
                requiredFeatures: ['hit-test'],
                optionalFeatures: ['light-estimation', 'anchors']
            });
            
            const timeoutPromise = new Promise((_, reject) => 
                setTimeout(() => reject(new Error('AR initialization timeout - ARCore may not be available')), 10000)
            );
            
            // Race between AR session and timeout
            this.xrSession = await Promise.race([sessionPromise, timeoutPromise]);
            
            // If successful, continue with existing AR setup
            await this.setupARSession();
            await this.initializeScene();
            this.switchScreen('ar-interface');
            this.xrSession.requestAnimationFrame(this.onXRFrame.bind(this));
            this.xrSession.addEventListener('end', this.onSessionEnd.bind(this));
            this.xrSession.addEventListener('select', this.onSelect.bind(this));
            
        } catch (error) {
            console.error('AR initialization failed:', error);
            this.showError('AR Not Available', 
                'ARCore is required for AR features. This device may not support ARCore or it may not be installed.');
            
            // Offer demo mode instead
            this.offerDemoMode();
        } finally {
            this.showLoading(false);
        }
    }

    async setupARSession() {
        // Create canvas and WebGL context
        const canvas = document.getElementById('ar-canvas');
        const gl = canvas.getContext('webgl', { xrCompatible: true });

        // Setup renderer
        this.renderer = new THREE.WebGLRenderer({
            canvas: canvas,
            context: gl,
            alpha: true,
            preserveDrawingBuffer: true
        });
        this.renderer.autoClear = false;
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.xr.enabled = true;
        
        // Set session
        await this.renderer.xr.setSession(this.xrSession);

        // Get reference spaces
        this.xrReferenceSpace = await this.xrSession.requestReferenceSpace('local');
        this.xrViewerSpace = await this.xrSession.requestReferenceSpace('viewer');

        // Setup hit test source
        this.hitTestSource = await this.xrSession.requestHitTestSource({ 
            space: this.xrViewerSpace 
        });
    }

    async initializeScene() {
        // Create scene
        this.scene = new THREE.Scene();

        // Create camera
        this.camera = new THREE.PerspectiveCamera();
        this.camera.matrixAutoUpdate = false;

        // Add lighting
        this.setupLighting();

        // Load reticle
        await this.loadReticle();

        // Update UI
        this.updateInstruction('Move your device to find surfaces');
    }

    setupLighting() {
        // Ambient light
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
        this.scene.add(ambientLight);

        // Directional light (simulating sun)
        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
        directionalLight.position.set(5, 10, 5);
        directionalLight.castShadow = true;
        directionalLight.shadow.mapSize.width = 2048;
        directionalLight.shadow.mapSize.height = 2048;
        directionalLight.shadow.camera.near = 0.5;
        directionalLight.shadow.camera.far = 500;
        this.scene.add(directionalLight);
    }

    async loadReticle() {
        // Create simple reticle geometry
        const geometry = new THREE.RingGeometry(0.1, 0.11, 32);
        const material = new THREE.MeshBasicMaterial({
            color: 0x4ecdc4,
            transparent: true,
            opacity: 0.8
        });
        
        this.reticle = new THREE.Mesh(geometry, material);
        this.reticle.visible = false;
        this.reticle.rotateX(-Math.PI / 2); // Lay flat on surface
        
        // Add pulsing animation
        this.reticle.userData.originalScale = this.reticle.scale.clone();
        
        this.scene.add(this.reticle);
    }

    onXRFrame(time, frame) {
        const session = frame.session;
        session.requestAnimationFrame(this.onXRFrame.bind(this));

        // Bind framebuffer
        const gl = this.renderer.getContext();
        gl.bindFramebuffer(gl.FRAMEBUFFER, session.renderState.baseLayer.framebuffer);

        // Get viewer pose
        const pose = frame.getViewerPose(this.xrReferenceSpace);
        if (!pose) return;

        // Handle hit testing
        this.handleHitTest(frame);

        // Animate reticle
        this.animateReticle(time);

        // Update camera for each view
        for (const view of pose.views) {
            const viewport = session.renderState.baseLayer.getViewport(view);
            this.renderer.setViewport(viewport.x, viewport.y, viewport.width, viewport.height);

            // Update camera matrices
            this.camera.matrix.fromArray(view.transform.matrix);
            this.camera.projectionMatrix.fromArray(view.projectionMatrix);
            this.camera.updateMatrixWorld(true);

            // Render scene
            this.renderer.render(this.scene, this.camera);
        }
    }

    handleHitTest(frame) {
        if (!this.hitTestSource || !this.isPlacementMode) return;

        const hitTestResults = frame.getHitTestResults(this.hitTestSource);
        
        if (hitTestResults.length > 0) {
            const hit = hitTestResults[0];
            const pose = hit.getPose(this.xrReferenceSpace);
            
            if (pose) {
                this.reticle.visible = true;
                this.reticle.position.setFromMatrixPosition(new THREE.Matrix4().fromArray(pose.transform.matrix));
                this.reticle.quaternion.setFromRotationMatrix(new THREE.Matrix4().fromArray(pose.transform.matrix));
                
                // Update instruction
                this.updateInstruction('Tap to place artwork');
            }
        } else {
            this.reticle.visible = false;
            this.updateInstruction('Move your device to find surfaces');
        }
    }

    animateReticle(time) {
        if (!this.reticle.visible) return;
        
        // Pulsing scale animation
        const scale = 1 + 0.1 * Math.sin(time * 0.005);
        this.reticle.scale.setScalar(scale);
        
        // Rotation animation
        this.reticle.rotation.z = time * 0.001;
    }

    async onSelect(event) {
        if (!this.reticle.visible || !this.isPlacementMode) return;

        try {
            const artworkData = this.artworkData[this.selectedArtworkIndex];
            const artwork = await this.createArtwork(artworkData, this.reticle.position, this.reticle.quaternion);
            
            this.placedArtworks.push({
                mesh: artwork,
                data: artworkData,
                id: Date.now()
            });

            this.scene.add(artwork);
            this.updatePlacedCount();
            
            // Haptic feedback if available
            if (event.inputSource.gamepad && event.inputSource.gamepad.hapticActuators) {
                event.inputSource.gamepad.hapticActuators[0].pulse(0.8, 100);
            }

            this.updateInstruction('Artwork placed! Select another or tap artwork for info');
            
        } catch (error) {
            console.error('Failed to place artwork:', error);
            this.updateInstruction('Failed to place artwork. Try again.');
        }
    }

    async createArtwork(artworkData, position, quaternion) {
        return new Promise((resolve, reject) => {
            const loader = new THREE.TextureLoader();
            
            loader.load(
                artworkData.imageUrl,
                (texture) => {
                    // Create artwork group
                    const artworkGroup = new THREE.Group();
                    
                    // Create frame
                    const frameGeometry = new THREE.BoxGeometry(
                        artworkData.width + 0.05, 
                        artworkData.height + 0.05, 
                        0.02
                    );
                    const frameMaterial = new THREE.MeshLambertMaterial({ 
                        color: 0x8B4513 
                    });
                    const frame = new THREE.Mesh(frameGeometry, frameMaterial);
                    frame.castShadow = true;
                    
                    // Create artwork canvas
                    const canvasGeometry = new THREE.PlaneGeometry(
                        artworkData.width, 
                        artworkData.height
                    );
                    const canvasMaterial = new THREE.MeshLambertMaterial({ 
                        map: texture 
                    });
                    const canvas = new THREE.Mesh(canvasGeometry, canvasMaterial);
                    canvas.position.z = 0.011;
                    canvas.castShadow = true;
                    
                    // Create pedestal/stand
                    const standGeometry = new THREE.CylinderGeometry(0.15, 0.15, 0.8);
                    const standMaterial = new THREE.MeshLambertMaterial({ 
                        color: 0xcccccc 
                    });
                    const stand = new THREE.Mesh(standGeometry, standMaterial);
                    stand.position.set(0, -0.4 - artworkData.height/2, 0);
                    stand.castShadow = true;
                    stand.receiveShadow = true;
                    
                    // Add components to group
                    artworkGroup.add(frame);
                    artworkGroup.add(canvas);
                    artworkGroup.add(stand);
                    
                    // Position artwork
                    artworkGroup.position.copy(position);
                    artworkGroup.position.y += artworkData.height / 2 + 0.4; // Raise above ground
                    artworkGroup.quaternion.copy(quaternion);
                    
                    // Store artwork data
                    artworkGroup.userData = {
                        artworkData: artworkData,
                        isArtwork: true
                    };
                    
                    // Add click interaction
                    this.addArtworkInteraction(artworkGroup);
                    
                    resolve(artworkGroup);
                },
                undefined,
                (error) => {
                    console.error('Failed to load texture:', error);
                    reject(error);
                }
            );
        });
    }

    addArtworkInteraction(artwork) {
        // Add raycasting for touch interaction
        const raycaster = new THREE.Raycaster();
        
        // Store reference for cleanup
        artwork.raycaster = raycaster;
    }

    selectArtwork(index) {
        this.selectedArtworkIndex = index;
        
        // Update UI
        document.querySelectorAll('.selector-item').forEach((item, i) => {
            item.classList.toggle('active', i === index);
        });
        
        const artworkData = this.artworkData[index];
        this.updateInstruction(`Selected: ${artworkData.title}`);
    }

    updateInstruction(text) {
        const instructionElement = document.getElementById('instruction');
        if (instructionElement) {
            instructionElement.textContent = text;
        }
    }

    updatePlacedCount() {
        const countElement = document.getElementById('placed-count');
        if (countElement) {
            countElement.textContent = this.placedArtworks.length;
        }
    }

    showArtworkInfo(artworkData) {
        document.getElementById('artwork-title').textContent = artworkData.title;
        document.getElementById('artwork-artist').textContent = `${artworkData.artist} (${artworkData.year})`;
        document.getElementById('artwork-description').textContent = artworkData.description;
        
        document.getElementById('artwork-info').classList.add('show');
    }

    hideArtworkInfo() {
        const infoPanel = document.getElementById('artwork-info');
        if (infoPanel) {
            infoPanel.classList.remove('show');
        }
    }

    removeSelectedArtwork() {
        // Implementation for removing artwork
        this.hideArtworkInfo();
        this.updateInstruction('Tap an artwork to remove it');
    }

    async shareArtwork() {
        if (navigator.share) {
            try {
                await navigator.share({
                    title: 'AR Art Gallery',
                    text: 'Check out this amazing AR art experience!',
                    url: window.location.href
                });
            } catch (error) {
                console.log('Error sharing:', error);
            }
        } else {
            // Fallback to copying URL
            navigator.clipboard.writeText(window.location.href);
            this.updateInstruction('URL copied to clipboard!');
        }
        this.hideArtworkInfo();
    }

    setupArtworkSelector() {
        // Initialize with first artwork selected
        this.selectArtwork(0);
    }

    onSessionEnd() {
        this.xrSession = null;
        this.switchScreen('ar-entry');
        this.resetGallery();
    }

    resetGallery() {
        this.placedArtworks = [];
        this.selectedArtworkIndex = 0;
        this.isPlacementMode = true;
        this.updatePlacedCount();
        this.setupArtworkSelector();
    }

    async exitAR() {
        if (this.xrSession) {
            await this.xrSession.end();
        }
    }

    switchScreen(screenId) {
        document.querySelectorAll('.screen').forEach(screen => {
            screen.classList.remove('active');
        });
        const targetScreen = document.getElementById(screenId);
        if (targetScreen) {
            targetScreen.classList.add('active');
        }
    }

    showLoading(show) {
        const loadingElement = document.getElementById('loading');
        if (loadingElement) {
            loadingElement.style.display = show ? 'flex' : 'none';
        }
    }

    showError(title, message) {
        const errorScreen = document.getElementById('error-screen');
        if (errorScreen) {
            const titleElement = errorScreen.querySelector('h2');
            const messageElement = document.getElementById('error-message');
            
            if (titleElement) titleElement.textContent = title;
            if (messageElement) messageElement.textContent = message;
            
            errorScreen.style.display = 'flex';
            
            setTimeout(() => {
                errorScreen.style.display = 'none';
            }, 5000);
        }
    }

    // Add demo mode for devices without ARCore
    offerDemoMode() {
        const entryScreen = document.getElementById('ar-entry');
        if (entryScreen) {
            entryScreen.innerHTML = `
                <div class="content">
                    <h1>🎨 AR Gallery</h1>
                    <p>ARCore not available on this device</p>
                    <button id="demo-mode" class="ar-button">
                        <span>View 3D Gallery (Demo Mode)</span>
                        <div class="button-glow"></div>
                    </button>
                    <div class="device-check">
                        <span style="color: #ffa500;">💡 Demo mode available - Full AR requires ARCore</span>
                    </div>
                </div>
            `;
            
            const demoButton = document.getElementById('demo-mode');
            if (demoButton) {
                demoButton.addEventListener('click', () => {
                    this.startDemoMode();
                });
            }
        }
        
        this.switchScreen('ar-entry');
    }

    // Add 3D demo mode (works without AR)
    startDemoMode() {
        this.switchScreen('ar-interface');
        
        // Create regular 3D scene (no AR)
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x222222);
        
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth/window.innerHeight, 0.1, 1000);
        this.camera.position.set(0, 1.6, 3);
        
        const canvas = document.getElementById('ar-canvas');
        if (canvas) {
            this.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
            this.renderer.setSize(window.innerWidth, window.innerHeight);
            this.renderer.shadowMap.enabled = true;
            
            // Add orbit controls
            const controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
            controls.enableDamping = true;
            
            // Setup lighting
            this.setupLighting();
            
            // Create demo artworks in 3D space
            this.createDemoArtworks();
            
            this.updateInstruction('Demo Mode - Swipe to rotate view, pinch to zoom');
            
            // Start render loop
            const animate = () => {
                requestAnimationFrame(animate);
                controls.update();
                this.renderer.render(this.scene, this.camera);
            };
            animate();
        }
    }

    async createDemoArtworks() {
        const positions = [
            { x: -2, y: 1, z: -3 },
            { x: 2, y: 1, z: -3 },
            { x: 0, y: 1, z: -5 }
        ];
        
        for (let i = 0; i < this.artworkData.length; i++) {
            try {
                const artwork = await this.createArtwork(
                    this.artworkData[i], 
                    new THREE.Vector3(positions[i].x, positions[i].y, positions[i].z),
                    new THREE.Quaternion()
                );
                if (this.scene) {
                    this.scene.add(artwork);
                }
            } catch (error) {
                console.error('Failed to create demo artwork:', error);
            }
        }
    }
}

// Initialize the gallery when page loads
document.addEventListener('DOMContentLoaded', () => {
    new ARCoreArtGallery();
});

// Service Worker registration for PWA
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js')
            .then(registration => console.log('SW registered'))
            .catch(error => console.log('SW registration failed'));
    });
}
